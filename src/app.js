import { SystemBars } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import Sortable from 'sortablejs';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { PERIODS, answered, heatmap, options } from './summary.js';
import { makeBackup, parseBackup, findExisting, applyImport, MAX_HABITS } from './backup.js';
import text from './locales/en.json';
import { load, save, newId } from './store.js';
import { syncReminders } from './reminders.js';
import { collectDelivered, logText } from './log.js';
import { isNewer, latestVersion, releasesPage } from './update.js';
import { at, dateKey, dayWindow, fillPlan, upcoming, removeReminder } from './plan.js';

let data;
let allowed = true;
// set only after both confirmations; cleared when the schedule screen is left
let peek = false;
// a newer released version, once a check has found one
let update = null;
// which days are open in History; kept while an entry from that list is being edited
let historyView = null;

// drag and drop within one list
function sortable(el, list, draw, options) {
  Sortable.create(el, { animation: 150, forceFallback: true, fallbackTolerance: 4, ...options,
    onEnd: ({ oldDraggableIndex: from, newDraggableIndex: to }) => {
      if (from === to) return;
      list.splice(to, 0, ...list.splice(from, 1));
      setTimeout(draw);
    } });
}
const handle = (cls) => h('span', { class: `handle ${cls}`, title: text.drag, 'aria-label': text.drag }, '⠿');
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
  plus: '<path d="M12 5v14M5 12h14"/>',
  expand: '<path d="M7 9l5-5 5 5M7 15l5 5 5-5"/>',
  collapse: '<path d="M7 4l5 5 5-5M7 20l5-5 5 5"/>',
  save: '<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 3v5h7V3M7 21v-7h10v7"/>',
  summary: '<path d="M5 20v-8M12 20V4M19 20v-11"/>',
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
  if (['schedule', 'log', 'export', 'import'].includes(page)) return '#/settings';
  return page === 'checkin' && entryId ? `#/history/${habitId}` : '#/';
}
const top = (title, ...actions) => h('header', {}, icon('back', text.back, parent()), h('h1', {}, title), actions);

async function remind() {
  allowed = await syncReminders(data, text).catch(() => true);
  // only redraw home: other screens may hold unsaved input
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
      h('h1', {}, text.title),
      data.habits.length < MAX_HABITS && icon('plus', text.newHabit, '#/setup/new'),
      icon('settings', text.settings, '#/settings')),
    !allowed && h('p', { class: 'error' }, text.noPermission),
    update && h('section', { class: 'card' }, newVersion()),
    data.habits.map((habit) => h('section', { class: 'card' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('h2', {}, habit.name),
          h('small', {}, habit.active ? `${text.active} · ${habit.days.every(Boolean) ? text.everyDay : text.someDays}` : text.paused)),
        icon('summary', text.summary, `#/summary/${habit.id}`),
        icon('history', text.history, `#/history/${habit.id}`),
        icon('edit', text.edit, `#/setup/${habit.id}`)),
      habit.active && h('a', { class: 'primary', href: `#/checkin/${habit.id}` }, text.rightNow)))
  ];
}

