# Voice receptionist (test)

An AI phone receptionist for parents who have not replied on WhatsApp. It runs in ElevenLabs, not in this app. This folder is a copy of its setup: pushing a change here does not change the live agent.

**Try it:** open the app, choose "Explore with made-up families", open Mdm Tan and choose "Talk to the receptionist".

**Status:** browser test only. No phone number is connected, and it cannot read or update Enrolment Desk.

## Setup

- **Instructions:** [prompt.md](prompt.md)
- **Voice:** Jessica (`cgSgspJ2msm6clMCkdW9`)
- **Tools:** `end_call`, `voicemail_detection`
- **Timezone:** Asia/Singapore
- **Limits:** 20 conversations a day, one at a time; recordings kept for 30 days

First message:

> Hi, is this {{parent_name}}? I'm an AI assistant calling from {{centre_name}} about your Science class enquiry for {{child_name}}. Is now a good time?

Voicemail message:

> Hi {{parent_name}}, this is an AI assistant calling from {{centre_name}} about your recent class enquiry. Please reply to our WhatsApp message when you have a moment. Thank you.

Notes saved after each call: `call_outcome`, `requested_time`, `questions_for_team`.

## Names in the test agent

The public ElevenLabs talk page does not fill in `{{...}}` fields and stops with "Missing required dynamic variables". The test agent therefore has sample details written in. For real calls, use the text here and send all five fields with each call: `parent_name`, `child_name`, `child_level`, `child_need`, `centre_name`.

## Before calling real parents

- Get the centre's approval, a Singapore phone number and the correct class times.
- Confirm Singapore's current Do Not Call and consent rules.
- Confirm who answered before saying the child's name.
- Add a login and a shared database to Enrolment Desk, and keep the calling keys on a server.
