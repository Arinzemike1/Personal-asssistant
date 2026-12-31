"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Records an audio clip — the fallback when the browser can't transcribe speech. */
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const raf = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const resolveRef = useRef<((r: { blob: Blob; duration: number } | null) => void) | null>(null);

  const cleanup = useCallback(() => {
    cancelAnimationFrame(raf.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecording(false);
    setLevel(0);
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const start = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find(
        (t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t),
      );
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = () => {
        const blob = new Blob(chunks.current, { type: rec.mimeType || "audio/webm" });
        const duration = (Date.now() - startedAt.current) / 1000;
        cleanup();
        resolveRef.current?.(blob.size ? { blob, duration } : null);
      };
      mediaRef.current = rec;
      startedAt.current = Date.now();
      rec.start();
      setRecording(true);

      // Live level meter for the animated orb.
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setLevel(Math.min(1, avg / 90));
        setElapsed((Date.now() - startedAt.current) / 1000);
        if (streamRef.current) raf.current = requestAnimationFrame(tick);
        else ctx.close();
      };
      tick();
    } catch {
      setError("Microphone access was blocked. Allow it in your browser settings.");
      cleanup();
    }
  }, [cleanup]);

  const stop = useCallback(
    () =>
      new Promise<{ blob: Blob; duration: number } | null>((resolve) => {
        resolveRef.current = resolve;
        if (mediaRef.current?.state === "recording") mediaRef.current.stop();
        else resolve(null);
      }),
    [],
  );

  const cancel = useCallback(() => {
    resolveRef.current = null;
    if (mediaRef.current?.state === "recording") mediaRef.current.stop();
    cleanup();
  }, [cleanup]);

  return { recording, elapsed, level, error, start, stop, cancel };
}
