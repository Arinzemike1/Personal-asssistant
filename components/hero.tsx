"use client";

import { motion } from "motion/react";
import { AlarmClock, Settings2, Sparkles } from "lucide-react";
import type { Reminder } from "@/lib/db";
import { formatDue, formatRelative, greeting, dayDiff } from "@/lib/format";

export function Hero({
  reminders,
  now,
  onSettings,
  onOpen,
}: {
  reminders: Reminder[];
  now: number;
  onSettings: () => void;
  onOpen: (r: Reminder) => void;
}) {
  const open = reminders.filter((r) => !r.completedAt && r.dueAt);
  const today = open.filter((r) => r.dueAt! >= now && dayDiff(r.dueAt!, now) === 0).length;
  const overdue = open.filter((r) => r.dueAt! < now).length;
  const next = open.filter((r) => r.dueAt! >= now).sort((a, b) => a.dueAt! - b.dueAt!)[0];
  const date = new Date(now).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const summary =
    today === 0 && overdue === 0
      ? "Nothing pressing today"
      : [today && `${today} due today`, overdue && `${overdue} overdue`].filter(Boolean).join(" · ");

  return (
    <motion.section
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="hero-mesh relative overflow-hidden rounded-[30px] p-5 text-white shadow-brand"
    >
      <div className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-white/10 blur-2xl" />
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-xl bg-white/20 backdrop-blur">
            <Sparkles className="size-4" />
          </span>
          <span className="text-sm font-semibold tracking-tight text-white/90">My Assistant</span>
        </div>
        <button
          type="button"
          onClick={onSettings}
          aria-label="Settings"
          className="grid size-9 place-items-center rounded-full bg-white/15 backdrop-blur transition hover:bg-white/25 active:scale-95"
        >
          <Settings2 className="size-[18px]" />
        </button>
      </div>

      <div className="mt-6">
        <p className="text-[13px] font-medium text-white/70">{date}</p>
        <h1 className="mt-1 text-[28px] leading-tight font-bold tracking-tight">{greeting(new Date(now))}</h1>
        <p className="mt-1 text-sm text-white/80">{summary}</p>
      </div>

      <button
        type="button"
        onClick={() => next && onOpen(next)}
        disabled={!next}
        className="mt-5 flex w-full items-center gap-3 rounded-2xl bg-white/15 p-3.5 text-left backdrop-blur-md transition enabled:hover:bg-white/20 enabled:active:scale-[0.99]"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-brand-600">
          <AlarmClock className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold tracking-wider text-white/65 uppercase">
            {next ? "Up next" : "All clear"}
          </span>
          <span className="block truncate text-[15px] font-semibold">
            {next ? next.title : "No upcoming reminders"}
          </span>
        </span>
        {next && (
          <span className="shrink-0 text-right">
            <span className="block text-sm font-bold">{formatRelative(next.dueAt!, now)}</span>
            <span className="block text-[11px] text-white/70">{formatDue(next.dueAt!, now).split(", ").pop()}</span>
          </span>
        )}
      </button>
    </motion.section>
  );
}
