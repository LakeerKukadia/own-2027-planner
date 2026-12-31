import { randomBytes } from 'node:crypto';
import webpush from 'web-push';
import { sql } from './server.js';

/* Keys are created once and kept in app_config, unless environment variables replace them. */
async function config(key, make) {
  await sql`insert into app_config (key, value) values (${key}, ${JSON.stringify(make())}::jsonb) on conflict (key) do nothing`;
  return (await sql`select value from app_config where key = ${key}`)[0].value;
}

export async function vapidKeys() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  return publicKey && privateKey ? { publicKey, privateKey } : config('vapid', () => webpush.generateVAPIDKeys());
}

export const pingSecret = async () =>
  process.env.CRON_SECRET || (await config('dispatch_secret', () => ({ secret: randomBytes(32).toString('hex') }))).secret;

export const devices = () => sql`select endpoint, subscription, timezone from push_subscriptions order by created_at`;

export async function send(device, payload) {
  const keys = await vapidKeys();
  try {
    await webpush.sendNotification(device.subscription, JSON.stringify(payload), {
      TTL: 3600, urgency: 'high', timeout: 10000,
      vapidDetails: { subject: process.env.VAPID_SUBJECT || 'mailto:planner@example.com', ...keys },
    });
    return true;
  } catch (error) {
    // 404 and 410 mean the browser dropped this subscription, so forget it.
    if ([404, 410].includes(error.statusCode)) await sql`delete from push_subscriptions where endpoint = ${device.endpoint}`;
    else console.error('push failed:', error.statusCode || error.message);
    return false;
  }
}
