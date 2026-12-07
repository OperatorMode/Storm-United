import { entryPlayers } from "./entries";
import { check, db, getPlayers, listTeams, readLocal, writeLocal } from "./store";
import { competitionGames, competitionTz, listCompetitions, type Competition } from "./league";
import { listFixtures, saveFixtures } from "./fixtures";
import type { SourceGame } from "./sources/types";
import { isoDateIn } from "./time";

// Score cards: the paper game sheet on the referee's phone (see migration 042).
// The organiser adds referees and gives each game one; the referee ticks who's
// in, enters the scores and any cards or injuries, and sends it. A sent card's
// full-time score is the game's result until the league's own source has one.

export type Referee = {
  id: string;
  league_id: string;
  name: string;
  phone: string | null;
  paid: boolean;
  fee: number | null; // per game, for paid referees
  created_at: string;
};

export type ScoreCard = {
  competition_id: string;
  game_id: string;
  referee_id: string | null;
  home_in: string[];
  away_in: string[];
  ht_home: number | null;
  ht_away: number | null;
  ft_home: number | null;
  ft_away: number | null;
  notes: string | null;
  started_at: string | null;
  submitted_at: string | null;
  updated_at: string;
};

export type CardStatus = "waiting" | "started" | "done";
export const cardStatus = (c: ScoreCard | undefined | null): CardStatus =>
  c?.submitted_at ? "done" : c?.started_at ? "started" : "waiting";

/** A league's game with its competition, for the organiser's and referee's lists. */
export type CardGame = SourceGame & { competition: Competition; key: string };
export const gameKey = (competitionId: string, gameId: string) => `${competitionId}|${gameId}`;

// ---------- referees ----------

export async function listReferees(leagueId: string): Promise<Referee[]> {
  try {
    const s = db();
    const rows = s
      ? (check(await s.from("referees").select("*").eq("league_id", leagueId)) as Referee[])
      : ((await readLocal()).referees ?? []).filter((r) => r.league_id === leagueId);
    return rows.map((r) => ({ ...r, fee: r.fee === null ? null : Number(r.fee) })).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return []; // before migration 042
  }
}

export async function getReferee(id: string): Promise<Referee | null> {
  try {
    const s = db();
    const r = s
      ? (check(await s.from("referees").select("*").eq("id", id).maybeSingle()) as Referee | null)
      : (((await readLocal()).referees ?? []).find((x) => x.id === id) ?? null);
    return r ? { ...r, fee: r.fee === null ? null : Number(r.fee) } : null;
  } catch {
    return null;
  }
}

export async function saveReferee(ref: Referee): Promise<void> {
  const s = db();
  if (!s) {
    const d = await readLocal();
    d.referees = [...(d.referees ?? []).filter((r) => r.id !== ref.id), ref];
    return writeLocal(d);
  }
  check(await s.from("referees").upsert(ref, { onConflict: "id" }));
}

export async function deleteReferee(leagueId: string, id: string): Promise<void> {
  const s = db();
  if (!s) {
    const d = await readLocal();
    d.referees = (d.referees ?? []).filter((r) => !(r.id === id && r.league_id === leagueId));
    d.score_cards = (d.score_cards ?? []).map((c) => (c.referee_id === id ? { ...c, referee_id: null } : c));
    return writeLocal(d);
  }
  check(await s.from("referees").delete().eq("id", id).eq("league_id", leagueId));
}

// ---------- cards ----------

export { cardScores, listCards } from "./card-results";
import { listCards } from "./card-results";

export async function listRefereeCards(refereeId: string): Promise<ScoreCard[]> {
  try {
    const s = db();
    return s
      ? (check(await s.from("score_cards").select("*").eq("referee_id", refereeId)) as ScoreCard[])
      : ((await readLocal()).score_cards ?? []).filter((c) => c.referee_id === refereeId);
  } catch {
    return [];
  }
}

export async function getCard(competitionId: string, gameId: string): Promise<ScoreCard | null> {
  return (await listCards([competitionId])).find((c) => c.game_id === gameId) ?? null;
}

export const emptyCard = (competitionId: string, gameId: string): ScoreCard => ({
  competition_id: competitionId,
  game_id: gameId,
  referee_id: null,
  home_in: [],
  away_in: [],
  ht_home: null,
  ht_away: null,
  ft_home: null,
  ft_away: null,
  notes: null,
  started_at: null,
  submitted_at: null,
  updated_at: new Date().toISOString(),
});

export async function saveCard(card: ScoreCard): Promise<void> {
  const row = { ...card, updated_at: new Date().toISOString() };
  const s = db();
  if (!s) {
    const d = await readLocal();
    d.score_cards = [
      ...(d.score_cards ?? []).filter((c) => !(c.competition_id === card.competition_id && c.game_id === card.game_id)),
      row,
    ];
    return writeLocal(d);
  }
  check(await s.from("score_cards").upsert(row, { onConflict: "competition_id,game_id" }));
}

