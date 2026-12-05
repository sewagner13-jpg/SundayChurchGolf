"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-fetch server data on an interval so a board stays current on a shared screen. */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), seconds * 1000);
    return () => window.clearInterval(timer);
  }, [router, seconds]);
  return null;
}
