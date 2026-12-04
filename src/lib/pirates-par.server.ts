import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { Decimal } from "@prisma/client/runtime/library";
import {
  PIRATES_PAR_FORMAT_ID,
  calculatePiratesParPlayerPayouts,
  computePiratesParDay,
  getPiratesParConfig,
  getSkinsCarryIn,
  getTripKey,
  validatePiratesParConfig,
  type PiratesParConfig,
  type PiratesParDayResult,
} from "@/lib/pirates-par";
import { computeTripStandings } from "@/lib/pirates-par-trip";
import { addNetSkinsPayouts, computeNetSkins, type NetSkinsResult } from "@/lib/pirates-par-net-skins";
import { addCtpPayouts, computeCtp, type CtpResult } from "@/lib/pirates-par-ctp";
import { Prisma } from "@prisma/client";
import type { Par3HoleContestResult } from "@/lib/par3-contests";

export { PIRATES_PAR_FORMAT_ID };

const ROUND_INCLUDE = {
  course: { include: { holes: true } },
  teams: { include: { roundPlayers: { include: { player: true } } } },
  playerScores: true,
} as const;

async function findPiratesParRounds() {
  return prisma.round.findMany({
    where: { formatId: PIRATES_PAR_FORMAT_ID },
    include: ROUND_INCLUDE,
    orderBy: { date: "asc" },
  });
}

type PiratesParRound = Awaited<ReturnType<typeof findPiratesParRounds>>[number];

function asConfigRecord(formatConfig: unknown): Record<string, unknown> | null {
  return formatConfig && typeof formatConfig === "object" && !Array.isArray(formatConfig)
    ? (formatConfig as Record<string, unknown>)
    : null;
}

function computeRoundDay(round: PiratesParRound, skinsCarryIn: number): PiratesParDayResult {
  const config = getPiratesParConfig(asConfigRecord(round.formatConfig));
  return computePiratesParDay({
    config,
    teams: round.teams.map((team) => ({
      teamId: team.id,
      teamNumber: team.teamNumber,
      playerIds: team.roundPlayers.map((roundPlayer) => roundPlayer.playerId),
    })),
    playerScores: round.playerScores.map((score) => ({
      playerId: score.playerId,
      holeNumber: score.holeNumber,
      grossScore: score.grossScore,
    })),
    holePars: Object.fromEntries(round.course.holes.map((hole) => [hole.holeNumber, hole.par])),
    skinsCarryIn,
  });
}

function computeRoundNetSkins(round: PiratesParRound, config: PiratesParConfig): NetSkinsResult {
  return computeNetSkins({
    playerIds: round.teams.flatMap((team) => team.roundPlayers.map((roundPlayer) => roundPlayer.playerId)),
    playerScores: round.playerScores.map((score) => ({
      playerId: score.playerId,
      holeNumber: score.holeNumber,
      grossScore: score.grossScore,
    })),
    handicapRanks: Object.fromEntries(round.course.holes.map((hole) => [hole.holeNumber, hole.handicapRank])),
    handicaps: config.handicaps,
    pot: config.netSkinsPot,
  });
}

function playerNames(rounds: PiratesParRound[]): Record<string, string> {
  const names: Record<string, string> = {};
  for (const round of rounds) {
    for (const team of round.teams) {
      for (const roundPlayer of team.roundPlayers) {
        names[roundPlayer.playerId] = roundPlayer.player.nickname || roundPlayer.player.fullName;
      }
    }
  }
  return names;
}

function tripKeyOf(round: PiratesParRound): string {
  return getTripKey(round.date, getPiratesParConfig(asConfigRecord(round.formatConfig)).tripName);
}

