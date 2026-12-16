/* Officina della Biblioteca — Scuola: catalogo condiviso di Sede, Succursale e Biblioteca di classe */
(() => {
'use strict';

/* ---------- utilità ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const fmtDate = iso => iso ? iso.split('-').reverse().join('/') : '';
const coll = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
const CATS = { sede: 'Sede', succursale: 'Succursale', classe: 'Biblioteca di classe' };
const LOAN_DAYS = 30;

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- archivio condiviso (sul sito) ---------- */
const SKEY = 'odbs.v1.settings', CKEY = 'odbs.v1.cache', QKEY = 'odbs.v1.coda';
let settings = Object.assign({ cat: 'sede', classe: '', theme: null, view: 'grid', labHead: {}, lastBackup: null, utente: '', archiviate: false },
  safeParse(localStorage.getItem(SKEY), {}));
function safeParse(s, d) { try { return s ? JSON.parse(s) : d; } catch { return d; } }
function saveSettings() { try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch {} }

const store = Object.assign({ ver: 0, libri: {}, classi: [], aggiornato: null }, safeParse(localStorage.getItem(CKEY), {}));
let coda = safeParse(localStorage.getItem(QKEY), []); if (!Array.isArray(coda)) coda = [];
const allBooks = () => Object.values(store.libri);
const vivi = () => allBooks().filter(b => !b.eliminato);
const classeById = id => store.classi.find(c => c.id === id);
const classeNome = id => classeById(id)?.nome || '';
const classiAttive = () => store.classi.filter(c => !c.archiviata).sort((a, b) => coll.compare(a.nome, b.nome));
const catLabel = (cat = settings.cat, cid = settings.classe) => cat === 'classe' ? `Biblioteca di classe ${classeNome(cid)}`.trim() : CATS[cat];
const dove = b => b.cat === 'classe' ? `Biblioteca di classe ${classeNome(b.classeId)}` : CATS[b.cat] || '';
const books = () => vivi().filter(b => b.cat === settings.cat && (settings.cat !== 'classe' || b.classeId === settings.classe));
const byId = id => { const b = store.libri[id]; return b && !b.eliminato ? b : null; };
const adesso = () => new Date().toISOString();

function salvaCache() { try { localStorage.setItem(CKEY, JSON.stringify(store)); } catch { try { localStorage.removeItem(CKEY); } catch {} } }
function salvaCoda() { try { localStorage.setItem(QKEY, JSON.stringify(coda)); } catch {} }
function accoda(...ops) { coda.push(...ops); salvaCoda(); salvaCache(); pianificaSync(); }
/* salva sul sito uno o più libri modificati */
function save(...bs) {
  const ops = [];
  for (const b of bs) { if (!b) continue; b.modificato = adesso(); b.modificatoDa = settings.utente; ops.push({ t: 'put', libro: JSON.parse(JSON.stringify(b)) }); }
  if (ops.length) accoda(...ops);
}
function addBook(b, cat = settings.cat, cid = settings.classe) {
  b.cat = cat; if (cat === 'classe') b.classeId = cid; else delete b.classeId;
  b.creatoDa = settings.utente; store.libri[b.id] = b; save(b); return b;
}
function eliminaLibri(...bs) {
  const t = Date.now();
  for (const b of bs) { b.eliminato = t; b.eliminatoDa = settings.utente; }
  accoda(...bs.map(b => ({ t: 'del', id: b.id, da: settings.utente })));
}

/* sincronizzazione */
let syncTimer = null, syncInCorso = false, ultimoErrore = '';
function statoSync(txt, cls = '') { const el = $('#syncState'); if (el) { el.textContent = txt; el.className = 'sync ' + cls; } }
function pianificaSync(ms = 400) { clearTimeout(syncTimer); syncTimer = setTimeout(sincronizza, ms); statoSync('⏳ Salvataggio…', 'busy'); }
function applicaLocale(op) {
  if (op.t === 'put') {
    const prima = store.libri[op.libro.id];
    const l = JSON.parse(JSON.stringify(op.libro));
    if (prima) { const m = new Map((prima.prestiti || []).map(x => [x.id, x])); for (const x of l.prestiti || []) m.set(x.id, Object.assign({}, m.get(x.id), x)); l.prestiti = [...m.values()]; }
    if (prima?.eliminato && !op.libro.ripristina) l.eliminato = prima.eliminato;
    delete l.ripristina;
    store.libri[l.id] = l;
  } else if (op.t === 'del' && store.libri[op.id]) { store.libri[op.id].eliminato = Date.now(); store.libri[op.id].eliminatoDa = op.da; }
  else if (op.t === 'ripristina' && store.libri[op.id]) { delete store.libri[op.id].eliminato; }
  else if (op.t === 'elimina-def') delete store.libri[op.id];
  else if (op.t === 'classe') { const i = store.classi.findIndex(c => c.id === op.classe.id); if (i >= 0) Object.assign(store.classi[i], op.classe); else store.classi.push(Object.assign({}, op.classe)); }
  else if (op.t === 'sostituisci') { store.libri = JSON.parse(JSON.stringify(op.libri)); store.classi = JSON.parse(JSON.stringify(op.classi)); }
}
function riceviDoc(doc) {
  store.ver = doc.ver; store.libri = doc.libri || {}; store.classi = doc.classi || []; store.aggiornato = doc.aggiornato;
  for (const op of coda) applicaLocale(op);   // le modifiche non ancora inviate restano visibili
  salvaCache();
  if (settings.cat === 'classe' && !classeById(settings.classe)) settings.classe = classiAttive()[0]?.id || '';
  renderAll(); renderClassBar();
  if (!$('#view-prestiti').classList.contains('hidden')) renderLoans();
  if (!$('#view-etichette').classList.contains('hidden')) renderLabels();
  if (!$('#view-dati').classList.contains('hidden')) renderDataInfo();
}
async function chiamaDati(metodo, corpo) {
  const r = await fetch('/api/dati' + (metodo === 'GET' ? `?ver=${store.ver || 0}` : ''), {
    method: metodo, credentials: 'same-origin', cache: 'no-store',
    headers: corpo ? { 'content-type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined
  });
  if (r.status === 401) { statoSync('🔒 Accesso scaduto', 'err'); toast('🔒 L\'accesso è scaduto: ricarico la pagina…', 3000); setTimeout(() => location.reload(), 2500); throw new Error('401'); }
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
async function sincronizza() {
  if (syncInCorso) return pianificaSync(800);
  syncInCorso = true;
  try {
    if (coda.length) {
      const inviate = coda.slice(0, 400);
      const doc = await chiamaDati('POST', { ops: inviate });
      coda = coda.slice(inviate.length); salvaCoda();
      riceviDoc(doc);
      if (coda.length) { syncInCorso = false; return sincronizza(); }
    } else {
      const doc = await chiamaDati('GET');
      if (!doc.uguale) riceviDoc(doc);
    }
    ultimoErrore = '';
    statoSync('☁️ Salvato', 'ok');
  } catch (e) {
    if (e.message !== '401') {
      ultimoErrore = e.message;
      statoSync(coda.length ? `⚠️ ${coda.length} ${coda.length === 1 ? 'modifica' : 'modifiche'} in attesa di salvataggio` : '⚠️ Sito non raggiungibile', 'err');
      clearTimeout(syncTimer); syncTimer = setTimeout(sincronizza, 15000);
    }
  } finally { syncInCorso = false; }
}
setInterval(() => { if (!coda.length && document.visibilityState === 'visible') sincronizza(); }, 45000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizza(); });
window.addEventListener('beforeunload', e => { if (coda.length) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- ISBN ---------- */
function parseISBN(raw) {
  let s = String(raw ?? '').toUpperCase().replace(/[^0-9X]/g, '');
  if ((s.length === 15 || s.length === 18) && /^97[89]/.test(s)) s = s.slice(0, 13); // codice con add-on prezzo
  if (s.length === 10) {
    if (!/^\d{9}[\dX]$/.test(s)) return { ok: false, err: 'La X può comparire solo come ultima cifra.' };
    let sum = 0; for (let i = 0; i < 10; i++) sum += (10 - i) * (s[i] === 'X' ? 10 : +s[i]);
    if (sum % 11) return { ok: false, err: 'Cifra di controllo non valida: controlla di aver digitato bene l\'ISBN.' };
    return { ok: true, isbn13: to13(s), isbn10: s };
  }
  if (s.length === 13) {
    if (!/^\d{13}$/.test(s)) return { ok: false, err: 'Un ISBN a 13 cifre contiene solo numeri.' };
    if (!/^97[89]/.test(s)) return { ok: false, err: 'Un ISBN a 13 cifre inizia con 978 o 979: questo sembra il codice a barre di un altro prodotto.' };
    let sum = 0; for (let i = 0; i < 13; i++) sum += +s[i] * (i % 2 ? 3 : 1);
    if (sum % 10) return { ok: false, err: 'Cifra di controllo non valida: controlla di aver digitato bene l\'ISBN.' };
    return { ok: true, isbn13: s, isbn10: s.startsWith('978') ? to10(s) : null };
  }
  if (!s.length) return { ok: false, err: 'Scrivi un ISBN.' };
  return { ok: false, err: `Un ISBN ha 10 o 13 cifre: ne hai scritte ${s.length}.` };
}
function to13(s10) {
  const b = '978' + s10.slice(0, 9); let sum = 0;
  for (let i = 0; i < 12; i++) sum += +b[i] * (i % 2 ? 3 : 1);
  return b + ((10 - sum % 10) % 10);
}
function to10(s13) {
  const b = s13.slice(3, 12); let sum = 0;
  for (let i = 0; i < 9; i++) sum += (10 - i) * +b[i];
  const c = (11 - sum % 11) % 11; return b + (c === 10 ? 'X' : c);
}

/* ---------- recupero dati ---------- */
const LANG = { it: 'Italiano', ita: 'Italiano', en: 'Inglese', eng: 'Inglese', fr: 'Francese', fre: 'Francese', fra: 'Francese', de: 'Tedesco', ger: 'Tedesco', deu: 'Tedesco', es: 'Spagnolo', spa: 'Spagnolo', la: 'Latino', lat: 'Latino', pt: 'Portoghese', por: 'Portoghese', el: 'Greco', grc: 'Greco antico', ru: 'Russo', rus: 'Russo', zh: 'Cinese', ja: 'Giapponese', ar: 'Arabo' };
const langName = c => LANG[String(c || '').toLowerCase()] || (c ? String(c) : '');

async function getJSON(url, ms = 12000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
function stripHtml(s) { const d = document.createElement('div'); d.innerHTML = String(s || ''); return d.textContent.trim(); }
const year = s => (String(s || '').match(/\b(1[5-9]\d\d|20\d\d)\b/) || [])[1] || '';

function mapGoogle(v) {
  let cov = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || '';
  cov = cov.replace(/^http:/, 'https:').replace(/&edge=curl/, '');
  return {
    titolo: v.title || '', sottotitolo: v.subtitle || '', autori: (v.authors || []).join('; '),
    editore: v.publisher || '', anno: year(v.publishedDate), pagine: v.pageCount ? String(v.pageCount) : '',
    lingua: langName(v.language), descrizione: stripHtml(v.description), copertina: cov,
    _soggetti: (v.categories || []).join(', ')
  };
}
const GB = 'https://www.googleapis.com/books/v1/volumes';
let googleState = ''; // '' | 'ok' | 'quota' | 'chiave'
async function getGoogle(params) {
  try { const j = await getJSON(`/api/google?${params}`); googleState = 'ok'; return j; }
  catch (e) {
    if (e.message === '401') { toast('🔒 L\'accesso è scaduto: ricarico la pagina…', 3000); setTimeout(() => location.reload(), 2500); }
    if (e.message === '429') googleState = 'quota';
    if (e.message === '503') googleState = 'chiave';
    throw e;
  }
}
async function fromGoogle(isbn13, isbn10) {
  // 1) ricerca esatta per ISBN; 2) ISBN a 10 cifre; 3) il numero come testo libero, accettato solo se l'ISBN coincide
  const qs = [`isbn:${isbn13}`]; if (isbn10) qs.push(`isbn:${isbn10}`); qs.push(isbn13);
  for (const q of qs) {
    const j = await getGoogle(`q=${encodeURIComponent(q)}&maxResults=5`);
    const items = j?.items || [];
    const hit = q.startsWith('isbn:') ? items[0] : items.find(it => (it.volumeInfo?.industryIdentifiers || []).some(x => x.identifier === isbn13 || x.identifier === isbn10));
    if (hit?.volumeInfo) return mapGoogle(hit.volumeInfo);
  }
  return null;
}
async function fromOpenLibrary(isbn) {
  const j = await getJSON(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`);
  const v = j?.['ISBN:' + isbn]; if (!v) return null;
  return {
    titolo: v.title || '', sottotitolo: v.subtitle || '', autori: (v.authors || []).map(a => a.name).join('; '),
    editore: (v.publishers || []).map(p => p.name).join(', '), luogo: (v.publish_places || []).map(p => p.name).join(', '),
    anno: year(v.publish_date), pagine: v.number_of_pages ? String(v.number_of_pages) : '',
    copertina: v.cover?.medium || v.cover?.large || '', descrizione: typeof v.notes === 'string' ? v.notes : '',
    _soggetti: (v.subjects || []).slice(0, 6).map(s => s.name).join(', ')
  };
}
function mapOLSearch(d) {
  return {
    titolo: d.title || '', sottotitolo: d.subtitle || '', autori: (d.author_name || []).join('; '),
    editore: (d.publisher || [])[0] || '', luogo: (d.publish_place || [])[0] || '',
    anno: d.first_publish_year ? String(d.first_publish_year) : (d.publish_year ? String(Math.min(...d.publish_year)) : ''),
    pagine: d.number_of_pages_median ? String(d.number_of_pages_median) : '', lingua: langName((d.language || [])[0]),
    copertina: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '', _soggetti: (d.subject || []).slice(0, 6).join(', ')
  };
}
const OLF = 'fields=title,subtitle,author_name,publisher,publish_place,publish_year,first_publish_year,number_of_pages_median,cover_i,language,subject,isbn';
async function fromOpenLibrarySearch(isbn) {
  const j = await getJSON(`https://openlibrary.org/search.json?isbn=${isbn}&${OLF}&limit=1`);
  const d = j?.docs?.[0]; return d ? mapOLSearch(d) : null;
}
async function lookup(isbn13, isbn10) {
  const tries = [fromGoogle(isbn13, isbn10), fromOpenLibrary(isbn13), isbn10 ? fromOpenLibrary(isbn10) : Promise.resolve(null), fromOpenLibrarySearch(isbn13)];
  const res = await Promise.allSettled(tries);
  const ok = res.map(r => r.status === 'fulfilled' ? r.value : null);
  const failed = res.every(r => r.status === 'rejected');
  const g = ok[0] || {}, o = ok[1] || ok[2] || ok[3] || {};
  if (ok[1] || ok[2]) for (const [k, v] of Object.entries(ok[3] || {})) if (v && !o[k]) o[k] = v;
  if (!ok.some(Boolean)) return { data: null, offline: failed };
  const keys = ['titolo', 'sottotitolo', 'autori', 'editore', 'luogo', 'anno', 'pagine', 'lingua', 'descrizione', 'copertina', '_soggetti'];
  const out = {};
  for (const k of keys) out[k] = g[k] || o[k] || '';
  return { data: out, offline: false };
}

/* ---------- modello libro ---------- */
const FIELDS = ['isbn', 'titolo', 'sottotitolo', 'autori', 'curatore', 'editore', 'luogo', 'anno', 'pagine', 'lingua', 'collana', 'descrizione', 'copertina',
  'collocazione', 'genere', 'classe', 'eta', 'statoLettura', 'valutazione', 'copie', 'condizioni', 'parole', 'note', 'etichetta'];
function newBook(extra = {}) {
  const b = { id: uid('L'), creato: new Date().toISOString(), prestiti: [], copie: 1 };
  FIELDS.forEach(f => { if (!(f in b)) b[f] = f === 'etichetta' ? false : ''; });
  return Object.assign(b, extra);
}
const incomplete = b => !b.titolo || !b.autori || !b.editore || !b.anno;
const openLoans = b => (b.prestiti || []).filter(l => !l.reso);
const isLate = l => !l.reso && l.scadenza && l.scadenza < todayISO();
const loading = new Set();

const PARTICLES = new Set(['de', 'di', 'da', 'del', 'della', 'dei', 'degli', 'delle', 'dal', 'dalla', 'lo', 'la', 'le', 'van', 'von', 'der', 'den', 'du', 'des', 'mac', 'st.', 'san', 'dell\'', "d'"]);
function splitAuthors(s) { return String(s || '').split(/\s*;\s*/).map(x => x.trim()).filter(Boolean); }
function surname(name) {
  if (name.includes(',')) return name.split(',')[0].trim();
  const t = name.split(/\s+/); if (t.length === 1) return t[0];
  let i = t.length - 1; while (i > 1 && PARTICLES.has(t[i - 1].toLowerCase())) i--;
  if (i === 1 && PARTICLES.has(t[0].toLowerCase())) i = 0;
  return t.slice(i).join(' ');
}
function givenInitials(name) {
  let rest;
  if (name.includes(',')) rest = name.split(',').slice(1).join(' ');
  else { const s = surname(name); rest = name.slice(0, name.length - s.length); }
  return rest.split(/[\s.\-]+/).filter(Boolean).map(w => w[0].toUpperCase() + '.').join(' ');
}
const firstSurname = b => { const a = splitAuthors(b.autori)[0]; return a ? surname(a) : ''; };
function citation(b, html = false) {
  const au = splitAuthors(b.autori);
  let who = au.slice(0, 3).map(a => { const i = givenInitials(a); return surname(a) + (i ? ', ' + i : ''); }).join(' – ');
  if (au.length > 3) who += ' et al.';
  const tit = [b.titolo, b.sottotitolo].filter(Boolean).join('. ');
  const T = html ? `<i>${esc(tit)}</i>` : tit;
  const parts = [];
  if (who) parts.push(html ? esc(who) : who);
  if (tit) parts.push(T);
  if (b.curatore) parts.push((html ? esc : String)('a cura di ' + b.curatore));
  if (b.editore) parts.push(html ? esc(b.editore) : b.editore);
  const la = [b.luogo, b.anno].filter(Boolean).join(' ');
  if (la) parts.push(html ? esc(la) : la);
  return parts.length ? parts.join(', ') + '.' : '';
}
function hue(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
/* copertine caricate dagli utenti: salvate sul sito */
async function uploadCover(b, data) {
  try {
    const r = await fetch('/api/copertina?id=' + encodeURIComponent(b.id), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: data || '' }) });
    if (!r.ok) throw new Error(r.status);
    const cur = store.libri[b.id] || b;
    if (data) cur.copUp = Date.now(); else delete cur.copUp;
    save(cur); renderBooks();
  } catch { toast('⚠️ Non sono riuscito a salvare la copertina: riprova.', 4500); }
}
function coverSrc(b, override) {
  if (override !== undefined) return override || b.copertina || '';
  return b.copUp ? `/api/copertina?id=${encodeURIComponent(b.id)}&v=${b.copUp}` : (b.copertina || '');
}
function coverHTML(b, override) {
  const ph = `<div class="ph" style="background:hsl(${hue(b.titolo || b.isbn)} 38% 36%)"><b>${esc(b.titolo || 'Titolo da completare')}</b><small>${esc(splitAuthors(b.autori)[0] || '')}</small></div>`;
  const src = coverSrc(b, override);
  if (!src) return ph;
  return `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(this.nextElementSibling.content.cloneNode(true))"><template>${ph}</template>`;
}
/* riduce l'immagine a una miniatura leggera (circa 20-40 KB) */
function shrinkImage(blob, maxH = 420) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob); const im = new Image();
    im.onload = () => {
      const k = Math.min(1, maxH / im.naturalHeight, 300 / im.naturalWidth);
      const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82));
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
    im.src = url;
  });
}
/* copertina di Open Library cercata direttamente per ISBN, se le banche dati non ne hanno date */
function probeOLCover(isbn) {
  return new Promise(res => {
    const url = `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`;
    const im = new Image(); const t = setTimeout(() => res(''), 8000);
    im.onload = () => { clearTimeout(t); res(im.naturalWidth > 10 ? url : ''); };
    im.onerror = () => { clearTimeout(t); res(''); };
    im.referrerPolicy = 'no-referrer'; im.src = url;
  });
}

