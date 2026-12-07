import { redirect } from "next/navigation";

// Score cards moved into the league workspace: games and their cards are under Games.
export default async function OldScoreCards({ params }: PageProps<"/account/leagues/[id]/cards">) {
  redirect(`/account/leagues/${(await params).id}/games`);
}
