import { SystemBars } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import text from './locales/en.json';
import { load, save, newId } from './store.js';
import { syncReminders } from './reminders.js';
import { at, dateKey, dayWindow } from './plan.js';

let data;
let allowed = true;
const root = document.getElementById('app');
const dark = window.matchMedia('(prefers-color-scheme: dark)');

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el[k] = v;
    else if (k === 'class') el.className = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}
const ICONS = {
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  edit: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M10.3 2h3.4l.5 2.700 1.7.7 2.3-1.6 2.4 2.4-1.6 2.3.7 1.7 2.3.5v3.4l-2.3.5-.7 1.7 1.6 2.3-2.4 2.4-2.3-1.6-1.7.7-.5 2.7h-3.4l-.5-2.7-1.7-.7-2.3 1.6-2.4-2.4 1.6-2.3-.7-1.7-2.3-.5v-3.4l2.3-.5.7-1.7-1.6-2.3 2.4-2.4 2.3 1.6 1.7-.7z"/>'
};
function icon(name, label, href, onclick) {
  const a = onclick
    ? h('button', { type: 'button', class: 'icon', 'aria-label': label, onclick })
    : h('a', { class: 'icon', href, 'aria-label': label });
  a.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return a;
}
// where Back leads: an entry opened from History goes back to History
function parent() {
  const [page, habitId, entryId] = location.hash.slice(2).split('/');
  return page === 'checkin' && entryId ? `#/history/${habitId}` : '#/';
}
const top = (title) => h('header', {}, icon('back', text.back, parent()), h('h1', {}, title));

async function remind() {
  allowed = await syncReminders(data, text).catch(() => true);
  if (!location.hash || location.hash === '#/') render();
}
const chip = (label, on, toggle) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), onclick: (e) => {
  const now = toggle();
  e.currentTarget.setAttribute('aria-pressed', String(now));
} }, label);
const go = (hash) => { location.hash = hash; };
const habitById = (id) => data.habits.find((x) => x.id === id);

function applyTheme() {
  const mode = data.theme === 'system' ? (dark.matches ? 'dark' : 'light') : data.theme;
  document.documentElement.dataset.theme = mode;
  SystemBars.setStyle({ style: mode === 'dark' ? 'DARK' : 'LIGHT' }).catch(() => {});
}

function home() {
  return [
    h('header', {},
      h('img', { src: `owl-${document.documentElement.dataset.theme}.png`, alt: '', width: 48, height: 48, id: 'owl' }),
      h('h1', {}, text.title), icon('settings', text.settings, '#/settings')),
    !allowed && h('p', { class: 'error' }, text.noPermission),
    data.habits.map((habit) => h('section', { class: 'card' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('h2', {}, habit.name),
          h('small', {}, habit.active ? `${text.active} · ${habit.days.every(Boolean) ? text.everyDay : text.someDays}` : text.paused)),
        icon('history', text.history, `#/history/${habit.id}`),
        icon('edit', text.edit, `#/setup/${habit.id}`)),
      habit.active && h('a', { class: 'primary', href: `#/checkin/${habit.id}` }, text.rightNow)))
  ];
}

