"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// The league workspace's bottom menu: Home · Games · Refs · Teams · Results.
// An event's menu: Home · Draw · Refs · Entries · Results.
export function LeagueTabBar({
  leagueId,
  event = false,
  badges,
}: {
  leagueId: string;
  event?: boolean;
  badges: { refs: number; results: number; entries?: number };
}) {
  const path = usePathname();
  const base = `/account/leagues/${leagueId}`;
  const tabs = [
    { href: base, label: "Home", icon: HomeIcon, badge: 0, on: path === base },
    { href: `${base}/games`, label: event ? "Draw" : "Games", icon: CalendarIcon, badge: 0, on: path.startsWith(`${base}/games`) || path.startsWith(`${base}/cards`) },
    { href: `${base}/refs`, label: "Refs", icon: WhistleIcon, badge: badges.refs, on: path.startsWith(`${base}/refs`) },
    event
      ? { href: `${base}/entries`, label: "Entries", icon: TeamIcon, badge: badges.entries ?? 0, on: path.startsWith(`${base}/entries`) }
      : { href: `${base}/teams`, label: "Teams", icon: TeamIcon, badge: 0, on: path.startsWith(`${base}/teams`) },
    { href: `${base}/results`, label: "Results", icon: TrophyIcon, badge: badges.results, on: path.startsWith(`${base}/results`) },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto grid max-w-2xl grid-cols-5">
        {tabs.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.on ? "page" : undefined}
              className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${t.on ? "text-zinc-950" : "text-zinc-400"}`}
            >
              <span className="relative">
                <t.icon />
                {t.badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 grid min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-4 text-on-accent">
                    {t.badge}
                  </span>
                )}
              </span>
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const iconProps = { width: 22, height: 22, fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
function HomeIcon() {
  return (
    <svg {...iconProps} viewBox="0 0 24 24" aria-hidden>
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
    </svg>
  );
}
function CalendarIcon() {
  return (
    <svg {...iconProps} viewBox="0 0 24 24" aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4M7 14h3M14 14h3M7 17h3" />
    </svg>
  );
}
function WhistleIcon() {
  return (
    <svg {...iconProps} viewBox="0 0 24 24" aria-hidden>
      <circle cx="9" cy="14" r="5" />
      <path d="M12.5 10.5 21 7v4l-6.5 2M4 9V4M2 6h4" />
    </svg>
  );
}
function TeamIcon() {
  return (
    <svg {...iconProps} viewBox="0 0 24 24" aria-hidden>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
    </svg>
  );
}
function TrophyIcon() {
  return (
    <svg {...iconProps} viewBox="0 0 24 24" aria-hidden>
      <path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8M9 18h6" />
    </svg>
  );
}
