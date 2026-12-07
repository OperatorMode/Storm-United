import Link from "next/link";
import { formatDay } from "@/lib/time";

// Pieces shared by the league workspace's pages.

/** The game nights as a row of dates to swipe through, the shown one picked. */
export function NightPicker({ nights, night, today, path }: { nights: string[]; night: string; today: string; path: string }) {
  return (
    <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {nights.map((d) => {
        const on = d === night;
        const date = new Date(`${d}T12:00:00Z`);
        const [weekday, rest] = formatDay(date, "UTC").split(", ");
        return (
          <Link
            key={d}
            href={`${path}?night=${d}`}
            scroll={false}
            className={`flex w-16 shrink-0 snap-start flex-col items-center rounded-xl border px-2 py-1.5 text-center ${
              on ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-700"
            }`}
          >
            <span className={`text-[10px] font-semibold uppercase ${on ? "text-white/70" : d === today ? "text-accent" : "text-zinc-400"}`}>
              {d === today ? "Today" : weekday}
            </span>
            <span className="text-sm font-semibold">{rest ?? weekday}</span>
          </Link>
        );
      })}
      
    </div>
  );
}

/** A number with a label, for the overview. */
export function Stat({ value, label, tone = "plain" }: { value: string | number; label: string; tone?: "plain" | "good" | "warn" }) {
  const colour = tone === "good" ? "text-emerald-700" : tone === "warn" ? "text-amber-700" : "text-zinc-900";
  return (
    <div className="rounded-xl bg-zinc-50 px-3 py-2.5">
      <div className={`text-2xl font-semibold tabular-nums ${colour}`}>{value}</div>
      <div className="text-xs text-zinc-500">{label}</div>
    </div>
  );
}

/** A thin progress bar (e.g. cards in out of games). */
export function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** A segmented switch between views of one page (links, so each view has its own address). */
export function Segments({ items }: { items: { href: string; label: string; on: boolean }[] }) {
  return (
    <div className="grid grid-flow-col gap-1 rounded-xl bg-zinc-200/70 p-1 text-sm font-medium">
      {items.map((i) => (
        <Link key={i.href} href={i.href} scroll={false} className={`rounded-lg px-3 py-1.5 text-center ${i.on ? "bg-white shadow-sm" : "text-zinc-600"}`}>
          {i.label}
        </Link>
      ))}
    </div>
  );
}
