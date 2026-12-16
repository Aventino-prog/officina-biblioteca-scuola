// Verifica del PIN, con blocco dopo troppi tentativi sbagliati.
import { getStore } from '@netlify/blobs';
import { pinCorretto, creaLasciapassare, cookieLasciapassare, env } from '../shared/firma.mjs';

const MAX_PER_INDIRIZZO = 5;          // tentativi sbagliati da uno stesso indirizzo…
const BLOCCO_INDIRIZZO = 15 * 60;     // …poi pausa di 15 minuti
const MAX_GLOBALE = 30;               // tentativi sbagliati in un'ora da tutti gli indirizzi insieme…
const BLOCCO_GLOBALE = 60 * 60;       // …poi il sito si chiude per un'ora
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });
const ora = () => Math.floor(Date.now() / 1000);
const pausa = ms => new Promise(r => setTimeout(r, ms));

async function apriArchivio() {
  try { return getStore({ name: 'accessi', consistency: 'strong' }); } catch { return null; }
}
async function leggi(store, k) { try { return (await store.get(k, { type: 'json' })) || null; } catch { return null; } }
async function scrivi(store, k, v) { try { await store.setJSON(k, v); } catch {} }

export default async (req, context) => {
  if (req.method !== 'POST') return json({ ok: false }, 405);
  if (!env('PIN_ACCESSO')) return json({ ok: false, messaggio: 'Il sito non è ancora configurato.' }, 503);
  let dati = {}; try { dati = await req.json(); } catch {}
  const pin = String(dati.pin ?? '').slice(0, 64), personale = !!dati.personale;

  const store = await apriArchivio();
  const ip = (context?.ip || req.headers.get('x-nf-client-connection-ip') || 'sconosciuto').replace(/[^0-9a-fA-F:.]/g, '');
  const kIp = 'ip-' + ip, kG = 'globale';
  const t = ora();
  let rIp = store ? await leggi(store, kIp) : null, rG = store ? await leggi(store, kG) : null;

  if (rG && rG.fino > t) return json({ ok: false, messaggio: 'Accesso sospeso per troppi tentativi. Riprova più tardi.' }, 429);
  if (rIp && rIp.fino > t) return json({ ok: false, messaggio: `Troppi tentativi. Riprova tra ${Math.ceil((rIp.fino - t) / 60)} minuti.` }, 429);

  if (await pinCorretto(pin)) {
    if (store && rIp) await scrivi(store, kIp, { n: 0, fino: 0, da: t });
    const token = await creaLasciapassare(personale);
    return json({ ok: true }, 200, { 'set-cookie': cookieLasciapassare(token, personale) });
  }

  await pausa(700); // rallenta i tentativi a raffica
  if (store) {
    if (!rIp || t - (rIp.da || 0) > BLOCCO_INDIRIZZO) rIp = { n: 0, fino: 0, da: t };
    rIp.n++; if (rIp.n >= MAX_PER_INDIRIZZO) { rIp.fino = t + BLOCCO_INDIRIZZO; rIp.n = 0; rIp.da = t; }
    await scrivi(store, kIp, rIp);
    if (!rG || t - (rG.da || 0) > 3600) rG = { n: 0, fino: 0, da: t };
    rG.n++; if (rG.n >= MAX_GLOBALE) { rG.fino = t + BLOCCO_GLOBALE; rG.n = 0; rG.da = t; }
    await scrivi(store, kG, rG);
    const restano = MAX_PER_INDIRIZZO - rIp.n;
    if (rIp.fino > t) return json({ ok: false, messaggio: 'Troppi tentativi. Riprova tra 15 minuti.' }, 429);
    return json({ ok: false, messaggio: `Codice non valido.${restano <= 2 ? ` Ancora ${restano} ${restano === 1 ? 'tentativo' : 'tentativi'}.` : ''}` }, 401);
  }
  return json({ ok: false, messaggio: 'Codice non valido.' }, 401);
};

export const config = { path: '/api/accesso' };
