import { getSql, isAuthenticated, sendJson, serverConfigured } from '../lib/server.js';
import { ensurePushTables, sendToSubscriptions } from '../lib/push.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!serverConfigured()) {
    return sendJson(res, 500, { error: 'Server is not configured. Set DATABASE_URL, APP_PASSWORD and SESSION_SECRET in Vercel, then redeploy.' });
  }
  if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Locked' });
  try {
    const sql = getSql();
    await ensurePushTables(sql);
    const result = await sendToSubscriptions(sql, {
      title: 'Own 2027',
      body: 'Notifications are working. See you at wake-up.',
      tag: 'test',
      actions: [],
      data: { kind: 'test', url: '/#today' },
    });
    return sendJson(res, 200, { ok: true, sent: result.sent, total: result.total });
  } catch (error) {
    console.error('push test error', error);
    return sendJson(res, 500, { error: 'Could not send. Check DATABASE_URL in Vercel and redeploy.' });
  }
}
