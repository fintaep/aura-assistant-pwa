# Aura — phone and PC assistant

Aura is a liquid-glass voice assistant for Android and desktop browsers. The live app is hosted at [fintaep.github.io/aura-assistant-pwa](https://fintaep.github.io/aura-assistant-pwa/). The separate public deployment repo contains only Aura app and build files; the original `Personal-Ai` repository remains private.

## Install

### Android phone (hands-free companion)

1. Open the [latest Aura Android APK](https://github.com/fintaep/aura-assistant-pwa/releases/latest/download/Aura-Android.apk) on an Android 6.0+ phone and install it. It appears as **Aura Assistant Mobile** and can sit alongside older Aura install attempts. Android may ask you to allow installs from your browser.
2. Open Aura, open **Settings → Voice & contacts**, and tap **Use phone contacts**. Allow Contacts.
3. Tap **Start hands-free listening**. Allow microphone and notifications, then allow **Display over other apps**. Keep the ongoing **Aura is listening** notification visible; its Stop button turns listening off.
4. Say “Hey Aura, what time is it?”, “Hey Aura, remind me in 30 minutes to take a break”, “Hey Aura, call Alex”, “Hey Aura, message Alex hello”, “Hey Aura, put my phone on silent”, or ask a general question.

Calls open the phone dialer unless direct-call permission has been granted. SMS opens the message composer for review unless the user has granted SMS permission. Silent mode requires Android Do Not Disturb access. Contact names are matched against the device address book after permission.

### iPhone

Open the [Aura app](https://fintaep.github.io/aura-assistant-pwa/) in Safari, tap **Share → Add to Home Screen**. iOS does not install APK files. The PWA supports chat and browser-based reminders; Android-only always-on wake phrase and phone controls are unavailable on iPhone.

### Windows PC

Open the [Aura app](https://fintaep.github.io/aura-assistant-pwa/) in Edge or Chrome and choose **Install app** from Aura or the browser menu. Allow microphone when you tap the mic button. Browser voice, reminders and selected voice are stored locally on that PC. Android hands-free wake phrase, phone calls, SMS and DND controls require the Android phone companion.

## AI and commands

General questions are sent to the OVHcloud AI Endpoints chat-completions API, which runs the Qwen3.5-397B-A17B model. Aura uses anonymous access, so no API key is embedded in the public app. OVHcloud documents an anonymous limit of 2 requests per minute, per IP and model; the shared free endpoint can be throttled or become unavailable. Requests can take time. Do not send passwords or sensitive information in general chat.

Aura keeps recent AI chat context in memory in the browser tab; it is not synced between devices. Device commands are handled locally: time, minute reminders, saved-contact calls/messages, and silent mode. The model cannot trigger device actions or claim that it did. Voice recognition uses the browser or Android speech-recognition service, then general question text is sent to OVHcloud AI. Contact lists, reminder lists, and device actions are not included in those AI requests.

## Android background behavior

Hands-free listening runs as a foreground microphone service and displays an ongoing notification while active. Android requires the user to start microphone listening from the visible app and grant permissions. System battery controls or force-stop can stop it; reopen Aura and start listening again. Android does not guarantee a third-party app can listen indefinitely in every device state. The microphone service can restart listening after each phrase, but it is not a dedicated low-power hotword chip.

## Build from source

Open `android-app` in Android Studio with JDK 17 and Android SDK 35, or run `gradle -p android-app assembleDebug`. The public GitHub workflow builds the APK and publishes it to the latest release when app files change.



