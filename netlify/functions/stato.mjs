// Dice all'app se sta funzionando dentro il sito protetto e se la ricerca Google è pronta.
import { abilitato, leggiCookie, env } from '../shared/firma.mjs';

export default async (req) => {
  const ok = await abilitato(req);
  const tipo = ok ? (leggiCookie(req).split('.')[1] === 'p' ? 'personale' : 'condiviso') : '';
  return new Response(JSON.stringify(ok ? { sito: true, google: !!env('GOOGLE_BOOKS_KEY'), computer: tipo } : { sito: true, accesso: false }), {
    status: ok ? 200 : 401, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
};

export const config = { path: '/api/stato' };
