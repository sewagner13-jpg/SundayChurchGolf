import { loadPiratesParRoundView, loadTrips } from "@/lib/pirates-par.server";
import {
  buildPayoutBoardDay,
  buildRollingTotals,
  type PayoutBoardDay,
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
    boards.push({
      key: trip.key,
      tripName: trip.tripName,
      totalDays: trip.totalDays,
      isFinal: trip.isFinal,
      days,
      tripPrizeLines,
      rolling: buildRollingTotals(days, tripPrizes, Object.keys(trip.names)),
      names: trip.names,
    });
  }
  return boards;
}
