import test from "node:test";
import assert from "node:assert/strict";

import { addNetSkinsPayouts, computeNetSkins } from "@/lib/pirates-par-net-skins";

const RANKS: Record<number, number> = Object.fromEntries(
  Array.from({ length: 18 }, (_, index) => [index + 1, index + 1])
);
const HANDICAPS = { scratch: 0, mid: 18, high: 36 };
// Base gross 4/5/6 gives every player a net 4 on every hole: all tied.
const BASE: Record<string, number> = { scratch: 4, mid: 5, high: 6 };

function scores(overrides: Record<string, Record<number, number | null>> = {}) {
  return Object.keys(BASE).flatMap((playerId) =>
    Object.keys(RANKS).map((hole) => {
      const holeNumber = Number(hole);
      const override = overrides[playerId]?.[holeNumber];
      return { playerId, holeNumber, grossScore: override === undefined ? BASE[playerId] : override };
    })
  );
}

test("net skins: full-handicap strokes by hole rank, lowest net wins outright", () => {
  const result = computeNetSkins({
    playerIds: Object.keys(BASE),
    playerScores: scores({ scratch: { 2: 3 }, high: { 3: 5 } }),
    handicapRanks: RANKS,
    handicaps: HANDICAPS,
    pot: 125,
  });
  const hole = (n: number) => result.skins.find((skin) => skin.holeNumber === n);
  assert.equal(hole(1)?.status, "tied");
  assert.equal(hole(2)?.winnerPlayerId, "scratch");
  assert.equal(hole(2)?.lowNet, 3);
  assert.equal(hole(3)?.winnerPlayerId, "high");
  assert.equal(hole(3)?.winnerStrokes, 2);
  assert.equal(hole(3)?.lowNet, 3);
  assert.equal(result.skinsWon, 2);
  assert.deepEqual([hole(2)?.value, hole(3)?.value], [62.5, 62.5]);
});

test("net skins: missing scores keep a hole open; no skins pays nothing", () => {
  const open = computeNetSkins({
    playerIds: Object.keys(BASE),
    playerScores: scores({ mid: { 5: null } }),
    handicapRanks: RANKS,
    handicaps: HANDICAPS,
    pot: 125,
  });
  assert.equal(open.skins.find((skin) => skin.holeNumber === 5)?.status, "incomplete");
  assert.equal(open.skinsWon, 0);
  const payouts = addNetSkinsPayouts(new Map([["scratch", 10]]), open);
  assert.deepEqual([...payouts.entries()], [["scratch", 10]]);
});

test("net skins: winnings add to existing day payouts to the cent", () => {
  const result = computeNetSkins({
    playerIds: Object.keys(BASE),
    playerScores: scores({ scratch: { 1: 3, 2: 3, 4: 3 } }),
    handicapRanks: RANKS,
    handicaps: HANDICAPS,
    pot: 125,
  });
  assert.equal(result.skinsWon, 3);
  const payouts = addNetSkinsPayouts(new Map([["scratch", 250], ["mid", 0]]), result);
  assert.equal(payouts.get("scratch"), 375);
  assert.equal(payouts.get("mid"), 0);
});
