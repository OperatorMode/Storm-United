import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Card } from "@/components/Card";
import { SidelnrLink } from "@/components/SidelnrLink";
import { StatusChip } from "@/components/CardStatusChip";
import { currentManagerId, isSuperAdmin, refereeLinkToken } from "@/lib/session";
import { isLeagueOrganiser } from "@/app/score-card-actions";
import { cardStatus, dayOf, gameKey, leagueGames, listCards, listReferees, pitchOrder, shortCompetition, type CardGame } from "@/lib/score-cards";
import { listLeagues } from "@/lib/store";
import { formatDay, formatTime } from "@/lib/time";
import { pitchLabel } from "@/lib/league";
import { now as clockNow } from "@/lib/clock";
import { CopyButton, Referees, RefSelect } from "./CardsAdmin";

export const metadata: Metadata = { title: "Score cards · Sidelnr", robots: { index: false } };

// Score cards (organiser): one night's games by pitch, each with its referee
// and whether its card is in, the night's results to copy, cards or injuries,
// and the league's referees with their links and games for the season.
export default async function ScoreCardsPage({ params, searchParams }: PageProps<"/account/leagues/[id]/cards">) {
  const { id } = await params;
  if (!(await currentManagerId()) && !(await isSuperAdmin())) redirect(`/login?next=/account/leagues/${id}/cards`);
  if (!(await isLeagueOrganiser(id))) notFound();
  const league = (await listLeagues()).find((l) => l.id === id);
  if (!league) notFound();

  const [{ games, competitions, tz }, refs, h] = await Promise.all([leagueGames(id), listReferees(id), headers()]);
  const cards = await listCards(competitions.map((c) => c.id));
  const cardOf = new Map(cards.map((c) => [gameKey(c.competition_id, c.game_id), c]));

  // The night shown: the one picked, else today, else the next with games, else the last.
  const days = [...new Set(games.map((g) => dayOf(g.kickoff, tz)))];
  const today = dayOf(clockNow(), tz);
  const picked = (await searchParams).day;
  const day =
    (typeof picked === "string" && days.includes(picked) ? picked : null) ?? days.find((d) => d >= today) ?? days.at(-1) ?? today;
  const i = days.indexOf(day);
  const tonight = games.filter((g) => dayOf(g.kickoff, tz) === day);
  const pitches = [...new Set(tonight.map((g) => g.pitch ?? ""))].sort(pitchOrder);
  const statusOf = (g: CardGame) => cardStatus(cardOf.get(g.key));
  const count = (s: string) => tonight.filter((g) => statusOf(g) === s).length;

  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "sidelnr.app";
  const proto = host.startsWith("localhost") ? "http" : "https";
  const refList = refs.map((r) => ({
    ...r,
    link: `${proto}://${host}/ref/${refereeLinkToken(r.id)}`,
    done: cards.filter((c) => c.referee_id === r.id && c.submitted_at).length,
  }));
  const refName = (refId: string | null | undefined) => refs.find((r) => r.id === refId)?.name ?? null;

  // The night's results, as text to copy into the league's own site or a message.
  const label = (g: CardGame) => `${shortCompetition(g.competition)}${g.round !== null ? ` Rd ${g.round}` : g.stage ? ` ${g.stage}` : ""}`;
  const sent = tonight.filter((g) => statusOf(g) === "done");
  const resultsText = sent
    .map((g) => {
      const c = cardOf.get(g.key)!;
      const ht = c.ht_home !== null && c.ht_away !== null ? ` (HT ${c.ht_home}–${c.ht_away})` : "";
      return `${label(g)} · ${pitchLabel(g.pitch)} ${formatTime(g.kickoff, tz)} · ${g.home} ${c.ft_home}–${c.ft_away} ${g.away}${ht}`;
    })
    .join("\n");
  const notes = tonight.filter((g) => cardOf.get(g.key)?.notes);

  return (
    <div className="mx-auto max-w-md space-y-4 p-4 pb-10 sm:max-w-2xl">
      <div className="flex items-center justify-between gap-3 text-sm text-zinc-500">
        <SidelnrLink className="text-zinc-900" />
        <Link href="/account/leagues" className="underline">
          My leagues
        </Link>
      </div>
      <div>
        <h1 className="text-xl font-semibold">Score cards</h1>
        <p className="text-sm text-zinc-500">
          {league.name}. Give each game a referee; they fill in its card on their phone, and you see it come in here.
        </p>
      </div>

      {days.length === 0 ? (
        <p className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600">No games in the draw yet.</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            {i > 0 ? (
              <Link href={`?day=${days[i - 1]}`} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm" aria-label="Previous day">
                ←
              </Link>
            ) : (
              <span className="w-10" />
            )}
            <div className="text-center">
              <div className="font-semibold">{day === today ? "Today" : formatDay(tonight[0].kickoff, tz)}</div>
              <div className="text-xs text-zinc-500">
                {tonight.length} games · {count("done")} sent · {count("started")} in progress · {count("waiting")} not started
              </div>
            </div>
            {i < days.length - 1 ? (
              <Link href={`?day=${days[i + 1]}`} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm" aria-label="Next day">
                →
              </Link>
            ) : (
              <span className="w-10" />
            )}
          </div>

          {pitches.map((p) => {
            const onPitch = tonight.filter((g) => (g.pitch ?? "") === p);
            const refIds = [...new Set(onPitch.map((g) => cardOf.get(g.key)?.referee_id ?? ""))];
            return (
              <Card
                key={p || "none"}
                title={pitchLabel(p) || "No pitch"}
                aside={
                  refs.length > 0 && (
                    <div className="w-40">
                      <RefSelect
                        key={`${day}-${p}-${refIds.join()}`}
                        leagueId={id}
                        keys={onPitch.map((g) => g.key)}
                        value={refIds.length === 1 ? refIds[0] : ""}
                        refs={refs}
                        label={`Referee for every game on ${pitchLabel(p) || "this pitch"}`}
                        placeholder={refIds.length === 1 ? "No referee" : "Whole pitch…"}
                      />
                    </div>
                  )
                }
              >
                <ul className="divide-y divide-zinc-100">
                  {onPitch.map((g) => {
                    const c = cardOf.get(g.key);
                    const status = statusOf(g);
                    return (
                      <li key={g.key} className="space-y-1.5 py-2.5">
                        <div className="flex items-start gap-3">
                          <span className="w-16 shrink-0 text-sm font-semibold">{formatTime(g.kickoff, tz)}</span>
                          <Link
                            href={`/account/leagues/${id}/cards/${encodeURIComponent(g.competition.id)}/${encodeURIComponent(g.id)}`}
                            className="min-w-0 flex-1"
                          >
                            <span className="block font-medium">
                              {g.home}{" "}
                              {status === "done" ? (
                                <b className="tabular-nums">
                                  {c!.ft_home}–{c!.ft_away}
                                </b>
                              ) : (
                                <span className="text-zinc-400">v</span>
                              )}{" "}
                              {g.away}
                            </span>
                            <span className="block text-xs text-zinc-500">
                              {label(g)}
                              {c?.notes ? " · ⚠ cards or injuries" : ""}
                            </span>
                          </Link>
                          <StatusChip status={status} />
                        </div>
                        {refs.length > 0 ? (
                          <div className="pl-[4.75rem]">
                            <RefSelect key={c?.referee_id ?? ""} leagueId={id} keys={[g.key]} value={c?.referee_id ?? ""} refs={refs} label={`Referee for ${g.home} v ${g.away}`} />
                          </div>
                        ) : (
                          refName(c?.referee_id) && <div className="pl-[4.75rem] text-xs text-zinc-500">{refName(c?.referee_id)}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}

          <Card title="Results" aside={sent.length > 0 && <CopyButton text={resultsText} />}>
            {sent.length ? (
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{resultsText}</pre>
            ) : (
              <p className="text-sm text-zinc-500">Results show here as the cards are sent, ready to copy into your own site.</p>
            )}
          </Card>

          {notes.length > 0 && (
            <Card title="Cards or injuries">
              <ul className="space-y-2 text-sm">
                {notes.map((g) => (
                  <li key={g.key}>
                    <div className="text-xs text-zinc-500">
                      {label(g)} · {pitchLabel(g.pitch)} {formatTime(g.kickoff, tz)} · {g.home} v {g.away}
                      {refName(cardOf.get(g.key)?.referee_id) ? ` · ${refName(cardOf.get(g.key)?.referee_id)}` : ""}
                    </div>
                    <div className="whitespace-pre-wrap">{cardOf.get(g.key)!.notes}</div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      <Card title="Referees">
        <Referees leagueId={id} refs={refList} leagueName={league.short_name ?? league.name} />
      </Card>
    </div>
  );
}
