import { prisma } from "@/lib/db";
import {
  computePuttingResult,
  createPuttingContestData,
  type PuttingContestData,
  type PuttingResult,
  type PuttingStatus,
} from "@/lib/putting-contest";

export interface PuttingContestView {
  id: string;
  name: string;
  status: PuttingStatus;
  tripKey: string | null;
  data: PuttingContestData;
  result: PuttingResult;
  names: Record<string, string>;
  updatedAt: string;
}

/** Fill any missing fields so older or hand-edited rows still load. */
export function parsePuttingData(raw: unknown): PuttingContestData {
  const record = (raw && typeof raw === "object" ? raw : {}) as Partial<PuttingContestData>;
  const base = createPuttingContestData({ playerIds: Array.isArray(record.playerIds) ? record.playerIds : [] });
  return {
    ...base,
    ...record,
    teams: Array.isArray(record.teams) ? record.teams : [],
    scores: record.scores && typeof record.scores === "object" ? record.scores : {},
  };
}

export async function loadPlayerNames(playerIds: string[]): Promise<Record<string, string>> {
  const players = await prisma.player.findMany({
    where: { id: { in: playerIds } },
    select: { id: true, nickname: true, fullName: true },
  });
  return Object.fromEntries(players.map((player) => [player.id, player.nickname || player.fullName]));
}

function toView(
  row: { id: string; name: string; status: string; tripKey: string | null; data: unknown; updatedAt: Date },
  names: Record<string, string>
): PuttingContestView {
  const data = parsePuttingData(row.data);
  return {
    id: row.id,
    name: row.name,
    status: row.status as PuttingStatus,
    tripKey: row.tripKey,
    data,
    result: computePuttingResult(data),
    names,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function loadPuttingContest(id: string): Promise<PuttingContestView | null> {
  const row = await prisma.puttingContest.findUnique({ where: { id } });
  if (!row) return null;
  const data = parsePuttingData(row.data);
  return toView(row, await loadPlayerNames(data.playerIds));
}

export async function listPuttingContests(): Promise<PuttingContestView[]> {
  const rows = await prisma.puttingContest.findMany({ orderBy: { createdAt: "desc" } });
  const allIds = [...new Set(rows.flatMap((row) => parsePuttingData(row.data).playerIds))];
  const names = await loadPlayerNames(allIds);
  return rows.map((row) => toView(row, names));
}

/** Contests attached to a trip, for the trip payouts board. Setup-only contests are skipped. */
export async function loadTripPuttingContests(tripKey: string): Promise<PuttingContestView[]> {
  const rows = await prisma.puttingContest.findMany({
    where: { tripKey, status: { in: ["DRAWN", "FINISHED"] } },
    orderBy: { createdAt: "asc" },
  });
  const allIds = [...new Set(rows.flatMap((row) => parsePuttingData(row.data).playerIds))];
  const names = await loadPlayerNames(allIds);
  return rows.map((row) => toView(row, names));
}
