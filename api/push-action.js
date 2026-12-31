import { json, owner, saveItems, sql } from '../lib/server.js';

/* The "I am up" button on a notification. A time that is already logged always wins. */
export const POST = owner(async ({ date, time }) => {
  if (!/^\d{4}-(0\d|1[0-2])-([0-2]\d|3[01])$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return json({}, 400);
  const key = `days/${date}/wake`;
  const [row] = await sql`select v from keel_items where k = ${key}`;
  if (row?.v) return json({ time: row.v });
  await saveItems({ [key]: time });
  return json({ time });
});
