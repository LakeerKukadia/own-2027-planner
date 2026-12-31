import { json, missing, ensureTables, sql, rightPassword, signedIn, signedInCookie, signedOutCookie, caller } from '../lib/server.js';

export function GET(req) {
  const m = missing();
  if (m) return json({ missing: m }, 503);
  return json({}, signedIn(req) ? 200 : 401);
}

export async function POST(req) {
  const m = missing();
  if (m) return json({ missing: m }, 503);
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) return json({}, 415);
  let body;
  try { body = await req.json(); } catch { return json({}, 400); }
  try {
    await ensureTables();
    const who = caller(req);
    await sql`delete from keel_logins where at < now() - interval '15 minutes'`;
    // Count the attempt before checking it, so parallel guesses cannot slip past the limit.
    await sql`insert into keel_logins (who) values (${who})`;
    const [{ n }] = await sql`select count(*)::int as n from keel_logins where who = ${who}`;
    if (n > 8) return json({}, 429);
    if (!rightPassword(body?.password)) return json({}, 401);
    await sql`delete from keel_logins where who = ${who}`;
    return json({}, 200, { 'Set-Cookie': signedInCookie(req) });
  } catch (error) {
    console.error('sign-in failed:', error.message);
    return json({ database: false }, 500);
  }
}

export const DELETE = (req) => json({}, 200, { 'Set-Cookie': signedOutCookie(req) });
