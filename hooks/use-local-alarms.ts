"use client";

import { useEffect } from "react";
import { db, type Reminder } from "@/lib/db";
import { showLocalReminder } from "@/lib/push";

const MAX_TIMEOUT = 60 * 60 * 1000;

/**
 * While the app is open, fire reminders on time ourselves — no server needed.
 * The service worker uses the same notification tag, so a server push for the
 * same reminder replaces this one rather than doubling up.
 */
export function useLocalAlarms(
  reminders: Reminder[] | undefined,
  onFire: (r: Reminder) => void,
) {
  useEffect(() => {
    if (!reminders) return;
    let timer: ReturnType<typeof setTimeout>;

    const due = () =>
      reminders.filter(
        (r) => r.dueAt && !r.completedAt && (!r.notifiedAt || r.notifiedAt < r.dueAt - 60_000),
      );

    const check = async () => {
      const now = Date.now();
      const pending = due();
      const ready = pending.filter((r) => r.dueAt! <= now + 500);
      for (const r of ready) {
        await db.reminders.update(r.id, { notifiedAt: now });
        // Only alert for things that just became due, not long-missed ones.
        if (now - r.dueAt! < 15 * 60_000) {
          await showLocalReminder(r).catch(() => {});
          onFire(r);
        }
      }
      const next = pending
        .filter((r) => r.dueAt! > now + 500)
        .reduce((min, r) => Math.min(min, r.dueAt!), Infinity);
      if (Number.isFinite(next)) {
        timer = setTimeout(check, Math.min(MAX_TIMEOUT, Math.max(250, next - Date.now())));
      }
    };

    void check();
    const onVis = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reminders, onFire]);
}
