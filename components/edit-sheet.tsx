"use client";

import { AlarmClockOff, Check, Mic, Quote, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Reminder } from "@/lib/db";
import { formatDue, toLocalInput } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Sheet } from "./sheet";
import { AudioPill } from "./audio-pill";

function presets(now = new Date()) {
  const at = (days: number, h: number, m = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };
  const inHour = new Date(now.getTime() + 60 * 60_000);
  inHour.setSeconds(0, 0);
  const tonight = now.getHours() < 19 ? at(0, 20) : at(1, 20);
  const monday = at(((8 - now.getDay()) % 7) || 7, 9);
  return [
    { label: "In 1 hour", value: inHour.getTime() },
    { label: now.getHours() < 19 ? "Tonight" : "Tomorrow night", value: tonight },
    { label: "Tomorrow 9am", value: at(1, 9) },
    { label: "Next Monday", value: monday },
  ];
}

interface Handlers {
  onClose: () => void;
  onSave: (id: string, changes: Partial<Reminder>) => void;
  onDelete: (r: Reminder) => void;
  onToggle: (r: Reminder) => void;
  onSnooze: (r: Reminder) => void;
}

export function EditSheet({ reminder, ...handlers }: Handlers & { reminder: Reminder | null }) {
  // Keep the last reminder around so the sheet keeps its content while sliding away.
  const [last, setLast] = useState(reminder);
  if (reminder && reminder !== last) setLast(reminder);

  return (
    <Sheet open={Boolean(reminder)} onClose={handlers.onClose} label="Edit reminder">
      {last && <EditForm key={`${last.id}-${last.updatedAt}`} reminder={last} {...handlers} />}
    </Sheet>
  );
}

function EditForm({
  reminder: r,
  onClose,
  onSave,
  onDelete,
  onToggle,
  onSnooze,
}: Handlers & { reminder: Reminder }) {
  const [title, setTitle] = useState(r.title);
  const [notes, setNotes] = useState(r.notes ?? "");
  const [dueAt, setDueAt] = useState<number | undefined>(r.dueAt);
  const [openedAt] = useState(() => Date.now());
  const [quick] = useState(() => presets());

  const done = Boolean(r.completedAt);
  const overdue = r.dueAt !== undefined && !done && r.dueAt < openedAt;

  const save = () => {
    onSave(r.id, { title: title.trim() || r.title, notes: notes.trim() || undefined, dueAt });
    onClose();
  };

  return (
        <div className="space-y-5">
          <div>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Title"
              className="w-full bg-transparent text-xl font-bold tracking-tight text-ink outline-none placeholder:text-subtle"
              placeholder="What's this about?"
            />
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Add details…"
              aria-label="Notes"
              className="mt-1 w-full resize-none bg-transparent text-[15px] text-muted outline-none placeholder:text-subtle"
            />
          </div>

          {(r.audio || r.transcript) && (
            <div className="rounded-2xl bg-canvas p-3.5">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-subtle uppercase">
                {r.source === "voice" ? <Mic className="size-3" /> : <Quote className="size-3" />}{" "}
                {r.source === "voice" ? "You said" : "You wrote"}
              </p>
              {r.audio && <AudioPill blob={r.audio} duration={r.audioDuration} className="bg-surface" />}
              {r.transcript && <p className="text-sm text-ink">“{r.transcript}”</p>}
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-semibold tracking-wider text-subtle uppercase">Remind me</p>
              {dueAt && (
                <button
                  type="button"
                  onClick={() => setDueAt(undefined)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
                >
                  <AlarmClockOff className="size-3.5" /> No reminder
                </button>
              )}
            </div>
            <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
              {quick.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setDueAt(p.value)}
                  className={cn(
                    "shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold transition active:scale-95",
                    dueAt === p.value ? "bg-brand-500 text-white" : "bg-brand-50 text-brand-700 hover:bg-brand-100",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <label className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-3">
              <span className="text-sm font-semibold text-ink">
                {dueAt ? formatDue(dueAt) : "Pick a date & time"}
              </span>
              <input
                type="datetime-local"
                value={dueAt ? toLocalInput(dueAt) : ""}
                onChange={(e) => setDueAt(e.target.value ? new Date(e.target.value).getTime() : undefined)}
                className="w-[190px] max-w-[55%] bg-transparent text-right text-sm text-muted outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-[auto_1fr_1.4fr] gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onDelete(r);
                onClose();
              }}
              aria-label="Delete"
              className="grid size-12 place-items-center rounded-2xl bg-rose-50 text-rose-600 active:scale-95"
            >
              <Trash2 className="size-5" />
            </button>
            {overdue ? (
              <button
                type="button"
                onClick={() => {
                  onSnooze(r);
                  onClose();
                }}
                className="flex h-12 items-center justify-center gap-1.5 rounded-2xl bg-canvas text-sm font-semibold text-ink active:scale-[0.98]"
              >
                <RotateCcw className="size-4" /> Snooze 10m
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onToggle(r);
                  onClose();
                }}
                className="flex h-12 items-center justify-center gap-1.5 rounded-2xl bg-canvas text-sm font-semibold text-ink active:scale-[0.98]"
              >
                <Check className="size-4" /> {done ? "Not done" : "Done"}
              </button>
            )}
            <button
              type="button"
              onClick={save}
              className="h-12 rounded-2xl bg-brand-500 font-semibold text-white shadow-brand active:scale-[0.98]"
            >
              Save changes
            </button>
          </div>
        </div>
  );
}
