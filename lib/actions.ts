"use client";

import { db, newId, type Reminder } from "./db";
import { syncReminderPush } from "./push";

async function sync(id: string) {
  const r = await db.reminders.get(id);
  syncReminderPush(r, id).catch((err) => console.warn("push sync failed", err));
}

export async function addReminder(
  input: Pick<Reminder, "title"> & Partial<Omit<Reminder, "id" | "createdAt" | "updatedAt">>,
) {
  const now = Date.now();
  const r: Reminder = { source: "text", ...input, id: newId(), createdAt: now, updatedAt: now };
  await db.reminders.add(r);
  void sync(r.id);
  return r;
}

export async function updateReminder(id: string, changes: Partial<Reminder>) {
  const prev = await db.reminders.get(id);
  if (!prev) return;
  const next: Partial<Reminder> = { ...changes, updatedAt: Date.now() };
  // A new time means a fresh alert.
  if ("dueAt" in changes && changes.dueAt !== prev.dueAt) next.notifiedAt = undefined;
  await db.reminders.update(id, next);
  void sync(id);
}

export async function toggleComplete(id: string) {
  const r = await db.reminders.get(id);
  if (!r) return;
  await updateReminder(id, { completedAt: r.completedAt ? undefined : Date.now() });
}

export async function snooze(id: string, minutes = 10) {
  await updateReminder(id, { dueAt: Date.now() + minutes * 60_000, completedAt: undefined });
}

export async function deleteReminder(id: string) {
  const r = await db.reminders.get(id);
  await db.reminders.delete(id);
  if (r) syncReminderPush(undefined, id).catch(() => {});
  return r;
}

export async function restoreReminder(r: Reminder) {
  await db.reminders.put(r);
  void sync(r.id);
}

export async function clearCompleted() {
  const done = await db.reminders.filter((r) => Boolean(r.completedAt)).primaryKeys();
  await db.reminders.bulkDelete(done);
  return done.length;
}
