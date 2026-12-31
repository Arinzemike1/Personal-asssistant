"use client";

import { useCallback, useEffect, useState } from "react";

/** Current time, refreshed every `interval` ms so relative labels stay fresh. */
export function useNow(interval = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  const tick = useCallback(() => setNow(Date.now()), []);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), interval);
    const onVis = () => document.visibilityState === "visible" && setNow(Date.now());
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [interval]);
  return [now, tick] as const;
}
