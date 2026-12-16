// Firma e verifica del "lasciapassare" che abilita un computer.
// Funziona sia nelle Edge Functions (Deno) sia nelle Functions (Node): usa solo Web Crypto.

export const COOKIE = 'odb_accesso';
export const DURATA_PERSONALE = 30 * 24 * 3600; // 30 giorni
export const DURATA_CONDIVISO = 12 * 3600;       // 12 ore, e comunque fino alla chiusura del browser

const enc = new TextEncoder();
export const env = name => (globalThis.Netlify?.env?.get?.(name) ?? globalThis.process?.env?.[name] ?? '').trim();

function b64url(buf) {
  let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// La chiave di firma deriva dal PIN e dalla chiave Google: cambiando il PIN si chiudono tutti i computer abilitati.
async function chiaveFirma() {
  const materiale = 'officina-biblioteca|' + env('PIN_ACCESSO') + '|' + env('GOOGLE_BOOKS_KEY') + '|' + env('SEGRETO_EXTRA');
  const h = await crypto.subtle.digest('SHA-256', enc.encode(materiale));
  return crypto.subtle.importKey('raw', h, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}
async function firma(testo) {
  return b64url(await crypto.subtle.sign('HMAC', await chiaveFirma(), enc.encode(testo)));
}

export async function creaLasciapassare(personale) {
  const scadenza = Math.floor(Date.now() / 1000) + (personale ? DURATA_PERSONALE : DURATA_CONDIVISO);
  const corpo = `${scadenza}.${personale ? 'p' : 'c'}`;
  return `${corpo}.${await firma(corpo)}`;
}

export function leggiCookie(request, nome = COOKIE) {
  const c = request.headers.get('cookie') || '';
  for (const parte of c.split(/;\s*/)) {
    const i = parte.indexOf('=');
    if (i > 0 && parte.slice(0, i) === nome) return decodeURIComponent(parte.slice(i + 1));
  }
  return '';
}

function uguali(a, b) { // confronto a tempo costante
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function verificaLasciapassare(token) {
  if (!env('PIN_ACCESSO')) return false; // senza PIN impostato il sito resta chiuso
  const m = /^(\d{9,12})\.([pc])\.([A-Za-z0-9_-]{20,})$/.exec(token || '');
  if (!m) return false;
  if (+m[1] < Math.floor(Date.now() / 1000)) return false;
  return uguali(m[3], await firma(`${m[1]}.${m[2]}`));
}

export async function abilitato(request) {
  return verificaLasciapassare(leggiCookie(request));
}

export async function pinCorretto(pin) {
  const atteso = env('PIN_ACCESSO');
  if (!atteso) return false;
  // confronta le impronte, così il tempo di risposta non rivela nulla
  const [a, b] = await Promise.all([firma('pin|' + String(pin ?? '')), firma('pin|' + atteso)]);
  return uguali(a, b);
}

export function cookieLasciapassare(token, personale) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict` + (personale ? `; Max-Age=${DURATA_PERSONALE}` : '');
}
export function cookieUscita() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}
