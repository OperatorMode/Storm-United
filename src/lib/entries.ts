import { check, db, readLocal, writeLocal } from "./store";
import { parseCsv } from "./fixtures";
import type { Competition } from "./league";

// Event entries (migration 043): a team with its players, or a volunteer, for
// a one-day event. They come from the public entry form (pending until the
// organiser accepts them), are typed in by the organiser, or are imported from
// a Google Sheet (a sign-up sheet, or a Google Form's responses).

export type EntryKind = "team" | "volunteer";
export type EntryStatus = "pending" | "accepted" | "declined";

export type Entry = {
  id: string;
  league_id: string;
  kind: EntryKind;
  competition_id: string | null;
  name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  players: string[];
  role: string | null;
  notes: string | null;
  status: EntryStatus;
  source: "form" | "manual" | "sheet";
  referee_id: string | null;
  created_at: string;
};

export { VOLUNTEER_ROLES, isRefereeRole } from "./entry-roles";

// ---------- storage ----------

export async function listEntries(leagueId: string): Promise<Entry[]> {
  try {
    const s = db();
    const rows = s
      ? (check(await s.from("entries").select("*").eq("league_id", leagueId)) as Entry[])
      : ((await readLocal()).entries ?? []).filter((e) => e.league_id === leagueId);
    return rows
      .map((e) => ({ ...e, players: e.players ?? [] }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  } catch {
    return []; // before migration 043
  }
}

export async function getEntry(id: string): Promise<Entry | null> {
  const s = db();
  if (!s) return ((await readLocal()).entries ?? []).find((e) => e.id === id) ?? null;
  const row = check(await s.from("entries").select("*").eq("id", id).maybeSingle()) as Entry | null;
  return row ? { ...row, players: row.players ?? [] } : null;
}

export async function saveEntries(rows: Entry[]): Promise<void> {
  if (!rows.length) return;
  const s = db();
  if (!s) {
    const d = await readLocal();
    const ids = new Set(rows.map((r) => r.id));
    d.entries = [...(d.entries ?? []).filter((e) => !ids.has(e.id)), ...rows];
    return writeLocal(d);
  }
  check(await s.from("entries").upsert(rows, { onConflict: "id" }));
}

export async function deleteEntry(leagueId: string, id: string): Promise<void> {
  const s = db();
  if (!s) {
    const d = await readLocal();
    d.entries = (d.entries ?? []).filter((e) => !(e.id === id && e.league_id === leagueId));
    return writeLocal(d);
  }
  check(await s.from("entries").delete().eq("id", id).eq("league_id", leagueId));
}

/** The players of an accepted team in a division (for the referee's card). */
export async function entryPlayers(competition: Competition, teamName: string): Promise<string[]> {
  const key = teamName.trim().toLowerCase();
  const e = (await listEntries(competition.league_id)).find(
    (x) => x.kind === "team" && x.status === "accepted" && x.competition_id === competition.id && x.name.trim().toLowerCase() === key,
  );
  return e?.players ?? [];
}

// ---------- reading names ----------

/** Player names from a box: one per line, or separated by commas or semicolons. "7. Sam Lee" -> "Sam Lee". */
export function splitNames(text: string): string[] {
  return [
    ...new Set(
      String(text ?? "")
        .split(/\r?\n|[;,]/)
        .map((n) => n.replace(/^\s*(?:[-*•]|#?\d+[.)]?)\s+/, "").replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .map((n) => n.slice(0, 40)),
    ),
  ].slice(0, 40);
}

/** "U12", "Under 12s", "under-12 boys" all find the "Under 12s" division. */
export function matchDivision(value: string, competitions: Competition[]): Competition | null {
  const v = value.trim().toLowerCase();
  if (!v) return competitions.length === 1 ? competitions[0] : null;
  const exact = competitions.find((c) => c.name.toLowerCase() === v);
  if (exact) return exact;
  const age = (s: string) => s.toLowerCase().match(/\b(?:u|under)[\s-]*(\d{1,2})(?!\d)/)?.[1] ?? null;
  const a = age(v);
  if (a) {
    const byAge = competitions.filter((c) => age(c.name) === a);
    if (byAge.length === 1) return byAge[0];
  }
  return competitions.find((c) => c.name.toLowerCase().includes(v) || v.includes(c.name.toLowerCase())) ?? null;
}

// ---------- Google Sheets and pasted tables ----------

/** A Google Sheets link as a CSV download (the sheet must be shared "Anyone with the link"). */
export function sheetCsvUrl(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (!/(^|\.)docs\.google\.com$/.test(url.hostname)) return null;
  const gid = url.hash.match(/gid=(\d+)/)?.[1] ?? url.searchParams.get("gid");
  // "File > Share > Publish to web" links: /spreadsheets/d/e/<id>/pubhtml
  const published = url.pathname.match(/^\/spreadsheets\/d\/e\/([\w-]+)/);
  if (published) return `https://docs.google.com/spreadsheets/d/e/${published[1]}/pub?output=csv${gid ? `&gid=${gid}` : ""}`;
  const id = url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/)?.[1];
  if (!id) return null;
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
}

/** Rows from pasted cells (copied out of a spreadsheet: tab-separated) or CSV text. */
export function readTable(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  if (clean.split("\n")[0].includes("\t")) {
    return clean
      .split(/\r?\n/)
      .map((line) => line.split("\t").map((c) => c.replace(/^"|"$/g, "").trim()))
      .filter((r) => r.some(Boolean));
  }
  return parseCsv(clean);
}

export type SheetTeam = { name: string; division: string; contact: string; email: string; phone: string; players: string[] };
export type SheetVolunteer = { name: string; role: string; email: string; phone: string; notes: string };

type Columns = Partial<Record<"team" | "division" | "player" | "name" | "contact" | "email" | "phone" | "role" | "notes", number[]>>;

function columnsOf(header: string[]): Columns {
  const cols: Columns = {};
  const add = (k: keyof Columns, i: number) => (cols[k] ??= []).push(i);
  header.forEach((raw, i) => {
    const h = raw.toLowerCase();
    if (!h || /timestamp|^date$|submitted/.test(h)) return;
    if (/e-?mail/.test(h)) return add("email", i);
    if (/phone|mobile|\bcell\b|\bmob\b/.test(h)) return add("phone", i);
    if (/manager|coach|contact|parent|guardian/.test(h)) return add("contact", i);
    if (/player|athlete|squad|members?\b|roster/.test(h)) return add("player", i);
    if (/division|age|grade|categor|competition|\bcomp\b|\bclass\b|\bgroup\b/.test(h)) return add("division", i);
    if (/\bteam\b|\bclub\b/.test(h)) return add("team", i);
    if (/role|position|\bjob\b|duty|duties|help|volunteer/.test(h)) return add("role", i);
    if (/note|comment|availab|anything else|message/.test(h)) return add("notes", i);
    if (/name/.test(h)) return add("name", i);
  });
  return cols;
}

/**
 * Reads a sheet of teams: one row per team (players in one cell, or in
 * "Player 1", "Player 2"… columns) or one row per player (rows with the same
 * team are put together). The first row names the columns.
 */
export function teamsFromTable(rows: string[][]): { teams: SheetTeam[]; error?: string } {
  if (rows.length < 2) return { teams: [], error: "The sheet needs a header row and at least one team." };
  const cols = columnsOf(rows[0]);
  // A sheet with "Name" but no "Team" column: "Name" is the team.
  const teamCols = cols.team ?? (cols.player ? cols.name : cols.name?.slice(0, 1));
  const playerCols = cols.player ?? (cols.team ? cols.name : undefined) ?? [];
  if (!teamCols?.length) return { teams: [], error: "Couldn’t find a “Team” column in the first row." };
  const cell = (r: string[], is: number[] | undefined) => (is ?? []).map((i) => r[i] ?? "").find((v) => v.trim())?.trim() ?? "";
  const byName = new Map<string, SheetTeam>();
  for (const r of rows.slice(1)) {
    const name = cell(r, teamCols).replace(/\s+/g, " ").slice(0, 60);
    if (!name) continue;
    const key = name.toLowerCase();
    const t = byName.get(key) ?? { name, division: "", contact: "", email: "", phone: "", players: [] };
    t.division ||= cell(r, cols.division);
    t.contact ||= cell(r, cols.contact);
    t.email ||= cell(r, cols.email);
    t.phone ||= cell(r, cols.phone);
    t.players = [...new Set([...t.players, ...playerCols.flatMap((i) => splitNames(r[i] ?? ""))])].slice(0, 40);
    byName.set(key, t);
  }
  return byName.size ? { teams: [...byName.values()] } : { teams: [], error: "No teams found under the header row." };
}

/** Reads a sheet of volunteers: one row each, with at least a "Name" column. */
export function volunteersFromTable(rows: string[][]): { volunteers: SheetVolunteer[]; error?: string } {
  if (rows.length < 2) return { volunteers: [], error: "The sheet needs a header row and at least one volunteer." };
  const cols = columnsOf(rows[0]);
  const nameCols = cols.name ?? cols.contact ?? cols.player;
  if (!nameCols?.length) return { volunteers: [], error: "Couldn’t find a “Name” column in the first row." };
  const cell = (r: string[], is: number[] | undefined) => (is ?? []).map((i) => r[i] ?? "").find((v) => v.trim())?.trim() ?? "";
  const seen = new Set<string>();
  const volunteers: SheetVolunteer[] = [];
  for (const r of rows.slice(1)) {
    // "First name" + "Last name" columns make one name.
    const name = (nameCols.length > 1 && /first/i.test(rows[0][nameCols[0]]) ? nameCols.map((i) => r[i] ?? "").join(" ") : cell(r, nameCols))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    volunteers.push({ name, role: cell(r, cols.role).slice(0, 60), email: cell(r, cols.email), phone: cell(r, cols.phone), notes: cell(r, cols.notes) });
  }
  return volunteers.length ? { volunteers } : { volunteers: [], error: "No volunteers found under the header row." };
}
