import type { Metadata } from "next";
import { headers } from "next/headers";
import { Card } from "@/components/Card";
import { refereeLinkToken } from "@/lib/session";
import { clashes, dayOf, leagueHub, pickNight, pitchOrder, shortCompetition } from "@/lib/score-cards";
import { listLeagues } from "@/lib/store";
import { formatDay, formatTime } from "@/lib/time";
import { pitchLabel } from "@/lib/league";
import { now as clockNow } from "@/lib/clock";
import { NightPicker, Progress, Segments } from "../ui";
import { Referees, RefSelect } from "../LeagueControls";

export const metadata: Metadata = { title: "Referees · Sidelnr", robots: { index: false } };

// Refs: the roster for a game night (a referee per pitch, or per game, with
// clashes shown), and the league's referees (paid or volunteer, their links,
// games done and pay for the season).
export default async function LeagueRefs({ params, searchParams }: PageProps<"/account/leagues/[id]/refs">) {
  const { id } = await params;
  const query = await searchParams;
  const [hub, league, h] = await Promise.all([leagueHub(id, clockNow()), listLeagues().then((ls) => ls.find((l) => l.id === id)!), headers()]);
  const { games, cardOf, cards, refs, tz, nights, today } = hub;
  const base = `/account/leagues/${id}/refs`;
  const people = query.view === "people" || refs.length === 0;
  const night = pickNight(nights, today, query.night);

  const views = (
    <Segments
      items={[
        { href: `${base}${night ? `?night=${night}` : ""}`, label: "Roster", on: !people },
        { href: `${base}?view=people`, label: `Referees (${refs.length})`, on: people },
      ]}
    />
  );

  if (people) {
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "sidelnr.app";
    const proto = host.startsWith("localhost") ? "http" : "https";
    const list = refs.map((r) => ({
      ...r,
      link: `${proto}://${host}/ref/${refereeLinkToken(r.id)}`,
      done: cards.filter((c) => c.referee_id === r.id && c.submitted_at).length,
    }));
    const owed = list.reduce((sum, r) => sum + (r.paid && r.fee !== null ? r.done * r.fee : 0), 0);
    return (
      <>
        {views}
        <Card title="Referees" aside={owed > 0 ? `$${owed.toFixed(2)} for the season` : undefined}>
          <Referees leagueId={id} refs={list} leagueName={league.short_name ?? league.name} />
        </Card>
        <p className="px-1 text-xs text-zinc-500">
          Each referee gets their own link: their games, and a score card for each. No account or app needed. Removing a referee stops their link.
        </p>
      </>
    );
  }

  if (!night) {
    return (
      <>
        {views}
        <Card title="Roster">
          <p className="text-sm text-zinc-500">No games in the draw yet.</p>
        </Card>
      </>
    );
  }

  const tonight = games.filter((g) => dayOf(g.kickoff, tz) === night);
  const pitches = [...new Set(tonight.map((g) => g.pitch ?? ""))].sort(pitchOrder);
  const clash = clashes(tonight, cardOf);
  const withRef = tonight.filter((g) => cardOf.get(g.key)?.referee_id).length;
  const options = refs.map((r) => ({ id: r.id, name: r.name }));
  // Who's on tonight, and how many games each.
  const load = refs
    .map((r) => ({ name: r.name, n: tonight.filter((g) => cardOf.get(g.key)?.referee_id === r.id).length }))
    .filter((r) => r.n > 0);

  return (
    <>
      {views}
      <NightPicker nights={nights} night={night} today={today} path={base} />
      <Card
        title={night === today ? "Tonight’s roster" : `Roster · ${formatDay(new Date(`${night}T12:00:00Z`), "UTC")}`}
        aside={`${withRef}/${tonight.length} games covered`}
      >
        <Progress done={withRef} total={tonight.length} />
        {load.length > 0 && <p className="mt-2 text-xs text-zinc-500">{load.map((r) => `${r.name.split(" ")[0]} ${r.n}`).join(" · ")}</p>}
        {clash.size > 0 && (
          <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">A referee is down for two games at the same time (marked below).</p>
        )}
      </Card>

      {pitches.map((p) => {
        const onPitch = tonight.filter((g) => (g.pitch ?? "") === p);
        const ids = [...new Set(onPitch.map((g) => cardOf.get(g.key)?.referee_id ?? ""))];
        const whole = ids.length === 1 ? ids[0] : "";
        return (
          <section key={p || "none"} className="rounded-2xl border border-zinc-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">{pitchLabel(p) || "No pitch"}</h2>
              <div className="w-44">
                <RefSelect
                  key={`${night}-${p}-${ids.join()}`}
                  leagueId={id}
                  keys={onPitch.map((g) => g.key)}
                  value={whole}
                  refs={options}
                  label={`Referee for the whole of ${pitchLabel(p) || "this pitch"}`}
                  placeholder={ids.length === 1 ? "Whole pitch: nobody" : "Whole pitch…"}
                />
              </div>
            </div>
            <ul className="divide-y divide-zinc-100 px-4">
              {onPitch.map((g) => {
                const refId = cardOf.get(g.key)?.referee_id ?? "";
                const bad = clash.has(g.key);
                return (
                  <li key={g.key} className="grid grid-cols-[3.5rem_1fr] items-center gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[3.5rem_1fr_11rem]">
                    <span className="text-sm font-semibold tabular-nums">{formatTime(g.kickoff, tz)}</span>
                    <span className="min-w-0 text-sm">
                      <span className="block truncate">
                        {g.home} <span className="text-zinc-400">v</span> {g.away}
                      </span>
                      <span className="text-xs text-zinc-500">{shortCompetition(g.competition)}</span>
                    </span>
                    <div className={`col-start-2 sm:col-start-3 ${bad ? "rounded-lg ring-2 ring-red-400" : ""}`}>
                      <RefSelect key={refId} leagueId={id} keys={[g.key]} value={refId} refs={options} label={`Referee for ${g.home} v ${g.away}`} />
                    </div>
                    {bad && <span className="col-start-2 text-xs text-red-600 sm:col-start-3">Also on another game at this time</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}
