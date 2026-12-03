/**
 * Pirate's Par — multi-day trip game.
 *
 * Daily: every player plays their own ball. Team net = sum of the team's
 * 18-hole gross scores minus the sum of the players' trip handicaps.
 * Lowest team net wins 1st prize, next lowest 2nd (ties pool and split).
 *
 * Scratch skins: lowest gross on a hole wins outright, only if par or better.
 * The daily pot is split evenly across skins won. A day with no skins rolls
 * its pot to the next day; on the final day it is refunded evenly.
 *
 * Trip: each player inherits their team's net score each day. Lowest
 * cumulative total across all days wins the trip prizes.
 */

export const PIRATES_PAR_FORMAT_ID = "pirates_par";
export const PIRATES_PAR_CONFIG_KEY = "piratesPar";

export interface PiratesParConfig {
  tripName: string;
  dayNumber: number;
  totalDays: number;
  /** playerId -> team number (1-based) */
  teamAssignments: Record<string, number>;
  /** playerId -> trip handicap in strokes */
  handicaps: Record<string, number>;
  /** Daily team prizes by place, e.g. [500, 100] */
  teamPrizes: number[];
  /** Daily scratch skins pot */
  skinsPot: number;
  /** Trip individual prizes by place, e.g. [300, 200, 100] */
  tripPrizes: number[];
}

