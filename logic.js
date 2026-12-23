// Rules for the enrolment desk. No page code here, so tests can run it in Node.
// Singapore and the Philippines share UTC+8 with no daylight saving, so all times use a fixed offset.
(function (root) {
  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, OFFSET = 8 * HOUR;
  const LEVELS = ['P3', 'P4', 'P5', 'P6', 'S1', 'S2', 'S3', 'S4'];
  const STAGES = ['New', 'Contacted', 'Deciding', 'Trial booked', 'Trial attended', 'Enrolled', 'Not now'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Minutes after midnight, by weekday from Sunday. null is a day off. The app can change these.
  const WEEKDAY = [13 * 60 + 30, 20 * 60 + 30];
  const DEFAULT_SHIFTS = [null, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, [8 * 60 + 30, 17 * 60]];
  let SHIFTS = DEFAULT_SHIFTS;
  const validShifts = s => Array.isArray(s) && s.length === 7 && s.some(Boolean) &&
    s.every(d => d === null || (Array.isArray(d) && Number.isInteger(d[0]) && Number.isInteger(d[1]) && d[0] >= 0 && d[0] < d[1] && d[1] <= 1440));
  const setShifts = s => { if (validShifts(s)) SHIFTS = s; };

  const startOfDay = ms => Math.floor((ms + OFFSET) / DAY) * DAY - OFFSET;
  const weekday = ms => new Date(ms + OFFSET).getUTCDay();
  const toInput = ms => new Date(ms + OFFSET).toISOString().slice(0, 16);
  const fromInput = v => (v ? Date.parse(v + ':00Z') - OFFSET : null);

  function shiftOn(ms) {
    const s = SHIFTS[weekday(ms)], d = startOfDay(ms);
    return s && { start: d + s[0] * MIN, end: d + s[1] * MIN };
  }
  const inShift = ms => { const s = shiftOn(ms); return !!s && ms >= s.start && ms < s.end; };

  // The same time if it is inside a shift, otherwise the start of the next one.
  function nextShift(ms) {
    for (let i = 0; i < 8; i++) {
      const s = shiftOn(ms);
      if (s && ms < s.end) return Math.max(ms, s.start);
      ms = startOfDay(ms) + DAY;
    }
  }

  // About a day before the trial, in working hours, and never in the past.
  function reminderTime(trialStart, now) {
    let t = nextShift(trialStart - DAY);
    if (t > trialStart - 2 * HOUR) {
      t = trialStart - DAY;
      while (!inShift(t)) t -= 30 * MIN;
    }
    return Math.max(t, now);
  }

  function unansweredInARow(lead) {
    let n = 0;
    for (let i = lead.history.length - 1; i >= 0; i--) {
      const type = lead.history[i].type;
      if (type === 'noanswer') n++;
      else if (type !== 'whatsapp' && type !== 'note') break;
    }
    return n;
  }

  const OUTCOMES = {
    noanswer: { label: 'No answer', contact: true },
    whatsapp: { label: 'WhatsApp sent', contact: true },
    callback: { label: 'Asked for a call back', contact: true },
    deciding: { label: 'Still deciding', contact: true, stage: 'Deciding' },
    attended: { label: 'Came to the trial', stage: 'Trial attended', needsTrial: true },
    missed: { label: 'Missed the trial', stage: 'Contacted', needsTrial: true },
    enrolled: { label: 'Enrolled', stage: 'Enrolled', ends: true },
    notnow: { label: 'Not interested now', contact: true, stage: 'Not now', ends: true },
    stop: { label: 'Asked us to stop', contact: true, stage: 'Not now', ends: true },
    note: { label: 'Just a note' }
  };

  // When to get back to this family after an outcome. null means no follow-up.
  function suggestNext(lead, type, now) {
    if (OUTCOMES[type].ends) return null;
    if (type === 'note') return lead.next;
    if (type === 'noanswer') {
      const gap = [2 * HOUR, DAY, 3 * DAY][unansweredInARow(lead)] || 7 * DAY;
      return nextShift(now + gap);
    }
    if (type === 'missed') return nextShift(now + 2 * HOUR);
    if (type !== 'attended' && lead.trial && lead.trial.start > now) return nextShift(lead.trial.start + 2 * HOUR);
    return nextShift(now + (type === 'deciding' ? 2 * DAY : DAY));
  }

  function applyOutcome(lead, type, note, next, now) {
    const o = OUTCOMES[type];
    lead.history.push({ type, at: now, note: note || '' });
    if (type === 'note') return;
    if (o.stage) lead.stage = o.stage;
    else if (o.contact && (lead.stage === 'New' || lead.stage === 'Not now')) lead.stage = 'Contacted';
    // A seat is only held for a family that is still coming.
    if (type === 'missed' || type === 'attended' || o.ends) lead.trial = null;
    if (type === 'stop') lead.stop = true;
    lead.next = o.ends ? null : next;
  }

  // Weekly classes turned into dated ones for the next two weeks.
  function upcoming(classes, leads, now, days = 14) {
    const out = [];
    for (let i = 0; i <= days; i++) {
      const d = startOfDay(now) + i * DAY;
      for (const c of classes) {
        const start = d + c.mins * MIN;
        if (c.day !== weekday(d) || start <= now) continue;
        const booked = leads.filter(l => l.trial && l.trial.classId === c.id && l.trial.start === start);
        out.push({ ...c, start, booked, left: c.seats - booked.length });
      }
    }
    return out.sort((a, b) => a.start - b.start);
  }

  function book(lead, slot, now) {
    if (slot.left < 1) return false;
    lead.trial = { classId: slot.id, start: slot.start };
    lead.stage = 'Trial booked';
    lead.next = reminderTime(slot.start, now);
    lead.history.push({ type: 'booked', at: now, trial: slot.start, note: '' });
    return true;
  }

  // Eight digits is a Singapore number typed without its country code.
  function cleanPhone(v) {
    const d = String(v).replace(/\D/g, '');
    if (d.length === 8) return '65' + d;
    return d.length >= 10 && d.length <= 15 ? d : null;
  }

  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (m, k) => values[k] || '[' + k + ']');
  const blanks = text => [...new Set(text.match(/\[\w+\]/g) || [])];

  function csvCell(v) {
    let s = String(v == null ? '' : v);
    // Stop spreadsheets from running a typed value as a formula. A plain +65 number is left alone.
    if (/^[=+\-@\t\r]/.test(s) && !/^\+[\d ]+$/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  const firstContact = l => l.history.find(h => OUTCOMES[h.type] && OUTCOMES[h.type].contact);
  // CSV from a spreadsheet or CRM. Handles quotes, commas and line breaks inside cells.
  function parseCSV(text) {
    const rows = [[]]; let cell = '', quoted = false;
    text = text.replace(/^\ufeff/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === ',') { rows[rows.length - 1].push(cell); cell = ''; }
      else if (c === '\n') { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); }
      else if (c !== '\r') cell += c;
    }
    rows[rows.length - 1].push(cell);
    return rows.filter(r => r.some(v => v.trim()));
  }

  function cleanLevel(v) {
    const m = /^(p|pri|primary|s|sec|secondary)\s*([1-6])$/i.exec(String(v).trim());
    const level = m && m[1][0].toUpperCase() + m[2];
    return LEVELS.includes(level) ? level : null;
  }

  const COLUMNS = {
    parent: ['parent', 'parentname', 'parentsname', 'name', 'fullname', 'contactname'], first: ['firstname'], last: ['lastname'],
    phone: ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'mobilephonenumber', 'whatsapp', 'whatsappnumber'],
    child: ['child', 'childname', 'childsname', 'student', 'studentname', 'studentsname'], level: ['level', 'childlevel', 'childslevel', 'studentlevel', 'grade'],
    source: ['source', 'leadsource'], need: ['need', 'needs', 'message', 'notes'], stage: ['stage'], stop: ['donotcontact']
  };
  const same = (a, phone, child) => a.phone === phone && a.child.toLowerCase() === child.toLowerCase();

  function readLeads(text, existing, now) {
    const [head, ...rows] = parseCSV(text), added = [], skipped = [];
    if (!head) return { added, skipped, missing: ['Parent', 'Phone', 'Child', 'Level'] };
    const keys = head.map(h => h.toLowerCase().replace(/[^a-z]/g, '')), at = {};
    for (const [k, names] of Object.entries(COLUMNS)) at[k] = keys.findIndex(h => names.includes(h));
    const missing = [];
    if (at.parent < 0 && at.first < 0) missing.push('Parent');
    for (const [k, n] of [['phone', 'Phone'], ['child', 'Child'], ['level', 'Level']]) if (at[k] < 0) missing.push(n);
    if (missing.length) return { added, skipped, missing };
    rows.forEach((r, i) => {
      // Undo the apostrophe that csvCell adds in front of formula-like text.
      const get = k => (at[k] < 0 ? '' : (r[at[k]] || '').trim().replace(/^'(?=[=+\-@])/, ''));
      const parent = get('parent') || (get('first') + ' ' + get('last')).trim(), phone = cleanPhone(get('phone')), child = get('child'), level = cleanLevel(get('level'));
      const reason = !parent ? 'no parent name' : !phone ? 'phone number not recognised' : !child ? 'no child name' : !level ? 'level is not P3 to S4'
        : existing.concat(added).some(l => same(l, phone, child)) ? 'already on the list' : null;
      if (reason) return skipped.push({ row: i + 2, reason });
      const stop = /^(yes|true|1)$/i.test(get('stop'));
      let stage = stop ? 'Not now' : STAGES.includes(get('stage')) ? get('stage') : 'New';
      if (stage === 'Trial booked') stage = 'Contacted'; // The file cannot hold a seat for them.
      const closed = stage === 'Not now' || stage === 'Enrolled';
      added.push({ id: 'i' + now.toString(36) + i, parent, child, phone, level, source: get('source') || 'Imported', need: get('need'), created: now, next: closed ? null : now, stage, trial: null, stop, history: [] });
    });
    return { added, skipped, missing };
  }

  // Rebuild a backup field by field, so a damaged or tampered file cannot break the app. null means not a backup.
  function readBackup(o) {
    const str = (v, n = 5000) => (typeof v === 'string' ? v.slice(0, n) : ''), num = v => (Number.isFinite(v) ? v : null);
    const id = v => typeof v === 'string' && /^[\w-]{1,40}$/.test(v), list = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
    if (!o || !Array.isArray(o.leads) || !Array.isArray(o.classes) || !Array.isArray(o.templates)) return null;
    const classes = list(o.classes).filter(c => id(c.id) && LEVELS.includes(c.level) && DAYS[c.day] && Number.isInteger(c.day) && Number.isInteger(c.mins) && c.mins >= 0 && c.mins < 1440 && Number.isInteger(c.seats) && c.seats > 0)
      .map(c => ({ id: c.id, level: c.level, day: c.day, mins: c.mins, seats: c.seats }));
    const leads = list(o.leads).filter(l => id(l.id) && str(l.parent) && str(l.child) && cleanPhone(l.phone) && LEVELS.includes(l.level) && num(l.created) !== null).map(l => ({
      id: l.id, sample: !!l.sample, parent: str(l.parent, 200), child: str(l.child, 200), phone: cleanPhone(l.phone), level: l.level, source: str(l.source, 200), need: str(l.need),
      created: l.created, next: num(l.next), stage: STAGES.includes(l.stage) ? l.stage : 'Contacted', stop: !!l.stop,
      trial: l.trial && id(l.trial.classId) && num(l.trial.start) !== null ? { classId: l.trial.classId, start: l.trial.start } : null,
      history: list(l.history).filter(h => (Object.hasOwn(OUTCOMES, h.type) || h.type === 'booked' || h.type === 'cancelled') && num(h.at) !== null)
        .map(h => ({ type: h.type, at: h.at, note: str(h.note), ...(num(h.trial) !== null && { trial: h.trial }) }))
    }));
    const templates = list(o.templates).filter(t => id(t.id) && str(t.name)).map(t => ({ id: t.id, name: str(t.name, 80), text: str(t.text) }));
    if (!templates.length) return null;
    const s = o.settings || {}, settings = {};
    for (const k of ['me', 'centre', 'fees', 'trialfee', 'location']) settings[k] = str(s[k], 500);
    return { leads, classes, templates, settings, shifts: validShifts(o.shifts) ? o.shifts : DEFAULT_SHIFTS, backedUp: num(o.backedUp) };
  }

  function median(a) {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function results(leads) {
    const has = (l, t) => l.history.some(h => h.type === t);
    return {
      enquiries: leads.length,
      contacted: leads.filter(firstContact).length,
      booked: leads.filter(l => has(l, 'booked')).length,
      attended: leads.filter(l => has(l, 'attended')).length,
      enrolled: leads.filter(l => has(l, 'enrolled')).length,
      firstReply: median(leads.filter(firstContact).map(l => firstContact(l).at - l.created))
    };
  }

  const api = { MIN, HOUR, DAY, LEVELS, STAGES, DAYS, OUTCOMES, startOfDay, weekday, toInput, fromInput, shiftOn, inShift,
    DEFAULT_SHIFTS, validShifts, setShifts, parseCSV, cleanLevel, same, readLeads, readBackup, nextShift, reminderTime, unansweredInARow, suggestNext, applyOutcome, upcoming, book, cleanPhone, fill, blanks, csvCell, results };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