function setup(habitId) {
  const draft = structuredClone(habitById(habitId));
  const scheduleOf = (x) => JSON.stringify([x.days, x.perDay, x.gap, x.active]);
  const before = scheduleOf(habitById(habitId));
  const box = h('div', { class: 'stack' });
  const error = h('p', { class: 'error', role: 'alert' });
  const field = (label, value, set, props = {}) => h('label', {}, label,
    h('input', { value, ...props, oninput: (e) => set(e.target.value) }));

  function followup(q, f) {
    const input = h('input', { placeholder: text.newOption, 'aria-label': text.newOption });
    const addOption = () => {
      const value = input.value.trim();
      if (value && !f.options.includes(value)) { f.options.push(value); draw(); }
    };
    return h('section', { class: 'card' },
      h('div', { class: 'row' },
        h('input', { class: 'grow strong', value: f.name, 'aria-label': text.followupName, oninput: (e) => { f.name = e.target.value; } }),
        h('button', { type: 'button', class: 'x', 'aria-label': text.remove, onclick: () => { q.followups.splice(q.followups.indexOf(f), 1); draw(); } }, '×')),
      h('div', { class: 'chips' }, f.options.map((option) => h('button', { type: 'button', class: 'chip', 'aria-label': `${text.remove} ${option}`,
        onclick: () => { f.options.splice(f.options.indexOf(option), 1); draw(); } }, `${option} ×`))),
      h('div', { class: 'row' }, input, h('button', { type: 'button', class: 'small', onclick: addOption }, text.add)));
  }
  function draw() {
    box.replaceChildren(...draft.questions.flatMap((q) => [
      h('section', { class: 'question' },
        h('div', { class: 'row' }, h('span', { class: 'grow' }, text.question),
          draft.questions.length > 1 && h('button', { type: 'button', class: 'x', 'aria-label': text.remove,
            onclick: () => { draft.questions.splice(draft.questions.indexOf(q), 1); draw(); } }, '×')),
        h('textarea', { rows: 2, 'aria-label': text.question, oninput: (e) => { q.text = e.target.value; } }, q.text)),
      h('h3', {}, text.followups),
      ...q.followups.map((f) => followup(q, f)),
      h('button', { type: 'button', class: 'small', onclick: () => { q.followups.push({ id: newId(), name: '', options: [] }); draw(); } }, text.addFollowup)
    ]));
  }
  draw();

  const clamp = (v, min, max, fallback) => Math.min(max, Math.max(min, Math.round(Number(v)) || fallback));
  const submit = async () => {
    const texts = [draft.name, ...draft.questions.flatMap((q) => [q.text, ...q.followups.map((f) => f.name)])];
    if (texts.some((t) => !t.trim())) { error.textContent = text.needName; return; }
    draft.perDay = clamp(draft.perDay, 1, 10, 4);
    draft.gap = clamp(draft.gap, 0, 720, 90);
    data.habits[data.habits.findIndex((x) => x.id === habitId)] = draft;
    if (scheduleOf(draft) !== before) data.plan = {};
    await save(data);
    go('#/');
    remind();
  };
  return [
    top(text.edit),
    h('section', { class: 'card' },
      field(text.name, draft.name, (v) => { draft.name = v; }),
      h('span', {}, text.days),
      h('div', { class: 'days' }, draft.days.map((on, i) => {
        const b = chip(text.dayLetters[i], on, () => (draft.days[i] = !draft.days[i]));
        b.setAttribute('aria-label', text.dayNames[i]);
        return b;
      })),
      h('div', { class: 'row' },
        field(text.perDay, draft.perDay, (v) => { draft.perDay = v; }, { type: 'number', min: 1, max: 10 }),
        field(text.gap, draft.gap, (v) => { draft.gap = v; }, { type: 'number', min: 0 })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: draft.active, onchange: (e) => { draft.active = e.target.checked; } }), text.active)),
    box,
    h('button', { type: 'button', class: 'small', onclick: () => { draft.questions.push({ id: newId(), text: '', followups: [] }); draw(); } }, text.addQuestion),
    error,
    h('button', { type: 'button', class: 'primary', onclick: submit }, text.save)
  ];
}

const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

