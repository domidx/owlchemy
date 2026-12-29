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
export async function load(text) {
  const { value } = await Preferences.get({ key: KEY });
  if (value) return JSON.parse(value);
  const data = initial(text);
  await save(data);
  return data;
}
export const save = (data) => Preferences.set({ key: KEY, value: JSON.stringify(data) });
