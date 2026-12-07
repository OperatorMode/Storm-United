import type { Metadata } from "next";
import { headers } from "next/headers";
import { Card } from "@/components/Card";
import { listCompetitions } from "@/lib/league";
import { listLeagues } from "@/lib/store";
import { listEntries, type Entry } from "@/lib/entries";
import { listCompetitionTeamNames } from "@/lib/fixtures";
import { isRefereeRole } from "@/lib/entry-roles";
import { shortCompetition } from "@/lib/score-cards";
import { Segments, Stat } from "../ui";
import { EntryEditor, ImportPanel, PendingActions, RegistrationPanel } from "../EntryControls";

export const metadata: Metadata = { title: "Entries · Sidelnr", robots: { index: false } };

// Entries: the teams (with their players) and volunteers for an event. They
// enter with the public form, or the organiser adds them or imports a sheet.
export default async function EventEntries({ params, searchParams }: PageProps<"/account/leagues/[id]/entries">) {
  const { id } = await params;
  const query = await searchParams;
  const [league, competitions, entries] = await Promise.all([
    listLeagues().then((ls) => ls.find((l) => l.id === id)!),
    listCompetitions().then((cs) => cs.filter((c) => c.league_id === id)),
    listEntries(id),
  ]);
  const drawn = new Map(await Promise.all(competitions.map(async (c) => [c.id, await listCompetitionTeamNames(c.id)] as const)));
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const base = `/account/leagues/${id}/entries`;
  const view = query.view === "volunteers" || query.view === "import" ? query.view : "teams";
  const divisions = competitions.map((c) => ({ id: c.id, name: c.name }));
  const live = entries.filter((e) => e.status !== "declined");
  const teams = live.filter((e) => e.kind === "team");
  const volunteers = live.filter((e) => e.kind === "volunteer");
  const players = teams.filter((t) => t.status === "accepted").reduce((n, t) => n + t.players.length, 0);
  const declined = entries.filter((e) => e.status === "declined" && e.kind === (view === "volunteers" ? "volunteer" : "team"));

  const views = (
    <Segments
      items={[
        { href: base, label: `Teams (${teams.length})`, on: view === "teams" },
        { href: `${base}?view=volunteers`, label: `Volunteers (${volunteers.length})`, on: view === "volunteers" },
        { href: `${base}?view=import`, label: "Import", on: view === "import" },
      ]}
    />
  );

  if (view === "import") {
    return (
      <>
        {views}
        <Card title="Import teams and players">
          <p className="mb-3 text-sm text-zinc-600">
            From a Google Sheet (or a Google Form’s responses sheet). The first row names the columns: <b>Team</b>, <b>Age group</b>,{" "}
            <b>Manager</b>, <b>Phone</b>, <b>Email</b> and <b>Players</b>. Players can be in one cell, in “Player 1”, “Player 2”… columns,
            or one player per row with their team.
          </p>
          <ImportPanel leagueId={id} kind="team" />
        </Card>
        <Card title="Import volunteers">
          <p className="mb-3 text-sm text-zinc-600">
            Columns: <b>Name</b>, <b>Role</b> (referee, first aid, canteen…), <b>Phone</b>, <b>Email</b> and <b>Notes</b>. Referees go
            straight onto the referee roster.
          </p>
          <ImportPanel leagueId={id} kind="volunteer" />
        </Card>
        <p className="px-1 text-xs text-zinc-500">
          A Google Sheet’s link works when the sheet is shared as “Anyone with the link can view”. Or select the cells in any spreadsheet
          (Excel too), copy, and paste them in. Importing again updates anyone already in, it doesn’t add them twice.
        </p>
      </>
    );
  }

  const kind = view === "volunteers" ? "volunteer" : "team";
  const shown = view === "volunteers" ? volunteers : teams;
  const waiting = shown.filter((e) => e.status === "pending");

  return (
    <>
      <Card title="Entry form">
        <RegistrationPanel leagueId={id} open={!!league.registration_open} note={league.registration_note ?? ""} link={`${origin}/register/${id}`} />
      </Card>

      <div className="grid grid-cols-3 gap-2">
        <Stat value={teams.filter((t) => t.status === "accepted").length} label="teams in" />
        <Stat value={players} label="players" />
        <Stat value={volunteers.filter((v) => v.status === "accepted").length} label="volunteers" />
      </div>

      {views}

      {waiting.length > 0 && (
        <Card title="To accept" aside={`${waiting.length}`}>
          <ul className="divide-y divide-zinc-100">
            {waiting.map((e) => (
              <li key={e.id} className="py-3 first:pt-0 last:pb-0">
                <EntrySummary entry={e} competitions={competitions} />
                <PendingActions leagueId={id} entry={e} divisions={divisions} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {kind === "team" ? (
        competitions.map((c) => {
          const inDivision = teams.filter((t) => t.status === "accepted" && t.competition_id === c.id);
          return (
            <Card key={c.id} title={c.name} aside={`${inDivision.length} ${inDivision.length === 1 ? "team" : "teams"}`}>
              <ul className="divide-y divide-zinc-100">
                {inDivision.map((t) => (
                  <EntryItem key={t.id} entry={t} leagueId={id} divisions={divisions} competitions={competitions} />
                ))}
              </ul>
              {(() => {
                // Teams typed straight into the pools (no entry): listed so the count adds up.
                const named = new Set(inDivision.map((t) => t.name.toLowerCase()));
                const others = (drawn.get(c.id) ?? []).filter((n) => !named.has(n.toLowerCase()));
                return others.length ? (
                  <ul className="divide-y divide-zinc-100 border-t border-zinc-100">
                    {others.map((n) => (
                      <li key={n} className="flex items-center gap-3 py-2">
                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-zinc-100 text-xs font-bold text-zinc-400">–</span>
                        <span className="min-w-0 flex-1 truncate font-medium">{n}</span>
                        <span className="shrink-0 text-xs text-zinc-400">In the pools, no entry</span>
                      </li>
                    ))}
                  </ul>
                ) : !inDivision.length ? (
                  <p className="pb-2 text-sm text-zinc-500">No teams yet.</p>
                ) : null;
              })()}
              <div className="mt-2">
                <EntryEditor leagueId={id} kind="team" divisions={divisions} defaultDivision={c.id} />
              </div>
            </Card>
          );
        })
      ) : (
        <Card title="Volunteers" aside={`${volunteers.filter((v) => v.status === "accepted").length}`}>
          <ul className="divide-y divide-zinc-100">
            {volunteers
              .filter((v) => v.status === "accepted")
              .sort((a, b) => (a.role ?? "").localeCompare(b.role ?? "") || a.name.localeCompare(b.name))
              .map((v) => (
                <EntryItem key={v.id} entry={v} leagueId={id} divisions={divisions} competitions={competitions} />
              ))}
          </ul>
          <div className="mt-2">
            <EntryEditor leagueId={id} kind="volunteer" divisions={divisions} />
          </div>
        </Card>
      )}

      {declined.length > 0 && (
        <details className="rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm shadow-sm">
          <summary className="cursor-pointer font-medium text-zinc-600">Declined ({declined.length})</summary>
          <ul className="mt-2 divide-y divide-zinc-100">
            {declined.map((e) => (
              <li key={e.id} className="py-2">
                <EntrySummary entry={e} competitions={competitions} />
                <PendingActions leagueId={id} entry={e} divisions={divisions} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

type Comp = Awaited<ReturnType<typeof listCompetitions>>[number];

function EntrySummary({ entry: e, competitions }: { entry: Entry; competitions: Comp[] }) {
  const division = competitions.find((c) => c.id === e.competition_id);
  const contact = [e.contact_name, e.phone, e.email].filter(Boolean).join(" · ");
  return (
    <div className="min-w-0">
      <div className="flex items-baseline gap-2">
        <span className="truncate font-semibold">{e.name}</span>
        {e.kind === "team" && division && <span className="shrink-0 rounded-full bg-zinc-100 px-2 text-xs">{shortCompetition(division)}</span>}
        {e.kind === "volunteer" && e.role && <span className="shrink-0 rounded-full bg-zinc-100 px-2 text-xs">{e.role}</span>}
        <span className="ml-auto shrink-0 text-xs text-zinc-400">{e.source === "form" ? "Entry form" : e.source === "sheet" ? "Sheet" : "Added"}</span>
      </div>
      {contact && <div className="truncate text-sm text-zinc-500">{contact}</div>}
      {e.kind === "team" && <div className="text-sm text-zinc-500">{e.players.length ? `${e.players.length} ${e.players.length === 1 ? "player" : "players"}` : "No players yet"}</div>}
      {e.notes && <div className="mt-1 whitespace-pre-wrap rounded-lg bg-amber-50 px-2 py-1 text-sm text-amber-950">{e.notes}</div>}
    </div>
  );
}

function EntryItem({ entry: e, leagueId, divisions, competitions }: { entry: Entry; leagueId: string; divisions: { id: string; name: string }[]; competitions: Comp[] }) {
  const initials = e.name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z0-9]/.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <li>
      <details className="group py-2">
        <summary className="flex cursor-pointer list-none items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-zinc-100 text-xs font-bold text-zinc-600">{initials}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{e.name}</span>
            <span className="block truncate text-xs text-zinc-500">
              {e.kind === "team"
                ? [`${e.players.length} ${e.players.length === 1 ? "player" : "players"}`, e.contact_name].filter(Boolean).join(" · ")
                : [e.role, e.phone].filter(Boolean).join(" · ")}
            </span>
          </span>
          {e.kind === "volunteer" && isRefereeRole(e.role) && e.referee_id && (
            <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">On the roster</span>
          )}
          <span className="text-zinc-400 transition group-open:rotate-90">›</span>
        </summary>
        <div className="mt-2 space-y-2 rounded-xl bg-zinc-50 p-3 text-sm">
          <EntrySummary entry={e} competitions={competitions} />
          {e.kind === "team" && e.players.length > 0 && (
            <ol className="grid list-decimal grid-cols-2 gap-x-6 pl-5 text-zinc-700">
              {e.players.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
          )}
          <EntryEditor leagueId={leagueId} kind={e.kind} divisions={divisions} existing={e} />
        </div>
      </details>
    </li>
  );
}
