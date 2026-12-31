import { ensureTables, json, missing, same, sql } from '../lib/server.js';
import { devices, pingSecret, send } from '../lib/push.js';
import { message, settings, windows } from '../lib/reminders.js';

/* An outside pinger calls this every minute. A database that is queried every minute never
   sleeps and would use up a free plan, so the schedule is kept in memory for an hour and the
   database is only read again when a reminder is due. */
const HOUR = 36e5;
let plan = null;

async function schedule() {
  if (plan && Date.now() - plan.at < HOUR) return plan;
  await ensureTables();
  const rows = await sql`select k, v from keel_items where k in ('ready', 'wake') or k like 'remind/%'`;
  plan = {
    at: Date.now(),
    secret: await pingSecret(),
    settings: settings(Object.fromEntries(rows.map((r) => [r.k, r.v]))),
    zones: [...new Set((await devices()).map((d) => d.timezone))],
  };
  return plan;
}

export async function GET(req) {
  const m = missing();
  if (m) return json({ missing: m }, 503);
  const given = (req.headers.get('authorization') || '').replace(/^Bearer /, '') || new URL(req.url).searchParams.get('secret') || '';
  if (!given) return json({}, 401);
  try {
    let p = await schedule();
    if (!same(given, p.secret)) return json({}, 401);
    const now = new Date();
    if (!p.zones.some((z) => windows(p.settings, z, now).length)) return json({ due: 0 });

    // Something may be due: read it all fresh.
    const rows = await sql`
      select k, v from keel_items
      where k in ('ready', 'wake') or k like 'remind/%' or k like 'todos/%' or k like 'opening/%' or k like 'income/%' or k like 'sprint/%'
         or k like ${'days/' + new Date(now - 864e5).toISOString().slice(0, 10) + '/%'}
         or k like ${'days/' + now.toISOString().slice(0, 10) + '/%'}
         or k like ${'days/' + new Date(+now + 864e5).toISOString().slice(0, 10) + '/%'}`;
    const items = Object.fromEntries(rows.map((r) => [r.k, r.v]));
    let due = 0;
    let sent = 0;
    for (const device of await devices()) {
      for (const w of windows(settings(items), device.timezone, now)) {
        const payload = message(w, items);
        if (!payload) continue;
        // Claim the slot first, so repeated pings can never send the same reminder twice.
        const claimed = await sql`
          insert into push_sent (kind, local_date, endpoint) values (${w.kind}, ${w.date}, ${device.endpoint})
          on conflict do nothing returning kind`;
        if (!claimed.length) continue;
        due++;
        if (await send(device, payload)) sent++;
      }
    }
    if (due) await sql`delete from push_sent where sent_at < now() - interval '30 days'`;
    return json({ due, sent });
  } catch (error) {
    console.error('reminders failed:', error.message);
    return json({ database: false }, 500);
  }
}

export const POST = GET;
