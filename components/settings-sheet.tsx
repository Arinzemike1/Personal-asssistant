"use client";

import { Bell, CloudOff, Download, HardDrive, PlusSquare, Send, Share, Sparkles, Trash2, Wifi } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { getServerConfig, sendTestNotification, type ServerConfig } from "@/lib/push";
import { cn } from "@/lib/cn";
import { Sheet } from "./sheet";

function Row({
  icon,
  title,
  detail,
  action,
  tone = "brand",
}: {
  icon: ReactNode;
  title: string;
  detail: ReactNode;
  action?: ReactNode;
  tone?: "brand" | "muted" | "rose";
}) {
  return (
    <div className="flex items-start gap-3 py-3.5">
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-xl",
          tone === "brand" && "bg-brand-50 text-brand-600",
          tone === "muted" && "bg-canvas text-muted",
          tone === "rose" && "bg-rose-50 text-rose-600",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-ink">{title}</p>
        <div className="text-[13px] leading-relaxed text-muted">{detail}</div>
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}

const pill =
  "rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white shadow-brand active:scale-95 disabled:opacity-50";
const ghost = "rounded-full bg-canvas px-4 py-2 text-sm font-semibold text-ink active:scale-95 disabled:opacity-50";

export function SettingsSheet({
  open,
  onClose,
  permission,
  onEnable,
  install,
  doneCount,
  onClearDone,
}: {
  open: boolean;
  onClose: () => void;
  permission: NotificationPermission | "unsupported";
  onEnable: () => void;
  install: { canPrompt: boolean; standalone: boolean; ios: boolean; install: () => Promise<boolean> };
  doneCount: number;
  onClearDone: () => void;
}) {
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (open) getServerConfig().then(setConfig);
  }, [open]);

  const test = async () => {
    setTesting(true);
    try {
      const how = await sendTestNotification();
      if (how === "unavailable") toast.error("Turn on notifications first");
      else toast.success(how === "push" ? "Test push sent from the server" : "Test notification shown");
    } catch {
      toast.error("Couldn't send a test notification");
    } finally {
      setTesting(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} label="Settings">
      <div className="flex items-center gap-3 pb-2">
        <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-brand">
          <Sparkles className="size-6" />
        </span>
        <div>
          <h2 className="text-lg font-bold tracking-tight text-ink">My Assistant</h2>
          <p className="text-[13px] text-muted">Settings & setup</p>
        </div>
      </div>

      <div className="divide-y divide-line">
        <Row
          icon={<Bell className="size-5" />}
          title="Notifications"
          tone={permission === "denied" ? "rose" : "brand"}
          detail={
            permission === "granted"
              ? "On. I’ll alert you when a reminder is due."
              : permission === "denied"
                ? "Blocked. Allow notifications for this site in your browser or phone settings."
                : permission === "unsupported"
                  ? install.ios && !install.standalone
                    ? "On iPhone, add the app to your Home Screen first — then you can turn these on."
                    : "This browser doesn’t support notifications."
                  : "Off. Turn on to get alerted when reminders are due."
          }
          action={
            permission === "default" ? (
              <button type="button" className={pill} onClick={onEnable}>
                Turn on
              </button>
            ) : permission === "granted" ? (
              <button type="button" className={ghost} onClick={test} disabled={testing}>
                <Send className="mr-1 inline size-3.5" /> Test
              </button>
            ) : null
          }
        />

        <Row
          icon={config?.scheduling ? <Wifi className="size-5" /> : <CloudOff className="size-5" />}
          tone={config?.scheduling ? "brand" : "muted"}
          title="Background delivery"
          detail={
            config === null
              ? "Checking…"
              : config.scheduling
                ? "Active. Reminders arrive on time even when the app is closed."
                : "Reminders alert you while the app is open. Push delivery isn’t set up on the server yet, so alerts won’t arrive while it’s closed."
          }
        />

        {!install.standalone && (
          <Row
            icon={<Download className="size-5" />}
            title="Install the app"
            detail={
              install.ios ? (
                <span>
                  Tap <Share className="inline size-3.5 align-[-2px]" /> <b>Share</b>, then{" "}
                  <PlusSquare className="inline size-3.5 align-[-2px]" /> <b>Add to Home Screen</b>.
                </span>
              ) : install.canPrompt ? (
                "Add My Assistant to your home screen for one-tap access."
              ) : (
                "Use your browser menu and choose “Install app” or “Add to Home screen”."
              )
            }
            action={
              install.canPrompt ? (
                <button type="button" className={pill} onClick={() => void install.install()}>
                  Install
                </button>
              ) : null
            }
          />
        )}

        <Row
          icon={<HardDrive className="size-5" />}
          tone="muted"
          title="Stored on this device"
          detail="Your notes stay on this device and never sync. When push is on, the reminder’s text only passes through the server at send time."
        />

        <Row
          icon={<Trash2 className="size-5" />}
          tone="muted"
          title="Clear completed"
          detail={doneCount ? `${doneCount} completed item${doneCount === 1 ? "" : "s"}` : "Nothing to clear"}
          action={
            <button type="button" className={ghost} disabled={!doneCount} onClick={onClearDone}>
              Clear
            </button>
          }
        />
      </div>
    </Sheet>
  );
}