function googleNotice() {
  if (googleNotice.done) return; googleNotice.done = true;
  toast(googleState === 'chiave' ? '⚠️ La chiave Google non è impostata sul sito: va aggiunta su Netlify (GOOGLE_BOOKS_KEY).' : '⚠️ Google Books oggi non risponde (limite giornaliero raggiunto).', 6000);
}

/* ---------- inserimento ISBN ---------- */
const isbnInput = $('#isbnInput'), entryMsg = $('#entryMsg');
function setMsg(html, cls = '') { entryMsg.className = 'entry-msg ' + cls; entryMsg.innerHTML = html; }

$('#isbnForm').addEventListener('submit', e => {
  e.preventDefault();
  const raw = isbnInput.value.trim();
  if (!raw || ($('#pinPrefix').checked && raw === pinned)) return;
  const p = parseISBN(raw);
  if (!p.ok) { setMsg('✗ ' + esc(p.err), 'err'); isbnInput.select(); return; }
  if (settings.cat === 'classe' && !classeById(settings.classe)) { setMsg('Crea prima una classe con il pulsante «＋ Nuova classe».', 'warn'); return; }
  isbnInput.value = $('#pinPrefix').checked && pinned ? pinned : ''; isbnInput.focus();
  const dup = books().find(b => b.isbn === p.isbn13);
  if (dup) {
    setMsg(`Già in catalogo: <b>${esc(dup.titolo || p.isbn13)}</b> (${dup.copie || 1} ${+dup.copie > 1 ? 'copie' : 'copia'}).
      <button class="btn ghost small" data-act="plus" data-id="${dup.id}">+1 copia</button>
      <button class="btn ghost small" data-act="open" data-id="${dup.id}">Apri la scheda</button>`, 'warn');
    return;
  }
  const b = addBook(newBook({ isbn: p.isbn13 }));
  const altrove = vivi().filter(x => x.isbn === p.isbn13 && x.id !== b.id).map(dove);
  loading.add(b.id); renderAll();
  setMsg(`⏳ Cerco ${p.isbn13}…`);
  if (altrove.length) b._altrove = [...new Set(altrove)].join(', ');
  fillFromISBN(b, p, true);
});

async function fillFromISBN(b, p, announce) {
  loading.add(b.id); renderBooks();
  let res;
  try { res = await lookup(p.isbn13, p.isbn10); } catch { res = { data: null, offline: true }; }
  loading.delete(b.id);
  const altrove = b._altrove; delete b._altrove;
  const cur = byId(b.id); if (!cur) { renderBooks(); return; }
  b = cur;
  if (res.data) {
    const d = res.data;
    for (const k of Object.keys(d)) if (!k.startsWith('_') && d[k] && !b[k]) b[k] = d[k];
    if (!b.parole && d._soggetti) b.parole = d._soggetti;
  }
  if (!b.copertina && !b.copUp) { const u = await probeOLCover(b.isbn); if (u) b.copertina = u; }
  b = byId(b.id) || b;
  save(b); renderAll();
  if (!announce) return res;
  if (res.data) {
    const a = splitAuthors(b.autori)[0];
    setMsg(`✓ Aggiunto: <b>${esc(b.titolo)}</b>${a ? ' — ' + esc(a) : ''}${incomplete(b) ? ' <span class="tag todo">da completare</span>' : ''}${altrove ? ` <span class="hint">(presente anche in: ${esc(altrove)})</span>` : ''}
      <button class="btn ghost small" data-act="open" data-id="${b.id}">Apri la scheda</button>`, 'ok');
    if (googleState === 'quota' || googleState === 'chiave') googleNotice();
  } else if (googleState === 'quota' || googleState === 'chiave') {
    setMsg(`⚠️ La scheda ${b.isbn} è stata creata, ma <b>Google Books ${googleState === 'chiave' ? 'non è configurato sul sito' : 'oggi non risponde'}</b>: completala a mano o riprova più tardi con «Cerca di nuovo i libri da completare». <button class="btn ghost small" data-act="open" data-id="${b.id}">Completa ora</button>`, 'warn');
  } else if (res.offline) {
    setMsg(`⚠️ Nessuna connessione con le banche dati: la scheda ${b.isbn} è stata creata, completala a mano o riprova più tardi. <button class="btn ghost small" data-act="open" data-id="${b.id}">Completa ora</button>`, 'warn');
  } else {
    setMsg(`⚠️ ISBN ${b.isbn} non trovato nelle banche dati: scheda creata, da completare. <button class="btn ghost small" data-act="open" data-id="${b.id}">Completa ora</button>`, 'warn');
  }
  return res;
}

