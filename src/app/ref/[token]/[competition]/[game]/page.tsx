import type { Metadata } from "next";
import Link from "next/link";
import { refereeIdFromToken } from "@/lib/session";
import { getReferee, loadCardGame } from "@/lib/score-cards";
import { ScoreCardHeader } from "@/components/ScoreCardHeader";
import { ScoreCardForm } from "@/components/ScoreCardForm";
import { Stopped } from "../../../Stopped";

export const metadata: Metadata = { title: "Score card · Sidelnr", robots: { index: false } };

// A score card, opened from the referee's own link.
export default async function RefereeCardPage({ params }: PageProps<"/ref/[token]/[competition]/[game]">) {
  const { token, competition, game } = await params;
  const refId = refereeIdFromToken(token);
  const ref = refId ? await getReferee(refId) : null;
  if (!ref) return <Stopped />;
  const data = await loadCardGame(decodeURIComponent(competition), decodeURIComponent(game));
  const back = (
    <Link href={`/ref/${token}`} className="text-sm text-zinc-500 underline">
      ← My games
    </Link>
  );
  if (!data || data.competition.league_id !== ref.league_id || data.card.referee_id !== ref.id) {
    return (
      <div className="mx-auto max-w-md space-y-3 p-4">
        {back}
        <p className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
          This game isn’t yours to referee any more. The organiser may have given it to someone else.
        </p>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-md space-y-4 p-4 pb-10">
      {back}
      <ScoreCardHeader data={data} />
      <ScoreCardForm
        as={token}
        competitionId={data.competition.id}
        gameId={data.game.id}
        home={{ name: data.game.home, squad: data.homeSquad }}
        away={{ name: data.game.away, squad: data.awaySquad }}
        initial={data.card}
      />
    </div>
  );
}
