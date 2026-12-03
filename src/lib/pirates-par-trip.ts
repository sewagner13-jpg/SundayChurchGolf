/** Pirate's Par trip standings: each player inherits their team's net every day. */
import { awardPlaces, fromCents } from "@/lib/pirates-par";

export interface TripDayInput {
  dayNumber: number;
  finished: boolean;
  teams: Array<{ playerIds: string[]; net: number | null }>;
}

export interface TripStandingLine {
  playerId: string;
  dayNets: Record<number, number | null>;
  total: number;
  daysPlayed: number;
  place: number | null;
  tiedWith: number;
  prize: number;
}

export function computeTripStandings(
  days: TripDayInput[],
  tripPrizes: number[],
  totalDays: number
): { standings: TripStandingLine[]; isFinal: boolean } {
  const lines = new Map<string, TripStandingLine>();
  for (const day of days) {
    for (const team of day.teams) {
      for (const playerId of team.playerIds) {
        const line = lines.get(playerId) ?? {
          playerId,
          dayNets: {},
          total: 0,
          daysPlayed: 0,
          place: null,
          tiedWith: 0,
          prize: 0,
        };
        line.dayNets[day.dayNumber] = team.net;
        if (team.net !== null) {
          line.total += team.net;
          line.daysPlayed += 1;
        }
        lines.set(playerId, line);
      }
    }
  }

  const finishedDays = new Set(days.filter((day) => day.finished).map((day) => day.dayNumber));
  const isFinal = finishedDays.size >= totalDays;
  const maxDays = Math.max(0, ...[...lines.values()].map((line) => line.daysPlayed));
  const ranked = [...lines.values()].filter((line) => line.daysPlayed === maxDays && maxDays > 0);
  const awards = awardPlaces(
    ranked.map((line) => ({ id: line.playerId, score: line.total })),
    isFinal ? tripPrizes : []
  );
  for (const award of awards) {
    const line = lines.get(award.id);
    if (!line) continue;
    line.place = award.place;
    line.tiedWith = award.tiedWith;
    line.prize = fromCents(award.prizeCents);
  }

  const standings = [...lines.values()].sort(
    (a, b) => b.daysPlayed - a.daysPlayed || a.total - b.total || a.playerId.localeCompare(b.playerId)
  );
  return { standings, isFinal };
}
