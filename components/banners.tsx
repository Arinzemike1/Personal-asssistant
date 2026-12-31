"use client";

import { AnimatePresence, motion } from "motion/react";
import { BellRing, Download, Share, X } from "lucide-react";

export function Banner({
  show,
  icon,
  title,
  body,
  cta,
  onCta,
  onDismiss,
}: {
  show: boolean;
  icon: "bell" | "install";
  title: string;
  body: React.ReactNode;
  cta?: string;
  onCta?: () => void;
  onDismiss: () => void;
}) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          initial={{ opacity: 0, height: 0, marginTop: 0 }}
          animate={{ opacity: 1, height: "auto", marginTop: 12 }}
          exit={{ opacity: 0, height: 0, marginTop: 0 }}
          className="overflow-hidden"
        >
          <div className="flex items-center gap-3 rounded-[22px] bg-surface p-3.5 shadow-card ring-1 ring-brand-100">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
              {icon === "bell" ? <BellRing className="size-5" /> : <Download className="size-5" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">{title}</p>
              <p className="text-[13px] leading-snug text-muted">{body}</p>
            </div>
            {cta && (
              <button
                type="button"
                onClick={onCta}
                className="shrink-0 rounded-full bg-brand-500 px-3.5 py-2 text-[13px] font-semibold text-white shadow-brand active:scale-95"
              >
                {cta}
              </button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss"
              className="grid size-7 shrink-0 place-items-center rounded-full text-subtle hover:bg-canvas"
            >
              <X className="size-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function IosShareHint() {
  return (
    <>
      Tap <Share className="inline size-3.5 align-[-2px]" /> then “Add to Home Screen” to get notifications.
    </>
  );
}