entryMsg.addEventListener('click', e => {
  const t = e.target.closest('button[data-act]'); if (!t) return;
  const b = byId(t.dataset.id); if (!b) return;
  if (t.dataset.act === 'plus') { b.copie = (+b.copie || 1) + 1; save(b); renderAll(); setMsg(`✓ Ora <b>${esc(b.titolo)}</b> ha ${b.copie} copie.`, 'ok'); isbnInput.focus(); }
  if (t.dataset.act === 'open') openBook(b.id);
});
$('#manualBtn').addEventListener('click', () => openBook(null));

/* ---------- prefissi frequenti (inserimento predittivo) ---------- */
let pinned = settings.pinned || '';
const fmtPrefix = p => p.length <= 5 ? p.slice(0, 3) + '-' + p.slice(3) + '-' : p.slice(0, 3) + '-' + p.slice(3, 5) + '-' + p.slice(5) + '-';
function prefixList() {
  const bs = vivi().filter(b => /^97[89]\d{10}$/.test(b.isbn || ''));
  const g7 = {};
  for (const b of bs) (g7[b.isbn.slice(0, 7)] ||= []).push(b);
  const out = [];
  for (const [p7, arr] of Object.entries(g7)) {
    const eds = new Set(arr.map(b => norm(b.editore)).filter(Boolean));
    if (eds.size > 1) { // editori diversi con lo stesso inizio: si distingue con una cifra in più
      const g8 = {}; for (const b of arr) (g8[b.isbn.slice(0, 8)] ||= []).push(b);
      for (const [p8, a8] of Object.entries(g8)) out.push([p8, a8]);
    } else out.push([p7, arr]);
  }
  const top = out.filter(([, a]) => a.length >= 2).sort((x, y) => y[1].length - x[1].length).slice(0, 6).map(([p, a]) => {
    const cnt = {}; a.forEach(b => { if (b.editore) cnt[b.editore] = (cnt[b.editore] || 0) + 1; });
    const ed = Object.entries(cnt).sort((x, y) => y[1] - x[1])[0]?.[0] || '';
    return { p, label: fmtPrefix(p), ed: ed.split(/[,;]/)[0].trim(), n: a.length };
  });
  return [{ p: '97888', label: '978-88-', ed: 'Italia', n: 0 }].concat(top);
}
function renderPrefixes() {
  const pref = $('#pinPrefix').checked ? pinned : '';
  $('#prefixChips').innerHTML = prefixList().map(x => `<button type="button" class="chip ${pref && pref === x.label ? 'on' : ''}" data-p="${x.label}" title="${x.n ? x.n + ' libri in catalogo' : 'Libri pubblicati in Italia'}">${esc(x.label)}<small>${esc(x.ed)}</small></button>`).join('');
}
$('#prefixChips').addEventListener('click', e => {
  const c = e.target.closest('.chip'); if (!c) return;
  pinned = c.dataset.p; settings.pinned = pinned; saveSettings();
  isbnInput.value = pinned; isbnInput.focus(); isbnInput.setSelectionRange(pinned.length, pinned.length);
  renderPrefixes();
});
$('#pinPrefix').checked = !!settings.pinOn;
$('#pinPrefix').addEventListener('change', e => {
  settings.pinOn = e.target.checked; saveSettings();
  if (e.target.checked) { if (!pinned) pinned = '978-88-'; if (!isbnInput.value) isbnInput.value = pinned; }
  else if (isbnInput.value === pinned) isbnInput.value = '';
  renderPrefixes(); isbnInput.focus();
});
isbnInput.addEventListener('keydown', e => { // Esc svuota il campo (o torna al prefisso)
  if (e.key === 'Escape') { isbnInput.value = $('#pinPrefix').checked ? pinned : ''; e.preventDefault(); }
});

/* un lettore di codici a barre "scrive" anche se il cursore non è nel campo */
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = document.activeElement?.tagName;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || $('#dlg').open || $('#dlg2').open) return;
  if (/^[0-9]$/.test(e.key)) { showView('catalogo'); isbnInput.focus(); const n = isbnInput.value.length; isbnInput.setSelectionRange(n, n); }
});

