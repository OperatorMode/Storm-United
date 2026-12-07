import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listCompetitions } from "@/lib/league";
import { listLeagues } from "@/lib/store";
import { formatIsoDate } from "@/lib/time";
import { SidelnrLink } from "@/components/SidelnrLink";
import { RegisterForm } from "./RegisterForm";

// An event's public entry form: enter a team (with its players) or put your
// hand up to help (referee, first aid, canteen…). No sign-in. Entries wait for
// the organiser to accept them.

async function eventOf(id: string) {
  const [league, divisions] = await Promise.all([
    listLeagues().then((ls) => ls.find((l) => l.id === id) ?? null),
    listCompetitions().then((cs) => cs.filter((c) => c.league_id === id)),
  ]);
  if (!league || !divisions.length || !divisions.every((c) => c.kind === "tournament")) return null;
  return { league, divisions };
}

export async function generateMetadata({ params }: PageProps<"/register/[id]">): Promise<Metadata> {
  const e = await eventOf((await params).id);
  return { title: e ? `Enter ${e.league.name} · Sidelnr` : "Event · Sidelnr" };
}

export default async function RegisterPage({ params, searchParams }: PageProps<"/register/[id]">) {
  const { id } = await params;
  const as = (await searchParams).as;
  const e = await eventOf(id);
  if (!e) notFound();
  const { league, divisions } = e;
  const date = divisions.map((c) => c.season).find((s): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s));

  return (
    <div className="mx-auto min-h-dvh max-w-md pb-10">
      <header className="jersey px-4 pb-6 pt-[calc(env(safe-area-inset-top)+1.25rem)]">
        <SidelnrLink className="text-on-team" />
        <div className="mt-4 text-xs uppercase tracking-widest text-on-team/60">Entries</div>
        <h1 className="mt-0.5 text-2xl font-semibold">{league.name}</h1>
        <p className="mt-1 text-sm text-on-team/80">
          {[date ? formatIsoDate(date, league.timezone || undefined) : null, league.venue].filter(Boolean).join(" · ")}
        </p>
      </header>
      <main className="space-y-4 px-4 pt-4">
        {league.registration_note && (
          <p className="whitespace-pre-wrap rounded-2xl bg-amber-50 p-4 text-sm text-amber-950">{league.registration_note}</p>
        )}
        {league.registration_open ? (
          <RegisterForm
            leagueId={id}
            eventName={league.name}
            divisions={divisions.map((d) => ({ id: d.id, name: d.name }))}
            start={as === "volunteer" ? "volunteer" : as === "team" ? "team" : null}
          />
        ) : (
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 text-center shadow-sm">
            <div className="font-semibold">Entries are closed</div>
            <p className="mt-1 text-sm text-zinc-500">The organiser isn’t taking entries right now. Check with them, or try again later.</p>
          </section>
        )}
      </main>
    </div>
  );
}
