# Enrolment Desk

A follow-up desk for tuition centres. It shows which parent to contact next, prepares the WhatsApp message, books the trial class and keeps a record of every call and chat.

**[Open the app](https://enrolment-desk.vercel.app)** and choose "Explore with made-up families" to look around.

![The follow-up screen: families in order of urgency on the left, one family's next step, message and trial times on the right](docs/screenshot.jpg)

## What it does

- **Follow-ups:** puts new enquiries first, states the next step for each family, and suggests follow-up times inside your working hours. Unanswered calls are spaced further apart each time.
- **Messages:** 12 editable replies for first contact, reminders and common concerns. A message with a missing detail, such as fees, will not open in WhatsApp.
- **Trials:** tracks weekly classes and seats, and stops a full class from being booked.
- **Results:** shows bookings by source, how quickly families were contacted, and a daily update to paste to the team.
- **Records:** imports and exports CSV, downloads and restores backups, and undoes changes.

It works on phones, works offline after the first visit, and can be installed from the browser.

## Where the data is kept

Records stay in the browser you use. There is no account, server or tracking, and records do not sync between devices or people. Download a backup regularly from Settings: clearing browser data deletes the records.

WhatsApp opens with the message filled in, and you press send yourself.

## Run it yourself

Open `index.html` in a browser. There is nothing to install or build.

Run the tests with Node 20 or later:

```
node --test
```

| File | Purpose |
|---|---|
| `logic.js` | Rules for scheduling, booking, import and backup |
| `data.js` | Starting messages and made-up families |
| `app.js` | Screens and actions |
| `sw.js` | Offline support |
| `voice-receptionist/` | Setup of the test phone receptionist, which runs in ElevenLabs |

Each push to `main` deploys to Vercel. A copy also goes to [GitHub Pages](https://benjqt.github.io/enrolment-desk/) once the tests pass. Records saved at one address do not appear at the other.