/* ---------- catalogo ---------- */
function fillFilters() {
  const bs = books();
  const opts = (sel, vals, first) => {
    const el = $(sel), cur = el.value;
    el.innerHTML = `<option value="">${first}</option>` + [...new Set(vals.filter(Boolean))].sort(coll.compare).map(v => `<option>${esc(v)}</option>`).join('');
    el.value = [...el.options].some(o => o.value === cur) ? cur : '';
  };
  opts('#fGenere', bs.map(b => b.genere), 'Tutti i generi');
  opts('#fClasse', bs.map(b => b.classe), 'Tutte le classi');
  opts('#fColl', bs.map(b => b.collocazione), 'Tutte le collocazioni');
  $('#dlColl').innerHTML = [...new Set(bs.map(b => b.collocazione).filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('');
  $('#dlGenere').innerHTML = [...new Set(bs.map(b => b.genere).filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('');
  $('#dlNomi').innerHTML = [...new Set(bs.flatMap(b => (b.prestiti || []).map(l => l.nome)).filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('');
}
function filtered() {
  const q = norm($('#q').value).split(/\s+/).filter(Boolean);
  const g = $('#fGenere').value, c = $('#fClasse').value, co = $('#fColl').value, st = $('#fStato').value, pr = $('#fPrestito').value;
  let list = books().filter(b => {
    if (g && b.genere !== g) return false;
    if (c && b.classe !== c) return false;
    if (co && b.collocazione !== co) return false;
    if (st && b.statoLettura !== st) return false;
    if (pr === 'disp' && openLoans(b).length >= (+b.copie || 1)) return false;
    if (pr === 'prest' && !openLoans(b).length) return false;
    if (pr === 'incompl' && !incomplete(b)) return false;
    if (q.length) {
      const hay = norm([b.titolo, b.sottotitolo, b.autori, b.curatore, b.editore, b.isbn, b.parole, b.note, b.collana, b.genere, b.collocazione, b.anno].join(' '));
      if (!q.every(w => hay.includes(w))) return false;
    }
    return true;
  });
  const s = $('#sortBy').value;
  const cmp = {
    autore: (a, b) => coll.compare(firstSurname(a) || '~', firstSurname(b) || '~') || coll.compare(a.titolo, b.titolo),
    titolo: (a, b) => coll.compare(a.titolo || '~', b.titolo || '~'),
    anno: (a, b) => (+b.anno || 0) - (+a.anno || 0),
    recenti: (a, b) => String(b.creato).localeCompare(String(a.creato)),
    collocazione: (a, b) => coll.compare(a.collocazione || '~', b.collocazione || '~') || coll.compare(firstSurname(a), firstSurname(b))
  }[s];
  return list.sort(cmp);
}
function tagsHTML(b) {
  const t = [];
  if (loading.has(b.id)) t.push('<span class="tag load">⏳ ricerca…</span>');
  const ol = openLoans(b);
  if (ol.length) t.push(`<span class="tag ${ol.some(isLate) ? 'late' : 'loan'}">${ol.some(isLate) ? 'in ritardo' : 'in prestito'}</span>`);
  if (!loading.has(b.id) && incomplete(b)) t.push('<span class="tag todo">da completare</span>');
  if (b.classe) t.push(`<span class="tag">${esc(b.classe)}</span>`);
  if (b.statoLettura) t.push(`<span class="tag">${esc(b.statoLettura)}</span>`);
  return t.join('');
}
function renderBooks() {
  const list = filtered(), box = $('#books');
  const total = books().length;
  $('#count').textContent = total ? (list.length === total ? `${total} ${total === 1 ? 'libro' : 'libri'} in ${catLabel()}` : `${list.length} ${list.length === 1 ? 'libro' : 'libri'} su ${total}`) : '';
  if (!total) {
    box.className = 'grid';
    box.innerHTML = `<div class="empty" style="grid-column:1/-1"><b>${esc(catLabel())}: ancora nessun libro</b>Scrivi l'ISBN di un libro nel campo in alto e premi Invio. Lo trovi sul retro di copertina, vicino al codice a barre, oppure nelle prime pagine.</div>`;
    return;
  }
  if (!list.length) { box.className = 'grid'; box.innerHTML = '<div class="empty" style="grid-column:1/-1"><b>Nessun libro corrisponde alla ricerca</b>Prova a cambiare le parole o ad azzerare i filtri.</div>'; return; }
  if (settings.view === 'list') {
    box.className = 'list';
    box.innerHTML = `<table><thead><tr><th>Collocazione</th><th>Autore</th><th>Titolo</th><th>Editore</th><th>Anno</th><th>Genere</th><th>Classe</th><th>Stato</th></tr></thead><tbody>` +
      list.map(b => `<tr data-id="${b.id}"><td>${esc(b.collocazione)}</td><td>${esc(splitAuthors(b.autori).join('; '))}</td><td><b>${esc(b.titolo || '(titolo da completare) ' + b.isbn)}</b><div class="tags">${tagsHTML(b)}</div></td><td>${esc(b.editore)}</td><td>${esc(b.anno)}</td><td>${esc(b.genere)}</td><td>${esc(b.classe)}</td><td>${esc(b.statoLettura)}</td></tr>`).join('') + '</tbody></table>';
  } else {
    box.className = 'grid';
    box.innerHTML = list.map(b => `<article class="card" data-id="${b.id}" tabindex="0">
      <div class="cv">${coverHTML(b)}</div>
      <div class="bd"><div class="t">${esc(b.titolo || 'Titolo da completare')}</div>
        <div class="a">${esc(splitAuthors(b.autori).join(', ') || (b.titolo ? '' : 'ISBN ' + b.isbn))}</div>
        <div class="tags">${tagsHTML(b)}</div>
        <div class="m">${esc([b.editore, b.anno].filter(Boolean).join(', '))}${b.collocazione ? ' · 📍 ' + esc(b.collocazione) : ''}${+b.copie > 1 ? ' · ' + b.copie + ' copie' : ''}</div></div></article>`).join('');
  }
}
$('#books').addEventListener('click', e => { const el = e.target.closest('[data-id]'); if (el) openBook(el.dataset.id); });
$('#books').addEventListener('keydown', e => { if (e.key === 'Enter') { const el = e.target.closest('[data-id]'); if (el) openBook(el.dataset.id); } });
['#q', '#fGenere', '#fClasse', '#fColl', '#fStato', '#fPrestito', '#sortBy'].forEach(s => $(s).addEventListener('input', renderBooks));
$('#resetFilters').addEventListener('click', () => { $('#q').value = ''; ['#fGenere', '#fClasse', '#fColl', '#fStato', '#fPrestito'].forEach(s => $(s).value = ''); renderBooks(); });
$('#vGrid').addEventListener('click', () => { settings.view = 'grid'; saveSettings(); syncView(); renderBooks(); });
$('#vList').addEventListener('click', () => { settings.view = 'list'; saveSettings(); syncView(); renderBooks(); });
function syncView() { $('#vGrid').classList.toggle('on', settings.view !== 'list'); $('#vList').classList.toggle('on', settings.view === 'list'); }

function renderStats() {
  const bs = books();
  const copie = bs.reduce((s, b) => s + (+b.copie || 1), 0);
  const prest = bs.reduce((s, b) => s + openLoans(b).length, 0);
  const late = bs.reduce((s, b) => s + openLoans(b).filter(isLate).length, 0);
  const inc = bs.filter(incomplete).length;
  $('#stats').innerHTML = `<div class="stat"><b>${bs.length}</b><span>titoli</span></div><div class="stat"><b>${copie}</b><span>copie</span></div>
    <div class="stat"><b>${prest}</b><span>in prestito</span></div>${inc ? `<div class="stat" style="cursor:pointer" id="stInc" title="Mostra i libri da completare"><b>${inc}</b><span>da completare</span></div>` : ''}`;
  $('#loanBadge').textContent = late || '';
  $('#loanBadge').title = late ? `${late} prestiti in ritardo` : '';
  const si = $('#stInc'); if (si) si.onclick = () => { showView('catalogo'); $('#fPrestito').value = 'incompl'; renderBooks(); };
}

/* ---------- viste ---------- */
function showView(v) {
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  $$('.view').forEach(s => s.classList.toggle('hidden', s.id !== 'view-' + v));
  if (v === 'prestiti') renderLoans();
  if (v === 'etichette') renderLabels();
  if (v === 'dati') renderDataInfo();
}
$$('.tabs button').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));

const labKey = () => settings.cat === 'classe' ? 'classe:' + settings.classe : settings.cat;
const labDefault = () => settings.cat === 'classe' ? `Biblioteca ${classeNome(settings.classe)}` : `Biblioteca · ${CATS[settings.cat]}`;
function setCat(c) {
  settings.cat = c;
  if (c === 'classe' && !classeById(settings.classe)) settings.classe = classiAttive()[0]?.id || '';
  saveSettings();
  $$('.switch button').forEach(b => { b.classList.toggle('on', b.dataset.cat === c); b.setAttribute('aria-selected', b.dataset.cat === c); });
  document.title = `Officina della Biblioteca · ${catLabel()}`;
  labSel.clear(); $('#labHead').value = settings.labHead[labKey()] ?? labDefault();
  renderClassBar(); syncLoanForm();
  setMsg('');
  renderAll();
  const v = $('.tabs button.on')?.dataset.view; if (v && v !== 'catalogo') showView(v);
}
$$('.switch button').forEach(b => b.addEventListener('click', () => setCat(b.dataset.cat)));

function applyTheme() {
  const t = settings.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = t;
  $('#themeBtn').textContent = t === 'dark' ? '☀️' : '🌙';
}
$('#themeBtn').addEventListener('click', () => {
  settings.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; saveSettings(); applyTheme();
});

function renderAll() { fillFilters(); renderStats(); renderBooks(); renderPrefixes(); }

/* ---------- scheda ---------- */
const dlg = $('#dlg'), form = $('#bookForm');
let editing = null; // { id, isNew, draft }

function openBook(id) {
  const b = id ? byId(id) : newBook();
  if (!b) return;
  editing = { id: b.id, isNew: !id, draft: b, cover: undefined };
  for (const f of FIELDS) {
    const el = form.elements[f]; if (!el) continue;
    if (el.type === 'checkbox') el.checked = !!b[f]; else el.value = b[f] ?? '';
  }
  form.elements.copie.value = b.copie || 1;
  setStars(+b.valutazione || 0);
  $('#dlgKicker').textContent = `Scheda bibliografica · ${id ? dove(b) : catLabel()}`;
  fillMoveSelect(id ? b : { cat: settings.cat, classeId: settings.classe });
  $('#lastEdit').textContent = id && b.modificato ? `Ultima modifica: ${b.modificatoDa || '—'}, ${fmtDate(b.modificato.slice(0, 10))}` + (b.creatoDa && b.creatoDa !== b.modificatoDa ? ` · inserito da ${b.creatoDa}` : '') : '';
  $('#delBook').classList.toggle('hidden', !id);
  $('#refetch').classList.toggle('hidden', false);
  sheetTab('bib');
  $('#titleResults').classList.add('hidden');
  updateHead(); setWebLinks();
  renderLoanSection();
  dlg.showModal();
  if (!id) form.elements.titolo.focus();
}
function readForm() {
  const o = {};
  for (const f of FIELDS) {
    const el = form.elements[f]; if (!el) continue;
    o[f] = el.type === 'checkbox' ? el.checked : el.value.trim();
  }
  o.copie = Math.max(1, parseInt(o.copie, 10) || 1);
  return o;
}
function updateHead() {
  const o = Object.assign({}, editing.draft, readForm());
  $('#dlgTitle').textContent = o.titolo || (editing.isNew ? 'Nuovo libro' : 'Titolo da completare');
  $('#citeText').innerHTML = citation(o, true) || '<span class="hint">La citazione compare quando inserisci autore e titolo.</span>';
  $('#coverBox').innerHTML = coverHTML(o, editing.cover);
  $('#coverDel').classList.toggle('hidden', !coverSrc(o, editing.cover));
}
form.addEventListener('input', e => { if (['titolo', 'sottotitolo', 'autori', 'curatore', 'editore', 'luogo', 'anno', 'copertina'].includes(e.target.name)) updateHead(); });
$$('.sheet-tabs button').forEach(b => b.addEventListener('click', () => sheetTab(b.dataset.st)));
function sheetTab(t) {
  $$('.sheet-tabs button').forEach(b => b.classList.toggle('on', b.dataset.st === t));
  $$('.st').forEach(s => s.classList.toggle('hidden', s.id !== 'st-' + t));
}
function setStars(n) {
  form.elements.valutazione.value = n || '';
  $('#stars').innerHTML = [1, 2, 3, 4, 5].map(i => `<button type="button" data-v="${i}" class="${i <= n ? 'on' : ''}" aria-label="${i} stelle">★</button>`).join('');
}
$('#stars').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const v = +b.dataset.v; setStars(+form.elements.valutazione.value === v ? 0 : v); });

form.addEventListener('submit', e => {
  e.preventDefault();
  const o = readForm();
  if (o.isbn) {
    const p = parseISBN(o.isbn);
    if (!p.ok) { sheetTab('bib'); toast('ISBN non valido: ' + p.err, 4000); form.elements.isbn.focus(); return; }
    o.isbn = p.isbn13;
    const [mc, mid] = $('#moveTo').value.split(':');
    const dup = vivi().find(x => x.isbn === o.isbn && x.id !== editing.id && x.cat === mc && (mc !== 'classe' || x.classeId === mid));
    if (dup) { toast(`Questo ISBN è già presente in ${dove(dup)}: «${dup.titolo}».`, 4000); return; }
  }
  if (!o.titolo) { sheetTab('bib'); toast('Serve almeno il titolo.'); form.elements.titolo.focus(); return; }
  const [cat, cid] = $('#moveTo').value.split(':');
  let b;
  if (editing.isNew) b = addBook(Object.assign(editing.draft, o), cat, cid);
  else {
    b = byId(editing.id); if (!b) { dlg.close(); return toast('Questa scheda è stata eliminata da un collega.', 4500); }
    Object.assign(b, o); b.cat = cat; if (cat === 'classe') b.classeId = cid; else delete b.classeId;
    save(b);
  }
  if (editing.cover === null && !b.copUp && !o.copertina) { /* niente da fare */ }
  else if (editing.cover !== undefined) uploadCover(b, editing.cover);
  const spostato = b.cat !== settings.cat || (cat === 'classe' && cid !== settings.classe);
  dlg.close(); renderAll(); toast(spostato ? `✓ Scheda salvata e spostata in ${dove(b)}` : '✓ Scheda salvata');
});
const closeDlg = () => dlg.close();
$('#dlgClose').addEventListener('click', closeDlg);
$('#cancelBook').addEventListener('click', closeDlg);
dlg.addEventListener('close', () => { editing = null; if (!$('#view-catalogo').classList.contains('hidden')) isbnInput.focus(); });
dlg.addEventListener('click', e => { if (e.target === dlg) closeDlg(); });

$('#copyCite').addEventListener('click', async () => {
  const txt = citation(Object.assign({}, editing.draft, readForm()));
  if (!txt) return toast('Non c\'è ancora nulla da copiare.');
  try { await navigator.clipboard.writeText(txt); toast('📋 Citazione copiata'); }
  catch { const ta = document.createElement('textarea'); ta.value = txt; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('📋 Citazione copiata'); }
});
$('#refetch').addEventListener('click', async () => {
  const p = parseISBN(form.elements.isbn.value);
  if (!p.ok) return toast('Inserisci prima un ISBN valido.');
  toast('⏳ Cerco nelle banche dati…', 10000);
  const res = await lookup(p.isbn13, p.isbn10).catch(() => ({ data: null, offline: true }));
  if (!res.data) return toast(res.offline ? 'Banche dati non raggiungibili: riprova più tardi.' : 'ISBN non trovato nelle banche dati.', 4000);
  let n = 0;
  for (const [k, v] of Object.entries(res.data)) {
    if (k.startsWith('_') || !v) continue;
    const el = form.elements[k]; if (el && !el.value.trim()) { el.value = v; n++; }
  }
  if (!form.elements.parole.value.trim() && res.data._soggetti) { form.elements.parole.value = res.data._soggetti; n++; }
  updateHead();
  toast(n ? `✓ Completati ${n} campi vuoti (premi «Salva la scheda» per confermare)` : 'I campi erano già tutti compilati: nulla da aggiungere.', 4500);
});
function setWebLinks() {
  const isbn = form.elements.isbn.value.replace(/[^0-9X]/gi, '');
  const q = isbn || [form.elements.titolo.value, splitAuthors(form.elements.autori.value)[0]].filter(Boolean).join(' ');
  $('#webGoogle').href = 'https://www.google.com/search?q=' + encodeURIComponent(isbn ? 'ISBN ' + isbn : q);
  $('#webIbs').href = 'https://www.ibs.it/search/?ts=as&query=' + encodeURIComponent(q);
  $('#webGoogle').classList.toggle('hidden', !q); $('#webIbs').classList.toggle('hidden', !q);
}
form.addEventListener('input', e => { if (['isbn', 'titolo', 'autori'].includes(e.target.name)) setWebLinks(); });
let titleHits = [];
$('#byTitle').addEventListener('click', async () => {
  const t = form.elements.titolo.value.trim(), a = splitAuthors(form.elements.autori.value)[0] || '';
  const box = $('#titleResults');
  if (!t && !a) { toast('Scrivi almeno il titolo (o l\'autore) e poi cerca.'); sheetTab('bib'); form.elements.titolo.focus(); return; }
  sheetTab('bib'); box.classList.remove('hidden'); box.innerHTML = '<h4>⏳ Cerco libri simili…</h4>';
  const gq = [t && `intitle:${t}`, a && `inauthor:${a}`].filter(Boolean).join('+');
  const olq = [t && 'title=' + encodeURIComponent(t), a && 'author=' + encodeURIComponent(a)].filter(Boolean).join('&');
  const [g, o] = await Promise.allSettled([
    getGoogle(`q=${encodeURIComponent(gq).replace(/%2B/g, '+')}&maxResults=8`),
    getJSON(`https://openlibrary.org/search.json?${olq}&${OLF}&limit=6`)
  ]);
  titleHits = [];
  if (g.status === 'fulfilled') for (const it of g.value?.items || []) if (it.volumeInfo) titleHits.push(Object.assign(mapGoogle(it.volumeInfo), { _fonte: 'Google Books', _isbn: (it.volumeInfo.industryIdentifiers || []).find(x => x.type === 'ISBN_13')?.identifier || '' }));
  if (o.status === 'fulfilled') for (const d of o.value?.docs || []) titleHits.push(Object.assign(mapOLSearch(d), { _fonte: 'Open Library', _isbn: (d.isbn || []).find(x => x.length === 13) || '' }));
  if (!titleHits.length) { box.innerHTML = `<h4>Nessun risultato per «${esc([t, a].filter(Boolean).join(' – '))}».</h4><p class="hint">Prova con meno parole (solo il cognome dell'autore, o la parte principale del titolo), oppure usa i pulsanti Google e IBS.</p>`; return; }
  box.innerHTML = `<h4>Scegli il libro che corrisponde: riempirò solo i campi ancora vuoti (l'ISBN della tua copia resta il tuo).</h4>` +
    titleHits.map((h, i) => `<div class="tr">${h.copertina ? `<img src="${esc(h.copertina)}" alt="" referrerpolicy="no-referrer" onerror="this.className='noimg';this.removeAttribute('src')">` : '<span class="noimg"></span>'}
      <div class="ti"><b>${esc(h.titolo)}</b>${h.sottotitolo ? ' – ' + esc(h.sottotitolo) : ''}<div>${esc([h.autori.replace(/; /g, ', '), h.editore, h.anno].filter(Boolean).join(' · '))}</div><div>${esc(h._fonte)}${h._isbn ? ' · ISBN ' + esc(h._isbn) : ''}</div></div>
      <button type="button" class="btn ghost small" data-hit="${i}">Usa questi dati</button></div>`).join('') +
    '<div class="row-btns"><button type="button" class="btn ghost small" id="trClose">Chiudi</button></div>';
});
$('#titleResults').addEventListener('click', e => {
  if (e.target.id === 'trClose') { $('#titleResults').classList.add('hidden'); return; }
  const b = e.target.closest('[data-hit]'); if (!b) return;
  const h = titleHits[+b.dataset.hit]; let n = 0;
  for (const [k, v] of Object.entries(h)) {
    if (k.startsWith('_') || !v) continue; const el = form.elements[k]; if (!el) continue;
    const cur = el.value.trim();
    // completa anche titolo e autore scritti in forma abbreviata (es. «De Amicis» → «Edmondo De Amicis»)
    if (!cur || (['titolo', 'autori'].includes(k) && norm(v).includes(norm(cur)) && norm(v) !== norm(cur))) { el.value = v; n++; }
  }
  if (!form.elements.parole.value.trim() && h._soggetti) { form.elements.parole.value = h._soggetti; n++; }
  $('#titleResults').classList.add('hidden'); updateHead(); setWebLinks();
  toast(n ? `✓ Completati ${n} campi: controllali e premi «Salva la scheda»` : 'I campi erano già tutti compilati.', 4500);
});

async function takeImage(blob) {
  if (!blob || !/^image\//.test(blob.type)) return toast('Questo file non è un\'immagine.');
  try { editing.cover = await shrinkImage(blob); updateHead(); toast('🖼️ Copertina pronta: premi «Salva la scheda» per tenerla'); }
  catch { toast('Non riesco a leggere questa immagine.'); }
}
$('#coverFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) takeImage(f); });
$('#coverBox').addEventListener('click', () => $('#coverFile').click());
$('#coverDel').addEventListener('click', () => { editing.cover = null; form.elements.copertina.value = ''; updateHead(); });
const cb = $('#coverBox');
['dragenter', 'dragover'].forEach(ev => cb.addEventListener(ev, e => { e.preventDefault(); cb.classList.add('drop'); }));
['dragleave', 'drop'].forEach(ev => cb.addEventListener(ev, () => cb.classList.remove('drop')));
cb.addEventListener('drop', async e => {
  e.preventDefault();
  const f = [...(e.dataTransfer.files || [])].find(x => x.type.startsWith('image/'));
  if (f) return takeImage(f);
  const u = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
  if (/^https?:\/\//.test(u)) { form.elements.copertina.value = u.trim(); editing.cover = null; updateHead(); toast('🖼️ Copertina collegata dall\'indirizzo web'); }
});
dlg.addEventListener('paste', e => {
  const it = [...(e.clipboardData?.items || [])].find(x => x.type.startsWith('image/'));
  if (it) { e.preventDefault(); takeImage(it.getAsFile()); }
});
form.elements.copertina.addEventListener('input', () => { if (form.elements.copertina.value.trim()) editing.cover = null; updateHead(); });

/* ---------- incolla dati copiati da una pagina web (IBS, Feltrinelli, Amazon, siti degli editori…) ---------- */
const WEBLAB = [
  ['titolo', /^(titolo|title)$/],
  ['autori', /^(autore|autori|autrice|autore principale|scritto da|author|authors|di)$/],
  ['curatore', /^(curatore|a cura di|traduttore|traduzione|traduttrice|tradotto da|illustratore|illustrazioni)$/],
  ['editore', /^(editore|casa editrice|edizioni|publisher|marchio)$/],
  ['collana', /^(collana|serie)$/],
  ['anno', /^(anno|anno edizione|anno di edizione|anno di pubblicazione|data di pubblicazione|pubblicazione|data pubblicazione|in commercio dal|data uscita|uscita|edizione)$/],
  ['pagine', /^(pagine|numero pagine|numero di pagine|n. pagine|lunghezza stampa|pagine e formato)$/],
  ['lingua', /^(lingua|language)$/],
  ['luogo', /^(luogo|luogo di edizione|luogo di pubblicazione)$/],
  ['isbn', /^(isbn|isbn-13|isbn13|isbn-10|ean|codice ean|ean13|ean 13)$/],
  ['_pag', /^(copertina flessibile|copertina rigida|brossura|rilegato|tascabile|paperback|hardcover|formato)$/]
];
function parseWebText(txt) {
  const lines = String(txt).replace(/[\u200e\u200f\u00a0]/g, ' ').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const out = {};
  const clean = v => v.replace(/^[:\-–\s]+/, '').trim();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([^:\t]{2,40}?)\s*(?::|\t)\s*(.*)$/) || [null, lines[i], ''];
    const lab = norm(m[1]).replace(/\s+/g, ' ').replace(/\s*:$/, '');
    const hit = WEBLAB.find(([, re]) => re.test(lab));
    if (!hit) continue;
    let v = clean(m[2] || '');
    if (!v && i + 1 < lines.length && !WEBLAB.some(([, re]) => re.test(norm(lines[i + 1]).replace(/\s*:$/, '')))) v = clean(lines[++i]);
    if (!v) continue;
    let k = hit[0];
    if (k === 'editore') { const y = year(v); if (y && !out.anno) out.anno = y; v = v.replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ').replace(/[,;]\s*\d.*$/, '').trim(); }
    if (k === 'anno') { v = year(v); }
    if (k === 'pagine' || k === '_pag') { const n = (v.match(/(\d{2,4})\s*(p\b|pp|pag|pagine|pages)?/i) || [])[1]; if (!n) continue; k = 'pagine'; v = n; }
    if (k === 'isbn') { const p = parseISBN(v); if (!p.ok) continue; v = p.isbn13; }
    if (k === 'autori') v = v.split(/\s*(?:,|;| e | and |\/)\s*/).filter(x => x && !/^\(.*\)$/.test(x)).map(x => x.replace(/\s*\((autore|author|a cura di|traduttore)\)/i, '').trim()).join('; ');
    if (v && !out[k]) out[k] = v;
  }
  return out;
}
const WEBNAMES = { titolo: 'Titolo', autori: 'Autori', curatore: 'Curatore / traduttore', editore: 'Editore', collana: 'Collana', anno: 'Anno', pagine: 'Pagine', lingua: 'Lingua', luogo: 'Luogo', isbn: 'ISBN' };
$('#pasteWeb').addEventListener('click', () => {
  sheetTab('bib');
  const box = $('#titleResults'); box.classList.remove('hidden');
  box.innerHTML = `<h4>Incolla qui il testo copiato dalla pagina del libro</h4>
    <p class="hint">Su IBS, Feltrinelli, Amazon o sul sito dell'editore seleziona la parte con i dettagli (Editore, Anno, Pagine, EAN…), copiala con Ctrl+C e incollala qui sotto con Ctrl+V.</p>
    <textarea id="webPaste" placeholder="Editore: Feltrinelli&#10;Collana: Universale Economica&#10;Anno edizione: 2024&#10;Pagine: 192 p., Brossura&#10;EAN: 9788807…"></textarea>
    <div id="webRecog" class="recog"></div>
    <div class="row-btns"><button type="button" class="btn primary small" id="webApply" disabled>Inserisci nella scheda</button><button type="button" class="btn ghost small" id="trClose">Chiudi</button></div>`;
  const ta = $('#webPaste'); ta.focus();
  let found = {};
  const update = () => {
    found = parseWebText(ta.value);
    const keys = Object.keys(found);
    $('#webRecog').innerHTML = !ta.value.trim() ? '' : keys.length
      ? '<b>Ho riconosciuto:</b>' + keys.map(k => { const cur = form.elements[k]?.value.trim(); return `<div>${WEBNAMES[k]}: <b>${esc(found[k])}</b>${cur && cur !== found[k] ? ` <span class="hint">(ora: ${esc(cur)} — verrà sostituito)</span>` : ''}</div>`; }).join('')
      : '<span class="hint">Non riconosco ancora nessun dato: copia anche le etichette (per esempio «Editore:», «Anno edizione:», «Pagine:»).</span>';
    $('#webApply').disabled = !keys.length;
  };
  ta.addEventListener('input', update);
  $('#webApply').addEventListener('click', () => {
    if (found.isbn && form.elements.isbn.value.trim()) {
      const cur = parseISBN(form.elements.isbn.value);
      if (cur.ok && cur.isbn13 !== found.isbn && !confirm(`L'ISBN della pagina (${found.isbn}) è diverso da quello della scheda (${cur.isbn13}): forse è un'altra edizione. Inserisco comunque gli altri dati?`)) return;
      delete found.isbn;
    }
    let n = 0; for (const [k, v] of Object.entries(found)) { const el = form.elements[k]; if (el) { el.value = v; n++; } }
    box.classList.add('hidden'); updateHead(); setWebLinks();
    toast(`✓ Inseriti ${n} dati: controllali e premi «Salva la scheda»`, 4500);
  });
});

$('#delBook').addEventListener('click', async () => {
  const b = byId(editing.id);
  if (!await confirmBox('Eliminare la scheda?', `<p>«<b>${esc(b.titolo || b.isbn)}</b>» verrà tolto da ${esc(dove(b))} e spostato nel <b>cestino</b>: per 30 giorni si può recuperare dalla sezione «Excel e backup».</p>`, 'Sposta nel cestino')) return;
  eliminaLibri(b); dlg.close(); renderAll(); toast('🗑️ Scheda spostata nel cestino');
});

/* ---------- prestiti ---------- */
function renderLoanSection() {
  const stored = editing && !editing.isNew ? byId(editing.id) : null;
  const tabBtn = $('.sheet-tabs [data-st="pre"]');
  tabBtn.disabled = !stored; tabBtn.title = stored ? '' : 'Salva prima la scheda';
  const ol = stored ? openLoans(stored) : [];
  $('#preCount').textContent = ol.length ? `(${ol.length})` : '';
  if (!stored) return;
  const copie = +stored.copie || 1, disp = copie - ol.length;
  $('#loanNow').innerHTML = (ol.length ? ol.map(l => loanRowHTML(stored, l, false)).join('') : '<p class="hint">Il libro è disponibile.</p>') +
    `<p class="hint">Copie: ${copie} · disponibili: ${Math.max(0, disp)}</p>`;
  $('#loanForm').disabled = disp <= 0;
  $('#loanForm legend').textContent = disp <= 0 ? 'Tutte le copie sono in prestito' : 'Nuovo prestito';
  $('#lnData').value = todayISO(); $('#lnScad').value = addDays(todayISO(), LOAN_DAYS);
  syncLoanForm();
  const hist = (stored.prestiti || []).filter(l => l.reso).sort((a, b) => b.reso.localeCompare(a.reso));
  $('#loanHist').innerHTML = hist.length ? hist.map(l => `<div class="loanrow"><div class="info"><span class="who">${esc(l.nome)}</span> ${l.classe ? '· ' + esc(l.classe) : ''}<div class="when">dal ${fmtDate(l.data)} al ${fmtDate(l.reso)}${l.registratoDa ? ' · registrato da ' + esc(l.registratoDa) : ''}</div></div></div>`).join('') : '<p class="hint">Nessun prestito concluso.</p>';
}
function loanRowHTML(b, l, withTitle) {
  const late = isLate(l);
  return `<div class="loanrow ${late ? 'late' : ''}" data-book="${b.id}" data-loan="${l.id}">
    <div class="info">${withTitle ? `<div><b>${esc(b.titolo || b.isbn)}</b> <span class="hint">${esc(splitAuthors(b.autori)[0] || '')}</span></div>` : ''}
      <span class="who">${esc(l.nome)}</span>${l.classe ? ' · ' + esc(l.classe) : ''}
      <div class="when ${late ? 'late' : ''}">dal ${fmtDate(l.data)} · restituzione ${l.scadenza ? 'entro il ' + fmtDate(l.scadenza) : 'senza scadenza'}${late ? ' — IN RITARDO' : ''}${l.registratoDa ? ` <span class="hint">· registrato da ${esc(l.registratoDa)}</span>` : ''}</div></div>
    <button class="btn ghost small" data-la="ext">+15 giorni</button>
    <button class="btn primary small" data-la="ret">✓ Restituito</button>
    ${withTitle ? '<button class="btn ghost small" data-la="open">Scheda</button>' : ''}</div>`;
}
$('#lnAdd').addEventListener('click', () => {
  const b = byId(editing.id); let nome = $('#lnNome').value.trim();
  const inClasse = b.cat === 'classe';
  if (!nome) { toast(inClasse ? 'Scrivi il codice dello studente (es. 13D).' : 'Scrivi a chi presti il libro.'); $('#lnNome').focus(); return; }
  if (inClasse) nome = nome.toUpperCase().replace(/\s+/g, '');
  const classe = inClasse ? classeNome(b.classeId) : $('#lnClasse').value.trim();
  (b.prestiti ||= []).push({ id: uid('P'), nome, classe, data: $('#lnData').value || todayISO(), scadenza: $('#lnScad').value, reso: null, registratoDa: settings.utente });
  save(b); $('#lnNome').value = ''; $('#lnClasse').value = '';
  renderLoanSection(); renderAll(); toast(`✓ Prestito registrato a ${nome}`);
});
function loanAction(e) {
  const btn = e.target.closest('[data-la]'); if (!btn) return;
  const row = btn.closest('.loanrow'); const b = byId(row.dataset.book); const l = b?.prestiti.find(x => x.id === row.dataset.loan); if (!l) return;
  if (btn.dataset.la === 'ret') { l.reso = todayISO(); l.resoDa = settings.utente; toast(`✓ «${b.titolo}» restituito`); }
  if (btn.dataset.la === 'ext') { l.scadenza = addDays(l.scadenza && l.scadenza > todayISO() ? l.scadenza : todayISO(), 15); toast(`Nuova scadenza: ${fmtDate(l.scadenza)}`); }
  if (btn.dataset.la === 'open') return openBook(b.id);
  save(b); renderAll(); if (dlg.open) renderLoanSection(); if (!$('#view-prestiti').classList.contains('hidden')) renderLoans();
}
$('#loanNow').addEventListener('click', loanAction);
$('#loansOpen').addEventListener('click', loanAction);
$('#loansClosed').addEventListener('click', e => { const r = e.target.closest('[data-book]'); if (r) openBook(r.dataset.book); });

function renderLoans() {
  const open = [], closed = [];
  for (const b of books()) for (const l of b.prestiti || []) (l.reso ? closed : open).push([b, l]);
  open.sort((x, y) => (x[1].scadenza || '9999').localeCompare(y[1].scadenza || '9999'));
  closed.sort((x, y) => y[1].reso.localeCompare(x[1].reso));
  $('#loansOpen').innerHTML = open.length ? open.map(([b, l]) => loanRowHTML(b, l, true)).join('') : '<div class="empty"><b>Nessun prestito in corso</b>Per prestare un libro, apri la sua scheda e scegli la scheda «Prestiti».</div>';
  $('#loansClosed').innerHTML = closed.length ? closed.slice(0, 200).map(([b, l]) => `<div class="loanrow" data-book="${b.id}" style="cursor:pointer"><div class="info"><b>${esc(b.titolo || b.isbn)}</b> — <span class="who">${esc(l.nome)}</span>${l.classe ? ' · ' + esc(l.classe) : ''}<div class="when">dal ${fmtDate(l.data)} al ${fmtDate(l.reso)}</div></div></div>`).join('') : '<p class="hint">Ancora nessun prestito restituito.</p>';
}

/* ---------- conferme ---------- */
function confirmBox(title, html, yes = 'Conferma') {
  return new Promise(res => {
    const d = $('#dlg2'); $('#d2Title').textContent = title; $('#d2Body').innerHTML = html; $('#d2Yes').textContent = yes;
    const done = v => { d.close(); $('#d2Yes').onclick = $('#d2No').onclick = null; res(v); };
    $('#d2Yes').onclick = () => done(true); $('#d2No').onclick = () => done(false);
    d.onclose = () => res(false);
    d.showModal();
  });
}

function promptBox(title, html, value = '', ph = '') {
  return new Promise(res => {
    const d = $('#dlg2'); $('#d2Title').textContent = title;
    $('#d2Body').innerHTML = `<p>${html}</p><input id="d2Input" class="d2input" placeholder="${esc(ph)}" autocomplete="off">`;
    const inp = $('#d2Input'); inp.value = value; $('#d2Yes').textContent = 'OK';
    let fatto = false;
    const done = v => { if (fatto) return; fatto = true; d.close(); $('#d2Yes').onclick = $('#d2No').onclick = null; inp.onkeydown = null; res(v); };
    $('#d2Yes').onclick = () => done(inp.value); $('#d2No').onclick = () => done(null);
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); done(inp.value); } };
    d.onclose = () => done(null);
    d.showModal(); setTimeout(() => { inp.focus(); inp.select(); }, 30);
  });
}

/* ---------- stampa ---------- */
function printWith(html, pageCss) {
  $('#printArea').innerHTML = html;
  let st = $('#pageStyle'); if (!st) { st = document.createElement('style'); st.id = 'pageStyle'; document.head.append(st); }
  st.textContent = pageCss;
  setTimeout(() => { window.print(); }, 60);
}
window.addEventListener('afterprint', () => { $('#printArea').innerHTML = ''; });

$('#printList').addEventListener('click', () => {
  const list = filtered();
  if (!list.length) return toast('Nessun libro da stampare.');
  const rows = list.map((b, i) => `<tr><td>${i + 1}</td><td>${esc(b.collocazione)}</td><td>${esc(citation(b))}</td><td>${esc(b.genere)}</td><td>${esc(b.classe)}</td><td>${esc(b.isbn)}</td><td>${+b.copie > 1 ? b.copie : ''}</td></tr>`).join('');
  printWith(`<div class="plist"><h1>${esc(catLabel())}</h1><p>${list.length} libri · stampato il ${fmtDate(todayISO())}</p>
    <table><thead><tr><th>#</th><th>Collocazione</th><th>Riferimento bibliografico</th><th>Genere</th><th>Classe</th><th>ISBN</th><th>Copie</th></tr></thead><tbody>${rows}</tbody></table></div>`,
    '@page{size:A4 landscape;margin:12mm}');
});

/* ---------- etichette ---------- */
const LAB = {
  '3x8': { cols: 3, rows: 8, w: 70, h: 37, top: 0.5, left: 0, gx: 0, gy: 0, f: [15, 11, 8.5, 7] },
  '3x7': { cols: 3, rows: 7, w: 70, h: 42.3, top: 0.4, left: 0, gx: 0, gy: 0, f: [16, 12, 9, 7.5] },
  '4x10': { cols: 4, rows: 10, w: 52.5, h: 29.7, top: 0, left: 0, gx: 0, gy: 0, f: [13, 9.5, 7, 6] },
  '5x13': { cols: 5, rows: 13, w: 38.1, h: 21.2, top: 10.7, left: 4.75, gx: 2.5, gy: 0, f: [10, 7.5, 5.8, 5] }
};
const labSel = new Set();
function renderLabels() {
  const list = [...books()].sort((a, b) => coll.compare(a.collocazione || '~', b.collocazione || '~') || coll.compare(firstSurname(a), firstSurname(b)));
  $('#labList').innerHTML = list.length ? list.map(b => `<label class="labitem"><input type="checkbox" data-id="${b.id}" ${labSel.has(b.id) ? 'checked' : ''}>
    <span class="lc">${esc(b.collocazione || '—')}</span><span class="lt">${esc((firstSurname(b) ? firstSurname(b) + ' · ' : '') + (b.titolo || b.isbn))}${b.etichetta ? ' ✓' : ''}</span></label>`).join('')
    : '<div class="empty" style="grid-column:1/-1"><b>Nessun libro nel catalogo</b></div>';
}
$('#labList').addEventListener('change', e => { const c = e.target; if (c.dataset.id) c.checked ? labSel.add(c.dataset.id) : labSel.delete(c.dataset.id); });
$('#labAll').addEventListener('click', () => { books().forEach(b => labSel.add(b.id)); renderLabels(); });
$('#labNone').addEventListener('click', () => { labSel.clear(); renderLabels(); });
$('#labNew').addEventListener('click', () => { labSel.clear(); books().filter(b => !b.etichetta).forEach(b => labSel.add(b.id)); renderLabels(); });
$('#labHead').addEventListener('input', e => { settings.labHead[labKey()] = e.target.value; saveSettings(); });
const segnatura = b => (firstSurname(b).normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase());
$('#labPrint').addEventListener('click', () => {
  const sel = books().filter(b => labSel.has(b.id)).sort((a, b) => coll.compare(a.collocazione || '~', b.collocazione || '~') || coll.compare(firstSurname(a), firstSurname(b)));
  if (!sel.length) return toast('Seleziona almeno un libro.');
  const F = LAB[$('#labFormat').value], per = F.cols * F.rows;
  const head = $('#labHead').value.trim();
  let items = [];
  sel.forEach(b => { const n = $('#labCopies').checked ? (+b.copie || 1) : 1; for (let i = 0; i < n; i++) items.push(b); });
  const start = Math.min(per, Math.max(1, parseInt($('#labStart').value, 10) || 1));
  items = Array(start - 1).fill(null).concat(items);
  const sheets = [];
  for (let i = 0; i < items.length; i += per) sheets.push(items.slice(i, i + per));
  const html = sheets.map(sh => `<div class="labsheet" style="width:210mm;height:297mm;padding:${F.top}mm ${F.left}mm 0;grid-template-columns:repeat(${F.cols},${F.w}mm);grid-auto-rows:${F.h}mm;column-gap:${F.gx}mm;row-gap:${F.gy}mm">` +
    sh.map(b => b ? `<div class="lab"><div class="c1" style="font-size:${F.f[0]}pt">${esc(b.collocazione || '')}</div><div class="c2" style="font-size:${F.f[1]}pt">${esc(segnatura(b))}</div><div class="c3" style="font-size:${F.f[2]}pt">${esc(b.titolo || b.isbn || '')}</div>${head ? `<div class="c4" style="font-size:${F.f[3]}pt">${esc(head)}</div>` : ''}</div>` : '<div></div>').join('') + '</div>').join('');
  const noColl = sel.filter(b => !b.collocazione).length;
  printWith(html, '@page{size:A4 portrait;margin:0}');
  sel.forEach(b => b.etichetta = true); save(...sel);
  setTimeout(() => { renderLabels(); if (noColl) toast(`Nota: ${noColl} libri non hanno ancora una collocazione.`, 4500); }, 400);
});

/* ---------- Excel ---------- */
const COLS = [
  ['ID', 'id'], ['ISBN', 'isbn'], ['Titolo', 'titolo'], ['Sottotitolo', 'sottotitolo'], ['Autori', 'autori'], ['Curatore / traduttore', 'curatore'],
  ['Editore', 'editore'], ['Luogo', 'luogo'], ['Anno', 'anno'], ['Pagine', 'pagine'], ['Lingua', 'lingua'], ['Collana', 'collana'],
  ['Genere / materia', 'genere'], ['Classe consigliata', 'classe'], ["Fascia d'età", 'eta'], ['Collocazione', 'collocazione'], ['Copie', 'copie'],
  ['Condizioni', 'condizioni'], ['Stato di lettura', 'statoLettura'], ['Valutazione (1-5)', 'valutazione'], ['Parole chiave', 'parole'], ['Note', 'note'],
  ['Descrizione', 'descrizione'], ['Copertina (indirizzo)', 'copertina'], ['Etichetta stampata', 'etichetta']
];
const INFO_COLS = ['In prestito a', 'Restituzione prevista', 'Inserito il'];
const LCOLS = [['ID prestito', 'id'], ['ID libro', 'libro'], ['Titolo', '_titolo'], ['A chi', 'nome'], ['Classe / note', 'classe'], ['Data del prestito', 'data'], ['Restituzione prevista', 'scadenza'], ['Restituito il', 'reso']];
const NUM = new Set(['anno', 'pagine', 'copie', 'valutazione']);
const asDate = iso => iso ? new Date(iso + 'T12:00:00') : '';

$('#xlsxExport').addEventListener('click', () => {
  if (typeof XLSX === 'undefined') return toast('Il modulo Excel non è stato caricato.');
  const bs = books();
  const rows = [COLS.map(c => c[0]).concat(INFO_COLS)];
  for (const b of bs) {
    const ol = openLoans(b);
    rows.push(COLS.map(([, k]) => k === 'etichetta' ? (b.etichetta ? 'sì' : '') : NUM.has(k) && b[k] !== '' && !isNaN(+b[k]) ? +b[k] : (b[k] ?? ''))
      .concat([ol.map(l => l.nome).join(', '), ol.length ? asDate(ol.map(l => l.scadenza).filter(Boolean).sort()[0]) : '', b.creato ? asDate(b.creato.slice(0, 10)) : '']));
  }
  const ws = XLSX.utils.aoa_to_sheet(rows, { cellDates: true, dateNF: 'dd/mm/yyyy' });
  ws['!cols'] = [12, 15, 34, 24, 26, 18, 20, 14, 7, 7, 10, 16, 16, 14, 10, 14, 6, 11, 13, 10, 24, 28, 40, 20, 10, 22, 14, 12].map(w => ({ wch: w }));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }) };
  const lrows = [LCOLS.map(c => c[0])];
  for (const b of bs) for (const l of b.prestiti || []) lrows.push([l.id, b.id, b.titolo, l.nome, l.classe, asDate(l.data), asDate(l.scadenza), asDate(l.reso)]);
  const ws2 = XLSX.utils.aoa_to_sheet(lrows, { cellDates: true, dateNF: 'dd/mm/yyyy' });
  ws2['!cols'] = [14, 12, 34, 22, 14, 14, 18, 14].map(w => ({ wch: w }));
  const ws3 = XLSX.utils.aoa_to_sheet([
    ['Come usare questo file'],
    ['• Puoi modificare i dati nei fogli «Catalogo» e «Prestiti» e poi reimportare il file nell\'app (scheda «Excel e backup»).'],
    ['• Non cambiare la colonna «ID»: collega ogni riga alla sua scheda.'],
    ['• Per aggiungere un libro, scrivi una nuova riga lasciando vuota la colonna ID. Se scrivi solo l\'ISBN, l\'app cercherà da sola gli altri dati.'],
    ['• Le colonne «In prestito a», «Restituzione prevista» e «Inserito il» del foglio Catalogo sono solo informative: i prestiti si modificano nel foglio «Prestiti».'],
    ['• Le righe cancellate dal file NON vengono cancellate dall\'app: per eliminare un libro usa il pulsante «Elimina» nella sua scheda.'],
    ['• In Google Fogli: File › Importa per aprirlo, File › Scarica › Microsoft Excel (.xlsx) per riportarlo nell\'app.']
  ]);
  ws3['!cols'] = [{ wch: 120 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Catalogo');
  XLSX.utils.book_append_sheet(wb, ws2, 'Prestiti');
  XLSX.utils.book_append_sheet(wb, ws3, 'Istruzioni');
  XLSX.writeFile(wb, `${catLabel().replace(/[^\p{L}\p{N} _-]/gu, '')} ${todayISO()}.xlsx`);
  toast('⬇️ File Excel scaricato');
});

