import type { Metadata } from "next";
import Link from "next/link";
import { competitionTeams } from "@/lib/league";
import { leagueHub, shortCompetition } from "@/lib/score-cards";
import { getPlayers, listLeagues, listTeams } from "@/lib/store";
import { now as clockNow } from "@/lib/clock";
import { Segments } from "../ui";

export const metadata: Metadata = { title: "Teams · Sidelnr", robots: { index: false } };

// Teams: each age group's teams, their games this season, and whether they
// run their team on Sidelnr (so their families get the draw, results and news).
export default async function LeagueTeams({ params, searchParams }: PageProps<"/account/leagues/[id]/teams">) {
  const { id } = await params;
  const [hub, league, sidelnrTeams] = await Promise.all([leagueHub(id, clockNow()), listLeagues().then((ls) => ls.find((l) => l.id === id)!), listTeams()]);
  const { competitions, games, cardOf } = hub;
  const base = `/account/leagues/${id}/teams`;
  const asked = (await searchParams).group;
  const group = competitions.find((c) => c.id === asked) ?? competitions[0];
  if (!group) return <p className="text-sm text-zinc-500">No age groups yet.</p>;

  const names = await competitionTeams(group.id);
  const rows = await Promise.all(
    names.map(async (name) => {
      const team = sidelnrTeams.find((t) => t.competition_id === group.id && t.league_name === name && t.kind !== "event");
      const players = team ? (await getPlayers(team.id)).filter((p) => p.active && !p.pending).length : null;
      const theirs = games.filter((g) => g.competition.id === group.id && (g.home === name || g.away === name));
      const played = theirs.filter((g) => g.score || cardOf.get(g.key)?.submitted_at).length;
      return { name, team, players, played, total: theirs.length };
    }),
  );
  const onSidelnr = rows.filter((r) => r.team).length;

  return (
    <>
      {competitions.length > 1 && (
        <Segments items={competitions.map((c) => ({ href: `${base}?group=${c.id}`, label: shortCompetition(c), on: c.id === group.id }))} />
      )}
      <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="flex items-baseline justify-between gap-3 border-b border-zinc-100 px-4 py-3">
          <h2 className="font-semibold">{group.name}</h2>
          <span className="text-xs text-zinc-500">
            {rows.length} teams · {onSidelnr} on Sidelnr
          </span>
        </div>
        <ul className="divide-y divide-zinc-100 px-4">
          {rows.map((r) => (
            <li key={r.name} className="flex items-center gap-3 py-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-zinc-100 text-xs font-bold text-zinc-600">
                {r.name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join("")
                  .toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.name}</span>
                <span className="block text-xs text-zinc-500">
                  {r.played}/{r.total} games played
                  {r.players !== null ? ` · ${r.players} players` : ""}
                </span>
              </span>
              {r.team ? (
                <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">On Sidelnr</span>
              ) : (
                <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-500">Not yet</span>
              )}
            </li>
          ))}
        </ul>
      </section>
      {league.source === "manual" ? (
        <Link href={`/account/competitions/${group.id}`} className="block rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-center text-sm font-semibold">
          Add or rename {shortCompetition(group)} teams
        </Link>
      ) : (
        <p className="px-1 text-xs text-zinc-500">
          Teams come from {league.website ? new URL(league.website).hostname : "the league’s website"}. A team on Sidelnr gets the draw, results and
          your news on its families’ phones, and its squad shows on the referee’s score card.
        </p>
      )}
    </>
  );
}