function setup(habitId) {
  const isNew = habitId === 'new';
  const draft = isNew
    ? { id: newId(), name: '', active: true, days: Array(7).fill(true), perDay: 3, gap: 90, questions: [{ id: newId(), text: '', followups: [] }] }
    : structuredClone(habitById(habitId));
  const scheduleOf = (x) => JSON.stringify([x.days, x.perDay, x.gap, x.active]);
  const before = scheduleOf(draft);
  // forget this habit's planned times only, so other habits keep theirs
  const unplan = () => Object.values(data.plan).forEach((day) => { delete day.habits[draft.id]; delete day.noEnd?.[draft.id]; });
  const removeHabit = async () => {
    if (!window.confirm(text.confirmDeleteHabit)) return;
    unplan();
    data.habits = data.habits.filter((x) => x.id !== draft.id);
    data.entries = data.entries.filter((e) => e.habitId !== draft.id);
    data.log = data.log.filter((e) => e.habitId !== draft.id);
    await save(data);
    go('#/');
    remind();
  };
  const box = h('div', { class: 'stack' });
  const error = h('p', { class: 'error', role: 'alert' });
  const field = (label, value, set, props = {}) => h('label', {}, label,
    h('input', { value, ...props, oninput: (e) => set(e.target.value) }));

  const collapsed = new Set();
  function followup(q, f) {
    const input = h('input', { placeholder: text.newOption, 'aria-label': text.newOption });
    const addOption = () => {
      const value = input.value.trim();
      if (value && !f.options.includes(value)) { f.options.push(value); draw(); }
    };
    const chips = h('div', { class: 'chips' }, f.options.map((option) => h('span', { class: 'chip option' }, option,
      h('button', { type: 'button', class: 'drop', 'aria-label': `${text.remove} ${option}`,
        onclick: () => { f.options.splice(f.options.indexOf(option), 1); draw(); } }, '×'))));
    sortable(chips, f.options, draw, { draggable: '.option', filter: '.drop', preventOnFilter: false, delay: 200, delayOnTouchOnly: true });
    return h('section', { class: 'card followup' },
      h('div', { class: 'row' }, handle('drag-f'),
        h('input', { class: 'grow strong', value: f.name, 'aria-label': text.followupName, oninput: (e) => { f.name = e.target.value; } }),
        h('button', { type: 'button', class: 'x', 'aria-label': text.remove, onclick: () => { q.followups.splice(q.followups.indexOf(f), 1); draw(); } }, '×')),
      chips,
      h('div', { class: 'row' }, input, h('button', { type: 'button', class: 'small', onclick: addOption }, text.add)));
  }
  function group(q) {
    const open = !collapsed.has(q.id);
    const title = h('span', { class: 'grow qtitle' }, open ? text.question : q.text || text.question);
    const followups = h('div', { class: 'stack' }, q.followups.map((f) => followup(q, f)));
    sortable(followups, q.followups, draw, { draggable: '.followup', handle: '.drag-f' });
    return h('div', { class: 'group' },
      h('div', { class: 'question' },
        h('div', { class: 'row' }, handle('drag-q'), title,
          h('button', { type: 'button', class: 'x chevron', 'aria-label': text.collapse, 'aria-expanded': String(open),
            onclick: () => { if (open) collapsed.add(q.id); else collapsed.delete(q.id); draw(); } }, open ? '▾' : '▸'),
          draft.questions.length > 1 && h('button', { type: 'button', class: 'x', 'aria-label': text.remove,
            onclick: () => { draft.questions.splice(draft.questions.indexOf(q), 1); draw(); } }, '×')),
        open ? h('textarea', { rows: 2, 'aria-label': text.question, oninput: (e) => { q.text = e.target.value; } }, q.text)
          : h('small', {}, `${text.followupCount}: ${q.followups.length}`)),
      open && h('div', { class: 'body' }, h('h3', {}, text.followups), followups,
        h('button', { type: 'button', class: 'small', onclick: () => { q.followups.push({ id: newId(), name: '', options: [] }); draw(); } }, text.addFollowup)));
  }
  function draw() {
    box.replaceChildren(...draft.questions.map(group));
  }
  draw();
  sortable(box, draft.questions, draw, { draggable: '.group', handle: '.drag-q' });

  // an empty field falls back to the default, but 0 is a real value
  const clamp = (v, min, max, fallback) => Math.min(max, Math.max(min, String(v).trim() === '' || Number.isNaN(Number(v)) ? fallback : Math.round(Number(v))));
  const submit = async () => {
    const texts = [draft.name, ...draft.questions.flatMap((q) => [q.text, ...q.followups.map((f) => f.name)])];
    if (texts.some((t) => !t.trim())) { collapsed.clear(); draw(); error.textContent = text.needName; return; }
    draft.perDay = clamp(draft.perDay, 0, 10, 4);
    draft.gap = clamp(draft.gap, 0, 720, 90);
    if (isNew) data.habits.push(draft);
    else {
      data.habits[data.habits.findIndex((x) => x.id === habitId)] = draft;
      if (scheduleOf(draft) !== before) unplan();
    }
    await save(data);
    go('#/');
    remind();
  };
  return [
    h('div', { class: 'bar-top' },
      top(isNew ? text.newHabitTitle : text.edit,
        !isNew && icon('trash', text.deleteHabit, null, removeHabit),
        icon('save', text.save, null, submit)),
      error),
    h('section', { class: 'card' },
      field(text.name, draft.name, (v) => { draft.name = v; }),
      h('span', {}, text.days),
      h('div', { class: 'days' }, draft.days.map((on, i) => {
        const b = chip(text.dayLetters[i], on, () => (draft.days[i] = !draft.days[i]));
        b.setAttribute('aria-label', text.dayNames[i]);
        return b;
      })),
      h('div', { class: 'row' },
        field(text.perDay, draft.perDay, (v) => { draft.perDay = v; }, { type: 'number', min: 0, max: 10 }),
        field(text.gap, draft.gap, (v) => { draft.gap = v; }, { type: 'number', min: 0 })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: draft.active, onchange: (e) => { draft.active = e.target.checked; } }), text.active)),
    h('small', {}, text.dragHint),
    box,
    h('button', { type: 'button', class: 'small', onclick: () => { draft.questions.push({ id: newId(), text: '', followups: [] }); draw(); } }, text.addQuestion),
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
    h('div', { class: 'bar-top' },
      top(dayKey ? `${habit.name} · ${text.dayOverview}` : habit.name,
        old && icon('trash', text.deleteEntry, null, remove),
        icon('save', text.save, null, submit))),
    h('small', {}, old ? `${text.editing} ${when(old.time)}`
      : dayKey ? text.wholeDay
        : last ? `${text.sinceLast}. ${text.lastAt}: ${when(last)}` : text.sinceLast),
    sameDay && sameDay.length > 0 && [h('h3', {}, text.today), entryTable(habit, sameDay)],
    cards,
    h('section', { class: 'card' }, h('label', {}, text.note,
      h('textarea', { rows: 3, oninput: (e) => { draft.note = e.target.value; } }, draft.note)))
  ];
}

