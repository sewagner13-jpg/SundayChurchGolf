import test from "node:test";
import assert from "node:assert/strict";

import { buildPayoutBoardDay, buildRollingTotals } from "@/lib/pirates-par-payout-board";
import type { PiratesParDayResult } from "@/lib/pirates-par";

function team(teamNumber: number, playerIds: string[], place: number | null, prizePerPlayer: number[], tiedWith = 1) {
  return {
    teamId: `t${teamNumber}`,
    teamNumber,
    playerIds,
    gross: 300,
    handicap: 40,
    net: 260,
    netThru: 260,
    holesComplete: 18,
    place,
    tiedWith,
    prize: prizePerPlayer.reduce((a, b) => a + b, 0),
    prizePerPlayer,
  };
}

const DAY: PiratesParDayResult = {
  players: ["a", "b", "c", "d"].map((playerId) => ({
    playerId,
    teamId: "t",
    teamNumber: 1,
    gross: 80,
    handicap: 10,
    net: 70,
    holesComplete: 18,
  })),
  teams: [team(1, ["a", "b"], 1, [250, 250]), team(2, ["c", "d"], 2, [50, 50]), team(3, ["e"], 3, [])],
  skins: [
    { holeNumber: 3, par: 4, status: "won", winnerPlayerId: "a", lowScore: 3, value: 133.34 },
    { holeNumber: 9, par: 4, status: "won", winnerPlayerId: "a", lowScore: 3, value: 133.33 },
    { holeNumber: 10, par: 4, status: "tied", winnerPlayerId: null, lowScore: 4, value: 0 },
  ],
  skinsPot: 266.67,
  skinsWon: 2,
  complete: true,
};

const NET_SKINS = {
  pot: 125,
  skinsWon: 1,
  skins: [{ holeNumber: 5, status: "won" as const, winnerPlayerId: "c", lowNet: 2, winnerGross: 3, winnerStrokes: 1, value: 125 }],
};
const CTP = {
  pot: 160,
  holes: [
    { holeNumber: 3, winnerPlayerId: "d", value: 40 },
    { holeNumber: 7, winnerPlayerId: null, value: 0 },
  ],
};

function payouts(extra: Record<string, number> = {}) {
  const base: Record<string, number> = { a: 516.67, b: 250, c: 175, d: 90 };
  for (const [playerId, amount] of Object.entries(extra)) base[playerId] = (base[playerId] ?? 0) + amount;
  return base;
}

test("payout board: each game lists winners with holes, and totals match day payouts", () => {
  const board = buildPayoutBoardDay({
    roundId: "r1", dayNumber: 1, courseName: "Seaside", date: "2026-12-04", status: "FINISHED",
    day: DAY, netSkins: NET_SKINS, ctp: CTP, teamPrizes: [500, 100], payouts: payouts(),
  });
  const game = (key: string) => board.games.find((g) => g.key === key);
  assert.deepEqual(game("team_net")?.lines.map((l) => [l.playerId, l.amount]), [["a", 250], ["b", 250], ["c", 50], ["d", 50]]);
  assert.match(game("team_net")?.lines[0].detail ?? "", /^1st · Team 1/);
  assert.deepEqual(game("scratch_skins")?.lines, [{ playerId: "a", amount: 266.67, detail: "Holes 3, 9" }]);
  assert.deepEqual(game("net_skins")?.lines, [{ playerId: "c", amount: 125, detail: "Hole 5" }]);
  assert.deepEqual(game("ctp")?.lines, [{ playerId: "d", amount: 40, detail: "Hole 3" }]);
  assert.equal(game("skins_refund"), undefined);
  const recorded = Object.values(payouts()).reduce((a, b) => a + b, 0);
  assert.equal(board.total, Math.round(recorded * 100) / 100);
});

test("payout board: money beyond the games shows as a skins refund line", () => {
  const board = buildPayoutBoardDay({
    roundId: "r3", dayNumber: 3, courseName: "Plantation", date: "2026-12-06", status: "FINISHED",
    day: DAY, netSkins: NET_SKINS, ctp: CTP, teamPrizes: [500, 100], payouts: payouts({ b: 16.67 }),
  });
  assert.deepEqual(board.games.at(-1)?.lines, [{ playerId: "b", amount: 16.67, detail: "Skins pot refund" }]);
});

test("rolling totals: add days and trip prizes to the cent, biggest winner first", () => {
  const day = (dayNumber: number) =>
    buildPayoutBoardDay({
      roundId: `r${dayNumber}`, dayNumber, courseName: "X", date: "2026-12-04", status: "FINISHED",
      day: DAY, netSkins: NET_SKINS, ctp: CTP, teamPrizes: [500, 100], payouts: payouts(),
    });
  const rolling = buildRollingTotals([day(1), day(2)], { b: 300 }, ["a", "b", "c", "d", "z"]);
  assert.equal(rolling[0].playerId, "a");
  assert.equal(rolling[0].total, 1033.34);
  assert.deepEqual(rolling[0].byDay, { 1: 516.67, 2: 516.67 });
  const b = rolling.find((line) => line.playerId === "b");
  assert.equal(b?.tripPrize, 300);
  assert.equal(b?.total, 800);
  assert.equal(rolling.at(-1)?.playerId, "z");
  assert.equal(rolling.at(-1)?.total, 0);
});
