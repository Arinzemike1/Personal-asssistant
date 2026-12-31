"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* Minimal typings for the Web Speech API (not in lib.dom for all targets). */
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}
type Ctor = new () => SpeechRecognitionLike;

function getCtor(): Ctor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type SpeechState = "idle" | "listening" | "done" | "error";

export function useSpeech() {
  const [supported] = useState(() => Boolean(getCtor()));
  const [state, setState] = useState<SpeechState>("idle");
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const finalRef = useRef("");
  const interimRef = useRef("");

  useEffect(
    () => () => {
      const rec = recRef.current;
      recRef.current = null;
      rec?.abort();
    },
    [],
  );

  const start = useCallback(() => {
    const C = getCtor();
    if (!C) return;
    recRef.current?.abort();
    const rec = new C();
    rec.lang = navigator.language || "en-US";
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    finalRef.current = "";
    interimRef.current = "";
    setTranscript("");
    setInterim("");
    setError(null);
    setErrorCode(null);

    // Ignore late events from a session that has since been replaced.
    const live = () => recRef.current === rec;
    rec.onstart = () => live() && setState("listening");
    rec.onresult = (e) => {
      if (!live()) return;
      // Rebuild from the full list each time: some engines (Android Chrome)
      // re-send final results, so appending would duplicate words.
      let fin = "";
      let interimText = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) fin += `${res[0].transcript} `;
        else interimText += `${res[0].transcript} `;
      }
      finalRef.current = fin.trim();
      interimRef.current = interimText.trim();
      setTranscript(finalRef.current);
      setInterim(interimRef.current);
    };
    rec.onerror = (e) => {
      if (!live() || e.error === "aborted") return;
      setErrorCode(e.error);
      setError(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "Microphone access was blocked. Allow it in your browser settings."
          : e.error === "no-speech"
            ? "I didn't catch anything. Try again?"
            : "Something went wrong with voice input.",
      );
      setState("error");
    };
    rec.onend = () => {
      if (!live()) return;
      // Some engines end without finalising the last phrase; keep it.
      if (interimRef.current) finalRef.current = `${finalRef.current} ${interimRef.current}`.trim();
      interimRef.current = "";
      setInterim("");
      setTranscript(finalRef.current);
      setState((s) => (s === "error" ? s : "done"));
    };
    recRef.current = rec;
    try {
      rec.start();
      setState("listening");
    } catch {
      setState("error");
      setError("Couldn't start listening.");
    }
  }, []);

  const stop = useCallback(() => recRef.current?.stop(), []);
  const cancel = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    rec?.abort();
    setState("idle");
  }, []);

  return { supported, state, transcript, interim, error, errorCode, start, stop, cancel };
}
