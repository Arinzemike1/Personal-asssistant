"use client";

import { AnimatePresence, motion } from "motion/react";
import { CalendarClock, Check, Mic, Pencil, RotateCcw, Square, StickyNote, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSpeech } from "@/hooks/use-speech";
import { useRecorder } from "@/hooks/use-recorder";
import { parseInput } from "@/lib/parse";
import { formatDue, formatDuration } from "@/lib/format";

export interface VoiceResult {
  kind: "transcript";
  title: string;
  dueAt?: number;
  transcript: string;
}
export interface VoiceClip {
  kind: "clip";
  blob: Blob;
  duration: number;
}

export function VoiceOverlay({
  open,
  onClose,
  onSave,
  onEdit,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (r: VoiceResult | VoiceClip) => void;
  onEdit: (text: string) => void;
}) {
  return (
    <AnimatePresence>
      {open && <VoicePanel onClose={onClose} onSave={onSave} onEdit={onEdit} />}
    </AnimatePresence>
  );
}

function Orb({ active, level = 0 }: { active: boolean; level?: number }) {
  return (
    <div className="relative grid size-44 place-items-center">
      {active &&
        [0, 0.6, 1.2].map((d) => (
          <span
            key={d}
            className="absolute inset-6 animate-pulse-ring rounded-full bg-brand-400/40"
            style={{ animationDelay: `${d}s` }}
          />
        ))}
      <motion.span
        className="absolute inset-6 rounded-full bg-gradient-to-br from-brand-300 via-brand-500 to-brand-700 shadow-brand"
        animate={{ scale: active ? 1 + level * 0.25 : 0.92 }}
        transition={{ type: "spring", damping: 14, stiffness: 220 }}
      />
      <Mic className="relative size-11 text-white" />
    </div>
  );
}

function VoicePanel({
  onClose,
  onSave,
  onEdit,
}: {
  onClose: () => void;
  onSave: (r: VoiceResult | VoiceClip) => void;
  onEdit: (text: string) => void;
}) {
  const speech = useSpeech();
  const rec = useRecorder();
  // iOS home-screen apps can expose the API yet refuse to run it: record instead.
  const [forceClip, setForceClip] = useState(false);
  if (speech.errorCode === "service-not-allowed" && !forceClip) setForceClip(true);
  const fallback = !speech.supported || forceClip;

  useEffect(() => {
    if (forceClip) void rec.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forceClip]);

  // Start listening as soon as the panel opens.
  useEffect(() => {
    if (speech.supported) speech.start();
    else void rec.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => {
    speech.cancel();
    rec.cancel();
    onClose();
  };

  const text = speech.transcript;
  const parsed = useMemo(() => parseInput(text), [text]);
  const listening = speech.state === "listening";
  const finished = speech.state === "done" && Boolean(text);
  const empty = speech.state === "done" && !text;
  const error = forceClip ? rec.error : (speech.error ?? rec.error);

  const save = () => {
    if (!text) return;
    onSave({ kind: "transcript", title: parsed.title || text, dueAt: parsed.dueAt?.getTime(), transcript: text });
  };

  const stopClip = async () => {
    const clip = await rec.stop();
    if (clip) onSave({ kind: "clip", ...clip });
    else onClose();
  };

  return (
    <motion.div
      className="fixed inset-0 z-50 flex flex-col bg-canvas/95 backdrop-blur-xl"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-label="Voice note"
    >
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-6 pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="grid size-10 place-items-center rounded-full bg-surface text-muted shadow-card active:scale-95"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <button
            type="button"
            aria-label={listening || rec.recording ? "Stop" : "Start again"}
            onClick={() => {
              if (fallback) {
                if (rec.recording) void stopClip();
                else void rec.start();
              } else if (listening) speech.stop();
              else speech.start();
            }}
          >
            <Orb active={listening || rec.recording} level={rec.level} />
          </button>

          <p className="mt-6 text-sm font-semibold tracking-wide text-brand-600 uppercase">
            {error
              ? "Hmm…"
              : fallback
                ? rec.recording
                  ? `Recording · ${formatDuration(rec.elapsed)}`
                  : "Voice note"
                : listening
                  ? "Listening…"
                  : finished
                    ? "Got it"
                    : "Tap to speak"}
          </p>

          <div className="mt-4 min-h-24 max-w-sm">
            {error ? (
              <p className="text-base text-muted">{error}</p>
            ) : fallback ? (
              <p className="text-base text-muted">
                This browser can’t transcribe speech, so I’ll save your recording as a voice note. Tap the orb
                when you’re done.
              </p>
            ) : text || speech.interim ? (
              <p className="text-2xl leading-snug font-semibold tracking-tight text-ink">
                {text} <span className="text-subtle">{speech.interim}</span>
              </p>
            ) : empty ? (
              <p className="text-base text-muted">I didn’t catch that. Tap the orb to try again.</p>
            ) : (
              <p className="text-base text-muted">
                Try “Remind me to call Joe by 12pm on Friday”
              </p>
            )}
          </div>
        </div>

        <AnimatePresence>
          {finished && (
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              className="rounded-[26px] bg-surface p-4 shadow-float"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
                  {parsed.dueAt ? <CalendarClock className="size-5" /> : <StickyNote className="size-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{parsed.title || text}</p>
                  <p className="text-sm text-muted">
                    {parsed.dueAt ? `Reminder · ${formatDue(parsed.dueAt.getTime())}` : "Note · no time mentioned"}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-[auto_auto_1fr] gap-2">
                <button
                  type="button"
                  onClick={() => speech.start()}
                  className="grid size-12 place-items-center rounded-2xl bg-canvas text-muted active:scale-95"
                  aria-label="Try again"
                >
                  <RotateCcw className="size-5" />
                </button>
                <button
                  type="button"
                  onClick={() => onEdit(text)}
                  className="grid size-12 place-items-center rounded-2xl bg-canvas text-muted active:scale-95"
                  aria-label="Edit text"
                >
                  <Pencil className="size-5" />
                </button>
                <button
                  type="button"
                  onClick={save}
                  className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-brand-500 font-semibold text-white shadow-brand active:scale-[0.98]"
                >
                  <Check className="size-5" strokeWidth={2.5} />
                  {parsed.dueAt ? "Set reminder" : "Save note"}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {fallback && rec.recording && (
          <button
            type="button"
            onClick={() => void stopClip()}
            className="mx-auto flex h-12 items-center gap-2 rounded-full bg-ink px-6 font-semibold text-white active:scale-95"
          >
            <Square className="size-4" fill="currentColor" /> Stop & save
          </button>
        )}
      </div>
    </motion.div>
  );
}