/** Skins pot carried into this round from earlier finished days of the same trip. */
function carryInFor(round: PiratesParRound, tripRounds: PiratesParRound[]): number {
  const config = getPiratesParConfig(asConfigRecord(round.formatConfig));
  const priorDays = tripRounds
    .filter((other) => other.id !== round.id && other.status === "FINISHED")
    .map((other) => ({ other, config: getPiratesParConfig(asConfigRecord(other.formatConfig)) }))
    .filter(({ config: otherConfig }) => otherConfig.dayNumber < config.dayNumber)
    .map(({ other, config: otherConfig }) => ({
      dayNumber: otherConfig.dayNumber,
      skinsPot: otherConfig.skinsPot,
      skinsWon: computeRoundDay(other, 0).skinsWon,
    }));
  return getSkinsCarryIn(priorDays);
}

export interface PiratesParRoundView {
  roundId: string;
  status: string;
  config: PiratesParConfig;
  day: PiratesParDayResult;
  names: Record<string, string>;
  payouts: Record<string, number>;
  skinsCarryIn: number;
  netSkins: NetSkinsResult;
  ctp: CtpResult;
}

export async function loadPiratesParRoundView(
  roundId: string,
  formatConfigOverride?: Record<string, unknown>
): Promise<PiratesParRoundView | null> {
  const rounds = (await findPiratesParRounds()).map((candidate) =>
    formatConfigOverride && candidate.id === roundId
      ? { ...candidate, formatConfig: formatConfigOverride as typeof candidate.formatConfig }
      : candidate
  );
  const round = rounds.find((candidate) => candidate.id === roundId);
  if (!round) return null;
  const tripRounds = rounds.filter((candidate) => tripKeyOf(candidate) === tripKeyOf(round));
  const config = getPiratesParConfig(asConfigRecord(round.formatConfig));
  const skinsCarryIn = carryInFor(round, tripRounds);
  const day = computeRoundDay(round, skinsCarryIn);
  const netSkins = computeRoundNetSkins(round, config);
  const ctp = computeCtp(
    asConfigRecord(round.formatConfig),
    config.ctpPot,
    round.teams.flatMap((team) => team.roundPlayers.map((roundPlayer) => roundPlayer.playerId))
  );
  const payouts = addCtpPayouts(
    addNetSkinsPayouts(
      calculatePiratesParPlayerPayouts(day, { refundIfNoSkins: config.dayNumber >= config.totalDays }),
      netSkins
    ),
    ctp
  );
  return {
    roundId: round.id,
    status: round.status,
    config,
    day,
    names: playerNames([round]),
    payouts: Object.fromEntries(payouts),
    skinsCarryIn,
    netSkins,
    ctp,
  };
}

async function loadTripContext(roundId: string) {
  const rounds = await findPiratesParRounds();
  const round = rounds.find((candidate) => candidate.id === roundId);
  if (!round) return null;
  const others = rounds
    .filter((candidate) => candidate.id !== round.id && tripKeyOf(candidate) === tripKeyOf(round))
    .map((other) => ({ other, dayNumber: getPiratesParConfig(asConfigRecord(other.formatConfig)).dayNumber }));
  return { round, dayNumber: getPiratesParConfig(asConfigRecord(round.formatConfig)).dayNumber, others };
}

/**
 * Days must settle in order: skins rollover and trip standings depend on
 * earlier days, so an earlier day cannot change once a later day is final.
 */
export async function assertTripDayEditable(roundId: string): Promise<void> {
  const context = await loadTripContext(roundId);
  if (!context) return;
  const laterFinal = context.others.find(
    ({ other, dayNumber }) => dayNumber > context.dayNumber && other.status === "FINISHED"
  );
  if (laterFinal) {
    throw new Error(
      `Day ${laterFinal.dayNumber} of this trip is already final. Reopen Day ${laterFinal.dayNumber} before changing Day ${context.dayNumber}.`
    );
  }
}

async function assertTripDayCanFinish(roundId: string): Promise<void> {
  const context = await loadTripContext(roundId);
  if (!context) throw new Error("Pirate's Par round not found");
  const duplicate = context.others.find(({ dayNumber }) => dayNumber === context.dayNumber);
  if (duplicate) {
    throw new Error(`Another round in this trip is also Day ${context.dayNumber}. Fix the day numbers before finishing.`);
  }
  const unfinishedEarlier = context.others
    .filter(({ other, dayNumber }) => dayNumber < context.dayNumber && other.status !== "FINISHED")
    .sort((a, b) => a.dayNumber - b.dayNumber)[0];
  if (unfinishedEarlier) {
    throw new Error(`Finish Day ${unfinishedEarlier.dayNumber} before finishing Day ${context.dayNumber}.`);
  }
  await assertTripDayEditable(roundId);
}

