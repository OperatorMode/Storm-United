import { cache } from "react";
import { check, db, readLocal } from "./store";
import type { ScoreCard } from "./score-cards";

// Results from referees' score cards (see score-cards.ts), kept apart so the
// league code can read them without importing the rest.

export async function listCards(competitionIds: string[]): Promise<ScoreCard[]> {
  if (!competitionIds.length) return [];
  try {
    const s = db();
    return s
      ? (check(await s.from("score_cards").select("*").in("competition_id", competitionIds)) as ScoreCard[])
      : ((await readLocal()).score_cards ?? []).filter((c) => competitionIds.includes(c.competition_id));
  } catch {
    return [];
  }
}

/** Full-time scores from sent cards (game id -> score), a competition's results until its source has them. */
export const cardScores = cache(async (competitionId: string): Promise<Record<string, { home: number; away: number }>> => {
  const out: Record<string, { home: number; away: number }> = {};
  for (const c of await listCards([competitionId])) {
    if (c.submitted_at && c.ft_home !== null && c.ft_away !== null) out[c.game_id] = { home: c.ft_home, away: c.ft_away };
  }
  return out;
});

