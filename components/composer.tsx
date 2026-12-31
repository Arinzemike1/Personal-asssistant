"use client";

import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, CalendarClock, Mic, StickyNote, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { parseInput } from "@/lib/parse";
import { formatDue } from "@/lib/format";
import { cn } from "@/lib/cn";

const EXAMPLES = [
  "Remind me to call Joe by 12pm on Friday",
  "Pay rent on the 5th at 9am",
  "Take my vitamins in 30 minutes",
  "Buy flowers for mum tomorrow evening",
  "Idea: a podcast about travel food",
];

export interface ComposerSubmit {
  title: string;
  dueAt?: number;
  transcript: string;
}

export function Composer({
  onSubmit,
  onVoice,
  draft,
}: {
  onSubmit: (v: ComposerSubmit) => void;
  onVoice: () => void;
  /** Text to load into the box (e.g. a voice transcript to tweak). A new object each time. */
  draft?: { text: string } | null;
}) {
  const [text, setText] = useState("");
  const [ignoreDate, setIgnoreDate] = useState(false);
  const [example, setExample] = useState(0);
  const [loadedDraft, setLoadedDraft] = useState(draft);
  const input = useRef<HTMLInputElement>(null);

  if (draft !== loadedDraft) {
    setLoadedDraft(draft);
    if (draft) {
      setText(draft.text);
      setIgnoreDate(false);
    }
  }

  useEffect(() => {
    const id = setInterval(() => setExample((i) => (i + 1) % EXAMPLES.length), 4000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (draft) requestAnimationFrame(() => input.current?.focus());
  }, [draft]);

  const parsed = useMemo(() => parseInput(text), [text]);
  const dueAt = !ignoreDate ? parsed.dueAt?.getTime() : undefined;

  const submit = () => {
    const t = text.trim();
    if (!t) return;
    onSubmit({ title: parsed.title || t, dueAt, transcript: t });
    setText("");
    setIgnoreDate(false);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30">
      <div className="h-10 bg-gradient-to-t from-canvas to-transparent" />
      <div className="pointer-events-auto bg-canvas pb-[calc(env(safe-area-inset-bottom)+14px)]">
        <div className="mx-auto max-w-lg px-4">
          <AnimatePresence>
            {text.trim() && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                className="mb-2 flex items-center gap-2 px-1"
              >
                {dueAt ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-500 py-1.5 pr-1.5 pl-3 text-xs font-semibold text-white shadow-brand">
                    <CalendarClock className="size-3.5" />
                    {formatDue(dueAt)}
                    <button
                      type="button"
                      aria-label="Save as a note without a time"
                      onClick={() => setIgnoreDate(true)}
                      className="grid size-5 place-items-center rounded-full bg-white/20 hover:bg-white/30"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-semibold text-muted shadow-card">
                    <StickyNote className="size-3.5" />
                    {ignoreDate ? "Saving as a note" : "Note · add a time like “tomorrow at 5pm”"}
                  </span>
                )}
                {parsed.title && parsed.title !== text.trim() && (
                  <span className="truncate text-xs text-muted">“{parsed.title}”</span>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-center gap-2.5">
            <form
              className="flex h-14 min-w-0 flex-1 items-center rounded-full bg-surface pr-1.5 pl-5 shadow-float ring-1 ring-line transition focus-within:ring-2 focus-within:ring-brand-300"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <div className="relative min-w-0 flex-1">
                <input
                  ref={input}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  enterKeyHint="send"
                  aria-label="What should I remember?"
                  className="w-full bg-transparent text-[15px] text-ink outline-none"
                />
                {!text && (
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={example}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.25 }}
                      className="pointer-events-none absolute inset-0 truncate text-[15px] text-subtle"
                    >
                      {EXAMPLES[example]}
                    </motion.span>
                  </AnimatePresence>
                )}
              </div>
              <button
                type="submit"
                aria-label="Save"
                disabled={!text.trim()}
                className={cn(
                  "ml-2 grid size-11 shrink-0 place-items-center rounded-full transition-all",
                  text.trim()
                    ? "scale-100 bg-ink text-white active:scale-95"
                    : "pointer-events-none scale-75 opacity-0",
                )}
              >
                <ArrowUp className="size-5" strokeWidth={2.5} />
              </button>
            </form>

            <button
              type="button"
              onClick={onVoice}
              aria-label="Speak a reminder"
              className="relative grid size-14 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-brand transition active:scale-95"
            >
              <Mic className="size-6" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
