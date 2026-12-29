import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import text from './locales/en.json';

const $ = (id) => document.getElementById(id);
document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = text[el.dataset.t]; });

async function readLog() {
  const { value } = await Preferences.get({ key: 'log' });
  return value ? JSON.parse(value) : [];
}
async function render() {
  const items = await readLog();
  $('log').replaceChildren(...items.map((line) => {
    const li = document.createElement('li');
    li.textContent = line;
    return li;
  }));
}
let queue = Promise.resolve();
function log(message) {
  queue = queue.then(async () => {
    const items = await readLog();
    items.unshift(`${new Date().toLocaleString()}: ${message}`);
    await Preferences.set({ key: 'log', value: JSON.stringify(items.slice(0, 50)) });
    await render();
  });
  return queue;
}
async function allow() {
  const result = await LocalNotifications.requestPermissions();
  const ok = result.display === 'granted';
  await log(ok ? text.allowed : text.denied);
  return ok;
}
async function schedule(minutes, message) {
  if (!(await allow())) return;
  const base = Math.floor(Date.now() / 1000) % 1000000;
  await LocalNotifications.schedule({
    notifications: minutes.map((m, i) => ({
      id: base * 10 + i,
      title: text.notifTitle,
      body: text.notifBody,
      smallIcon: 'ic_stat_owl',
      isExactNotification: false,
      schedule: { at: new Date(Date.now() + m * 60000), allowWhileIdle: true }
    }))
  });
  await log(message);
}
const run = (action) => () => action().catch((e) => log(`${text.failed}: ${e.message}`));
$('allow').onclick = run(allow);
$('one').onclick = run(() => schedule([1], text.scheduledOne));
// one random time in each 10-minute slot, so they never bunch up
$('three').onclick = run(() => schedule([0, 1, 2].map((i) => i * 10 + 1 + Math.random() * 8), text.scheduledThree));
$('clear').onclick = run(async () => { await Preferences.remove({ key: 'log' }); await render(); });

LocalNotifications.addListener('localNotificationActionPerformed', () => log(text.tapped)).catch(() => {});
render();