/* intestazioni riconosciute anche da fogli diversi da quello esportato */
const ALIAS = {
  id: 'id', isbn: 'isbn', 'isbn13': 'isbn', 'codice isbn': 'isbn', ean: 'isbn',
  titolo: 'titolo', title: 'titolo', sottotitolo: 'sottotitolo', autori: 'autori', autore: 'autori', author: 'autori', authors: 'autori',
  'curatore / traduttore': 'curatore', curatore: 'curatore', traduttore: 'curatore', editore: 'editore', 'casa editrice': 'editore', publisher: 'editore',
  luogo: 'luogo', 'luogo di edizione': 'luogo', anno: 'anno', 'anno di pubblicazione': 'anno', 'anno di edizione': 'anno', year: 'anno',
  pagine: 'pagine', lingua: 'lingua', collana: 'collana', 'genere / materia': 'genere', genere: 'genere', materia: 'genere',
  'classe consigliata': 'classe', classe: 'classe', "fascia d'eta": 'eta', 'fascia di eta': 'eta', eta: 'eta', collocazione: 'collocazione', scaffale: 'collocazione', posizione: 'collocazione',
  copie: 'copie', 'numero copie': 'copie', condizioni: 'condizioni', 'stato di lettura': 'statoLettura', 'valutazione (1-5)': 'valutazione', valutazione: 'valutazione',
  'parole chiave': 'parole', note: 'note', descrizione: 'descrizione', 'copertina (indirizzo)': 'copertina', copertina: 'copertina', 'etichetta stampata': 'etichetta'
};
const LALIAS = { 'id prestito': 'id', 'id libro': 'libro', 'a chi': 'nome', nome: 'nome', 'classe / note': 'classe', classe: 'classe', 'data del prestito': 'data', 'restituzione prevista': 'scadenza', 'restituito il': 'reso' };
const hnorm = h => norm(h).replace(/\s+/g, ' ');
function cellStr(v) {
  if (v == null) return '';
  if (v instanceof Date) return isNaN(v) ? '' : new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  return String(v).trim();
}
function cellDate(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date) return cellStr(v);
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return '';
}
function sheetRows(ws, aliases) {
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
  if (!aoa.length) return { rows: [], unknown: [] };
  const hdr = aoa[0].map(h => aliases[hnorm(h)] || null);
  const unknown = aoa[0].filter((h, i) => String(h).trim() && !hdr[i] && !INFO_COLS.map(hnorm).includes(hnorm(h)) && hnorm(h) !== 'titolo');
  const rows = aoa.slice(1).map((r, i) => { const o = { _row: i + 2 }; hdr.forEach((k, j) => { if (k && !(k in o)) o[k] = r[j]; }); return o; });
  return { rows, unknown, hdr };
}

