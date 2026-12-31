# Keel: a 2027 planner you host yourself

One goal, a short list each morning, and a weekly score from what you log. It runs on your own Vercel project with your own Postgres database, opens with one password, stays in step on every device and keeps working offline.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FLakeerKukadia%2Fown-2027-planner&env=APP_PASSWORD,SESSION_SECRET&envDescription=APP_PASSWORD%20is%20the%20password%20you%20open%20your%20planner%20with.%20SESSION_SECRET%20is%20any%20long%20random%20string%20(32%2B%20characters).&project-name=own-2027-planner&repository-name=own-2027-planner)

Setting up your own copy? Follow [docs/DEPLOY-YOUR-OWN.md](docs/DEPLOY-YOUR-OWN.md). Everyone runs their own copy, with their own database and password.

## Moving from the first version

- The first time you open this version, it copies your planner over. The old data stays in its own table (`planner_state`), and this version never changes it.
- If you use the old version again after that, the planner tells you and offers to copy the newer entries in.
- Your environment variables, sign-in, reminder devices and cron-job.org job carry on as they are.
- Backup files from the first version can be restored in **Settings > My data**.
- Amounts keep the $ sign they were entered with. Change the currency in **Settings > About me**. Amounts are not converted.

## How syncing works

- Every field is its own entry in the database, so edits on two devices are merged. If both change the same field, the one that syncs last wins.
- Changes save on the device first and reach the database about a second later. Offline changes wait and sync when the device reconnects.
- Other devices update when you open them, and about every 45 seconds while you use them.

## Reminders

- **Wake-up:** at your wake-up time, unless you already logged it. On Android, "I am up" logs it without opening the app. On iPhone, tapping the reminder opens the app and logs it.
- **Evening check:** only when a to-do, the hard thing or the question is still open.

Turn them on in **Settings > Reminders** on each device. On iPhone and iPad, add the planner to the Home Screen first.

Vercel's free plan cannot check the time every minute, so a free job at [cron-job.org](https://cron-job.org) does it. Settings shows the address and header to copy.

A database that is queried every minute never sleeps and would use up Neon's free monthly allowance. The reminder check therefore keeps the schedule in memory and reads the database about once an hour, or when a reminder is due. This is why a change to your reminder times can take up to an hour to apply.

## Security

- One password, compared in constant time. After 8 wrong tries from one network, sign-in is blocked there for 15 minutes.
- Sessions last 180 days in a signed cookie that scripts cannot read. To sign every device out, change `SESSION_SECRET` and redeploy.
- **Settings > Sign out** also clears the copy on that device.

## Files

| Path | What it does |
| --- | --- |
| `public/` | The app: `app.js`, `style.css`, `sw.js` for offline use and reminders, fonts and icons. There is no build step. |
| `api/session.js` | Sign-in and sign-out |
| `api/sync.js` | Reads and writes planner entries |
| `api/earlier.js` | Reads the planner from the first version, once |
| `api/push-*.js`, `api/cron-notify.js` | Reminders |
| `lib/` | Database, sessions, and the rules for which reminder is due |
| `test/` | Tests for those rules: `npm test` |

The daily lines, questions and hints are at the top of `public/app.js`, under "content you can edit". After changing files in `public/`, also raise the number in `CACHE` in `public/sw.js`.

The code is under the MIT License. The fonts, Bricolage Grotesque and Figtree, are under the SIL Open Font License.
        