async function removeEntry(entry) {
  if (!window.confirm(text.confirmDelete)) return false;
  data.entries.splice(data.entries.indexOf(entry), 1);
  await save(data);
  return true;
}

// "Fri 1 Jan 2027"
const dayTitle = (key) => {
  const date = new Date(at(key, 12 * 60));
  const name = (options) => date.toLocaleDateString([], options);
  return `${name({ weekday: 'short' })} ${date.getDate()} ${name({ month: 'short' })} ${date.getFullYear()}`;
};

// entries by calendar day, keeping their order; a day overview belongs to the day it is about
function byDay(entries) {
  const days = new Map();
  for (const e of entries) {
    const key = e.day ?? dateKey(new Date(e.time));
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(e);
  }
  return days;
}

// Yes and No per question, in the habit's order; day overviews are not counted
function dayCounts(habit, entries) {
  const count = (value) => habit.questions.map((q) => entries
    .filter((e) => !e.day && e.answers.some((a) => a.qid === q.id && a.a === value)).length).join(' / ');
  return [['Yes', text.yes], ['No', text.no]].map(([value, label]) => h('span', {}, `${label}: `, h('b', {}, count(value))));
}

// onDelete makes the table editable
function entryRows(habit, entries, onDelete) {
  return entries.map((e) => {
    const picked = e.answers.flatMap((a) => a.f.flatMap((f) => (f.picked.length
      ? [`${f.picked.every((o) => ['Yes', 'No', 'Not sure'].includes(o)) ? `${f.name} ` : ''}${f.picked.join(', ')}`] : [])));
    const time = e.day ? text.day : new Date(e.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return h('tr', {},
      h('td', {}, onDelete ? h('a', { href: `#/checkin/${habit.id}/${e.id}` }, time) : time),
      h('td', { class: 'strong' }, e.answers.map((a) => (a.a === 'Yes' ? text.yes : a.a === 'No' ? text.no : '–')).join(' / ')),
      h('td', {}, picked.join(' · '), e.note && h('em', {}, e.note)),
      onDelete && h('td', { class: 'del' }, icon('trash', `${text.delete} ${dayTitle(e.day ?? dateKey(new Date(e.time)))} ${time}`, null,
        async () => { if (await removeEntry(e)) onDelete(); })));
  });
}

const tableHead = (habit, editable) => h('tr', {}, h('th', {}, text.time), h('th', {}, habit.name), h('th', {}, text.answers), editable && h('th', {}));

const entryTable = (habit, entries) => h('table', {}, tableHead(habit, false), entryRows(habit, entries));

function history(habitId) {
  const habit = habitById(habitId);
  if (historyView?.habitId !== habitId) historyView = { habitId, open: new Set([dateKey(new Date())]) };
  const { open } = historyView;
  const box = h('div', { class: 'stack' });
  const bar = h('div', { class: 'bar-top' });
  function draw() {
    const days = byDay(data.entries.filter((e) => e.habitId === habitId).sort((a, b) => b.time.localeCompare(a.time)));
    const keys = [...days.keys()].sort().reverse();
    const allOpen = keys.every((k) => open.has(k));
    bar.replaceChildren(top(`${habit.name} · ${text.history}`, keys.length > 0 && icon(allOpen ? 'collapse' : 'expand',
      allOpen ? text.collapseAll : text.expandAll, null, () => { keys.forEach((k) => (allOpen ? open.delete(k) : open.add(k))); draw(); })));
    const rows = keys.flatMap((key) => {
      const isOpen = open.has(key);
      const head = h('tr', { class: 'day' }, h('th', { colspan: 4 },
        h('button', { type: 'button', 'aria-expanded': String(isOpen), onclick: () => {
          if (isOpen) open.delete(key); else open.add(key);
          draw();
        } },
        h('span', { class: 'sign', 'aria-hidden': 'true' }, isOpen ? '−' : '+'),
        h('span', { class: 'date' }, dayTitle(key)),
        h('span', { class: `counts${habit.questions.length > 1 ? ' stacked' : ''}` }, dayCounts(habit, days.get(key))))));
      return [head, ...(isOpen ? entryRows(habit, days.get(key), draw) : [])];
    });
    box.replaceChildren(...(keys.length
      ? [h('table', {}, tableHead(habit, true), rows), h('small', {}, text.tapTime)]
      : [h('p', {}, text.noEntries)]));
  }
  draw();
  return [bar, box];
}

function summary(habitId) {
  const habit = habitById(habitId);
  let question = habit.questions[0];
  let period = 'month';
  let followup = null;
  const box = h('div', { class: 'stack' });
  const pick = (label, on, onclick) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), onclick }, label);
  const ratio = (c) => `${c.yes}/${c.total}`;
  // five shades by share of Yes; too few answers stay uncoloured
  const cell = (c) => h('td', { class: c.total < 3 ? 'few' : `level${Math.ceil((c.yes / c.total) * 4)}` }, c.total ? ratio(c) : '–');
  const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;

  function followups(list, all) {
    if (!question.followups.length) return null;
    const current = question.followups.find((f) => f.id === followup) ?? question.followups[0];
    const items = options(list, current.id);
    const max = Math.max(1, ...items.map((x) => x.total));
    const bar = (cls, n) => {
      const el = h('span', { class: cls });
      el.style.width = `${(n / max) * 100}%`;
      return el;
    };
    return h('section', { class: 'card' }, h('h2', {}, text.followups),
      h('div', { class: 'chips' }, question.followups.map((f) => pick(f.name, f === current, () => { followup = f.id; draw(); }))),
      h('small', { class: 'legend' }, h('i', { class: 'yes' }), text.yes, h('i', { class: 'no' }), text.no,
        h('span', {}, `${text.allCheckins} ${all.yes} ${text.of} ${all.total}`)),
      items.length
        ? items.map((x) => h('div', { class: 'barrow' }, h('span', {}, x.name),
          h('span', { class: 'bar', role: 'img', 'aria-label': `${x.name}: ${x.yes} ${text.yes}, ${x.total - x.yes} ${text.no}` },
            bar('yes', x.yes), bar('no', x.total - x.yes)),
          h('span', {}, `${x.yes} ${text.of} ${x.total}`)))
        : h('p', {}, text.noPicks),
      h('small', {}, text.together));
  }
  function draw() {
    const list = answered(data, habitId, question.id, PERIODS[period]);
    const map = heatmap(list, data.settings);
    const [start, end] = dayWindow(data.settings);
    const table = h('table', { class: 'heat' },
      h('tr', {}, h('td', {}), [...text.blocks, text.total].map((b) => h('th', {}, b))),
      map.cells.map((row, i) => h('tr', {}, h('th', {}, text.weekdays[i]), row.map(cell), h('td', { class: 'strong' }, ratio(map.rows[i])))),
      h('tr', {}, h('th', {}, text.total), map.columns.map((c) => h('td', { class: 'strong' }, ratio(c))), h('td', { class: 'strong' }, ratio(map.all))));
    const bounds = [0, 1, 2, 3, 4].map((i) => clock(start + ((end - start) * i) / 4)).join(' · ');
    box.replaceChildren(...[
      h('div', { class: 'chips' }, Object.keys(PERIODS).map((k) => pick(text.periods[k], k === period, () => { period = k; draw(); }))),
      list.length === 0
        ? h('p', {}, text.noAnswers)
        : h('section', { class: 'card' }, h('h2', {}, text.whenYes), h('small', {}, text.heatHint), table, h('small', {}, `${text.blockNote} ${bounds}`)),
      list.length > 0 && followups(list, map.all)
    ].filter(Boolean));
  }
  draw();
  const select = h('select', { onchange: (e) => { question = habit.questions.find((q) => q.id === e.target.value); followup = null; draw(); } },
    habit.questions.map((q) => h('option', { value: q.id }, q.text)));
  return [top(`${habit.name} · ${text.summary}`), h('label', {}, text.questionLabel, select), box];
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
    h('section', { class: 'card' }, h('h2', {}, text.reminders),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'small', onclick: () => {
          if (!window.confirm(text.sure) || !window.confirm(text.reallySure)) return;
          peek = true;
          go('#/schedule');
        } }, text.scheduleButton),
        h('button', { type: 'button', class: 'small', onclick: () => go('#/log') }, text.pastButton))),
    h('section', { class: 'card' }, h('h2', {}, text.data),
      h('div', { class: 'row' },
        h('a', { class: 'small link', href: '#/export' }, text.export),
        h('a', { class: 'small link', href: '#/import' }, text.import))),
    h('section', { class: 'card' }, h('h2', {}, text.about),
      h('p', {}, `${text.version} ${__VERSION__}`),
      __REPO_URL__ && [...updateCheck(), h('a', { href: __REPO_URL__ }, text.repository)])
  ];
}