// An entry keeps its own copy of the texts, so editing a habit never changes past answers.
function checkin(habitId, entryId, day) {
  const habit = habitById(habitId);
  const old = data.entries.find((e) => e.id === entryId);
  const dayKey = old?.day ?? day;
  const last = data.entries.filter((e) => e.habitId === habitId).map((e) => e.time).sort().pop();
  const draft = old ? structuredClone(old) : {
    id: newId(), habitId, note: '', ...(day && { day }),
    answers: habit.questions.map((q) => ({ qid: q.id, q: q.text, a: null, f: q.followups.map((f) => ({ fid: f.id, name: f.name, picked: [] })) }))
  };
  const cards = draft.answers.flatMap((answer) => {
    const current = habit.questions.find((q) => q.id === answer.qid);
    const yesNo = [['Yes', text.yes], ['No', text.no]].map(([value, label]) => h('button', {
      type: 'button', class: 'chip wide', 'aria-pressed': String(answer.a === value),
      onclick: (e) => {
        answer.a = answer.a === value ? null : value;
        for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-pressed', 'false');
        e.currentTarget.setAttribute('aria-pressed', String(answer.a === value));
      } }, label));
    return [
      h('section', { class: 'card' }, h('h2', {}, answer.q), h('div', { class: 'row' }, yesNo)),
      ...answer.f.map((f) => {
        const options = current?.followups.find((x) => x.id === f.fid)?.options ?? [];
        return h('section', { class: 'card' }, h('h3', {}, f.name),
          h('div', { class: 'chips' }, [...new Set([...options, ...f.picked])].map((o) => chip(o, f.picked.includes(o), () => {
            const i = f.picked.indexOf(o);
            if (i < 0) f.picked.push(o); else f.picked.splice(i, 1);
            return i < 0;
          }))));
      })
    ];
  });
  const submit = async (e) => {
    e.currentTarget.disabled = true;
    if (old) data.entries[data.entries.indexOf(old)] = draft;
    else {
      // an overview filled in later still belongs to the day it is about
      const late = dayKey && dayKey !== dateKey(new Date());
      data.entries.push({ ...draft, time: new Date(late ? at(dayKey, dayWindow(data.settings)[1]) : Date.now()).toISOString() });
    }
    await save(data);
    go(`#/history/${habitId}`);
  };
  const remove = async () => { if (await removeEntry(old)) go(`#/history/${habitId}`); };
  const sameDay = dayKey && data.entries
    .filter((e) => e.habitId === habitId && !e.day && dateKey(new Date(e.time)) === dayKey)
    .sort((a, b) => a.time.localeCompare(b.time));
  return [
    top(dayKey ? `${habit.name} · ${text.dayOverview}` : habit.name),
    h('small', {}, old ? `${text.editing} ${when(old.time)}`
      : dayKey ? text.wholeDay
        : last ? `${text.sinceLast}. ${text.lastAt}: ${when(last)}` : text.sinceLast),
    sameDay && sameDay.length > 0 && [h('h3', {}, text.today), entryTable(habit, sameDay, false)],
    cards,
    h('section', { class: 'card' }, h('label', {}, text.note,
      h('textarea', { rows: 3, oninput: (e) => { draft.note = e.target.value; } }, draft.note))),
    h('button', { type: 'button', class: 'primary', onclick: submit }, text.save),
    old && h('button', { type: 'button', class: 'small', onclick: remove }, text.deleteEntry)
  ];
}

async function removeEntry(entry) {
  if (!window.confirm(text.confirmDelete)) return false;
  data.entries.splice(data.entries.indexOf(entry), 1);
  await save(data);
  return true;
}

