# Own 2027 Planner — Vercel + database edition

Your planner, hosted by you, synced across all your devices through your own
Postgres database. One password unlocks it on each device. No accounts, no
third-party planner service holding your data.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FLakeerKukadia%2Fown-2027-planner&env=APP_PASSWORD,SESSION_SECRET&envDescription=APP_PASSWORD%20is%20the%20password%20you%20unlock%20your%20planner%20with.%20SESSION_SECRET%20is%20any%20long%20random%20string%20(32%2B%20characters).&project-name=own-2027-planner&repository-name=own-2027-planner)

**Deploying your own copy?** Click the button above, then follow the short
setup in [docs/DEPLOY-YOUR-OWN.md](docs/DEPLOY-YOUR-OWN.md) (add your Neon
database, redeploy, install on your phone).
Every person runs their own copy on their own Vercel account, with their own
database, password and data. Sharing this planner means sharing the code,
never sharing a server.

## How it works

- `index.html` — the whole planner (same app as the single-file version).
- `manifest.webmanifest`, `sw.js`, `icons/` — makes it installable: real
  home-screen icon, full-screen launch, and it still opens offline.
- `api/state.js` — reads/writes your planner data in Postgres (one JSONB row,
  version-checked so two devices can't silently overwrite each other).
- `api/login.js` / `api/logout.js` — password unlock; sets a signed, httpOnly
  session cookie (180 days per device).
- `api/push-*.js` / `api/cron-notify.js` / `lib/push.js` — push
  notifications: a morning wake ping and an evening to-do review, sent to
  every device where you enabled them. Subscription and scheduling tables
  are created automatically, like the planner table.
- The browser still keeps a local cache, so it opens instantly and keeps
  working offline; changes sync to the database when you're back online.
  Opening the app on another device pulls the latest from the database.

## Deploy on Vercel (about 5 minutes)

1. **Put this folder in a GitHub repo** (or run `npx vercel` inside it), then
   import it in Vercel as a new project. Framework preset: **Other**. Leave the
   dashboard build command and output directory empty (`vercel.json` supplies
   the small icon-generation step) — Vercel serves `index.html` and turns `api/`
   into serverless functions automatically.
2. **Add the database:** in your Vercel project, open the **Storage** tab →
   **Create Database** → **Neon (Postgres)** → connect it to this project.
   Vercel adds the `DATABASE_URL` environment variable for you. The free tier
   is plenty for one person.
3. **Add two environment variables:** Project → Settings → Environment
   Variables (Production, Preview, Development):
   - `APP_PASSWORD` — the password you'll type to unlock the planner.
     Make it long; it's the only key to your data.
   - `SESSION_SECRET` — a random secret. Generate one with
     `openssl rand -hex 32` (or any long random string, 32+ characters).
4. **Redeploy** (Deployments → ⋯ → Redeploy) so the new variables take effect.
5. Open your Vercel URL, enter your password, do the quick start once. Then
   open the same URL on your phone/laptop/tablet, unlock with the same
   password, and everything is there.
6. **Install it like an app** on each device:
   - **iPhone/iPad (Safari):** Share button → **Add to Home Screen**. You get
     the OWN 2027 icon and full-screen launch, no browser bars.
   - **Android (Chrome):** menu (⋮) → **Install app** (or the install prompt).
   - **Desktop (Chrome/Edge):** install icon in the address bar.
   Installed or not, it opens offline from the local cache and syncs when
   you're back online.

That's it. The database tables are created automatically on first use — no SQL
to run.

## Push notifications (morning wake ping + evening review)

Two notifications, both controlled in **Settings → Notifications**:

- **Morning:** at your wake time (Settings → Targets), if you haven't logged
  getting up yet: *"Up by 6:00 AM. Tap to log you're up."* On Android the
  notification has an **I'm up** button that logs it without opening the app.
  On iPhone there are no notification buttons (an Apple limitation), so
  tapping the notification opens the app and logs the wake for you.
- **Evening:** at the time you pick (default 8:00 PM), only if something is
  still open — to-dos, the frog, or your reflection. A fully closed day gets
  no nag. Tapping opens Today at your to-dos.

Setup, once:

1. **Install the app on your phone first** (step 6 above). This matters on
   iPhone: Apple only allows web push for apps added to the Home Screen
   (iOS 16.4+), never for a Safari tab. Android works installed or in Chrome,
   but installed is the better experience.
2. Open the installed app, unlock, go to **Settings → Notifications** and tap
   **Enable notifications**. Allow the permission prompt. Use **Send test**
   to confirm it arrives. Repeat on each device you want pinged.
3. **Set up the every-minute ping.** Your server only checks the time when
   something calls it, and Vercel's free cron runs at most once a day — far
   too imprecise for a 6:00 AM wake ping. So a free external pinger does it:
   - After enabling notifications, Settings → Notifications shows your
     **cron URL** (`https://your-app.vercel.app/api/cron-notify`) and an
     **Authorization header** with your dispatch secret. Copy both.
   - At [cron-job.org](https://cron-job.org) (free), create a cronjob:
     URL = the cron URL, schedule = **every minute**, and under advanced /
     headers add `Authorization: Bearer <your secret>` exactly as shown.
   - That's the whole mechanism. Each ping checks your devices' local
     times; duplicates are impossible (each notification is recorded before
     sending), so pinging every minute is safe.
   - On **Vercel Pro** you can skip cron-job.org: add a `vercel.json` with
     a per-minute cron and set `CRON_SECRET` (Vercel sends it as the Bearer
     token automatically):
     ```json
     { "crons": [{ "path": "/api/cron-notify", "schedule": "* * * * *" }] }
     ```
     Don't add that file on the Hobby plan — per-minute crons fail Hobby
     deploys, which is why it isn't shipped in this package.

Honest limitations:

- **iPhone:** installed app only (Home Screen, iOS 16.4+), no action
  buttons — tap opens the app and logs the wake. If notifications stop,
  check iOS Settings → Notifications → Own 2027.
- **Timing:** the ping runs every minute and the morning window is wake
  time to +15 minutes, so expect it within about a minute of your wake
  time, not to the second.
- **Other people:** this is a single-user design by intent — one password,
  one planner, one deployment per person. Anyone else who wants it deploys
  their own copy on their own Vercel with their own database and password
  (see docs/DEPLOY-YOUR-OWN.md). Their data never touches your accounts.
- The VAPID keys and dispatch secret are generated for you and stored in
  your database. You can override them with `VAPID_PUBLIC_KEY` /
  `VAPID_PRIVATE_KEY` / `CRON_SECRET` env vars if you ever need to (see
  `.env.example`); changing VAPID keys means re-enabling notifications on
  each device.

## If something looks off

- **Settings → Sync says "Setup incomplete — not syncing yet":** an
  environment variable is missing or the database isn't connected. Check
  `DATABASE_URL` (from the Neon connection), `APP_PASSWORD`, and
  `SESSION_SECRET` (32+ characters) in Vercel, then redeploy. Anything you
  entered meanwhile is safe in that browser and uploads once setup is fixed.
- **It says "Local only" on your Vercel URL:** the API functions didn't
  deploy. Make sure `api/` and `lib/` are in the repo root, framework preset
  is **Other**, and you have not set a build command or output directory yourself (`vercel.json` supplies the small icon-generation build step).
- **Wrong password keeps failing after you changed it:** env var changes need
  a redeploy to take effect (step 4).

## Good to know

- **Already used the single-file version?** Open that copy, Settings → Export
  data. Then in the hosted copy, Settings → Import data. It uploads to the
  database and appears on every device.
- **Two devices at once:** saves are version-checked. If another device saved
  newer data, the stale device refreshes to the latest instead of overwriting
  it, and tells you.
- **Forgot the password?** Change `APP_PASSWORD` in Vercel and redeploy.
  Existing unlocked devices stay unlocked until their session expires or you
  press Lock in Settings. To force every device to re-unlock, also change
  `SESSION_SECRET`.
- **Backups:** Settings → Export data downloads a JSON backup anytime. Neon
  also keeps its own point-in-time history on paid plans.
- **Cost:** Vercel Hobby + Neon free tier = $0 for personal use.
- **Privacy:** your data sits in your Neon database, behind your password.
  Keep the repo private if you prefer, though no secrets are in the code —
  everything sensitive is in Vercel environment variables.
