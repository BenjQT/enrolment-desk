const L = Logic, KEY = 'enrolment-desk-v1', THEME = 'enrolment-desk-theme', DRAFTS = 'enrolment-desk-drafts';
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

/* ---------- saved data ---------- */
let canSave = true, saved = null, db = null;
function load() {
  try { saved = localStorage.getItem(KEY); return saved && L.readBackup(JSON.parse(saved)); }
  catch (e) { if (!(e instanceof SyntaxError)) canSave = false; return null; }
}
function save() {
  saved = JSON.stringify(db);
  L.setShifts(db.shifts);
  try { localStorage.setItem(KEY, saved); canSave = true; } catch { canSave = false; }
}
function begin(sample, settings) {
  const now = Date.now();
  L.setShifts(L.DEFAULT_SHIFTS);
  db = { leads: sample ? sampleLeads(now) : [], classes: sample ? structuredClone(DEFAULT_CLASSES) : [], templates: structuredClone(DEFAULT_TEMPLATES), settings, shifts: L.DEFAULT_SHIFTS, backedUp: null };
  save();
  // Ask the browser not to clear these records when disk space runs low.
  if (!sample && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

/* ---------- what is on screen ---------- */
const VIEWS = { followups: 'Follow-ups', trials: 'Trials', messages: 'Messages', results: 'Results', settings: 'Settings' };
const ui = { view: 'followups', id: null, form: null, showDetail: false, query: '', days: 7, level: '', tpl: 'first', last: null, skipped: [], drafts: {} };
const leadById = id => db.leads.find(l => l.id === id);

/* ---------- dates in Singapore / Philippine time ---------- */
const fmt = (ms, o) => new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', ...o }).format(ms);
const time = ms => fmt(ms, { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s/g, '').toLowerCase();
const date = ms => fmt(ms, { weekday: 'short', day: 'numeric', month: 'short' });
const when = ms => date(ms) + ', ' + time(ms);
function near(ms) {
  const d = Math.round((L.startOfDay(ms) - L.startOfDay(Date.now())) / L.DAY);
  return (d === 0 ? 'today' : d === 1 ? 'tomorrow' : d === -1 ? 'yesterday' : date(ms)) + ', ' + time(ms);
}
function span(ms) {
  const m = Math.max(0, Math.round(ms / L.MIN));
  if (m < 60) return m + ' min';
  if (m < 1440) return Math.floor(m / 60) + ' hr' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  return plural(Math.floor(m / 1440), 'day');
}
const clock = mins => time(L.startOfDay(Date.now()) + mins * L.MIN);
const hhmm = mins => String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
const toMins = v => { const [h, m] = v.split(':').map(Number); return h * 60 + m; };
const showPhone = p => '+' + (p.startsWith('65') && p.length === 10 ? '65 ' + p.slice(2, 6) + ' ' + p.slice(6) : p);

/* ---------- small pieces ---------- */
const PATHS = {
  phone: 'M5 3h3l1.5 4-2 1.5a11 11 0 0 0 4 4l1.5-2 4 1.5v3a2 2 0 0 1-2 2A13 13 0 0 1 3 5a2 2 0 0 1 2-2z',
  chat: 'M3 16.5l1-3.4A6.8 6.8 0 1 1 6.8 16z', back: 'M12 4l-6 6 6 6', copy: 'M7 7h9v9H7zM4 13V4h9', plus: 'M10 4v12M4 10h12',
  followups: 'M3 5h14M3 10h14M3 15h8M14 15l1.5 1.5L18 13.5', trials: 'M3 5h14v12H3zM3 9h14M7 3v4M13 3v4', messages: 'M3 16.5l1-3.4A6.8 6.8 0 1 1 6.8 16z',
  results: 'M4 17V11M10 17V4M16 17V8', settings: 'M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4'
};
const icon = n => `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[n]}"/></svg>`;
const stageKey = s => s.toLowerCase().replace(/ /g, '-');
const stage = s => `<span class="stage ${stageKey(s)}">${s}</span>`;
const options = (list, sel) => list.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
const heading = t => `<h2 tabindex="-1">${t}</h2>`;

let toastTimer, undoTo = null;
function toast(msg, undo = null) {
  const t = $('#toast');
  undoTo = undo;
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-act="undo">Undo</button>' : ''}`;
  t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, undo ? 9000 : 5000);
}
function hideToast() {
  const t = $('#toast');
  if (t.contains(document.activeElement)) { toastTimer = setTimeout(hideToast, 3000); return; }
  t.classList.remove('on'); undoTo = null;
}
async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch { toast('The browser blocked copying. Select the text and press Ctrl+C.'); }
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = 'enrolment-desk-' + L.toInput(Date.now()).slice(0, 10) + name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- messages ---------- */
function values(lead) {
  const s = db.settings;
  return {
    parent: lead.parent, child: lead.child, level: lead.level, me: s.me, centre: s.centre, fees: s.fees, trialfee: s.trialfee, location: s.location,
    trial: lead.trial ? when(lead.trial.start) : '', promise: date(L.nextShift(Date.now() + L.DAY))
  };
}
function bestTemplate(l) {
  if (l.stage === 'New') return 'first';
  if (l.trial) return l.trial.start < Date.now() ? 'after' : l.trial.start - Date.now() < 1.5 * L.DAY ? 'remind' : 'confirm';
  if (l.stage === 'Trial attended') return 'after';
  if (l.stage === 'Deciding') return 'deciding';
  if (l.history.length && l.history[l.history.length - 1].type === 'missed') return 'missed';
  const misses = L.unansweredInARow(l);
  return misses > 3 ? 'close' : misses ? 'noanswer' : 'first';
}
function draft(l) {
  if (!ui.drafts[l.id]) { ui.drafts[l.id] = { outcome: '', note: '', next: '' }; useTemplate(l, bestTemplate(l)); }
  return ui.drafts[l.id];
}
function useTemplate(l, id) {
  const t = db.templates.find(x => x.id === id) || db.templates[0], d = ui.drafts[l.id];
  d.tpl = t.id; d.text = L.fill(t.text, values(l)); d.edited = false;
}
// Wording or details changed: refresh prepared messages, but leave ones the person has rewritten.
function refreshDrafts() {
  for (const [id, d] of Object.entries(ui.drafts)) { const l = leadById(id); if (!l) delete ui.drafts[id]; else if (!d.edited) useTemplate(l, d.tpl); }
}

/* ---------- start ---------- */
function startHTML() {
  return `<div class="start"><div>${heading('Know which parent to contact next')}
    <p class="lead">Keep every enquiry, trial booking and follow-up in one place. Your records stay in this browser and are not sent anywhere.</p>
    <form id="startform"><p><label for="b-me">Your name</label><input id="b-me" autocomplete="given-name"></p><p><label for="b-centre">Centre name</label><input id="b-centre" autocomplete="organization"></p>
      <p class="hint">Both appear in your messages to parents. You can change them later.</p><p class="error" id="starterr" role="alert"></p>
      <button class="primary">Start my desk</button></form>
    <p class="or">Just looking? <button class="link" data-act="sample">Explore with made-up families</button></p>
    <p class="or">Have a backup? <label class="link file" for="f-restore0">Restore it<input id="f-restore0" data-file="restore" type="file" accept=".json,application/json"></label></p></div></div>`;
}

/* ---------- follow-ups ---------- */
function groups() {
  const now = Date.now(), tomorrow = L.startOfDay(now) + L.DAY, q = ui.query.trim().toLowerCase(), digits = q.replace(/\D/g, '');
  const match = l => !q || (l.parent + ' ' + l.child + ' ' + l.level).toLowerCase().includes(q) || (digits.length > 2 && l.phone.includes(digits));
  const g = { 'Contact now': [], 'Later today': [], 'Coming up': [], 'No follow-up': [] };
  for (const l of db.leads.filter(match)) {
    if (l.next === null) g['No follow-up'].push(l);
    else if (l.next <= now) g['Contact now'].push(l);
    else if (l.next < tomorrow) g['Later today'].push(l);
    else g['Coming up'].push(l);
  }
  // New enquiries first, newest at the top: they are the ones still by the phone.
  g['Contact now'].sort((a, b) => (b.stage === 'New') - (a.stage === 'New') || (a.stage === 'New' ? b.created - a.created : a.next - b.next));
  g['Later today'].sort((a, b) => a.next - b.next);
  g['Coming up'].sort((a, b) => a.next - b.next);
  g['No follow-up'].sort((a, b) => b.created - a.created);
  return g;
}
function dueLine(l) {
  const now = Date.now();
  if (l.stop) return 'Asked us to stop';
  if (l.next === null) return 'No follow-up planned';
  if (l.stage === 'New') return 'Waiting ' + span(now - l.created) + ' for a first reply';
  return l.next <= now ? 'Due ' + near(l.next) : 'Next: ' + near(l.next);
}
// One plain instruction, so nobody has to read the history to know what to do.
// The test receptionist runs in ElevenLabs and only knows the made-up family s1, so it is offered there alone.
const RECEPTIONIST = 'https://elevenlabs.io/app/talk-to?agent_id=agent_7801maggv763ec1ss5mtqstt10fz';
const receptionist = l => !(l.sample && l.id === 's1') ? '' : `<section class="demo"><h3>Try the AI receptionist</h3>
      <p>It follows up when a parent hasn't replied on WhatsApp. You answer as Mdm Tan, whose son Wei Jie is in P5.</p>
      <a class="btn" href="${RECEPTIONIST}" target="_blank" rel="noopener noreferrer" aria-describedby="demohint">${icon('chat')} Talk to the receptionist</a>
      <span class="hint" id="demohint">Opens ElevenLabs in a new tab. It uses your microphone and records the conversation, so don't share real details. No phone call is made.</span></section>`;

function nextStep(l) {
  const now = Date.now(), kid = l.child;
  if (l.trial && l.trial.start <= now) return `Record whether ${kid} came to the trial on ${when(l.trial.start)}.`;
  if (l.next === null) return l.stage === 'Enrolled' ? `${kid} has enrolled. Nothing left to do.` : 'No follow-up planned. Log an outcome to pick this up again.';
  const booked = l.history.findLastIndex(h => h.type === 'booked');
  if (l.trial && !l.history.slice(booked).some(h => h.type === 'whatsapp')) return `Send the trial details for ${when(l.trial.start)}.`;
  if (l.next > now) return `Nothing to do until ${near(l.next)}.`;
  if (l.stage === 'New') return `Call now, then send the first reply. ${l.parent} has waited ${span(now - l.created)}.`;
  if (l.trial) return `Check that ${kid} can still make the trial on ${when(l.trial.start)}.`;
  if (l.stage === 'Trial attended') return `Ask how ${kid} found the trial and explain how to enrol.`;
  if (l.stage === 'Deciding') return 'Check back and ask what would help them decide.';
  const misses = L.unansweredInARow(l);
  if (misses > 3) return `${misses} calls in a row with no answer. Send the last message and leave it there.`;
  if (misses) return `Try calling again. ${misses === 1 ? 'The last call was' : 'The last ' + misses + ' calls were'} not answered.`;
  return `Call ${l.parent} and offer a trial class.`;
}
function listHTML() {
  const g = groups();
  const html = Object.entries(g).filter(([, a]) => a.length).map(([name, a]) => `
    <section><h3>${name} <span class="count">${a.length}</span></h3><ul>${a.map(l => `
      <li><button class="row${name === 'Contact now' ? ' due' : ''}" data-act="open" data-id="${l.id}"${l.id === ui.id && ui.form !== 'add' ? ' aria-current="true"' : ''}>
        <span class="who">${esc(l.parent)}</span>${stage(l.stage)}
        <span class="kid">${esc(l.child)}, ${l.level}</span><span class="dueline">${dueLine(l)}</span>
      </button></li>`).join('')}</ul></section>`).join('');
  if (html) return (ui.query || g['Contact now'].length ? '' : '<p class="clear">Everyone due has been contacted.</p>') + html;
  return `<p class="empty">${ui.query ? 'No family matches that search. Try a parent name, child name or phone number.' : 'Your enquiries will appear here, with the most urgent first.'}</p>`;
}
const HISTORY = { booked: 'Trial booked', note: 'Note', cancelled: 'Trial cancelled' };
function historyHTML(l) {
  const items = [...l.history].reverse().map(h => `<li><b>${HISTORY[h.type] || L.OUTCOMES[h.type].label}</b>${h.trial ? ' for ' + when(h.trial) : ''}<time>${near(h.at)}</time>${h.note ? `<p>${esc(h.note)}</p>` : ''}</li>`);
  items.push(`<li><b>Enquiry received</b> from ${esc(l.source)}<time>${near(l.created)}</time></li>`);
  return `<ol class="history">${items.join('')}</ol>`;
}
const outcomesFor = l => Object.entries(L.OUTCOMES).filter(([, o]) => !o.needsTrial || (l.trial && l.trial.start <= Date.now()));
function slotsHTML(l) {
  if (l.trial) return `<p class="booked"><b>${when(l.trial.start)}</b><button data-act="cancel-trial">Cancel this trial</button></p>`;
  const slots = L.upcoming(db.classes, db.leads, Date.now()).filter(s => s.level === l.level);
  if (!slots.length) return `<p class="empty">No ${l.level} trial class in the next two weeks. <a href="#trials">Add a class</a> to offer a time.</p><button data-act="noslot">Ask which times suit them</button>`;
  return `<ul class="slots">${slots.map(s => `<li><span><b>${date(s.start)}</b>, ${time(s.start)}</span>
    <span class="seats">${s.left > 0 ? plural(s.left, 'seat') + ' left' : 'Full'}</span>
    <button data-act="book" data-class="${s.id}" data-start="${s.start}"${s.left > 0 ? '' : ' disabled'} aria-label="Book ${when(s.start)}">Book</button></li>`).join('')}</ul><button data-act="noslot">None of these work</button>`;
}
function pathHTML(l) {
  if (l.stage === 'Not now') return '';
  const steps = L.STAGES.slice(0, 6), at = steps.indexOf(l.stage);
  return `<ol class="path" aria-label="Stage">${steps.map((s, i) => `<li class="${stageKey(s)}${i < at ? ' past' : ''}"${i === at ? ' aria-current="step"' : ''}>${s}</li>`).join('')}</ol>`;
}
function detailHTML(l) {
  const back = `<button class="backbtn" data-act="back">${icon('back')} All families</button>`;
  const head = `${back}<div class="dhead"><div>${heading(esc(l.parent))}<p>${esc(l.child)}, ${l.level}. ${esc(l.need) || 'No learning need noted yet.'}</p></div><button data-act="edit">Edit details</button></div>`;
  if (l.stop) return head + `<p class="notice">This parent asked us to stop contacting them, so calling and messaging are off.</p><section class="block"><h3>History</h3>${historyHTML(l)}</section>`;
  const d = draft(l);
  return head + pathHTML(l) + `
    <div class="step"><p id="step">${esc(nextStep(l))}</p><div class="acts"><a class="btn" href="tel:+${l.phone}">${icon('phone')} Call</a><button class="num" data-act="copy-phone" aria-label="Copy number ${showPhone(l.phone)}">${showPhone(l.phone)} ${icon('copy')}</button></div></div>${receptionist(l)}
    <div class="cols"><div>
      <section class="block"><h3>Message</h3>
        <label for="tpl">Start from</label><select id="tpl">${options(db.templates.map(t => [t.id, t.name]), d.tpl)}</select>
        <label for="msg">WhatsApp message</label><textarea id="msg" class="bubble" rows="7">${esc(d.text)}</textarea>
        <p class="error" id="blank" role="alert"></p>
        <div class="acts"><a class="btn primary" data-act="whatsapp" href="https://wa.me/${l.phone}" target="_blank" rel="noopener">${icon('chat')} Open in WhatsApp</a><button data-act="copy-msg">${icon('copy')} Copy message</button></div>
      </section>
      <section class="block"><h3>Log what happened</h3>
        <form id="log"><fieldset><legend>Outcome</legend><div class="chips">${outcomesFor(l).map(([k, o]) => `<label><input type="radio" name="outcome" value="${k}"${d.outcome === k ? ' checked' : ''}><span>${o.label}</span></label>`).join('')}</div></fieldset>
        <p class="error" id="logerr" role="alert"></p>
        <div id="more"><p><label for="note">Note</label><textarea id="note" rows="2">${esc(d.note)}</textarea></p>
          <div id="nextwrap"><label for="next">Next follow-up</label><div class="nextrow"><input type="datetime-local" id="next" value="${d.next}"><button type="button" data-act="when" data-h="2">In 2 hours</button><button type="button" data-act="when" data-h="24">Tomorrow</button><button type="button" data-act="when" data-h="72">In 3 days</button><button type="button" data-act="when" data-h="168">Next week</button></div><p class="hint" id="nexthint"></p></div>
          <div class="acts"><button class="primary" value="stay">Save</button><button value="next" id="savenext">Save and open next family</button></div></div></form>
      </section>
    </div><div>
      <section class="block"><h3>${l.trial ? 'Trial class' : 'Book a trial'}</h3>${slotsHTML(l)}</section>
      <section class="block"><h3>History</h3>${historyHTML(l)}</section>
    </div></div>`;
}
const SOURCES = ['Website form', 'Facebook ad', 'Google ad', 'Referral', 'Walk-in', 'Other'];
function formHTML(l) {
  const v = l || { parent: '', phone: '', child: '', level: 'P5', source: SOURCES[0], need: '' };
  return `<button class="backbtn" data-act="back">${icon('back')} All families</button><div class="dhead">${heading(l ? 'Edit details' : 'Add an enquiry')}</div>
    <form id="family" class="narrow" novalidate>
      <div class="pair"><p><label for="a-parent">Parent's name</label><input id="a-parent" autocomplete="off" value="${esc(v.parent)}"></p><p><label for="a-phone">WhatsApp number</label><input id="a-phone" type="tel" autocomplete="off" aria-describedby="phint" value="${v.phone && showPhone(v.phone)}"><span class="hint" id="phint">Eight digits for Singapore, or include the country code.</span></p></div>
      <div class="pair"><p><label for="a-child">Child's name</label><input id="a-child" autocomplete="off" value="${esc(v.child)}"></p><p><label for="a-level">Level</label><select id="a-level">${options(L.LEVELS, v.level)}</select></p></div>
      <p><label for="a-source">Where they found us</label><select id="a-source">${options(SOURCES.includes(v.source) ? SOURCES : [v.source, ...SOURCES], v.source)}</select></p>
      <p><label for="a-need">What they need help with (optional)</label><textarea id="a-need" rows="2">${esc(v.need)}</textarea></p>
      <p class="error" id="famerr" role="alert"></p>
      <div class="acts"><button class="primary">${l ? 'Save details' : 'Save enquiry'}</button><button type="button" data-act="close-form">Cancel</button>${l ? '<button type="button" class="danger" data-act="delete">Delete family</button>' : ''}</div>
    </form>`;
}
function followupsHTML() {
  if (!leadById(ui.id)) { ui.id = (Object.values(groups()).flat()[0] || {}).id || null; if (ui.form === 'edit') ui.form = null; }
  const l = leadById(ui.id);
  const empty = `<div class="first">${heading('Add your first enquiry')}<p class="lead">Type one in, or bring your existing list in from a spreadsheet or CRM.</p><div class="acts"><button class="primary" data-act="add">Add enquiry</button><a class="btn" href="#settings">Import a CSV file</a></div></div>`;
  return `<div class="desk${ui.showDetail || ui.form || !db.leads.length ? ' show-detail' : ''}">
    <aside aria-label="Families"><label class="sr" for="search">Search families</label><input id="search" type="search" placeholder="Search name or phone" value="${esc(ui.query)}"><div id="list">${listHTML()}</div></aside>
    <article id="detail">${ui.form === 'add' ? formHTML() : ui.form === 'edit' ? formHTML(l) : l ? detailHTML(l) : empty}</article></div>`;
}

/* ---------- trial classes ---------- */
function trialsHTML() {
  const slots = L.upcoming(db.classes, db.leads, Date.now()).filter(s => !ui.level || s.level === ui.level);
  const byDay = new Map();
  for (const s of slots) { const k = L.startOfDay(s.start); byDay.set(k, [...(byDay.get(k) || []), s]); }
  const weekly = [...db.classes].sort((a, b) => (a.day + 6) % 7 - (b.day + 6) % 7 || a.mins - b.mins);
  const pips = s => `<span class="pips" aria-hidden="true">${Array.from({ length: Math.min(s.seats, 8) }, (_, i) => `<i${i < s.booked.length ? ' class="taken"' : ''}></i>`).join('')}</span>`;
  return `<div class="page"><div class="pagehead">${heading('Trial classes, next two weeks')}<p><label for="lvl">Level</label><select id="lvl">${options([['', 'All levels'], ...L.LEVELS], ui.level)}</select></p></div>
    <div class="split"><div>${[...byDay].map(([d, a]) => `<section class="day"><h3>${date(d)}</h3><ul>${a.map(s => `<li><b>${time(s.start)}</b><span>${s.level}</span><span>${s.booked.length ? s.booked.map(l => `<button class="link" data-act="open" data-id="${l.id}">${esc(l.child)}</button>`).join(', ') : '<span class="muted">No bookings yet</span>'}</span><span class="seats">${pips(s)}${s.left > 0 ? plural(s.left, 'seat') + ' left' : 'Full'}</span></li>`).join('')}</ul></section>`).join('') || `<p class="empty">${db.classes.length ? 'No trial classes for this level.' : 'No trial classes yet.'} Add a weekly class and its open seats will appear here and on each family's record.</p>`}</div>
    <div class="side"><form id="classform"><h3>Add a weekly class</h3><div class="pair"><p><label for="c-level">Level</label><select id="c-level">${options(L.LEVELS)}</select></p><p><label for="c-day">Day</label><select id="c-day">${options([1, 2, 3, 4, 5, 6, 0].map(d => [String(d), L.DAYS[d]]))}</select></p></div>
      <div class="pair"><p><label for="c-time">Start time</label><input id="c-time" type="time" value="16:00" required></p><p><label for="c-seats">Trial seats</label><input id="c-seats" type="number" min="1" max="30" value="2" required></p></div><button class="primary">Add class</button></form>
      ${weekly.length ? `<h3>Weekly timetable</h3><ul class="weekly">${weekly.map(c => `<li><span>${c.level}, ${L.DAYS[c.day]} ${clock(c.mins)}</span><button data-act="remove-class" data-id="${c.id}" aria-label="Remove ${c.level} ${L.DAYS[c.day]} ${clock(c.mins)}">Remove</button></li>`).join('')}</ul>` : ''}</div></div></div>`;
}

/* ---------- messages ---------- */
const TOKENS = { parent: 'Parent', child: 'Child', level: 'Level', me: 'Your name', centre: 'Centre', trial: 'Trial time', location: 'Address', fees: 'Class fees', trialfee: 'Trial fee', promise: 'Next working day' };
function previewHTML(t) {
  const example = { parent: 'Mdm Tan', child: 'Wei Jie', level: 'P5', trial: { start: L.nextShift(Date.now() + L.DAY) } };
  return esc(L.fill(t.text, values(example))).replace(/\[(\w+)\]/g, (m, k) => `<mark>${TOKENS[k] || k} missing</mark>`);
}
function messagesHTML() {
  const t = db.templates.find(x => x.id === ui.tpl) || db.templates[0], original = DEFAULT_TEMPLATES.find(x => x.id === t.id);
  ui.tpl = t.id;
  return `<div class="page"><div class="pagehead">${heading('Messages')}<button data-act="new-tpl">${icon('plus')} New message</button></div>
    <div class="editor"><ul class="tpls">${db.templates.map(x => `<li><button class="row" data-act="tpl" data-id="${x.id}"${x.id === t.id ? ' aria-current="true"' : ''}>${esc(x.name)}</button></li>`).join('')}</ul>
    <p class="tplpick"><label for="tplsel">Message</label><select id="tplsel">${options(db.templates.map(x => [x.id, x.name]), t.id)}</select></p>
    <div class="write"><p><label for="t-name">Name</label><input id="t-name" value="${esc(t.name)}" maxlength="80"></p>
      <p><label for="t-text">Wording</label><textarea id="t-text" rows="9">${esc(t.text)}</textarea></p>
      <div><p class="hint" id="tokhint">Add a detail that fills itself in:</p><div class="tokens" role="group" aria-labelledby="tokhint">${Object.entries(TOKENS).map(([k, n]) => `<button data-act="token" data-token="${k}">${n}</button>`).join('')}</div></div>
      <div class="acts"><button data-act="reset-tpl" id="reset-tpl"${original && original.text !== t.text ? '' : ' hidden'}>Restore original wording</button>${db.templates.length > 1 ? '<button class="danger" data-act="delete-tpl">Delete message</button>' : ''}</div></div>
    <section class="preview"><h3>How it will look</h3><div class="chat"><p class="bubble" id="preview">${previewHTML(t)}</p></div><p class="hint">Example family. Missing details are set in <a href="#settings">Settings</a>.</p></section></div></div>`;
}

/* ---------- results ---------- */
function inRange() {
  const from = ui.days ? L.startOfDay(Date.now()) - (ui.days - 1) * L.DAY : 0;
  return db.leads.filter(l => l.created >= from);
}
const pct = (n, d) => (d ? Math.round(100 * n / d) + '%' : '');
function summary() {
  const now = Date.now(), from = L.startOfDay(now);
  const today = t => db.leads.filter(l => l.history.some(h => h.at >= from && h.type === t));
  const names = a => a.map(l => `${l.child} (${l.level})`).join(', ') || 'none';
  const contacts = db.leads.flatMap(l => l.history).filter(h => h.at >= from && (L.OUTCOMES[h.type] || {}).contact).length;
  const trials = today('booked').filter(l => l.trial).map(l => `${l.child} (${l.level}), ${when(l.trial.start)}`).join('; ') || 'none';
  return ['Enrolment update, ' + date(now), '', 'New enquiries: ' + db.leads.filter(l => l.created >= from).length, 'Calls and chats logged: ' + contacts, 'Trials booked: ' + trials,
    'Enrolled: ' + names(today('enrolled')), 'Still to contact: ' + names(db.leads.filter(l => l.next !== null && l.next <= now))].join('\n');
}
function resultsHTML() {
  const leads = inRange(), r = L.results(leads);
  const steps = [['Enquiries', r.enquiries], ['Contacted', r.contacted], ['Trial booked', r.booked], ['Came to trial', r.attended], ['Enrolled', r.enrolled]];
  const sources = [...new Set(leads.map(l => l.source))].map(s => [s, L.results(leads.filter(l => l.source === s))]).sort((a, b) => b[1].enquiries - a[1].enquiries);
  return `<div class="page"><div class="pagehead">${heading('Results')}<p><label for="days">Enquiries received</label><select id="days">${options([['1', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['0', 'All time']], String(ui.days))}</select></p></div>
    <div class="split"><div>${r.enquiries ? `
      <p class="finding">${r.booked} of ${plural(r.enquiries, 'enquiry', 'enquiries')} booked a trial.${r.firstReply === null ? '' : ` Half of the families you contacted heard from you within ${span(r.firstReply)}.`}</p>
      <h3>From enquiry to enrolment</h3><ul class="bars">${steps.map(([n, v]) => `<li><span>${n}</span><span class="track"><i style="width:${100 * v / r.enquiries}%"></i></span><b>${v}</b></li>`).join('')}</ul>
      <h3>By source</h3><div class="scroll" tabindex="0" role="region" aria-label="Results by source"><table><thead><tr><th scope="col">Source</th><th scope="col">Enquiries</th><th scope="col">Trials booked</th><th scope="col">Enrolled</th><th scope="col">Booking rate</th></tr></thead><tbody>${sources.map(([s, x]) => `<tr><th scope="row">${esc(s)}</th><td>${x.enquiries}</td><td>${x.booked}</td><td>${x.enrolled}</td><td>${pct(x.booked, x.enquiries)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No enquiries in this period. Choose a longer one, or add an enquiry.</p>'}</div>
    <section class="side"><h3>Update for the team</h3><p><label for="summary">Today so far</label><textarea id="summary" rows="10">${esc(summary())}</textarea></p><button data-act="copy-summary">${icon('copy')} Copy update</button></section></div></div>`;
}

/* ---------- settings ---------- */
const FIELDS = [['me', 'Your name'], ['centre', 'Centre name'], ['location', 'Address or class link'], ['fees', 'Class fees, as you would say them'], ['trialfee', 'Trial class fee']];
const theme = () => { try { return localStorage.getItem(THEME) || ''; } catch { return ''; } };
const fileButton = (id, kind, label, accept) => `<label class="btn file" for="${id}">${label}<input id="${id}" data-file="${kind}" type="file" accept="${accept}"></label>`;
function settingsHTML() {
  return `<div class="page set">${heading('Settings')}
    <section><div><h3>Your details</h3><p class="hint">Used to fill in your messages.</p></div><form id="details">${FIELDS.map(([k, n]) => `<p><label for="s-${k}">${n}</label><input id="s-${k}" value="${esc(db.settings[k])}"></p>`).join('')}<button class="primary">Save details</button></form></section>
    <section><div><h3>Working hours</h3><p class="hint">Follow-ups are only suggested inside these hours. Singapore and Philippine time.</p></div><form id="hours" novalidate>${[1, 2, 3, 4, 5, 6, 0].map(d => { const s = db.shifts[d]; return `<fieldset class="hour"><legend class="sr">${L.DAYS[d]}</legend><label class="tick"><input type="checkbox" id="h-${d}"${s ? ' checked' : ''}> ${L.DAYS[d]}</label><input type="time" id="h-${d}-a" aria-label="${L.DAYS[d]} start" value="${hhmm(s ? s[0] : 540)}"${s ? '' : ' disabled'}><span>to</span><input type="time" id="h-${d}-b" aria-label="${L.DAYS[d]} end" value="${hhmm(s ? s[1] : 1020)}"${s ? '' : ' disabled'}></fieldset>`; }).join('')}<p class="error" id="hourerr" role="alert"></p><button class="primary">Save hours</button></form></section>
    <section><div><h3>Your records</h3><p class="hint">Records are kept only in this browser. A backup lets you move to another computer or recover if browser data is cleared.</p></div><div class="stack">
      <p>${db.backedUp ? 'Last backup: ' + near(db.backedUp) + '.' : 'No backup yet.'}</p><div class="acts"><button data-act="backup">Download backup</button>${fileButton('f-restore', 'restore', 'Restore a backup', '.json,application/json')}</div>
      <p>Move families to or from a spreadsheet or CRM. An import needs columns for Parent, Phone, Child and Level.</p><div class="acts">${fileButton('f-import', 'import', 'Import CSV', '.csv,text/csv')}<button data-act="csv">Export CSV</button></div>
      ${ui.skipped.length ? `<div class="notice"><p>${plural(ui.skipped.length, 'row was', 'rows were')} not imported:</p><ul>${ui.skipped.slice(0, 20).map(s => `<li>Row ${s.row}: ${s.reason}</li>`).join('')}${ui.skipped.length > 20 ? `<li>and ${ui.skipped.length - 20} more</li>` : ''}</ul></div>` : ''}
      <div class="acts"><button class="danger" data-act="wipe">Delete everything</button></div></div></section>
    <section><div><h3>Appearance</h3></div><p><label for="theme">Colours</label><select id="theme">${options([['', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']], theme())}</select></p></section>
    <section><div><h3>Keyboard shortcuts</h3></div><dl class="keys"><dt><kbd>N</kbd></dt><dd>Add an enquiry</dd><dt><kbd>/</kbd></dt><dd>Search families</dd><dt><kbd>J</kbd> <kbd>K</kbd></dt><dd>Next or previous family</dd></dl></section></div>`;
}

/* ---------- drawing ---------- */
function bannerHTML() {
  if (!canSave) return '<p>This browser is blocking storage, so your changes will be lost when you close the page.</p>';
  if (db.leads.some(l => l.sample)) return `<p>You are exploring with made-up families, and their numbers don't work. <button class="link" data-act="own">Clear them and start my own</button></p>`;
  const since = db.backedUp || Math.min(...db.leads.map(l => l.created));
  if (db.leads.length && Date.now() - since > 7 * L.DAY) return `<p>${db.backedUp ? 'Your last backup was ' + span(Date.now() - since) + ' ago.' : 'You have not backed up your records yet.'} <button class="link" data-act="backup">Download backup</button></p>`;
  return '';
}
function renderChrome() {
  document.body.classList.toggle('starting', !db);
  if (!db) return void ($('#banner').innerHTML = '');
  const now = Date.now(), due = db.leads.filter(l => l.next !== null && l.next <= now).length;
  $('#nav').innerHTML = Object.entries(VIEWS).map(([k, n]) => `<a href="#${k}"${ui.view === k ? ' aria-current="page"' : ''}>${icon(k)}<span>${n}</span>${k === 'followups' && due ? `<span class="badge">${due}<span class="sr"> due</span></span>` : ''}</a>`).join('');
  $('#shift').textContent = L.inShift(now) ? 'On shift until ' + time(L.shiftOn(now).end) : 'Off shift. Next: ' + near(L.nextShift(now));
  document.title = (due ? `(${due}) ` : '') + 'Enrolment Desk';
  const b = bannerHTML(); if ($('#banner').innerHTML !== b) $('#banner').innerHTML = b;
}
function render() {
  renderChrome();
  $('#main').innerHTML = !db ? startHTML() : { followups: followupsHTML, trials: trialsHTML, messages: messagesHTML, results: resultsHTML, settings: settingsHTML }[ui.view]();
  if ($('#log')) syncLog();
}
// Save, redraw, and offer Undo back to the state before this change.
function commit(msg, focus) {
  const before = saved;
  save(); render();
  toast(canSave ? msg : msg + ' This is not saved: storage is blocked.', before);
  const f = $(focus || 'main h2'); if (f && document.activeElement === document.body) f.focus({ preventScroll: true });
}
function syncLog() {
  const d = ui.drafts[ui.id], o = L.OUTCOMES[d.outcome];
  $('#more').hidden = !o;
  if (!o) return;
  $('#nextwrap').hidden = !!o.ends || d.outcome === 'note';
  $('#savenext').hidden = !groups()['Contact now'].some(l => l.id !== ui.id);
  const ms = L.fromInput(d.next);
  $('#nexthint').textContent = !ms ? '' : ms < Date.now() - L.MIN ? 'This time has already passed.' : !L.inShift(ms) ? 'This is outside your working hours.' : '';
}
const toTop = () => { if (matchMedia('(max-width: 859px)').matches) scrollTo(0, 0); };
function show(view) { ui.view = view; if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view); }
function openLead(id) { show('followups'); ui.id = id; ui.form = null; ui.showDetail = true; render(); toTop(); }

/* ---------- actions ---------- */
function messageReady() {
  const gaps = L.blanks($('#msg').value).map(g => TOKENS[g.slice(1, -1)] ? `[${g.slice(1, -1)}]` : g);
  $('#blank').textContent = gaps.length ? `Replace ${gaps.join(' and ')} before you send this. Set these once in Settings.` : '';
  return !gaps.length && $('#msg').value.trim();
}
const actions = {
  undo() {
    if (!undoTo) return;
    db = L.readBackup(JSON.parse(undoTo)); ui.drafts = {}; ui.form = null;
    if (leadById(ui.last)) ui.id = ui.last; // Go back to the family the change was about.
    save(); render(); toast('Undone.'); $('main h2').focus({ preventScroll: true });
  },
  sample() { begin(true, { ...DEFAULT_SETTINGS }); render(); $('main h2').focus(); },
  own() {
    db.leads = db.leads.filter(l => !l.sample);
    db.classes = db.classes.filter(c => !DEFAULT_CLASSES.some(d => d.id === c.id) || db.leads.some(l => l.trial && l.trial.classId === c.id));
    for (const k of ['me', 'centre']) if (db.settings[k] === DEFAULT_SETTINGS[k]) db.settings[k] = '';
    ui.id = null; ui.showDetail = false; ui.drafts = {}; show('settings');
    commit('Sample families cleared. Add your details, then your first enquiry.'); $('#s-me').focus();
  },
  add() { show('followups'); ui.form = 'add'; render(); toTop(); $('#a-parent').focus(); },
  edit() { ui.form = 'edit'; render(); toTop(); $('#a-parent').focus(); },
  back() { ui.form = null; ui.showDetail = false; render(); const r = $('.row[aria-current]'); if (r) r.focus(); },
  'close-form'() { ui.showDetail = ui.form === 'edit'; ui.form = null; render(); },
  open(b) { openLead(b.dataset.id); const r = $('.row[aria-current]'); if (r && r.offsetParent) r.focus({ preventScroll: true }); else $('#detail h2').focus({ preventScroll: true }); },
  'delete'() { const l = leadById(ui.id); ui.last = l.id; db.leads = db.leads.filter(x => x !== l); delete ui.drafts[l.id]; ui.form = null; ui.showDetail = false; ui.id = null; commit(`${l.parent} and ${l.child} deleted.`); },
  whatsapp(a, e) {
    if (!messageReady()) return e.preventDefault();
    const l = leadById(ui.id);
    a.href = `https://wa.me/${l.phone}?text=${encodeURIComponent(ui.drafts[l.id].text)}`;
    pickOutcome('whatsapp');
    toast('Once you have sent it in WhatsApp, choose Save.');
  },
  'copy-msg'() { if (messageReady()) copy($('#msg').value, 'Message copied.'); },
  'copy-phone'() { copy('+' + leadById(ui.id).phone, 'Number copied.'); },
  when(b) { const d = ui.drafts[ui.id]; d.next = L.toInput(L.nextShift(Date.now() + b.dataset.h * L.HOUR)); $('#next').value = d.next; $('#logerr').textContent = ''; syncLog(); },
  book(b) {
    const l = leadById(ui.id), start = +b.dataset.start;
    const slot = L.upcoming(db.classes, db.leads, Date.now()).find(s => s.id === b.dataset.class && s.start === start);
    if (!slot || !L.book(l, slot, Date.now())) { render(); return toast('That class is no longer open. Choose another time.'); }
    useTemplate(l, 'confirm');
    commit(`Trial booked for ${l.child}, ${when(start)}. The confirmation message is ready.`, '#detail h2');
  },
  'cancel-trial'() {
    const l = leadById(ui.id);
    l.history.push({ type: 'cancelled', at: Date.now(), trial: l.trial.start, note: '' });
    l.trial = null; l.stage = 'Contacted'; l.next = L.nextShift(Date.now());
    delete ui.drafts[l.id];
    commit('Trial cancelled and the seat is open again.', '#detail h2');
  },
  noslot() { const l = leadById(ui.id); useTemplate(l, 'noslot1'); render(); $('#msg').focus(); toast('Message ready: ask which times suit them.'); },
  'remove-class'(b) {
    const id = b.dataset.id, held = db.leads.filter(l => l.trial && l.trial.classId === id && l.trial.start > Date.now());
    if (held.length) return toast(`${held.map(l => l.child).join(', ')} has a trial in this class. Cancel that booking first.`);
    db.classes = db.classes.filter(c => c.id !== id); commit('Class removed from the timetable.');
  },
  tpl(b) { ui.tpl = b.dataset.id; render(); $('.tpls [aria-current]').focus({ preventScroll: true }); },
  'new-tpl'() { const t = { id: uid(), name: 'New message', text: 'Hi {parent}, ' }; db.templates.push(t); ui.tpl = t.id; commit('Message added. Give it a name.'); $('#t-name').focus(); $('#t-name').select(); },
  'delete-tpl'() { const t = db.templates.find(x => x.id === ui.tpl); db.templates = db.templates.filter(x => x !== t); refreshDrafts(); commit(`"${t.name}" deleted.`); },
  'reset-tpl'() { db.templates.find(x => x.id === ui.tpl).text = DEFAULT_TEMPLATES.find(x => x.id === ui.tpl).text; refreshDrafts(); commit('Original wording restored.'); },
  token(b) { const t = $('#t-text'); t.focus(); t.setRangeText('{' + b.dataset.token + '}', t.selectionStart, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); },
  'copy-summary'() { copy($('#summary').value, 'Update copied.'); },
  backup() { db.backedUp = Date.now(); save(); download('-backup.json', saved, 'application/json'); render(); toast('Backup downloaded. Keep it somewhere private: it holds parents\' details.'); },
  csv() {
    const rows = [['Parent', 'Phone', 'Child', 'Level', 'Source', 'Need', 'Stage', 'Received (SGT)', 'Next follow-up (SGT)', 'Trial (SGT)', 'Do not contact', 'Last note']];
    const t = ms => (ms ? L.toInput(ms).replace('T', ' ') : '');
    for (const l of db.leads) rows.push([l.parent, '+' + l.phone, l.child, l.level, l.source, l.need, l.stage, t(l.created), t(l.next), t(l.trial && l.trial.start), l.stop ? 'Yes' : 'No', (l.history.findLast(h => h.note) || {}).note]);
    download('.csv', '\ufeff' + rows.map(r => r.map(L.csvCell).join(',')).join('\r\n'), 'text/csv');
    toast(`Exported ${plural(db.leads.length, 'family', 'families')}.`);
  },
  wipe() {
    if (!confirm('Delete every family, class and message from this browser? This cannot be undone without a backup.')) return;
    try { localStorage.removeItem(KEY); sessionStorage.removeItem(DRAFTS); } catch {}
    db = null; saved = null; Object.assign(ui, { id: null, form: null, drafts: {}, skipped: [] }); show('followups'); render(); hideToast(); $('main h2').focus();
  }
};
const files = {
  restore(text) {
    let b = null; try { b = L.readBackup(JSON.parse(text)); } catch {}
    if (!b) return toast('That file is not an Enrolment Desk backup. Choose the .json file you downloaded.');
    db = b; ui.drafts = {}; ui.id = null; ui.showDetail = false; show('followups'); commit(`Restored ${plural(b.leads.length, 'family', 'families')}.`);
  },
  import(text) {
    const r = L.readLeads(text, db.leads, Date.now());
    if (r.missing.length) return toast(`Nothing imported. The first row needs a column named ${r.missing.join(', ')}.`);
    ui.skipped = r.skipped;
    if (!r.added.length) { render(); return toast('Nothing imported. The reasons are listed under Your records.'); }
    db.leads.push(...r.added);
    commit(`Imported ${plural(r.added.length, 'family', 'families')}${r.skipped.length ? `, skipped ${plural(r.skipped.length, 'row')}` : ''}.`);
  }
};
function pickOutcome(k) {
  const l = leadById(ui.id), d = ui.drafts[l.id], next = L.suggestNext(l, k, Date.now());
  d.outcome = k; d.next = next ? L.toInput(next) : '';
  const r = $(`#log input[value="${k}"]`); if (r) r.checked = true;
  $('#next').value = d.next; $('#logerr').textContent = ''; syncLog();
}

document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) actions[b.dataset.act](b, e); });
document.addEventListener('input', e => {
  const t = e.target, d = ui.drafts[ui.id];
  if (t.id === 'search') { ui.query = t.value; $('#list').innerHTML = listHTML(); }
  else if (t.id === 'msg') { d.text = t.value; d.edited = true; $('#blank').textContent = ''; }
  else if (t.id === 'note') d.note = t.value;
  else if (t.id === 'next') { d.next = t.value; syncLog(); }
  else if (t.id === 't-text') {
    const tpl = db.templates.find(x => x.id === ui.tpl), o = DEFAULT_TEMPLATES.find(x => x.id === ui.tpl);
    tpl.text = t.value; $('#preview').innerHTML = previewHTML(tpl); $('#reset-tpl').hidden = !o || o.text === t.value;
  }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.name === 'outcome') pickOutcome(t.value);
  else if (t.id === 'tpl') { useTemplate(leadById(ui.id), t.value); $('#msg').value = ui.drafts[ui.id].text; $('#blank').textContent = ''; }
  else if (t.id === 'lvl') { ui.level = t.value; render(); $('#lvl').focus(); }
  else if (t.id === 'days') { ui.days = +t.value; render(); $('#days').focus(); }
  else if (t.id === 'tplsel') { ui.tpl = t.value; render(); $('#tplsel').focus(); }
  else if (t.id === 't-text') { refreshDrafts(); save(); }
  else if (t.id === 't-name') {
    const tpl = db.templates.find(x => x.id === ui.tpl);
    if (!t.value.trim()) { t.value = tpl.name; return toast('A message needs a name.'); }
    tpl.name = t.value.trim(); save();
    $('.tpls [aria-current]').textContent = tpl.name; $('#tplsel').selectedOptions[0].textContent = tpl.name;
  }
  else if (t.id === 'theme') { try { localStorage.setItem(THEME, t.value); } catch {} document.documentElement.dataset.theme = t.value; }
  else if (/^h-\d$/.test(t.id)) for (const x of 'ab') $(`#${t.id}-${x}`).disabled = !t.checked;
  else if (t.dataset.file && t.files[0]) {
    const text = await t.files[0].text().catch(() => null); t.value = '';
    if (text === null) toast('That file could not be read. Try downloading it again.'); else files[t.dataset.file](text);
  }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const now = Date.now(), v = id => $('#' + id).value.trim(), f = e.target.id;
  if (f === 'startform') {
    const gap = ['b-me', 'b-centre'].find(id => !v(id));
    if (gap) { $('#starterr').textContent = gap === 'b-me' ? 'Add your name so parents know who is writing.' : 'Add the centre name so parents know where you are from.'; return $('#' + gap).focus(); }
    begin(false, { me: v('b-me'), centre: v('b-centre'), fees: '', trialfee: '', location: '' }); render(); $('main h2').focus();
  } else if (f === 'log') {
    const l = leadById(ui.id), d = ui.drafts[l.id];
    if (!d.outcome) return void ($('#logerr').textContent = 'Choose an outcome first.');
    const o = L.OUTCOMES[d.outcome], next = L.fromInput(d.next);
    if (d.outcome === 'note' && !d.note.trim()) { $('#logerr').textContent = 'Write the note first.'; return $('#note').focus(); }
    if (!o.ends && d.outcome !== 'note' && !next) { $('#logerr').textContent = 'Set the next follow-up so this family is not forgotten.'; return $('#next').focus(); }
    L.applyOutcome(l, d.outcome, d.note.trim(), next, now);
    ui.last = l.id;
    delete ui.drafts[l.id];
    const following = e.submitter && e.submitter.value === 'next' && groups()['Contact now'].find(x => x.id !== l.id);
    if (following) { ui.id = following.id; toTop(); scrollTo(0, 0); }
    commit(d.outcome === 'note' ? `Note saved for ${l.parent}.` : l.next ? `Saved. Next follow-up for ${l.parent}: ${near(l.next)}.` : `Saved. No more follow-ups for ${l.parent}.`, '#detail h2');
  } else if (f === 'family') {
    const editing = ui.form === 'edit' ? leadById(ui.id) : null, phone = L.cleanPhone(v('a-phone'));
    const gap = !v('a-parent') ? ['a-parent', "Add the parent's name."] : !phone ? ['a-phone', 'Enter eight digits for Singapore, or the full number with its country code.'] : !v('a-child') ? ['a-child', "Add the child's name."] : null;
    if (gap) { $('#famerr').textContent = gap[1]; return $('#' + gap[0]).focus(); }
    const twin = db.leads.find(l => l !== editing && L.same(l, phone, v('a-child')));
    if (twin) return void ($('#famerr').textContent = `${twin.parent} is already on the list for ${twin.child}. Search for them instead of adding a second record.`);
    const l = editing || { id: uid(), created: now, next: now, stage: 'New', trial: null, stop: false, history: [] };
    Object.assign(l, { parent: v('a-parent'), child: v('a-child'), phone, level: v('a-level'), source: v('a-source'), need: v('a-need') });
    if (!editing) db.leads.push(l);
    ui.id = l.id; ui.form = null; ui.showDetail = true; ui.query = ''; refreshDrafts();
    commit(editing ? 'Details saved.' : `${l.parent} added. The first reply is ready to send.`, '#detail h2');
  } else if (f === 'classform') {
    db.classes.push({ id: uid(), level: v('c-level'), day: +v('c-day'), mins: toMins(v('c-time')), seats: +v('c-seats') }); commit('Class added to the timetable.');
  } else if (f === 'details') {
    for (const [k] of FIELDS) db.settings[k] = v('s-' + k);
    refreshDrafts(); commit('Details saved. Your messages now use them.');
  } else if (f === 'hours') {
    const shifts = L.DAYS.map((_, d) => ($('#h-' + d).checked ? [toMins(v(`h-${d}-a`)), toMins(v(`h-${d}-b`))] : null));
    if (!L.validShifts(shifts)) return void ($('#hourerr').textContent = shifts.some(Boolean) ? 'Each working day needs an end time that is later than its start time.' : 'Choose at least one working day.');
    db.shifts = shifts; commit('Working hours saved. New follow-ups will use them.');
  }
});
document.addEventListener('keydown', e => {
  if (!db || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select')) return;
  const k = e.key.toLowerCase();
  if (k === 'n') { e.preventDefault(); actions.add(); }
  else if (k === '/') { e.preventDefault(); if (ui.view !== 'followups' || ui.showDetail || ui.form) { show('followups'); ui.form = null; ui.showDetail = false; render(); } $('#search').focus(); }
  else if ((k === 'j' || k === 'k') && ui.view === 'followups' && !ui.form) {
    const all = Object.values(groups()).flat(), i = all.findIndex(l => l.id === ui.id), l = all[i + (k === 'j' ? 1 : -1)];
    if (l) actions.open({ dataset: { id: l.id } });
  }
});
function route() { const h = location.hash.slice(1); ui.view = VIEWS[h] ? h : 'followups'; ui.form = null; ui.showDetail = false; render(); scrollTo(0, 0); }
addEventListener('hashchange', () => { if (location.hash === '#main') $('#main').focus(); else route(); });
// Another tab changed the records: use them, so two open tabs don't overwrite each other.
addEventListener('storage', e => {
  if (e.key !== KEY) return;
  saved = e.newValue; db = saved ? L.readBackup(JSON.parse(saved)) : null;
  if (db) L.setShifts(db.shifts);
  if (!db || !ui.form) render(); else renderChrome();
});
// Keep waiting times current without touching anything being typed.
setInterval(() => {
  renderChrome();
  if (db && $('#list') && !$('#list').contains(document.activeElement)) $('#list').innerHTML = listHTML();
  if (db && $('#step')) $('#step').textContent = nextStep(leadById(ui.id));
}, 30000);
// Keep half-written messages and notes through a refresh.
addEventListener('pagehide', () => { try { sessionStorage.setItem(DRAFTS, JSON.stringify(ui.drafts)); } catch {} });

db = load();
if (db) {
  L.setShifts(db.shifts);
  try { ui.drafts = JSON.parse(sessionStorage.getItem(DRAFTS)) || {}; } catch {}
  refreshDrafts();
}
document.documentElement.dataset.theme = theme();
route();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
