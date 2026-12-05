/**
 * Putting contest: random two-player teams, alternate shot (one ball per
 * team, so one score per hole), lowest total wins, top places paid.
 *
 * Pure: no DB access. Money in integer cents via the Pirate's Par helpers.
 */
import { awardPlaces, fromCents, splitCents, toCents } from "@/lib/pirates-par";

export type PuttingStatus = "SETUP" | "DRAWN" | "FINISHED";

export interface PuttingTeam {
  teamNumber: number;
  playerIds: string[];
}

export interface PuttingContestData {
  playerIds: string[];
  holes: number;
  parPerHole: number;
  pot: number;
  /** Share of the pot for 1st, 2nd, 3rd... in percent; must total 100. */
  payoutPercents: number[];
  teams: PuttingTeam[];
  /** teamNumber -> strokes per hole (index 0 = hole 1); null = not played. */
  scores: Record<string, Array<number | null>>;
  drawCount: number;
  drawnAt: string | null;
}

export const MAX_STROKES_PER_HOLE = 9;

export function createPuttingContestData(input: {
  playerIds: string[];
  holes?: number;
  parPerHole?: number;
  pot?: number;
  payoutPercents?: number[];
}): PuttingContestData {
  return {
    playerIds: [...new Set(input.playerIds)],
    holes: input.holes ?? 18,
    parPerHole: input.parPerHole ?? 2,
    pot: input.pot ?? 400,
    payoutPercents: input.payoutPercents ?? [50, 30, 20],
    teams: [],
    scores: {},
    drawCount: 0,
    drawnAt: null,
  };
}

export function validatePuttingContestData(data: PuttingContestData): string[] {
  const errors: string[] = [];
  if (data.playerIds.length < 4) errors.push("Pick at least 4 players");
  if (data.playerIds.length % 2 !== 0) errors.push("Need an even number of players for teams of two");
  if (!Number.isInteger(data.holes) || data.holes < 1 || data.holes > 36) errors.push("Holes must be 1 to 36");
  if (!Number.isInteger(data.parPerHole) || data.parPerHole < 1 || data.parPerHole > 5) errors.push("Par per hole must be 1 to 5");
  if (!(data.pot >= 0) || toCents(data.pot) !== Math.round(data.pot * 100)) errors.push("Pot must be zero or more");
  if (data.payoutPercents.length === 0 || data.payoutPercents.some((p) => !(p >= 0))) errors.push("Payout percents must be zero or more");
  const percentTotal = data.payoutPercents.reduce((a, b) => a + b, 0);
  if (Math.abs(percentTotal - 100) > 0.001) errors.push(`Payout percents must add to 100 (now ${percentTotal})`);
  if (data.payoutPercents.length > data.playerIds.length / 2) errors.push("More paid places than teams");
  return errors;
}

/** Fisher-Yates shuffle into pairs. `random` returns [0, 1). */
export function drawPuttingTeams(playerIds: string[], random: () => number): PuttingTeam[] {
  if (playerIds.length % 2 !== 0) throw new Error("Need an even number of players");
  const pool = [...playerIds];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const teams: PuttingTeam[] = [];
  for (let i = 0; i < pool.length; i += 2) {
    teams.push({ teamNumber: i / 2 + 1, playerIds: [pool[i], pool[i + 1]] });
  }
  return teams;
}

/** Players not yet on a team. */
export function undrawnPlayers(data: Pick<PuttingContestData, "playerIds" | "teams">): string[] {
  const drawn = new Set(data.teams.flatMap((team) => team.playerIds));
  return data.playerIds.filter((playerId) => !drawn.has(playerId));
}

/**
 * Draw the next team at random from players still in the hat, so teams can
 * be called one at a time at the tee while earlier teams start playing.
 */
export function drawNextPuttingTeam(
  data: Pick<PuttingContestData, "playerIds" | "teams">,
  random: () => number
): PuttingTeam {
  const pool = undrawnPlayers(data);
  if (pool.length < 2) throw new Error("Everyone is already on a team");
  const picks: string[] = [];
  for (let k = 0; k < 2; k++) {
    const index = Math.floor(random() * pool.length);
    picks.push(pool.splice(index, 1)[0]);
  }
  const teamNumber = data.teams.reduce((max, team) => Math.max(max, team.teamNumber), 0) + 1;
  return { teamNumber, playerIds: picks };
}

export function hasAnyScore(data: PuttingContestData): boolean {
  return Object.values(data.scores).some((holes) => holes.some((s) => s !== null && s !== undefined));
}

