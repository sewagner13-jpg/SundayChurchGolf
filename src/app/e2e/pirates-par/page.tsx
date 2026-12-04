import { notFound } from "next/navigation";
import { PiratesParSetupFixture } from "./setup-fixture";
import { PiratesParStandingsView } from "@/components/pirates-par-standings";
import {
  calculatePiratesParPlayerPayouts,
  computePiratesParDay,
  getPiratesParConfig,
} from "@/lib/pirates-par";
import { addNetSkinsPayouts, computeNetSkins } from "@/lib/pirates-par-net-skins";
import { addCtpPayouts, computeCtp } from "@/lib/pirates-par-ctp";

// Sea Island Day 1 lineup from the trip sheet.
const LINEUP: Array<[string, number, number]> = [
  ["Charlie", 18, 1], ["Trevor", 8, 1], ["Tony", 5, 1], ["Eddie", 12, 1],
  ["Albert", 19, 2], ["Dave", 7, 2], ["Sean", 13, 2], ["Devin", 7, 2],
  ["Griff", 17, 3], ["Ross", 11, 3], ["Julien", 9, 3], ["Gene", 9, 3],
  ["Scott", 14, 4], ["Steve", 12, 4], ["Mike", 12, 4], ["Al", 8, 4],
];

const PARS: Record<number, number> = Object.fromEntries(
  [4, 5, 3, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5, 4].map((par, index) => [index + 1, par])
);

function buildStandingsView() {
  const ids = LINEUP.map(([name]) => name.toLowerCase());
  const config = {
    ...getPiratesParConfig({}),
    teamAssignments: Object.fromEntries(LINEUP.map(([name, , team]) => [name.toLowerCase(), team])),
    handicaps: Object.fromEntries(LINEUP.map(([name, hcp]) => [name.toLowerCase(), hcp])),
  };
  const teams = [1, 2, 3, 4].map((teamNumber) => ({
    teamId: `team-${teamNumber}`,
    teamNumber,
    playerIds: ids.filter((id) => config.teamAssignments[id] === teamNumber),
  }));
  // Everyone shoots par + their handicap/18 rounded up per hole pattern; a few birdies decide skins.
  const birdies: Record<string, number[]> = { tony: [3], dave: [7], ross: [12], al: [15] };
  const playerScores = ids.flatMap((id) =>
    Object.entries(PARS).map(([hole, par]) => {
      const holeNumber = Number(hole);
      const extra = holeNumber <= Math.round(config.handicaps[id] / 1.5) ? 1 : 0;
      const gross = birdies[id]?.includes(holeNumber) ? par - 1 : par + extra + (holeNumber === 9 ? 1 : 0);
      return { playerId: id, holeNumber, grossScore: gross };
    })
  );
  const day = computePiratesParDay({ config, teams, playerScores, holePars: PARS });
  const ctp = computeCtp(
    {
      par3Contest: {
        enabled: true,
        holes: [3, 6, 11, 15].map((holeNumber) => ({ holeNumber, contestType: "CLOSEST_TO_PIN", payoutTarget: "PLAYER" })),
        results: [{ holeNumber: 3, winnerPlayerId: "tony" }, { holeNumber: 6, winnerPlayerId: "dave" }],
      },
    },
    config.ctpPot,
    ids
  );
  const netSkins = computeNetSkins({
    playerIds: ids,
    playerScores,
    handicapRanks: Object.fromEntries(Object.keys(PARS).map((hole) => [Number(hole), Number(hole)])),
    handicaps: config.handicaps,
    pot: config.netSkinsPot,
  });
  return {
    roundId: "fixture",
    status: "LIVE",
    config,
    day,
    names: Object.fromEntries(LINEUP.map(([name]) => [name.toLowerCase(), name])),
    payouts: Object.fromEntries(addCtpPayouts(addNetSkinsPayouts(calculatePiratesParPlayerPayouts(day, { refundIfNoSkins: false }), netSkins), ctp)),
    skinsCarryIn: 0,
    netSkins,
    ctp,
  };
}

export default function PiratesParFixturePage() {
  if (process.env.E2E_FIXTURES !== "1") notFound();

  return (
    <main className="mx-auto max-w-lg space-y-6 p-4">
      <h1 className="text-xl font-bold">Pirate&apos;s Par Fixture</h1>
      <PiratesParSetupFixture
        players={LINEUP.map(([name, hcp]) => ({ playerId: name.toLowerCase(), name, handicapIndex: hcp }))}
      />
      <PiratesParStandingsView view={buildStandingsView()} />
    </main>
  );
}
