"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  computePuttingResult,
  createPuttingContestData,
  drawPuttingTeams,
  hasAnyScore,
  setPuttingScore,
  validatePuttingContestData,
  type PuttingContestData,
  type PuttingTeam,
} from "@/lib/putting-contest";
import { parsePuttingData } from "@/lib/putting-contest.server";

function revalidate(id: string) {
  revalidatePath("/putting");
  revalidatePath(`/putting/${id}`);
  revalidatePath(`/putting/${id}/draw`);
  revalidatePath("/trips/payouts");
}

/** Lock the row, apply a change to its data, and save; serializes phones saving at once. */
async function mutateContest(
  id: string,
  change: (row: { status: string; lockCode: string; data: PuttingContestData }) => {
    data?: PuttingContestData;
    status?: string;
  }
): Promise<PuttingContestData> {
  const saved = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "PuttingContest" WHERE id = ${id} FOR UPDATE`;
    const row = await tx.puttingContest.findUnique({ where: { id } });
    if (!row) throw new Error("Putting contest not found");
    const next = change({ status: row.status, lockCode: row.lockCode, data: parsePuttingData(row.data) });
    await tx.puttingContest.update({
      where: { id },
      data: {
        ...(next.data ? { data: next.data as unknown as Prisma.InputJsonValue } : {}),
        ...(next.status ? { status: next.status } : {}),
      },
    });
    return next.data ?? parsePuttingData(row.data);
  });
  revalidate(id);
  return saved;
}

function checkCode(lockCode: string, given: string) {
  if (lockCode !== given.trim()) throw new Error("Wrong lock code");
}

export async function createPuttingContest(input: {
  name: string;
  playerIds: string[];
  holes: number;
  pot: number;
  payoutPercents: number[];
  lockCode: string;
  tripKey: string | null;
}): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error("Name the contest");
  const lockCode = input.lockCode.trim();
  if (lockCode.length < 4) throw new Error("Lock code must be at least 4 characters");
  const data = createPuttingContestData({
    playerIds: input.playerIds,
    holes: input.holes,
    pot: input.pot,
    payoutPercents: input.payoutPercents,
  });
  const errors = validatePuttingContestData(data);
  if (errors.length > 0) throw new Error(errors[0]);
  const players = await prisma.player.count({ where: { id: { in: data.playerIds } } });
  if (players !== data.playerIds.length) throw new Error("Unknown player in the list");

  const created = await prisma.puttingContest.create({
    data: {
      name,
      lockCode,
      tripKey: input.tripKey || null,
      data: data as unknown as Prisma.InputJsonValue,
    },
  });
  revalidatePath("/putting");
  return created.id;
}

/** Random draw on the server (crypto RNG). Allowed again until the first score is in. */
export async function drawPuttingContestTeams(id: string, lockCode: string): Promise<PuttingTeam[]> {
  const saved = await mutateContest(id, (row) => {
    checkCode(row.lockCode, lockCode);
    if (row.status === "FINISHED") throw new Error("Contest is finished");
    if (hasAnyScore(row.data)) throw new Error("Scores are in. Teams can no longer be redrawn.");
    const teams = drawPuttingTeams(row.data.playerIds, () => randomInt(0, 1_000_000) / 1_000_000);
    return {
      status: "DRAWN",
      data: { ...row.data, teams, drawCount: row.data.drawCount + 1, drawnAt: new Date().toISOString() },
    };
  });
  return saved.teams;
}

export async function savePuttingScore(id: string, teamNumber: number, holeNumber: number, strokes: number | null) {
  await mutateContest(id, (row) => {
    if (row.status !== "DRAWN") throw new Error(row.status === "FINISHED" ? "Contest is finished" : "Draw teams first");
    return { data: setPuttingScore(row.data, teamNumber, holeNumber, strokes) };
  });
}

export async function updatePuttingMoney(id: string, lockCode: string, pot: number, payoutPercents: number[]) {
  await mutateContest(id, (row) => {
    checkCode(row.lockCode, lockCode);
    if (row.status === "FINISHED") throw new Error("Reopen the contest to change the money");
    const data = { ...row.data, pot, payoutPercents };
    const errors = validatePuttingContestData(data);
    if (errors.length > 0) throw new Error(errors[0]);
    return { data };
  });
}

export async function finishPuttingContest(id: string, lockCode: string) {
  await mutateContest(id, (row) => {
    checkCode(row.lockCode, lockCode);
    if (row.status !== "DRAWN") throw new Error("Contest is not in play");
    const result = computePuttingResult(row.data);
    if (!result.complete) {
      const missing = result.teams.filter((team) => !team.complete).map((team) => `Team ${team.teamNumber}`);
      throw new Error(`Missing scores: ${missing.join(", ")}`);
    }
    return { status: "FINISHED" };
  });
}

export async function reopenPuttingContest(id: string, lockCode: string) {
  await mutateContest(id, (row) => {
    checkCode(row.lockCode, lockCode);
    if (row.status !== "FINISHED") throw new Error("Contest is not finished");
    return { status: "DRAWN" };
  });
}
