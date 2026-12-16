// The polling schedule: the days and hours in which queues poll on their timers, in this computer's
// time zone. No Herdr imports, so `node --test` can load this file.
//
// Saved in the settings file as { "days": ["mon", ..., "fri"], "start": "08:00", "end": "18:00" }.
// A window starts on each of its days at `start`. An `end` before `start` runs past midnight into the
// next day, and an `end` equal to `start` makes the window the whole day. No schedule: always.

export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]; // Date#getDay order
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first, for the buttons and labels
export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const TIME_STEP = 30; // minutes
export const DEFAULT_SCHEDULE = { days: [1, 2, 3, 4, 5], start: 8 * 60, end: 18 * 60 };

const DAY_MINUTES = 24 * 60;

export function parseTime(text) {
  const m = typeof text === "string" && /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const hours = Number(m[1]), minutes = Number(m[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

// "08:00", for the file.
export const formatTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// "8 AM", "8:30 AM", "12 PM", for people.
export function timeLabel(minutes) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60, hour12 = hours % 12 || 12;
  return `${hour12}${rest ? `:${String(rest).padStart(2, "0")}` : ""} ${hours < 12 ? "AM" : "PM"}`;
}

// null for no schedule, or for one that is not an object. Bad parts fall back to the defaults, and a
// schedule with no valid day keeps none, so it never polls on its timer.
export function parseSchedule(raw) {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const days = Array.isArray(raw.days)
    ? [...new Set(raw.days.map((d) => DAYS.indexOf(String(d).trim().toLowerCase().slice(0, 3))).filter((d) => d >= 0))].sort()
    : DEFAULT_SCHEDULE.days;
  return { days, start: parseTime(raw.start) ?? DEFAULT_SCHEDULE.start, end: parseTime(raw.end) ?? DEFAULT_SCHEDULE.end };
}

export const scheduleToConfig = (s) => (s ? { days: WEEK_ORDER.filter((d) => s.days.includes(d)).map((d) => DAYS[d]), start: formatTime(s.start), end: formatTime(s.end) } : null);

const length = (s) => (s.end > s.start ? s.end - s.start : s.end < s.start ? DAY_MINUTES - s.start + s.end : DAY_MINUTES);

// The window that holds `date`, if any, starts today or, for one that runs past midnight, yesterday.
export function inSchedule(s, date = new Date()) {
  if (!s) return true;
  const now = date.getHours() * 60 + date.getMinutes(), today = date.getDay();
  for (const [day, offset] of [[today, 0], [(today + 6) % 7, DAY_MINUTES]]) {
    if (!s.days.includes(day)) continue;
    const since = now + offset - s.start;
    if (since >= 0 && since < length(s)) return true;
  }
  return false;
}

// The next time a window starts, after `date`; null for no schedule or no days.
export function nextStart(s, date = new Date()) {
  if (!s || !s.days.length) return null;
  for (let i = 0; i <= 7; i++) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + i, Math.floor(s.start / 60), s.start % 60);
    if (d > date && s.days.includes(d.getDay())) return d;
  }
  return null;
}

// "Mon–Fri", "Mon, Wed, Fri", "Every day"
export function daysLabel(days) {
  const ordered = WEEK_ORDER.filter((d) => days.includes(d));
  if (!ordered.length) return "No days";
  if (ordered.length === 7) return "Every day";
  const runs = [];
  for (const d of ordered) {
    const last = runs.at(-1);
    if (last && WEEK_ORDER.indexOf(d) === WEEK_ORDER.indexOf(last.at(-1)) + 1) last.push(d); else runs.push([d]);
  }
  return runs.map((r) => (r.length > 2 ? `${DAY_LABELS[r[0]]}–${DAY_LABELS[r.at(-1)]}` : r.map((d) => DAY_LABELS[d]).join(", "))).join(", ");
}

export function scheduleLabel(s) {
  if (!s) return "Always";
  const hours = s.start === s.end ? "all day" : `${timeLabel(s.start)}–${timeLabel(s.end)}`;
  return `${daysLabel(s.days)}, ${hours}`;
}

// "Mon 8 AM", or "8 AM" for a time later today.
export function startLabel(start, now = new Date()) {
  if (!start) return "never";
  const time = timeLabel(start.getHours() * 60 + start.getMinutes());
  return start.toDateString() === now.toDateString() ? time : `${DAY_LABELS[start.getDay()]} ${time}`;
}

export const stepTime = (minutes, direction) => (minutes + direction * TIME_STEP + DAY_MINUTES) % DAY_MINUTES;

export const toggleDay = (days, day) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort());
