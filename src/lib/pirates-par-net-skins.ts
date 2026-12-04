/**
 * Pirate's Par net skins (donated daily pot, not part of the buy-in).
 *
 * Every player gets full trip-handicap strokes allocated by hole handicap
 * rank. The lowest net score on a hole wins outright; ties win nothing and
 * nothing carries over. The pot splits evenly across skins won. A day with no
 * net skins pays nothing (the donated pot is not refunded).
 */
import { getStrokesReceivedForHole } from "@/lib/handicap-scoring";
import { fromCents, splitCents, toCents } from "@/lib/pirates-par";

export type NetSkinStatus = "won" | "tied" | "incomplete";

export interface NetSkinLine {
  holeNumber: number;
  status: NetSkinStatus;
  winnerPlayerId: string | null;
  lowNet: number | null;
  winnerGross: number | null;
  winnerStrokes: number;
  value: number;
}

export interface NetSkinsResult {
  pot: number;
  skinsWon: number;
  skins: NetSkinLine[];
}

export interface NetSkinsInput {
  playerIds: string[];
  playerScores: Array<{ playerId: string; holeNumber: number; grossScore: number | null }>;
  /** holeNumber -> handicap rank (1 = hardest) */
  handicapRanks: Record<number, number>;
  /** playerId -> trip handicap in strokes */
  handicaps: Record<string, number>;
  pot: number;
}

export function computeNetSkins(input: NetSkinsInput): NetSkinsResult {
  const holeNumbers = Object.keys(input.handicapRanks)
    .map(Number)
    .sort((a, b) => a - b);
  const grossByKey = new Map(
    input.playerScores.map((score) => [`${score.playerId}:${score.holeNumber}`, score.grossScore])
  );

  const base = holeNumbers.map((holeNumber) => {
    const rank = input.handicapRanks[holeNumber];
    const lines = input.playerIds.map((playerId) => {
      const gross = grossByKey.get(`${playerId}:${holeNumber}`) ?? null;
      const strokes = getStrokesReceivedForHole(input.handicaps[playerId] ?? 0, rank) ?? 0;
      return { playerId, gross, strokes, net: gross === null ? null : gross - strokes };
    });
    if (lines.length === 0 || lines.some((line) => line.net === null)) {
      return { holeNumber, status: "incomplete" as NetSkinStatus, winner: null, lowNet: null };
    }
    const lowNet = Math.min(...lines.map((line) => line.net as number));
    const low = lines.filter((line) => line.net === lowNet);
    return {
      holeNumber,
      status: (low.length === 1 ? "won" : "tied") as NetSkinStatus,
      winner: low.length === 1 ? low[0] : null,
      lowNet,
    };
  });

  const skinsWon = base.filter((line) => line.status === "won").length;
  const shares = splitCents(toCents(input.pot), skinsWon);
  let shareIndex = 0;
  return {
    pot: input.pot,
    skinsWon,
    skins: base.map((line) => ({
      holeNumber: line.holeNumber,
      status: line.status,
      winnerPlayerId: line.winner?.playerId ?? null,
      lowNet: line.lowNet,
      winnerGross: line.winner?.gross ?? null,
      winnerStrokes: line.winner?.strokes ?? 0,
      value: line.status === "won" ? fromCents(shares[shareIndex++]) : 0,
    })),
  };
}

/** Add net skins winnings to a day's payouts (in place). */
export function addNetSkinsPayouts(payouts: Map<string, number>, netSkins: NetSkinsResult): Map<string, number> {
  for (const skin of netSkins.skins) {
    if (!skin.winnerPlayerId) continue;
    const current = toCents(payouts.get(skin.winnerPlayerId) ?? 0);
    payouts.set(skin.winnerPlayerId, fromCents(current + toCents(skin.value)));
  }
  return payouts;
}
