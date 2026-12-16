// Archivio condiviso dei cataloghi (Sede, Succursale, Biblioteca di classe).
// Tutto sta in un unico documento; ogni modifica arriva come "operazione" su un singolo libro
// e viene applicata sull'ultima versione salvata, così il lavoro di due colleghi non si sovrascrive.
import { getStore } from '@netlify/blobs';
import { abilitato } from '../shared/firma.mjs';

const KEY = 'catalogo';
const CESTINO_GIORNI = 30;
const MAX_BODY = 4 * 1024 * 1024;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const vuoto = () => ({ ver: 0, libri: {}, classi: [], aggiornato: null });

export function unisciPrestiti(vecchi = [], nuovi = []) {
  const m = new Map(vecchi.map(l => [l.id, l]));
  for (const l of nuovi) if (l && l.id) m.set(l.id, Object.assign({}, m.get(l.id), l));
  return [...m.values()];
}

export function applica(doc, ops, ora = Date.now()) {
  const scarti = [];
  for (const op of ops) {
    const t = op?.t;
    if (t === 'put' && op.libro?.id) {
      const prima = doc.libri[op.libro.id];
      const l = Object.assign({}, op.libro);
      l.prestiti = unisciPrestiti(prima?.prestiti, l.prestiti);
      if (prima?.eliminato && !op.ripristina) l.eliminato = prima.eliminato; // eliminato da un collega nel frattempo
      delete l.ripristina;
      doc.libri[l.id] = l;
    } else if (t === 'del' && doc.libri[op.id]) {
      doc.libri[op.id].eliminato = ora; doc.libri[op.id].eliminatoDa = op.da || '';
    } else if (t === 'ripristina' && doc.libri[op.id]) {
      delete doc.libri[op.id].eliminato; delete doc.libri[op.id].eliminatoDa;
    } else if (t === 'elimina-def' && doc.libri[op.id]?.eliminato) {
      delete doc.libri[op.id];
    } else if (t === 'classe' && op.classe?.id) {
      const i = doc.classi.findIndex(c => c.id === op.classe.id);
      if (i >= 0) doc.classi[i] = Object.assign({}, doc.classi[i], op.classe); else doc.classi.push(op.classe);
    } else if (t === 'sostituisci' && op.libri && Array.isArray(op.classi)) {
      doc.libri = op.libri; doc.classi = op.classi;
    } else scarti.push(t);
  }
  // pulizia del cestino
  for (const [id, l] of Object.entries(doc.libri)) if (l.eliminato && ora - l.eliminato > CESTINO_GIORNI * 864e5) delete doc.libri[id];
  return scarti;
}

export default async (req) => {
  if (!(await abilitato(req))) return json({ errore: 'accesso' }, 401);
  const store = getStore({ name: 'biblioteca', consistency: 'strong' });

  if (req.method === 'GET') {
    const r = await store.getWithMetadata(KEY, { type: 'json' });
    const doc = r?.data || vuoto();
    const ver = new URL(req.url).searchParams.get('ver');
    if (ver && +ver === doc.ver) return json({ uguale: true, ver: doc.ver });
    return json(doc);
  }

  if (req.method !== 'POST') return json({ errore: 'metodo' }, 405);
  const testo = await req.text();
  if (testo.length > MAX_BODY) return json({ errore: 'troppo grande' }, 413);
  let ops; try { ops = JSON.parse(testo).ops; } catch { return json({ errore: 'richiesta' }, 400); }
  if (!Array.isArray(ops) || !ops.length) return json({ errore: 'richiesta' }, 400);

  for (let tentativo = 0; tentativo < 8; tentativo++) {
    const r = await store.getWithMetadata(KEY, { type: 'json' });
    const doc = r?.data || vuoto();
    applica(doc, ops);
    doc.ver = (doc.ver || 0) + 1; doc.aggiornato = new Date().toISOString();
    const opz = r ? { onlyIfMatch: r.etag } : { onlyIfNew: true };
    const w = await store.setJSON(KEY, doc, opz);
    if (w.modified) return json(doc);
    await new Promise(res => setTimeout(res, 60 + Math.random() * 140 * (tentativo + 1)));
  }
  return json({ errore: 'occupato' }, 503);
};

export const config = { path: '/api/dati' };
