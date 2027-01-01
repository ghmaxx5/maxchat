<p align="center"><img src="docs/icon.png" width="104" alt="MaxChat logo"></p>
<h1 align="center">MaxChat</h1>
<p align="center">Private chats, plans and calls in one place. No phone number needed.<br>An Android messenger by <b>MaxTech</b>.</p>
<p align="center"><a href="https://github.com/ghmaxx5/maxchat/releases/latest/download/MaxChat.apk"><b>Download for Android</b></a> &nbsp;·&nbsp; <a href="https://github.com/ghmaxx5/maxchat/releases">All versions</a></p>

<p align="center"><img src="docs/chats.webp" width="24%" alt="Chat list"> <img src="docs/chat.webp" width="24%" alt="A chat"> <img src="docs/poll.webp" width="24%" alt="A group poll"> <img src="docs/capsule.webp" width="24%" alt="A time capsule"></p>

## What it does

**Everyday messaging**
- One-to-one and group chats with read ticks, replies, reactions, edits, stickers and voice notes
- Voice and video calls, group calls for up to 6 people, and screen sharing
- Status updates, folders, scheduled messages and disappearing messages
- Messages written offline are sent when the internet is back

**What makes it different**
- **MID, not your number.** People add you with a six-character Max ID
- **Time capsules.** Write something today that nobody can open before the day you choose. The server holds it back
- **Together.** Shared tasks and plans inside a chat
- **Polls** that settle the plan in the group
- **Catch up** on what you missed in a busy group
- **An eclipse theme** you slide between light and dark

**Privacy and safety**
- Messages, photos, voice notes, files, polls and group names are encrypted on the device. This has not been audited by an outside party
- App lock, blocking, reporting, and a moderation page with warnings, limits, bans and one appeal
- Database rules with 143 automated checks

## How it's built

| Part | Made with |
| --- | --- |
| App | Plain JavaScript and CSS bundled with esbuild, no UI framework |
| Android | Capacitor 6 with native Java for calls, notifications, screen sharing and background delivery |
| Backend | Firebase Authentication and Cloud Firestore |
| Calls | WebRTC, with signalling through Firestore |
| Wake-ups | Firebase Cloud Messaging through a small Google Apps Script |

- `src/`: the app's code and styles
- `android/`: the Android project and its native code
- `firestore.rules`: who can read and write what
- `tests/`: checks for those rules
- `push/`: the script that wakes a closed phone

## Run it yourself

This copy has placeholders instead of MaxChat's live keys, so it needs a Firebase project of your own.

1. Create a Firebase project with Authentication (email and Google) and Cloud Firestore.
2. Put your project's values in `src/js/fb.js`, `src/js/account.js`, `.firebaserc` and `android/app/src/main/res/values/firebase.xml`, and your own admin email in `firestore.rules`.
3. Set up the wake-up script by following `push/README.md`, then put its address in `src/js/push.js`.
4. Build it:

```bash
npm install
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

To run the rules checks, start the Firebase emulators and then `npm test`.

## Installing the app

MaxChat isn't in the Play Store yet, so Android asks once for permission to install it. Download it only from this page.

## Rights

© 2027 MaxTech. All rights reserved. You're welcome to read the code. Please ask before you copy, change or redistribute it.
