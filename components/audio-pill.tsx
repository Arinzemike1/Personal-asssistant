"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/cn";

export function AudioPill({
  blob,
  duration,
  className,
}: {
  blob: Blob;
  duration?: number;
  className?: string;
}) {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);

  // The object URL is made on first play and released on unmount / new clip.
  useEffect(
    () => () => {
      audio.current?.pause();
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = null;
    },
    [blob],
  );

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    const a = audio.current;
    if (!a) return;
    if (!url.current) {
      url.current = URL.createObjectURL(blob);
      a.src = url.current;
    }
    if (a.paused) void a.play();
    else a.pause();
  };

  return (
    <button
      type="button"
      onClick={toggle}
      className={cn(
        "inline-flex items-center gap-2 rounded-full bg-brand-50 py-1 pr-3 pl-1 text-xs font-semibold text-brand-700",
        className,
      )}
      aria-label={playing ? "Pause voice note" : "Play voice note"}
    >
      <span className="grid size-6 place-items-center rounded-full bg-brand-500 text-white">
        {playing ? <Pause className="size-3" fill="currentColor" /> : <Play className="size-3 translate-x-px" fill="currentColor" />}
      </span>
      <span className="relative h-1 w-16 overflow-hidden rounded-full bg-brand-200">
        <span className="absolute inset-y-0 left-0 bg-brand-500" style={{ width: `${progress * 100}%` }} />
      </span>
      {duration ? formatDuration(duration) : "Voice"}
      {(
        <audio
          ref={audio}
          preload="none"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setProgress(0);
          }}
          onTimeUpdate={(e) => {
            const a = e.currentTarget;
            const total = Number.isFinite(a.duration) ? a.duration : duration || 1;
            setProgress(Math.min(1, a.currentTime / total));
          }}
        />
      )}
    </button>
  );
}
