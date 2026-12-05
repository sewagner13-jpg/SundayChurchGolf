import test from "node:test";
import assert from "node:assert/strict";

import {
  awardPlaces,
  calculatePiratesParPlayerPayouts,
  computePiratesParDay,
  getPiratesParConfig,
  getStartEventHandicapIndex,
  getSkinsCarryIn,
  splitCents,
  validatePiratesParConfig,
  type PiratesParConfig,
} from "@/lib/pirates-par";
import { computeTripStandings } from "@/lib/pirates-par-trip";

const PARS: Record<number, number> = Object.fromEntries(
  Array.from({ length: 18 }, (_, index) => [index + 1, index % 3 === 0 ? 3 : 4])
);

function buildConfig(overrides: Partial<PiratesParConfig> = {}): PiratesParConfig {
  return {
    ...getPiratesParConfig({}),
    teamAssignments: { a1: 1, a2: 1, b1: 2, b2: 2, c1: 3, c2: 3 },
    handicaps: { a1: 10, a2: 5, b1: 8, b2: 8, c1: 0, c2: 20 },
    ...overrides,
  };
}

const TEAMS = [
  { teamId: "t1", teamNumber: 1, playerIds: ["a1", "a2"] },
  { teamId: "t2", teamNumber: 2, playerIds: ["b1", "b2"] },
  { teamId: "t3", teamNumber: 3, playerIds: ["c1", "c2"] },
];

/** Everyone makes bogey on every hole unless overridden. */
function scores(overrides: Record<string, Record<number, number | null>> = {}) {
  return ["a1", "a2", "b1", "b2", "c1", "c2"].flatMap((playerId) =>
    Object.entries(PARS).map(([hole, par]) => {
      const holeNumber = Number(hole);
      const override = overrides[playerId]?.[holeNumber];
      return { playerId, holeNumber, grossScore: override === undefined ? par + 1 : override };
    })
  );
}

const BOGEY_ROUND = Object.values(PARS).reduce((sum, par) => sum + par + 1, 0);

test("team net is the sum of gross minus the sum of handicaps, and prizes go 1st/2nd", () => {
  const result = computePiratesParDay({
    config: buildConfig({ teamPrizes: [500, 100] }),
    teams: TEAMS,
    playerScores: scores(),
    holePars: PARS,
  });

  const byTeam = Object.fromEntries(result.teams.map((team) => [team.teamNumber, team]));
  assert.equal(byTeam[1].net, BOGEY_ROUND * 2 - 15);
  assert.equal(byTeam[2].net, BOGEY_ROUND * 2 - 16);
  assert.equal(byTeam[3].net, BOGEY_ROUND * 2 - 20);
  assert.deepEqual(result.teams.map((team) => team.teamNumber), [3, 2, 1]);
  assert.equal(byTeam[3].place, 1);
  assert.equal(byTeam[3].prize, 500);
  assert.deepEqual(byTeam[3].prizePerPlayer, [250, 250]);
  assert.equal(byTeam[2].prize, 100);
  assert.equal(byTeam[1].prize, 0);
});

test("tied teams pool the prizes for the places they occupy", () => {
  const result = computePiratesParDay({
    config: buildConfig({ handicaps: { a1: 10, a2: 10, b1: 10, b2: 10, c1: 0, c2: 0 } }),
    teams: TEAMS,
    playerScores: scores(),
    holePars: PARS,
  });
  const tied = result.teams.filter((team) => team.place === 1);
  assert.equal(tied.length, 2);
  assert.deepEqual(tied.map((team) => team.prize), [300, 300]);
  assert.equal(result.teams.find((team) => team.teamNumber === 3)?.place, 3);
});

test("no team places are awarded until every team has finished", () => {
  const result = computePiratesParDay({
    config: buildConfig(),
    teams: TEAMS,
    playerScores: scores({ c2: { 18: null } }),
    holePars: PARS,
  });
  assert.equal(result.complete, false);
  assert.ok(result.teams.every((team) => team.place === null && team.prize === 0));
  const team3 = result.teams.find((team) => team.teamNumber === 3);
  assert.equal(team3?.net, null);
  assert.equal(team3?.holesComplete, 17);
});

test("scratch skins: outright low gross at par or better wins, ties and over-par do not", () => {
  const result = computePiratesParDay({
    config: buildConfig({ skinsPot: 100 }),
    teams: TEAMS,
    playerScores: scores({
      a1: { 1: 2, 4: 5 }, // birdie on par 3: wins
      a2: { 4: 5 },
      b1: { 2: 4, 3: 3, 4: 5 }, // par on hole 2: wins; birdie on 3 ...
      b2: { 4: 5 },
      c1: { 3: 3, 4: 5 }, // ... tied by c1
      c2: { 5: 3 }, // birdie: wins; c2's bogey 4 is the lone low on par-3 hole 4
    }),
    holePars: PARS,
  });
  const skin = (hole: number) => result.skins.find((line) => line.holeNumber === hole);
  assert.equal(skin(1)?.winnerPlayerId, "a1");
  assert.equal(skin(2)?.winnerPlayerId, "b1");
  assert.equal(skin(3)?.status, "tied");
  assert.equal(skin(4)?.status, "over_par");
  assert.equal(result.skinsWon, 3);
  assert.deepEqual(
    result.skins.filter((line) => line.status === "won").map((line) => line.value),
    [33.34, 33.33, 33.33]
  );
});

