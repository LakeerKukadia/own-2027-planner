import { json, owner, saveItems, sql } from '../lib/server.js';

const KEY = /^[\w-]{1,60}(\/[\w-]{1,60}){0,4}$/;

/* The browser sends the entries it changed and the last revision it saw.
   It gets back every entry that changed since then. A null value means deleted. */
export const POST = owner(async (body) => {
  const since = Number.isSafeInteger(body.since) && body.since >= 0 ? body.since : 0;
  const set = body.set && typeof body.set === 'object' && !Array.isArray(body.set) ? body.set : {};
  const keys = Object.keys(set);
  if (keys.length > 50000 || !keys.every((k) => KEY.test(k))) return json({}, 400);

  const [meta] = await sql`select rev from keel_meta where id = 1`;
  if (since > Number(meta.rev)) return json({ reset: true }); // the database was replaced
  if (keys.length) await saveItems(set);

  const rows = await sql`select k, v, rev from keel_items where rev > ${since}`;
  const items = {};
  let rev = since;
  for (const r of rows) { items[r.k] = r.v; rev = Math.max(rev, Number(r.rev)); }
  return json({ rev, items });
});
