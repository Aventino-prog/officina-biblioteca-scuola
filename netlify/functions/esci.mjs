// Chiude l'accesso su questo computer.
import { cookieUscita } from '../shared/firma.mjs';

export default async () => new Response(null, {
  status: 303,
  headers: { location: '/', 'set-cookie': cookieUscita(), 'cache-control': 'no-store' }
});

export const config = { path: '/api/esci' };
