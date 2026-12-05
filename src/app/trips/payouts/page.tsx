import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { loadTripPayoutBoards, type TripPayoutBoard } from "@/lib/pirates-par-payouts.server";
import type { PayoutGame } from "@/lib/pirates-par-payout-board";

export const dynamic = "force-dynamic";

function money(amount: number): string {
  return `$${amount.toFixed(2).replace(/\.00$/, "")}`;
}

function GameCard({ game, name }: { game: PayoutGame; name: (playerId: string) => string }) {
  const paid = game.lines.reduce((total, line) => total + line.amount, 0);
  return (
    <div className="rounded border border-slate-700 bg-slate-800/60 p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h4 className="font-semibold text-amber-300">{game.title}</h4>
        <span className="text-xs text-slate-400">
          {game.pot !== null ? `Pot ${money(game.pot)} · ` : ""}Paid {money(paid)}
        </span>
      </div>
      {game.lines.length === 0 ? (
        <p className="text-sm text-slate-400">No winners yet</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {game.lines.map((line) => (
            <li key={`${line.playerId}:${line.detail}`} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="font-medium text-white">{name(line.playerId)}</span>
                <span className="ml-2 text-xs text-slate-400">{line.detail}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{money(line.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TripPayouts({ board }: { board: TripPayoutBoard }) {
  const name = (playerId: string) => board.names[playerId] ?? playerId;
  const dayNumbers = board.days.map((day) => day.dayNumber);
  return (
    <section className="space-y-4 rounded-lg bg-slate-900 p-4 text-slate-100 shadow-md">
      <header>
        <p className="text-xs font-bold uppercase tracking-wide text-amber-400">Pirate&apos;s Par payouts</p>
        <h2 className="text-xl font-bold">{board.tripName}</h2>
        <p className="text-sm text-slate-300">Updates every 30 seconds. Live days are not final until the round is finished.</p>
      </header>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-amber-300">Running total</h3>
        <div className="overflow-x-auto rounded border border-slate-700">
          <table className="w-full min-w-[20rem] text-sm">
            <thead className="bg-slate-800 text-left text-xs uppercase text-slate-400">
              <tr>
                <th className="px-2 py-2">Player</th>
                <th className="px-2 py-2 text-right text-amber-300">Total</th>
                {dayNumbers.map((dayNumber) => (
                  <th key={dayNumber} className="px-2 py-2 text-right">D{dayNumber}</th>
                ))}
                {board.putting.length > 0 && <th className="px-2 py-2 text-right">Putt</th>}
                {board.isFinal && <th className="px-2 py-2 text-right">Trip</th>}
              </tr>
            </thead>
            <tbody>
              {board.rolling.map((line) => (
                <tr key={line.playerId} className="border-t border-slate-800">
                  <td className="px-2 py-1.5 font-medium">{name(line.playerId)}</td>
                  <td className="px-2 py-1.5 text-right font-bold tabular-nums text-amber-300">{line.total > 0 ? money(line.total) : "–"}</td>
                  {dayNumbers.map((dayNumber) => (
                    <td key={dayNumber} className="px-2 py-1.5 text-right tabular-nums text-slate-300">
                      {line.byDay[dayNumber] ? money(line.byDay[dayNumber]) : "–"}
                    </td>
                  ))}
                  {board.putting.length > 0 && (
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-300">
                      {line.extra > 0 ? money(line.extra) : "–"}
                    </td>
                  )}
                  {board.isFinal && (
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-300">
                      {line.tripPrize > 0 ? money(line.tripPrize) : "–"}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {board.isFinal && board.tripPrizeLines.length > 0 && (
        <GameCard
          game={{ key: "team_net", title: "Trip individual net", pot: null, lines: board.tripPrizeLines }}
          name={name}
        />
      )}

      {board.putting.map((contest) => (
        <div key={contest.id} className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">
              Putting · {contest.name}
              <span className="ml-2 text-xs font-normal text-slate-400">{contest.final ? "final" : "live, not final"}</span>
            </h3>
            <Link href={`/putting/${contest.id}`} className="shrink-0 text-sm text-amber-400 underline">
              Leaderboard
            </Link>
          </div>
          <GameCard game={contest.game} name={name} />
        </div>
      ))}

      {[...board.days].reverse().map((day) => (
        <div key={day.roundId} className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">
              Day {day.dayNumber} · {day.courseName}
              <span className="ml-2 text-xs font-normal text-slate-400">
                {day.status === "FINISHED" ? "final" : "live, not final"} · {money(day.total)} paid
              </span>
            </h3>
            <Link href={`/rounds/${day.roundId}/summary`} className="shrink-0 text-sm text-amber-400 underline">
              Day detail
            </Link>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {day.games.map((game) => (
              <GameCard key={game.key} game={game} name={name} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

export default async function TripPayoutsPage() {
  const boards = await loadTripPayoutBoards();
  return (
    <div className="space-y-4">
      <AutoRefresh seconds={30} />
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Trip payouts</h1>
        <Link href="/trips" className="text-sm underline">Standings</Link>
      </div>
      {boards.length === 0 ? (
        <p className="rounded bg-white p-4 text-sm text-gray-600 shadow">No Pirate&apos;s Par trip rounds yet.</p>
      ) : (
        boards.map((board) => <TripPayouts key={board.key} board={board} />)
      )}
    </div>
  );
}
