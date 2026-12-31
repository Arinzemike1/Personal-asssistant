const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function dayDiff(ts: number, now = Date.now()) {
  return Math.round((startOfDay(new Date(ts)) - startOfDay(new Date(now))) / DAY);
}

export function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function formatDue(ts: number, now = Date.now()) {
  const diff = dayDiff(ts, now);
  const time = formatTime(ts);
  if (diff === 0) return `Today, ${time}`;
  if (diff === 1) return `Tomorrow, ${time}`;
  if (diff === -1) return `Yesterday, ${time}`;
  const d = new Date(ts);
  if (diff > 1 && diff < 7) {
    return `${d.toLocaleDateString(undefined, { weekday: "long" })}, ${time}`;
  }
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return `${d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
  })}, ${time}`;
}

export function formatRelative(ts: number, now = Date.now()) {
  const delta = ts - now;
  const abs = Math.abs(delta);
  const past = delta < 0;
  let s: string;
  if (abs < MIN) return past ? "just now" : "in a moment";
  if (abs < HOUR) s = `${Math.round(abs / MIN)} min`;
  else if (abs < DAY) {
    const h = Math.floor(abs / HOUR);
    const m = Math.round((abs % HOUR) / MIN);
    s = m && h < 5 ? `${h}h ${m}m` : `${Math.round(abs / HOUR)}h`;
  } else s = `${Math.round(abs / DAY)}d`;
  return past ? `${s} ago` : `in ${s}`;
}

export type Group = "overdue" | "today" | "tomorrow" | "week" | "later";

export const GROUP_LABEL: Record<Group, string> = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  week: "This week",
  later: "Later",
};

export function groupFor(ts: number, now = Date.now()): Group {
  if (ts < now) return "overdue";
  const diff = dayDiff(ts, now);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff < 7) return "week";
  return "later";
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  if (h < 5) return "Burning the midnight oil";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(ts: number) {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
