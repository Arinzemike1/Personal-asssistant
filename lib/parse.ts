import * as chrono from "chrono-node";

export interface ParsedInput {
  title: string;
  dueAt?: Date;
  /** The fragment of the input that was understood as a date, for highlighting. */
  dateText?: string;
}

const DEFAULT_HOUR = 9;

const LEADING = [
  /^(hey|ok|okay)[,\s]+(assistant[,\s]+)?/i,
  /^(please\s+)?(can|could|would)\s+you\s+(please\s+)?/i,
  /^please\s+/i,
  /^(set\s+(a\s+)?)?reminder\s+(for\s+me\s+)?(to\s+)?/i,
  /^remind\s+me\s+(to\s+|that\s+|about\s+)?/i,
  /^(don'?t|do\s+not)\s+(let\s+me\s+)?forget\s+(to\s+|about\s+)?/i,
  /^(i\s+)?(need|have|got)\s+to\s+/i,
  /^(make\s+a\s+|take\s+a\s+|add\s+a\s+)?note\s*(that\s+|to\s+|:\s*)?/i,
];

// Connector words left dangling once the date phrase is cut out.
const DANGLING = /\b(by|at|on|for|before|around|from|this|next|in|due|until|till|of)\s*$/i;
const DANGLING_START = /^\s*(by|at|on|for|before|around|in|due|until|till)\b\s*/i;

function tidy(text: string) {
  let t = text.replace(/\s{2,}/g, " ").trim();
  t = t.replace(/^[,.;:\-–—\s]+|[,;:\-–—\s]+$/g, "");
  let prev;
  do {
    prev = t;
    for (const re of LEADING) t = t.replace(re, "");
    t = t.replace(DANGLING, "").replace(DANGLING_START, "").trim();
    t = t.replace(/^[,.;:\-–—\s]+|[,;:\-–—\s]+$/g, "");
  } while (t !== prev);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * Turn free text such as "Remind me to call Joe by 12pm on Friday" into a
 * title ("Call Joe") and a due date (the coming Friday, 12:00).
 */
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "the 5th" (no month) → "January 5th", the next time that day comes round. */
function expandBareOrdinal(text: string, now: Date) {
  return text.replace(
    /\bthe\s+(\d{1,2})(st|nd|rd|th)\b(?!\s+(of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i,
    (match, dayStr: string, suffix: string) => {
      const day = Number(dayStr);
      if (day < 1 || day > 31) return match;
      let month = now.getMonth();
      if (day < now.getDate()) month = (month + 1) % 12;
      return `${MONTHS[month]} ${day}${suffix}`;
    },
  );
}

export function parseInput(input: string, now = new Date()): ParsedInput {
  const text = expandBareOrdinal(input.trim(), now);
  if (!text) return { title: "" };

  const results = chrono.parse(text, { instant: now, timezone: undefined }, { forwardDate: true });
  if (!results.length) return { title: tidy(text) };

  // Merge every date fragment (e.g. "12pm" … "on Friday" split apart) into one.
  const primary = results[0];
  let date = primary.start.date();
  const known = primary.start;
  const hasTime = results.some((r) => r.start.isCertain("hour"));
  const hasDay = results.some(
    (r) => r.start.isCertain("day") || r.start.isCertain("weekday") || r.start.isCertain("month"),
  );

  if (results.length > 1) {
    const timeResult = results.find((r) => r.start.isCertain("hour"));
    const dayResult = results.find(
      (r) => r.start.isCertain("day") || r.start.isCertain("weekday"),
    );
    if (timeResult && dayResult && timeResult !== dayResult) {
      const d = dayResult.start.date();
      const t = timeResult.start.date();
      date = new Date(d.getFullYear(), d.getMonth(), d.getDate(), t.getHours(), t.getMinutes());
    }
  }

  if (!hasTime && !known.isCertain("minute")) {
    // "on Friday" with no time → a sensible morning time.
    date = new Date(date.getFullYear(), date.getMonth(), date.getDate(), DEFAULT_HOUR, 0);
  }

  // A bare time that already passed today ("at 9am" said at 3pm) means tomorrow.
  if (date.getTime() <= now.getTime() && !hasDay) {
    date = new Date(date.getTime() + 24 * 60 * 60 * 1000);
  }

  let remaining = text;
  // Cut from the end so earlier indexes stay valid.
  for (const r of [...results].sort((a, b) => b.index - a.index)) {
    remaining = remaining.slice(0, r.index) + " " + remaining.slice(r.index + r.text.length);
  }

  const title = tidy(remaining) || tidy(text);
  return {
    title,
    dueAt: date,
    dateText: results.map((r) => r.text).join(" · "),
  };
}
