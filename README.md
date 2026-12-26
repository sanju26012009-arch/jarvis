# Jarvis

A free voice assistant in the style of Tony Stark's J.A.R.V.I.S. It runs in the browser, and on Android it can also work your phone, always with your permission.

- Open it: https://sanju26012009-arch.github.io/jarvis/
- Android app (Android only): https://github.com/sanju26012009-arch/jarvis/releases/download/latest/Jarvis.apk
- User manual: https://claude.ai/artifact/1AqnseG77dV3nwQa2CjnmD
- Windows laptop helper: `jarvis_pc.py`

## What it does

- Real-time voice conversation, camera and screen vision, and hand gestures.
- Drafts for WhatsApp, email, calendar and maps; notes, memory, taught commands, video upload.
- Android app: writing texts and starting calls (the phone's own Messages app and dialer open with everything filled in and you tap Send or Call), opening apps, reading notifications, and multi-step jobs inside other apps. Texts, calls and screen control each ask first.
- Skydive-style phone control (v8, Android app): an "Ask Jarvis" Quick Settings tile, "show me where the NFC setting is" (a glowing frame on the real screen), plain commands such as open an app, back, scroll, torch, volume or a timer that run at once with no AI wait, and you can speak or type corrections while a phone job is running.
- Echo guard and health check (v9): Jarvis holds the microphone back while it talks, so it no longer hears itself and answers itself. Strict (the default) never listens while Jarvis talks, so tap the orb to interrupt; Smart also lets a clearly louder voice break in; Off is for earphones. Change it under More. More, Voice and health check explains in plain words what is wrong (key, microphone, connection, phone permissions). Android app 2.4 no longer asks for the SMS, call or all-apps permissions.
- Training (v9): Jarvis cannot be retrained like a big AI model, but it can be taught. Tanglish commands such as "youtube open pannu", "amma ku call pannu" or "10 nimisham timer vai" run at once on the Android app with no AI wait; you can add your own quick words (shortcuts), install starter commands (good morning, study mode, movie mode and more), and say "train yourself on me" for a short interview that fills its memory. More, Training.
- Faster phone jobs and Muse-style upgrades (v10): Meta's Muse models are paid and cannot run inside Jarvis, so v10 copies their working methods on the free Gemini key instead. A phone job plans up to four steps at once, waits only until the screen stops changing, and can set the torch, volume, brightness, alarm and timer directly. Wi-Fi, Bluetooth and similar switches ("wifi off", "bluetooth on pannu") are flipped through the Quick Settings tile and checked, with no AI wait; if that cannot be proven it hands over to the AI. "Contemplate" lets three reasoners work on a hard question at once and merges one checked answer; "delegate" runs up to four lookups at the same time; routes that worked are remembered on your device (never what you typed) and offered next time. More, Training also adds five more routines (plan my day, weekly review, focus mode, trip plan, catch me up).
- Phone-agent upgrades from two demo videos (v11): "Get me ready for bed" (or "paduka poren") sets a wake-up alarm, goes silent and dims the screen in one go, and there are movie, silent, morning and normal scenes too. "Find the cheapest AirPods" asks three stores at the same time, shows the cheapest and never pays. Whenever a phone job reaches a Pay, Buy or Place order button it stops and waits for your yes, even if Safe mode is off, and it never types card numbers, PINs, OTPs or passwords. A game helper looks at the screen and plays slow games (puzzle, board, card, tap; not fast arcade games). Reminders by clock time ("remind me tomorrow at 8 am", "kal aath baje yaad dilana", "naalaiku kaalai 8 manikku ninaivu paduthu") are also put into the Clock app when they are less than a day away, so they ring even when Jarvis is closed. A My rules box (More, Training) keeps your own name, language and habits, such as "Call me Boss. Answer in Tanglish."
- Memory power (v8): up to 500 facts with categories and importance, search ("what is my sister's name?"), short summaries of past chats, optional learning from your own words, and copy-and-paste backup and restore.
- Missions and research: it looks up how to do a hard task and plans from the tools it really has.
- Skills: Jarvis writes new abilities for itself, and nothing runs until you read the code and approve it.
- Self-update, 30 voices, twelve personalities (butler, Friday, friend, calm, hype, Santa, Captain, Thunder, Spy, Coder, Teacher, Storyteller), two brains and six themes. The character personalities are original; each picks a matching voice from the 30 that Gemini offers. Jarvis does not copy any real actor's voice.
- Santa mode and the Christmas look: red and green, gentle snow, a deep jolly voice.
- Studio: pictures from a free online service (the description is sent to Pollinations) and code written by Gemini, with Run for HTML and JavaScript inside a sandbox that has no network, plus Copy and a saved history.
- Phone agent (Android app): it reads the screen, plans one step at a time, taps, types and checks the result, with a caption bar and a red STOP button. It can change settings, play music or video, and open apps. It never types passwords or one-time codes.
- Cooler and faster: the orb is capped at about 30 frames a second, draws nothing while hidden, has a Battery saver switch, and the app goes to standby after a quiet spell.
- Background captions: when Jarvis is in another app, what you and Jarvis say shows in its notification (and on the overlay bar when screen control is on).
- Orb look: a black screen with a turning dotted sphere and a one-word state label. The arc reactor screen is still available under Settings, Look.
- Hey Jarvis (Android app, off by default): say "Hey Jarvis" and the job together, such as "Hey Jarvis, open YouTube and play funk music". A white ring shows each tap Jarvis makes.

## Setup

You need a free Gemini API key from Google AI Studio. Paste it inside Jarvis under More, then Settings. Never commit a key to this repository.

## Honest status

Jarvis is an assistant built on Google's free Gemini models, with its own tools. It is not a new AI model, and it is not GPT, Claude or any other product. Its answers are only as good as the Gemini models behind it and the free limits of your key.

Version 8 and Android app 2.3 have been tested only against stand-ins for Google, Windows and the phone. The app file builds in GitHub Actions, but it has not yet been run with a real key on a real phone or laptop. The picture service, Hey Jarvis, the background notification captions, the Ask Jarvis tile, the glowing "show me where" frame, steering a running job, memory learning with the real Gemini and the phone agent on real apps are untested live. Skydive itself is a Mac app from OpenAI with no official Android version; Jarvis borrows its ideas and is not a copy of it.

The Android app is signed with a new key on every build, so uninstall the old one before installing a new one. Play Protect may block the install because the app uses Accessibility and notification access; the manual explains how to get past that. Hey Jarvis mutes notification sounds while it listens, and on older phones the speech recogniser may send audio to Google. iPhone cannot allow native phone control; the web version still works there. Jarvis has no features for getting into other people's phones, accounts or Wi-Fi.

Privacy policy: [privacy.html](https://sanju26012009-arch.github.io/jarvis/privacy.html). Notes on a possible Play Store release: [PLAYSTORE.md](PLAYSTORE.md).
