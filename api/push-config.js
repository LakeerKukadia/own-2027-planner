import { getSql, isAuthenticated, sendJson, serverConfigured } from '../lib/server.js';
import { ensurePushTables, getOrCreateDispatchSecret, getOrCreateVapid } from '../lib/push.js';

/* Owner-only: the VAPID public key the browser subscribes with, plus the
   cron dispatch secret so Settings can show the ping setup to copy. */
export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!serverConfigured()) {
    return sendJson(res, 500, { error: 'Server is not configured. Set DATABASE_URL, APP_PASSWORD and SESSION_SECRET in Vercel, then redeploy.' });
  }
  if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Locked' });
  try {
    const sql = getSql();
    await ensurePushTables(sql);
    const vapid = await getOrCreateVapid(sql);
    const dispatchSecret = await getOrCreateDispatchSecret(sql);
    const rows = await sql`SELECT COUNT(*)::int AS count FROM push_subscriptions`;
    return sendJson(res, 200, {
      publicKey: vapid.publicKey,
      dispatchSecret,
      subscriptions: rows[0] ? rows[0].count : 0,
    });
  } catch (error) {
    console.error('push config error', error);
    return sendJson(res, 500, { error: 'Database error. Check DATABASE_URL in Vercel and redeploy.' });
  }
}
