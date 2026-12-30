// Past reminders: what was planned, when it arrived, was tapped and was answered.
import { Preferences } from '@capacitor/preferences';
import { dateKey } from './plan.js';

const DAY = 24 * 60 * 60 * 1000;

// keeps what is already due and replaces the future with what is now scheduled
export function updateLog(data, wanted, now = Date.now()) {
  const past = (data.log ?? []).filter((e) => e.planned <= now && e.planned > now - data.settings.logDays * DAY);
  data.log = [...past, ...wanted.map(({ id, kind, habitId, time }) => ({ id, kind, habitId, planned: time }))];
}

// arrival times are written by the Android side (see scripts/prepare-android.sh)
export async function collectDelivered(data) {
  for (const entry of data.log ?? []) {
    if (entry.delivered || entry.planned > Date.now() + DAY) continue;
    const key = `delivered_${entry.id}`;
    const { value } = await Preferences.get({ key });
    if (!value) continue;
    entry.delivered = Number(value);
    await Preferences.remove({ key });
  }
}

export function logText(data, text, now = Date.now()) {
  const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const past = (data.log ?? []).filter((e) => e.planned <= now && e.planned > now - data.settings.logDays * DAY)
    .sort((a, b) => b.planned - a.planned);
  return past.map((e) => {
    const habit = data.habits.find((h) => h.id === e.habitId);
    const name = e.kind === 'morning' ? text.morningRow : `${habit?.name ?? '?'}${e.kind === 'dayEnd' ? ` (${text.dayRow})` : ''}`;
    let answer;
    if (e.kind === 'dayEnd') answer = data.entries.find((x) => x.habitId === e.habitId && x.day === dateKey(new Date(e.planned)));
    if (e.kind === 'checkin') {
      // the first check-in after this reminder and before the next one
      const next = Math.min(now + 1, ...past.filter((x) => x.kind === 'checkin' && x.habitId === e.habitId && x.planned > e.planned).map((x) => x.planned));
      answer = data.entries.filter((x) => x.habitId === e.habitId && !x.day)
        .map((x) => ({ ...x, at: Date.parse(x.time) })).filter((x) => x.at >= e.planned && x.at < next).sort((a, b) => a.at - b.at)[0];
    }
    const parts = [
      new Date(e.planned).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }),
      name,
      `${text.planned} ${clock(e.planned)}`,
      e.delivered ? `${text.arrived} ${clock(e.delivered)} (+${Math.max(0, Math.round((e.delivered - e.planned) / 60000))} min)` : `${text.arrived} -`,
      `${text.tapped} ${e.tapped ? clock(e.tapped) : '-'}`
    ];
    if (e.kind !== 'morning') parts.push(`${text.checkinAt} ${answer ? clock(answer.time) : '-'}`);
    return parts.join(' | ');
  }).join('\n');
}
