import crypto from 'node:crypto';
import * as webpush from 'web-push';
import { ensureTable } from './server.js';

/* Push notification storage + dispatch helpers.
   Tables are created on first use, like planner_state — no SQL for the
   owner to run. VAPID keys and the cron dispatch secret are generated
   once and stored in app_config unless env vars override them. */

export async function ensurePushTables(sql) {
  await ensureTable(sql);
  await sql`
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      subscription JSONB NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'UTC',
      user_agent TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS push_sent (
      kind TEXT NOT NULL,
      local_date TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (kind, local_date, endpoint)
    )`;
}

async function getOrCreateConfig(sql, key, makeValue) {
  const inserted = await sql`
    INSERT INTO app_config (key, value)
    VALUES (${key}, ${JSON.stringify(makeValue())}::jsonb)
    ON CONFLICT (key) DO NOTHING
    RETURNING value`;
  if (inserted[0]) return inserted[0].value;
  const rows = await sql`SELECT value FROM app_config WHERE key = ${key}`;
  return rows[0] ? rows[0].value : null;
}

export async function getOrCreateVapid(sql) {
  const envPublic = process.env.VAPID_PUBLIC_KEY || '';
  const envPrivate = process.env.VAPID_PRIVATE_KEY || '';
  if (envPublic && envPrivate) return { publicKey: envPublic, privateKey: envPrivate };
  return getOrCreateConfig(sql, 'vapid', () => webpush.generateVAPIDKeys());
}

export async function getOrCreateDispatchSecret(sql) {
  if (process.env.CRON_SECRET) return process.env.CRON_SECRET;
  const stored = await getOrCreateConfig(sql, 'dispatch_secret', () => ({
    secret: crypto.randomBytes(32).toString('hex'),
  }));
  return stored && stored.secret ? stored.secret : '';
}

export function secretMatches(candidate, expected) {
  if (!candidate || !expected || typeof candidate !== 'string') return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function listSubscriptions(sql) {
  return sql`
    SELECT endpoint, subscription, timezone, user_agent
    FROM push_subscriptions
    ORDER BY created_at ASC`;
}

/* Claim the (kind, date, endpoint) slot before sending so repeated cron
   pings can never double-send. Returns true only for the first claim. */
export async function claimSend(sql, kind, localDate, endpoint) {
  const rows = await sql`
    INSERT INTO push_sent (kind, local_date, endpoint)
    VALUES (${kind}, ${localDate}, ${endpoint})
    ON CONFLICT (kind, local_date, endpoint) DO NOTHING
    RETURNING kind`;
  return rows.length > 0;
}

async function configureWebPush(sql) {
  const vapid = await getOrCreateVapid(sql);
  const subject = process.env.VAPID_SUBJECT || 'mailto:planner@example.com';
  webpush.setVapidDetails(subject, vapid.publicKey, vapid.privateKey);
  return vapid;
}

export async function sendToSubscription(sql, row, payload) {
  await configureWebPush(sql);
  try {
    await webpush.sendNotification(row.subscription, JSON.stringify(payload), {
      TTL: 60 * 60,
      urgency: 'high',
    });
    return { ok: true, pruned: false };
  } catch (error) {
    const status = error && error.statusCode;
    if (status === 404 || status === 410) {
      /* The browser dropped this subscription (uninstalled, permission
         revoked, endpoint rotated). Forget it. */
      await sql`DELETE FROM push_subscriptions WHERE endpoint = ${row.endpoint}`;
      return { ok: false, pruned: true, status };
    }
    console.error('push send error', status || '', error && error.message);
    return { ok: false, pruned: false, status: status || 0 };
  }
}

export async function sendToSubscriptions(sql, payload) {
  const rows = await listSubscriptions(sql);
  let sent = 0;
  let pruned = 0;
  for (const row of rows) {
    const result = await sendToSubscription(sql, row, payload);
    if (result.ok) sent++;
    if (result.pruned) pruned++;
  }
  return { sent, total: rows.length, pruned };
}

/* ---------- pure scheduling helpers (unit-tested) ---------- */

export function timeToMinutes(t) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(t || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function formatTime12(t) {
  const mins = timeToMinutes(t);
  if (mins === null) return String(t || '');
  const h24 = Math.floor(mins / 60);
  const ap = h24 >= 12 ? 'PM' : 'AM';
  const h = h24 % 12 || 12;
  return `${h}:${String(mins % 60).padStart(2, '0')} ${ap}`;
}

export function localParts(now, timezone) {
  let tz = timezone || 'UTC';
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now);
  } catch {
    tz = 'UTC';
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now);
  }
  const get = (type) => parts.find((p) => p.type === type)?.value || '00';
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  return { date, minutes, timezone: tz };
}

export function notifySettings(state) {
  const settings = (state && state.settings) || {};
  const notify = settings.notify || {};
  return {
    wake: timeToMinutes(settings.wake) !== null ? settings.wake : '06:00',
    morning: notify.morning !== false,
    evening: notify.evening !== false,
    eveningTime: timeToMinutes(notify.eveningTime) !== null ? notify.eveningTime : '20:00',
  };
}

export function eveningBody(state, localDate) {
  const day = (state && state.days && state.days[localDate]) || {};
  const openTodos = ((state && state.todos) || []).filter(
    (t) => t && !t.done && (!t.due || t.due <= localDate)
  ).length;
  const frogAlive = !day.frogDone;
  const reflectionBlank = !String(day.reflection || '').trim();
  if (!openTodos && !frogAlive && !reflectionBlank) return null; /* day closed — no nag */
  const bits = [];
  if (openTodos) bits.push(`${openTodos} to-do${openTodos === 1 ? '' : 's'} open`);
  if (frogAlive) bits.push('frog still alive');
  if (reflectionBlank) bits.push('reflection not written');
  const sentence = bits.join(' · ');
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}. Tap to close the day.`;
}

/* Which notifications are due for one subscription right now.
   Returns [{kind, localDate, payload}] — dedupe happens in the caller
   via claimSend before anything is sent. */
export function dueNotifications(state, timezone, now = new Date()) {
  const { date, minutes } = localParts(now, timezone);
  const cfg = notifySettings(state);
  const day = (state && state.days && state.days[date]) || {};
  const due = [];

  const wakeMin = timeToMinutes(cfg.wake);
  if (cfg.morning && !day.wakeTime && minutes >= wakeMin && minutes <= wakeMin + 15) {
    due.push({
      kind: 'morning',
      localDate: date,
      payload: {
        title: 'Own 2027',
        body: `Up by ${formatTime12(cfg.wake)}. Tap to log you're up.`,
        tag: `morning-${date}`,
        actions: [{ action: 'wake', title: "I'm up" }],
        data: { kind: 'morning', url: '/?action=wake#today' },
      },
    });
  }

  const eveningMin = timeToMinutes(cfg.eveningTime);
  if (cfg.evening && minutes >= eveningMin && minutes <= eveningMin + 45) {
    const body = eveningBody(state, date);
    if (body) {
      due.push({
        kind: 'evening',
        localDate: date,
        payload: {
          title: 'Own 2027',
          body,
          tag: `evening-${date}`,
          actions: [{ action: 'open', title: 'Review' }],
          data: { kind: 'evening', url: '/?action=evening#today' },
        },
      });
    }
  }

  return due;
}
