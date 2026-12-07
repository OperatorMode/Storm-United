import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLeagueOrganiser } from "@/app/score-card-actions";
import { dayOf, listReferees, loadCardGame } from "@/lib/score-cards";
import { ScoreCardHeader } from "@/components/ScoreCardHeader";
import { ScoreCardForm } from "@/components/ScoreCardForm";

export const metadata: Metadata = { title: "Score card · Sidelnr", robots: { index: false } };

// A score card opened by the organiser: to see it in full, fill it in for a
// referee, fix it, or take it back.
export default async function OrganiserCardPage({ params }: PageProps<"/account/leagues/[id]/cards/[competition]/[game]">) {
  const { id, competition, game } = await params;
  if (!(await isLeagueOrganiser(id))) notFound();
  const data = await loadCardGame(decodeURIComponent(competition), decodeURIComponent(game));
  if (!data || data.competition.league_id !== id) notFound();
  const ref = (await listReferees(id)).find((r) => r.id === data.card.referee_id);
  return (
    <div className="space-y-4">
      <Link href={`/account/leagues/${id}/games?night=${dayOf(data.game.kickoff, data.tz)}`} className="text-sm text-zinc-500 underline">
        ← Games
      </Link>
      <ScoreCardHeader data={data} />
      <p className="text-sm text-zinc-500">{ref ? `Referee: ${ref.name}.` : "No referee for this game."} You can fill in or fix the card here too.</p>
      <ScoreCardForm
        as={null}
        organiser
        competitionId={data.competition.id}
        gameId={data.game.id}
        home={{ name: data.game.home, squad: data.homeSquad }}
        away={{ name: data.game.away, squad: data.awaySquad }}
        initial={data.card}
      />
    </div>
  );
}
