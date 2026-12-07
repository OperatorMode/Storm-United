"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { currentManagerId, isSuperAdmin, refereeIdFromToken } from "@/lib/session";
import { adminLeagueIds } from "@/lib/fixtures";
import { competitionGames, getCompetition } from "@/lib/league";
import {
  cardStatus,
  deleteReferee,
  emptyCard,
  getCard,
  getReferee,
  leagueGames,
  listCards,
  saveCard,
  saveReferee,
  writeResult,
  type Referee,
  type ScoreCard,
} from "@/lib/score-cards";

// Score cards (see lib/score-cards.ts): the organiser's referee list and
// assignments, and saving a card (by its referee's link, or the organiser).

/** Whether this browser runs the league: one of its admins, or the Sidelnr owner. */
export async function isLeagueOrganiser(leagueId: string): Promise<boolean> {
  const managerId = await currentManagerId();
  if (managerId && (await adminLeagueIds(managerId)).includes(leagueId)) return true;
  return isSuperAdmin();
}

const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const score = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 99 ? n : null;
};
const names = (v: unknown): string[] =>
  [...new Set((Array.isArray(v) ? v : []).map((n) => text(n, 40)).filter(Boolean))].slice(0, 40);

function refresh(leagueId: string) {
  revalidatePath(`/account/leagues/${leagueId}`, "layout");
}

// ---------- referees ----------

export async function addReferee(leagueId: string, input: { name: string; phone?: string; paid: boolean; fee?: string | number | null }) {
  if (!(await isLeagueOrganiser(leagueId))) return { error: "Only the league’s organisers can do that." };
  const name = text(input.name, 60);
  if (!name) return { error: "Add the referee’s name." };
  const fee = input.paid ? Number(String(input.fee ?? "").replace(/[$,\s]/g, "")) : NaN;
  const ref: Referee = {
    id: randomUUID(),
    league_id: leagueId,
    name,
    phone: text(input.phone, 30) || null,
    paid: !!input.paid,
    fee: input.paid && Number.isFinite(fee) && fee >= 0 && fee < 10000 ? Math.round(fee * 100) / 100 : null,
    created_at: new Date().toISOString(),
  };
  await saveReferee(ref);
  refresh(leagueId);
  return { ok: true, id: ref.id };
}

export async function updateReferee(
  leagueId: string,
  id: string,
  input: { name: string; phone?: string; paid: boolean; fee?: string | number | null },
) {
  if (!(await isLeagueOrganiser(leagueId))) return { error: "Only the league’s organisers can do that." };
  const existing = await getReferee(id);
  if (!existing || existing.league_id !== leagueId) return { error: "That referee isn’t in this league." };
  const name = text(input.name, 60);
  if (!name) return { error: "Add the referee’s name." };
  const fee = input.paid ? Number(String(input.fee ?? "").replace(/[$,\s]/g, "")) : NaN;
  await saveReferee({
    ...existing,
    name,
    phone: text(input.phone, 30) || null,
    paid: !!input.paid,
    fee: input.paid && Number.isFinite(fee) && fee >= 0 && fee < 10000 ? Math.round(fee * 100) / 100 : null,
  });
  refresh(leagueId);
  return { ok: true };
}

export async function removeReferee(leagueId: string, id: string) {
  if (!(await isLeagueOrganiser(leagueId))) return { error: "Only the league’s organisers can do that." };
  await deleteReferee(leagueId, id);
  refresh(leagueId);
  return { ok: true };
}

// ---------- assigning ----------

/** Gives games a referee (or none). Each game is "competitionId|gameId". */
export async function assignReferee(leagueId: string, keys: string[], refereeId: string | null) {
  if (!(await isLeagueOrganiser(leagueId))) return { error: "Only the league’s organisers can do that." };
  if (refereeId) {
    const ref = await getReferee(refereeId);
    if (!ref || ref.league_id !== leagueId) return { error: "That referee isn’t in this league." };
  }
  const { games } = await leagueGames(leagueId);
  const wanted = new Set(keys.slice(0, 200));
  const picked = games.filter((g) => wanted.has(g.key));
  const cards = await listCards([...new Set(picked.map((g) => g.competition.id))]);
  for (const g of picked) {
    const card = cards.find((c) => c.competition_id === g.competition.id && c.game_id === g.id) ?? emptyCard(g.competition.id, g.id);
    if (card.referee_id === refereeId) continue;
    await saveCard({ ...card, referee_id: refereeId });
  }
  refresh(leagueId);
  return { ok: true };
}

// ---------- the card ----------

export type CardInput = {
  home_in: string[];
  away_in: string[];
  ht_home: number | string | null;
  ht_away: number | string | null;
  ft_home: number | string | null;
  ft_away: number | string | null;
  notes: string;
};

/**
 * Saves a card as it's filled in, and sends it (`send`). `as` is the referee's
 * link token, or null for an organiser. A referee can only fill in their own games.
 */
export async function saveScoreCard(as: string | null, competitionId: string, gameId: string, input: CardInput, send: boolean) {
  const competition = await getCompetition(competitionId);
  if (!competition) return { error: "That game isn’t in the draw." };
  const card = (await getCard(competitionId, gameId)) ?? emptyCard(competitionId, gameId);
  if (as) {
    const refId = refereeIdFromToken(as);
    const ref = refId ? await getReferee(refId) : null;
    if (!ref || ref.league_id !== competition.league_id) return { error: "This link has stopped working. Ask the organiser for a new one." };
    if (card.referee_id !== ref.id) return { error: "This game has been given to another referee." };
  } else if (!(await isLeagueOrganiser(competition.league_id))) {
    return { error: "Only the league’s organisers can do that." };
  }
  if (!(await competitionGames(competitionId)).some((g) => g.id === gameId)) return { error: "That game isn’t in the draw." };

  const next: ScoreCard = {
    ...card,
    home_in: names(input.home_in),
    away_in: names(input.away_in),
    ht_home: score(input.ht_home),
    ht_away: score(input.ht_away),
    ft_home: score(input.ft_home),
    ft_away: score(input.ft_away),
    notes: String(input.notes ?? "").trim().slice(0, 1000) || null,
  };
  const filled =
    next.home_in.length + next.away_in.length > 0 ||
    [next.ht_home, next.ht_away, next.ft_home, next.ft_away].some((n) => n !== null) ||
    !!next.notes;
  if (filled && !next.started_at) next.started_at = new Date().toISOString();
  if (send) {
    if (next.ft_home === null || next.ft_away === null) return { error: "Add the full-time score first." };
    next.submitted_at = new Date().toISOString();
  }
  await saveCard(next);

  // A sent card is the result (and a change to a sent card updates it).
  if (cardStatus(next) === "done") {
    await writeResult(competition, gameId, { home: next.ft_home!, away: next.ft_away! });
    revalidatePath("/", "layout");
  }
  refresh(competition.league_id);
  return { ok: true, card: next };
}

/** Takes a sent card back to unsent (organiser only), e.g. a score sent by mistake. */
export async function reopenScoreCard(competitionId: string, gameId: string) {
  const competition = await getCompetition(competitionId);
  if (!competition || !(await isLeagueOrganiser(competition.league_id))) return { error: "Only the league’s organisers can do that." };
  const card = await getCard(competitionId, gameId);
  if (!card?.submitted_at) return { ok: true };
  await saveCard({ ...card, submitted_at: null });
  await writeResult(competition, gameId, null);
  revalidatePath("/", "layout");
  refresh(competition.league_id);
  return { ok: true };
}
