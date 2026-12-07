"use client";

import { useState, useTransition } from "react";
import { submitEntry } from "@/app/entry-actions";
import { VOLUNTEER_ROLES } from "@/lib/entry-roles";

type Kind = "team" | "volunteer";
const field = "w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-base";

/** The public entry form: a team with its players, or a volunteer. */
export function RegisterForm({
  leagueId,
  eventName,
  divisions,
  start,
}: {
  leagueId: string;
  eventName: string;
  divisions: { id: string; name: string }[];
  start: Kind | null;
}) {
  const [kind, setKind] = useState<Kind | null>(start);
  const [done, setDone] = useState<{ kind: Kind; name: string } | null>(null);

  if (done) {
    return (
      <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-full bg-emerald-500 text-2xl text-white">✓</div>
        <div className="text-lg font-semibold text-emerald-950">{done.kind === "team" ? `${done.name} is entered` : `Thanks, ${done.name.split(" ")[0]}!`}</div>
        <p className="text-sm text-emerald-900">
          {done.kind === "team"
            ? `The organiser of ${eventName} will confirm your entry and get in touch with the details.`
            : `The organiser of ${eventName} will be in touch about the day.`}
        </p>
        <button
          type="button"
          onClick={() => {
            setDone(null);
            setKind(null);
          }}
          className="text-sm font-medium text-emerald-900 underline"
        >
          Enter another
        </button>
      </section>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["team", "Enter a team", "With your players"],
            ["volunteer", "Volunteer", "Referee, first aid, canteen…"],
          ] as const
        ).map(([k, title, sub]) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`rounded-2xl border p-4 text-left shadow-sm ${kind === k ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white"}`}
          >
            <span className="block font-semibold">{title}</span>
            <span className={`block text-xs ${kind === k ? "text-white/70" : "text-zinc-500"}`}>{sub}</span>
          </button>
        ))}
      </div>
      {kind === "team" && <TeamForm leagueId={leagueId} divisions={divisions} onDone={(name) => setDone({ kind, name })} />}
      {kind === "volunteer" && <VolunteerForm leagueId={leagueId} onDone={(name) => setDone({ kind, name })} />}
    </>
  );
}

function Label({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{title}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

function TeamForm({ leagueId, divisions, onDone }: { leagueId: string; divisions: { id: string; name: string }[]; onDone: (name: string) => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm"
      action={(f) =>
        start(async () => {
          const name = String(f.get("name") ?? "");
          const res = await submitEntry(leagueId, {
            kind: "team",
            name,
            competition_id: String(f.get("division") ?? "") || null,
            contact_name: String(f.get("contact") ?? ""),
            phone: String(f.get("phone") ?? ""),
            email: String(f.get("email") ?? ""),
            players: String(f.get("players") ?? ""),
            notes: String(f.get("notes") ?? ""),
            website: String(f.get("website") ?? ""),
          });
          if (res.error) return setMsg(res.error);
          onDone(name.trim());
        })
      }
    >
      <Label title="Team name">
        <input name="name" required maxLength={60} className={field} autoComplete="off" />
      </Label>
      {divisions.length > 1 ? (
        <Label title="Age group">
          <select name="division" required defaultValue="" className={field}>
            <option value="" disabled>
              Pick one…
            </option>
            {divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Label>
      ) : (
        <input type="hidden" name="division" value={divisions[0]?.id ?? ""} />
      )}
      <Label title="Manager or coach">
        <input name="contact" required maxLength={60} autoComplete="name" className={field} />
      </Label>
      <div className="grid grid-cols-2 gap-2">
        <Label title="Mobile">
          <input name="phone" inputMode="tel" autoComplete="tel" maxLength={30} className={field} />
        </Label>
        <Label title="Email">
          <input name="email" type="email" autoComplete="email" maxLength={120} className={field} />
        </Label>
      </div>
      <Label title="Players" hint="One per line. You can add the rest later with the organiser.">
        <textarea name="players" rows={7} placeholder={"Sam Lee\nAva Brown\n…"} className={field} />
      </Label>
      <Label title="Anything else (optional)">
        <textarea name="notes" rows={2} maxLength={1000} placeholder="e.g. we can only play after 10 am" className={field} />
      </Label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <button disabled={pending} className="w-full rounded-xl bg-accent px-4 py-3 font-semibold text-on-accent disabled:opacity-50">
        {pending ? "Sending…" : "Enter the team"}
      </button>
    </form>
  );
}

function VolunteerForm({ leagueId, onDone }: { leagueId: string; onDone: (name: string) => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [role, setRole] = useState<string>(VOLUNTEER_ROLES[0]);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm"
      action={(f) =>
        start(async () => {
          const name = String(f.get("name") ?? "");
          const res = await submitEntry(leagueId, {
            kind: "volunteer",
            name,
            role,
            phone: String(f.get("phone") ?? ""),
            email: String(f.get("email") ?? ""),
            notes: String(f.get("notes") ?? ""),
            website: String(f.get("website") ?? ""),
          });
          if (res.error) return setMsg(res.error);
          onDone(name.trim());
        })
      }
    >
      <Label title="Your name">
        <input name="name" required maxLength={60} autoComplete="name" className={field} />
      </Label>
      <div>
        <span className="mb-1 block text-sm font-medium">I can help with</span>
        <div className="flex flex-wrap gap-2">
          {VOLUNTEER_ROLES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`rounded-full px-3 py-1.5 text-sm ${role === r ? "bg-zinc-900 text-white" : "border border-zinc-300 bg-white"}`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Label title="Mobile">
          <input name="phone" inputMode="tel" autoComplete="tel" maxLength={30} className={field} />
        </Label>
        <Label title="Email">
          <input name="email" type="email" autoComplete="email" maxLength={120} className={field} />
        </Label>
      </div>
      <Label title="When can you help? (optional)">
        <textarea name="notes" rows={2} maxLength={1000} placeholder="e.g. all day, or the morning only" className={field} />
      </Label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <button disabled={pending} className="w-full rounded-xl bg-accent px-4 py-3 font-semibold text-on-accent disabled:opacity-50">
        {pending ? "Sending…" : "Put my hand up"}
      </button>
    </form>
  );
}
