import { formatDay, formatTime } from "@/lib/time";
import { pitchLabel, roundLabel } from "@/lib/league";
import { shortCompetition, type loadCardGame } from "@/lib/score-cards";

type Loaded = NonNullable<Awaited<ReturnType<typeof loadCardGame>>>;

// The top of a score card, as on the paper sheet: pitch, time, age group,
// round and date, then the two teams.
export function ScoreCardHeader({ data }: { data: Loaded }) {
  const { game, competition, tz } = data;
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="text-2xl font-bold uppercase tracking-tight">{pitchLabel(game.pitch) || "Game"}</div>
        <div className="text-right text-sm font-medium">
          <div>
            {formatTime(game.kickoff, tz)} · {shortCompetition(competition)}
            {roundLabel(game) ? ` · ${roundLabel(game, true)}` : ""}
          </div>
          <div className="text-zinc-500">{formatDay(game.kickoff, tz)}</div>
        </div>
      </div>
      <div className="mt-3 border-t border-zinc-900 pt-2 text-lg font-semibold">
        {game.home} <span className="font-normal text-zinc-400">v</span> {game.away}
      </div>
    </section>
  );
}
