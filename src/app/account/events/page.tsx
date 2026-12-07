import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentManager } from "@/lib/session";
import { managedLeagues } from "@/lib/my-leagues";
import { formatIsoDate } from "@/lib/time";
import { SidelnrLink } from "@/components/SidelnrLink";
import { ComingSoonPage } from "@/components/ComingSoon";
import { CARNIVALS_ENABLED } from "@/lib/features";
import { isSuperAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "My events · Sidelnr", robots: { index: false } };

const isIsoDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export default async function MyEventsPage() {
  const manager = await currentManager();
  const events = manager ? (await managedLeagues(manager.id)).filter((l) => l.isEvent) : [];
  // Still in testing: open to the owner and to anyone already running an event.
  if (!CARNIVALS_ENABLED && !events.length && !(await isSuperAdmin())) return <ComingSoonPage title="My Event" text="Carnivals and gala days with pools, finals and live results. We’re finishing it off." />;
  if (!manager) redirect("/login?next=/account/events");

  return (
    <div className="mx-auto max-w-md space-y-4 p-4 pb-10">
      <div className="flex items-center justify-between gap-3 text-sm text-zinc-500">
        <SidelnrLink className="text-zinc-900" />
        <span>
          <Link href="/account" className="underline">
            My teams
          </Link>{" "}
          ·{" "}
          <Link href="/account/leagues" className="underline">
            My leagues
          </Link>
        </span>
      </div>
      <div>
        <h1 className="text-xl font-semibold">My events</h1>
        <p className="text-sm text-zinc-500">
          One-day carnivals and gala days: pools, a draw across your pitches, finals, and a live results page for everyone
          on the day.
        </p>
      </div>

      <Link href="/account/events/new" className="block rounded-xl bg-accent px-4 py-3 text-center text-sm font-semibold text-on-accent">
        + Create an event
      </Link>

      {events.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 p-5 text-center text-sm text-zinc-500">
          You don’t run any events yet.
        </p>
      ) : (
        events.map((e) => {
          const date = e.competitions.map((c) => c.season).find(isIsoDate);
          const tz = e.competitions[0].league.timezone || undefined;
          return (
            <Link key={e.id} href={`/account/leagues/${e.id}`} className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
              <span className="jersey grid size-11 shrink-0 place-items-center rounded-xl text-center text-[10px] font-bold leading-tight">
                {date ? formatIsoDate(date, tz).replace(/^\w+,?\s*/, "").split(" ").slice(0, 2).join(" ") : "TBC"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{e.name}</span>
                <span className="block truncate text-xs text-zinc-500">
                  {date ? `${formatIsoDate(date, tz)} · ` : ""}
                  {e.competitions.map((c) => c.name).join(" · ")}
                </span>
              </span>
              <span className="text-zinc-400">›</span>
            </Link>
          );
        })
      )}
    </div>
  );
}
