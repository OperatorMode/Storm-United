"use client";

import { useState, useTransition } from "react";
import { importEntries, removeEntry, saveEntry, setEntryStatus, setRegistration } from "@/app/entry-actions";
import type { Entry, EntryKind } from "@/lib/entries";
import { VOLUNTEER_ROLES } from "@/lib/entry-roles";
import { CopyButton, ShareButton } from "./LeagueControls";

type Division = { id: string; name: string };
const field = "w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base";
const primary = "rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40";
const secondary = "rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-medium disabled:opacity-40";

/** Opens or closes the public entry form, with a note for people entering. */
export function RegistrationPanel({ leagueId, open, note, link }: { leagueId: string; open: boolean; note: string; link: string }) {
  const [msg, setMsg] = useState(note);
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const save = (nextOpen: boolean) =>
    start(async () => {
      const res = await setRegistration(leagueId, nextOpen, msg);
      if (res.error) alert(res.error);
      else setEditing(false);
    });
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className={`size-2.5 shrink-0 rounded-full ${open ? "bg-emerald-500" : "bg-zinc-300"}`} />
        <span className="flex-1 text-sm">
          <b>{open ? "Open:" : "Closed:"}</b> {open ? "teams and volunteers can enter with the link." : "the entry form isn’t taking entries."}
        </span>
        <button type="button" disabled={pending} onClick={() => save(!open)} className={open ? secondary : primary}>
          {open ? "Close" : "Open entries"}
        </button>
      </div>
      <div className="flex items-center gap-2 rounded-xl bg-zinc-50 px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-sm text-zinc-600">{link.replace(/^https?:\/\//, "")}</span>
        <ShareButton title="Entries" text="Enter your team, or volunteer to help on the day:" url={link} label="Share" />
        <CopyButton text={link} label="Copy" />
      </div>
      {editing ? (
        <div className="space-y-2">
          <textarea
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="e.g. Entry is $120 a team, paid on the day. Entries close Friday 5 pm."
            className={field}
          />
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={() => save(open)} className={primary}>
              Save
            </button>
            <button type="button" onClick={() => setEditing(false)} className={secondary}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setEditing(true)} className="text-left text-sm text-zinc-500 underline">
          {note ? `Note on the form: “${note.length > 60 ? `${note.slice(0, 60)}…` : note}”` : "Add a note to the form (fees, closing date…)"}
        </button>
      )}
    </div>
  );
}