test("player payouts combine team share and skins and sum to the money in play", () => {
  const config = buildConfig({ teamPrizes: [500, 100], skinsPot: 266.67 });
  const result = computePiratesParDay({
    config,
    teams: TEAMS,
    playerScores: scores({ a1: { 1: 2 }, b2: { 7: 2 }, c1: { 9: 3 } }),
    holePars: PARS,
  });
  const payouts = calculatePiratesParPlayerPayouts(result, { refundIfNoSkins: false });
  const total = [...payouts.values()].reduce((sum, amount) => sum + amount, 0);
  assert.equal(Math.round(total * 100), 86667);
  assert.equal(payouts.get("c2"), 250);
  assert.equal(payouts.get("c1"), 250 + 88.89);
});

test("a day with no skins rolls its pot forward, and the final day refunds it", () => {
  assert.equal(
    getSkinsCarryIn([
      { dayNumber: 1, skinsPot: 266.67, skinsWon: 0 },
      { dayNumber: 2, skinsPot: 266.67, skinsWon: 0 },
    ]),
    533.34
  );
  assert.equal(
    getSkinsCarryIn([
      { dayNumber: 1, skinsPot: 266.67, skinsWon: 0 },
      { dayNumber: 2, skinsPot: 266.67, skinsWon: 4 },
    ]),
    0
  );

  const result = computePiratesParDay({
    config: buildConfig({ teamPrizes: [0, 0], skinsPot: 60 }),
    teams: TEAMS,
    playerScores: scores(),
    holePars: PARS,
    skinsCarryIn: 0,
  });
  assert.equal(result.skinsWon, 0);
  const kept = calculatePiratesParPlayerPayouts(result, { refundIfNoSkins: false });
  assert.ok([...kept.values()].every((amount) => amount === 0));
  const refunded = calculatePiratesParPlayerPayouts(result, { refundIfNoSkins: true });
  assert.ok([...refunded.values()].every((amount) => amount === 10));
});

test("trip standings: players inherit team net each day; prizes only when final", () => {
  const days = [
    { dayNumber: 1, finished: true, teams: [{ playerIds: ["x", "y"], net: 280 }, { playerIds: ["z", "w"], net: 290 }] },
    { dayNumber: 2, finished: true, teams: [{ playerIds: ["x", "z"], net: 285 }, { playerIds: ["y", "w"], net: 275 }] },
  ];
  const partial = computeTripStandings(days, [300, 200, 100], 3);
  assert.equal(partial.isFinal, false);
  assert.deepEqual(
    partial.standings.map((line) => [line.playerId, line.total, line.place, line.prize]),
    [
      ["y", 555, 1, 0],
      ["w", 565, 2, 0],
      ["x", 565, 2, 0],
      ["z", 575, 4, 0],
    ]
  );

  const final = computeTripStandings(
    [...days, { dayNumber: 3, finished: true, teams: [{ playerIds: ["x", "y", "z", "w"], net: 300 }] }],
    [300, 200, 100],
    3
  );
  assert.equal(final.isFinal, true);
  const prizes = Object.fromEntries(final.standings.map((line) => [line.playerId, line.prize]));
  assert.deepEqual(prizes, { y: 300, x: 150, w: 150, z: 0 });
});

test("awardPlaces and splitCents keep every cent", () => {
  assert.deepEqual(splitCents(100, 3), [34, 33, 33]);
  const awards = awardPlaces(
    [
      { id: "a", score: 1 },
      { id: "b", score: 1 },
      { id: "c", score: 1 },
    ],
    [300, 200, 100]
  );
  assert.deepEqual(awards.map((award) => award.prizeCents), [20000, 20000, 20000]);
});

test("config validation catches missing teams, handicaps, and team-number gaps", () => {
  const players = ["a1", "a2", "b1", "b2"];
  assert.deepEqual(
    validatePiratesParConfig(
      { piratesPar: { teamAssignments: { a1: 1, a2: 1, b1: 2, b2: 2 }, handicaps: { a1: 1, a2: 2, b1: 3, b2: 4 } } },
      players
    ),
    []
  );
  const errors = validatePiratesParConfig(
    { piratesPar: { teamAssignments: { a1: 1, a2: 1, b1: 3, b2: 3 }, handicaps: { a1: 1 }, dayNumber: 4 } },
    players
  );
  assert.ok(errors.some((error) => error.includes("no gaps")));
  assert.ok(errors.some((error) => error.includes("3 missing")));
  assert.ok(errors.some((error) => error.includes("Day number")));
});

test("round start keeps trip handicaps for Pirate's Par and the index for other formats", () => {
  const config = { piratesPar: { handicaps: { tony: 5 } } };
  assert.equal(getStartEventHandicapIndex("pirates_par", config, "tony", 8.3), 5);
  assert.equal(getStartEventHandicapIndex("pirates_par", config, "nobody", 8.3), 8.3);
  assert.equal(getStartEventHandicapIndex("default-sunday-church", config, "tony", 8.3), 8.3);
  assert.equal(getStartEventHandicapIndex("default-sunday-church", null, "tony", null), null);
});
