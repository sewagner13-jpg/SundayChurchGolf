/**
 * Pirate's Par closest-to-pin (donated daily pot, not part of the buy-in).
 *
 * The day's pot splits evenly (to the cent) across the round's active par-3
 * contest holes. Each hole's share goes to the recorded winner; a hole with
 * no recorded winner pays nothing.
 */
import { getActivePar3Contests, getPar3ContestConfig } from "@/lib/par3-contests";
import { fromCents, splitCents, toCents } from "@/lib/pirates-par";

export interface CtpHoleLine {
  holeNumber: number;
  winnerPlayerId: string | null;
  value: number;
}

export interface CtpResult {
  pot: number;
  holes: CtpHoleLine[];
}

export function computeCtp(
  formatConfig: Record<string, unknown> | null | undefined,
  pot: number,
  roundPlayerIds: string[]
): CtpResult {
  const contests = getActivePar3Contests(getPar3ContestConfig(formatConfig))
    .slice()
    .sort((a, b) => a.holeNumber - b.holeNumber);
  const results = getPar3ContestConfig(formatConfig)?.results ?? [];
  const shares = splitCents(toCents(pot), contests.length);
  const inRound = new Set(roundPlayerIds);
  return {
    pot,
    holes: contests.map((contest, index) => {
      const winner = results.find((result) => result.holeNumber === contest.holeNumber)?.winnerPlayerId ?? null;
      const winnerPlayerId = winner && inRound.has(winner) ? winner : null;
      return { holeNumber: contest.holeNumber, winnerPlayerId, value: winnerPlayerId ? fromCents(shares[index]) : 0 };
    }),
  };
}

/** Add closest-to-pin winnings to a day's payouts (in place). */
export function addCtpPayouts(payouts: Map<string, number>, ctp: CtpResult): Map<string, number> {
  for (const hole of ctp.holes) {
    if (!hole.winnerPlayerId) continue;
    const current = toCents(payouts.get(hole.winnerPlayerId) ?? 0);
    payouts.set(hole.winnerPlayerId, fromCents(current + toCents(hole.value)));
  }
  return payouts;
}
