// Ricerca su Google Books con la chiave custodita da Netlify (mai visibile nel browser).
import { abilitato, env } from '../shared/firma.mjs';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default async (req) => {
  if (!(await abilitato(req))) return json({ errore: 'accesso' }, 401);
  const key = env('GOOGLE_BOOKS_KEY');
  if (!key) return json({ errore: 'chiave' }, 503);
  const u = new URL(req.url);
  const q = (u.searchParams.get('q') || '').slice(0, 300);
  if (!q) return json({ errore: 'richiesta' }, 400);
  const max = Math.min(20, Math.max(1, parseInt(u.searchParams.get('maxResults') || '5', 10) || 5));
  const dest = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=${max}&key=${encodeURIComponent(key)}`;
  try {
    const r = await fetch(dest, { headers: { accept: 'application/json' } });
    const body = await r.text();
    return new Response(body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  } catch {
    return json({ errore: 'rete' }, 502);
  }
};

export const config = { path: '/api/google' };
