import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/Card";
import { StatusChip } from "@/components/CardStatusChip";
import { cardStatus, dayOf, leagueHub, pickNight, pitchOrder, shortCompetition } from "@/lib/score-cards";
import { listLeagues } from "@/lib/store";
import { formatTime } from "@/lib/time";
import { pitchLabel } from "@/lib/league";
import { now as clockNow } from "@/lib/clock";
import { NightPicker } from "../ui";

export const metadata: Metadata = { title: "Games · Sidelnr", robots: { index: false } };

// Games: one game night by pitch. Each game with its referee and its card; tap for the card.
export default async function LeagueGames({ params, searchParams }: PageProps<"/account/leagues/[id]/games">) {
  const { id } = await params;
  const [hub, league] = await Promise.all([leagueHub(id, clockNow()), listLeagues().then((ls) => ls.find((l) => l.id === id)!)]);
  const { games, cardOf, refs, tz, nights, today, competitions } = hub;
  const base = `/account/leagues/${id}`;
  const night = pickNight(nights, today, (await searchParams).night);
  const manual = league.source === "manual";

  if (!night) {
    return (
      <Card title="Games">
        <p className="text-sm text-zinc-500">No games in the draw yet.</p>
        {manual && <DrawLinks competitions={competitions.map((c) => ({ id: c.id, name: shortCompetition(c) }))} />}
      </Card>
    );
  }

  const tonight = games.filter((g) => dayOf(g.kickoff, tz) === night);
  const pitches = [...new Set(tonight.map((g) => g.pitch ?? ""))].sort(pitchOrder);
  const status = (key: string) => cardStatus(cardOf.get(key));
  const sent = tonight.filter((g) => status(g.key) === "done").length;
  const refName = (refId: string | null | undefined) => refs.find((r) => r.id === refId)?.name.split(" ")[0] ?? null;

  return (
    <>
      <NightPicker nights={nights} night={night} today={today} path={`${base}/games`} />
      <p className="text-sm text-zinc-500">
        {tonight.length} games on {pitches.length} {pitches.length === 1 ? "pitch" : "pitches"} · {sent} of {tonight.length} cards sent
      </p>

      {pitches.map((p) => (
        <Card key={p || "none"} title={pitchLabel(p) || "No pitch"}>
          <ul className="-my-1 divide-y divide-zinc-100">
            {tonight
              .filter((g) => (g.pitch ?? "") === p)
              .map((g) => {
                const c = cardOf.get(g.key);
                const done = status(g.key) === "done";
                const ref = refName(c?.referee_id);
                return (
                  <li key={g.key}>
                    <Link
                      href={`${base}/cards/${encodeURIComponent(g.competition.id)}/${encodeURIComponent(g.id)}`}
                      className="flex items-center gap-3 py-2.5"
                    >
                      <span className="w-14 shrink-0 text-sm font-semibold tabular-nums">{formatTime(g.kickoff, tz)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-1.5 text-[15px] font-medium leading-snug">
                          <span className="min-w-0 truncate">{g.home}</span>
                          <span className={done ? "shrink-0 font-bold tabular-nums" : "shrink-0 text-zinc-400"}>
                            {done ? `${c!.ft_home}–${c!.ft_away}` : g.score ? `${g.score.home}–${g.score.away}` : "v"}
                          </span>
                          <span className="min-w-0 truncate">{g.away}</span>
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500">
                          <span className="rounded bg-zinc-100 px-1.5 py-px font-medium text-zinc-700">{shortCompetition(g.competition)}</span>
                          {g.competition.kind === "tournament" && g.stage ? g.stage : g.round !== null ? `Rd ${g.round}` : g.stage}
                          <span>·</span>
                          {ref ? <span>{ref}</span> : <span className="font-medium text-amber-700">No referee</span>}
                          {c?.notes && <span title="Cards or injuries">· ⚠</span>}
                        </span>
                      </span>
                      <StatusChip status={status(g.key)} />
                    </Link>
                  </li>
                );
              })}
          </ul>
        </Card>
      ))}

      {manual ? (
        <Card title="The draw">
          <DrawLinks competitions={competitions.map((c) => ({ id: c.id, name: shortCompetition(c) }))} />
        </Card>
      ) : (
        <p className="px-1 text-xs text-zinc-500">The draw comes from {league.website ? new URL(league.website).hostname : "the league’s website"}, so games are changed there.</p>
      )}
    </>
  );
}

function DrawLinks({ competitions }: { competitions: { id: string; name: string }[] }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-zinc-500">Add, move or import games for each age group:</p>
      <div className="flex flex-wrap gap-2">
        {competitions.map((c) => (
          <Link key={c.id} href={`/account/competitions/${c.id}`} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium">
            {c.name} draw
          </Link>
        ))}
      </div>
    </div>
  );
}
