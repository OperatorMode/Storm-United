import type { Metadata } from "next";
import Link from "next/link";
import { SidelnrLink } from "@/components/SidelnrLink";
import { refereeIdFromToken } from "@/lib/session";
import { cardStatus, dayOf, gameKey, getReferee, leagueGames, listRefereeCards, shortCompetition } from "@/lib/score-cards";
import { listLeagues } from "@/lib/store";
import { formatDay, formatTime } from "@/lib/time";
import { pitchLabel } from "@/lib/league";
import { now as clockNow } from "@/lib/clock";
import { StatusChip } from "@/components/CardStatusChip";
import { Stopped } from "../Stopped";

export const metadata: Metadata = { title: "My games to referee · Sidelnr", robots: { index: false } };

// A referee's own page (their private link): the games they're down for, each
// opening its score card.
export default async function RefereePage({ params }: PageProps<"/ref/[token]">) {
  const { token } = await params;
  const refId = refereeIdFromToken(token);
  const ref = refId ? await getReferee(refId) : null;
  if (!ref) return <Stopped />;

  const [cards, { games, tz }, leagues] = await Promise.all([listRefereeCards(ref.id), leagueGames(ref.league_id), listLeagues()]);
  const league = leagues.find((l) => l.id === ref.league_id);
  const byKey = new Map(cards.map((c) => [gameKey(c.competition_id, c.game_id), c]));
  const today = dayOf(clockNow(), tz);
  // Today's and later games, and the last week's (to fix a card sent with a mistake).
  const weekAgo = dayOf(new Date(clockNow().getTime() - 7 * 86400_000), tz);
  const mine = games.filter((g) => byKey.has(g.key) && dayOf(g.kickoff, tz) >= weekAgo);
  const days = [...new Set(mine.map((g) => dayOf(g.kickoff, tz)))];
  const upcoming = days.filter((d) => d >= today);
  const past = days.filter((d) => d < today).reverse();

  const list = (day: string) => (
    <section key={day} className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
        {day === today ? "Today" : formatDay(mine.find((g) => dayOf(g.kickoff, tz) === day)!.kickoff, tz)}
      </h2>
      <ul className="divide-y divide-zinc-100">
        {mine
          .filter((g) => dayOf(g.kickoff, tz) === day)
          .map((g) => (
            <li key={g.key}>
              <Link href={`/ref/${token}/${encodeURIComponent(g.competition.id)}/${encodeURIComponent(g.id)}`} className="flex items-center gap-3 py-2.5">
                <span className="w-16 shrink-0 text-sm font-semibold">{formatTime(g.kickoff, tz)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {g.home} v {g.away}
                  </span>
                  <span className="block text-xs text-zinc-500">
                    {[pitchLabel(g.pitch), shortCompetition(g.competition), g.round !== null ? `Round ${g.round}` : g.stage].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <StatusChip status={cardStatus(byKey.get(g.key))} />
              </Link>
            </li>
          ))}
      </ul>
    </section>
  );

  return (
    <div className="mx-auto max-w-md space-y-4 p-4 pb-10">
      <SidelnrLink className="text-sm text-zinc-900" />
      <div>
        <h1 className="text-xl font-semibold">Hi {ref.name.split(" ")[0]}</h1>
        <p className="text-sm text-zinc-500">
          Your games to referee{league ? ` for ${league.short_name ?? league.name}` : ""}. Tap a game for its score card.
        </p>
      </div>
      {upcoming.length === 0 && past.length === 0 && (
        <p className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600">No games for you yet. The organiser adds them, and they show here.</p>
      )}
      {upcoming.map(list)}
      {past.length > 0 && <h2 className="pt-2 text-sm font-semibold text-zinc-500">Earlier</h2>}
      {past.map(list)}
      <p className="text-xs text-zinc-400">Keep this link to yourself: it’s how you send your score cards. Add it to your home screen to find it on the night.</p>
    </div>
  );
}
