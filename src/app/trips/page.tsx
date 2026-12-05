import Link from "next/link";
import { loadTrips, type TripView } from "@/lib/pirates-par.server";

export const dynamic = "force-dynamic";

function money(amount: number): string {
  return `$${amount.toFixed(2).replace(/\.00$/, "")}`;
}

function TripBoard({ trip }: { trip: TripView }) {
  const name = (playerId: string) => trip.names[playerId] ?? playerId;
  const dayNumbers = Array.from({ length: trip.totalDays }, (_, index) => index + 1);
  const finishedDays = trip.days.filter((day) => day.status === "FINISHED").length;

  return (
    <section className="space-y-4 rounded-lg bg-slate-900 p-4 text-slate-100 shadow-md">
      <header>
        <p className="text-xs font-bold uppercase tracking-wide text-amber-400">Pirate&apos;s Par · {trip.year}</p>
        <h2 className="text-xl font-bold">{trip.tripName}</h2>
        <p className="text-sm text-slate-300">
          {trip.isFinal ? "Final" : `${finishedDays} of ${trip.totalDays} days final`} · Trip prizes{" "}
          {trip.tripPrizes.map(money).join(" / ")}
        </p>
      </header>

      <div>
        <p className="mb-2 text-sm font-semibold text-amber-300">Individual net (inherits team net each day)</p>
        <div className="overflow-x-auto rounded border border-slate-700">
          <table className="w-full min-w-[22rem] text-sm">
            <thead className="bg-slate-800 text-left text-xs uppercase text-slate-400">
              <tr>
                <th className="px-2 py-2">#</th>
                <th className="px-2 py-2">Player</th>
                {dayNumbers.map((dayNumber) => (
                  <th key={dayNumber} className="px-2 py-2 text-right">D{dayNumber}</th>
                ))}
                <th className="px-2 py-2 text-right">Total</th>
                {trip.isFinal && <th className="px-2 py-2 text-right">Prize</th>}
              </tr>
            </thead>
            <tbody>
              {trip.standings.map((line) => (
                <tr key={line.playerId} className="border-t border-slate-800">
                  <td className="px-2 py-1.5 text-slate-400">
                    {line.place ? `${line.place}${line.tiedWith > 1 ? "T" : ""}` : "–"}
                  </td>
                  <td className="px-2 py-1.5 font-medium">{name(line.playerId)}</td>
                  {dayNumbers.map((dayNumber) => (
                    <td key={dayNumber} className="px-2 py-1.5 text-right text-slate-300">
                      {line.dayNets[dayNumber] ?? "–"}
                    </td>
                  ))}
                  <td className="px-2 py-1.5 text-right font-bold">{line.daysPlayed > 0 ? line.total : "–"}</td>
                  {trip.isFinal && (
                    <td className="px-2 py-1.5 text-right font-semibold text-amber-300">
                      {line.prize > 0 ? money(line.prize) : ""}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-xs text-slate-400">Day totals count once every teammate has all 18 holes in.</p>
      </div>

      <div className="space-y-3">
        {trip.days.map((day) => (
          <div key={day.roundId} className="rounded border border-slate-700 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-semibold">
                Day {day.dayNumber} · {day.courseName}
                <span className="ml-2 text-xs font-normal text-slate-400">{day.date} · {day.status.toLowerCase()}</span>
              </p>
              <Link href={`/rounds/${day.roundId}/summary`} className="shrink-0 text-sm text-amber-400 underline">
                Day detail
              </Link>
            </div>
            <ul className="space-y-1 text-sm">
              {day.teams.map((team) => (
                <li key={team.teamNumber} className="flex justify-between gap-3 rounded bg-slate-800 px-3 py-1.5">
                  <span className="min-w-0 truncate">
                    {team.place ? `${team.place}. ` : ""}Team {team.teamNumber}: {team.playerIds.map(name).join(", ")}
                  </span>
                  <span className="shrink-0 font-semibold">
                    {team.net ?? `${team.netThru} thru ${team.holesComplete}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

export default async function TripsPage() {
  const trips = await loadTrips();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Trips</h1>
        <div className="flex gap-3">
          <Link href="/putting" className="text-sm font-semibold underline">Putting</Link>
          <Link href="/trips/payouts" className="text-sm font-semibold underline">Payouts by game</Link>
        </div>
      </div>
      {trips.length === 0 ? (
        <p className="rounded bg-white p-4 text-sm text-gray-600 shadow">
          No Pirate&apos;s Par trip rounds yet. Create a round with the Pirate&apos;s Par Trip Game format.
        </p>
      ) : (
        trips.map((trip) => <TripBoard key={trip.key} trip={trip} />)
      )}
    </div>
  );
}