const newVersion = () => h('p', { class: 'update' }, `${text.newVersion} ${update}. `,
  h('a', { href: releasesPage(__REPO_URL__) }, text.download));

async function checkForUpdate() {
  const version = await latestVersion(__REPO_URL__);
  update = isNewer(version, __VERSION__) ? version : null;
}

function updateCheck() {
  const status = h('div', { role: 'status' }, update && newVersion());
  const check = async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    status.replaceChildren(text.checking);
    try {
      await checkForUpdate();
      status.replaceChildren(update ? newVersion() : text.upToDate);
    } catch {
      status.replaceChildren(navigator.onLine ? text.checkFailed : text.offline);
    }
    button.disabled = false;
  };
  return [h('button', { type: 'button', class: 'small', onclick: check }, text.checkUpdate), status];
}

const checkbox = (label, checked, onchange) => h('label', { class: 'check' },
  h('input', { type: 'checkbox', checked, onchange: (e) => onchange(e.target.checked) }), label);

function exportScreen() {
  const chosen = new Set(data.habits.map((x) => x.id));
  const list = h('section', { class: 'card' });
  const status = h('p', { role: 'status' });
  const draw = () => list.replaceChildren(
    checkbox(text.selectAll, chosen.size === data.habits.length, (on) => { data.habits.forEach((x) => (on ? chosen.add(x.id) : chosen.delete(x.id))); draw(); }),
    ...data.habits.map((x) => checkbox(x.name, chosen.has(x.id), (on) => { if (on) chosen.add(x.id); else chosen.delete(x.id); draw(); })));
  draw();
  const file = () => {
    const pad = (n) => String(n).padStart(2, '0');
    const d = new Date();
    return { path: `owlchemy-${dateKey(d)}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.json`,
      data: JSON.stringify(makeBackup(data, [...chosen]), null, 1), encoding: Encoding.UTF8 };
  };
  const toDocuments = async () => {
    if (!chosen.size) { status.textContent = text.nothing; return; }
    const f = file();
    try {
      await Filesystem.writeFile({ ...f, directory: Directory.Documents });
      status.textContent = `${text.savedTo} ${f.path}`;
    } catch { status.textContent = text.saveFailed; }
  };
  const share = async () => {
    if (!chosen.size) { status.textContent = text.nothing; return; }
    try {
      const { uri } = await Filesystem.writeFile({ ...file(), directory: Directory.Cache });
      await Share.share({ files: [uri] });
    } catch (e) { if (!/cancel/i.test(e.message)) status.textContent = `${text.failed}: ${e.message}`; }
  };
  return [
    top(text.export), list,
    h('button', { type: 'button', class: 'primary', onclick: toDocuments }, text.save2docs),
    h('button', { type: 'button', class: 'small', onclick: share }, text.share),
    status
  ];
}

