import { getSql, isAuthenticated, readJsonBody, sendJson, serverConfigured } from '../lib/server.js';
import { ensurePushTables } from '../lib/push.js';

function validTimezone(tz) {
  if (!tz || typeof tz !== 'string' || tz.length > 80) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }
  if (!serverConfigured()) {
    return sendJson(res, 500, { error: 'Server is not configured. Set DATABASE_URL, APP_PASSWORD and SESSION_SECRET in Vercel, then redeploy.' });
  }
  if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Locked' });

  let body;
  try {
    body = await readJsonBody(req, 50_000);
  } catch {
    return sendJson(res, 400, { error: 'Invalid request' });
  }

  const sub = body && body.subscription;
  if (req.method === 'DELETE') {
    if (!body || typeof body.endpoint !== 'string' || !body.endpoint) {
      return sendJson(res, 400, { error: 'endpoint is required' });
    }
  } else if (
    !sub || typeof sub !== 'object' ||
    typeof sub.endpoint !== 'string' || !sub.endpoint.startsWith('https://') ||
    !sub.keys || typeof sub.keys.p256dh !== 'string' || typeof sub.keys.auth !== 'string'
  ) {
    return sendJson(res, 400, { error: 'A valid push subscription is required' });
  }

  try {
    const sql = getSql();
    await ensurePushTables(sql);

    if (req.method === 'DELETE') {
      await sql`DELETE FROM push_subscriptions WHERE endpoint = ${body.endpoint}`;
      return sendJson(res, 200, { ok: true });
    }
    const timezone = validTimezone(body.timezone);
    const userAgent = String(req.headers?.['user-agent'] || '').slice(0, 300) || null;
    await sql`
      INSERT INTO push_subscriptions (endpoint, subscription, timezone, user_agent)
      VALUES (${sub.endpoint}, ${JSON.stringify(sub)}::jsonb, ${timezone}, ${userAgent})
      ON CONFLICT (endpoint) DO UPDATE
      SET subscription = EXCLUDED.subscription,
          timezone = EXCLUDED.timezone,
          user_agent = EXCLUDED.user_agent,
          updated_at = now()`;
    return sendJson(res, 200, { ok: true, timezone });
  } catch (error) {
    console.error('push subscribe error', error);
    return sendJson(res, 500, { error: 'Database error. Check DATABASE_URL in Vercel and redeploy.' });
  }
}
