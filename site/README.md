# KAIROZ mobile guide

## Android

Find a successful run in [KAIROZ development checks](https://github.com/fintaep/aura-assistant-pwa/actions/workflows/kairoz-development.yml?query=branch%3Akairoz-development). Sign in to GitHub to download the **kairoz-android-debug** artifact. Extract the ZIP to get the development APK. Debug signatures can differ between builds. Back up local data before changing installations.

The app opens its packaged interface. The public website may have an older version and uses separate storage. The Android app needs an installed speech engine for spoken replies. A Tamil (India) voice pack improves the chance of Tamil playback. The engine controls which voices are available.

## Voice

- Tap the microphone for one question. Tap again to cancel. Settings has an offline input option for Android 12 or later with an installed English (India) speech model. It only controls the microphone button.
- In Settings, open Custom voice commands. Assign a phrase such as “Innaikku enna plan” to Daily briefing. Say that phrase with the mic button or type it. This uses local tasks and expenses.
- Hands-free listening runs separately with a visible notification. Enable it in Settings, grant the requested device permissions, and say “Hey Kairoz, what time is it?” Stop listening from Settings or the Android notification.

## Reminders and calendars

Use Add reminder to choose a future time. Allow Android notifications for alerts outside the app. Android can delay alarms and a phone restart clears scheduled alarms. In a browser, keep the app open for reminder checks.

Expand Manage upcoming reminders to remove one or open a 30 minute calendar draft. On the web, import the downloaded calendar file into your calendar. Review the time before saving.

## Data and connectivity

The interface, notes and custom commands work without a model. General AI answers require a reachable model. Cloud fallback is optional and may send conversation context, saved memories and matching documents. Hands-free cloud consent is separate. Local browser storage is unencrypted. Use Settings to create a passphrase-protected backup.