export const DEFAULT_PIRATES_PAR_CONFIG: PiratesParConfig = {
  tripName: "Sea Island Golf Trip",
  dayNumber: 1,
  totalDays: 3,
  teamAssignments: {},
  handicaps: {},
  teamPrizes: [500, 100],
  skinsPot: 266.67,
  tripPrizes: [300, 200, 100],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown): number | null {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

function toNumberRecord(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const entries: Array<[string, number]> = [];
  for (const [key, raw] of Object.entries(value)) {
    const parsed = toFiniteNumber(raw);
    if (parsed !== null) entries.push([key, parsed]);
  }
  return Object.fromEntries(entries);
}

function toNumberArray(value: unknown, fallback: number[]): number[] {
  if (!Array.isArray(value)) return [...fallback];
  const parsed = value.map(toFiniteNumber);
  return parsed.every((entry) => entry !== null) ? (parsed as number[]) : [...fallback];
}

export function getPiratesParConfig(
  formatConfig: Record<string, unknown> | null | undefined
): PiratesParConfig {
  const raw = isRecord(formatConfig?.[PIRATES_PAR_CONFIG_KEY])
    ? (formatConfig?.[PIRATES_PAR_CONFIG_KEY] as Record<string, unknown>)
    : {};
  const defaults = DEFAULT_PIRATES_PAR_CONFIG;
  return {
    tripName: typeof raw.tripName === "string" ? raw.tripName : defaults.tripName,
    dayNumber: toFiniteNumber(raw.dayNumber) ?? defaults.dayNumber,
    totalDays: toFiniteNumber(raw.totalDays) ?? defaults.totalDays,
    teamAssignments: toNumberRecord(raw.teamAssignments),
    handicaps: toNumberRecord(raw.handicaps),
    teamPrizes: toNumberArray(raw.teamPrizes, defaults.teamPrizes),
    skinsPot: toFiniteNumber(raw.skinsPot) ?? defaults.skinsPot,
    tripPrizes: toNumberArray(raw.tripPrizes, defaults.tripPrizes),
  };
}

export function createDefaultPiratesParConfig(): Record<string, unknown> {
  return {
    [PIRATES_PAR_CONFIG_KEY]: {
      ...DEFAULT_PIRATES_PAR_CONFIG,
      teamAssignments: {},
      handicaps: {},
      teamPrizes: [...DEFAULT_PIRATES_PAR_CONFIG.teamPrizes],
      tripPrizes: [...DEFAULT_PIRATES_PAR_CONFIG.tripPrizes],
    },
  };
}

export function getPiratesParTeams(
  config: PiratesParConfig,
  roundPlayerIds: string[]
): Array<{ teamNumber: number; playerIds: string[] }> {
  const teams = new Map<number, string[]>();
  for (const playerId of roundPlayerIds) {
    const teamNumber = config.teamAssignments[playerId];
    if (teamNumber === undefined) continue;
    teams.set(teamNumber, [...(teams.get(teamNumber) ?? []), playerId]);
  }
  return [...teams.entries()]
    .sort(([a], [b]) => a - b)
    .map(([teamNumber, playerIds]) => ({ teamNumber, playerIds }));
}

export function validatePiratesParConfig(
  formatConfig: Record<string, unknown> | null | undefined,
  roundPlayerIds: string[]
): string[] {
  const config = getPiratesParConfig(formatConfig);
  const errors: string[] = [];

  if (config.tripName.trim() === "") errors.push("Enter a trip name.");
  if (!Number.isInteger(config.totalDays) || config.totalDays < 1 || config.totalDays > 10) {
    errors.push("Trip length must be 1 to 10 days.");
  }
  if (
    !Number.isInteger(config.dayNumber) ||
    config.dayNumber < 1 ||
    config.dayNumber > config.totalDays
  ) {
    errors.push(`Day number must be between 1 and ${config.totalDays}.`);
  }

  const unassigned = roundPlayerIds.filter((playerId) => {
    const teamNumber = config.teamAssignments[playerId];
    return teamNumber === undefined || !Number.isInteger(teamNumber) || teamNumber < 1;
  });
  if (unassigned.length > 0) {
    errors.push(`Assign every player to a team (${unassigned.length} unassigned).`);
  }

  const teams = getPiratesParTeams(config, roundPlayerIds);
  if (unassigned.length === 0) {
    if (teams.length < 2) errors.push("Pirate's Par needs at least 2 teams.");
    const expected = teams.map((_, index) => index + 1);
    if (teams.some((team, index) => team.teamNumber !== expected[index])) {
      errors.push("Team numbers must run 1, 2, 3… with no gaps.");
    }
  }

  const missingHandicaps = roundPlayerIds.filter((playerId) => {
    const handicap = config.handicaps[playerId];
    return handicap === undefined || handicap < -10 || handicap > 54;
  });
  if (missingHandicaps.length > 0) {
    errors.push(`Enter a trip handicap (-10 to 54) for every player (${missingHandicaps.length} missing).`);
  }

  const amounts = [...config.teamPrizes, config.skinsPot, ...config.tripPrizes];
  if (amounts.some((amount) => amount < 0)) errors.push("Prize amounts cannot be negative.");

  return errors;
}

// ---------------------------------------------------------------------------
// Money helpers (integer cents, exact splits)
// ---------------------------------------------------------------------------

export function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

/** Split cents into n shares that sum exactly to the total; extra pennies go first. */
export function splitCents(totalCents: number, shares: number): number[] {
  if (shares <= 0) return [];
  const base = Math.floor(totalCents / shares);
  const remainder = totalCents - base * shares;
  return Array.from({ length: shares }, (_, index) => base + (index < remainder ? 1 : 0));
}

export interface PlaceAward {
  id: string;
  score: number;
  place: number;
  /** Prize in cents for this entry (after tie pooling) */
  prizeCents: number;
  tiedWith: number;
}

/**
 * Rank entries by lowest score. Tied entries share the place and pool the
 * prizes for every position they occupy, split evenly.
 */
export function awardPlaces(
  entries: Array<{ id: string; score: number }>,
  prizes: number[]
): PlaceAward[] {
  const sorted = [...entries].sort((a, b) => a.score - b.score || a.id.localeCompare(b.id));
  const awards: PlaceAward[] = [];
  let index = 0;
  while (index < sorted.length) {
    const score = sorted[index].score;
    const group = sorted.filter((entry, i) => i >= index && entry.score === score);
    const poolCents = group.reduce(
      (sum, _, offset) => sum + toCents(prizes[index + offset] ?? 0),
      0
    );
    const shares = splitCents(poolCents, group.length);
    group.forEach((entry, offset) => {
      awards.push({
        id: entry.id,
        score,
        place: index + 1,
        prizeCents: shares[offset],
        tiedWith: group.length,
      });
    });
    index += group.length;
  }
  return awards;
}

// ---------------------------------------------------------------------------
// Daily scoring
// ---------------------------------------------------------------------------

export interface PiratesParDayInput {
  config: PiratesParConfig;
  teams: Array<{ teamId: string; teamNumber: number; playerIds: string[] }>;
  playerScores: Array<{ playerId: string; holeNumber: number; grossScore: number | null }>;
  /** holeNumber -> par for all 18 holes */
  holePars: Record<number, number>;
  /** Pot rolled in from earlier days with no skins, in dollars */
  skinsCarryIn?: number;
}

export interface PiratesParPlayerLine {
  playerId: string;
  teamId: string;
  teamNumber: number;
  gross: number | null;
  handicap: number;
  net: number | null;
  holesComplete: number;
}

export interface PiratesParTeamLine {
  teamId: string;
  teamNumber: number;
  playerIds: string[];
  gross: number | null;
  handicap: number;
  net: number | null;
  /** Gross minus handicap over the holes every teammate has finished */
  netThru: number;
  holesComplete: number;
  place: number | null;
  tiedWith: number;
  prize: number;
  prizePerPlayer: number[];
}

export type SkinStatus = "won" | "tied" | "over_par" | "incomplete";

export interface PiratesParSkinLine {
  holeNumber: number;
  par: number;
  status: SkinStatus;
  winnerPlayerId: string | null;
  lowScore: number | null;
  value: number;
}

export interface PiratesParDayResult {
  players: PiratesParPlayerLine[];
  teams: PiratesParTeamLine[];
  skins: PiratesParSkinLine[];
  skinsPot: number;
  skinsWon: number;
  complete: boolean;
}

export function computePiratesParDay(input: PiratesParDayInput): PiratesParDayResult {
  const holeNumbers = Object.keys(input.holePars)
    .map(Number)
    .sort((a, b) => a - b);
  const scoreByKey = new Map<string, number | null>();
  for (const score of input.playerScores) {
    scoreByKey.set(`${score.playerId}:${score.holeNumber}`, score.grossScore);
  }
  const grossFor = (playerId: string, holeNumber: number) =>
    scoreByKey.get(`${playerId}:${holeNumber}`) ?? null;

  const players: PiratesParPlayerLine[] = input.teams.flatMap((team) =>
    team.playerIds.map((playerId) => {
      const scores = holeNumbers.map((holeNumber) => grossFor(playerId, holeNumber));
      const entered = scores.filter((score): score is number => score !== null);
      const handicap = input.config.handicaps[playerId] ?? 0;
      const complete = entered.length === holeNumbers.length;
      const gross = complete ? entered.reduce((sum, score) => sum + score, 0) : null;
      return {
        playerId,
        teamId: team.teamId,
        teamNumber: team.teamNumber,
        gross,
        handicap,
        net: gross === null ? null : gross - handicap,
        holesComplete: entered.length,
      };
    })
  );

  const teamBase = input.teams.map((team) => {
    const lines = players.filter((player) => player.teamId === team.teamId);
    const handicap = lines.reduce((sum, player) => sum + player.handicap, 0);
    const complete = lines.length > 0 && lines.every((player) => player.gross !== null);
    const gross = complete ? lines.reduce((sum, player) => sum + (player.gross ?? 0), 0) : null;
    const finishedHoles = holeNumbers.filter((holeNumber) =>
      team.playerIds.every((playerId) => grossFor(playerId, holeNumber) !== null)
    );
    const grossThru = finishedHoles.reduce(
      (sum, holeNumber) =>
        sum + team.playerIds.reduce((inner, playerId) => inner + (grossFor(playerId, holeNumber) ?? 0), 0),
      0
    );
    return {
      ...team,
      gross,
      handicap,
      net: gross === null ? null : gross - handicap,
      netThru: grossThru - handicap,
      holesComplete: finishedHoles.length,
    };
  });

  const allTeamsComplete = teamBase.every((team) => team.net !== null);
  const placeAwards = allTeamsComplete
    ? awardPlaces(
        teamBase.map((team) => ({ id: team.teamId, score: team.net as number })),
        input.config.teamPrizes
      )
    : [];
  const awardByTeam = new Map(placeAwards.map((award) => [award.id, award]));

  const teams: PiratesParTeamLine[] = teamBase
    .map((team) => {
      const award = awardByTeam.get(team.teamId);
      const prizeCents = award?.prizeCents ?? 0;
      return {
        ...team,
        place: award?.place ?? null,
        tiedWith: award?.tiedWith ?? 0,
        prize: fromCents(prizeCents),
        prizePerPlayer: splitCents(prizeCents, team.playerIds.length).map(fromCents),
      };
    })
    .sort(
      (a, b) =>
        (a.net ?? Number.POSITIVE_INFINITY) - (b.net ?? Number.POSITIVE_INFINITY) ||
        a.netThru - b.netThru ||
        a.teamNumber - b.teamNumber
    );

  const allPlayerIds = input.teams.flatMap((team) => team.playerIds);
  const skinsBase = holeNumbers.map((holeNumber) => {
    const par = input.holePars[holeNumber];
    const scores = allPlayerIds.map((playerId) => ({ playerId, gross: grossFor(playerId, holeNumber) }));
    if (scores.length === 0 || scores.some((score) => score.gross === null)) {
      return { holeNumber, par, status: "incomplete" as SkinStatus, winnerPlayerId: null, lowScore: null };
    }
    const low = Math.min(...scores.map((score) => score.gross as number));
    const lowPlayers = scores.filter((score) => score.gross === low);
    const status: SkinStatus = lowPlayers.length > 1 ? "tied" : low > par ? "over_par" : "won";
    return {
      holeNumber,
      par,
      status,
      winnerPlayerId: status === "won" ? lowPlayers[0].playerId : null,
      lowScore: low,
    };
  });

  const skinsPotCents = toCents(input.config.skinsPot) + toCents(input.skinsCarryIn ?? 0);
  const skinsWon = skinsBase.filter((skin) => skin.status === "won").length;
  const skinShares = splitCents(skinsPotCents, skinsWon);
  let shareIndex = 0;
  const skins: PiratesParSkinLine[] = skinsBase.map((skin) => ({
    ...skin,
    value: skin.status === "won" ? fromCents(skinShares[shareIndex++]) : 0,
  }));

  return {
    players,
    teams,
    skins,
    skinsPot: fromCents(skinsPotCents),
    skinsWon,
    complete: allTeamsComplete && skins.every((skin) => skin.status !== "incomplete"),
  };
}

/** Pot carried into a day from earlier days that produced no skins. */
export function getSkinsCarryIn(
  priorDays: Array<{ dayNumber: number; skinsPot: number; skinsWon: number }>
): number {
  let carryCents = 0;
  for (const day of [...priorDays].sort((a, b) => a.dayNumber - b.dayNumber)) {
    const potCents = toCents(day.skinsPot) + carryCents;
    carryCents = day.skinsWon === 0 ? potCents : 0;
  }
  return fromCents(carryCents);
}

/**
 * Per-player money for one day: team prize share plus skins won. When the day
 * produced no skins and it is the final day, the pot is refunded evenly.
 */
export function calculatePiratesParPlayerPayouts(
  result: PiratesParDayResult,
  options: { refundIfNoSkins: boolean }
): Map<string, number> {
  const cents = new Map<string, number>();
  const add = (playerId: string, amount: number) =>
    cents.set(playerId, (cents.get(playerId) ?? 0) + amount);

  for (const player of result.players) add(player.playerId, 0);
  for (const team of result.teams) {
    team.playerIds.forEach((playerId, index) => add(playerId, toCents(team.prizePerPlayer[index] ?? 0)));
  }
  for (const skin of result.skins) {
    if (skin.winnerPlayerId) add(skin.winnerPlayerId, toCents(skin.value));
  }
  if (options.refundIfNoSkins && result.skinsWon === 0 && result.players.length > 0) {
    const refunds = splitCents(toCents(result.skinsPot), result.players.length);
    result.players.forEach((player, index) => add(player.playerId, refunds[index]));
  }

  return new Map([...cents.entries()].map(([playerId, amount]) => [playerId, fromCents(amount)]));
}

// ---------------------------------------------------------------------------
// Trip standings
// ---------------------------------------------------------------------------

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
