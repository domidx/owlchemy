// Pure scheduling logic: which reminders happen when.
export const DAYS_AHEAD = 14;

export const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const minutesOf = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
// minutes past local midnight of a date key; values over 24h roll into the next day
export const at = (key, minutes) => { const [y, mo, d] = key.split('-').map(Number); return new Date(y, mo - 1, d, 0, minutes).getTime(); };

export function dayWindow(settings) {
  const start = minutesOf(settings.start);
  let end = minutesOf(settings.end);
  if (end <= start) end += 24 * 60;
  return [start, end];
}

// n random minutes in [from, to], at least gap apart (n shrinks if they cannot fit)
export function randomTimes(from, to, n, gap, random = Math.random) {
  if (to < from) return [];
  const count = gap > 0 ? Math.min(n, Math.floor((to - from) / gap) + 1) : n;
  const slack = to - from - (count - 1) * gap;
  return Array.from({ length: count }, () => Math.floor(random() * (slack + 1)))
    .sort((a, b) => a - b)
    .map((offset, i) => from + offset + i * gap);
}

// Adds missing days and habits to data.plan and drops old days. Existing times are kept.
export function fillPlan(data, now = new Date(), random = Math.random) {
  const { settings, habits } = data;
  const [start, end] = dayWindow(settings);
  const plan = {};
  // begin with yesterday, so a day that ends after midnight is not lost
  for (let i = -1; i < DAYS_AHEAD; i++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const key = dateKey(date);
    if (i < 0 && !data.plan[key]) continue;
    const weekday = (date.getDay() + 6) % 7;
    const day = data.plan[key] ?? {
      message: settings.messages.length ? settings.messages[Math.floor(random() * settings.messages.length)] : null,
      habits: {}
    };
    for (const habit of habits) {
      if (!habit.active || !habit.days[weekday] || day.habits[habit.id]) continue;
      day.habits[habit.id] = randomTimes(start + 1, end - 15, habit.perDay, habit.gap, random).map((m) => at(key, m));
    }
    plan[key] = day;
  }
  data.plan = plan;
}

// removes one upcoming reminder; it stays removed until the plan is rebuilt
export function removeReminder(data, item) {
  const day = data.plan[item.key];
  if (item.kind === 'morning') day.message = null;
  else if (item.kind === 'dayEnd') day.noEnd = { ...day.noEnd, [item.habitId]: true };
  else day.habits[item.habitId] = day.habits[item.habitId].filter((t) => t !== item.time);
}

// Every notification that should still be pending.
export function upcoming(data, now = Date.now()) {
  const [start, end] = dayWindow(data.settings);
  const list = [];
  const add = (time, slot, item) => {
    // Android ids are 32-bit: minute number plus a slot for notifications in the same minute
    if (time > now) list.push({ ...item, time, id: (Math.floor(time / 60000) % 30000000) * 64 + slot });
  };
  for (const [key, day] of Object.entries(data.plan)) {
    const planned = data.habits.map((habit, i) => ({ habit, i })).filter(({ habit }) => habit.active && day.habits[habit.id]);
    if (!planned.length) continue;
    if (day.message) add(at(key, start), 62, { kind: 'morning', key, message: day.message, route: '#/' });
    for (const { habit, i } of planned) {
      for (const time of day.habits[habit.id]) add(time, i, { kind: 'checkin', key, habitId: habit.id, route: `#/checkin/${habit.id}` });
      if (data.settings.dayEnd && !day.noEnd?.[habit.id]) add(at(key, end), 32 + i, { kind: 'dayEnd', key, habitId: habit.id, route: `#/day/${habit.id}/${key}` });
    }
  }
  return list.sort((a, b) => a.time - b.time);
}