$('#xlsxImport').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  if (typeof XLSX === 'undefined') return toast('Il modulo Excel non è stato caricato.');
  let wb;
  try { wb = XLSX.read(await file.arrayBuffer(), { cellDates: true }); }
  catch { return toast('Non riesco a leggere questo file.', 4000); }
  const catName = wb.SheetNames.find(n => hnorm(n) === 'catalogo') || wb.SheetNames[0];
  const { rows, unknown, hdr } = sheetRows(wb.Sheets[catName], ALIAS);
  if (!hdr || !hdr.some(k => k === 'titolo' || k === 'isbn')) return toast('Nel foglio non trovo una colonna «Titolo» o «ISBN».', 5000);

  const bs = books(); const plan = { add: [], upd: [], same: 0, skip: [], bad: [] };
  const seen = new Set();
  for (const r of rows) {
    const o = {};
    for (const k of Object.keys(r)) {
      if (k === '_row' || k === 'id') continue;
      if (k === 'etichetta') o[k] = /^(si|sì|x|vero|true|1|yes)$/i.test(cellStr(r[k]));
      else o[k] = cellStr(r[k]);
    }
    if (!Object.entries(o).some(([k, v]) => k !== 'etichetta' && v)) continue; // riga vuota
    if (o.isbn) {
      const p = parseISBN(o.isbn);
      if (p.ok) o.isbn = p.isbn13; else { plan.bad.push(`Riga ${r._row}: ISBN «${o.isbn}» non valido (${p.err})`); o.isbn = ''; }
    }
    if ('copie' in o) o.copie = Math.max(1, parseInt(o.copie, 10) || 1);
    if ('valutazione' in o) { const v = parseInt(o.valutazione, 10); o.valutazione = v >= 1 && v <= 5 ? String(v) : ''; }
    const id = cellStr(r.id);
    let b = id ? bs.find(x => x.id === id) : null;
    if (!b && o.isbn) b = bs.find(x => x.isbn === o.isbn);
    if (b) {
      if (seen.has(b.id)) { plan.skip.push(`Riga ${r._row}: libro già presente in un'altra riga del file`); continue; }
      seen.add(b.id);
      const ch = Object.keys(o).filter(k => String(b[k] ?? '') !== String(o[k] ?? '') && !(k === 'etichetta' && !!b[k] === o[k]));
      if (ch.length) plan.upd.push({ b, o, ch }); else plan.same++;
    } else {
      if (!o.titolo && !o.isbn) { plan.skip.push(`Riga ${r._row}: senza titolo né ISBN`); continue; }
      if (o.isbn && plan.add.some(a => a.isbn === o.isbn)) { plan.skip.push(`Riga ${r._row}: ISBN ripetuto nel file`); continue; }
      plan.add.push(o);
    }
  }
  // prestiti
  const lp = { add: [], upd: [] };
  const lName = wb.SheetNames.find(n => hnorm(n) === 'prestiti');
  if (lName) {
    const { rows: lr } = sheetRows(wb.Sheets[lName], LALIAS);
    for (const r of lr) {
      const nome = cellStr(r.nome), bid = cellStr(r.libro); if (!nome || !bid) continue;
      const b = bs.find(x => x.id === bid); if (!b) continue;
      const l = { nome, classe: cellStr(r.classe), data: cellDate(r.data), scadenza: cellDate(r.scadenza), reso: cellDate(r.reso) || null };
      const ex = (b.prestiti || []).find(x => x.id === cellStr(r.id));
      if (ex) { if (['nome', 'classe', 'data', 'scadenza', 'reso'].some(k => String(ex[k] ?? '') !== String(l[k] ?? ''))) lp.upd.push({ ex, l }); }
      else lp.add.push({ b, l });
    }
  }
  const notInFile = bs.filter(b => !seen.has(b.id)).length;
  const labels = Object.fromEntries(COLS.map(([h, k]) => [k, h]));
  if (!plan.add.length && !plan.upd.length && !lp.add.length && !lp.upd.length) {
    return confirmBox('Nessuna modifica', `<p>Il file «${esc(file.name)}» è identico a ${esc(catLabel())}: non c'è nulla da aggiornare.</p>${plan.bad.length ? '<div class="d2list">' + plan.bad.map(x => `<div>${esc(x)}</div>`).join('') + '</div>' : ''}`, 'OK');
  }
  const lookupN = plan.add.filter(o => o.isbn && !o.titolo).length;
  const html = `<p>File: <b>${esc(file.name)}</b> → <b>${esc(catLabel())}</b></p>
    <ul>
      <li><b>${plan.add.length}</b> nuove schede${lookupN ? ` (per ${lookupN} cercherò i dati dall'ISBN)` : ''}</li>
      <li><b>${plan.upd.length}</b> schede aggiornate</li>
      <li>${plan.same} schede invariate</li>
      ${lName ? `<li><b>${lp.add.length}</b> prestiti nuovi, <b>${lp.upd.length}</b> aggiornati</li>` : ''}
      ${notInFile ? `<li>${notInFile} schede presenti nell'app ma non nel file: restano come sono</li>` : ''}
    </ul>
    ${plan.upd.length ? '<div class="d2list">' + plan.upd.slice(0, 60).map(u => `<div><b>${esc(u.b.titolo || u.b.isbn)}</b>: ${u.ch.map(k => esc(labels[k] || k)).join(', ')}</div>`).join('') + (plan.upd.length > 60 ? `<div>… e altre ${plan.upd.length - 60}</div>` : '') + '</div>' : ''}
    ${plan.skip.length || plan.bad.length ? '<p class="hint">Righe da controllare:</p><div class="d2list">' + plan.bad.concat(plan.skip).slice(0, 40).map(x => `<div>${esc(x)}</div>`).join('') + '</div>' : ''}
    ${unknown.length ? `<p class="hint">Colonne non riconosciute e ignorate: ${unknown.map(esc).join(', ')}</p>` : ''}`;
  if (!await confirmBox('Riepilogo dell\'importazione', html, 'Applica le modifiche')) return;

  const toccati = new Set();
  for (const u of plan.upd) { const b = byId(u.b.id); if (b) { Object.assign(b, u.o); toccati.add(b); } }
  const added = plan.add.map(o => { const b = newBook(o); b.cat = settings.cat; if (settings.cat === 'classe') b.classeId = settings.classe; b.creatoDa = settings.utente; store.libri[b.id] = b; toccati.add(b); return b; });
  for (const { ex, l } of lp.upd) { Object.assign(ex, l); const b = bs.find(x => (x.prestiti || []).includes(ex)); if (b) toccati.add(byId(b.id) || b); }
  for (const { b, l } of lp.add) { const cur = byId(b.id); if (cur) { (cur.prestiti ||= []).push(Object.assign({ id: uid('P'), registratoDa: settings.utente }, l)); toccati.add(cur); } }
  save(...toccati); renderAll();
  toast(`✓ Importazione completata: ${added.length} nuove, ${plan.upd.length} aggiornate`, 4000);
  const toFetch = added.filter(b => b.isbn && incomplete(b));
  for (const b of toFetch) { loading.add(b.id); }
  renderBooks();
  for (const b of toFetch) { const p = parseISBN(b.isbn); await fillFromISBN(b, p, false); await new Promise(r => setTimeout(r, 350)); }
  if (toFetch.length) { const n = toFetch.filter(b => !incomplete(b)).length; toast(`✓ Dati recuperati per ${n} ${n === 1 ? 'libro' : 'libri'} su ${toFetch.length}`, 4000); }
});

/* ---------- backup ---------- */
function blobToDataURL(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); }); }
$('#bkExport').addEventListener('click', async () => {
  const btn = $('#bkExport'); btn.disabled = true;
  const copertine = {};
  const conCop = allBooks().filter(b => b.copUp);
  for (let i = 0; i < conCop.length; i++) {
    btn.textContent = `⏳ Copertine ${i + 1} di ${conCop.length}…`;
    try { const r = await fetch(coverSrc(conCop[i]), { credentials: 'same-origin' }); if (r.ok) copertine[conCop[i].id] = await blobToDataURL(await r.blob()); } catch {}
  }
  const data = { app: 'Officina della Biblioteca · Scuola', versione: 3, data: adesso(), libri: store.libri, classi: store.classi, copertine };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Backup Biblioteca Scuola ${todayISO()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  btn.disabled = false; btn.textContent = '💾 Scarica il backup';
  settings.lastBackup = todayISO(); saveSettings(); renderDataInfo(); toast('💾 Backup scaricato');
});
const conta = libri => { const v = Object.values(libri).filter(b => !b.eliminato); return { sede: v.filter(b => b.cat === 'sede').length, succ: v.filter(b => b.cat === 'succursale').length, cl: v.filter(b => b.cat === 'classe').length }; };
$('#bkImport').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let j; try { j = JSON.parse(await f.text()); } catch { return toast('Questo file non è un backup valido.'); }
  if (!j || typeof j.libri !== 'object' || !Array.isArray(j.classi)) return toast('Questo file non è un backup della Biblioteca di scuola.', 4500);
  const n = conta(j.libri), m = conta(store.libri);
  const ok = await confirmBox('Ripristinare il backup?', `<p>Backup del <b>${fmtDate((j.data || '').slice(0, 10))}</b>: Sede ${n.sede}, Succursale ${n.succ}, Biblioteca di classe ${n.cl} (libri), ${j.classi.length} ${j.classi.length === 1 ? 'classe' : 'classi'}.</p>
    <p><b>Tutti i cataloghi attuali del sito</b> (Sede ${m.sede}, Succursale ${m.succ}, Biblioteca di classe ${m.cl}) <b>verranno sostituiti, per tutti i colleghi</b>. Se non sei sicuro, scarica prima un backup di quelli attuali.</p>`, 'Ripristina per tutti');
  if (!ok) return;
  accoda({ t: 'sostituisci', libri: j.libri, classi: j.classi });
  applicaLocale({ t: 'sostituisci', libri: j.libri, classi: j.classi });
  renderAll(); renderClassBar();
  for (const [k, v] of Object.entries(j.copertine || {})) if (typeof v === 'string' && v.startsWith('data:image/') && store.libri[k]) await uploadCover(store.libri[k], v);
  renderDataInfo(); toast('♻️ Backup ripristinato');
});
$('#wipeCat').addEventListener('click', async () => {
  const n = books().length; if (!n) return toast('Questo catalogo è già vuoto.');
  if (!await confirmBox(`Svuotare ${catLabel()}?`, `<p>${n} libri, con i loro prestiti, verranno spostati nel <b>cestino</b>, dove restano recuperabili per 30 giorni.</p>`, 'Sposta tutto nel cestino')) return;
  eliminaLibri(...books()); renderAll(); renderDataInfo(); toast('🗑️ Catalogo svuotato');
});
$('#retryAll').addEventListener('click', async () => {
  const todo = books().filter(b => b.isbn && incomplete(b) && !loading.has(b.id));
  if (!todo.length) return;
  const btn = $('#retryAll'); btn.disabled = true;
  let found = 0;
  for (let i = 0; i < todo.length; i++) {
    btn.textContent = `⏳ Ricerca ${i + 1} di ${todo.length}…`;
    const was = JSON.stringify(todo[i]);
    await fillFromISBN(todo[i], parseISBN(todo[i].isbn), false);
    if (JSON.stringify(byId(todo[i].id)) !== was) found++;
    await new Promise(r => setTimeout(r, 300));
  }
  btn.disabled = false; renderDataInfo();
  toast(`✓ Ricerca completata: ${found} ${found === 1 ? 'libro aggiornato' : 'libri aggiornati'} su ${todo.length}`, 5000);
});

/* ---------- cestino ---------- */
function renderTrash() {
  const t = allBooks().filter(b => b.eliminato).sort((a, b) => b.eliminato - a.eliminato);
  $('#trash').innerHTML = t.length ? t.map(b => {
    const giorni = Math.max(0, 30 - Math.floor((Date.now() - b.eliminato) / 864e5));
    return `<div class="loanrow" data-id="${b.id}"><div class="info"><b>${esc(b.titolo || b.isbn || 'Senza titolo')}</b> <span class="hint">${esc(splitAuthors(b.autori)[0] || '')}</span>
      <div class="when">da ${esc(dove(b))} · eliminato ${b.eliminatoDa ? 'da ' + esc(b.eliminatoDa) + ' ' : ''}il ${fmtDate(new Date(b.eliminato).toISOString().slice(0, 10))} · si cancella tra ${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}</div></div>
      <button class="btn primary small" data-tr="back">↩︎ Ripristina</button><button class="btn danger ghost small" data-tr="del">Elimina per sempre</button></div>`;
  }).join('') : '<p class="hint">Il cestino è vuoto.</p>';
}
$('#trash').addEventListener('click', async e => {
  const btn = e.target.closest('[data-tr]'); if (!btn) return;
  const id = btn.closest('[data-id]').dataset.id; const b = store.libri[id]; if (!b) return;
  if (btn.dataset.tr === 'back') {
    if (b.cat === 'classe' && !classeById(b.classeId)) { b.cat = 'sede'; delete b.classeId; }
    delete b.eliminato; delete b.eliminatoDa;
    accoda({ t: 'ripristina', id }); save(b); toast(`↩︎ Ripristinato in ${dove(b)}`);
  } else {
    if (!await confirmBox('Eliminare per sempre?', `<p>«<b>${esc(b.titolo || b.isbn)}</b>» verrà cancellato definitivamente, per tutti. L'operazione non si può annullare.</p>`, 'Elimina per sempre')) return;
    delete store.libri[id]; accoda({ t: 'elimina-def', id });
    if (b.copUp) fetch('/api/copertina?id=' + encodeURIComponent(id), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{"data":""}' }).catch(() => {});
  }
  renderAll(); renderTrash();
});

