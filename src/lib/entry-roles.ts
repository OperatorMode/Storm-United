// Volunteer roles for event entries (no server code: the entry forms use it too).

/** What volunteers can help with on the day. */
export const VOLUNTEER_ROLES = ["Referee", "First aid", "Canteen", "Set up and pack down", "Scoring and results", "Anything"] as const;

export const isRefereeRole = (role: string | null | undefined) => !!role && /\b(ref|referee|umpire|official)/i.test(role);
