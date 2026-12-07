import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SidelnrLink } from "@/components/SidelnrLink";
import { currentManagerId, isSuperAdmin } from "@/lib/session";
import { isLeagueOrganiser } from "@/app/score-card-actions";
import { listLeagues } from "@/lib/store";
import { dayOf, leagueHub } from "@/lib/score-cards";
import { now as clockNow } from "@/lib/clock";
import { LeagueTabBar } from "./LeagueTabBar";

// The league workspace (organisers): a header with the league's name and a
// bottom menu, like a team's Manager's Corner. Each tab is its own page.
export default async function LeagueLayout({ params, children }: LayoutProps<"/account/leagues/[id]">) {
  const { id } = await params;
  if (!(await currentManagerId()) && !(await isSuperAdmin())) redirect(`/login?next=/account/leagues/${id}`);
  if (!(await isLeagueOrganiser(id))) notFound();
  const league = (await listLeagues()).find((l) => l.id === id);
  if (!league) notFound();

  // Badges: next night's games without a referee; last night's cards not in.
  const hub = await leagueHub(id, clockNow());
  const on = (night: string | null) => (night ? hub.games.filter((g) => dayOf(g.kickoff, hub.tz) === night) : []);
  const noRef = on(hub.nextNight).filter((g) => !hub.cardOf.get(g.key)?.referee_id).length;
  const missing = on(hub.lastNight).filter((g) => !hub.cardOf.get(g.key)?.submitted_at).length;

  return (
    <div className="mx-auto min-h-dvh max-w-md pb-24 sm:max-w-2xl">
      <header className="jersey px-4 pb-4 pt-[calc(env(safe-area-inset-top)+1rem)]">
        <div className="flex items-center justify-between gap-3">
          <SidelnrLink className="text-on-team" />
          <Link href="/account/leagues" className="text-xs text-on-team/70 underline">
            My leagues
          </Link>
        </div>
        <div className="mt-3 text-xs uppercase tracking-widest text-on-team/60">League manager</div>
        <h1 className="mt-0.5 text-xl font-semibold">{league.short_name ?? league.name}</h1>
      </header>
      <main className="mt-4 space-y-4 px-4">{children}</main>
      <LeagueTabBar leagueId={id} badges={{ refs: noRef, results: missing }} />
    </div>
  );
}
