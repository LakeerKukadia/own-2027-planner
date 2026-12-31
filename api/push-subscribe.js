import { json, owner, sql } from '../lib/server.js';

const zone = (tz) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return String(tz).slice(0, 80); } catch { return 'UTC'; } };

export const POST = owner(async ({ subscription: s, timezone }, req) => {
  if (!/^https:\/\//.test(s?.endpoint) || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return json({}, 400);
  const agent = (req.headers.get('user-agent') || '').slice(0, 300);
  await sql`
    insert into push_subscriptions (endpoint, subscription, timezone, user_agent)
    values (${s.endpoint}, ${JSON.stringify(s)}::jsonb, ${zone(timezone || 'UTC')}, ${agent})
    on conflict (endpoint) do update set subscription = excluded.subscription, timezone = excluded.timezone,
      user_agent = excluded.user_agent, updated_at = now()`;
  return json({});
});

export const DELETE = owner(async ({ endpoint }) => {
  if (typeof endpoint !== 'string') return json({}, 400);
  await sql`delete from push_subscriptions where endpoint = ${endpoint}`;
  return json({});
});