function renderDataInfo() {
  const n = books().filter(b => b.isbn && incomplete(b)).length;
  $('#retryAll').classList.toggle('hidden', !n);
  $('#retryAll').textContent = n === 1 ? `🔄 Cerca di nuovo il libro «da completare» di ${catLabel()}` : `🔄 Cerca di nuovo i ${n} libri «da completare» di ${catLabel()}`;
  $('#bkInfo').textContent = settings.lastBackup ? `Ultimo backup scaricato da questo computer: ${fmtDate(settings.lastBackup)}` : 'Da questo computer non hai ancora scaricato un backup.';
  const c = conta(store.libri);
  const lib = n => `${n} ${n === 1 ? 'libro' : 'libri'}`, na = store.classi.filter(x => !x.archiviata).length;
  $('#storeInfo').textContent = `Sede: ${lib(c.sede)} · Succursale: ${lib(c.succ)} · Biblioteca di classe: ${lib(c.cl)} (${na} ${na === 1 ? 'classe attiva' : 'classi attive'})` +
    (store.aggiornato ? ` · ultimo aggiornamento: ${new Date(store.aggiornato).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}` : '');
  renderTrash();
}

/* ---------- classi ---------- */
function renderClassBar() {
  const bar = $('#classBar'); const on = settings.cat === 'classe';
  bar.classList.toggle('hidden', !on);
  if (!on) return;
  const list = store.classi.filter(c => settings.archiviate || !c.archiviata || c.id === settings.classe).sort((a, b) => (!!a.archiviata - !!b.archiviata) || coll.compare(a.nome, b.nome));
  $('#classSel').innerHTML = list.length ? list.map(c => `<option value="${c.id}">${esc(c.nome)}${c.archiviata ? ' (archiviata)' : ''}</option>`).join('') : '<option value="">— nessuna classe —</option>';
  $('#classSel').value = settings.classe || '';
  const cur = classeById(settings.classe);
  $('#classRen').disabled = $('#classArch').disabled = !cur;
  $('#classArch').textContent = cur?.archiviata ? '↩︎ Riattiva' : '🗄️ Archivia';
  $('#classArchShow').checked = !!settings.archiviate;
  const hint = $('#classHint');
  hint.textContent = !store.classi.length ? 'Crea la prima classe per iniziare a catalogare i tuoi libri.' : cur?.archiviata ? 'Classe archiviata: i libri restano consultabili.' : '';
}
$('#classSel').addEventListener('change', e => { settings.classe = e.target.value; setCat('classe'); });
$('#classArchShow').addEventListener('change', e => { settings.archiviate = e.target.checked; saveSettings(); renderClassBar(); });
async function chiediTesto(titolo, testo, valore = '', ph = '') {
  const v = await promptBox(titolo, testo, valore, ph);
  return v == null ? null : v.trim();
}
$('#classNew').addEventListener('click', async () => {
  const nome = await chiediTesto('Nuova classe', 'Scrivi il nome della classe, per esempio <b>2ªD</b>.', '', 'es. 2ªD');
  if (!nome) return;
  if (store.classi.some(c => norm(c.nome) === norm(nome) && !c.archiviata)) return toast('Esiste già una classe con questo nome.');
  const c = { id: uid('C'), nome, archiviata: false, creata: adesso(), creataDa: settings.utente };
  store.classi.push(c); accoda({ t: 'classe', classe: c });
  settings.classe = c.id; setCat('classe'); toast(`✓ Creata la classe ${nome}`);
});
$('#classRen').addEventListener('click', async () => {
  const c = classeById(settings.classe); if (!c) return;
  const nome = await chiediTesto('Rinomina la classe', `Nuovo nome per <b>${esc(c.nome)}</b> (per esempio a fine anno: 2ªD → 3ªD).`, c.nome);
  if (!nome || nome === c.nome) return;
  c.nome = nome; accoda({ t: 'classe', classe: { id: c.id, nome } }); setCat('classe'); toast(`✓ Ora la classe si chiama ${nome}`);
});
$('#classArch').addEventListener('click', async () => {
  const c = classeById(settings.classe); if (!c) return;
  if (!c.archiviata && !await confirmBox(`Archiviare ${c.nome}?`, `<p>La classe sparisce dall'elenco delle classi attive, ma i suoi libri e lo storico dei prestiti restano conservati. Puoi rivederla con «Mostra archiviate» e riattivarla quando vuoi.</p>`, 'Archivia')) return;
  c.archiviata = !c.archiviata; accoda({ t: 'classe', classe: { id: c.id, archiviata: c.archiviata } });
  if (c.archiviata && !settings.archiviate) settings.classe = classiAttive()[0]?.id || '';
  setCat('classe'); toast(c.archiviata ? `🗄️ ${c.nome} archiviata` : `↩︎ ${c.nome} riattivata`);
});
function fillMoveSelect(b) {
  const opts = [['sede', 'Sede'], ['succursale', 'Succursale']].map(([v, t]) => `<option value="${v}:">${t}</option>`)
    .concat(store.classi.filter(c => !c.archiviata || c.id === b.classeId).sort((x, y) => coll.compare(x.nome, y.nome)).map(c => `<option value="classe:${c.id}">Biblioteca di classe ${esc(c.nome)}</option>`));
  $('#moveTo').innerHTML = opts.join('');
  $('#moveTo').value = b.cat === 'classe' ? `classe:${b.classeId}` : `${b.cat}:`;
}
function syncLoanForm() {
  const b = editing && !editing.isNew ? byId(editing.id) : null;
  const inClasse = b ? b.cat === 'classe' : settings.cat === 'classe';
  $('#lnNomeLab').firstChild.textContent = inClasse ? 'Codice studente (n° elenco + sezione)' : 'A chi';
  $('#lnNome').placeholder = inClasse ? 'es. 13D' : 'Nome e cognome';
  $('#lnClasseLab').classList.toggle('hidden', inClasse);
}

