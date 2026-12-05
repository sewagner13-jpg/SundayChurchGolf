import Link from "next/link";
import { prisma } from "@/lib/db";
import { PuttingCreateForm } from "@/components/putting-create-form";
import { loadTrips } from "@/lib/pirates-par.server";
import { listPuttingContests } from "@/lib/putting-contest.server";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = { SETUP: "Waiting for draw", DRAWN: "In play", FINISHED: "Final" };

export default async function PuttingPage() {
  const [contests, trips, players] = await Promise.all([
    listPuttingContests(),
    loadTrips(),
    prisma.player.findMany({
      where: { isActive: true },
      select: { id: true, nickname: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
  ]);
  const latestTrip = trips[0];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Putting contests</h1>
        <p className="text-sm text-gray-600">Side game. Not part of tournament scoring or trip payouts.</p>
      </div>
      {contests.length > 0 && (
        <ul className="space-y-2">
          {contests.map((contest) => (
            <li key={contest.id}>
              <Link href={`/putting/${contest.id}`} className="block rounded-lg bg-white p-4 shadow-md hover:bg-gray-50">
                <span className="font-semibold">{contest.name}</span>
                <span className="block text-sm text-gray-600">
                  {STATUS_LABEL[contest.status] ?? contest.status} · {contest.data.playerIds.length} players · {contest.data.holes} holes
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <PuttingCreateForm
        players={players.map((player) => ({ id: player.id, name: player.nickname || player.fullName }))}
        defaultPlayerIds={latestTrip ? Object.keys(latestTrip.names) : []}
        defaultName={latestTrip ? `${latestTrip.tripName} Putting Course` : "Putting Course"}
      />
    </div>
  );
}
