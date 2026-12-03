"use client";

import { PiratesParSetup } from "@/components/pirates-par-setup";

interface Props {
  players: Array<{ playerId: string; name: string; handicapIndex: number }>;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Setup screen with in-memory persistence; never touches a database. */
export function PiratesParSetupFixture({ players }: Props) {
  return (
    <PiratesParSetup
      roundId="fixture-round"
      players={players}
      formatConfig={{}}
      hasTeams={false}
      loadDefaults={async () => null}
      saveLineup={async (_roundId, formatConfig) => {
        await wait(400);
        const config = formatConfig.piratesPar as { tripName?: string } | undefined;
        if (config?.tripName?.toLowerCase().includes("fail")) {
          throw new Error("Fixture save failed");
        }
      }}
    />
  );
}
