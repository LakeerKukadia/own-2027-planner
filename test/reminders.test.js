import test from 'node:test';
import assert from 'node:assert/strict';
import { localNow, message, settings, windows } from '../lib/reminders.js';

const zone = 'Asia/Kolkata';
const at = (time, date = '2027-01-05') => new Date(`${date}T${time}:00+05:30`);
const base = { ready: true, wake: '06:00' };
const kinds = (items, time) => windows(settings(items), zone, at(time)).map((w) => w.kind);

test('reads the local date and time', () => {
  assert.deepEqual(localNow(at('00:30'), zone), { date: '2027-01-05', minutes: 30 });
  assert.equal(localNow(at('00:30'), 'America/New_York').date, '2027-01-04');
  assert.equal(localNow(at('12:00'), 'Not/AZone').minutes, 390);
});
test('opens each window only around its time', () => {
  assert.deepEqual(kinds(base, '05:59'), []);
  assert.deepEqual(kinds(base, '06:00'), ['morning']);
  assert.deepEqual(kinds(base, '06:16'), []);
  assert.deepEqual(kinds(base, '20:45'), ['evening']);
  assert.deepEqual(kinds({ ...base, 'remind/at': '21:30' }, '20:00'), []);
});
test('respects the switches and an empty planner', () => {
  assert.deepEqual(kinds({ ...base, 'remind/morning': false }, '06:00'), []);
  assert.deepEqual(kinds({ ...base, 'remind/evening': false }, '20:00'), []);
  assert.deepEqual(kinds({ wake: '06:00' }, '06:00'), []);
});
test('morning stays quiet once you are up', () => {
  const w = { kind: 'morning', date: '2027-01-05' };
  assert.match(message(w, base).body, /6:00 am/);
  assert.equal(message(w, { ...base, 'days/2027-01-05/wake': '05:50' }), null);
});
test('evening lists what is open, and nothing on a finished day', () => {
  const w = { kind: 'evening', date: '2027-01-05' };
  const items = {
    ...base, 'todos/a': { t: 'x', due: '2027-01-05', done: '' }, 'todos/b': { t: 'y', due: '2027-01-09', done: '' },
    'todos/c': { t: 'z', due: '2027-01-01', done: '2027-01-02' }, 'todos/d': null, 'opening/0/t': 'step', 'opening/0/by': '2027-01-04',
  };
  assert.equal(message(w, items).body, '2 to-dos open, the hard thing is not done and the question is unanswered.');
  assert.equal(message(w, { ...base, 'days/2027-01-05/hardDone': 1, 'days/2027-01-05/answer': 'ok' }), null);
});
