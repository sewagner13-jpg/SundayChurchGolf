"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getPiratesParRoundView } from "@/actions/pirates-par";
import type { PiratesParRoundView } from "@/lib/pirates-par.server";

const REFRESH_MS = 20_000;

function money(amount: number): string {
  return `$${amount.toFixed(2).replace(/\.00$/, "")}`;
}

function ordinal(place: number): string {
  const suffix = place % 10 === 1 && place !== 11 ? "st" : place % 10 === 2 && place !== 12 ? "nd" : place % 10 === 3 && place !== 13 ? "rd" : "th";
  return `${place}${suffix}`;
}

export function PiratesParStandings({ roundId }: { roundId: string }) {
  const [view, setView] = useState<PiratesParRoundView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setView(await getPiratesParRoundView(roundId));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load Pirate's Par standings");
    }
  }, [roundId]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (loadError) {
    return <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>;
  }
  if (!view) return <p className="text-sm text-gray-500">Loading Pirate&apos;s Par standings…</p>;
  return <PiratesParStandingsView view={view} />;
}

export function PiratesParStandingsView({ view }: { view: PiratesParRoundView }) {
  const { day, names, config } = view;
  const name = (playerId: string) => names[playerId] ?? playerId;
  const finished = view.status === "FINISHED";
  const lowNet = day.players
    .filter((player) => player.net !== null)
    .sort((a, b) => (a.net as number) - (b.net as number))
    .slice(0, 5);
  const wonSkins = day.skins.filter((skin) => skin.status === "won");
  const holesLeft = day.skins.filter((skin) => skin.status === "incomplete").length;
  const netWon = view.netSkins.skins.filter((skin) => skin.status === "won");
  const netOpen = view.netSkins.skins.filter((skin) => skin.status === "incomplete").length;
  const paid = Object.entries(view.payouts)
    .filter(([, amount]) => amount > 0)
    .sort(([, a], [, b]) => b - a);

  return (
    <section className="space-y-4 rounded-lg border border-amber-300 bg-slate-900 p-4 text-slate-100" data-testid="pirates-par-standings">
      <header className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-amber-400">Pirate&apos;s Par · Day {config.dayNumber}</p>
          <p className="text-sm text-slate-300">{config.tripName}</p>
        </div>
        <Link href="/trips" className="shrink-0 rounded bg-amber-500 px-3 py-1.5 text-sm font-semibold text-slate-900 hover:bg-amber-400">
          Trip board
        </Link>
      </header>

      <div>
        <p className="mb-2 text-sm font-semibold text-amber-300">
          Daily team net {finished ? "(final)" : "(live)"}
        </p>
        <ol className="space-y-1.5">
          {day.teams.map((team) => (
            <li key={team.teamId} className="flex items-center justify-between gap-3 rounded bg-slate-800 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-semibold">
                  {team.place ? `${ordinal(team.place)}${team.tiedWith > 1 ? " (T)" : ""} · ` : ""}Team {team.teamNumber}
                  <span className="ml-1 font-normal text-slate-400">HCP {team.handicap}</span>
                </p>
                <p className="truncate text-xs text-slate-400">{team.playerIds.map(name).join(", ")}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-lg font-bold">{team.net ?? team.netThru}</p>
                <p className="text-xs text-slate-400">
                  {team.net !== null ? (team.prize > 0 ? money(team.prize) : "Net") : `thru ${team.holesComplete}`}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {lowNet.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold text-amber-300">Top 5 low net</p>
          <ol className="space-y-1 text-sm">
            {lowNet.map((player, index) => (
              <li key={player.playerId} className="flex justify-between rounded bg-slate-800 px-3 py-1.5">
                <span>{index + 1}. {name(player.playerId)}</span>
                <span className="text-slate-300">{player.gross} − {player.handicap} = <strong className="text-slate-100">{player.net}</strong></span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div data-testid="pirates-par-scratch-skins">
        <p className="mb-2 text-sm font-semibold text-amber-300">
          Scratch skins · {money(day.skinsPot)} pot{view.skinsCarryIn > 0 ? ` (incl. ${money(view.skinsCarryIn)} rolled in)` : ""}
        </p>
        {wonSkins.length === 0 ? (
          <p className="text-sm text-slate-400">
            {holesLeft > 0 ? `No skins yet · ${holesLeft} holes still open` : "No skins today"}
          </p>
        ) : (
          <ul className="space-y-1 text-sm">
            {wonSkins.map((skin) => (
              <li key={skin.holeNumber} className="flex justify-between rounded bg-slate-800 px-3 py-1.5">
                <span>Hole {skin.holeNumber} · {name(skin.winnerPlayerId as string)}</span>
                <span className="text-slate-300">{skin.lowScore} (par {skin.par}) · {holesLeft > 0 ? "…" : money(skin.value)}</span>
              </li>
            ))}
          </ul>
        )}
        {holesLeft > 0 && wonSkins.length > 0 && (
          <p className="mt-1 text-xs text-slate-400">Skin values settle when all {day.skins.length} holes are in ({holesLeft} open).</p>
        )}
      </div>

      <div data-testid="pirates-par-net-skins">
        <p className="mb-2 text-sm font-semibold text-amber-300">
          Net skins · {money(view.netSkins.pot)} donated pot
        </p>
        {netWon.length === 0 ? (
          <p className="text-sm text-slate-400">
            {netOpen > 0 ? `No net skins yet · ${netOpen} holes still open` : "No net skins today"}
          </p>
        ) : (
          <ul className="space-y-1 text-sm">
            {netWon.map((skin) => (
              <li key={skin.holeNumber} className="flex justify-between rounded bg-slate-800 px-3 py-1.5">
                <span>Hole {skin.holeNumber} · {name(skin.winnerPlayerId as string)}</span>
                <span className="text-slate-300">
                  {skin.winnerGross}{skin.winnerStrokes > 0 ? ` − ${skin.winnerStrokes}` : ""} = {skin.lowNet} · {netOpen > 0 ? "…" : money(skin.value)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div data-testid="pirates-par-ctp">
        <p className="mb-2 text-sm font-semibold text-amber-300">Closest to pin · {money(view.ctp.pot)} donated pot</p>
        {view.ctp.holes.length === 0 ? (
          <p className="text-sm text-slate-400">No par-3 contests set for this round</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {view.ctp.holes.map((hole) => (
              <li key={hole.holeNumber} className="flex justify-between rounded bg-slate-800 px-3 py-1.5">
                <span>Hole {hole.holeNumber} · {hole.winnerPlayerId ? name(hole.winnerPlayerId) : "winner not entered"}</span>
                <span className="text-slate-300">{hole.winnerPlayerId ? money(hole.value) : "–"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {paid.length > 0 && day.complete && (
        <div>
          <p className="mb-2 text-sm font-semibold text-amber-300">{finished ? "Day payouts" : "Projected day payouts"}</p>
          <ul className="grid grid-cols-2 gap-1 text-sm">
            {paid.map(([playerId, amount]) => (
              <li key={playerId} className="flex justify-between rounded bg-slate-800 px-3 py-1.5">
                <span className="truncate">{name(playerId)}</span>
                <span className="font-semibold text-amber-300">{money(amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
