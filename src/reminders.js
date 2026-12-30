import { LocalNotifications } from '@capacitor/local-notifications';
import { fillPlan, upcoming } from './plan.js';
import { save } from './store.js';
import { updateLog, collectDelivered } from './log.js';

let queue = Promise.resolve();

// Brings the phone's pending notifications in line with the plan. Returns false if not allowed.
export function syncReminders(data, text) {
  queue = queue.catch(() => {}).then(async () => {
    fillPlan(data);
    await save(data);
    let permission = await LocalNotifications.checkPermissions();
    // ask only if never asked, so returning to the app cannot loop on the dialog
    if (permission.display === 'prompt') permission = await LocalNotifications.requestPermissions();
    if (permission.display !== 'granted') return false;
    // Android allows about 500 alarms per app; later ones are added on a following start
    const wanted = upcoming(data).slice(0, 450);
    const active = data.habits.filter((x) => x.active);
    const label = (n) => (active.length > 1 ? ` · ${data.habits.find((x) => x.id === n.habitId)?.name}` : '');
    await collectDelivered(data);
    updateLog(data, wanted);
    await save(data);
    const ids = new Set(wanted.map((n) => n.id));
    const pending = (await LocalNotifications.getPending()).notifications;
    const stale = pending
      // a reminder that is due but delayed by Android is left to arrive
      .filter((n) => !ids.has(n.id) && !(new Date(n.schedule?.at).getTime() <= Date.now())).map(({ id }) => ({ id }));
    if (stale.length) await LocalNotifications.cancel({ notifications: stale });
    if (wanted.length) {
      await LocalNotifications.schedule({
        notifications: wanted.map((n) => ({
          id: n.id,
          title: n.kind === 'morning' ? text.title : text.notifTitle,
          body: n.kind === 'morning' ? n.message : `${n.kind === 'dayEnd' ? text.notifDay : text.notifBody}${label(n)}`,
          smallIcon: 'ic_stat_owl',
          isExactNotification: false,
          schedule: { at: new Date(n.time), allowWhileIdle: true },
          extra: { route: n.route }
        }))
      });
    }
    return true;
  });
  return queue;
}
