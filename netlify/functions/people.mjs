// Ticket Store: search for people by username. Only public, not blocked walls are ever returned.
import { stores, json, normUser } from '../lib/account.mjs';

export default async (req) => {
  const q = normUser(new URL(req.url).searchParams.get('q')).replace(/^@/, '').replace(/[^a-z0-9_.]/g, '').slice(0, 20);
  const { users, tickets } = stores();
  if (q.length < 2) {
    // nothing typed yet: suggest a few public walls, the fullest first
    if (!new URL(req.url).searchParams.has('suggest')) return json({ people: [] });
    const { blobs } = await users.list();
    const found = [];
    for (const { key } of blobs.slice(0, 200)) {
      const u = await users.get(key, { type: 'json' }).catch(() => null);
      if (!u || !u.public || u.banned) continue;
      const n = (await tickets.list({ prefix: key + '/' })).blobs.length;
      if (n) found.push({ username: key, avatar: u.avatar || 0, tickets: n });
      if (found.length >= 40) break;
    }
    found.sort((a, b) => b.tickets - a.tickets || a.username.localeCompare(b.username));
    return new Response(JSON.stringify({ people: found.slice(0, 6) }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=120', 'netlify-cdn-cache-control': 'public, durable, s-maxage=600, stale-while-revalidate=3600' } });
  }
  // usernames are the keys, so matching costs no reads; only matches are opened
  const { blobs } = await users.list();
  const keys = blobs.map(b => b.key).filter(k => k.includes(q));
  keys.sort((a, b) => (a.startsWith(q) ? 0 : 1) - (b.startsWith(q) ? 0 : 1) || a.length - b.length || a.localeCompare(b));
  const people = [];
  for (const key of keys.slice(0, 40)) {
    const u = await users.get(key, { type: 'json' }).catch(() => null);
    if (!u || !u.public || u.banned) continue;
    const { blobs } = await tickets.list({ prefix: key + '/' });
    people.push({ username: key, avatar: u.avatar || 0, tickets: blobs.length });
    if (people.length >= 12) break;
  }
  return new Response(JSON.stringify({ people }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, max-age=60' } });
};

export const config = { path: '/api/people' };
