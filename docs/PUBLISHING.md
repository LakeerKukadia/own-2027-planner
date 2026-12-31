# Publishing this so other people can deploy their own copy

The model: one public template repo. Each person forks/copies it, deploys
to their own Vercel, connects their own Neon database, sets their own
password. Their data never touches your accounts, and you run no server,
hold no user data, and pay nothing for their usage.

## One-time setup

1. Create a GitHub repo (e.g. `own-2027-planner`) and push this folder.
   Make sure no `.env` file is committed; `.gitignore` already covers it.
2. In the repo settings, tick **Template repository** so people get a
   "Use this template" button.
3. Decide on a licence and add a `LICENSE` file. MIT is the usual choice
   if you want anyone to use and modify it freely; no licence means people
   technically have no rights to reuse the code. This is your call.
4. Put the deploy button below at the top of the README, replacing
   `LakeerKukadia/own-2027-planner` with your repo. It clones the
   repo into the visitor's GitHub account, creates their Vercel project,
   and prompts them for the two environment variables.

```md
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FLakeerKukadia%2Fown-2027-planner&env=APP_PASSWORD,SESSION_SECRET&envDescription=APP_PASSWORD%20is%20the%20password%20you%20unlock%20your%20planner%20with.%20SESSION_SECRET%20is%20any%20long%20random%20string%20(32%2B%20characters).&project-name=own-2027-planner&repository-name=own-2027-planner)
```

Note: the button sets up the project and variables, but each person still
adds their Neon database from the Vercel Storage tab and redeploys. That
is steps 2–3 in `docs/DEPLOY-YOUR-OWN.md`. Link that guide right under the
button; it is written for the person deploying, not for you.

## What to tell people

- It is free to run on Vercel Hobby + Neon free tiers.
- Their data is theirs: their Vercel, their database, their password.
- Push notifications need the installed app on iPhone and a free
  every-minute cron-job.org ping, both covered in the guide.
- Updates: when you improve the template, their copy does not auto-update.
  They pull your changes into their fork and redeploy; their database and
  data carry over. Say this up front so nobody expects silent updates.

## Support boundaries worth stating

Self-hosting means their deployment problems are theirs. A short note in
the README ("shared as-is, no support, issues welcome") saves you from
becoming the help desk for other people's Vercel accounts.
