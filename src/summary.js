// Counts for the Summary screen. Pure functions; day overviews are left out because they cover a whole day.
import { dayWindow } from './plan.js';

export const PERIODS = { week: 7, month: 28, all: null };

export function answered(data, habitId, qid, days, now = new Date()) {
  const from = days ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1).getTime() : 0;
  return data.entries
    .filter((e) => e.habitId === habitId && !e.day && Date.parse(e.time) >= from)
    .map((e) => ({ time: new Date(e.time), answer: e.answers.find((a) => a.qid === qid) }))
    .filter((x) => x.answer && x.answer.a !== null);
}

const count = () => ({ yes: 0, total: 0 });
const add = (c, yes) => { c.total += 1; if (yes) c.yes += 1; };

// weekday (Monday first) by four equal parts of the day
export function heatmap(list, settings) {
  const [start, end] = dayWindow(settings);
  const cells = Array.from({ length: 7 }, () => Array.from({ length: 4 }, count));
  const rows = Array.from({ length: 7 }, count);
  const columns = Array.from({ length: 4 }, count);
  const all = count();
  for (const { time, answer } of list) {
    let minutes = time.getHours() * 60 + time.getMinutes();
    let weekday = (time.getDay() + 6) % 7;
    // a day that ends after midnight: the small hours belong to the evening before
    if (end > 1440 && minutes < end - 1440) { minutes += 1440; weekday = (weekday + 6) % 7; }
    const block = Math.min(3, Math.max(0, Math.floor(((minutes - start) * 4) / (end - start))));
    for (const c of [cells[weekday][block], rows[weekday], columns[block], all]) add(c, answer.a === 'Yes');
  }
  return { cells, rows, columns, all };
}

// per option of one follow-up, most Yes first
export function options(list, fid) {
  const found = new Map();
  for (const { answer } of list) {
    for (const option of answer.f.find((f) => f.fid === fid)?.picked ?? []) {
      if (!found.has(option)) found.set(option, count());
      add(found.get(option), answer.a === 'Yes');
    }
  }
  return [...found].map(([name, c]) => ({ name, ...c })).sort((a, b) => b.yes - a.yes || b.total - a.total);
}