/** Accept or decline a pending entry (a team is accepted into an age group). */
export function PendingActions({ leagueId, entry, divisions }: { leagueId: string; entry: Entry; divisions: Division[] }) {
  const [division, setDivision] = useState(entry.competition_id ?? (divisions.length === 1 ? divisions[0].id : ""));
  const [pending, start] = useTransition();
  const act = (status: Entry["status"]) =>
    start(async () => {
      const res = await setEntryStatus(leagueId, [entry.id], status, entry.kind === "team" ? division || null : undefined);
      if (res.error) alert(res.error);
    });
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {entry.kind === "team" && divisions.length > 1 && (
        <select value={division} onChange={(e) => setDivision(e.target.value)} aria-label="Age group" className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm">
          <option value="">Age group…</option>
          {divisions.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      )}
      <button type="button" disabled={pending || (entry.kind === "team" && !division)} onClick={() => act("accepted")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
        Accept
      </button>
      <button type="button" disabled={pending} onClick={() => act("declined")} className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm">
        Decline
      </button>
    </div>
  );
}

/** Adds a team or volunteer by hand, or edits one. */
export function EntryEditor({
  leagueId,
  kind,
  divisions,
  existing,
  defaultDivision,
}: {
  leagueId: string;
  kind: EntryKind;
  divisions: Division[];
  existing?: Entry;
  defaultDivision?: string;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(existing?.name ?? "");
  const [division, setDivision] = useState(existing?.competition_id ?? defaultDivision ?? divisions[0]?.id ?? "");
  const [contact, setContact] = useState(existing?.contact_name ?? "");
  const [phone, setPhone] = useState(existing?.phone ?? "");
  const [email, setEmail] = useState(existing?.email ?? "");
  const [players, setPlayers] = useState(existing?.players.join("\n") ?? "");
  const [role, setRole] = useState(existing?.role ?? (kind === "volunteer" ? VOLUNTEER_ROLES[0] : ""));
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return existing ? (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium underline">
        Edit
      </button>
    ) : (
      <button type="button" onClick={() => setOpen(true)} className="w-full rounded-xl border border-dashed border-zinc-300 px-4 py-3 text-sm font-semibold text-zinc-700">
        + Add {kind === "team" ? "a team" : "a volunteer"}
      </button>
    );
  }
  const save = () =>
    start(async () => {
      const res = await saveEntry(leagueId, existing?.id ?? null, {
        kind,
        name,
        competition_id: division || null,
        contact_name: contact,
        phone,
        email,
        players,
        role,
        notes,
      });
      if ("error" in res) return setMsg(res.error ?? "Couldn’t save.");
      setMsg(null);
      setOpen(false);
      if (!existing) {
        setName("");
        setPlayers("");
        setContact("");
        setPhone("");
        setEmail("");
        setNotes("");
      }
    });
  return (
    <div className="space-y-2 rounded-xl bg-zinc-50 p-3">
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "team" ? "Team name" : "Name"} maxLength={60} className={field} />
      {kind === "team" ? (
        <>
          {divisions.length > 1 && (
            <select value={division} onChange={(e) => setDivision(e.target.value)} aria-label="Age group" className={field}>
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Manager or coach" maxLength={60} className={field} />
          <textarea value={players} onChange={(e) => setPlayers(e.target.value)} rows={5} placeholder={"Players, one per line\nSam Lee\nAva Brown"} className={field} />
        </>
      ) : (
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Helping with" className={field}>
          {[...new Set([...VOLUNTEER_ROLES, ...(role ? [role] : [])])].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      )}
      <div className="grid grid-cols-2 gap-2">
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Mobile" inputMode="tel" maxLength={30} className={field} />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" inputMode="email" maxLength={120} className={field} />
      </div>
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Notes" maxLength={1000} className={field} />
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={pending || !name.trim()} onClick={save} className={`flex-1 ${primary}`}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={secondary}>
          Cancel
        </button>
        {existing && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              confirm(`Remove ${existing.name}?${existing.kind === "team" ? " They come off the age group’s team list (games already drawn stay)." : ""}`) &&
              start(async () => {
                const res = await removeEntry(leagueId, existing.id);
                if (res.error) setMsg(res.error);
              })
            }
            className="px-2 py-2 text-sm text-red-600 underline"
          >
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

/** Brings teams or volunteers in from a Google Sheet's link, or rows pasted from any spreadsheet. */
export function ImportPanel({ leagueId, kind }: { leagueId: string; kind: EntryKind }) {
  const [source, setSource] = useState("");
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const res = await importEntries(leagueId, kind, source);
      if (res.error) return setMsg({ tone: "bad", text: res.error });
      const what = kind === "team" ? "team" : "volunteer";
      const parts = [
        res.added ? `${res.added} ${what}${res.added === 1 ? "" : "s"} added` : null,
        res.updated ? `${res.updated} updated` : null,
      ].filter(Boolean);
      const missing = res.noDivision?.length ? ` ${res.noDivision.length} need an age group: they’re waiting under “To accept”.` : "";
      setMsg({ tone: "good", text: `${parts.join(", ") || "Nothing new"}.${missing}` });
      setSource("");
    });
  return (
    <div className="space-y-2">
      <textarea
        value={source}
        onChange={(e) => setSource(e.target.value)}
        rows={4}
        placeholder={"Paste the Google Sheet’s link\n…or copy the rows (with the header row) and paste them here"}
        className={`${field} font-mono text-sm`}
      />
      {msg && <p className={`text-sm ${msg.tone === "good" ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}
      <button type="button" disabled={pending || !source.trim()} onClick={run} className={`w-full ${primary} py-2.5`}>
        {pending ? "Importing…" : `Import ${kind === "team" ? "teams" : "volunteers"}`}
      </button>
    </div>
  );
}