function importScreen() {
  const box = h('div', { class: 'stack' });
  const status = h('p', { role: 'status' });
  function show(file) {
    // a habit without history here is most likely the untouched starter, so replacing it is the safer default
    const choices = file.habits.map((x) => {
      const existing = findExisting(data, x);
      return { id: x.id, name: x.name, count: x.entries.length, on: true, existing,
        mode: existing && data.entries.some((e) => e.habitId === existing.id) ? 'merge' : 'replace' };
    });
    let withSettings = data.entries.length === 0;
    const draw = () => box.replaceChildren(
      h('section', { class: 'card' },
        checkbox(text.selectAll, choices.every((c) => c.on), (on) => { choices.forEach((c) => { c.on = on; }); draw(); })),
      ...choices.map((c) => h('section', { class: 'card' },
        checkbox(`${c.name} (${c.count})`, c.on, (on) => { c.on = on; draw(); }),
        c.existing && [h('small', {}, text.exists), h('div', { class: 'chips' }, ['merge', 'both', 'replace'].map((mode) =>
          h('button', { type: 'button', class: 'chip', 'aria-pressed': String(c.mode === mode), onclick: () => { c.mode = mode; draw(); } }, text[mode])))]
          .reduce((frag, el) => { frag.append(el); return frag; }, h('div', { class: 'stack' })))),
      h('section', { class: 'card' }, checkbox(text.withSettings, withSettings, (on) => { withSettings = on; })),
      h('button', { type: 'button', class: 'primary', onclick: async (e) => {
        const picked = choices.filter((c) => c.on);
        if (!picked.length && !withSettings) { status.textContent = text.nothing; return; }
        e.currentTarget.disabled = true;
        const skipped = applyImport(data, file, picked, withSettings, newId);
        await save(data);
        applyTheme();
        box.replaceChildren(h('a', { class: 'primary', href: '#/' }, text.back));
        status.textContent = skipped ? `${text.imported} ${text.skipped}` : text.imported;
        remind();
      } }, text.importSelected));
    draw();
  }
  const input = h('input', { type: 'file', accept: '.json,application/json', onchange: async (e) => {
    status.textContent = '';
    box.replaceChildren();
    try { show(parseBackup(await e.target.files[0].text())); } catch { status.textContent = text.badFile; }
  } });
  return [top(text.import), h('label', {}, text.chooseFile, input), box, status];
}

