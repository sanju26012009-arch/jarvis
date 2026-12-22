# Publishing Jarvis on Google Play: what is ready and what is not

This is a checklist, not a promise that Google will accept the app.

## Ready

- An adaptive launcher icon (arc reactor) and a monochrome icon for themed icons.
- A privacy policy page: https://sanju26012009-arch.github.io/jarvis/privacy.html (the app links to it under Settings).
- The web app is a PWA, so it can also be installed from Chrome without the store.

## The big risk: Accessibility and notification access

The phone agent works through an Accessibility service, and "read my notifications" uses a notification listener. Google Play has strict policies for both. Apps that use the Accessibility API for general automation are often rejected unless the service is truly needed and fully disclosed, and some uses are not allowed at all. Read the current "Accessibility API" and "Permissions" policies in the Play Console help before applying, and plan for a review that may say no.

The safest route is a separate "play" build of the app with the Accessibility service and the notification listener removed, leaving the voice assistant, Studio, SMS/call drafts and opening apps. This has NOT been built yet. The full build, with the phone agent, would stay available from GitHub for people who sideload it.

## "High risk" warning from Play Protect

Play Protect shows this for apps that do not come from the Play Store and that ask for powerful access. Jarvis asks for an Accessibility service, notification access and the microphone, and the GitHub builds are debug builds signed with a new key each time. Nothing here can promise the warning will disappear.

What Android app 2.4 changed: it no longer asks for the permissions to send SMS, place calls or list all installed apps. Texts and calls now open the phone's own Messages app and dialer, and you tap Send or Call. Opening apps still works through a narrow query for launchable apps.

What cannot be removed without losing the phone agent: the Accessibility service and notification access. Jarvis does not declare itself an accessibility tool for disabled users, because it is not one.

Ways forward: tap More details, then Install anyway; later, a store build without the Accessibility service and notification listener (see above); and a stable release signing key (see below).

## Still to do before any submission

1. Create a Google Play developer account (there is a one-time fee) and complete the identity checks it asks for.
2. Create a release signing key and keep it private. Today's GitHub builds are debug builds signed with a new key each time; Play needs one stable key, and the key must never be committed to the repository.
3. Build an Android App Bundle (.aab) with a release configuration, and meet the current target API level requirement shown in the Play Console.
4. Fill in the Data safety form honestly: microphone audio, camera pictures and screen text can be sent to Google Gemini; picture descriptions go to Pollinations; nothing is sold; settings stay on the device.
5. Write the store listing, a feature graphic, phone screenshots and a content rating questionnaire.
6. Test on several real phones and fix what breaks. Nothing here has been tested on a real phone yet.
7. Users must bring their own free Gemini key. Say so clearly in the listing, or Google may reject the app as non-functional.

## Wording to avoid

Do not call the app a new AI model, and do not use the names or voices of real films, actors or characters in the listing. The character personalities in the app are original.
