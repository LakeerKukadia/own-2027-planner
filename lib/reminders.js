/* Pure rules for which reminders are due. No database, no network: see test/. */

export const toMinutes = (t) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(t ?? ''));
  return m ? m[1] * 60 + +m[2] : null;
};
const clock = (t) => {
  const m = toMinutes(t);
  return `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'am' : 'pm'}`;
};

export function localNow(now, timezone) {
  const read = (timeZone) => Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map((p) => [p.type, p.value]));
  let p;
  try { p = read(timezone || 'UTC'); } catch { p = read('UTC'); }
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: p.hour * 60 + +p.minute };
}

/* items: planner entries by key, as stored in keel_items. */
export const settings = (items) => ({
  ready: items.ready === true,
  wake: toMinutes(items.wake) === null ? '06:00' : items.wake,
  morning: items['remind/morning'] !== false,
  evening: items['remind/evening'] !== false,
  at: toMinutes(items['remind/at']) === null ? '20:00' : items['remind/at'],
});

const MORNING = 15; // minutes a reminder may still go out after its time
const EVENING = 45;
const within = (minutes, start, length) => (minutes - start + 1440) % 1440 <= length && minutes >= start;

/* Which reminders fall in their time window for this timezone. Needs settings only. */
export function windows(set, timezone, now) {
  const { date, minutes } = localNow(now, timezone);
  const open = [];
  if (!set.ready) return open;
  if (set.morning && within(minutes, toMinutes(set.wake), MORNING)) open.push({ kind: 'morning', date });
  if (set.evening && within(minutes, toMinutes(set.at), EVENING)) open.push({ kind: 'evening', date });
  return open;
}

/* The message for an open window, or null when there is nothing left to say. */
export function message({ kind, date }, items) {
  const day = (field) => items[`days/${date}/${field}`];
  if (kind === 'morning') {
    if (day('wake')) return null;
    return {
      title: 'Good morning', body: `Up by ${clock(settings(items).wake)}. Tap to log that you are up.`,
      tag: 'morning-' + date, actions: [{ action: 'wake', title: 'I am up' }], data: { url: '/?action=wake#today' },
    };
  }
  let open = 0;
  for (const k in items) if (k.startsWith('todos/') && items[k] && !items[k].done && items[k].due <= date) open++;
  for (const list of ['opening', 'income']) for (let i = 0; i < 3; i++) {
    const step = (field) => items[`${list}/${i}/${field}`];
    if (step('t') && !step('done') && step('by') && step('by') <= date) open++;
  }
  if (items['sprint/t'] && items['sprint/set'] && !items['sprint/done']) open++;
  const left = [];
  if (open) left.push(`${open} to-do${open === 1 ? '' : 's'} open`);
  if (!day('hardDone')) left.push('the hard thing is not done');
  if (!String(day('answer') ?? '').trim()) left.push('the question is unanswered');
  if (!left.length) return null;
  const text = left.length > 1 ? left.slice(0, -1).join(', ') + ' and ' + left.at(-1) : left[0];
  return {
    title: 'Before you finish today', body: text[0].toUpperCase() + text.slice(1) + '.',
    tag: 'evening-' + date, actions: [{ action: 'open', title: 'Open' }], data: { url: '/?action=evening#today' },
  };
}
