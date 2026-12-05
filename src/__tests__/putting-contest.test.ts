import test from "node:test";
import assert from "node:assert/strict";

import {
  computePuttingResult,
  createPuttingContestData,
  drawNextPuttingTeam,
  drawPuttingTeams,
  puttingPlacePrizes,
  setPuttingScore,
  undrawnPlayers,
  validatePuttingContestData,
  type PuttingContestData,
} from "@/lib/putting-contest";

const PLAYERS = Array.from({ length: 16 }, (_, i) => `p${i + 1}`);

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function scored(holes: number, scoresByTeam: Record<number, number[]>): PuttingContestData {
  let data: PuttingContestData = {
    ...createPuttingContestData({ playerIds: PLAYERS, holes }),
    teams: drawPuttingTeams(PLAYERS, seeded(7)),
  };
  for (const [team, scores] of Object.entries(scoresByTeam)) {
    scores.forEach((strokes, index) => {
      data = setPuttingScore(data, Number(team), index + 1, strokes);
    });
  }
  return data;
}

test("draw: 16 players make 8 teams of two, everyone exactly once", () => {
  const teams = drawPuttingTeams(PLAYERS, seeded(42));
  assert.equal(teams.length, 8);
  assert.ok(teams.every((team) => team.playerIds.length === 2));
  assert.deepEqual(teams.flatMap((team) => team.playerIds).sort(), [...PLAYERS].sort());
  assert.deepEqual(teams.map((team) => team.teamNumber), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.notDeepEqual(drawPuttingTeams(PLAYERS, seeded(1)), drawPuttingTeams(PLAYERS, seeded(2)));
  assert.throws(() => drawPuttingTeams(PLAYERS.slice(0, 15), seeded(1)));
});

test("defaults: $400 pot paid 50/30/20 to top 3 teams; cents exact", () => {
  const data = createPuttingContestData({ playerIds: PLAYERS });
  assert.deepEqual(validatePuttingContestData(data), []);
  assert.deepEqual(puttingPlacePrizes(400, [50, 30, 20]), [200, 120, 80]);
  assert.deepEqual(puttingPlacePrizes(100, [34, 33, 33]), [34, 33, 33]);
  const odd = puttingPlacePrizes(100.01, [50, 30, 20]);
  assert.equal(Math.round(odd.reduce((a, b) => a + b, 0) * 100), 10001);
  assert.ok(validatePuttingContestData({ ...data, payoutPercents: [50, 30] }).length > 0);
  assert.ok(validatePuttingContestData({ ...data, playerIds: PLAYERS.slice(0, 15) }).length > 0);
});

test("result: alternate shot team totals rank lowest first; each partner gets half", () => {
  const data = scored(3, {
    1: [2, 2, 2], // 6
    2: [1, 2, 2], // 5
    3: [3, 2, 2], // 7
    4: [3, 3, 3], // 9
    5: [2, 3, 3], // 8
    6: [3, 3, 2], // 8
    7: [4, 3, 3], // 10
    8: [4, 4, 3], // 11
  });
  const result = computePuttingResult(data);
  assert.equal(result.complete, true);
  assert.deepEqual(result.teams.slice(0, 3).map((t) => [t.teamNumber, t.strokes, t.place, t.prize]), [
    [2, 5, 1, 200],
    [1, 6, 2, 120],
    [3, 7, 3, 80],
  ]);
  const winner = result.teams[0];
  assert.deepEqual(winner.prizePerPlayer, [100, 100]);
  assert.equal(Object.values(result.payouts).reduce((a, b) => a + b, 0), 400);
  assert.equal(Object.keys(result.payouts).length, 6);
});

test("result: ties pool the places they cover and split evenly", () => {
  const data = scored(2, {
    1: [2, 2], 2: [2, 2], 3: [2, 2], 4: [3, 3], 5: [3, 3], 6: [3, 3], 7: [3, 3], 8: [3, 3],
  });
  const result = computePuttingResult(data);
  const top = result.teams.filter((t) => t.place === 1);
  assert.equal(top.length, 3);
  // 200+120+80 = 400 split three ways: 133.34, 133.33, 133.33
  assert.deepEqual(top.map((t) => t.prize).sort(), [133.33, 133.33, 133.34]);
  assert.equal(Math.round(Object.values(result.payouts).reduce((a, b) => a + b, 0) * 100), 40000);
});

test("live: ranks by score to par so teams on different holes compare fairly", () => {
  const data = scored(18, { 1: [1, 2], 2: [2, 2, 2, 2], 3: [] });
  const result = computePuttingResult(data);
  assert.equal(result.complete, false);
  assert.equal(result.teams[0].teamNumber, 1); // -1 thru 2
  assert.equal(result.teams[0].toPar, -1);
  assert.equal(result.teams[1].teamNumber, 2); // E thru 4
  assert.equal(result.teams.find((t) => t.teamNumber === 3)?.place, null);
});

test("score entry validates team, hole and strokes; null clears", () => {
  const data = scored(18, {});
  assert.throws(() => setPuttingScore(data, 9, 1, 2), /Team not found/);
  assert.throws(() => setPuttingScore(data, 1, 19, 2), /Hole out of range/);
  assert.throws(() => setPuttingScore(data, 1, 1, 0), /Strokes/);
  const set = setPuttingScore(data, 1, 5, 3);
  assert.equal(set.scores["1"][4], 3);
  assert.equal(set.scores["1"].length, 18);
  assert.equal(setPuttingScore(set, 1, 5, null).scores["1"][4], null);
});

test("draw one team at a time: early teams can score while the hat still has players", () => {
  let data: PuttingContestData = createPuttingContestData({ playerIds: PLAYERS });
  const random = seeded(99);
  const first = drawNextPuttingTeam(data, random);
  data = { ...data, teams: [first] };
  assert.equal(first.teamNumber, 1);
  assert.equal(undrawnPlayers(data).length, 14);
  // Team 1 tees off and posts a score before Team 2 is drawn.
  data = setPuttingScore(data, 1, 1, 2);
  assert.equal(computePuttingResult(data).teams[0].place, 1);
  assert.throws(() => setPuttingScore(data, 2, 1, 2), /Team not found/);
  for (let i = 0; i < 7; i++) data = { ...data, teams: [...data.teams, drawNextPuttingTeam(data, random)] };
  assert.deepEqual(data.teams.map((t) => t.teamNumber), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(data.teams.flatMap((t) => t.playerIds).sort(), [...PLAYERS].sort());
  assert.equal(undrawnPlayers(data).length, 0);
  assert.throws(() => drawNextPuttingTeam(data, random), /already on a team/);
});