/* ---------- nome di chi usa questo computer ---------- */
function mostraUtente() { $('#userBtn').textContent = '👤 ' + (settings.utente || 'Chi sei?'); }
async function chiediNome(obbligatorio) {
  let nome = null;
  while (!nome) {
    nome = await chiediTesto('Chi sta usando questo computer?', 'Scrivi il tuo nome (per esempio <b>Prof. Rossi</b> o <b>Anna B.</b>): comparirà accanto ai prestiti e alle modifiche che registri. Ti verrà chiesto solo la prima volta su questo computer.', settings.utente, 'Il tuo nome');
    if (!obbligatorio) break;
  }
  if (nome) { settings.utente = nome; saveSettings(); mostraUtente(); }
}
$('#userBtn').addEventListener('click', () => chiediNome(false));

/* ---------- avvio ---------- */
applyTheme(); syncView(); mostraUtente();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (!settings.theme) applyTheme(); });
setCat(settings.cat in CATS ? settings.cat : 'sede');
if (settings.pinOn && pinned) isbnInput.value = pinned;
$('#logoutBtn').addEventListener('click', () => {
  if (coda.length && !confirm('Alcune modifiche non sono ancora state salvate sul sito. Uscire comunque?')) return;
  location.href = '/api/esci';
});
(async () => {
  if (!/^https?:$/.test(location.protocol)) { statoSync('⚠️ Apri l\'app dal sito', 'err'); toast('Questa versione funziona solo dal sito pubblicato su Netlify.', 8000); return; }
  statoSync('⏳ Carico i cataloghi…', 'busy');
  if (coda.length) await sincronizza();
  else { store.ver = 0; await sincronizza(); }
  if (!settings.utente) await chiediNome(true);
  isbnInput.focus();
})();
isbnInput.focus();

})();