function schedule() {
  let filter = '';
  let shown = 1;
  const result = h('div', { class: 'stack' });
  fillPlan(data);
  function draw() {
    if (!filter || filter === 'none') { result.replaceChildren(); return; }
    const all = upcoming(data).filter((n) => filter === 'all' || n.habitId === filter);
    const today = dateKey(new Date());
    const later = [...new Set(all.map((n) => dateKey(new Date(n.time))).filter((k) => k !== today))];
    const keys = [today, ...later.slice(0, shown - 1)];
    const rows = all.filter((n) => keys.includes(dateKey(new Date(n.time)))).map((n) => {
      const name = n.kind === 'morning' ? text.morningRow
        : `${habitById(n.habitId).name}${n.kind === 'dayEnd' ? ` (${text.dayRow})` : ''}`;
      const time = new Date(n.time).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      return h('tr', {}, h('td', {}, name), h('td', {}, time),
        h('td', { class: 'del' }, icon('trash', `${text.delete} ${name} ${time}`, null, async () => {
          if (!window.confirm(text.confirmReminder)) return;
          removeReminder(data, n);
          await save(data);
          draw();
          remind();
        })));
    });
    result.replaceChildren(...[
      !all.some((n) => dateKey(new Date(n.time)) === today) && h('p', {}, text.noneToday),
      rows.length > 0 && h('table', {}, h('tr', {}, h('th', {}, text.habitName), h('th', {}, text.dateTime), h('th', {})), rows),
      shown - 1 < later.length
        ? h('button', { type: 'button', class: 'small', onclick: () => { shown += 1; draw(); } }, text.showMore)
        : h('small', {}, text.noMore)
    ].filter(Boolean));
  }
  const select = h('select', { 'aria-label': text.schedule, onchange: (e) => { filter = e.target.value; shown = 1; draw(); } },
    h('option', { value: '', disabled: true, selected: true }, text.choose),
    h('option', { value: 'none' }, text.none),
    h('option', { value: 'all' }, text.all),
    data.habits.map((x) => h('option', { value: x.id }, x.name)));
  return [top(text.schedule), select, result];
}

