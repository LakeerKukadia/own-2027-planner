# Set up your own copy

You need free accounts at GitHub and Vercel. Allow about ten minutes.

1. **Create the project.** Press **Deploy with Vercel** in the [README](../README.md). It copies the code to your GitHub account and asks for two values:
   - `APP_PASSWORD`: the password that opens your planner. Make it long, and use it nowhere else.
   - `SESSION_SECRET`: at least 32 random characters. `openssl rand -hex 32` makes one.
2. **Add the database.** In your Vercel project, open **Storage**, add **Neon** and connect it to the project. Leave the variable prefix empty. This adds `DATABASE_URL`.
3. **Redeploy.** Open **Deployments**, choose the latest one, then **Redeploy**. Variables only reach new deployments.
4. **Open your address** and enter your password. The tables are created on first use. If something is missing, the page says what.
5. **Install it on each device.**
   - iPhone and iPad: in Safari, choose Share, then **Add to Home Screen**.
   - Android: in Chrome, open the menu and choose **Install app**.
   - Computer: use the install icon in the address bar of Chrome or Edge.

## Reminders (optional)

1. Open the installed app, go to **Settings > Reminders** and choose **Turn on here**. Do this on each device.
2. Choose **Send a test**.
3. At [cron-job.org](https://cron-job.org), create a job that opens the address shown in Settings every minute, with the header shown there. You only do this once.

## If something is wrong

- **The page asks for a database, password or secret:** add the missing value, then redeploy.
- **The test arrives but reminders do not:** check that the cron-job.org job is running and that its header matches Settings.
- **No reminders on iPhone:** turn them on from the Home Screen app, not from a Safari tab.
- **Forgot the password:** change `APP_PASSWORD` in Vercel and redeploy.

Your data is in your Neon database and on your devices. **Settings > Save a backup** downloads a copy. To stop, delete the Vercel project and the Neon database.
