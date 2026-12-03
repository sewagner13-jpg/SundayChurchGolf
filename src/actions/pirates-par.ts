"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import {
  PIRATES_PAR_CONFIG_KEY,
  PIRATES_PAR_FORMAT_ID,
  getPiratesParConfig,
  getPiratesParTeams,
  validatePiratesParConfig,
} from "@/lib/pirates-par";
import { loadPiratesParRoundView, loadSetupDefaults } from "@/lib/pirates-par.server";

/**
 * Create the day's teams from the Pirate's Par lineup and lock each player's
 * trip handicap onto the round so it is used for every net calculation.
 */
export async function setPiratesParAssignments(
  roundId: string,
  formatConfig: Record<string, unknown>
) {
  const round = await prisma.round.findUnique({
    where: { id: roundId },
    include: { roundPlayers: true },
  });

  if (!round) throw new Error("Round not found");
  if (round.status !== "DRAFT") {
    throw new Error("Can only set Pirate's Par teams while in DRAFT status");
  }
  if (round.lockCode) {
    throw new Error("Teams are locked. Unlock them first to make changes.");
  }
  if (round.formatId !== PIRATES_PAR_FORMAT_ID) {
    throw new Error("This round is not Pirate's Par");
  }

  const roundPlayerIds = round.roundPlayers.map((roundPlayer) => roundPlayer.playerId);
  const errors = validatePiratesParConfig(formatConfig, roundPlayerIds);
  if (errors.length > 0) throw new Error(errors[0]);

  const config = getPiratesParConfig(formatConfig);
  const teams = getPiratesParTeams(config, roundPlayerIds);
  const lockedAt = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.team.deleteMany({ where: { roundId } });

    for (const team of teams) {
      const handicapTotal = team.playerIds.reduce(
        (sum, playerId) => sum + (config.handicaps[playerId] ?? 0),
        0
      );
      const created = await tx.team.create({
        data: { roundId, teamNumber: team.teamNumber, handicapTotal: new Decimal(handicapTotal) },
      });
      for (const playerId of team.playerIds) {
        await tx.roundPlayer.update({
          where: { roundId_playerId: { roundId, playerId } },
          data: {
            teamId: created.id,
            eventHandicapIndex: new Decimal(config.handicaps[playerId] ?? 0),
            eventHandicapLockedAt: lockedAt,
          },
        });
      }
    }

    await tx.round.update({
      where: { id: roundId },
      data: {
        teamSize: Math.max(...teams.map((team) => team.playerIds.length)),
        teamMode: "PIRATES_PAR",
        formatConfig: {
          ...((round.formatConfig as Record<string, unknown> | null) ?? {}),
          [PIRATES_PAR_CONFIG_KEY]: config,
        } as unknown as Prisma.InputJsonValue,
      },
    });
  });

  revalidatePath(`/rounds/${roundId}`);
  revalidatePath(`/rounds/${roundId}/setup`);
}

export async function getPiratesParRoundView(roundId: string) {
  return loadPiratesParRoundView(roundId);
}

export async function getPiratesParSetupDefaults(roundId: string) {
  return loadSetupDefaults(roundId);
}
