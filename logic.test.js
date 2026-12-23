// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const L = require('./logic.js');

const at = v => L.fromInput(v);
const show = ms => ms === null ? null : L.toInput(ms);
const lead = (o = {}) => ({ stage: 'New', history: [], trial: null, next: null, created: at('2026-12-23T14:00'), ...o });
// 23 Dec 2026 is a Wednesday.

test('follow-ups land inside working hours', () => {
  assert.equal(show(L.nextShift(at('2026-12-23T15:00'))), '2026-12-23T15:00');
  assert.equal(show(L.nextShift(at('2026-12-23T09:00'))), '2026-12-23T13:30');
  assert.equal(show(L.nextShift(at('2026-12-23T20:30'))), '2026-12-24T13:30');
  assert.equal(show(L.nextShift(at('2026-12-25T21:00'))), '2026-12-26T08:30');
  assert.equal(show(L.nextShift(at('2026-12-26T17:30'))), '2026-12-28T13:30');
});

test('unanswered calls space out', () => {
  const now = at('2026-12-23T14:00'), l = lead();
  assert.equal(show(L.suggestNext(l, 'noanswer', now)), '2026-12-23T16:00');
  L.applyOutcome(l, 'noanswer', '', null, now);
  assert.equal(show(L.suggestNext(l, 'noanswer', now)), '2026-12-24T14:00');
  L.applyOutcome(l, 'whatsapp', '', null, now);
  L.applyOutcome(l, 'noanswer', '', null, now);
  assert.equal(L.unansweredInARow(l), 2);
  L.applyOutcome(l, 'deciding', '', null, now);
  assert.equal(L.unansweredInARow(l), 0);
});

test('booking takes a seat and a full class refuses', () => {
  const now = at('2026-12-23T14:00');
  const classes = [{ id: 'a', level: 'P5', day: 6, mins: 600, seats: 1 }];
  const one = lead(), two = lead();
  assert.ok(L.book(one, L.upcoming(classes, [one, two], now)[0], now));
  assert.equal(one.stage, 'Trial booked');
  assert.equal(show(one.next), '2026-12-25T13:30');
  const slot = L.upcoming(classes, [one, two], now)[0];
  assert.equal(slot.left, 0);
  assert.equal(L.book(two, slot, now), false);
  assert.equal(two.trial, null);
});

test('a reminder never falls on Sunday or in the past', () => {
  const now = at('2026-12-23T14:00');
  assert.equal(show(L.reminderTime(at('2026-12-28T15:00'), now)), '2026-12-26T16:30');
  assert.equal(L.reminderTime(at('2026-12-23T18:00'), now), now);
});

test('messaging a booked family keeps the booking', () => {
  const now = at('2026-12-23T14:00');
  const l = lead({ stage: 'Trial booked', trial: { classId: 'a', start: at('2026-12-26T10:00') } });
  const next = L.suggestNext(l, 'whatsapp', now);
  L.applyOutcome(l, 'whatsapp', '', next, now);
  assert.equal(l.stage, 'Trial booked');
  assert.ok(l.trial);
  assert.equal(show(l.next), '2026-12-26T12:00');
});

test('stop clears the follow-up and frees the seat', () => {
  const l = lead({ trial: { classId: 'a', start: 1 }, next: 5 });
  L.applyOutcome(l, 'stop', '', 99, 10);
  assert.deepEqual([l.stop, l.next, l.trial, l.stage], [true, null, null, 'Not now']);
});

test('phone, blanks and CSV safety', () => {
  assert.equal(L.cleanPhone('9123 4567'), '6591234567');
  assert.equal(L.cleanPhone('+63 917 123 4567'), '639171234567');
  assert.equal(L.cleanPhone('123'), null);
  assert.deepEqual(L.blanks(L.fill('Hi {parent}, {fees}', { parent: 'Mei' })), ['[fees]']);
  assert.equal(L.csvCell('=1+1'), "'=1+1");
  assert.equal(L.csvCell('+65 9123 4567'), '+65 9123 4567');
  assert.equal(L.csvCell('a,"b"'), '"a,""b"""');
});

test('results count each family once', () => {
  const c = at('2026-12-23T14:00');
  const l = lead();
  L.applyOutcome(l, 'noanswer', '', null, c + 10 * L.MIN);
  L.applyOutcome(l, 'whatsapp', '', null, c + 12 * L.MIN);
  const r = L.results([l, lead()]);
  assert.deepEqual([r.enquiries, r.contacted, r.booked, r.firstReply], [2, 1, 0, 10 * L.MIN]);
});

test('a note changes nothing but the history', () => {
  const l = lead({ next: 50 });
  L.applyOutcome(l, 'note', 'Prefers mornings', null, 10);
  assert.deepEqual([l.stage, l.next, l.history.length], ['New', 50, 1]);
});

test('CSV import reads common layouts and explains skipped rows', () => {
  const csv = '\ufeffFirst Name,Last Name,Phone Number,Student Name,Level,Notes\r\nMei,Tan,9123 4567,Jun,Primary 5,"Likes labs, ""a lot"""\r\nMei,Tan,+65 9123 4567,jun,P5,\r\nAli,,12,Zed,S1,\r\nAli,,91234568,Zed,JC1,';
  const r = L.readLeads(csv, [], 1000);
  assert.equal(r.added.length, 1);
  assert.deepEqual([r.added[0].parent, r.added[0].phone, r.added[0].level, r.added[0].need], ['Mei Tan', '6591234567', 'P5', 'Likes labs, "a lot"']);
  assert.deepEqual(r.skipped.map(s => [s.row, s.reason]), [[3, 'already on the list'], [4, 'phone number not recognised'], [5, 'level is not P3 to S4']]);
  assert.deepEqual(L.readLeads('Name,Email\nA,b', [], 1).missing, ['Phone', 'Child', 'Level']);
});

test('importing keeps a request to stop', () => {
  const [l] = L.readLeads('Parent,Phone,Child,Level,Stage,Do not contact\nA,91234567,B,P4,Not now,Yes', [], 1).added;
  assert.deepEqual([l.stop, l.next, l.stage], [true, null, 'Not now']);
});

test('a backup is rebuilt from known fields only', () => {
  const good = { id: 'a', parent: 'A', child: 'B', phone: '6591234567', level: 'P5', stage: '<b>', created: 1, next: null, history: [{ type: 'evil', at: 1 }, { type: 'note', at: 2, note: 'x' }], extra: 1 };
  const b = L.readBackup({ leads: [good, { ...good, id: '"><img>' }, { ...good, level: '<i>' }], classes: [], templates: [{ id: 't', name: 'T', text: 'Hi' }] });
  assert.equal(b.leads.length, 1);
  assert.deepEqual([b.leads[0].stage, b.leads[0].history.length, 'extra' in b.leads[0]], ['Contacted', 1, false]);
  assert.equal(L.readBackup({ hello: 1 }), null);
  assert.equal(L.readBackup(null), null);
});

test('working hours can change, but never to nothing', () => {
  assert.equal(L.validShifts(Array(7).fill(null)), false);
  assert.equal(L.validShifts([[600, 500], null, null, null, null, null, null]), false);
  L.setShifts([[540, 720], null, null, null, null, null, null]);
  assert.equal(show(L.nextShift(at('2026-12-23T15:00'))), '2026-12-27T09:00');
  L.setShifts(L.DEFAULT_SHIFTS);
});
