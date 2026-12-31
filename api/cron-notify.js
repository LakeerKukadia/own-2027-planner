import { ensureTable, getSql, sendJson, serverConfigured } from '../lib/server.js';
import {
  claimSend,
  dueNotifications,
  ensurePushTables,
  getOrCreateDispatchSecret,
  listSubscriptions,
  secretMatches,
  sendToSubscription,
} from '../lib/push.js';

/* Scheduled dispatch. Vercel Hobby cron is once-a-day and imprecise, so an
   external pinger (cron-job.org, free) calls this every minute with the
   dispatch secret. Each call checks every subscribed device's local time
   and sends whatever is due; push_sent guarantees no duplicates however
   often it is pinged. */
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }
  if (!serverConfigured()) {
    return sendJson(res, 500, { error: 'Server is not configured. Set DATABASE_URL, APP_PASSWORD and SESSION_SECRET in Vercel, then redeploy.' });
  }

  const authHeader = String(req.headers?.authorization || '');
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  let querySecret = '';
  try {
    querySecret = new URL(req.url, 'http://localhost').searchParams.get('secret') || '';
  } catch { /* ignore */ }
  const candidate = bearer || querySecret;
  if (!candidate) return sendJson(res, 401, { error: 'Missing dispatch secret' });
  if (process.env.CRON_SECRET && !secretMatches(candidate, process.env.CRON_SECRET)) {
    return sendJson(res, 401, { error: 'Wrong dispatch secret' });
  }

  try {
    const sql = getSql();
    await ensurePushTables(sql);
    await ensureTable(sql);

    if (!process.env.CRON_SECRET) {
      const expected = await getOrCreateDispatchSecret(sql);
      if (!secretMatches(candidate, expected)) {
        return sendJson(res, 401, { error: 'Wrong dispatch secret' });
      }
    }

    const stateRows = await sql`SELECT data FROM planner_state WHERE id = 'main'`;
    const state = stateRows[0] ? stateRows[0].data : null;
    const subscriptions = await listSubscriptions(sql);
    const now = new Date();
    const sent = [];

    for (const sub of subscriptions) {
      for (const due of dueNotifications(state, sub.timezone, now)) {
        const claimed = await claimSend(sql, due.kind, due.localDate, sub.endpoint);
        if (!claimed) continue; /* already sent for this device today */
        const result = await sendToSubscription(sql, sub, due.payload);
        sent.push({
          kind: due.kind,
          date: due.localDate,
          timezone: sub.timezone,
          delivered: result.ok,
          pruned: result.pruned,
        });
      }
    }

    return sendJson(res, 200, { ok: true, checked: subscriptions.length, sent });
  } catch (error) {
    console.error('cron notify error', error);
    return sendJson(res, 500, { error: 'Database error. Check DATABASE_URL in Vercel and redeploy.' });
  }
}
