"use client";

import { useEffect, useMemo, useState } from "react";
import { OperatorActionButton } from "@/components/operator-action-button";
import { getPiratesParSetupDefaults, setPiratesParAssignments } from "@/actions/pirates-par";
import {
  PIRATES_PAR_CONFIG_KEY,
  getPiratesParConfig,
  getPiratesParTeams,
  validatePiratesParConfig,
  type PiratesParConfig,
} from "@/lib/pirates-par";

interface PlayerOption {
  playerId: string;
  name: string;
  handicapIndex?: number | string | null;
}

interface Props {
  roundId: string;
  players: PlayerOption[];
  formatConfig: unknown;
  hasTeams: boolean;
  onSaved?: () => void | Promise<void>;
  /** Overrides for fixtures; production uses the server actions. */
  saveLineup?: (roundId: string, formatConfig: Record<string, unknown>) => Promise<void>;
  loadDefaults?: (roundId: string) => Promise<Partial<PiratesParConfig> | null>;
}

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseAmount(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

const MONEY_FIELDS: Array<{ label: string; get: (c: PiratesParConfig) => number; set: (c: PiratesParConfig, v: number) => PiratesParConfig }> = [
  { label: "Team 1st", get: (c) => c.teamPrizes[0] ?? 0, set: (c, v) => ({ ...c, teamPrizes: [v, c.teamPrizes[1] ?? 0] }) },
  { label: "Team 2nd", get: (c) => c.teamPrizes[1] ?? 0, set: (c, v) => ({ ...c, teamPrizes: [c.teamPrizes[0] ?? 0, v] }) },
  { label: "Skins pot", get: (c) => c.skinsPot, set: (c, v) => ({ ...c, skinsPot: v }) },
  { label: "Net skins (donated)", get: (c) => c.netSkinsPot, set: (c, v) => ({ ...c, netSkinsPot: v }) },
  { label: "Closest to pin (donated)", get: (c) => c.ctpPot, set: (c, v) => ({ ...c, ctpPot: v }) },
  { label: "Trip 1st", get: (c) => c.tripPrizes[0] ?? 0, set: (c, v) => ({ ...c, tripPrizes: [v, c.tripPrizes[1] ?? 0, c.tripPrizes[2] ?? 0] }) },
  { label: "Trip 2nd", get: (c) => c.tripPrizes[1] ?? 0, set: (c, v) => ({ ...c, tripPrizes: [c.tripPrizes[0] ?? 0, v, c.tripPrizes[2] ?? 0] }) },
  { label: "Trip 3rd", get: (c) => c.tripPrizes[2] ?? 0, set: (c, v) => ({ ...c, tripPrizes: [c.tripPrizes[0] ?? 0, c.tripPrizes[1] ?? 0, v] }) },
];

export function PiratesParSetup({
  roundId,
  players,
  formatConfig,
  hasTeams,
  onSaved,
  saveLineup = setPiratesParAssignments,
  loadDefaults = getPiratesParSetupDefaults,
}: Props) {
  const baseConfig = toRecord(formatConfig);
  const hasSavedConfig = Object.keys(toRecord(baseConfig[PIRATES_PAR_CONFIG_KEY])).length > 0;
  const [config, setConfig] = useState<PiratesParConfig>(() => {
    const initial = getPiratesParConfig(baseConfig);
    const handicaps = { ...initial.handicaps };
    for (const player of players) {
      const index = Number(player.handicapIndex);
      if (handicaps[player.playerId] === undefined && player.handicapIndex != null && Number.isFinite(index)) {
        handicaps[player.playerId] = Math.round(index);
      }
    }
    return { ...initial, handicaps };
  });
  const [teamCount, setTeamCount] = useState(() =>
    Math.max(2, Math.ceil(players.length / 4), ...Object.values(config.teamAssignments))
  );

  useEffect(() => {
    if (hasSavedConfig) return;
    let cancelled = false;
    loadDefaults(roundId)
      .then((defaults) => {
        if (cancelled || !defaults) return;
        setConfig((current) => ({
          ...current,
          ...defaults,
          handicaps: { ...current.handicaps, ...(defaults.handicaps ?? {}) },
          teamAssignments: current.teamAssignments,
        }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [roundId, hasSavedConfig, loadDefaults]);

  const playerIds = players.map((player) => player.playerId);
  const nextFormatConfig = { ...baseConfig, [PIRATES_PAR_CONFIG_KEY]: config };
  const errors = validatePiratesParConfig(nextFormatConfig, playerIds);
  const teams = useMemo(() => getPiratesParTeams(config, playerIds), [config, playerIds]);
  const names = Object.fromEntries(players.map((player) => [player.playerId, player.name]));

  const setTeam = (playerId: string, value: string) => {
    const teamAssignments = { ...config.teamAssignments };
    if (value === "") delete teamAssignments[playerId];
    else teamAssignments[playerId] = Number(value);
    setConfig({ ...config, teamAssignments });
  };

  const setHandicap = (playerId: string, value: string) => {
    const handicaps = { ...config.handicaps };
    if (value.trim() === "" || !Number.isFinite(Number(value))) delete handicaps[playerId];
    else handicaps[playerId] = Number(value);
    setConfig({ ...config, handicaps });
  };

  const handleSave = async () => {
    await saveLineup(roundId, nextFormatConfig);
    await onSaved?.();
  };

  return (
    <div className="space-y-4 rounded-lg border border-amber-300 bg-amber-50 p-4" data-testid="pirates-par-setup">
      <div>
        <p className="text-xs font-bold uppercase tracking-wide text-amber-800">Pirate&apos;s Par lineup</p>
        <p className="mt-1 text-sm text-amber-950">
          Set the trip day, each player&apos;s team, and their trip handicap. Team net = team gross minus the sum of these handicaps.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="col-span-2 block text-sm sm:col-span-1">
          <span className="mb-1 block font-medium text-gray-700">Trip name</span>
          <input
            value={config.tripName}
            onChange={(event) => setConfig({ ...config, tripName: event.target.value })}
            className="w-full rounded border border-gray-300 bg-white px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-gray-700">Day</span>
          <select
            value={config.dayNumber}
            onChange={(event) => setConfig({ ...config, dayNumber: Number(event.target.value) })}
            className="w-full rounded border border-gray-300 bg-white px-3 py-2"
          >
            {Array.from({ length: Math.max(1, config.totalDays) }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                Day {index + 1}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-gray-700">Trip days</span>
          <input
            type="number"
            min={1}
            max={10}
            value={config.totalDays}
            onChange={(event) => setConfig({ ...config, totalDays: Number(event.target.value) || 1 })}
            className="w-full rounded border border-gray-300 bg-white px-3 py-2"
          />
        </label>
      </div>

      <details className="rounded border border-amber-200 bg-white p-3 text-sm">
        <summary className="cursor-pointer font-medium text-gray-800">
          Money: team ${config.teamPrizes[0] ?? 0}/${config.teamPrizes[1] ?? 0}, skins ${config.skinsPot}, net skins ${config.netSkinsPot}, CTP ${config.ctpPot}, trip $
          {config.tripPrizes.join("/$")}
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {MONEY_FIELDS.map((field) => (
            <label key={field.label} className="block">
              <span className="mb-1 block text-xs font-medium text-gray-600">{field.label} ($)</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={field.get(config)}
                onChange={(event) => setConfig(field.set(config, parseAmount(event.target.value)))}
                className="w-full rounded border border-gray-300 px-2 py-1.5"
              />
            </label>
          ))}
        </div>
      </details>

      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-800">Players ({players.length})</p>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          Teams
          <select
            value={teamCount}
            onChange={(event) => setTeamCount(Number(event.target.value))}
            className="rounded border border-gray-300 bg-white px-2 py-1"
          >
            {[2, 3, 4, 5, 6].map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="space-y-2">
        {players.map((player) => (
          <div key={player.playerId} className="flex items-center gap-2 rounded border border-gray-200 bg-white px-3 py-2">
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800">{player.name}</span>
            <select
              aria-label={`Team for ${player.name}`}
              value={config.teamAssignments[player.playerId] ?? ""}
              onChange={(event) => setTeam(player.playerId, event.target.value)}
              className="w-24 rounded border border-gray-300 bg-white px-2 py-1.5 text-sm"
            >
              <option value="">Team…</option>
              {Array.from({ length: teamCount }, (_, index) => (
                <option key={index + 1} value={index + 1}>
                  Team {index + 1}
                </option>
              ))}
            </select>
            <input
              aria-label={`Trip handicap for ${player.name}`}
              type="number"
              inputMode="decimal"
              value={config.handicaps[player.playerId] ?? ""}
              onChange={(event) => setHandicap(player.playerId, event.target.value)}
              placeholder="HCP"
              className="w-16 rounded border border-gray-300 px-2 py-1.5 text-sm"
            />
          </div>
        ))}
      </div>

      {teams.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {teams.map((team) => (
            <div key={team.teamNumber} data-testid={`pirates-team-${team.teamNumber}`} className="rounded border border-amber-200 bg-white px-3 py-2 text-sm">
              <div className="flex justify-between font-semibold text-gray-800">
                <span>Team {team.teamNumber}</span>
                <span>HCP {team.playerIds.reduce((sum, id) => sum + (config.handicaps[id] ?? 0), 0)}</span>
              </div>
              <p className="text-gray-600">{team.playerIds.map((id) => names[id] ?? id).join(", ")}</p>
            </div>
          ))}
        </div>
      )}

      {teams.length > 1 && new Set(teams.map((team) => team.playerIds.length)).size > 1 && (
        <p className="rounded border border-amber-400 bg-white px-3 py-2 text-sm text-amber-900">
          Teams are uneven ({teams.map((team) => team.playerIds.length).join("/")}). Team net adds every
          player&apos;s net, so a smaller team posts a lower total. Even the teams up if you can.
        </p>
      )}

      <OperatorActionButton
        label={hasTeams ? "Save Lineup" : "Create Teams"}
        busyLabel="Saving lineup…"
        successMessage="Lineup saved. Lock teams to start the round."
        onAction={handleSave}
        disabledReason={errors[0] ?? null}
      />
    </div>
  );
}
