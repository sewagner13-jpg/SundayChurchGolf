import test from "node:test";
import assert from "node:assert/strict";

import { addCtpPayouts, computeCtp } from "@/lib/pirates-par-ctp";

const config = (results: Array<{ holeNumber: number; winnerPlayerId: string | null }>) => ({
  par3Contest: {
    enabled: true,
    holes: [17, 3, 12, 6].map((holeNumber) => ({ holeNumber, contestType: "CLOSEST_TO_PIN", payoutTarget: "PLAYER" })),
    results,
  },
});

test("closest to pin: donated pot splits across par-3 contests; unentered holes pay nothing", () => {
  const ctp = computeCtp(
    config([
      { holeNumber: 6, winnerPlayerId: "eddie" },
      { holeNumber: 12, winnerPlayerId: "al" },
      { holeNumber: 17, winnerPlayerId: "ross" },
    ]),
    160,
    ["eddie", "al", "ross", "tony"]
  );
  assert.deepEqual(
    ctp.holes.map((hole) => [hole.holeNumber, hole.winnerPlayerId, hole.value]),
    [[3, null, 0], [6, "eddie", 40], [12, "al", 40], [17, "ross", 40]]
  );
  const payouts = addCtpPayouts(new Map([["eddie", 116.67]]), ctp);
  assert.equal(payouts.get("eddie"), 156.67);
  assert.equal(payouts.get("ross"), 40);
});

test("closest to pin: winners outside the round and disabled contests pay nothing", () => {
  const ctp = computeCtp(config([{ holeNumber: 3, winnerPlayerId: "stranger" }]), 160, ["eddie"]);
  assert.equal(ctp.holes.find((hole) => hole.holeNumber === 3)?.value, 0);
  assert.deepEqual(computeCtp({}, 160, ["eddie"]).holes, []);
  const uneven = computeCtp(config([3, 6, 12].map((holeNumber) => ({ holeNumber, winnerPlayerId: "eddie" }))), 100, ["eddie"]);
  assert.deepEqual(uneven.holes.map((hole) => hole.value), [25, 25, 25, 0]);
});

test("closest to pin: uneven pots keep every cent, extra cents to the earliest holes", () => {
  const three = {
    par3Contest: {
      enabled: true,
      holes: [3, 6, 12].map((holeNumber) => ({ holeNumber, contestType: "CLOSEST_TO_PIN", payoutTarget: "PLAYER" })),
      results: [3, 6, 12].map((holeNumber) => ({ holeNumber, winnerPlayerId: "eddie" })),
    },
  };
  const ctp = computeCtp(three, 160, ["eddie"]);
  assert.deepEqual(ctp.holes.map((hole) => hole.value), [53.34, 53.33, 53.33]);
});
