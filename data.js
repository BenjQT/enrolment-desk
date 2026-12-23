// Starting messages, classes and made-up families. Everything here can be changed inside the app.
const DEFAULT_TEMPLATES = [
  { id: 'first', name: 'First reply', text: "Hi {parent}, this is {me} from {centre}. Thank you for asking about Science classes for {child} ({level}).\n\nMay I ask what you'd most like help with: understanding the topics, answering techniques, or exam preparation? I can then suggest a trial class that fits." },
  { id: 'noanswer', name: 'After a missed call', text: "Hi {parent}, this is {me} from {centre}. I just tried calling about Science classes for {child}.\n\nWhen would be a good time to talk? I'm also happy to answer questions here if that's easier." },
  { id: 'noslot1', name: 'No trial slot works: ask', text: "Thanks for letting me know, {parent}. Let's find something that fits {child}'s week.\n\nWhich two days are usually easiest, and is it better before or after 5pm?" },
  { id: 'noslot2', name: 'No trial slot works: next step', text: "Thank you, {parent}. I'll check those times with our Singapore team and message you by {promise}.\n\nIf a seat opens at one of the current times first, would you like me to tell you about that too?" },
  { id: 'confirm', name: 'Confirm a trial', text: "Hi {parent}, {child}'s trial class is booked.\n\n{trial}\n{location}\n\nPlease bring a pencil case and a recent Science paper if you have one. If anything changes, just reply here." },
  { id: 'remind', name: 'Remind before a trial', text: "Hi {parent}, a quick reminder that {child}'s Science trial is on {trial}.\n\n{location}\n\nCan you still make it? If not, I can help you find another time." },
  { id: 'after', name: 'After the trial', text: "Hi {parent}, thank you for bringing {child} to the trial class.\n\nHow did {child} find it? If it felt like a good fit, I can go through the regular class times and how to enrol." },
  { id: 'missed', name: 'Missed the trial', text: "Hi {parent}, we missed {child} at the trial class. I hope everything is all right.\n\nWould you like me to find another time?" },
  { id: 'price', name: 'Concern: price', text: "That's fair to ask, {parent}. Our fees are {fees}.\n\nA good way to decide is to let {child} try one class first ({trialfee}). You can see how the teacher explains things before you commit. Would you like me to check the next trial times?" },
  { id: 'timing', name: 'Concern: timing', text: "I understand, {parent}. School weeks fill up fast.\n\nIs it the day, the time or the travel that makes it hard for {child}? Once I know, I can check what else we have." },
  { id: 'deciding', name: 'Concern: still deciding', text: "Of course, {parent}, please take your time.\n\nIs there anything about the class, teacher or schedule that would help you decide? I can check back on {promise}, or wait to hear from you if you prefer." },
  { id: 'close', name: 'Last message', text: "Hi {parent}, I haven't been able to reach you about Science classes for {child}, so I'll stop messaging for now.\n\nIf you'd like to look at this again later, reply here any time and I'll pick it up." }
];

const DEFAULT_CLASSES = [
  { id: 'c1', level: 'P3', day: 6, mins: 540, seats: 3 },
  { id: 'c2', level: 'P4', day: 6, mins: 660, seats: 2 },
  { id: 'c3', level: 'P5', day: 3, mins: 960, seats: 2 },
  { id: 'c4', level: 'P5', day: 6, mins: 840, seats: 3 },
  { id: 'c5', level: 'P6', day: 2, mins: 1020, seats: 2 },
  { id: 'c6', level: 'P6', day: 6, mins: 600, seats: 1 },
  { id: 'c7', level: 'S1', day: 4, mins: 1050, seats: 3 },
  { id: 'c8', level: 'S2', day: 5, mins: 1050, seats: 3 },
  { id: 'c9', level: 'S3', day: 1, mins: 1110, seats: 2 },
  { id: 'c10', level: 'S4', day: 6, mins: 900, seats: 2 }
];

const DEFAULT_SETTINGS = { me: 'Alex', centre: 'Sample Science Centre', fees: '', trialfee: '', location: '' };

function sampleLeads(now) {
  const { MIN, HOUR, DAY, nextShift, upcoming, book } = Logic;
  const mk = (n, parent, child, level, source, need, ago, history, extra) => ({
    id: 's' + n, sample: true, parent, child, level, source, need,
    // Singapore numbers never start with 0, so these cannot reach anyone.
    phone: '65000000' + String(n).padStart(2, '0'),
    created: now - ago, stage: 'New', next: now - ago, trial: null, stop: false,
    history: history.map(([type, before, note]) => ({ type, at: now - before, note: note || '' })), ...extra
  });
  const leads = [
    mk(1, 'Mdm Tan', 'Wei Jie', 'P5', 'Website form', 'Loses marks on open-ended questions', 6 * MIN, []),
    mk(2, 'Priya', 'Anika', 'S3', 'Facebook ad', 'Wants help with chemistry topics', 24 * MIN, []),
    mk(3, 'Mr Lim', 'Hui Min', 'P6', 'Google ad', 'PSLE preparation', DAY, [['noanswer', DAY - 9 * MIN]], { stage: 'Contacted', next: now - 40 * MIN }),
    mk(4, 'Siti', 'Danish', 'P4', 'Referral', 'Finds the topics confusing', 3 * DAY, [['whatsapp', 3 * DAY - 14 * MIN], ['deciding', 2 * DAY, 'Comparing with a centre nearer home. Likes small classes.']], { stage: 'Deciding', next: now - 5 * MIN }),
    mk(5, 'Mrs Wong', 'Ethan', 'S1', 'Website form', 'New to secondary Science', 2 * DAY, [['whatsapp', 2 * DAY - 7 * MIN], ['callback', DAY, 'Prefers a call after dinner.']], { stage: 'Contacted', next: nextShift(now + 2 * HOUR) }),
    mk(6, 'Grace', 'Chloe', 'P5', 'Facebook ad', 'Wants more confidence before exams', 4 * DAY, [['whatsapp', 4 * DAY - 22 * MIN]], { stage: 'Contacted' }),
    mk(7, 'Mr Kumar', 'Arjun', 'S2', 'Referral', 'Grades dropped this term', 8 * DAY, [['whatsapp', 8 * DAY - 11 * MIN], ['booked', 7 * DAY], ['attended', DAY, 'Enjoyed the class. Parent asked about term dates.']], { stage: 'Trial attended', next: nextShift(now + DAY) }),
    mk(8, 'Mdm Lee', 'Xin Yi', 'P6', 'Website form', 'PSLE preparation', 15 * DAY, [['whatsapp', 15 * DAY - 5 * MIN], ['booked', 14 * DAY], ['attended', 10 * DAY], ['enrolled', 9 * DAY]], { stage: 'Enrolled', next: null }),
    mk(9, 'Farah', 'Iman', 'P3', 'Google ad', 'First time trying tuition', 12 * DAY, [['noanswer', 12 * DAY - 30 * MIN], ['notnow', 11 * DAY, 'Will look again next year.']], { stage: 'Not now', next: null })
  ];
  const slot = upcoming(DEFAULT_CLASSES, leads, now + DAY).find(s => s.level === 'P5');
  book(leads[5], slot, now);
  leads[5].history[1].at = now - 3 * DAY;
  return leads;
}
