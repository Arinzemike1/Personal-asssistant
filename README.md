# My Assistant

A personal assistant PWA. Jot things down or just say them ("Remind me to call Joe by 12pm on Friday") and get a push notification when it's time.

- **Natural language**: "in 20 minutes", "tomorrow evening", "next Monday at 3:30pm", "on the 5th at 9am". Typing "Remind me to call Joe by 12pm on Friday" gives you **Call Joe** on Friday at 12:00.
- **Voice**: tap the mic and speak. Speech is transcribed on the device and turned into a reminder. If the browser can't transcribe, the app records a voice note you can replay and give a time later.
- **Push notifications**: a notification fires when the reminder is due, with **Mark done** and **Snooze 10 min** buttons on Android and desktop.
- **Local-first**: everything is stored in IndexedDB on your device. There are no accounts and no database.
- **Installable and offline**: works offline once loaded, and can be added to the home screen.

## How reminders reach you

| App state | What fires the notification |
| --- | --- |
| Open (or in a background tab) | The app's own timer. No server needed. |
| Closed / phone locked | A web push, sent by the server at the due time. |

Browsers don't let a closed web app wake itself at a set time, so "notify me while the app is closed" needs something outside the phone to send the push. That job is done by two small, **stateless** API routes plus [Upstash QStash](https://upstash.com/docs/qstash) (a hosted delayed-message queue with a free tier):

1. When you save a reminder, the app sends `{ push subscription, title, due time }` to `POST /api/reminders/schedule`.
2. That route queues a QStash message to be delivered at the due time, labelled with the reminder's id.
3. At the due time QStash calls `POST /api/push/deliver` (signature-verified), which sends the web push.
4. Editing, completing or deleting a reminder cancels or replaces its queued message. The service worker also checks the local database and drops pushes for reminders that changed.

The server stores nothing. The reminder text passes through QStash only until it's delivered. Messages beyond your plan's maximum delay (7 days on the free plan) hop forward automatically.

If QStash isn't configured, everything else still works, and reminders alert you while the app is open.

## Setup

```bash
npm install
cp .env.example .env.local
```

1. **VAPID keys** (for web push). Generate them and put them in `.env.local`:

   ```bash
   npx web-push generate-vapid-keys
   ```

   Set `VAPID_SUBJECT` to a `mailto:` address you own.

2. **QStash**: create a free account at [console.upstash.com](https://console.upstash.com/qstash). Copy `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY` into `.env.local`.

3. Run it:

   ```bash
   npm run dev
   ```

QStash can't reach `localhost`. To test closed-app pushes locally, either run the [QStash local dev server](https://upstash.com/docs/qstash/howto/local-development) and point `QSTASH_URL` at it, or expose your dev server with a tunnel and set `APP_URL` to the tunnel URL. The easiest option is to deploy.

## Deploy (Vercel)

```bash
npx vercel
```

Add the same environment variables in the Vercel project settings (`vercel env add …`). `APP_URL` is optional: it defaults to your production domain.

## Install on your phone

- **iPhone (iOS 16.4+)**: open the site in Safari, tap **Share → Add to Home Screen**, then open the app from the home screen and turn on notifications in Settings. iOS only allows web push for apps added to the home screen.
- **Android**: open in Chrome, tap **Install** (or the menu → *Install app*), then turn on notifications.

Use **Settings → Test** to confirm push works end to end.

## Project layout

```
app/
  page.tsx, layout.tsx, manifest.ts   App shell + PWA manifest
  api/push/config      Tells the client whether push/scheduling is configured
  api/push/test        Sends a test push
  api/push/deliver     QStash callback → sends the web push
  api/reminders/schedule   Queue / cancel a reminder's push
components/            UI (hero, list, composer, voice overlay, sheets)
hooks/                 Speech recognition, recorder, local alarms, install
lib/
  db.ts                Dexie (IndexedDB) schema
  parse.ts             Natural-language → { title, dueAt } (chrono-node)
  push.ts              Client push subscription + sync with the server
  actions.ts           Create / update / complete / delete reminders
  server/push.ts       web-push + QStash helpers (server only)
public/sw.js           Service worker: offline cache, push display, actions
scripts/gen-icons.mjs  Regenerates the app icons
```

## Notes and limits

- Data lives on one device and isn't synced. Clearing site data or uninstalling the app erases it.
- Speech transcription uses the browser's built-in engine (Chrome/Android, Safari/iOS). On some browsers that engine sends audio to the vendor's servers.
- The push endpoints are open, as suits a personal app. They only accept real browser push-service endpoints, but anyone who knows your URL could queue messages against your QStash quota. Add an access key if you share the deployment.
