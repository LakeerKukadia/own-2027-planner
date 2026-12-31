import { json, owner } from '../lib/server.js';
import { devices, send } from '../lib/push.js';

export const POST = owner(async () => {
  const list = await devices();
  let sent = 0;
  for (const device of list) {
    if (await send(device, { title: 'Reminders work', body: 'You will hear from your planner here.', tag: 'test', data: { url: '/#today' } })) sent++;
  }
  return json({ sent, total: list.length });
});
