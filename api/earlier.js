import { json, owner, sql } from '../lib/server.js';

/* The first version of this planner kept everything in one planner_state row.
   This only reads it, so the old data stays where it is. */
export const GET = owner(async (_, req) => {
  const [{ found }] = await sql`select to_regclass('planner_state') is not null as found`;
  const row = found ? (await sql`select data, version from planner_state where id = 'main'`)[0] : null;
  if (!row) return json({ version: 0 });
  const full = new URL(req.url).searchParams.has('full');
  return json({ version: Number(row.version), ...(full ? { data: row.data } : {}) });
});
