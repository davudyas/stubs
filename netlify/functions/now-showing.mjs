// Ticket Store: the newest tickets from public walls, for the "Now showing" strip.
// Only walls their owners made public (and that aren't blocked) are read. The list is
// kept for ten minutes in a blob and on Netlify's CDN, so most visits cost nothing.
import { getStore } from '@netlify/blobs';
import { stores } from '../lib/account.mjs';

const FRESH_MS = 10 * 60 * 1000, PER_WALL = 3, MAX_ITEMS = 18, MAX_WALLS = 60;
const idTime = id => { const m = /^stub-([a-z0-9]{8})/.exec(String(id || '')); return m ? parseInt(m[1], 36) : 0; };

async function build() {
  const { users, tickets } = stores();
  const { blobs } = await users.list();
  const items = [];
  let walls = 0;
  for (const { key } of blobs) {
    if (walls >= MAX_WALLS) break;
    const u = await users.get(key, { type: 'json' }).catch(() => null);
    if (!u || !u.public || u.banned) continue;
    walls++;
    const list = (await tickets.list({ prefix: key + '/' })).blobs.map(b => b.key);
    // ticket ids start with the time they were made, so the newest are found without opening them all
    list.sort((a, b) => idTime(b.slice(key.length + 1)) - idTime(a.slice(key.length + 1)));
    for (const k of list.slice(0, PER_WALL)) {
      const t = await tickets.get(k, { type: 'json' }).catch(() => null);
      if (!t || !String(t.title || '').trim()) continue;
      items.push({
        title: String(t.title).slice(0, 80), user: key,
        kind: t.kind === 'tv' ? 'tv' : '', episode: t.kind === 'tv' && t.season && t.episode ? `S${t.season} E${t.episode}` : '',
        at: Number(t.savedAt) || idTime(t.id),
      });
    }
  }
  items.sort((a, b) => b.at - a.at);
  // no more than four from one person, so one big import doesn't fill the strip
  const per = new Map(), out = [];
  for (const it of items) { const n = per.get(it.user) || 0; if (n >= 4) continue; per.set(it.user, n + 1); out.push(it); if (out.length >= MAX_ITEMS) break; }
  return out.map(({ at, ...rest }) => rest);
}

export default async () => {
  const cache = getStore({ name: 'cache' });
  let saved = await cache.get('now-showing', { type: 'json' }).catch(() => null);
  // an empty strip is checked again after a minute, so the first public tickets show up quickly
  if (!saved || Date.now() - saved.at > (saved.items.length ? FRESH_MS : 60 * 1000)) {
    saved = { at: Date.now(), items: await build() };
    await cache.setJSON('now-showing', saved).catch(() => {});
  }
  return new Response(JSON.stringify({ items: saved.items }), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=120',
      'netlify-cdn-cache-control': 'public, durable, s-maxage=600, stale-while-revalidate=3600',
    },
  });
};

export const config = { path: '/api/now-showing' };
