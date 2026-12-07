"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { isLeagueOrganiser } from "@/app/score-card-actions";
import { listCompetitions } from "@/lib/league";
import { listLeagues } from "@/lib/store";
import { addCompetitionTeams, removeCompetitionTeam, updateLeague } from "@/lib/fixtures";
import { saveReferee, deleteReferee, type Referee } from "@/lib/score-cards";
import { lockedMessage, recordFailure } from "@/lib/rate-limit";
import {
  deleteEntry,
  getEntry,
  isRefereeRole,
  listEntries,
  matchDivision,
  readTable,
  saveEntries,
  sheetCsvUrl,
  splitNames,
  teamsFromTable,
  volunteersFromTable,
  type Entry,
  type EntryKind,
} from "@/lib/entries";

// Event entries (lib/entries.ts): the public entry form, the organiser's own
// adds and edits, accepting entries, and importing a Google Sheet.

const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const email = (v: unknown) => {
  const e = text(v, 120).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
};
const note = (v: unknown) => String(v ?? "").trim().slice(0, 1000) || null;

function refresh(leagueId: string) {
  revalidatePath(`/account/leagues/${leagueId}`, "layout");
  revalidatePath(`/register/${leagueId}`);
}

const leagueOf = async (id: string) => (await listLeagues()).find((l) => l.id === id) ?? null;
const divisionsOf = async (leagueId: string) => (await listCompetitions()).filter((c) => c.league_id === leagueId);

const blank = (leagueId: string, kind: EntryKind): Entry => ({
  id: randomUUID(),
  league_id: leagueId,
  kind,
  competition_id: null,
  name: "",
  contact_name: null,
  email: null,
  phone: null,
  players: [],
  role: null,
  notes: null,
  status: "pending",
  source: "manual",
  referee_id: null,
  created_at: new Date().toISOString(),
});

// What happens when an entry is accepted (or stops being): a team joins its
// division's team list (the draw is built from it); a volunteer referee goes
// on the referee roster.
async function applyStatus(prev: Entry | null, next: Entry): Promise<Entry> {
  const wasIn = prev?.status === "accepted";
  const isIn = next.status === "accepted";
  if (next.kind === "team") {
    const moved = prev && (prev.competition_id !== next.competition_id || prev.name !== next.name);
    if (wasIn && prev?.competition_id && (!isIn || moved)) await removeCompetitionTeam(prev.competition_id, prev.name);
    if (isIn && next.competition_id) await addCompetitionTeams(next.competition_id, [next.name]);
    return next;
  }
  const ref = isIn && isRefereeRole(next.role);
  if (ref) {
    const r: Referee = {
      id: next.referee_id ?? randomUUID(),
      league_id: next.league_id,
      name: next.name,
      phone: next.phone,
      paid: false,
      fee: null,
      created_at: next.created_at,
    };
    await saveReferee(r);
    return { ...next, referee_id: r.id };
  }
  if (next.referee_id) await deleteReferee(next.league_id, next.referee_id);
  return { ...next, referee_id: null };
}

type EntryInput = {
  kind: EntryKind;
  name: string;
  competition_id?: string | null;
  contact_name?: string;
  email?: string;
  phone?: string;
  players?: string | string[];
  role?: string;
  notes?: string;
};

async function cleanEntry(leagueId: string, input: EntryInput, base: Entry): Promise<Entry | { error: string }> {
  const name = text(input.name, 60);
  if (!name) return { error: input.kind === "team" ? "Add the team’s name." : "Add your name." };
  const divisions = await divisionsOf(leagueId);
  const competition_id =
    input.kind === "team" ? (divisions.find((d) => d.id === input.competition_id)?.id ?? (divisions.length === 1 ? divisions[0].id : null)) : null;
  return {
    ...base,
    kind: input.kind,
    name,
    competition_id,
    contact_name: text(input.contact_name, 60) || null,
    email: email(input.email),
    phone: text(input.phone, 30) || null,
    players: input.kind === "team" ? (Array.isArray(input.players) ? splitNames(input.players.join("\n")) : splitNames(input.players ?? "")) : [],
    role: input.kind === "volunteer" ? text(input.role, 60) || null : null,
    notes: note(input.notes),
  };
}

// ---------- the public entry form ----------

export async function submitEntry(leagueId: string, input: EntryInput & { website?: string }) {
  const league = await leagueOf(leagueId);
  if (!league?.registration_open) return { error: "Entries for this event are closed." };
  if (input.website) return { ok: true }; // a bot filled the hidden field
  const locked = await lockedMessage("register", leagueId);
  if (locked) return { error: locked };
  const entry = await cleanEntry(leagueId, input, { ...blank(leagueId, input.kind), source: "form" });
  if ("error" in entry) return entry;
  if (entry.kind === "team" && !entry.competition_id) return { error: "Pick the age group." };
  if (!entry.phone && !entry.email) return { error: "Add a phone number or email so the organiser can reach you." };
  if (entry.kind === "team" && (await listEntries(leagueId)).some((e) => e.kind === "team" && e.status !== "declined" && e.competition_id === entry.competition_id && e.name.toLowerCase() === entry.name.toLowerCase())) {
    return { error: "A team with that name is already entered in this age group. Add something to tell them apart." };
  }
  await saveEntries([entry]);
  await recordFailure("register", leagueId); // counts entries from this device (a few at a time)
  refresh(leagueId);
  return { ok: true };
}

// ---------- the organiser ----------

export async function setRegistration(leagueId: string, open: boolean, message: string) {
  if (!(await isLeagueOrganiser(leagueId))) return { error: "Only the event’s organisers can do that." };
  await updateLeague(leagueId, { registration_open: open, registration_note: note(message) });
  refresh(leagueId);
  return { ok: true };
}

