"use client";

import { AnimatePresence, motion } from "motion/react";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarCheck2, CheckCheck, NotebookPen, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast, Toaster } from "sonner";
import { db, type Reminder } from "@/lib/db";
import {
  addReminder,
  clearCompleted,
  deleteReminder,
  restoreReminder,
  snooze,
  toggleComplete,
  updateReminder,
} from "@/lib/actions";
import { requestNotifications, syncAllPushes } from "@/lib/push";
import { formatDue, GROUP_LABEL, groupFor, type Group } from "@/lib/format";
import { useNow } from "@/hooks/use-now";
import { useLocalAlarms } from "@/hooks/use-local-alarms";
import { useInstall, usePermission } from "@/hooks/use-install";
import { Hero } from "./hero";
import { FilterTabs, type Filter } from "./filter-tabs";
import { ReminderCard } from "./reminder-card";
import { Composer, type ComposerSubmit } from "./composer";
import { VoiceOverlay, type VoiceClip, type VoiceResult } from "./voice-overlay";
import { EditSheet } from "./edit-sheet";
import { SettingsSheet } from "./settings-sheet";
import { Banner, IosShareHint } from "./banners";

const noop = () => () => {};

/** Everything here reads the clock and IndexedDB, so it only renders in the browser. */
export function AssistantApp() {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted ? <App /> : <Splash />;
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="grid size-16 animate-pulse place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-brand">
        <Sparkles className="size-7" />
      </div>
    </div>
  );
}

const ORDER: Group[] = ["overdue", "today", "tomorrow", "week", "later"];

