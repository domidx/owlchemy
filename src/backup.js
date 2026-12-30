// Export and import file format. Pure functions, no phone access.
export const MAX_HABITS = 10;

export function makeBackup(data, ids, now = new Date()) {
  return {
    app: 'owlchemy', format: 1, exported: now.toISOString(), settings: data.settings, theme: data.theme,
    habits: data.habits.filter((h) => ids.includes(h.id))
      .map((habit) => ({ ...habit, entries: data.entries.filter((e) => e.habitId === habit.id) }))
  };
}

const check = (ok) => { if (!ok) throw new Error('invalid backup file'); };
const isText = (v) => typeof v === 'string';
const isId = (v) => isText(v) && /^[\w-]{1,40}$/.test(v);
const isList = (v, ok) => Array.isArray(v) && v.every(ok);
const isTime = (v) => isText(v) && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export function parseBackup(json) {
  const file = JSON.parse(json);
  check(file?.app === 'owlchemy' && file.format === 1);
  check(isList(file.habits, (h) => h && isId(h.id) && isText(h.name) && typeof h.active === 'boolean'
    && isList(h.days, (d) => typeof d === 'boolean') && h.days.length === 7
    && Number.isInteger(h.perDay) && h.perDay >= 0 && h.perDay <= 10
    && Number.isInteger(h.gap) && h.gap >= 0 && h.gap <= 720
    && isList(h.questions, (q) => q && isId(q.id) && isText(q.text)
      && isList(q.followups, (f) => f && isId(f.id) && isText(f.name) && isList(f.options, isText)))
    && isList(h.entries, (e) => e && isId(e.id) && !Number.isNaN(Date.parse(e.time)) && isText(e.note)
      && (e.day === undefined || (isText(e.day) && /^\d{4}-\d\d-\d\d$/.test(e.day)))
      && isList(e.answers, (a) => a && isText(a.q) && [null, 'Yes', 'No'].includes(a.a)
        && isList(a.f, (f) => f && isText(f.name) && isList(f.picked, isText))))));
  const s = file.settings;
  check(s && isTime(s.start) && isTime(s.end) && typeof s.dayEnd === 'boolean' && isList(s.messages, isText)
    && Number.isInteger(s.logDays) && s.logDays >= 1 && s.logDays <= 90);
  check(['system', 'light', 'dark'].includes(file.theme));
  return file;
}

// the habit on this phone that an imported one would collide with
export const findExisting = (data, incoming) => data.habits.find((h) => h.id === incoming.id)
  ?? data.habits.find((h) => h.name.trim().toLowerCase() === incoming.name.trim().toLowerCase());

// choices: [{ id, mode }] with mode 'merge', 'both' or 'replace' (used when the habit already exists)
export function applyImport(data, file, choices, withSettings, newId) {
  let skipped = 0;
  for (const { id, mode } of choices) {
    const { entries, ...incoming } = structuredClone(file.habits.find((h) => h.id === id));
    const existing = findExisting(data, incoming);
    let target;
    if (existing && mode === 'merge') {
      target = existing.id;
    } else if (existing && mode === 'replace') {
      target = existing.id;
      data.habits[data.habits.indexOf(existing)] = { ...incoming, id: target };
      data.entries = data.entries.filter((e) => e.habitId !== target);
    } else {
      if (data.habits.length >= MAX_HABITS) { skipped += 1; continue; }
      target = data.habits.some((h) => h.id === incoming.id) ? newId() : incoming.id;
      data.habits.push({ ...incoming, id: target, name: existing ? `${incoming.name} (2)` : incoming.name });
    }
    const known = new Set(data.entries.map((e) => e.id));
    for (const entry of structuredClone(entries)) {
      // merging never duplicates an entry; a second copy of a habit needs its own ids
      if (mode === 'merge' && existing && known.has(entry.id)) continue;
      data.entries.push({ ...entry, id: known.has(entry.id) ? newId() : entry.id, habitId: target });
    }
  }
  if (withSettings) {
    data.settings = structuredClone(file.settings);
    data.theme = file.theme;
  }
  data.plan = {};
  return skipped;
}