/**
 * A league run in Sidelnr (fixtures typed or uploaded, not read from a link):
 * the sent score goes straight into the fixture, so it's the result everywhere.
 */
export async function writeResult(competition: Competition, gameId: string, ft: { home: number; away: number } | null) {
  if (competition.league.source !== "manual" || competition.feed_url) return;
  const fixture = (await listFixtures(competition.id)).find((f) => f.id === gameId);
  if (!fixture) return;
  await saveFixtures([{ ...fixture, home_score: ft?.home ?? null, away_score: ft?.away ?? null }]);
}

// ---------- games ----------

/** Every game in a league, oldest first. */
export async function leagueGames(leagueId: string): Promise<{ games: CardGame[]; competitions: Competition[]; tz: string }> {
  const competitions = (await listCompetitions()).filter((c) => c.league_id === leagueId);
  const lists = await Promise.all(
    competitions.map(async (c) => (await competitionGames(c.id)).map((g) => ({ ...g, competition: c, key: gameKey(c.id, g.id) }))),
  );
  return {
    games: lists.flat().sort((a, b) => a.kickoff.getTime() - b.kickoff.getTime() || pitchOrder(a.pitch, b.pitch)),
    competitions,
    tz: competitionTz(competitions[0]),
  };
}

export const pitchOrder = (a: string | null, b: string | null) => (a ?? "").localeCompare(b ?? "", undefined, { numeric: true });

/** A short name for a competition on a card: "Under 12s" -> "U12". */
export function shortCompetition(c: Competition): string {
  const m = c.name.match(/^under\s*(\d+)/i);
  return m ? `U${m[1]}` : c.name;
}

/** The team's players as Sidelnr has them (first name + initial), if the team is on Sidelnr. */
export async function squadOf(competitionId: string, teamName: string): Promise<string[]> {
  const team = (await listTeams()).find((t) => t.competition_id === competitionId && t.league_name === teamName && t.kind !== "event");
  if (team) return (await getPlayers(team.id)).filter((p) => p.active && !p.pending).map((p) => p.name);
  // Not on Sidelnr: the players its entry named (events).
  const competition = (await listCompetitions()).find((c) => c.id === competitionId);
  return competition ? entryPlayers(competition, teamName) : [];
}

/** The date of a game in the league's timezone, "2026-11-30". */
export const dayOf = (d: Date, tz: string) => isoDateIn(d, tz);

/** Everything a card page needs: the game, its competition, both squads and the card so far. */
export async function loadCardGame(competitionId: string, gameId: string) {
  const competition = (await listCompetitions()).find((c) => c.id === competitionId);
  if (!competition) return null;
  const game = (await competitionGames(competitionId)).find((g) => g.id === gameId);
  if (!game) return null;
  const [homeSquad, awaySquad, card] = await Promise.all([
    squadOf(competitionId, game.home),
    squadOf(competitionId, game.away),
    listCards([competitionId]).then((cs) => cs.find((c) => c.game_id === gameId) ?? emptyCard(competitionId, gameId)),
  ]);
  return { competition, game, tz: competitionTz(competition), homeSquad, awaySquad, card };
}

// ---------- the league workspace ----------

/** Everything the league's pages share: its games, cards, referees and game nights. */
export async function leagueHub(leagueId: string, nowDate: Date) {
  const { games, competitions, tz } = await leagueGames(leagueId);
  const [cards, refs] = await Promise.all([listCards(competitions.map((c) => c.id)), listReferees(leagueId)]);
  const cardOf = new Map(cards.map((c) => [gameKey(c.competition_id, c.game_id), c]));
  const nights = [...new Set(games.map((g) => dayOf(g.kickoff, tz)))];
  const today = dayOf(nowDate, tz);
  const nextNight = nights.find((d) => d >= today) ?? null;
  const lastNight = [...nights].reverse().find((d) => d < today) ?? null;
  return { games, competitions, tz, cards, cardOf, refs, nights, today, nextNight, lastNight };
}

/** The night to show: the one asked for, else the next game night, else the last. */
export function pickNight(nights: string[], today: string, asked: unknown): string | null {
  if (typeof asked === "string" && nights.includes(asked)) return asked;
  return nights.find((d) => d >= today) ?? nights.at(-1) ?? null;
}

/** Referees down for two games that overlap (same kick-off), as game keys. */
export function clashes(games: CardGame[], cardOf: Map<string, ScoreCard>): Set<string> {
  const out = new Set<string>();
  const seen = new Map<string, string>();
  for (const g of games) {
    const ref = cardOf.get(g.key)?.referee_id;
    if (!ref) continue;
    const slot = `${ref}@${g.kickoff.getTime()}`;
    const other = seen.get(slot);
    if (other) out.add(other).add(g.key);
    else seen.set(slot, g.key);
  }
  return out;
}
