# Aura — phone and PC assistant

Aura is a liquid-glass voice assistant for Android and desktop browsers. The live app is hosted at [fintaep.github.io/aura-assistant-pwa](https://fintaep.github.io/aura-assistant-pwa/). The separate public deployment repo contains only Aura app and build files; the original `Personal-Ai` repository remains private.

## Install

### Android phone (hands-free companion)

1. Open the [latest Aura Android APK](https://github.com/fintaep/aura-assistant-pwa/releases/latest/download/Aura-Android.apk) on your Android phone and install it. Android may ask you to allow installs from your browser.
2. Open Aura, open **Settings → Voice & contacts**, and tap **Use phone contacts**. Allow Contacts.
3. Tap **Start hands-free listening**. Allow microphone and notifications, then allow **Display over other apps**. Keep the ongoing **Aura is listening** notification visible; its Stop button turns listening off.
4. Say “Hey Aura, what time is it?”, “Hey Aura, remind me in 30 minutes to take a break”, “Hey Aura, call Alex”, “Hey Aura, message Alex hello”, or “Hey Aura, put my phone on silent”.

Calls open the phone dialer unless direct-call permission has been granted. SMS opens the message composer for review unless the user has granted SMS permission. Silent mode requires Android Do Not Disturb access. Contact names are matched against the device address book after permission.

### Windows PC

Open the [Aura app](https://fintaep.github.io/aura-assistant-pwa/) in Edge or Chrome and choose **Install app** from Aura or the browser menu. Allow microphone when you tap the mic button. Browser voice, reminders and selected voice are stored on that PC. Android hands-free wake phrase, phone calls, SMS and DND controls require the Android phone companion.

## Commands included

- Tell the current time.
- Set a reminder for a number of minutes; Android notifications can arrive while the app is closed.
- Call or message a contact by name (Android).
- Set or clear silent mode (Android after special DND access approval).
- “Hey Aura” wake phrase with a native orb overlay (Android).
- On desktop, use the mic button for foreground speech recognition and the text field for commands.

Voice settings include device voices, speech rate, pitch and preview. The reminder list and contact shortcuts stay local to each device; there is no cross-device sync or AI backend yet. This build does not understand arbitrary open-ended requests.

## Android background behavior and privacy

Hands-free listening runs as a foreground microphone service and displays an ongoing notification while active. Android requires the user to start microphone listening from the visible app and grant permissions. System battery controls or force-stop can stop it; reopen Aura and start listening again. Android does not guarantee a third-party app can listen indefinitely in every device state. Speech recognition is provided by the Android recognition service and may use the network depending on device settings. Aura does not send contacts to an Aura server.

## Build from source

Open `android-app` in Android Studio with JDK 17 and Android SDK 35, or run `gradle -p android-app assembleDebug`. The public GitHub workflow builds the APK and publishes it to the latest release when app files change.
