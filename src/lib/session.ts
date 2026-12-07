import { cache } from "react";
import { cookies } from "next/headers";
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { isActivePlayer, type Team } from "./teams";
import { getManager, managedTeams, type Manager } from "./accounts";
import { approvedChildren, ids, listPhones, phoneFor, removedChildren } from "./phones";
import { personId } from "./people";
import { ownerStillValid } from "./owner-auth";

// No logins. Per team, a cookie remembers:
//  - which child this phone belongs to (voter),
//  - that the join code was entered (if the team has one),
//  - that the team admin PIN was entered.
// The app developer ("owner", signed in with Supabase; see owner-auth.ts) has no way into teams: see /super.
// Cookie values are hashes derived from the stored secret, so changing a PIN
// or join code logs everyone out of that team.

export const YEAR = 60 * 60 * 24 * 365;
export const COOKIE_OPTS = { maxAge: YEAR, httpOnly: true, sameSite: "lax", secure: true, path: "/" } as const;

export const voterCookie = (teamId: string) => `su_voter_${teamId}`;
// Set when the phone belongs to a player themselves ("I am…"), not a parent.
export const selfCookie = (teamId: string) => `su_self_${teamId}`;
// The household this phone belongs to (My Activities); see activities.ts.
export const HOUSEHOLD_COOKIE = "su_household";

// This phone's own private id (My Activities): who created an activity, and
// which activities this phone has hidden. Households can span several phones.
export const DEVICE_COOKIE = "su_device";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** This phone's private id, if it has one yet. */
export async function currentDeviceId(): Promise<string | null> {
  const v = (await cookies()).get(DEVICE_COOKIE)?.value ?? "";
  return UUID.test(v) ? v : null;
}

/** This phone's household id, if it has one. */
export async function currentHouseholdId(): Promise<string | null> {
  const v = (await cookies()).get(HOUSEHOLD_COOKIE)?.value ?? "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v) ? v : null;
}
export const joinCookie = (teamId: string) => `su_join_${teamId}`;
export const adminCookie = (teamId: string) => `su_admin_${teamId}`;
export const SUPER_COOKIE = "su_super"; // the old owner PIN (only while ADMIN_PIN is set)
// The owner's session after signing in with Supabase (password + authenticator app).
export const OWNER_COOKIE = "su_owner";
export const OWNER_SESSION_HOURS = 12;
export const MANAGER_COOKIE = "su_mgr";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export function joinToken(team: Team): string | null {
  return team.join_code_hash ? sha(`join:${team.id}:${team.join_code_hash}`) : null;
}
export function adminToken(team: Team): string | null {
  return team.admin_pin_hash ? sha(`admin:${team.id}:${team.admin_pin_hash}`) : null;
}
export function superToken(): string | null {
  const pin = process.env.ADMIN_PIN?.trim();
  return pin ? sha(`super:${pin}`) : null;
}

// The Sidelnr owner: a valid owner session for a Supabase account that is
// still marked as the owner, or (while ADMIN_PIN is set) the old PIN cookie.
export const isSuperAdmin = cache(async (): Promise<boolean> => {
  const store = await cookies();
  const userId = readSigned(store.get(OWNER_COOKIE)?.value);
  if (userId && (await ownerStillValid(userId))) return true;
  const token = superToken();
  return !!token && store.get(SUPER_COOKIE)?.value === token;
});

// ---------- manager accounts (signed session cookie) ----------

function sessionSecret(): string {
  return (
    process.env.SESSION_SECRET ??
    sha(`sidelnr-session:${process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.ADMIN_PIN ?? "local-dev"}`)
  );
}
const sign = (payload: string) => createHmac("sha256", sessionSecret()).update(payload).digest("base64url");

// My Event invitation links carry who invited ("org" = an organiser, or a
// guest's id), signed so nobody can turn a guest's link into an organiser's.
export const inviteSignature = (eventId: string, by: string) => sign(`invite:${eventId}:${by}`).slice(0, 22);
export const inviteCookie = (eventId: string) => `su_invite_${eventId}`;

// A referee's private score card link: their id and a signature, so links
// can't be guessed and stop working when the organiser removes the referee.
export const refereeLinkToken = (refId: string) => `${refId}.${sign(`referee:${refId}`).slice(0, 22)}`;
export function refereeIdFromToken(token: string): string | null {
  const [id, sig] = decodeURIComponent(token).split(".");
  if (!id || !sig) return null;
  const expected = Buffer.from(refereeLinkToken(id).split(".")[1]);
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}

// Cookie value for a signed-in manager: "<id>.<expiry ms>.<signature>".
export function managerSessionValue(managerId: string): string {
  const payload = `${managerId}.${Date.now() + YEAR * 1000}`;
  return `${payload}.${sign(payload)}`;
}

// Cookie value for the owner after both sign-in steps, valid for OWNER_SESSION_HOURS.
export function ownerSessionValue(userId: string): string {
  const payload = `owner:${userId}.${Date.now() + OWNER_SESSION_HOURS * 3600_000}`;
  return `${payload}.${sign(payload)}`;
}

// The id inside a signed, unexpired owner cookie, or null.
function readSigned(raw: string | undefined): string | null {
  if (!raw?.startsWith("owner:")) return null;
  const [id, exp, sig] = raw.slice("owner:".length).split(".");
  if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
  const expected = Buffer.from(sign(`owner:${id}.${exp}`));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}

