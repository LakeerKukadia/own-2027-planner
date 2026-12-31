# Deploy your own Own 2027 Planner

This planner is self-hosted on purpose. There is no shared account and no
central service holding everyone's data. You deploy your own copy, on your
own Vercel account, with your own database and your own password. Nobody
else can see your planner, including whoever shared this with you.

Time: about 10 minutes. Cost: $0 on the Vercel Hobby and Neon free tiers
for personal use.

## What you need

- A free [Vercel](https://vercel.com) account
- A free [GitHub](https://github.com) account (to hold your copy of the code)
- Optional, for push notifications: a free
  [cron-job.org](https://cron-job.org) account

## 1. Get your copy of the code

Fork or copy this repository into your own GitHub account, or download the
zip and push it to a new repo of your own. Public or private both work; no
secrets live in the code.

## 2. Import it into Vercel

1. In Vercel, **Add New → Project** and import your repo.
2. Framework preset: **Other**. Leave the dashboard build command and output
   directory empty (`vercel.json` supplies the small icon-generation step).
3. Deploy. You will get a URL like `your-planner.vercel.app`. It will not
   sync yet. That is expected; the next two steps fix it.

## 3. Add your database

In your Vercel project: **Storage → Create Database → Neon (Postgres)**,
then connect it to this project. Vercel adds the `DATABASE_URL` environment
variable for you. You never paste a connection string by hand, and there is
no SQL to run. Tables are created automatically on first use.

## 4. Set your password and session secret

Project → **Settings → Environment Variables**. Add both, for Production,
Preview and Development:

| Name | Value |
| --- | --- |
| `APP_PASSWORD` | The password you will type to unlock your planner on each device. Make it long. It is the only key to your data. |
| `SESSION_SECRET` | A long random string, 32+ characters. On Mac/Linux run `openssl rand -hex 32`. No terminal? Use any password generator and paste a 64-character random string. |

Then **redeploy** (Deployments → ⋯ → Redeploy) so the variables take effect.

## 5. Open it and make it yours

Open your Vercel URL, unlock with your password, and do the quick start:
name, wake time, monthly spend, your 2027 goal, dream time, one thing you
are quitting. Open the same URL on your other devices, unlock with the same
password, and everything is already there.

## 6. Install it on your phone

- **iPhone/iPad:** open your URL in Safari → Share → **Add to Home Screen**.
  You get the OWN 2027 icon, full-screen launch, and offline opening.
- **Android:** open in Chrome → menu → **Install app**.
- **Desktop:** Chrome/Edge install icon in the address bar.

## 7. Turn on push notifications (optional)

Two notifications: a morning wake ping at your wake time (tap to log that
you are up) and an evening review of anything still open.

1. Install the app on your phone first (step 6). On iPhone this is
   required: Apple only allows web push for Home Screen apps.
2. In the installed app: **Settings → Notifications → Enable
   notifications**, allow the prompt, then **Send test**.
3. Set up the every-minute ping. Vercel's free plan cannot run a job every
   minute, so a free pinger checks the time for you:
   - Settings → Notifications shows your **cron URL** and an
     **Authorization header**. Copy both.
   - At cron-job.org, create a cronjob: URL = your cron URL, schedule =
     every minute, and in the advanced/header settings add the
     Authorization header exactly as shown.
4. Repeat step 2 on every device you want pinged. The cron job is set up
   once, not per device.

## Your data, your rules

- Your data lives in your Neon database and in your browser's local cache.
  It syncs between your devices and works offline in between.
- **Settings → Export data** downloads a JSON backup any time. Keep one.
- Forgot your password? Change `APP_PASSWORD` in Vercel and redeploy.
- Want to stop? Delete the Vercel project and the Neon database. Gone.

## Troubleshooting

- **"Setup incomplete — not syncing yet"** in Settings → Sync: a variable
  from steps 3–4 is missing, or you have not redeployed since adding them.
  Anything you typed meanwhile is safe in that browser and uploads once
  setup is fixed.
- **"Local only" on your Vercel URL:** the `api/` and `lib/` folders are
  not at the repo root, or a dashboard build command/output directory overrides
  `vercel.json`. Fix and
  redeploy.
- **No notifications on iPhone:** you enabled them in a Safari tab instead
  of the installed app, or iOS Settings → Notifications → Own 2027 is off.
  Open the installed app and enable again.
- **Notifications stopped entirely:** check your cron-job.org job is still
  enabled and its Authorization header matches Settings → Notifications.
