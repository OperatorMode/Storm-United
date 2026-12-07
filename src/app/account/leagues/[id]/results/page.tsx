import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/Card";
import { competitionLadder, pitchLabel, poolTables, type LadderRow } from "@/lib/league";
import { isPoolStage } from "@/lib/events";
import { dayOf, leagueHub, shortCompetition, type CardGame } from "@/lib/score-cards";
import { formatTime } from "@/lib/time";
import { now as clockNow } from "@/lib/clock";
import { NightPicker, Segments } from "../ui";
import { CopyButton } from "../LeagueControls";

export const metadata: Metadata = { title: "Results · Sidelnr", robots: { index: false } };

// Results: a game night's scores by age group (to copy into the league's own
// site), cards or injuries from the referees, and each age group's ladder.
export default async function LeagueResults({ params, searchParams }: PageProps<"/account/leagues/[id]/results">) {
  const { id } = await params;
  const query = await searchParams;
  const hub = await leagueHub(id, clockNow());
  const { games, cardOf, refs, tz, nights, today, competitions } = hub;
  const base = `/account/leagues/${id}`;
  const ladders = query.view === "ladder";
  const event = competitions.length > 0 && competitions.every((c) => c.kind === "tournament");
  // Results are for nights that have happened (or tonight).
  const past = nights.filter((d) => d <= today);
  const shownNight = typeof query.night === "string" && nights.includes(query.night) ? query.night : (past.at(-1) ?? nights[0] ?? null);

  const views = (
    <Segments
      items={[
        { href: `${base}/results${shownNight ? `?night=${shownNight}` : ""}`, label: event ? "Results" : "Game night", on: !ladders },
        { href: `${base}/results?view=ladder`, label: event ? "Pools and finals" : "Ladders", on: ladders },
      ]}
    />
  );

  if (ladders) {
    const group = competitions.find((c) => c.id === query.group) ?? competitions[0];
    const groupTabs = competitions.length > 1 && (
      <Segments items={competitions.map((c) => ({ href: `${base}/results?view=ladder&group=${c.id}`, label: shortCompetition(c), on: c.id === group?.id }))} />
    );
    if (event && group) {
      const mine = games.filter((g) => g.competition.id === group.id);
      const withScore = mine.map((g) => {
        const c = cardOf.get(g.key);
        const score = c?.submitted_at && c.ft_home !== null && c.ft_away !== null ? { home: c.ft_home, away: c.ft_away } : (g.score ?? null);
        return { ...g, stage: g.stage ?? null, score };
      });
      const tables = poolTables(withScore, { win: group.points_win, draw: group.points_draw });
      const finals = withScore.filter((g) => !isPoolStage(g.stage));
      return (
        <>
          {views}
          {groupTabs}
          {tables.map((t) => (
            <LadderTable key={t.stage} title={t.stage} rows={t.rows} />
          ))}
          {!tables.length && (
            <Card title="Pools">
              <p className="text-sm text-zinc-500">No pools yet. Put the teams in pools on the age group’s page.</p>
            </Card>
          )}
          {finals.length > 0 && (
            <Card title="Finals">
              <ul className="divide-y divide-zinc-100 text-sm">
                {finals.map((g) => (
                  <li key={g.key} className="py-2">
                    <div className="text-xs text-zinc-500">
                      {g.stage ?? "Final"} · {formatTime(g.kickoff, tz)}
                      {g.pitch ? ` · ${pitchLabel(g.pitch)}` : ""}
                    </div>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <span className="truncate text-right">{g.home}</span>
                      <span className="rounded-md bg-zinc-900 px-2 py-0.5 text-center font-semibold tabular-nums text-white">
                        {g.score ? `${g.score.home}–${g.score.away}` : "v"}
                      </span>
                      <span className="truncate">{g.away}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <p className="px-1 text-xs text-zinc-500">From the results and the referees’ cards, as they come in.</p>
        </>
      );
    }
    const rows = group ? await competitionLadder(group.id) : [];
    return (
      <>
        {views}
        {groupTabs}
        <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <table className="w-full text-sm tabular-nums">
            <thead className="bg-zinc-50 text-xs text-zinc-500">
              <tr>
                <th className="py-2 pl-4 text-left font-medium">#</th>
                <th className="py-2 text-left font-medium">Team</th>
                <th className="px-1 py-2 font-medium">P</th>
                <th className="px-1 py-2 font-medium">W</th>
                <th className="px-1 py-2 font-medium">D</th>
                <th className="px-1 py-2 font-medium">L</th>
                <th className="px-1 py-2 font-medium">GD</th>
                <th className="py-2 pr-4 text-right font-medium">Pts</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.team} className="border-t border-zinc-100">
                  <td className="py-2 pl-4 text-zinc-400">{i + 1}</td>
                  <td className="max-w-36 truncate py-2 font-medium">{r.team}</td>
                  <td className="px-1 py-2 text-center">{r.p}</td>
                  <td className="px-1 py-2 text-center">{r.w}</td>
                  <td className="px-1 py-2 text-center">{r.d}</td>
                  <td className="px-1 py-2 text-center">{r.l}</td>
                  <td className="px-1 py-2 text-center">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                  <td className="py-2 pr-4 text-right font-semibold">{r.pts}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="p-4 text-sm text-zinc-500">No results yet.</p>}
        </section>
        <p className="px-1 text-xs text-zinc-500">Worked out from the results, the referees’ cards included. Finals don’t count.</p>
      </>
    );
  }

  if (!shownNight) {
    return (
      <>
        {views}
        <Card title="Results">
          <p className="text-sm text-zinc-500">No games played yet.</p>
        </Card>
      </>
    );
  }

  const tonight = games.filter((g) => dayOf(g.kickoff, tz) === shownNight);
  const scoreOf = (g: CardGame) => {
    const c = cardOf.get(g.key);
    if (c?.submitted_at && c.ft_home !== null && c.ft_away !== null)
      return { h: c.ft_home, a: c.ft_away, ht: c.ht_home !== null && c.ht_away !== null ? `${c.ht_home}–${c.ht_away}` : null };
    return g.score ? { h: g.score.home, a: g.score.away, ht: null } : null;
  };
  const inGames = tonight.filter((g) => scoreOf(g));
  const waiting = tonight.filter((g) => !scoreOf(g));
  const text = competitions
    .map((c) => {
      const mine = inGames.filter((g) => g.competition.id === c.id);
      if (!mine.length) return null;
      const lines = mine.map((g) => {
        const s = scoreOf(g)!;
        return `${g.home} ${s.h}–${s.a} ${g.away}${s.ht ? ` (HT ${s.ht})` : ""}`;
      });
      return `${shortCompetition(c)}${mine[0].round !== null ? ` · Round ${mine[0].round}` : ""}\n${lines.join("\n")}`;
    })
    .filter(Boolean)
    .join("\n\n");
  const notes = tonight.filter((g) => cardOf.get(g.key)?.notes);
  const refName = (refId: string | null | undefined) => refs.find((r) => r.id === refId)?.name ?? null;

  return (
    <>
      {views}
      <NightPicker nights={past.length ? past : nights} night={shownNight} today={today} path={`${base}/results`} />

      <Card title="Results" aside={inGames.length > 0 && <CopyButton text={text} label="Copy all" />}>
        {inGames.length === 0 ? (
          <p className="text-sm text-zinc-500">No results in yet. They show here as the referees send their cards.</p>
        ) : (
          <div className="space-y-4">
            {competitions.map((c) => {
              const mine = inGames.filter((g) => g.competition.id === c.id);
              if (!mine.length) return null;
              return (
                <div key={c.id}>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{c.name}</div>
                  <ul className="divide-y divide-zinc-100">
                    {mine.map((g) => {
                      const s = scoreOf(g)!;
                      return (
                        <li key={g.key} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-2 text-sm">
                          <span className={`truncate text-right ${s.h > s.a ? "font-semibold" : ""}`}>{g.home}</span>
                          <span className="rounded-md bg-zinc-900 px-2 py-0.5 text-center font-semibold tabular-nums text-white">
                            {s.h}–{s.a}
                          </span>
                          <span className={`truncate ${s.a > s.h ? "font-semibold" : ""}`}>{g.away}</span>
                          {s.ht && <span className="col-span-3 -mt-1 text-center text-[11px] text-zinc-400">HT {s.ht}</span>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {waiting.length > 0 && (
        <Card title="Not in yet" aside={`${waiting.length}`}>
          <ul className="divide-y divide-zinc-100 text-sm">
            {waiting.map((g) => (
              <li key={g.key}>
                <Link href={`${base}/cards/${encodeURIComponent(g.competition.id)}/${encodeURIComponent(g.id)}`} className="flex items-center gap-3 py-2">
                  <span className="w-14 shrink-0 font-semibold tabular-nums">{formatTime(g.kickoff, tz)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {g.home} v {g.away}
                  </span>
                  <span className="shrink-0 text-xs text-zinc-500">{refName(cardOf.get(g.key)?.referee_id)?.split(" ")[0] ?? "No referee"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {notes.length > 0 && (
        <Card title="Cards or injuries">
          <ul className="space-y-3 text-sm">
            {notes.map((g) => (
              <li key={g.key} className="rounded-xl bg-amber-50 p-3">
                <div className="text-xs text-amber-900/70">
                  {shortCompetition(g.competition)} · {pitchLabel(g.pitch)} {formatTime(g.kickoff, tz)} · {g.home} v {g.away}
                  {refName(cardOf.get(g.key)?.referee_id) ? ` · ${refName(cardOf.get(g.key)?.referee_id)}` : ""}
                </div>
                <div className="mt-0.5 whitespace-pre-wrap text-amber-950">{cardOf.get(g.key)!.notes}</div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function LadderTable({ title, rows }: { title: string; rows: LadderRow[] }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
      <div className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</div>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-zinc-500">
          <tr>
            <th className="py-1.5 pl-4 text-left font-medium">#</th>
            <th className="py-1.5 text-left font-medium">Team</th>
            <th className="px-1 py-1.5 font-medium">P</th>
            <th className="px-1 py-1.5 font-medium">W</th>
            <th className="px-1 py-1.5 font-medium">D</th>
            <th className="px-1 py-1.5 font-medium">L</th>
            <th className="px-1 py-1.5 font-medium">GD</th>
            <th className="py-1.5 pr-4 text-right font-medium">Pts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.team} className="border-t border-zinc-100">
              <td className="py-2 pl-4 text-zinc-400">{i + 1}</td>
              <td className="max-w-36 truncate py-2 font-medium">{r.team}</td>
              <td className="px-1 py-2 text-center">{r.p}</td>
              <td className="px-1 py-2 text-center">{r.w}</td>
              <td className="px-1 py-2 text-center">{r.d}</td>
              <td className="px-1 py-2 text-center">{r.l}</td>
              <td className="px-1 py-2 text-center">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
              <td className="py-2 pr-4 text-right font-semibold">{r.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