// The signed-in manager: a valid, unexpired signed cookie for an account that still exists.
export const currentManager = cache(async (): Promise<Manager | null> => {
  const raw = (await cookies()).get(MANAGER_COOKIE)?.value;
  if (!raw) return null;
  const [id, exp, sig] = raw.split(".");
  if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
  const expected = Buffer.from(sign(`${id}.${exp}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return getManager(id);
});

export const currentManagerId = cache(async (): Promise<string | null> => (await currentManager())?.id ?? null);

const myTeamIds = cache(async (): Promise<string[]> => {
  const id = await currentManagerId();
  return id ? (await managedTeams(id)).map((t) => t.team_id) : [];
});

// How this browser has access to a team's Manager's Corner, if at all: a
// signed-in manager of the team, or the team's own PIN on this device. The
// Sidelnr owner has no way in: teams and events belong to their families and
// coaches (the owner page can only delete things and take managers off).
export async function adminAccess(team: Team): Promise<"manager" | "pin" | null> {
  if ((await myTeamIds()).includes(team.id)) return "manager";
  const token = adminToken(team);
  if (token && (await cookies()).get(adminCookie(team.id))?.value === token) return "pin";
  return null;
}

export async function isTeamAdmin(team: Team): Promise<boolean> {
  return (await adminAccess(team)) !== null;
}

// Whether this browser may see the team's page at all.
export async function canView(team: Team): Promise<boolean> {
  const token = joinToken(team);
  if (!token) return true;
  if ((await cookies()).get(joinCookie(team.id))?.value === token) return true;
  return isTeamAdmin(team);
}

// Storm United parents who picked their child before teams had their own links
// still carry the old un-scoped cookie; honour it so they don't have to re-pick.
const LEGACY_VOTER_COOKIE = "su_voter";
const LEGACY_TEAM = "storm-united";

/** The children this phone picked (minus any taken off it), approved or not. */
export async function pickedChildren(team: Team): Promise<string[]> {
  const store = await cookies();
  const raw =
    store.get(voterCookie(team.id))?.value ??
    (team.id === LEGACY_TEAM ? store.get(LEGACY_VOTER_COOKIE)?.value : undefined);
  const picked = [...new Set((raw ?? "").split(","))].filter((id) => id && isActivePlayer(team, id));
  const device = await currentDeviceId();
  if (!device || !picked.length) return picked;
  const removed = await removedChildren(team.id, device);
  return picked.filter((id) => !removed.includes(id));
}

/**
 * The child, or children (siblings in the same team), this phone belongs to:
 * picked, and let in by their family (phones.ts). A phone the team hasn't
 * recorded yet only gets children nobody else follows.
 */
export async function currentChildren(team: Team): Promise<string[]> {
  const picked = await pickedChildren(team);
  if (!picked.length) return picked;
  const device = await currentDeviceId();
  const phone = device ? await phoneFor(team.id, device) : null;
  if (phone) return picked.filter((c) => !ids(phone.pending).includes(c));
  const followed = (await listPhones(team.id)).flatMap((p) => approvedChildren(p));
  return picked.filter((c) => !followed.includes(c));
}

/** Children this phone picked that are still waiting for their family's OK. */
export async function waitingChildren(team: Team): Promise<string[]> {
  const device = await currentDeviceId();
  const phone = device ? await phoneFor(team.id, device) : null;
  if (!phone) return [];
  const picked = await pickedChildren(team);
  return ids(phone.pending).filter((c) => picked.includes(c));
}

/**
 * Who this phone is in the team (people.ts): "p:<member_id>", once it has
 * picked a child and been recorded. Null before that.
 */
export async function currentPerson(team: Team): Promise<string | null> {
  const device = await currentDeviceId();
  if (!device || !(await currentChildren(team)).length) return null;
  const phone = await phoneFor(team.id, device);
  return phone?.member_id ? personId(phone.member_id) : null;
}

/**
 * Who this phone is in private messages: its person first, then (for older
 * conversations, from before people) the children it picked ("Sam's parent"),
 * and in Manager's Corner "coach". Null for players' own phones ("I am…"):
 * private messages are for parents, family and coaches.
 */
export async function dmIdentities(team: Team): Promise<string[] | null> {
  if (await isPlayerSelf(team)) return null;
  const [person, children, admin] = await Promise.all([currentPerson(team), currentChildren(team), isTeamAdmin(team)]);
  const ids = [...(person ? [person] : []), ...children];
  return admin ? ["coach", ...ids] : ids;
}

/** Whether this phone is the player's own ("I am…") rather than a parent's. */
export async function isPlayerSelf(team: Team): Promise<boolean> {
  return (await cookies()).get(selfCookie(team.id))?.value === "1";
}

/**
 * The family's id: its first child. One MVP ballot per family, chat posts
 * and message acknowledgements hang off it.
 */
export async function currentVoter(team: Team): Promise<string | null> {
  return (await currentChildren(team))[0] ?? null;
}

// Who this browser posts as in the team chat: the coach (team admin) or its
// person ("Leo's Dad"). Phones not recorded yet post as the family, like before.
/** Who this phone is in the team as a family member ("Leo's Dad"), if anyone. */
export async function familyAuthor(team: Team): Promise<string | null> {
  return (await currentPerson(team)) ?? (await currentVoter(team));
}

/**
 * Who a chat message is from: the coach on an unlocked phone, else the family.
 * A coach who is also a parent on the same phone can choose to send as their
 * family instead (asFamily).
 */
export async function chatAuthor(team: Team, asFamily = false): Promise<string | null> {
  const family = await familyAuthor(team);
  if ((await isTeamAdmin(team)) && !(asFamily && family)) return "coach";
  return family;
}
