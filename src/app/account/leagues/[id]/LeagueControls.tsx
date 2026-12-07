"use client";

import { useState, useTransition } from "react";
import { addReferee, assignReferee, removeReferee, updateReferee } from "@/app/score-card-actions";

type Ref = { id: string; name: string; phone: string | null; paid: boolean; fee: number | null; link: string; done: number };
const field = "w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base";

/** Who referees a game (or several, e.g. a whole pitch for the night). */
export function RefSelect({
  leagueId,
  keys,
  value,
  refs,
  label,
  placeholder = "No referee",
}: {
  leagueId: string;
  keys: string[];
  value: string;
  refs: { id: string; name: string }[];
  label: string;
  placeholder?: string;
}) {
  const [pending, start] = useTransition();
  const [v, setV] = useState(value);
  return (
    <select
      aria-label={label}
      value={v}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value;
        setV(next);
        start(async () => {
          const res = await assignReferee(leagueId, keys, next || null);
          if (res.error) alert(res.error);
        });
      }}
      className="w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm disabled:opacity-50"
    >
      <option value="">{placeholder}</option>
      {refs.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </select>
  );
}

/**
 * Shares a link with the phone's share sheet (WhatsApp, Messenger, Messages,
 * email…). Where there's no share sheet (most computers), copies the message
 * and link instead, ready to paste anywhere.
 */
export function ShareButton({ title, text, url, label = "Share link" }: { title: string; text: string; url: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (typeof navigator.share === "function") {
          try {
            await navigator.share({ title, text, url });
            return;
          } catch (e) {
            if (e instanceof DOMException && e.name === "AbortError") return; // closed the share sheet
          }
        }
        try {
          await navigator.clipboard.writeText(`${text}\n${url}`);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        } catch {
          prompt("Copy this and send it:", `${text}\n${url}`);
        }
      }}
      className="rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white"
    >
      {copied ? "Message copied" : label}
    </button>
  );
}

/** Copies text (the night's results) to the clipboard. */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {
          prompt("Copy this:", text);
        }
      }}
      className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium"
    >
      {done ? "Copied" : label}
    </button>
  );
}

/** The league's referees: add, change, remove, and each one's private link. */
export function Referees({ leagueId, refs, leagueName }: { leagueId: string; refs: Ref[]; leagueName: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      {refs.length === 0 && <p className="text-sm text-zinc-500">No referees yet. Add them here, then give each game one.</p>}
      <ul className="divide-y divide-zinc-100">
        {refs.map((r) => (
          <li key={r.id} className="py-2.5">
            {editing === r.id ? (
              <RefForm leagueId={leagueId} existing={r} onDone={() => setEditing(null)} />
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{r.name}</span>
                  <span className="text-xs text-zinc-500">
                    {r.paid ? `Paid${r.fee !== null ? ` · $${r.fee.toFixed(2)} a game` : ""}` : "Volunteer"}
                  </span>
                </div>
                <div className="text-xs text-zinc-500">
                  {r.done} {r.done === 1 ? "card" : "cards"} sent
                  {r.paid && r.fee !== null ? ` · $${(r.done * r.fee).toFixed(2)} for the season` : ""}
                  {r.phone ? ` · ${r.phone}` : ""}
                </div>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <ShareButton
                    title={`Referee: ${leagueName}`}
                    text={`Hi ${r.name.split(" ")[0]}, here are your games to referee for ${leagueName}. Open the link to see them and fill in the score cards (no app or sign-in needed):`}
                    url={r.link}
                  />
                  <CopyButton text={r.link} label="Copy link" />
                  <button type="button" onClick={() => setEditing(r.id)} className="rounded-lg px-2 py-1.5 text-sm text-zinc-600 underline">
                    Change
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {editing === "new" ? (
        <RefForm leagueId={leagueId} onDone={() => setEditing(null)} />
      ) : (
        <button type="button" onClick={() => setEditing("new")} className="w-full rounded-xl border border-zinc-300 px-4 py-2.5 text-sm font-semibold">
          + Add a referee
        </button>
      )}
    </div>
  );
}

function RefForm({ leagueId, existing, onDone }: { leagueId: string; existing?: Ref; onDone: () => void }) {
  const [name, setName] = useState(existing?.name ?? "");
  const [phone, setPhone] = useState(existing?.phone ?? "");
  const [paid, setPaid] = useState(existing?.paid ?? false);
  const [fee, setFee] = useState(existing?.fee?.toString() ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const input = { name, phone, paid, fee };
      const res = existing ? await updateReferee(leagueId, existing.id, input) : await addReferee(leagueId, input);
      if (res.error) return setMsg(res.error);
      onDone();
    });
  return (
    <div className="space-y-2 rounded-xl bg-zinc-50 p-3">
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" maxLength={60} className={field} />
      <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Mobile (optional)" inputMode="tel" maxLength={30} className={field} />
      <div className="flex gap-2 text-sm">
        {[false, true].map((p) => (
          <button
            key={String(p)}
            type="button"
            onClick={() => setPaid(p)}
            className={`flex-1 rounded-lg px-3 py-2 font-medium ${paid === p ? "bg-zinc-900 text-white" : "border border-zinc-300 bg-white"}`}
          >
            {p ? "Paid" : "Volunteer"}
          </button>
        ))}
      </div>
      {paid && (
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Fee per game ($)</span>
          <input value={fee} onChange={(e) => setFee(e.target.value)} inputMode="decimal" placeholder="e.g. 25" className={field} />
        </label>
      )}
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={pending || !name.trim()} onClick={save} className="flex-1 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onDone} className="rounded-xl border border-zinc-300 px-4 py-2 text-sm">
          Cancel
        </button>
        {existing && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              confirm(`Remove ${existing.name}? Their link stops working and their games go back to no referee.`) &&
              start(async () => {
                const res = await removeReferee(leagueId, existing.id);
                if (res.error) return setMsg(res.error);
                onDone();
              })
            }
            className="rounded-xl px-2 py-2 text-sm text-red-600 underline"
          >
            Remove
          </button>
        )}
      </div>
    </div>
  );
}
