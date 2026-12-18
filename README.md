# Jarvis

A free voice assistant in the style of Tony Stark's J.A.R.V.I.S. It runs in the browser, and on Android it can also work your phone, always with your permission.

- Open it: https://sanju26012009-arch.github.io/jarvis/
- Android app (Android only): https://github.com/sanju26012009-arch/jarvis/releases/download/latest/Jarvis.apk
- User manual: https://claude.ai/artifact/1AqnseG77dV3nwQa2CjnmD
- Windows laptop helper: `jarvis_pc.py`

## What it does

- Real-time voice conversation, camera and screen vision, and hand gestures.
- Drafts for WhatsApp, email, calendar and maps; notes, memory, taught commands, video upload.
- Android app: real SMS and calls, opening apps, reading notifications, and multi-step jobs inside other apps. Texts, calls and screen control each ask first.
- Missions and research: it looks up how to do a hard task and plans from the tools it really has.
- Skills: Jarvis writes new abilities for itself, and nothing runs until you read the code and approve it.
- Self-update, 30 voices, five personalities, two brains and five themes.

## Setup

You need a free Gemini API key from Google AI Studio. Paste it inside Jarvis under More, then Settings. Never commit a key to this repository.

## Honest status

Version 4 and the Android app have been tested only against stand-ins for Google, Windows and the phone. The app file builds in GitHub Actions, but it has not yet been run with a real key on a real phone or laptop.

The Android app is signed with a new key on every build, so uninstall the old one before installing a new one. iPhone cannot allow native phone control; the web version still works there. Jarvis has no features for getting into other people's phones, accounts or Wi-Fi.
