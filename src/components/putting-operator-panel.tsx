"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { finishPuttingContest, reopenPuttingContest, updatePuttingMoney } from "@/actions/putting-contest";

interface Props {
  contestId: string;
  status: string;
  pot: number;
  payoutPercents: number[];
}

export function PuttingOperatorPanel({ contestId, status, pot, payoutPercents }: Props) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [potInput, setPotInput] = useState(String(pot));
  const [percentInput, setPercentInput] = useState(payoutPercents.join(", "));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ kind: "ok", text: success });
      router.refresh();
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof Error ? err.message : "Failed" });
    } finally {
      setBusy(false);
    }
  }

  const percents = percentInput.split(/[,\s/]+/).filter(Boolean).map(Number);

  return (
    <details className="rounded-lg bg-white p-4 shadow-md">
      <summary className="cursor-pointer font-bold">Organizer controls</summary>
      <div className="mt-3 space-y-3">
        <label className="block text-sm">
          <span className="mb-1 block text-gray-600">Lock code</span>
          <input
            type="password"
            autoComplete="off"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="w-full rounded border border-gray-300 px-3 py-2 text-base"
          />
        </label>

        {status !== "FINISHED" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm">
              <span className="mb-1 block text-gray-600">Pot ($)</span>
              <input
                inputMode="decimal"
                value={potInput}
                onChange={(event) => setPotInput(event.target.value)}
                className="w-full rounded border border-gray-300 px-3 py-2 text-base"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-gray-600">Split % (1st, 2nd, 3rd)</span>
              <input
                value={percentInput}
                onChange={(event) => setPercentInput(event.target.value)}
                className="w-full rounded border border-gray-300 px-3 py-2 text-base"
              />
            </label>
            <button
              type="button"
              disabled={busy || !code}
              onClick={() => void run(() => updatePuttingMoney(contestId, code, Number(potInput), percents), "Money updated")}
              className="tap-target col-span-2 rounded bg-gray-200 px-4 py-2 font-semibold disabled:opacity-50"
            >
              Save money
            </button>
          </div>
        )}

        {status === "DRAWN" && (
          <button
            type="button"
            disabled={busy || !code}
            onClick={() => void run(() => finishPuttingContest(contestId, code), "Contest finished. Money is final.")}
            className="tap-target w-full rounded bg-green-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            Finish contest
          </button>
        )}
        {status === "FINISHED" && (
          <button
            type="button"
            disabled={busy || !code}
            onClick={() => void run(() => reopenPuttingContest(contestId, code), "Reopened for score changes")}
            className="tap-target w-full rounded bg-gray-200 px-4 py-2 font-semibold disabled:opacity-50"
          >
            Reopen contest
          </button>
        )}
        {message && (
          <p role={message.kind === "error" ? "alert" : "status"} className={`text-sm ${message.kind === "error" ? "text-red-700" : "text-green-700"}`}>
            {message.text}
          </p>
        )}
      </div>
    </details>
  );
}
