import { loadPiratesParRoundView, loadTrips } from "@/lib/pirates-par.server";
import { loadTripPuttingContests } from "@/lib/putting-contest.server";
import { placeLabel } from "@/lib/putting-contest";
import { fromCents, toCents } from "@/lib/pirates-par";
import {
  buildPayoutBoardDay,
  buildRollingTotals,
  type PayoutBoardDay,
  type PayoutGame,
  type RollingLine,
} from "@/lib/pirates-par-payout-board";

export interface TripPayoutBoard {
  key: string;
  tripName: string;
  totalDays: number;
  isFinal: boolean;
  days: PayoutBoardDay[];
  tripPrizeLines: Array<{ playerId: string; amount: number; detail: string }>;
  rolling: RollingLine[];
  names: Record<string, string>;
  /** Putting contests tied to this trip; money counts in the running total. */
  putting: Array<{ id: string; name: string; final: boolean; game: PayoutGame }>;
}

/** Every trip's money by day and game. Draft days are skipped; live days are provisional. */
export async function loadTripPayoutBoards(): Promise<TripPayoutBoard[]> {
  const trips = await loadTrips();
  const boards: TripPayoutBoard[] = [];
  for (const trip of trips) {
    const days: PayoutBoardDay[] = [];
    for (const tripDay of trip.days) {
      if (tripDay.status === "DRAFT") continue;
      const view = await loadPiratesParRoundView(tripDay.roundId);
      if (!view) continue;
      days.push(
        buildPayoutBoardDay({
          roundId: tripDay.roundId,
          dayNumber: tripDay.dayNumber,
          courseName: tripDay.courseName,
          date: tripDay.date,
          status: tripDay.status,
          day: view.day,
          netSkins: view.netSkins,
          ctp: view.ctp,
          teamPrizes: view.config.teamPrizes,
          payouts: view.payouts,
        })
      );
    }
    const tripPrizes = Object.fromEntries(
      trip.isFinal ? trip.standings.filter((line) => line.prize > 0).map((line) => [line.playerId, line.prize]) : []
    );
    const tripPrizeLines = trip.standings
      .filter((line) => trip.isFinal && line.prize > 0)
      .map((line) => ({
        playerId: line.playerId,
        amount: line.prize,
        detail: `${line.place}${line.tiedWith > 1 ? "T" : ""} · ${line.total} net`,
      }));
    const contests = await loadTripPuttingContests(trip.key);
    const extras: Record<string, number> = {};
    const putting = contests.map((contest) => {
      for (const [playerId, amount] of Object.entries(contest.result.payouts)) {
        extras[playerId] = fromCents(toCents(extras[playerId] ?? 0) + toCents(amount));
      }
      const lines = contest.result.teams
        .filter((team) => team.prize > 0)
        .flatMap((team) =>
          team.playerIds.map((playerId, index) => ({
            playerId,
            amount: team.prizePerPlayer[index] ?? 0,
            detail: `${placeLabel(team.place, team.tiedWith)} · Team ${team.teamNumber}`,
          }))
        );
      return {
        id: contest.id,
        name: contest.name,
        final: contest.status === "FINISHED",
        game: { key: "putting" as const, title: contest.name, pot: contest.data.pot, lines },
      };
    });
    const names = { ...Object.fromEntries(contests.flatMap((contest) => Object.entries(contest.names))), ...trip.names };
    boards.push({
      key: trip.key,
      tripName: trip.tripName,
      totalDays: trip.totalDays,
      isFinal: trip.isFinal,
      days,
      tripPrizeLines,
      rolling: buildRollingTotals(days, tripPrizes, Object.keys(trip.names), extras),
      names,
      putting,
    });
  }
  return boards;
}
