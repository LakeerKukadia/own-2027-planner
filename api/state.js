import { ensureTable, getSql, isAuthenticated, readJsonBody, sendJson, serverConfigured } from '../lib/server.js';

const ROW_ID = 'main';

function rowToResponse(row) {
  if (!row) return { data: null, version: 0, updatedAt: null };
  return {
    data: row.data,
    version: Number(row.version),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

export default async function handler(req, res) {
  if (!serverConfigured()) {
    return sendJson(res, 500, { error: 'Server is not configured. Set DATABASE_URL, APP_PASSWORD and SESSION_SECRET in Vercel, then redeploy.' });
  }
  if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Locked' });

  try {
    const sql = getSql();
    await ensureTable(sql);

    if (req.method === 'GET') {
      const rows = await sql`SELECT data, version, updated_at FROM planner_state WHERE id = ${ROW_ID}`;
      return sendJson(res, 200, rowToResponse(rows[0]));
    }

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      const { data } = body;
      const version = Number(body.version || 0);
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return sendJson(res, 400, { error: 'data must be an object' });
      }
      if (JSON.stringify(data).length > 2_000_000) {
        return sendJson(res, 413, { error: 'Planner data is too large' });
      }

      if (version === 0) {
        const inserted = await sql`
          INSERT INTO planner_state (id, data, version, updated_at)
          VALUES (${ROW_ID}, ${JSON.stringify(data)}::jsonb, 1, now())
          ON CONFLICT (id) DO NOTHING
          RETURNING data, version, updated_at`;
        if (inserted[0]) {
          const out = rowToResponse(inserted[0]);
          return sendJson(res, 200, { version: out.version, updatedAt: out.updatedAt });
        }
      } else {
        const updated = await sql`
          UPDATE planner_state
          SET data = ${JSON.stringify(data)}::jsonb, version = version + 1, updated_at = now()
          WHERE id = ${ROW_ID} AND version = ${version}
          RETURNING data, version, updated_at`;
        if (updated[0]) {
          const out = rowToResponse(updated[0]);
          return sendJson(res, 200, { version: out.version, updatedAt: out.updatedAt });
        }
      }

      const current = await sql`SELECT data, version, updated_at FROM planner_state WHERE id = ${ROW_ID}`;
      return sendJson(res, 409, rowToResponse(current[0]));
    }

    if (req.method === 'DELETE') {
      await sql`DELETE FROM planner_state WHERE id = ${ROW_ID}`;
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    console.error('planner state error', error);
    return sendJson(res, 500, { error: 'Database error. Check DATABASE_URL in Vercel and redeploy.' });
  }
}
