import { notFound } from "next/navigation";
import { PuttingDrawShow } from "@/components/putting-draw-show";
import { hasAnyScore } from "@/lib/putting-contest";
import { loadPuttingContest } from "@/lib/putting-contest.server";

export const dynamic = "force-dynamic";

export default async function PuttingDrawPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contest = await loadPuttingContest(id);
  if (!contest) notFound();
  return (
    <PuttingDrawShow
      contestId={contest.id}
      contestName={contest.name}
      status={contest.status}
      teams={contest.data.teams}
      names={contest.names}
      playerIds={contest.data.playerIds}
      canRedraw={contest.status !== "FINISHED" && !hasAnyScore(contest.data)}
    />
  );
}