type TeamsWithPlayers = Array<{ id: string; roundPlayers: Array<{ id: string; playerId: string }> }>;

/** Overwrite a day's recorded payouts from the computed view. Never touches season stats. */
async function writeDayPayouts(tx: Prisma.TransactionClient, teams: TeamsWithPlayers, view: PiratesParRoundView) {
  const placeByTeam = new Map(view.day.teams.map((team) => [team.teamId, team.place]));
  for (const team of teams) {
    const isTop = placeByTeam.get(team.id) === 1;
    let teamTotal = new Decimal(0);
    for (const roundPlayer of team.roundPlayers) {
      const payout = new Decimal((view.payouts[roundPlayer.playerId] ?? 0).toFixed(2));
      teamTotal = teamTotal.add(payout);
      await tx.roundPlayer.update({
        where: { id: roundPlayer.id },
        data: { payoutAmount: payout, wasOnTopPayingTeam: isTop },
      });
    }
    await tx.team.update({ where: { id: team.id }, data: { totalPayout: teamTotal, isTopPayingTeam: isTop } });
  }
}

/**
 * Save closest-to-pin winners for a finished Pirate's Par day and re-settle
 * that day's payouts from the donated pot. No season-stat writes.
 */
export async function savePiratesParCtpResults(roundId: string, results: Par3HoleContestResult[]): Promise<void> {
  const round = await prisma.round.findUniqueOrThrow({
    where: { id: roundId },
    include: { teams: { include: { roundPlayers: true } } },
  });
  if (round.status !== "FINISHED") throw new Error("Closest-to-pin winners can only be entered after the round");
  const formatConfig = asConfigRecord(round.formatConfig) ?? {};
  const par3 = (formatConfig.par3Contest ?? {}) as Record<string, unknown>;
  const roundPlayerIds = new Set(round.teams.flatMap((team) => team.roundPlayers.map((rp) => rp.playerId)));
  const cleaned = results.map((result) => ({
    holeNumber: result.holeNumber,
    winnerPlayerId: result.winnerPlayerId && roundPlayerIds.has(result.winnerPlayerId) ? result.winnerPlayerId : null,
    payoutTarget: "PLAYER" as const,
  }));
  const nextConfig = { ...formatConfig, par3Contest: { ...par3, results: cleaned } };
  // Compute from the new winners in memory, then save winners and payouts together.
  const view = await loadPiratesParRoundView(roundId, nextConfig);
  if (!view) throw new Error("Pirate's Par round not found");
  await prisma.$transaction(async (tx) => {
    await tx.round.update({
      where: { id: roundId },
      data: { formatConfig: nextConfig as unknown as Prisma.InputJsonValue },
    });
    await writeDayPayouts(tx, round.teams, view);
  });
  for (const path of [`/rounds/${roundId}/summary`, `/rounds/${roundId}/final-payouts`, "/trips"]) {
    revalidatePath(path);
  }
}

