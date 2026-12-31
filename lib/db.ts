import Dexie, { type EntityTable } from "dexie";

export type ReminderSource = "text" | "voice";

export interface Reminder {
  id: string;
  title: string;
  notes?: string;
  /** Epoch ms. Undefined = a plain note with no reminder time. */
  dueAt?: number;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  /** Set once a notification has been shown for the current dueAt. */
  notifiedAt?: number;
  /** True when the server has a push queued for the current dueAt. */
  pushScheduled?: boolean;
  source: ReminderSource;
  /** Raw words the reminder was created from (typed or spoken). */
  transcript?: string;
  /** Recorded audio, used when speech recognition is unavailable. */
  audio?: Blob;
  audioDuration?: number;
}

// The service worker (public/sw.js) reads this same database by name to skip
// stale pushes, so keep DB_NAME / STORE in sync with it.
export const DB_NAME = "my-assistant";

export const db = new Dexie(DB_NAME) as Dexie & {
  reminders: EntityTable<Reminder, "id">;
};

db.version(1).stores({
  reminders: "id, dueAt, createdAt, completedAt",
});

export function newId() {
  return crypto.randomUUID();
}
