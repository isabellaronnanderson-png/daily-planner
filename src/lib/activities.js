import { weekRange } from './todayTabs';

// Activities: things you'd like to do a few times a week or month ("Cinema 2 a
// month"). Each has a target and a list of dates it was done; the count simply
// follows the calendar (Monday–Sunday weeks, calendar months), so there's
// nothing to reset.

const WORDS = { once: 1, twice: 2, thrice: 3 };

// Reads a target off the end of what you typed, the way you'd write it in a
// notebook: "Cinema 2 a month", "Gym 3/week", "Museum once a month", "Swim x2 per week".
// Returns the name without the target; target/per are null when none was typed.
export function parseActivity(text) {
  const re = /[\s,–-]*\(?\s*(?:(\d+)\s*(?:x|×|times?)?|x\s*(\d+)|(once|twice|thrice))\s*(?:a|an|per|\/|each|every)?\s*(week|wk|month|mo)\)?\s*$/i;
  const m = text.match(re);
  if (!m) return { name: text.trim(), target: null, per: null };
  const n = m[1] ? Number(m[1]) : m[2] ? Number(m[2]) : WORDS[m[3].toLowerCase()];
  const per = /^(week|wk)$/i.test(m[4]) ? 'week' : 'month';
  const name = text.slice(0, m.index).trim();
  if (!name || !(n >= 1)) return { name: text.trim(), target: null, per: null };
  return { name, target: Math.min(n, 31), per };
}

// [start, end) of the current week (Mon–Sun) or month.
export function periodRange(per, now = new Date()) {
  if (per === 'week') {
    const { start } = weekRange(now.toISOString());
    return { start, end: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7) };
  }
  return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: new Date(now.getFullYear(), now.getMonth() + 1, 1) };
}

export function logsInPeriod(activity, now = new Date()) {
  const { start, end } = periodRange(activity.per, now);
  return (activity.logs || []).filter((iso) => {
    const t = new Date(iso);
    return t >= start && t < end;
  });
}

export const countInPeriod = (activity, now = new Date()) => logsInPeriod(activity, now).length;

// Activities that haven't reached their target yet this week/month.
export const stillToDo = (activities, now = new Date()) => activities.filter((a) => countInPeriod(a, now) < a.target);
