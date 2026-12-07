import type { CardStatus } from "@/lib/score-cards";

const STYLE: Record<CardStatus, [string, string]> = {
  waiting: ["bg-zinc-100 text-zinc-600", "Not started"],
  started: ["bg-amber-100 text-amber-800", "In progress"],
  done: ["bg-emerald-100 text-emerald-800", "Sent"],
};

export function StatusChip({ status }: { status: CardStatus }) {
  const [cls, label] = STYLE[status];
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{label}</span>;
}