/** Return new data with one hole's score set (null clears it). */
export function setPuttingScore(
  data: PuttingContestData,
  teamNumber: number,
  holeNumber: number,
  strokes: number | null
): PuttingContestData {
  if (!data.teams.some((team) => team.teamNumber === teamNumber)) throw new Error("Team not found");
  if (!Number.isInteger(holeNumber) || holeNumber < 1 || holeNumber > data.holes) throw new Error("Hole out of range");
  if (strokes !== null && (!Number.isInteger(strokes) || strokes < 1 || strokes > MAX_STROKES_PER_HOLE)) {
    throw new Error(`Strokes must be 1 to ${MAX_STROKES_PER_HOLE}`);
  }
  const key = String(teamNumber);
  const holes = Array.from({ length: data.holes }, (_, i) => data.scores[key]?.[i] ?? null);
  holes[holeNumber - 1] = strokes;
  return { ...data, scores: { ...data.scores, [key]: holes } };
}

export interface PuttingTeamLine {
  teamNumber: number;
  playerIds: string[];
  holes: Array<number | null>;
  strokes: number;
  holesPlayed: number;
  toPar: number;
  complete: boolean;
  place: number | null;
  tiedWith: number;
  prize: number;
  prizePerPlayer: number[];
}

export interface PuttingResult {
  teams: PuttingTeamLine[];
  prizes: number[];
  complete: boolean;
  payouts: Record<string, number>;
}

/** Place prizes in dollars from pot and percents; cents sum exactly to the pot. */
export function puttingPlacePrizes(pot: number, percents: number[]): number[] {
  const potCents = toCents(pot);
  const cents = percents.map((p) => Math.floor((potCents * p) / 100));
  const leftover = potCents - cents.reduce((a, b) => a + b, 0);
  if (cents.length > 0) cents[0] += leftover;
  return cents.map(fromCents);
}

/**
 * Leaderboard ranked by score to par over holes played (so teams on different
 * holes compare fairly). Ties share the place and split the pooled prizes.
 */
export function computePuttingResult(data: PuttingContestData): PuttingResult {
  const prizes = puttingPlacePrizes(data.pot, data.payoutPercents);
  const base = data.teams.map((team) => {
    const holes = Array.from({ length: data.holes }, (_, i) => data.scores[String(team.teamNumber)]?.[i] ?? null);
    const played = holes.filter((s): s is number => typeof s === "number");
    const strokes = played.reduce((a, b) => a + b, 0);
    return {
      teamNumber: team.teamNumber,
      playerIds: team.playerIds,
      holes,
      strokes,
      holesPlayed: played.length,
      toPar: strokes - played.length * data.parPerHole,
      complete: played.length === data.holes,
    };
  });

  const ranked = base.filter((team) => team.holesPlayed > 0);
  const awards = new Map(
    awardPlaces(ranked.map((team) => ({ id: String(team.teamNumber), score: team.toPar })), prizes).map((a) => [a.id, a])
  );

  const payouts: Record<string, number> = {};
  const teams: PuttingTeamLine[] = base.map((team) => {
    const award = awards.get(String(team.teamNumber));
    const prizeCents = award?.prizeCents ?? 0;
    const perPlayer = splitCents(prizeCents, team.playerIds.length).map(fromCents);
    team.playerIds.forEach((playerId, index) => {
      if (perPlayer[index] > 0) payouts[playerId] = fromCents(toCents(payouts[playerId] ?? 0) + toCents(perPlayer[index]));
    });
    return {
      ...team,
      place: award?.place ?? null,
      tiedWith: award?.tiedWith ?? 0,
      prize: fromCents(prizeCents),
      prizePerPlayer: perPlayer,
    };
  });

  teams.sort(
    (a, b) =>
      (a.place ?? 999) - (b.place ?? 999) || b.holesPlayed - a.holesPlayed || a.teamNumber - b.teamNumber
  );

  return {
    teams,
    prizes,
    complete: teams.length > 0 && teams.every((team) => team.complete),
    payouts,
  };
}

export function formatToPar(toPar: number, holesPlayed: number): string {
  if (holesPlayed === 0) return "–";
  if (toPar === 0) return "E";
  return toPar > 0 ? `+${toPar}` : String(toPar);
}

export function placeLabel(place: number | null, tiedWith: number): string {
  if (place === null) return "–";
  return `${tiedWith > 1 ? "T" : ""}${place}`;
}