function App() {
  const [now, tick] = useNow();
  const [refresh, setRefresh] = useState(0);
  const reminders = useLiveQuery(() => db.reminders.toArray(), [refresh]);
  const [filter, setFilter] = useState<Filter>("upcoming");
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(() => new URLSearchParams(location.search).has("voice"));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draft, setDraft] = useState<{ text: string } | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [permission, setPermission] = usePermission();
  const install = useInstall();
  const [dismissed, setDismissed] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem("ma:dismissed") ?? "{}");
    } catch {
      return {};
    }
  });
  const cardRefs = useRef(new Map<string, HTMLDivElement>());

  const dismiss = (key: string) => {
    const next = { ...dismissed, [key]: true };
    setDismissed(next);
    localStorage.setItem("ma:dismissed", JSON.stringify(next));
  };

  const focusReminder = useCallback(async (id: string) => {
    const r = await db.reminders.get(id);
    if (!r) return;
    setFilter(r.completedAt ? "done" : r.dueAt ? "upcoming" : "notes");
    setHighlight(id);
    setTimeout(() => cardRefs.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    setTimeout(() => setHighlight((h) => (h === id ? null : h)), 2600);
  }, []);

  // Service worker: offline support + push. Also listens for changes it makes.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const dev = process.env.NODE_ENV === "development" ? "?dev=1" : "";
    navigator.serviceWorker
      .register(`/sw.js${dev}`, { scope: "/", updateViaCache: "none" })
      .then(() => {
        if ("Notification" in window && Notification.permission === "granted") void syncAllPushes();
      })
      .catch((err) => console.warn("SW registration failed", err));

    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "reminders-changed") setRefresh((k) => k + 1);
      if (e.data?.type === "focus-reminder") {
        const id = new URL(e.data.url, location.origin).searchParams.get("focus");
        if (id) void focusReminder(id);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [focusReminder]);

  // Deep links: /?focus=<id> from a notification, /?voice=1 from the app shortcut.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const focus = params.get("focus");
    // focusReminder awaits IndexedDB before touching state, so this isn't a sync update.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (focus) void focusReminder(focus);
    if (focus || params.has("voice")) history.replaceState(null, "", "/");
  }, [focusReminder]);

  const onFire = useCallback((r: Reminder) => {
    tick();
    toast(r.title, {
      description: "It’s time ⏰",
      duration: 12_000,
      action: { label: "Done", onClick: () => void toggleComplete(r.id) },
      cancel: { label: "Snooze", onClick: () => void snooze(r.id) },
    });
  }, [tick]);
  useLocalAlarms(reminders, onFire);

  const enableNotifications = async () => {
    const result = await requestNotifications();
    setPermission(result);
    if (result === "granted") toast.success("Notifications are on");
    else if (result === "denied") toast.error("Notifications were blocked");
  };

  const { lists, counts } = useMemo(() => {
    const all = reminders ?? [];
    const upcoming = all.filter((r) => !r.completedAt && r.dueAt).sort((a, b) => a.dueAt! - b.dueAt!);
    const notes = all.filter((r) => !r.completedAt && !r.dueAt).sort((a, b) => b.createdAt - a.createdAt);
    const done = all.filter((r) => r.completedAt).sort((a, b) => b.completedAt! - a.completedAt!);
    return {
      lists: { upcoming, notes, done },
      counts: { upcoming: upcoming.length, notes: notes.length, done: done.length },
    };
  }, [reminders]);

  const groups = useMemo(() => {
    const map = new Map<Group, Reminder[]>();
    for (const r of lists.upcoming) {
      const g = groupFor(r.dueAt!, now);
      map.set(g, [...(map.get(g) ?? []), r]);
    }
    return ORDER.filter((g) => map.has(g)).map((g) => ({ group: g, items: map.get(g)! }));
  }, [lists.upcoming, now]);

  const afterCreate = (r: Reminder) => {
    if (r.dueAt) {
      toast.success("Reminder set", { description: `${r.title} · ${formatDue(r.dueAt)}` });
      setFilter("upcoming");
      if (permission === "default") {
        setTimeout(() => {
          toast("Want an alert when it’s due?", {
            duration: 10_000,
            action: { label: "Turn on", onClick: () => void enableNotifications() },
          });
        }, 600);
      }
    } else {
      toast.success("Note saved", { description: r.title });
      setFilter("notes");
    }
    void focusReminder(r.id);
  };

  const onCompose = async (v: ComposerSubmit) => {
    const r = await addReminder({ title: v.title, dueAt: v.dueAt, transcript: v.transcript, source: "text" });
    afterCreate(r);
  };

  const onVoiceSave = async (v: VoiceResult | VoiceClip) => {
    setVoiceOpen(false);
    if (v.kind === "transcript") {
      const r = await addReminder({ title: v.title, dueAt: v.dueAt, transcript: v.transcript, source: "voice" });
      afterCreate(r);
    } else {
      const label = new Date().toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
      const r = await addReminder({
        title: `Voice note · ${label}`,
        audio: v.blob,
        audioDuration: v.duration,
        source: "voice",
      });
      toast.success("Voice note saved", { description: "Give it a title or a time" });
      setFilter("notes");
      setEditing(r);
    }
  };

  const onDelete = async (r: Reminder) => {
    await deleteReminder(r.id);
    toast("Deleted", {
      description: r.title,
      action: { label: "Undo", onClick: () => void restoreReminder(r) },
    });
  };

  const onToggle = async (r: Reminder) => {
    await toggleComplete(r.id);
    if (!r.completedAt) toast.success("Nice work ✨", { description: r.title, duration: 2500 });
  };

  const isIosBrowser = install.ios && !install.standalone;
  const showNotify = permission === "default" && !dismissed.notify && counts.upcoming > 0;
  const showInstall = isIosBrowser && !dismissed.install && !showNotify;

  const list = filter === "upcoming" ? null : lists[filter];

  return (
    <div className="mx-auto min-h-dvh max-w-lg px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-40">
      <Toaster
        position="top-center"
        offset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
        mobileOffset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
        toastOptions={{
          classNames: {
            toast: "!rounded-2xl !border-0 !shadow-float !font-sans",
            title: "!font-semibold !text-ink",
            icon: "!text-brand-500",
            description: "!text-muted",
            actionButton: "!bg-brand-500 !rounded-full !font-semibold",
            cancelButton: "!bg-brand-50 !text-brand-700 !rounded-full !font-semibold",
          },
        }}
      />

      <Hero
        reminders={reminders ?? []}
        now={now}
        onSettings={() => setSettingsOpen(true)}
        onOpen={(r) => setEditing(r)}
      />

      <Banner
        show={showNotify}
        icon="bell"
        title="Never miss a reminder"
        body={isIosBrowser ? <IosShareHint /> : "Turn on notifications so I can nudge you on time."}
        cta={isIosBrowser ? undefined : "Turn on"}
        onCta={enableNotifications}
        onDismiss={() => dismiss("notify")}
      />
      <Banner
        show={showInstall}
        icon="install"
        title="Install My Assistant"
        body={<IosShareHint />}
        onDismiss={() => dismiss("install")}
      />

      <div className="sticky top-0 z-20 -mx-4 mt-4 bg-canvas/85 px-4 pt-2 pb-3 backdrop-blur-lg">
        <FilterTabs value={filter} onChange={setFilter} counts={counts} />
      </div>

      {reminders === undefined ? null : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={filter}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            {filter === "upcoming" ? (
              groups.length ? (
                groups.map(({ group, items }) => (
                  <section key={group} className="mb-5">
                    <h2
                      className={
                        group === "overdue"
                          ? "mb-2 px-1 text-xs font-bold tracking-wider text-rose-500 uppercase"
                          : "mb-2 px-1 text-xs font-bold tracking-wider text-subtle uppercase"
                      }
                    >
                      {GROUP_LABEL[group]} <span className="font-semibold opacity-70">· {items.length}</span>
                    </h2>
                    <div className="space-y-2.5">
                      <AnimatePresence initial={false}>
                        {items.map((r) => (
                          <ReminderCard
                            key={r.id}
                            ref={(el) => {
                              if (el) cardRefs.current.set(r.id, el);
                              else cardRefs.current.delete(r.id);
                            }}
                            reminder={r}
                            now={now}
                            highlighted={highlight === r.id}
                            onOpen={setEditing}
                            onToggle={onToggle}
                            onDelete={onDelete}
                          />
                        ))}
                      </AnimatePresence>
                    </div>
                  </section>
                ))
              ) : (
                <Empty filter="upcoming" />
              )
            ) : list && list.length ? (
              <div className="space-y-2.5">
                {filter === "done" && (
                  <p className="px-1 pb-1 text-xs text-subtle">Swipe left on anything to delete it.</p>
                )}
                <AnimatePresence initial={false}>
                  {list.map((r) => (
                    <ReminderCard
                      key={r.id}
                      ref={(el) => {
                        if (el) cardRefs.current.set(r.id, el);
                        else cardRefs.current.delete(r.id);
                      }}
                      reminder={r}
                      now={now}
                      highlighted={highlight === r.id}
                      onOpen={setEditing}
                      onToggle={onToggle}
                      onDelete={onDelete}
                    />
                  ))}
                </AnimatePresence>
              </div>
            ) : (
              <Empty filter={filter} />
            )}
          </motion.div>
        </AnimatePresence>
      )}

      <Composer
        onSubmit={onCompose}
        onVoice={() => setVoiceOpen(true)}
        draft={draft}
      />

      <VoiceOverlay
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        onSave={onVoiceSave}
        onEdit={(text) => {
          setVoiceOpen(false);
          setDraft({ text });
        }}
      />

      <EditSheet
        reminder={editing}
        onClose={() => setEditing(null)}
        onSave={(id, changes) => {
          void updateReminder(id, changes);
          toast.success("Saved");
        }}
        onDelete={onDelete}
        onToggle={onToggle}
        onSnooze={(r) => {
          void snooze(r.id);
          toast("Snoozed for 10 minutes");
        }}
      />

      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        permission={permission}
        onEnable={enableNotifications}
        install={install}
        doneCount={counts.done}
        onClearDone={async () => {
          const n = await clearCompleted();
          toast.success(`Cleared ${n} item${n === 1 ? "" : "s"}`);
        }}
      />
    </div>
  );
}

function Empty({ filter }: { filter: Filter }) {
  const content = {
    upcoming: {
      icon: <CalendarCheck2 className="size-7" />,
      title: "No reminders yet",
      body: "Type or say something like “Remind me to call Joe by 12pm on Friday”.",
    },
    notes: {
      icon: <NotebookPen className="size-7" />,
      title: "No notes",
      body: "Anything you jot down without a time lands here.",
    },
    done: {
      icon: <CheckCheck className="size-7" />,
      title: "Nothing done yet",
      body: "Tick off a reminder and it’ll show up here.",
    },
  }[filter];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center px-8 py-14 text-center"
    >
      <div className="relative">
        <div className="absolute inset-0 rounded-3xl bg-brand-300/40 blur-xl" />
        <div className="relative grid size-16 place-items-center rounded-3xl bg-surface text-brand-500 shadow-card">
          {content.icon}
        </div>
      </div>
      <p className="mt-5 text-base font-bold text-ink">{content.title}</p>
      <p className="mt-1 max-w-xs text-sm leading-relaxed text-muted">{content.body}</p>
    </motion.div>
  );
}