function reminderLog() {
  const box = h('textarea', { rows: 16, readonly: true, class: 'log', 'aria-label': text.logTitle });
  const done = h('small', { role: 'status' });
  const fill = () => { box.value = logText(data, text) || text.logEmpty; };
  fill();
  collectDelivered(data).then(async () => { await save(data); fill(); }).catch(() => {});
  const copy = async () => {
    box.select();
    try { await navigator.clipboard.writeText(box.value); } catch { document.execCommand('copy'); }
    done.textContent = text.copied;
  };
  return [
    top(text.logTitle),
    h('label', {}, text.logDays, h('input', { type: 'number', min: 1, max: 90, value: data.settings.logDays, onchange: async (e) => {
      data.settings.logDays = Math.min(90, Math.max(1, Math.round(Number(e.target.value)) || 7));
      e.target.value = data.settings.logDays;
      fill();
      await save(data);
    } })),
    box,
    h('button', { type: 'button', class: 'primary', onclick: copy }, text.copy),
    done
  ];
}

function render() {
  const [page = '', habitId, entryId] = location.hash.slice(2).split('/');
  const screens = { setup, checkin, history, summary, day: dayOverview };
  if (page !== 'schedule') peek = false;
  const fromHistory = (page === 'history' || (page === 'checkin' && entryId)) && historyView?.habitId === habitId;
  if (!fromHistory) historyView = null;
  const plain = { settings, log: reminderLog, export: exportScreen, import: importScreen };
  const screen = plain[page] ? plain[page] : page === 'schedule' && peek ? schedule : screens[page] && (habitById(habitId) || (page === 'setup' && habitId === 'new' && data.habits.length < MAX_HABITS)) ? () => screens[page](habitId, entryId) : home;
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
    const entry = data.log.find((e) => e.id === notification.id);
    if (entry) { entry.tapped = Date.now(); save(data); }
    if (notification.extra?.route) go(notification.extra.route);
  }).catch(() => {});
  // top up the plan and re-arm on every start and return to the app
  App.addListener('resume', remind).catch(() => {});
  remind();
  // quiet at launch: offline or unreachable is not worth a message
  if (__REPO_URL__) {
    checkForUpdate().then(() => {
      if (update && (!location.hash || location.hash === '#/')) render();
    }).catch(() => {});
  }
}
start().catch((e) => { root.textContent = `${text.failed}: ${e.message}`; });
