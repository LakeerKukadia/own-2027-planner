import { ensureTable, getSql, isAuthenticated, readJsonBody, sendJson, serverConfigured } from '../lib/server.js';

/* Logs "I'm up" straight into the planner state from a notification tap
   (Android action button), without opening the app. Only fills an empty
   wakeTime — a time already logged in the app always wins. */
const ROW_ID = 'main';

function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const [y, m, d] = s.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
function validTime(s) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!serverConfigured()) {
    return sendJson(res, 500, { error: 'Server is not configured. Set DATABASE_URL, APP_PASSWORD and SESSION_SECRET in Vercel, then redeploy.' });
  }
  if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Locked' });

  let body;
  try {
    body = await readJsonBody(req, 10_000);
  } catch {
    return sendJson(res, 400, { error: 'Invalid request' });
  }
  if (!body || body.action !== 'wake') return sendJson(res, 400, { error: 'Unknown action' });
  if (!validDate(body.date)) return sendJson(res, 400, { error: 'date must be YYYY-MM-DD' });
  if (!validTime(body.time)) return sendJson(res, 400, { error: 'time must be HH:MM' });

  try {
    const sql = getSql();
    await ensureTable(sql);

    for (let attempt = 0; attempt < 2; attempt++) {
      const rows = await sql`SELECT data, version FROM planner_state WHERE id = ${ROW_ID}`;
      const row = rows[0];

      if (!row) {
        const data = { days: { [body.date]: { wakeTime: body.time } } };
        const inserted = await sql`
          INSERT INTO planner_state (id, data, version, updated_at)
          VALUES (${ROW_ID}, ${JSON.stringify(data)}::jsonb, 1, now())
          ON CONFLICT (id) DO NOTHING
          RETURNING version`;
        if (inserted[0]) return sendJson(res, 200, { ok: true, wakeTime: body.time });
        continue; /* someone created it first — retry against that row */
      }

      const data = row.data && typeof row.data === 'object' ? row.data : {};
      if (!data.days || typeof data.days !== 'object') data.days = {};
      const day = data.days[body.date] && typeof data.days[body.date] === 'object'
        ? data.days[body.date]
        : {};
      if (day.wakeTime) {
        return sendJson(res, 200, { ok: true, wakeTime: day.wakeTime, alreadyLogged: true });
      }
      day.wakeTime = body.time;
      data.days[body.date] = day;

      const updated = await sql`
        UPDATE planner_state
        SET data = ${JSON.stringify(data)}::jsonb, version = version + 1, updated_at = now()
        WHERE id = ${ROW_ID} AND version = ${Number(row.version)}
        RETURNING version`;
      if (updated[0]) return sendJson(res, 200, { ok: true, wakeTime: body.time });
      /* version moved under us — loop once more with fresh state */
    }
    return sendJson(res, 409, { error: 'Planner changed at the same moment. Open the app to log it.' });
  } catch (error) {
    console.error('push action error', error);
    return sendJson(res, 500, { error: 'Database error. Check DATABASE_URL in Vercel and redeploy.' });
  }
}
