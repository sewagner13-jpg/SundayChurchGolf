"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { drawNextPuttingTeams, resetPuttingDraw } from "@/actions/putting-contest";
import type { PuttingTeam } from "@/lib/putting-contest";

interface Props {
  contestId: string;
  contestName: string;
  status: string;
  teams: PuttingTeam[];
  names: Record<string, string>;
  playerIds: string[];
  canReset: boolean;
}

const ROLL_MS = 1800;
const PAUSE_MS = 900;
const COLORS = ["#fbbf24", "#34d399", "#60a5fa", "#f472b6", "#f87171", "#a78bfa"];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function Confetti({ burst }: { burst: number }) {
  if (burst === 0) return null;
  return (
    <div key={burst} aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      {Array.from({ length: 60 }, (_, i) => (
        <span
          key={i}
          className="putt-confetti absolute top-[-5%] block h-3 w-2 rounded-sm"
          style={{
            left: `${(i * 37) % 100}%`,
            background: COLORS[i % COLORS.length],
            animationDelay: `${(i % 12) * 60}ms`,
            animationDuration: `${1600 + (i % 7) * 180}ms`,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Tee-side draw: one team at a time. Each team drawn can start putting and
 * keeping score right away while the rest are still in the hat.
 */
export function PuttingDrawShow({ contestId, contestName, status, teams: savedTeams, names, playerIds, canReset }: Props) {
  const router = useRouter();
  const [teams, setTeams] = useState<PuttingTeam[]>(savedTeams);
  const [rolling, setRolling] = useState(false);
  const [slot, setSlot] = useState<{ team: number; picks: string[]; text: string }>({ team: 0, picks: [], text: "" });
  const [newest, setNewest] = useState<number | null>(null);
  const [burst, setBurst] = useState(0);
  const [code, setCode] = useState("");
  const [codeAccepted, setCodeAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cancelled = useRef(false);
  const name = useCallback((id: string) => names[id] ?? "?", [names]);

  // Pick up teams drawn from another device when the page refreshes.
  useEffect(() => {
    if (!rolling && savedTeams.length > teams.length) setTeams(savedTeams);
  }, [savedTeams, teams.length, rolling]);

  useEffect(() => () => {
    cancelled.current = true;
  }, []);

  const drawnIds = new Set(teams.flatMap((team) => team.playerIds));
  const remaining = playerIds.filter((id) => !drawnIds.has(id));
  const nextTeamNumber = teams.length + 1;

  const reveal = useCallback(
    async (team: PuttingTeam, pool: string[]) => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const left = [...pool];
      const picks: string[] = [];
      for (const playerId of team.playerIds) {
        if (!reduce) {
          const start = Date.now();
          while (Date.now() - start < ROLL_MS) {
            if (cancelled.current) return;
            const elapsed = Date.now() - start;
            setSlot({ team: team.teamNumber, picks: [...picks], text: name(left[Math.floor(Math.random() * left.length)]) });
            await sleep(50 + (elapsed / ROLL_MS) * 180);
          }
        }
        picks.push(playerId);
        left.splice(left.indexOf(playerId), 1);
        setSlot({ team: team.teamNumber, picks: [...picks], text: "" });
        await sleep(reduce ? 150 : 600);
      }
      setTeams((current) => [...current, team]);
      setNewest(team.teamNumber);
      setBurst((b) => b + 1);
      await sleep(reduce ? 200 : PAUSE_MS);
    },
    [name]
  );

  async function draw(count: number) {
    setError(null);
    setBusy(true);
    try {
      const pool = remaining;
      const drawn = await drawNextPuttingTeams(contestId, code, count);
      setCodeAccepted(true);
      setRolling(true);
      let left = pool;
      for (const team of drawn) {
        setSlot({ team: team.teamNumber, picks: [], text: "" });
        await reveal(team, left);
        left = left.filter((id) => !team.playerIds.includes(id));
      }
      setRolling(false);
      router.refresh();
    } catch (err) {
      setRolling(false);
      setError(err instanceof Error ? err.message : "Draw failed");
    } finally {
      setBusy(false);
    }
  }

  async function startOver() {
    if (!window.confirm("Start the draw over? Every team drawn so far goes back in the hat.")) return;
    setError(null);
    setBusy(true);
    try {
      await resetPuttingDraw(contestId, code);
      setTeams([]);
      setNewest(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  }

  const finished = status === "FINISHED";
  const scoringUrl = `/putting/${contestId}`;

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-gradient-to-b from-emerald-950 via-emerald-900 to-slate-950 text-white">
      <style>{`
        @keyframes putt-fall { to { transform: translateY(110vh) rotate(720deg); opacity: 0.2; } }
        .putt-confetti { animation-name: putt-fall; animation-timing-function: ease-in; animation-fill-mode: forwards; }
        @keyframes putt-pop { 0% { transform: scale(0.6); opacity: 0 } 70% { transform: scale(1.06) } 100% { transform: scale(1); opacity: 1 } }
        .putt-pop { animation: putt-pop 450ms ease-out both; }
        @keyframes putt-roll { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-4px) } }
        .putt-roll { animation: putt-roll 120ms linear infinite; }
        @media (prefers-reduced-motion: reduce) { .putt-confetti, .putt-pop, .putt-roll { animation: none !important; } }
      `}</style>
      <Confetti burst={burst} />
      <div className="mx-auto flex min-h-full max-w-5xl flex-col px-4 py-6 sm:px-8">
        <header className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-amber-300">Team draw</p>
            <h1 className="text-2xl font-black sm:text-4xl">{contestName}</h1>
            <p className="text-sm text-emerald-200">
              {teams.length} of {playerIds.length / 2} teams drawn · drawn teams tee off and keep score now
            </p>
          </div>
          <Link href={scoringUrl} className="shrink-0 rounded bg-white/10 px-3 py-2 text-sm hover:bg-white/20">
            Scores
          </Link>
        </header>

        <section aria-live="polite" className="my-6 flex flex-col items-center text-center">
          {rolling ? (
            <>
              <p className="text-lg font-bold uppercase tracking-widest text-amber-300 sm:text-2xl">Team {slot.team}</p>
              <div className="mt-4 flex w-full max-w-3xl flex-col items-stretch gap-4 sm:flex-row">
                {[0, 1].map((seat) => {
                  const pick = slot.picks[seat];
                  const rollingHere = !pick && slot.picks.length === seat;
                  return (
                    <div
                      key={seat}
                      className={`flex min-h-24 flex-1 items-center justify-center rounded-2xl border-4 px-4 py-6 text-3xl font-black sm:min-h-40 sm:text-6xl ${
                        pick ? "putt-pop border-amber-300 bg-amber-300 text-emerald-950" : "border-white/30 bg-white/5"
                      }`}
                    >
                      {pick ? name(pick) : rollingHere ? <span className="putt-roll text-white/80">{slot.text || "…"}</span> : "?"}
                    </div>
                  );
                })}
              </div>
            </>
          ) : remaining.length > 0 ? (
            <>
              <p className="text-lg font-bold uppercase tracking-widest text-amber-300 sm:text-2xl">Up next: Team {nextTeamNumber}</p>
              <p className="mt-1 text-sm text-emerald-200">Still in the hat ({remaining.length})</p>
              <div className="mt-3 flex max-w-3xl flex-wrap justify-center gap-2">
                {remaining.map((id) => (
                  <span key={id} className="rounded-full bg-white/10 px-3 py-1 text-sm sm:text-lg">{name(id)}</span>
                ))}
              </div>
            </>
          ) : (
            <p className="text-2xl font-black text-amber-300 sm:text-4xl">All {teams.length} teams are drawn ⛳</p>
          )}
        </section>

        {teams.length > 0 && (
          <section className="grid content-start gap-3 sm:grid-cols-2">
            {[...teams].reverse().map((team) => (
              <div
                key={team.teamNumber}
                className={`putt-pop rounded-2xl border p-4 ${
                  team.teamNumber === newest ? "border-amber-300 bg-amber-300/20" : "border-amber-300/40 bg-white/10"
                }`}
              >
                <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
                  Team {team.teamNumber}
                  {team.teamNumber === newest && <span className="ml-2 text-white">· tee off!</span>}
                </p>
                <p className="text-2xl font-black sm:text-3xl">
                  {name(team.playerIds[0])} <span className="text-amber-300">&amp;</span> {name(team.playerIds[1])}
                </p>
              </div>
            ))}
          </section>
        )}

        {!rolling && !finished && (
          <footer className="mt-auto pt-6">
            <div className="rounded-xl bg-black/30 p-4">
              {!codeAccepted && (
                <label className="mb-3 block text-sm">
                  <span className="mb-1 block text-emerald-200">Lock code</span>
                  <input
                    type="password"
                    autoComplete="off"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    className="w-full rounded bg-white px-3 py-2 text-base text-gray-900"
                  />
                </label>
              )}
              {remaining.length > 0 && (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={busy || !code}
                    onClick={() => void draw(1)}
                    className="flex-1 rounded-lg bg-amber-400 px-6 py-3 text-lg font-black text-emerald-950 hover:bg-amber-300 disabled:opacity-50"
                  >
                    {busy ? "Drawing…" : `Draw Team ${nextTeamNumber}`}
                  </button>
                  {remaining.length > 2 && (
                    <button
                      type="button"
                      disabled={busy || !code}
                      onClick={() => void draw(remaining.length / 2)}
                      className="rounded-lg bg-white/15 px-4 py-3 font-bold hover:bg-white/25 disabled:opacity-50"
                    >
                      Draw all the rest
                    </button>
                  )}
                </div>
              )}
              {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
              <div className="mt-3 flex flex-wrap gap-4 text-sm text-emerald-200">
                {codeAccepted && (
                  <button
                    type="button"
                    className="underline"
                    onClick={() => {
                      setCode("");
                      setCodeAccepted(false);
                    }}
                  >
                    Lock this screen
                  </button>
                )}
                {canReset && teams.length > 0 && code && (
                  <button type="button" disabled={busy} onClick={() => void startOver()} className="underline">
                    Start the draw over
                  </button>
                )}
              </div>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