export async function finishPiratesParRound(roundId: string): Promise<void> {
  await assertTripDayCanFinish(roundId);
  const view = await loadPiratesParRoundView(roundId);
  if (!view) throw new Error("Pirate's Par round not found");
  if (view.status !== "LIVE") throw new Error("Can only finish rounds in LIVE status");

  const round = await prisma.round.findUniqueOrThrow({
    where: { id: roundId },
    include: { teams: { include: { roundPlayers: true } } },
  });
  const errors = validatePiratesParConfig(
    asConfigRecord(round.formatConfig),
    round.teams.flatMap((team) => team.roundPlayers.map((roundPlayer) => roundPlayer.playerId))
  );
  if (errors.length > 0) throw new Error(errors[0]);
  if (!view.day.complete) {
    throw new Error("Every player needs a score on all 18 holes before finishing.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.holeResult.deleteMany({ where: { roundId } });
    await writeDayPayouts(tx, round.teams, view);
    // Trip money stays off the Sunday season stats; no SeasonPlayerStat writes here.
    await tx.round.update({
      where: { id: roundId },
      data: {
        status: "FINISHED",
        tiebreakerTeamId: null,
        tiebreakerHoleNum: null,
        tiebreakerSkinsWon: null,
      },
    });
    await tx.roundMessage.updateMany({
      where: { roundId },
      data: { imageDataUrl: null, imageMimeType: null, imageName: null },
    });
  });

  for (const path of ["/", `/rounds/${roundId}`, `/rounds/${roundId}/summary`, `/rounds/${roundId}/final-payouts`, "/trips"]) {
    revalidatePath(path);
  }
}

export interface TripView {
  key: string;
  tripName: string;
  year: number;
  totalDays: number;
  tripPrizes: number[];
  isFinal: boolean;
  days: Array<{
    roundId: string;
    dayNumber: number;
    date: string;
    courseName: string;
    status: string;
    teams: Array<{ teamNumber: number; playerIds: string[]; net: number | null; netThru: number; holesComplete: number; place: number | null }>;
  }>;
  standings: ReturnType<typeof computeTripStandings>["standings"];
  names: Record<string, string>;
}

export async function loadTrips(): Promise<TripView[]> {
  const rounds = await findPiratesParRounds();
  const byKey = new Map<string, PiratesParRound[]>();
  for (const round of rounds) {
    byKey.set(tripKeyOf(round), [...(byKey.get(tripKeyOf(round)) ?? []), round]);
  }

  const trips: TripView[] = [];
  for (const [key, tripRounds] of byKey) {
    const configs = tripRounds.map((round) => getPiratesParConfig(asConfigRecord(round.formatConfig)));
    const latest = configs[configs.length - 1];
    const days = tripRounds
      .map((round, index) => {
        const day = computeRoundDay(round, carryInFor(round, tripRounds));
        return {
          roundId: round.id,
          dayNumber: configs[index].dayNumber,
          date: round.date.toISOString().slice(0, 10),
          courseName: round.course.name,
          status: round.status,
          teams: day.teams.map((team) => ({
            teamNumber: team.teamNumber,
            playerIds: team.playerIds,
            net: team.net,
            netThru: team.netThru,
            holesComplete: team.holesComplete,
            place: team.place,
          })),
        };
      })
      .sort((a, b) => a.dayNumber - b.dayNumber || a.date.localeCompare(b.date));

    const { standings, isFinal } = computeTripStandings(
      days.map((day) => ({
        dayNumber: day.dayNumber,
        finished: day.status === "FINISHED",
        teams: day.teams.map((team) => ({ playerIds: team.playerIds, net: team.net })),
      })),
      latest.tripPrizes,
      latest.totalDays
    );

    trips.push({
      key,
      tripName: latest.tripName,
      year: tripRounds[0].date.getUTCFullYear(),
      totalDays: latest.totalDays,
      tripPrizes: latest.tripPrizes,
      isFinal,
      days,
      standings,
      names: playerNames(tripRounds),
    });
  }

  return trips.sort((a, b) => (b.days[0]?.date ?? "").localeCompare(a.days[0]?.date ?? ""));
}

/** Prefill a new day from the most recent Pirate's Par round. */
export async function loadSetupDefaults(roundId: string): Promise<Partial<PiratesParConfig> | null> {
  const rounds = await findPiratesParRounds();
  const previous = rounds.filter((round) => round.id !== roundId).pop();
  if (!previous) return null;
  const config = getPiratesParConfig(asConfigRecord(previous.formatConfig));
  return {
    tripName: config.tripName,
    dayNumber: Math.min(config.dayNumber + 1, config.totalDays),
    totalDays: config.totalDays,
    handicaps: config.handicaps,
    teamPrizes: config.teamPrizes,
    skinsPot: config.skinsPot,
    tripPrizes: config.tripPrizes,
  };
}
