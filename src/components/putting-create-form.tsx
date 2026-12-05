"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createPuttingContest } from "@/actions/putting-contest";

interface Props {
  players: Array<{ id: string; name: string }>;
  defaultPlayerIds: string[];
  trips: Array<{ key: string; name: string }>;
}

export function PuttingCreateForm({ players, defaultPlayerIds, trips }: Props) {
  const router = useRouter();
  const [name, setName] = useState(trips[0] ? `${trips[0].name} Putting Course` : "Putting Course");
  const [selected, setSelected] = useState<Set<string>>(new Set(defaultPlayerIds));
  const [holes, setHoles] = useState("18");
  const [pot, setPot] = useState("400");
  const [percents, setPercents] = useState("50, 30, 20");
  const [lockCode, setLockCode] = useState("");
  const [tripKey, setTripKey] = useState(trips[0]?.key ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const id = await createPuttingContest({
        name,
        playerIds: [...selected],
        holes: Number(holes),
        pot: Number(pot),
        payoutPercents: percents.split(/[,\s/]+/).filter(Boolean).map(Number),
        lockCode,
        tripKey: tripKey || null,
      });
      router.push(`/putting/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the contest");
      setBusy(false);
    }
  }

  const input = "w-full rounded border border-gray-300 px-3 py-2 text-base";

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-white p-4 shadow-md">
      <h2 className="font-bold">New putting contest</h2>
      <label className="block text-sm">
        <span className="mb-1 block text-gray-600">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} required />
      </label>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-sm">
          <span className="mb-1 block text-gray-600">Holes</span>
          <input inputMode="numeric" value={holes} onChange={(e) => setHoles(e.target.value)} className={input} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-gray-600">Pot ($)</span>
          <input inputMode="decimal" value={pot} onChange={(e) => setPot(e.target.value)} className={input} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-gray-600">Split %</span>
          <input value={percents} onChange={(e) => setPercents(e.target.value)} className={input} />
        </label>
      </div>
      {trips.length > 0 && (
        <label className="block text-sm">
          <span className="mb-1 block text-gray-600">Count money on trip payouts</span>
          <select value={tripKey} onChange={(e) => setTripKey(e.target.value)} className={input}>
            {trips.map((trip) => (
              <option key={trip.key} value={trip.key}>{trip.name}</option>
            ))}
            <option value="">Not part of a trip</option>
          </select>
        </label>
      )}
      <fieldset>
        <legend className="mb-1 text-sm text-gray-600">Players ({selected.size} picked, need an even number)</legend>
        <div className="grid max-h-72 grid-cols-2 gap-1 overflow-y-auto rounded border border-gray-200 p-2">
          {players.map((player) => (
            <label key={player.id} className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-gray-50">
              <input type="checkbox" checked={selected.has(player.id)} onChange={() => toggle(player.id)} className="h-4 w-4" />
              {player.name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm">
        <span className="mb-1 block text-gray-600">Lock code (needed to draw teams and finish)</span>
        <input type="password" autoComplete="new-password" value={lockCode} onChange={(e) => setLockCode(e.target.value)} className={input} required minLength={4} />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="tap-target w-full rounded bg-green-600 px-4 py-3 font-bold text-white disabled:opacity-50">
        {busy ? "Creating…" : "Create contest"}
      </button>
    </form>
  );
}
