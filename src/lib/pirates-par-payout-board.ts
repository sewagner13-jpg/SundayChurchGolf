/**
 * Pirate's Par payout board: each day's money broken out by game, plus a
 * rolling (running) total per player across the trip.
 *
 * Pure: built from the same day results the payouts are written from, so the
 * board always adds up to the recorded day payouts.
 */
import type { PiratesParDayResult } from "@/lib/pirates-par";
import { fromCents, toCents } from "@/lib/pirates-par";
import type { NetSkinsResult } from "@/lib/pirates-par-net-skins";
import type { CtpResult } from "@/lib/pirates-par-ctp";

export type PayoutGameKey = "team_net" | "scratch_skins" | "net_skins" | "ctp" | "skins_refund" | "putting";

export interface PayoutGameLine {
  playerId: string;
  amount: number;
  detail: string;
}

export interface PayoutGame {
  key: PayoutGameKey;
  title: string;
  pot: number | null;
  lines: PayoutGameLine[];
}

export interface PayoutBoardDayInput {
  roundId: string;
  dayNumber: number;
  courseName: string;
  date: string;
  status: string;
  day: PiratesParDayResult;
  netSkins: NetSkinsResult;
  ctp: CtpResult;
  teamPrizes: number[];
  /** Recorded/computed total per player for the day (includes any refund). */
  payouts: Record<string, number>;
}

export interface PayoutBoardDay {
  roundId: string;
  dayNumber: number;
  courseName: string;
  date: string;
  status: string;
  games: PayoutGame[];
  total: number;
}

export interface RollingLine {
  playerId: string;
  byDay: Record<number, number>;
  tripPrize: number;
  /** Side events (putting contest) counted toward the trip. */
  extra: number;
  total: number;
}

const PLACE = ["1st", "2nd", "3rd", "4th"];

function holeList(holes: number[]): string {
  return `${holes.length === 1 ? "Hole" : "Holes"} ${holes.join(", ")}`;
}

/** Group hole wins by winner: one line per player, holes listed. */
function holeWins(wins: Array<{ playerId: string | null; holeNumber: number; value: number }>): PayoutGameLine[] {
  const byPlayer = new Map<string, { cents: number; holes: number[] }>();
  for (const win of wins) {
    if (!win.playerId || win.value <= 0) continue;
    const entry = byPlayer.get(win.playerId) ?? { cents: 0, holes: [] };
    entry.cents += toCents(win.value);
    entry.holes.push(win.holeNumber);
    byPlayer.set(win.playerId, entry);
  }
  return [...byPlayer.entries()]
    .map(([playerId, entry]) => ({ playerId, amount: fromCents(entry.cents), detail: holeList(entry.holes) }))
    .sort((a, b) => b.amount - a.amount || a.detail.localeCompare(b.detail));
}

function sumCents(lines: PayoutGameLine[]): number {
  return lines.reduce((total, line) => total + toCents(line.amount), 0);
}

export function buildPayoutBoardDay(input: PayoutBoardDayInput): PayoutBoardDay {
  const teamLines: PayoutGameLine[] = input.day.teams
    .filter((team) => team.prize > 0)
    .sort((a, b) => (a.place ?? 99) - (b.place ?? 99))
    .flatMap((team) =>
      team.playerIds.map((playerId, index) => ({
        playerId,
        amount: team.prizePerPlayer[index] ?? 0,
        detail: `${PLACE[(team.place ?? 1) - 1] ?? `${team.place}th`}${team.tiedWith > 1 ? " (tie)" : ""} · Team ${team.teamNumber} · net ${team.net}`,
      }))
    );

  const games: PayoutGame[] = [
    { key: "team_net", title: "Team net", pot: input.teamPrizes.reduce((a, b) => a + b, 0), lines: teamLines },
    {
      key: "scratch_skins",
      title: "Scratch skins",
      pot: input.day.skinsPot,
      lines: holeWins(input.day.skins.map((skin) => ({ playerId: skin.winnerPlayerId, holeNumber: skin.holeNumber, value: skin.value }))),
    },
    {
      key: "net_skins",
      title: "Net skins",
      pot: input.netSkins.pot,
      lines: holeWins(input.netSkins.skins.map((skin) => ({ playerId: skin.winnerPlayerId, holeNumber: skin.holeNumber, value: skin.value }))),
    },
    {
      key: "ctp",
      title: "Closest to pin",
      pot: input.ctp.pot,
      lines: holeWins(input.ctp.holes.map((hole) => ({ playerId: hole.winnerPlayerId, holeNumber: hole.holeNumber, value: hole.value }))),
    },
  ];

  // Anything left in a player's day total beyond the games above is the
  // final-day scratch skins refund (no skins won all trip).
  const gameCents = new Map<string, number>();
  for (const game of games) {
    for (const line of game.lines) gameCents.set(line.playerId, (gameCents.get(line.playerId) ?? 0) + toCents(line.amount));
  }
  const refundLines = Object.entries(input.payouts)
    .map(([playerId, amount]) => ({ playerId, cents: toCents(amount) - (gameCents.get(playerId) ?? 0) }))
    .filter((entry) => entry.cents > 0)
    .map((entry) => ({ playerId: entry.playerId, amount: fromCents(entry.cents), detail: "Skins pot refund" }));
  if (refundLines.length > 0) games.push({ key: "skins_refund", title: "Skins refund", pot: null, lines: refundLines });

  return {
    roundId: input.roundId,
    dayNumber: input.dayNumber,
    courseName: input.courseName,
    date: input.date,
    status: input.status,
    games,
    total: fromCents(games.reduce((total, game) => total + sumCents(game.lines), 0)),
  };
}

/** Running total per player across days, plus trip prizes; biggest winner first. */
export function buildRollingTotals(
  days: PayoutBoardDay[],
  tripPrizes: Record<string, number>,
  playerIds: string[],
  extras: Record<string, number> = {}
): RollingLine[] {
  const lines = new Map<string, { byDay: Record<number, number>; cents: number; tripCents: number; extraCents: number }>();
  const ensure = (playerId: string) => {
    const line = lines.get(playerId) ?? { byDay: {}, cents: 0, tripCents: 0, extraCents: 0 };
    lines.set(playerId, line);
    return line;
  };
  for (const playerId of playerIds) ensure(playerId);
  for (const day of days) {
    for (const game of day.games) {
      for (const gameLine of game.lines) {
        const line = ensure(gameLine.playerId);
        const cents = toCents(gameLine.amount);
        line.byDay[day.dayNumber] = fromCents(toCents(line.byDay[day.dayNumber] ?? 0) + cents);
        line.cents += cents;
      }
    }
  }
  for (const [playerId, prize] of Object.entries(tripPrizes)) {
    if (prize > 0) ensure(playerId).tripCents += toCents(prize);
  }
  for (const [playerId, amount] of Object.entries(extras)) {
    if (amount > 0) ensure(playerId).extraCents += toCents(amount);
  }
  return [...lines.entries()]
    .map(([playerId, line]) => ({
      playerId,
      byDay: line.byDay,
      tripPrize: fromCents(line.tripCents),
      extra: fromCents(line.extraCents),
      total: fromCents(line.cents + line.tripCents + line.extraCents),
    }))
    .sort((a, b) => b.total - a.total || a.playerId.localeCompare(b.playerId));
}
