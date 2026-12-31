import { json, owner } from '../lib/server.js';
import { pingSecret, vapidKeys } from '../lib/push.js';

export const GET = owner(async () => json({ publicKey: (await vapidKeys()).publicKey, secret: await pingSecret() }));
