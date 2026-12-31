"use client";

import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { Check, Clock, Mic, Trash2 } from "lucide-react";
import { forwardRef, useRef } from "react";
import type { Reminder } from "@/lib/db";
import { formatDue, formatRelative } from "@/lib/format";
import { cn } from "@/lib/cn";
import { AudioPill } from "./audio-pill";

interface Props {
  reminder: Reminder;
  now: number;
  highlighted?: boolean;
  onOpen: (r: Reminder) => void;
  onToggle: (r: Reminder) => void;
  onDelete: (r: Reminder) => void;
}

export const ReminderCard = forwardRef<HTMLDivElement, Props>(function ReminderCard(
  { reminder: r, now, highlighted, onOpen, onToggle, onDelete },
  ref,
) {
  const x = useMotionValue(0);
  const dragging = useRef(false);
  const trashOpacity = useTransform(x, [-110, -30, 0], [1, 0.4, 0]);
  const trashScale = useTransform(x, [-110, -40], [1, 0.6]);
  const done = Boolean(r.completedAt);
  const overdue = !done && r.dueAt !== undefined && r.dueAt < now;
  const soon = !done && !overdue && r.dueAt !== undefined && r.dueAt - now < 60 * 60_000;

  return (
    <motion.div
      ref={ref}
      layout
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: -60, transition: { duration: 0.2 } }}
      transition={{ type: "spring", damping: 30, stiffness: 380 }}
      className="relative"
    >
      <motion.div
        className="absolute inset-0 flex items-center justify-end rounded-[22px] bg-rose-500 pr-6 text-white"
        style={{ opacity: trashOpacity }}
        aria-hidden
      >
        <motion.span style={{ scale: trashScale }}>
          <Trash2 className="size-5" />
        </motion.span>
      </motion.div>

      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.6, right: 0.05 }}
        style={{ x }}
        onDragStart={() => {
          dragging.current = true;
        }}
        onDragEnd={(_, info) => {
          // Let the click that ends a drag pass before taps count again.
          setTimeout(() => (dragging.current = false), 50);
          if (info.offset.x < -110 || info.velocity.x < -700) {
            animate(x, -500, { duration: 0.18 });
            onDelete(r);
          }
        }}
        onClick={() => !dragging.current && onOpen(r)}
        className={cn(
          "relative flex cursor-pointer items-start gap-3.5 rounded-[22px] bg-surface p-4 shadow-card transition-shadow",
          highlighted && "ring-2 ring-brand-400 ring-offset-2 ring-offset-canvas",
        )}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggle(r);
          }}
          aria-label={done ? "Mark as not done" : "Mark as done"}
          className={cn(
            "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors",
            done
              ? "border-brand-500 bg-brand-500 text-white"
              : overdue
                ? "border-rose-300 hover:bg-rose-50"
                : "border-brand-300 hover:bg-brand-50",
          )}
        >
          <motion.span
            initial={false}
            animate={{ scale: done ? 1 : 0, opacity: done ? 1 : 0 }}
            transition={{ type: "spring", damping: 15, stiffness: 400 }}
          >
            <Check className="size-3.5" strokeWidth={3.5} />
          </motion.span>
        </button>

        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "text-[15px] leading-snug font-semibold text-ink",
              done && "text-subtle line-through decoration-subtle/60",
            )}
          >
            {r.title}
          </p>
          {r.notes && <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{r.notes}</p>}

          {(r.dueAt || r.source === "voice" || r.audio) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {r.dueAt && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
                    done
                      ? "bg-canvas text-subtle"
                      : overdue
                        ? "bg-rose-50 text-rose-600"
                        : soon
                          ? "bg-brand-500 text-white"
                          : "bg-brand-50 text-brand-700",
                  )}
                >
                  <Clock className="size-3" strokeWidth={2.5} />
                  {formatDue(r.dueAt, now)}
                  {!done && <span className="opacity-70">· {formatRelative(r.dueAt, now)}</span>}
                </span>
              )}
              {r.audio && <AudioPill blob={r.audio} duration={r.audioDuration} />}
              {r.source === "voice" && !r.audio && (
                <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-1 text-xs font-medium text-muted">
                  <Mic className="size-3" /> Voice
                </span>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
});
