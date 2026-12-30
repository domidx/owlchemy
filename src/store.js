import { Preferences } from '@capacitor/preferences';

const KEY = 'data';
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function initial(text) {
  const d = text.defaults;
  return {
    version: 1,
    theme: 'system',
    habits: [{
      id: newId(), name: d.habit, active: true, days: Array(7).fill(true), perDay: 4, gap: 90,
      questions: [{ id: newId(), text: d.question,
        followups: d.followups.map(([name, options]) => ({ id: newId(), name, options: [...options] })) }]
    }],
    entries: []
  };
}
// adds fields introduced after the data was first saved
function upgrade(data, text) {
  data.settings ??= { start: '07:00', end: '22:00', dayEnd: true, messages: [...text.defaults.messages] };
  data.plan ??= {};
  data.settings.logDays ??= 7;
  data.log ??= [];
  return data;
}
export async function load(text) {
  const { value } = await Preferences.get({ key: KEY });
  if (value) return upgrade(JSON.parse(value), text);
  const data = upgrade(initial(text), text);
  await save(data);
  return data;
}
export const save = (data) => Preferences.set({ key: KEY, value: JSON.stringify(data) });
