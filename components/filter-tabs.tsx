"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/cn";

export type Filter = "upcoming" | "notes" | "done";

const TABS: { id: Filter; label: string }[] = [
  { id: "upcoming", label: "Reminders" },
  { id: "notes", label: "Notes" },
  { id: "done", label: "Done" },
];

export function FilterTabs({
  value,
  onChange,
  counts,
}: {
  value: Filter;
  onChange: (f: Filter) => void;
  counts: Record<Filter, number>;
}) {
  return (
    <div className="flex rounded-full bg-surface p-1 shadow-card" role="tablist">
      {TABS.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onChange(t.id)}
            className={cn(
              "relative flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-semibold transition-colors",
              active ? "text-white" : "text-muted hover:text-ink",
            )}
          >
            {active && (
              <motion.span
                layoutId="tab-pill"
                className="absolute inset-0 rounded-full bg-brand-500 shadow-brand"
                transition={{ type: "spring", damping: 30, stiffness: 400 }}
              />
            )}
            <span className="relative">{t.label}</span>
            {counts[t.id] > 0 && (
              <span
                className={cn(
                  "relative min-w-5 rounded-full px-1.5 text-[11px] leading-5 font-bold",
                  active ? "bg-white/25 text-white" : "bg-canvas text-muted",
                )}
              >
                {counts[t.id]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
