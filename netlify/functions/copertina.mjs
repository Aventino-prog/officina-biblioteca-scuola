// Copertine caricate dagli utenti, salvate online (una per libro).
import { getStore } from '@netlify/blobs';
import { abilitato } from '../shared/firma.mjs';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const idOk = id => /^[A-Za-z0-9_-]{4,60}$/.test(id || '');

export default async (req) => {
  if (!(await abilitato(req))) return json({ errore: 'accesso' }, 401);
  const store = getStore({ name: 'copertine', consistency: 'strong' });
  const id = new URL(req.url).searchParams.get('id');
  if (!idOk(id)) return json({ errore: 'id' }, 400);

  if (req.method === 'GET') {
    const dataUrl = await store.get(id, { type: 'text' });
    const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(dataUrl || '');
    if (!m) return new Response('', { status: 404 });
    const bin = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
    return new Response(bin, { headers: { 'content-type': m[1], 'cache-control': 'private, max-age=31536000, immutable' } });
  }
  if (req.method === 'POST') {
    const { data } = await req.json().catch(() => ({}));
    if (!data) { await store.delete(id); return json({ ok: true }); }
    if (typeof data !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(data) || data.length > 600000) return json({ errore: 'immagine' }, 400);
    await store.set(id, data);
    return json({ ok: true });
  }
  return json({ errore: 'metodo' }, 405);
};

export const config = { path: '/api/copertina' };
