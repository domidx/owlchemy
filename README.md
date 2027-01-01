# Owlchemy

A private habit check-in app for Android. It asks short Yes/No questions at surprise times during the day,
lets you add context with follow-up options, and shows you the patterns.

The name plays on "alchemy": nobody knows yet whether it turns data into gold, and the owl is there to keep
things wise.

<p>
  <img src="screenshots/home.png" alt="Home screen with two example habits" width="260">
  <img src="screenshots/home-dark.png" alt="Home screen in the dark theme" width="260">
</p>

## Purpose

Many habits are hard to see from the inside. Owlchemy helps you observe them: what happens, when, and what
tends to go with it. It tracks any habit you can put as a Yes/No question, for example "Did you stretch since
the last check-in?" It is a personal diary tool, not medical advice or treatment.

## How it works

1. **Create a habit** with one or more Yes/No questions. Each question can have follow-ups (such as Mood or
   Where were you) with your own options.
2. **Choose the rhythm:** which weekdays, 0 to 10 check-ins a day and the minimum gap between them.
3. **Answer** when a reminder arrives, or tap **Right now** at any time. Several follow-up options can be
   picked, and you can add a note.
4. **Look back** in an end-of-day overview, the History list and the Summary.

<p>
  <img src="screenshots/habit-setup.png" alt="Habit setup screen" width="260">
  <img src="screenshots/check-in.png" alt="Check-in screen" width="260">
</p>

## Features

- Up to 10 habits, each with its own questions and schedule
- Reminders at random times within your day, planned 14 days ahead; they work offline
- A morning message (use the built-in ones or your own) and an optional end-of-day overview
- History grouped by day, collapsible, with Yes/No totals, editing and deleting
- Update check against this repository's releases, at launch and from Settings > About
- Summary per habit and question: a heatmap of Yes by weekday and time of day, and follow-up bars
- Drag and drop to reorder questions, follow-ups and options
- Export and import of habits and history as a JSON file
- A view of the upcoming reminder schedule (behind two confirmations) and a log of past reminders
- Light, dark or system theme
- English text, kept in one file so other languages can be added

<p>
  <img src="screenshots/history.png" alt="History table" width="260">
  <img src="screenshots/summary.png" alt="Summary with heatmap and follow-up bars" width="260">
  <img src="screenshots/settings.png" alt="Settings screen" width="260">
</p>

*Screenshots show example data.*

## Privacy

- No account and no server. Your data stays on the phone.
- Android cloud backup is turned off for the app.
- Your habits and answers are never sent anywhere. The only network request asks GitHub for the latest
  release number, at launch and when you tap **Check for update**. As with any web request, GitHub sees your
  IP address.
- Export files are plain text and include your notes, so store them somewhere private.

## Install

Requires Android 8.0 or newer.

1. On your phone, download `owlchemy.apk` from the [latest release](../../releases/latest).
2. Open it and allow installing unknown apps. If Android blocks it because of developer verification, see
   [Google's guide](https://developer.android.com/developer-verification/guides).

The app tells you when a newer release exists; it does not install it by itself. To update, install the newer APK over the old one. **Uninstalling erases your data**, so export first.

## Build your own

You can build your own APK with GitHub Actions. The only tool needed on your computer is one to create a
signing key.

### 1. Fork and create a signing key

Fork this repository, then create a key with Java's `keytool`:

```bash
keytool -genkeypair -keystore owlchemy.p12 -storetype PKCS12 -alias owlchemy \
  -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Owlchemy"
base64 -w0 owlchemy.p12    # on macOS: base64 -i owlchemy.p12
```

The alias must be `owlchemy`. Keep the key file and password safe and **never commit them**. Without the same
key, a new build cannot be installed over the old one.

### 2. Add two repository secrets

In Settings > Secrets and variables > Actions:

| Name | Value |
|------|-------|
| `KEYSTORE_BASE64` | the output of the `base64` command |
| `KEYSTORE_PASSWORD` | the password you chose |

### 3. Build

Open the Actions tab (enable workflows on a fork), choose **Build APK** and **Run workflow**. The APK is
attached to the run as `owlchemy-apk`, and the first build of each `package.json` version is also published
under Releases. To publish a new release, raise the version number.

An APK signed with your key cannot be installed over one signed with another key. Export your data,
uninstall, install and import.

## Good to know

- Android may deliver reminders a few minutes late to save battery.
- Open the app at least once every two weeks so it can plan further reminders.
- With many habits and reminders, only the nearest 450 are scheduled at a time.

## What's in the repository

| Path | Contents |
|------|----------|
| `src/app.js` | Screens and navigation |
| `src/plan.js`, `src/reminders.js` | When reminders happen and how they are scheduled |
| `src/summary.js`, `src/log.js` | Summary counts and the past-reminder log |
| `src/store.js`, `src/backup.js` | Saved data, export and import |
| `src/update.js` | Checks for a newer release |
| `src/locales/en.json` | All text shown in the app |
| `www/` | Page, styles and logo |
| `assets/res/` | Android icons |
| `scripts/prepare-android.sh` | Adjustments to the generated Android project |
| `.github/workflows/build.yml` | Builds, signs and releases the APK |
| `screenshots/` | Images used in this README |

Built with [Capacitor](https://capacitorjs.com/) and plain JavaScript. The Android project is generated during
the build and is not stored here.

## Development

With Node.js 24:

```bash
npm install
npm run build    # bundles src/ into www/app.js
```

The version shown in the app comes from `package.json`.
