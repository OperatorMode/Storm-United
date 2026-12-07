import Link from "next/link";
import { headers } from "next/headers";
import { Card } from "@/components/Card";
import { clashes, dayOf, shortCompetition, type leagueHub } from "@/lib/score-cards";
import { listEntries } from "@/lib/entries";
import { listCompetitionTeamNames } from "@/lib/fixtures";
import { isPoolStage } from "@/lib/events";
import { formatIsoDate } from "@/lib/time";
import type { LeagueRow } from "@/lib/store";
import { Progress, Stat } from "./ui";
import { CopyButton } from "./LeagueControls";

type Hub = Awaited<ReturnType<typeof leagueHub>>;

// An event's Home: the day at a glance, getting ready (entries, draw,
// referees, sharing), what needs doing, and each age group.
export async function EventHome({ id, hub, league }: { id: string; hub: Hub; league: LeagueRow }) {
  const { games, cardOf, refs, tz, competitions, today } = hub;
  const base = `/account/leagues/${id}`;
  const [entries, teamLists] = await Promise.all([
    listEntries(id),
    Promise.all(competitions.map(async (c) => [c.id, await listCompetitionTeamNames(c.id)] as const)),
  ]);
  const teamsIn = new Map(teamLists);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;

  const date = competitions.map((c) => c.season).find((s): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)) ?? null;
  const days = date ? Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null;
  const when = days === null ? "Date to be set" : days === 0 ? "Today" : days === 1 ? "Tomorrow" : days > 1 ? `In ${days} days` : "Finished";
  const onTheDay = days === 0 || (days !== null && days < 0 && games.some((g) => dayOf(g.kickoff, tz) === today));

  const pending = entries.filter((e) => e.status === "pending");
  const teamCount = [...teamsIn.values()].reduce((n, l) => n + l.length, 0);
  const players = entries.filter((e) => e.kind === "team" && e.status === "accepted").reduce((n, e) => n + e.players.length, 0);
  const volunteers = entries.filter((e) => e.kind === "volunteer" && e.status === "accepted").length;
  const withRef = games.filter((g) => cardOf.get(g.key)?.referee_id).length;
  const sent = games.filter((g) => cardOf.get(g.key)?.submitted_at).length;
  const clash = clashes(games, cardOf);
  const injuries = games.filter((g) => cardOf.get(g.key)?.notes);
  const gamesOf = (cid: string) => games.filter((g) => g.competition.id === cid);
  const undrawn = competitions.filter((c) => !gamesOf(c.id).some((g) => isPoolStage(g.stage)));

  const steps = [
    {
      done: teamCount > 0,
      title: "Get the teams in",
      text: league.registration_open
        ? `The entry form is open. ${teamCount} ${teamCount === 1 ? "team" : "teams"} in so far.`
        : "Open the entry form, add teams yourself, or import a Google Sheet.",
      href: `${base}/entries`,
    },
    {
      done: competitions.length > 0 && undrawn.length === 0,
      title: "Build the draw",
      text: undrawn.length ? `Put the teams in pools: ${undrawn.map(shortCompetition).join(", ")} still to do.` : `${games.length} games drawn across the pitches.`,
      href: undrawn.length ? `/account/competitions/${undrawn[0].id}` : `${base}/games`,
    },
    {
      done: games.length > 0 && withRef === games.length,
      title: "Give every game a referee",
      text: games.length ? `${withRef} of ${games.length} games have one.` : "Once the draw is built.",
      href: refs.length ? `${base}/refs` : `${base}/refs?view=people`,
    },
    {
      done: false,
      title: "Share the results page",
      text: "Everyone follows the draw, scores and pool tables live on the day.",
      href: `/events/${id}`,
    },
  ];

  const todo: { text: string; href: string; tone: "warn" | "info" }[] = [];
  if (pending.length)
    todo.push({ text: `${pending.length} ${pending.length === 1 ? "entry" : "entries"} to accept`, href: `${base}/entries${pending.every((e) => e.kind === "volunteer") ? "?view=volunteers" : ""}`, tone: "warn" });
  if (games.length && withRef < games.length) todo.push({ text: `${games.length - withRef} ${games.length - withRef === 1 ? "game has" : "games have"} no referee`, href: `${base}/refs`, tone: "warn" });
  if (clash.size) todo.push({ text: "A referee is down for two games at the same time", href: `${base}/refs`, tone: "warn" });
  if (injuries.length) todo.push({ text: `${injuries.length} ${injuries.length === 1 ? "card mentions" : "cards mention"} cards or injuries`, href: `${base}/results`, tone: "info" });

  return (
    <>
      <Card title={onTheDay ? "Game day" : "The day"} aside={when}>
        <div className="space-y-3">
          {date && (
            <p className="text-sm text-zinc-600">
              {formatIsoDate(date, tz)}
              {league.venue ? ` · ${league.venue}` : ""}
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Stat value={teamCount} label={teamCount === 1 ? "team" : "teams"} />
            <Stat value={players} label="players" />
            <Stat value={volunteers} label={volunteers === 1 ? "volunteer" : "volunteers"} />
          </div>
          {games.length > 0 && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Stat value={games.length} label="games" />
                <Stat value={`${withRef}/${games.length}`} label="with a referee" tone={withRef === games.length ? "good" : "warn"} />
                <Stat value={`${sent}/${games.length}`} label="cards sent" tone={sent === games.length ? "good" : "plain"} />
              </div>
              <Progress done={onTheDay ? sent : withRef} total={games.length} />
            </>
          )}
        </div>
      </Card>

      {todo.length > 0 && (
        <Card title="To do">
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
        </Card>
      )}

      {!onTheDay && (
        <Card title="Getting ready">
          <ol className="space-y-1">
            {steps.map((s, i) => (
              <li key={s.title}>
                <Link href={s.href} className="flex items-start gap-3 rounded-xl px-1 py-2">
                  <span
                    className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                      s.done ? "bg-emerald-500 text-white" : "border-2 border-zinc-300 text-zinc-500"
                    }`}
                  >
                    {s.done ? "✓" : i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{s.title}</span>
                    <span className="block text-sm text-zinc-500">{s.text}</span>
                  </span>
                  <span className="pt-1 text-zinc-400">›</span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <Card title="Age groups" aside={`${competitions.length}`}>
        <ul className="divide-y divide-zinc-100">
          {competitions.map((c) => {
            const n = teamsIn.get(c.id)?.length ?? 0;
            const g = gamesOf(c.id);
            return (
              <li key={c.id}>
                <Link href={`/account/competitions/${c.id}`} className="flex items-center gap-3 py-2.5">
                  <span className="jersey grid size-10 shrink-0 place-items-center rounded-xl text-xs font-bold">{shortCompetition(c).slice(0, 4)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="block text-xs text-zinc-500">
                      {n} {n === 1 ? "team" : "teams"} · {g.length ? `${g.length} ${g.length === 1 ? "game" : "games"}` : "no draw yet"}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-medium text-zinc-500">Pools & draw ›</span>
                </Link>
              </li>
            );
          })}
        </ul>
        {competitions[0] && (
          <Link href={`/account/competitions/${competitions[0].id}#add-division`} className="mt-2 block text-sm font-medium underline">
            + Add an age group
          </Link>
        )}
      </Card>

      <Card title="Share">
        <ul className="space-y-2 text-sm">
          <li className="flex items-center gap-2 rounded-xl bg-zinc-50 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Entry form</span>
              <span className="block text-xs text-zinc-500">{league.registration_open ? "Open: teams and volunteers enter here" : "Closed: open it under Entries"}</span>
            </span>
            <CopyButton text={`${origin}/register/${id}`} label="Copy link" />
          </li>
          <li className="flex items-center gap-2 rounded-xl bg-zinc-50 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Live results page</span>
              <span className="block text-xs text-zinc-500">The draw, scores and pool tables</span>
            </span>
            <CopyButton text={`${origin}/events/${id}`} label="Copy link" />
          </li>
        </ul>
      </Card>
    </>
  );
}