/** Adds an entry by hand (accepted straight away), or saves changes to one. */
export async function saveEntry(leagueId: string, id: string | null, input: EntryInput) {
  if (!(await isLeagueOrganiser(leagueId))) return { error: "Only the event’s organisers can do that." };
  const prev = id ? await getEntry(id) : null;
  if (id && (!prev || prev.league_id !== leagueId)) return { error: "That entry isn’t in this event." };
  const cleaned = await cleanEntry(leagueId, input, prev ?? { ...blank(leagueId, input.kind), status: "accepted" });
  if ("error" in cleaned) return cleaned;
  await saveEntries([await applyStatus(prev, cleaned)]);
  refresh(leagueId);
  return { ok: true };
}

export async function setEntryStatus(leagueId: string, ids: string[], status: Entry["status"], competitionId?: string | null) {
  if (!(await isLeagueOrganiser(leagueId))) return { error: "Only the event’s organisers can do that." };
  const all = await listEntries(leagueId);
  const divisions = await divisionsOf(leagueId);
  const out: Entry[] = [];
  for (const e of all.filter((x) => ids.includes(x.id))) {
    let next: Entry = { ...e, status };
    if (e.kind === "team" && competitionId !== undefined) next.competition_id = divisions.find((d) => d.id === competitionId)?.id ?? null;
    if (next.kind === "team" && status === "accepted" && !next.competition_id) return { error: `Pick an age group for ${e.name} first.` };
    next = await applyStatus(e, next);
    out.push(next);
  }
  await saveEntries(out);
  refresh(leagueId);
  return { ok: true };
}

export async function removeEntry(leagueId: string, id: string) {
  if (!(await isLeagueOrganiser(leagueId))) return { error: "Only the event’s organisers can do that." };
  const e = await getEntry(id);
  if (!e || e.league_id !== leagueId) return { ok: true };
  await applyStatus(e, { ...e, status: "declined" });
  await deleteEntry(leagueId, id);
  refresh(leagueId);
  return { ok: true };
}

// ---------- importing a sheet ----------

async function readSource(source: string): Promise<{ rows?: string[][]; error?: string }> {
  const trimmed = source.trim();
  if (!trimmed) return { error: "Paste the Google Sheet’s link, or the rows copied from it." };
  if (/^https?:\/\//i.test(trimmed) && !trimmed.includes("\n")) {
    const url = sheetCsvUrl(trimmed);
    if (!url) return { error: "That isn’t a Google Sheets link. Paste the link from the address bar, or copy the rows and paste them instead." };
    try {
      const res = await fetch(url, { redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(20_000) });
      const body = await res.text();
      if (!res.ok || /^\s*<(!doctype|html)/i.test(body)) {
        return { error: "Google wouldn’t share that sheet. In the sheet, click Share and set General access to “Anyone with the link”, then try again." };
      }
      return { rows: readTable(body) };
    } catch {
      return { error: "Couldn’t reach Google Sheets just now. Try again, or copy the rows and paste them." };
    }
  }
  return { rows: readTable(trimmed) };
}

/**
 * Imports teams (with players) or volunteers from a Google Sheet or pasted
 * rows. They come in accepted: it's the organiser's own list. Someone already
 * in (same name) is updated, not added twice.
 */
export async function importEntries(leagueId: string, kind: EntryKind, source: string) {
  if (!(await isLeagueOrganiser(leagueId))) return { error: "Only the event’s organisers can do that." };
  const read = await readSource(source);
  if (!read.rows) return { error: read.error };
  const [existing, divisions] = await Promise.all([listEntries(leagueId), divisionsOf(leagueId)]);
  const out: Entry[] = [];
  let added = 0;
  let updated = 0;
  const noDivision: string[] = [];

  if (kind === "team") {
    const { teams, error } = teamsFromTable(read.rows);
    if (error) return { error };
    for (const t of teams.slice(0, 300)) {
      const division = matchDivision(t.division, divisions);
      const prev = existing.find((e) => e.kind === "team" && e.name.toLowerCase() === t.name.toLowerCase() && (!division || !e.competition_id || e.competition_id === division.id));
      const base = prev ?? { ...blank(leagueId, "team"), status: "accepted" as const, source: "sheet" as const };
      const next: Entry = {
        ...base,
        name: t.name,
        competition_id: division?.id ?? base.competition_id,
        contact_name: text(t.contact, 60) || base.contact_name,
        email: email(t.email) ?? base.email,
        phone: text(t.phone, 30) || base.phone,
        players: t.players.length ? t.players : base.players,
      };
      if (!next.competition_id) {
        next.status = "pending"; // can't be in the draw until it has an age group
        noDivision.push(t.name);
      }
      out.push(await applyStatus(prev ?? null, next));
      if (prev) updated++;
      else added++;
    }
  } else {
    const { volunteers, error } = volunteersFromTable(read.rows);
    if (error) return { error };
    for (const v of volunteers.slice(0, 300)) {
      const prev = existing.find((e) => e.kind === "volunteer" && e.name.toLowerCase() === v.name.toLowerCase());
      const base = prev ?? { ...blank(leagueId, "volunteer"), status: "accepted" as const, source: "sheet" as const };
      const next: Entry = {
        ...base,
        name: v.name,
        role: text(v.role, 60) || base.role,
        email: email(v.email) ?? base.email,
        phone: text(v.phone, 30) || base.phone,
        notes: note(v.notes) ?? base.notes,
      };
      out.push(await applyStatus(prev ?? null, next));
      if (prev) updated++;
      else added++;
    }
  }
  await saveEntries(out);
  refresh(leagueId);
  return { ok: true, added, updated, noDivision };
}
