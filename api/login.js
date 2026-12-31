import { createSessionCookie, passwordMatches, readJsonBody, sendJson, serverConfigured } from '../lib/server.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!serverConfigured()) {
    return sendJson(res, 500, { error: 'Server is not configured. Set DATABASE_URL, APP_PASSWORD and SESSION_SECRET in Vercel, then redeploy.' });
  }
  let body;
  try {
    body = await readJsonBody(req, 10_000);
  } catch {
    return sendJson(res, 400, { error: 'Invalid request' });
  }
  if (!passwordMatches(body.password)) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return sendJson(res, 401, { error: 'Wrong password' });
  }
  res.setHeader('Set-Cookie', createSessionCookie());
  return sendJson(res, 200, { ok: true });
}
