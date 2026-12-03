"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/button";

interface Props {
  label: string;
  busyLabel: string;
  successMessage: string;
  onAction: () => Promise<void>;
  /** When set, the button is disabled and this reason is shown on hover/focus and beside it. */
  disabledReason?: string | null;
  className?: string;
}

type Outcome = { kind: "success" | "error"; message: string } | null;

/**
 * Operator control: disables on press, marks itself busy, reports the
 * server-confirmed outcome beside the button, and always re-enables.
 */
export function OperatorActionButton({
  label,
  busyLabel,
  successMessage,
  onAction,
  disabledReason = null,
  className = "",
}: Props) {
  const runningRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const disabled = busy || Boolean(disabledReason);

  const handleClick = async () => {
    if (runningRef.current || disabledReason) return;
    runningRef.current = true;
    setBusy(true);
    setOutcome(null);
    try {
      await onAction();
      setOutcome({ kind: "success", message: successMessage });
    } catch (err) {
      setOutcome({ kind: "error", message: err instanceof Error ? err.message : "Action failed" });
    } finally {
      runningRef.current = false;
      setBusy(false);
    }
  };

  const reasonId = disabledReason ? "operator-action-reason" : undefined;

  return (
    <div className="space-y-2">
      <span title={disabledReason ?? undefined} className="block" tabIndex={disabledReason ? 0 : undefined}>
        <Button
          type="button"
          onClick={handleClick}
          disabled={disabled}
          aria-busy={busy}
          aria-describedby={reasonId}
          className={`w-full ${className}`}
        >
          {busy ? busyLabel : label}
        </Button>
      </span>
      <p aria-live="polite" className="min-h-5 text-sm">
        {disabledReason && !busy ? (
          <span id={reasonId} className="text-gray-600">{disabledReason}</span>
        ) : outcome ? (
          <span className={outcome.kind === "success" ? "text-green-700" : "text-red-700"} role={outcome.kind === "error" ? "alert" : undefined}>
            {outcome.message}
          </span>
        ) : null}
      </p>
    </div>
  );
}
