"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { drawPuttingContestTeams } from "@/actions/putting-contest";
import type { PuttingTeam } from "@/lib/putting-contest";

interface Props {
  contestId: string;
  contestName: string;
  status: string;
  teams: PuttingTeam[];
  names: Record<string, string>;
  playerIds: string[];
  canRedraw: boolean;
}

type Phase = "idle" | "rolling" | "done";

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

export function PuttingDrawShow({ contestId, contestName, status, teams: savedTeams, names, playerIds, canRedraw }: Props) {
  const [justDrawn, setJustDrawn] = useState<PuttingTeam[] | null>(null);
  const teams = justDrawn ?? savedTeams;
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(teams.length > 0 ? "done" : "idle");
  const [revealed, setRevealed] = useState<number>(teams.length);
  const [slot, setSlot] = useState<{ team: number; picks: string[]; rolling: string }>({ team: 0, picks: [], rolling: "" });
  const [burst, setBurst] = useState(0);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cancelled = useRef(false);
  const name = useCallback((id: string) => names[id] ?? "?", [names]);

  useEffect(() => () => {
    cancelled.current = true;
  }, []);

  const play = useCallback(
    async (drawn: PuttingTeam[]) => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setJustDrawn(drawn);
      setPhase("rolling");
      setRevealed(0);
      const remaining = new Set(drawn.flatMap((team) => team.playerIds));
      for (let t = 0; t < drawn.length; t++) {
        const picks: string[] = [];
        for (const playerId of drawn[t].playerIds) {
          if (!reduce) {
            const pool = [...remaining];
            const start = Date.now();
            while (Date.now() - start < ROLL_MS) {
              if (cancelled.current) return;
              const elapsed = Date.now() - start;
              setSlot({ team: t + 1, picks: [...picks], rolling: name(pool[Math.floor(Math.random() * pool.length)]) });
              await sleep(50 + (elapsed / ROLL_MS) * 180);
            }
          }
          picks.push(playerId);
          remaining.delete(playerId);
          setSlot({ team: t + 1, picks: [...picks], rolling: "" });
          await sleep(reduce ? 150 : 500);
        }
        setRevealed(t + 1);
        setBurst((b) => b + 1);
        await sleep(reduce ? 200 : PAUSE_MS);
      }
      setPhase("done");
    },
    [name]
  );

  async function runDraw() {
    setError(null);
    setBusy(true);
    try {
      const drawn = await drawPuttingContestTeams(contestId, code);
      setCode(""); // don't leave the code sitting under a public Redraw button
      await play(drawn);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Draw failed");
    } finally {
      setBusy(false);
    }
  }

  const visibleTeams = teams.length > 0 && phase !== "rolling" ? teams : null;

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
            <p className="text-sm text-emerald-200">{playerIds.length} players · alternate shot · teams of two</p>
          </div>
          <Link href={`/putting/${contestId}`} className="shrink-0 rounded bg-white/10 px-3 py-2 text-sm hover:bg-white/20">
            Leaderboard
          </Link>
        </header>

        {phase === "rolling" && (
          <section aria-live="polite" className="my-8 flex flex-1 flex-col items-center justify-center text-center">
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
                    {pick ? name(pick) : rollingHere ? <span className="putt-roll text-white/80">{slot.rolling || "…"}</span> : "?"}
                  </div>
                );
              })}
            </div>
            {revealed > 0 && (
              <div className="mt-8 w-full max-w-3xl">
                <p className="mb-2 text-sm text-emerald-200">{revealed} of {teams.length} teams drawn</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {teams.slice(0, revealed).map((team) => (
                    <p key={team.teamNumber} className="rounded-lg bg-white/10 px-3 py-2 text-left font-bold">
                      <span className="mr-2 text-amber-300">T{team.teamNumber}</span>
                      {name(team.playerIds[0])} &amp; {name(team.playerIds[1])}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {phase === "idle" && teams.length === 0 && (
          <section className="my-10 flex flex-1 flex-col items-center justify-center gap-6 text-center">
            <p className="text-5xl sm:text-7xl" aria-hidden>⛳</p>
            <div className="flex max-w-3xl flex-wrap justify-center gap-2">
              {playerIds.map((id) => (
                <span key={id} className="rounded-full bg-white/10 px-3 py-1 text-sm sm:text-lg">{name(id)}</span>
              ))}
            </div>
          </section>
        )}

        {visibleTeams && (
          <section className="my-6 grid flex-1 content-start gap-3 sm:grid-cols-2">
            {visibleTeams.map((team, index) => (
              <div
                key={team.teamNumber}
                className="putt-pop rounded-2xl border border-amber-300/50 bg-white/10 p-4"
                style={{ animationDelay: `${index * 80}ms` }}
              >
                <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Team {team.teamNumber}</p>
                <p className="text-2xl font-black sm:text-3xl">
                  {name(team.playerIds[0])} <span className="text-amber-300">&amp;</span> {name(team.playerIds[1])}
                </p>
              </div>
            ))}
          </section>
        )}

        {phase !== "rolling" && status !== "FINISHED" && (canRedraw || teams.length === 0) && (
          <footer className="mt-auto rounded-xl bg-black/30 p-4">
            <form
              className="flex flex-col gap-2 sm:flex-row sm:items-end"
              onSubmit={(event) => {
                event.preventDefault();
                if (teams.length > 0 && !window.confirm("Redraw all teams? The current pairs will be replaced.")) return;
                void runDraw();
              }}
            >
              <label className="flex-1 text-sm">
                <span className="mb-1 block text-emerald-200">Lock code</span>
                <input
                  type="password"
                  autoComplete="off"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  className="w-full rounded bg-white px-3 py-2 text-base text-gray-900"
                  required
                />
              </label>
              <button
                type="submit"
                disabled={busy || !code}
                className="rounded-lg bg-amber-400 px-6 py-3 text-lg font-black text-emerald-950 hover:bg-amber-300 disabled:opacity-50"
              >
                {busy ? "Drawing…" : teams.length > 0 ? "Redraw teams" : "Draw teams"}
              </button>
            </form>
            {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
            {teams.length > 0 && (
              <button type="button" onClick={() => void play(teams)} className="mt-3 text-sm text-emerald-200 underline">
                Replay the reveal
              </button>
            )}
          </footer>
        )}
        {phase === "done" && teams.length > 0 && !canRedraw && (
          <button type="button" onClick={() => void play(teams)} className="mt-4 self-start text-sm text-emerald-200 underline">
            Replay the reveal
          </button>
        )}
      </div>
    </div>
  );
}
