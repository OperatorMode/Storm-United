"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { reopenScoreCard, saveScoreCard, type CardInput } from "@/app/score-card-actions";
import type { ScoreCard } from "@/lib/score-cards";

type Side = { name: string; squad: string[] };
type Draft = { home_in: string[]; away_in: string[]; ht_home: number | null; ht_away: number | null; ft_home: number | null; ft_away: number | null; notes: string };

const fromCard = (c: ScoreCard): Draft => ({
  home_in: c.home_in,
  away_in: c.away_in,
  ht_home: c.ht_home,
  ht_away: c.ht_away,
  ft_home: c.ft_home,
  ft_away: c.ft_away,
  notes: c.notes ?? "",
});
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// The score card on the referee's phone, laid out like the paper sheet: who's
// in for each team, the half-time and full-time score, cards or injuries.
// Saves as it goes, and keeps a copy on the phone until the save goes
// through, so a lost signal or a closed tab doesn't lose the card.
export function ScoreCardForm({
  as,
  competitionId,
  gameId,
  home,
  away,
  initial,
  organiser = false,
}: {
  as: string | null; // the referee's link token, or null for an organiser
  competitionId: string;
  gameId: string;
  home: Side;
  away: Side;
  initial: ScoreCard;
  organiser?: boolean;
}) {
  const storeKey = `sidelnr-card:${competitionId}|${gameId}`;
  const [draft, setDraft] = useState<Draft>(() => fromCard(initial));
  const [sentAt, setSentAt] = useState<string | null>(initial.submitted_at);
  const [state, setState] = useState<"saved" | "saving" | "unsaved" | "offline">("saved");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const dirty = useRef(false);

  // A copy left on this phone by a save that didn't go through: carry on from it.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storeKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as { draft: Draft; at: string };
      if (saved.at > initial.updated_at) {
        dirty.current = true;
        queueMicrotask(() => {
          setDraft(saved.draft);
          setState("unsaved");
        });
      } else localStorage.removeItem(storeKey);
    } catch {
      /* no storage */
    }
  }, [storeKey, initial.updated_at]);

  const save = useCallback(
    async (d: Draft, send: boolean) => {
      setState("saving");
      try {
        const res = await saveScoreCard(as, competitionId, gameId, d as CardInput, send);
        if ("error" in res && res.error) {
          setError(res.error);
          setState("unsaved");
          return false;
        }
        dirty.current = false;
        setError(null);
        setState("saved");
        if (res.card?.submitted_at) setSentAt(res.card.submitted_at);
        try {
          localStorage.removeItem(storeKey);
        } catch {}
        return true;
      } catch {
        setState("offline"); // no signal: kept on the phone, tried again below
        return false;
      }
    },
    [as, competitionId, gameId, storeKey],
  );

  // Save a moment after each change; keep trying while there's no signal.
  useEffect(() => {
    if (!dirty.current) return;
    try {
      localStorage.setItem(storeKey, JSON.stringify({ draft, at: new Date().toISOString() }));
    } catch {}
    const t = setTimeout(() => void save(draft, false), 800);
    return () => clearTimeout(t);
  }, [draft, save, storeKey]);
  useEffect(() => {
    if (state !== "offline") return;
    const retry = () => dirty.current && void save(draft, false);
    const t = setInterval(retry, 10_000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", retry);
    };
  }, [state, draft, save]);

  const change = (patch: Partial<Draft>) => {
    dirty.current = true;
    setState("unsaved");
    setDraft((d) => ({ ...d, ...patch }));
  };

  const send = async () => {
    if (draft.ft_home === null || draft.ft_away === null) return setError("Add the full-time score first.");
    if (!confirm(`Send the card? Full time: ${home.name} ${draft.ft_home} – ${draft.ft_away} ${away.name}`)) return;
    setSending(true);
    dirty.current = true;
    await save(draft, true);
    setSending(false);
  };

  const reopen = async () => {
    if (!confirm("Take this card back? Its score comes off the results until it’s sent again.")) return;
    const res = await reopenScoreCard(competitionId, gameId);
    if (res.error) return setError(res.error);
    setSentAt(null);
  };

  return (
    <div className="space-y-4">
      <TeamList side={home} picked={draft.home_in} onChange={(home_in) => change({ home_in })} />
      <TeamList side={away} picked={draft.away_in} onChange={(away_in) => change({ away_in })} />

      <section className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
        <ScoreRow label="Half time" home={home.name} away={away.name} h={draft.ht_home} a={draft.ht_away} onChange={(ht_home, ht_away) => change({ ht_home, ht_away })} />
        <ScoreRow label="Full time" home={home.name} away={away.name} h={draft.ft_home} a={draft.ft_away} onChange={(ft_home, ft_away) => change({ ft_home, ft_away })} />
      </section>

      <label className="block rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
        <span className="mb-1 block text-sm font-semibold">Cards or injuries</span>
        <textarea
          value={draft.notes}
          onChange={(e) => change({ notes: e.target.value })}
          rows={3}
          maxLength={1000}
          placeholder="Who, what happened, which half (leave empty if none)"
          className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-base"
        />
      </label>

      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <p className="text-center text-xs text-zinc-500" aria-live="polite">
        {state === "saving"
          ? "Saving…"
          : state === "offline"
            ? "No signal: kept on this phone, it saves when the signal is back."
            : state === "unsaved"
              ? "Not saved yet"
              : "Saved"}
      </p>

      {sentAt ? (
        <div className="space-y-2 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-semibold">Sent to the organiser at {timeOf(sentAt)}.</p>
          <p>Anything you change now updates the result straight away.</p>
          {organiser && (
            <button type="button" onClick={reopen} className="text-xs underline">
              Take it back (unsent)
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={send}
          disabled={sending}
          className="w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-semibold text-white disabled:opacity-50"
        >
          {sending ? "Sending…" : "Send score card"}
        </button>
      )}
    </div>
  );
}

function TeamList({ side, picked, onChange }: { side: Side; picked: string[]; onChange: (names: string[]) => void }) {
  const [adding, setAdding] = useState("");
  // The team's squad, then anyone added on the night.
  const everyone = [...side.squad, ...picked.filter((p) => !side.squad.includes(p))];
  const add = () => {
    const name = adding.replace(/\s+/g, " ").trim().slice(0, 40);
    if (name && !picked.includes(name)) onChange([...picked, name]);
    setAdding("");
  };
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{side.name}</h2>
        <span className="text-xs text-zinc-500">{picked.length} in</span>
      </div>
      {everyone.length > 0 && (
        <ul className="divide-y divide-zinc-100">
          {everyone.map((n) => {
            const on = picked.includes(n);
            return (
              <li key={n}>
                <label className="flex cursor-pointer items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => onChange(on ? picked.filter((p) => p !== n) : [...picked, n])}
                    className="size-6 accent-emerald-600"
                  />
                  <span className={on ? "" : "text-zinc-500"}>{n}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {everyone.length === 0 && <p className="text-sm text-zinc-500">Add each player who’s in.</p>}
      <div className="mt-2 flex gap-2">
        <input
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          maxLength={40}
          placeholder="Add a player"
          className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-base"
        />
        <button type="button" onClick={add} disabled={!adding.trim()} className="shrink-0 rounded-xl border border-zinc-300 px-4 font-medium disabled:opacity-30">
          Add
        </button>
      </div>
    </section>
  );
}

function ScoreRow({
  label,
  home,
  away,
  h,
  a,
  onChange,
}: {
  label: string;
  home: string;
  away: string;
  h: number | null;
  a: number | null;
  onChange: (h: number | null, a: number | null) => void;
}) {
  return (
    <div>
      <div className="mb-1 text-sm font-semibold">{label}</div>
      <div className="flex items-center justify-between gap-2">
        <Stepper team={home} value={h} onChange={(v) => onChange(v, a)} />
        <span className="text-xl font-semibold text-zinc-400">:</span>
        <Stepper team={away} value={a} onChange={(v) => onChange(h, v)} />
      </div>
    </div>
  );
}

function Stepper({ team, value, onChange }: { team: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="min-w-0 flex-1 text-center">
      <div className="truncate text-xs text-zinc-500">{team}</div>
      <div className="mt-1 flex items-center justify-center gap-1.5">
        <button
          type="button"
          aria-label={`${team} minus one`}
          onClick={() => onChange(Math.max(0, (value ?? 0) - 1))}
          className="size-10 rounded-full border border-zinc-300 text-xl leading-none"
        >
          −
        </button>
        <input
          inputMode="numeric"
          value={value ?? ""}
          placeholder="–"
          aria-label={`${team} score`}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 2);
            onChange(v === "" ? null : Number(v));
          }}
          className="w-12 rounded-lg border border-zinc-300 py-1.5 text-center text-2xl font-semibold tabular-nums"
        />
        <button
          type="button"
          aria-label={`${team} plus one`}
          onClick={() => onChange(Math.min(99, (value ?? 0) + 1))}
          className="size-10 rounded-full border border-zinc-300 text-xl leading-none"
        >
          +
        </button>
      </div>
    </div>
  );
}