function entryTable(habit, entries, editable) {
  const rows = [];
  let day = '';
  for (const e of entries) {
    const date = new Date(e.day ? at(e.day, 0) : e.time);
    const label = date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    if (label !== day) { day = label; rows.push(h('tr', { class: 'day' }, h('th', { colspan: editable ? 4 : 3 }, label))); }
    const picked = e.answers.flatMap((a) => a.f.flatMap((f) => (f.picked.length
      ? [`${f.picked.every((o) => ['Yes', 'No', 'Not sure'].includes(o)) ? `${f.name} ` : ''}${f.picked.join(', ')}`] : [])));
    const time = e.day ? text.day : new Date(e.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    rows.push(h('tr', {},
      h('td', {}, editable ? h('a', { href: `#/checkin/${habit.id}/${e.id}` }, time) : time),
      h('td', { class: 'strong' }, e.answers.map((a) => (a.a === 'Yes' ? text.yes : a.a === 'No' ? text.no : '–')).join(' / ')),
      h('td', {}, picked.join(' · '), e.note && h('em', {}, e.note)),
      editable && h('td', { class: 'del' }, icon('trash', `${text.delete} ${label} ${time}`, null, async () => { if (await removeEntry(e)) render(); }))));
  }
  return h('table', {}, h('tr', {}, h('th', {}, text.time), h('th', {}, habit.name), h('th', {}, text.answers), editable && h('th', {})), rows);
}

function history(habitId) {
  const habit = habitById(habitId);
  const entries = data.entries.filter((e) => e.habitId === habitId).sort((a, b) => b.time.localeCompare(a.time));
  return [
    top(`${habit.name} · ${text.history}`),
    entries.length ? [entryTable(habit, entries, true), h('small', {}, text.tapTime)] : h('p', {}, text.noEntries)
  ];
}

// the end-of-day notification: one overview per habit and day
function dayOverview(habitId, key) {
  const existing = data.entries.find((e) => e.habitId === habitId && e.day === key);
  return checkin(habitId, existing?.id, key);
}

function settings() {
  const options = [['system', text.themeSystem], ['light', text.themeLight], ['dark', text.themeDark]];
  const s = data.settings;
  const replan = async () => { data.plan = {}; await save(data); remind(); };
  const timeField = (label, key) => h('label', {}, label, h('input', { type: 'time', value: s[key],
    onchange: (e) => { if (e.target.value) { s[key] = e.target.value; replan(); } else e.target.value = s[key]; } }));
  const message = h('input', { placeholder: text.newMessage, 'aria-label': text.newMessage });
  const addMessage = () => { const value = message.value.trim(); if (value) { s.messages.push(value); replan(); render(); } };
  return [
    top(text.settings),
    h('section', { class: 'card' }, h('h2', {}, text.yourDay),
      h('div', { class: 'row' }, timeField(text.start, 'start'), timeField(text.end, 'end')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.dayEnd, onchange: (e) => { s.dayEnd = e.target.checked; replan(); } }), text.dayEnd)),
    h('section', { class: 'card' }, h('h2', {}, text.messages),
      s.messages.map((m, i) => h('div', { class: 'row' }, h('span', { class: 'grow' }, m),
        h('button', { type: 'button', class: 'x', 'aria-label': `${text.remove} ${m}`, onclick: () => { s.messages.splice(i, 1); replan(); render(); } }, '×'))),
      h('div', { class: 'row' }, message, h('button', { type: 'button', class: 'small', onclick: addMessage }, text.add))),
    h('section', { class: 'card' }, h('h2', {}, text.theme),
      h('div', { class: 'chips' }, options.map(([value, label]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(data.theme === value),
        onclick: async () => { data.theme = value; applyTheme(); render(); await save(data); } }, label)))),
    h('small', {}, text.version)
  ];
}

function render() {
  const [page = '', habitId, entryId] = location.hash.slice(2).split('/');
  const screens = { setup, checkin, history, day: dayOverview };
  const screen = page === 'settings' ? settings : screens[page] && habitById(habitId) ? () => screens[page](habitId, entryId) : home;
  root.replaceChildren(...screen().flat(2).filter(Boolean));
  window.scrollTo(0, 0);
}

async function start() {
  data = await load(text);
  applyTheme();
  dark.addEventListener('change', () => { applyTheme(); const owl = document.getElementById('owl'); if (owl) owl.src = `owl-${document.documentElement.dataset.theme}.png`; });
  window.addEventListener('hashchange', render);
  render();
  App.addListener('backButton', () => {
    if (location.hash && location.hash !== '#/') go(parent()); else App.exitApp();
  }).catch(() => {});
  LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
    if (notification.extra?.route) go(notification.extra.route);
  }).catch(() => {});
  // top up the plan and re-arm on every start and return to the app
  App.addListener('resume', remind).catch(() => {});
  remind();
}
start().catch((e) => { root.textContent = `${text.failed}: ${e.message}`; });
