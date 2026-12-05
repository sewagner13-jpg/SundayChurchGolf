import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { PuttingOperatorPanel } from "@/components/putting-operator-panel";
import { PuttingScoreEntry } from "@/components/putting-score-entry";
import { formatToPar, placeLabel, undrawnPlayers } from "@/lib/putting-contest";
import { loadPuttingContest } from "@/lib/putting-contest.server";

export const dynamic = "force-dynamic";

function money(amount: number): string {
  return `$${amount.toFixed(2).replace(/\.00$/, "")}`;
}

export default async function PuttingContestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contest = await loadPuttingContest(id);
  if (!contest) notFound();
  const { data, result, names } = contest;
  const name = (playerId: string) => names[playerId] ?? "?";
  const finished = contest.status === "FINISHED";
  const inHat = undrawnPlayers(data);

  return (
    <div className="space-y-4">
      <AutoRefresh seconds={20} />
      <header className="space-y-1">
        <Link href="/putting" className="text-sm text-green-800 underline">All putting contests</Link>
        <h1 className="text-xl font-bold">{contest.name}</h1>
        <p className="text-sm text-gray-600">
          Side game · alternate shot · {data.holes} holes · par {data.parPerHole} each · pot {money(data.pot)} paid{" "}
          {result.prizes.map(money).join(" / ")}
        </p>
        <p className="text-sm font-semibold">
          {contest.status === "SETUP" ? "Waiting for the team draw" : finished ? "Final" : "Live, not final"}
        </p>
      </header>

      <Link
        href={`/putting/${id}/draw`}
        className="block rounded-lg bg-emerald-900 px-4 py-3 text-center font-bold text-amber-300 shadow-md"
      >
        {inHat.length > 0 ? "Team draw (at the tee)" : "Team draw"}
      </Link>

      {contest.status === "DRAWN" && (
        <PuttingScoreEntry
          contestId={id}
          teams={data.teams}
          holes={data.holes}
          parPerHole={data.parPerHole}
          scores={data.scores}
          names={names}
        />
      )}

      {data.teams.length > 0 && (
        <section className="rounded-lg bg-white p-4 shadow-md">
          <h2 className="mb-2 font-bold">Leaderboard</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-gray-500">
                <tr>
                  <th className="py-1 pr-2">Pos</th>
                  <th className="py-1 pr-2">Team</th>
                  <th className="py-1 pr-2 text-right">To par</th>
                  <th className="py-1 pr-2 text-right">Thru</th>
                  <th className="py-1 text-right">Won</th>
                </tr>
              </thead>
              <tbody>
                {result.teams.map((team) => (
                  <tr key={team.teamNumber} className="border-t border-gray-100 align-top">
                    <td className="py-2 pr-2 font-bold">{placeLabel(team.place, team.tiedWith)}</td>
                    <td className="py-2 pr-2">
                      <span className="text-xs text-gray-500">T{team.teamNumber} </span>
                      <span className="font-medium">{name(team.playerIds[0])} &amp; {name(team.playerIds[1])}</span>
                      {team.holesPlayed > 0 && <span className="block text-xs text-gray-500">{team.strokes} strokes</span>}
                    </td>
                    <td className="py-2 pr-2 text-right font-bold tabular-nums">{formatToPar(team.toPar, team.holesPlayed)}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{team.complete ? "F" : team.holesPlayed || "–"}</td>
                    <td className="py-2 text-right tabular-nums">
                      {team.prize > 0 ? (
                        <>
                          <span className="font-bold">{money(team.prize)}</span>
                          <span className="block text-xs text-gray-500">{money(team.prizePerPlayer[0])} each</span>
                        </>
                      ) : (
                        "–"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!finished && <p className="mt-2 text-xs text-gray-500">Money shown is where things stand now. It is final when the organizer finishes the contest.</p>}
        </section>
      )}


      {inHat.length > 0 && (
        <section className="rounded-lg bg-white p-4 shadow-md">
          <h2 className="mb-1 font-bold">Still in the draw ({inHat.length})</h2>
          <p className="mb-1 text-xs text-gray-500">
            {data.teams.length} of {data.playerIds.length / 2} teams drawn. This page updates on its own; your team shows up here once it is drawn.
          </p>
          <p className="text-sm text-gray-700">{inHat.map(name).join(", ")}</p>
        </section>
      )}

      <PuttingOperatorPanel contestId={id} status={contest.status} pot={data.pot} payoutPercents={data.payoutPercents} />
    </div>
  );
}
