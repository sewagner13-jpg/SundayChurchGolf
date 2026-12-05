"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { savePuttingScore } from "@/actions/putting-contest";
import { MAX_STROKES_PER_HOLE, type PuttingTeam } from "@/lib/putting-contest";

interface Props {
  contestId: string;
  teams: PuttingTeam[];
  holes: number;
  parPerHole: number;
  scores: Record<string, Array<number | null>>;
  names: Record<string, string>;
}

const STORAGE_KEY = "putting-team:";

export function PuttingScoreEntry({ contestId, teams, holes, parPerHole, scores, names }: Props) {
  const router = useRouter();
  const [teamNumber, setTeamNumber] = useState<number | null>(null);
  const [hole, setHole] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Remember which team this phone keeps score for; jump to its next open hole.
  useEffect(() => {
    const saved = Number(window.localStorage.getItem(STORAGE_KEY + contestId));
    if (saved && teams.some((team) => team.teamNumber === saved)) chooseTeam(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contestId]);

  function nextOpenHole(team: number): number {
    const card = scores[String(team)] ?? [];
    for (let i = 0; i < holes; i++) if (card[i] === null || card[i] === undefined) return i + 1;
    return holes;
  }

  function chooseTeam(team: number) {
    setTeamNumber(team);
    setHole(nextOpenHole(team));
    window.localStorage.setItem(STORAGE_KEY + contestId, String(team));
  }

  async function save(strokes: number | null) {
    if (teamNumber === null) return;
    setSaving(true);
    setError(null);
    try {
      await savePuttingScore(contestId, teamNumber, hole, strokes);
      router.refresh();
      if (strokes !== null && hole < holes) setHole(hole + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  const team = teams.find((t) => t.teamNumber === teamNumber);
  const card = teamNumber !== null ? scores[String(teamNumber)] ?? [] : [];
  const current = card[hole - 1] ?? null;
  const name = (id: string) => names[id] ?? "?";

  return (
    <section className="space-y-3 rounded-lg bg-white p-4 shadow-md">
      <h2 className="font-bold">Enter scores</h2>
      <label className="block text-sm">
        <span className="mb-1 block text-gray-600">Your team</span>
        <select
          className="w-full rounded border border-gray-300 px-3 py-2 text-base"
          value={teamNumber ?? ""}
          onChange={(event) => chooseTeam(Number(event.target.value))}
        >
          <option value="" disabled>Pick your team</option>
          {teams.map((t) => (
            <option key={t.teamNumber} value={t.teamNumber}>
              Team {t.teamNumber}: {name(t.playerIds[0])} &amp; {name(t.playerIds[1])}
            </option>
          ))}
        </select>
      </label>

      {team && (
        <>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Previous hole"
              className="tap-target rounded bg-gray-200 px-4 py-2 text-lg font-bold disabled:opacity-40"
              disabled={hole <= 1}
              onClick={() => setHole(hole - 1)}
            >
              ‹
            </button>
            <div className="text-center">
              <p className="text-2xl font-black">Hole {hole}</p>
              <p className="text-xs text-gray-500">Par {parPerHole} · one ball, take turns</p>
            </div>
            <button
              type="button"
              aria-label="Next hole"
              className="tap-target rounded bg-gray-200 px-4 py-2 text-lg font-bold disabled:opacity-40"
              disabled={hole >= holes}
              onClick={() => setHole(hole + 1)}
            >
              ›
            </button>
          </div>

          <div className="grid grid-cols-5 gap-2" role="group" aria-label={`Strokes on hole ${hole}`}>
            {Array.from({ length: MAX_STROKES_PER_HOLE }, (_, i) => i + 1).map((strokes) => (
              <button
                key={strokes}
                type="button"
                disabled={saving}
                aria-pressed={current === strokes}
                onClick={() => void save(strokes)}
                className={`tap-target rounded-lg py-3 text-xl font-bold ${
                  current === strokes
                    ? "bg-green-700 text-white"
                    : strokes === parPerHole
                      ? "bg-green-100 text-green-900"
                      : "bg-gray-100 text-gray-900"
                }`}
              >
                {strokes}
              </button>
            ))}
            <button
              type="button"
              disabled={saving || current === null}
              onClick={() => void save(null)}
              className="tap-target rounded-lg bg-white py-3 text-sm font-semibold text-red-700 ring-1 ring-red-200 disabled:opacity-40"
            >
              Clear
            </button>
          </div>
          {saving && <p className="text-sm text-gray-500">Saving…</p>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

          <div className="overflow-x-auto">
            <div className="flex gap-1">
              {Array.from({ length: holes }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setHole(i + 1)}
                  aria-label={`Hole ${i + 1}${card[i] ? `, ${card[i]} strokes` : ""}`}
                  className={`flex w-8 shrink-0 flex-col items-center rounded py-1 text-xs ${
                    hole === i + 1 ? "bg-green-700 text-white" : "bg-gray-100"
                  }`}
                >
                  <span className="opacity-70">{i + 1}</span>
                  <span className="font-bold">{card[i] ?? "·"}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
