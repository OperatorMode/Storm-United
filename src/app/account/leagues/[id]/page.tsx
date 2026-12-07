import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/Card";
import { clashes, dayOf, leagueHub, shortCompetition } from "@/lib/score-cards";
import { listLeagues, listTeams } from "@/lib/store";
import { formatDay } from "@/lib/time";
import { now as clockNow } from "@/lib/clock";
import { Progress, Stat } from "./ui";
import { EventHome } from "./EventHome";

export const metadata: Metadata = { title: "League · Sidelnr", robots: { index: false } };

// League Home: the next game night at a glance, what needs doing, the season so far.
export default async function LeagueHome({ params }: PageProps<"/account/leagues/[id]">) {
  const { id } = await params;
  const [hub, league, teams] = await Promise.all([leagueHub(id, clockNow()), listLeagues().then((ls) => ls.find((l) => l.id === id)!), listTeams()]);
  const { games, cardOf, refs, tz, nextNight, lastNight, competitions } = hub;
  if (competitions.length && competitions.every((c) => c.kind === "tournament")) return <EventHome id={id} hub={hub} league={league} />;
  const base = `/account/leagues/${id}`;
  const on = (night: string | null) => (night ? games.filter((g) => dayOf(g.kickoff, tz) === night) : []);
  const next = on(nextNight);
  const last = on(lastNight);
  const withRef = next.filter((g) => cardOf.get(g.key)?.referee_id).length;
  const sentNext = next.filter((g) => cardOf.get(g.key)?.submitted_at).length;
  const clash = clashes(next, cardOf);
  const missing = last.filter((g) => !cardOf.get(g.key)?.submitted_at);
  const injuries = [...next, ...last].filter((g) => cardOf.get(g.key)?.notes);
  const pitches = new Set(next.map((g) => g.pitch ?? "")).size;
  const played = games.filter((g) => g.score || cardOf.get(g.key)?.submitted_at).length;
  const onSidelnr = teams.filter((t) => competitions.some((c) => c.id === t.competition_id) && t.kind !== "event").length;
  const fromWebsite = league.source !== "manual";
  const night = (d: string) => (d === hub.today ? "Tonight" : formatDay(new Date(`${d}T12:00:00Z`), "UTC"));

  const todo: { text: string; href: string; tone: "warn" | "info" }[] = [];
  if (!refs.length) todo.push({ text: "Add your referees, then give each pitch one", href: `${base}/refs?view=people`, tone: "warn" });
  if (next.length && withRef < next.length)
    todo.push({ text: `${next.length - withRef} ${next.length - withRef === 1 ? "game has" : "games have"} no referee ${nextNight === hub.today ? "tonight" : `on ${night(nextNight!)}`}`, href: `${base}/refs?night=${nextNight}`, tone: "warn" });
  if (clash.size) todo.push({ text: `A referee is down for two games at the same time`, href: `${base}/refs?night=${nextNight}`, tone: "warn" });
  if (missing.length)
    todo.push({ text: `${missing.length} score ${missing.length === 1 ? "card" : "cards"} not in from ${night(lastNight!)}`, href: `${base}/games?night=${lastNight}`, tone: "warn" });
  if (injuries.length) todo.push({ text: `${injuries.length} ${injuries.length === 1 ? "card mentions" : "cards mention"} cards or injuries`, href: `${base}/results?night=${dayOf(injuries[0].kickoff, tz)}`, tone: "info" });

  return (
    <>
      <Card title={nextNight ? (nextNight === hub.today ? "Tonight" : "Next game night") : "Game nights"} aside={nextNight ? night(nextNight) : undefined}>
        {nextNight ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <Stat value={next.length} label={`games · ${pitches} ${pitches === 1 ? "pitch" : "pitches"}`} />
              <Stat value={`${withRef}/${next.length}`} label="with a referee" tone={withRef === next.length ? "good" : "warn"} />
              <Stat value={`${sentNext}/${next.length}`} label="cards sent" tone={sentNext === next.length ? "good" : "plain"} />
            </div>
            <Progress done={withRef} total={next.length} />
            <div className="grid grid-cols-2 gap-2 text-sm font-semibold">
              <Link href={`${base}/refs?night=${nextNight}`} className="rounded-xl bg-zinc-900 px-3 py-2.5 text-center text-white">
                Referee roster
              </Link>
              <Link href={`${base}/games?night=${nextNight}`} className="rounded-xl border border-zinc-300 px-3 py-2.5 text-center">
                Games and cards
              </Link>
            </div>
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No games coming up.</p>
        )}
      </Card>

      <Card title="To do">
        {todo.length ? (
          <ul className="divide-y divide-zinc-100">
            {todo.map((t) => (
              <li key={t.text}>
                <Link href={t.href} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className={`size-2 shrink-0 rounded-full ${t.tone === "warn" ? "bg-amber-500" : "bg-sky-500"}`} />
                  <span className="flex-1">{t.text}</span>
                  <span className="text-zinc-400">›</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-emerald-700">All done: every game has a referee and every card is in.</p>
        )}
      </Card>

      <Card title="Season">
        <div className="grid grid-cols-2 gap-2">
          <Stat value={competitions.length} label="age groups" />
          <Stat value={`${played}/${games.length}`} label="games played" />
          <Stat value={refs.length} label={refs.length === 1 ? "referee" : "referees"} />
          <Stat value={onSidelnr} label="teams on Sidelnr" />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {competitions.map((c) => (
            <Link key={c.id} href={`${base}/teams?group=${c.id}`} className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium">
              {shortCompetition(c)}
            </Link>
          ))}
        </div>
        {fromWebsite && (
          <p className="mt-3 text-xs text-zinc-500">
            The draw and teams come from {league.website ? new URL(league.website).hostname : "the league’s website"}. Sidelnr adds the referees and
            score cards, and uses a card’s score until the website has it.
          </p>
        )}
      </Card>
    </>
  );
}
