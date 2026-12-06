# AcademicOrbit — mobile app

The Android and iOS app of [AcademicOrbit](https://www.academicorbit.com), the
academic network for researchers. It uses the same Supabase backend as the
website (the Mumbai project), so posts, messages, requests and workspaces are
the same on the phone and on the web.

Built with Expo SDK 58 (React Native 0.88, Expo Router, TypeScript).

## What is in the app

- **Home**: the Feed, writing a post (papers, datasets, questions, … with files,
  co-authors, abstract and full-paper access), comments, saving, sharing,
  reporting, topics.
- **My Network**: invitations, connections, Requests (collaboration,
  connection, mentorship, full paper access), Researchers, Mentorship and
  Find collaborators.
- **Alerts**: notifications, live.
- **Menu**: profile, Search, Discover (published research), Messages,
  Workspaces, the research assistant, Settings and, for admins, the admin
  console.
- **Messages**: direct, collaboration and workspace chats with pictures, files,
  voice messages, typing, edit, pin and delete.
- **Workspaces**: tasks, milestones, files, members, Jitsi meetings,
  recordings (their details) and updates.

## Run it on your phone

You need Node.js 22.13+ or 24.3+ (not 23 or 25), Git, and the **Expo Go** app
for SDK 58 on the phone (from https://expo.dev/go).

1. Install the packages:

   ```bash
   npm install
   ```

2. Create `.env.local` in this folder (it is ignored by git):

   ```bash
   EXPO_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<the publishable key>
   EXPO_PUBLIC_TURNSTILE_SITE_KEY=<the Turnstile site key>
   EXPO_PUBLIC_SITE_URL=https://www.academicorbit.com
   ```

   Only public values belong here — the same ones the website sends to every
   browser. **Never** put a service-role or secret key in the app.

3. Start it and scan the QR code with Expo Go (phone and computer on the same
   Wi-Fi):

   ```bash
   npx expo start --clear
   ```

## Good to know

- Sign-up, log-in and password reset need the Cloudflare Turnstile bot check,
  as on the website. Without `EXPO_PUBLIC_TURNSTILE_SITE_KEY` the app shows a
  warning on those screens.
- Discover and the research assistant use the website's `/api/research` and
  `/api/assistant`, signed in with the member's own session.
- ORCID verification and meeting recording are done on the website.
- Push notifications (6 Dec 2026) work only in the installed app (the APK
  below), not in Expo Go. The app saves the phone's push token with
  `register_push_token`; the database then sends a push for every new
  notification and chat message (the website project's
  `supabase/migrations/20261206000000_push_notifications.sql`).

## Build an APK (6 Dec 2026)

The APK is built on Expo's servers (EAS Build), so Android Studio is not
needed. Once:

1. An Expo account (https://expo.dev/signup), then:

   ```bash
   npm install -g eas-cli
   eas login
   eas init
   ```

   `eas init` writes the project's id into `app.json`; commit that change.

2. Firebase (for push notifications): a project at
   https://console.firebase.google.com with an Android app
   `com.academicorbit.app`. Put its `google-services.json` in this folder
   (git ignores it) and send it and `.env.local` to EAS:

   ```bash
   eas env:set preview --name GOOGLE_SERVICES_JSON --type file --value google-services.json --visibility sensitive
   eas env:push preview --path .env.local
   ```

3. Firebase → Project settings → Service accounts → *Generate new private
   key*. Upload that JSON on expo.dev → the project → Credentials → Android
   `com.academicorbit.app` → *FCM V1 service account key*. It is a secret:
   keep it out of this folder and never commit it.

Then, every time:

```bash
eas build -p android --profile preview
```

EAS prints a link and a QR code for the APK. The `preview` profile in
`eas.json` makes an APK and counts the version code up by itself.

## Checks

```bash
npx tsc --noEmit
npx expo export --platform android
```
