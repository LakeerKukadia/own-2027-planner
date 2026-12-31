import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import pg from 'pg';

const COOKIE = 'planner_session';
const DAYS = 180;
const databaseUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const password = () => process.env.APP_PASSWORD || '';
const secret = () => process.env.SESSION_SECRET || '';

/* What is still missing from the Vercel project, if anything. */
export const missing = () => (!databaseUrl() ? 'database' : !password() ? 'password' : secret().length < 32 ? 'secret' : null);

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify({ keel: 1, ...body }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });

/* ---------- database ---------- */
let pool;
let tables;

async function query(text, values) {
  if (!pool) {
    pool = new pg.Pool({ connectionString: databaseUrl(), max: 3, idleTimeoutMillis: 5000, connectionTimeoutMillis: 15000 });
    pool.on('error', () => {}); // a sleeping database drops idle connections; the next query reconnects
  }
  return (await pool.query(text, values)).rows;
}

/* sql`select ... ${value}` always sends values as parameters, never as text. */
export const sql = (parts, ...values) => query(parts.reduce((text, part, i) => text + '$' + i + part), values);

export function ensureTables() {
  tables ??= query(`
    create table if not exists keel_meta (id int primary key, rev bigint not null);
    create table if not exists keel_items (k text primary key, v jsonb not null, rev bigint not null);
    create index if not exists keel_items_rev on keel_items (rev);
    create table if not exists keel_logins (who text not null, at timestamptz not null default now());
    insert into keel_meta values (1, 0) on conflict do nothing;
    create table if not exists app_config (
      key text primary key, value jsonb not null, updated_at timestamptz not null default now());
    create table if not exists push_subscriptions (
      endpoint text primary key, subscription jsonb not null, timezone text not null default 'UTC',
      user_agent text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
    create table if not exists push_sent (
      kind text not null, local_date text not null, endpoint text not null,
      sent_at timestamptz not null default now(), primary key (kind, local_date, endpoint));
  `).catch((error) => { tables = undefined; throw error; });
  return tables;
}

/* Save entries under one new revision. A null value marks an entry as deleted.
   Updating keel_meta first makes writers queue, so revisions appear in order. */
export const saveItems = (set) => sql`
  with m as (update keel_meta set rev = rev + 1 where id = 1 returning rev)
  insert into keel_items (k, v, rev) select e.key, e.value, m.rev from jsonb_each(${JSON.stringify(set)}::jsonb) e, m
  on conflict (k) do update set v = excluded.v, rev = excluded.rev`;

/* ---------- sign-in ---------- */
const hash = (text) => createHash('sha256').update(text).digest();
export const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a !== '' && b !== '' && timingSafeEqual(hash(a), hash(b));
export const rightPassword = (candidate) => same(candidate, password());
const sign = (payload) => createHmac('sha256', secret()).update(payload).digest('base64url');
const cookie = (req, value, age) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.VERCEL || new URL(req.url).protocol === 'https:' ? '; Secure' : ''}`;

export function signedInCookie(req) {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + DAYS * 864e5 })).toString('base64url');
  return cookie(req, payload + '.' + sign(payload), DAYS * 86400);
}
export const signedOutCookie = (req) => cookie(req, '', 0);

export function signedIn(req) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)\\.([\\w-]+)`).exec(req.headers.get('cookie') || '');
  if (!m || !same(m[2], sign(m[1]))) return false;
  try { return JSON.parse(Buffer.from(m[1], 'base64url').toString()).exp > Date.now(); } catch { return false; }
}

export const caller = (req) =>
  hash('keel:' + (req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim()).toString('hex').slice(0, 32);

/* Wrap a handler that needs a signed-in owner. Requests with a body must be JSON,
   which other websites cannot send with your cookie. */
export const owner = (run) => async (req) => {
  const m = missing();
  if (m) return json({ missing: m }, 503);
  if (!signedIn(req)) return json({}, 401);
  let body = {};
  if (req.method !== 'GET') {
    if (!(req.headers.get('content-type') || '').startsWith('application/json')) return json({}, 415);
    try { body = await req.json(); } catch { return json({}, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({}, 400);
  }
  try {
    await ensureTables();
    return await run(body, req);
  } catch (error) {
    console.error(new URL(req.url).pathname, 'failed:', error.message);
    return json({ database: false }, 500);
  }
};
