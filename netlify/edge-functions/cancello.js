// Cancello d'ingresso: senza lasciapassare valido il sito mostra solo una pagina neutra.
import { abilitato, env } from '../shared/firma.mjs';

// La combinazione si imposta su Netlify nella variabile COMBINAZIONE, per esempio: Ctrl+Alt+Shift+K
function leggiCombinazione() {
  const testo = env('COMBINAZIONE') || 'Ctrl+Alt+Shift+F7';
  const parti = testo.split('+').map(p => p.trim()).filter(Boolean);
  const c = { ctrl: false, alt: false, shift: false, meta: false, code: '' };
  for (const p of parti) {
    const l = p.toLowerCase();
    if (l === 'ctrl' || l === 'control') c.ctrl = true;
    else if (l === 'alt' || l === 'option') c.alt = true;
    else if (l === 'shift' || l === 'maiusc') c.shift = true;
    else if (l === 'cmd' || l === 'meta' || l === 'win') c.meta = true;
    else if (/^[a-z]$/i.test(p)) c.code = 'Key' + p.toUpperCase();
    else if (/^[0-9]$/.test(p)) c.code = 'Digit' + p;
    else if (/^f([1-9]|1[0-2])$/i.test(p)) c.code = p.toUpperCase();
    else c.code = p; // nome tecnico del tasto, per esperti
  }
  return c;
}

function paginaNeutra() {
  const c = JSON.stringify(leggiCombinazione());
  return `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Pagina non disponibile</title>
<style>
html,body{margin:0;height:100%;background:#fafafa;color:#888;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.c{height:100%;display:flex;align-items:center;justify-content:center}
#t{position:fixed;right:0;bottom:0;width:70px;height:70px}
#k{display:none;position:fixed;inset:0;background:rgba(20,24,32,.55);align-items:center;justify-content:center}
#k.on{display:flex}
form{background:#fff;color:#222;padding:24px 26px;border-radius:14px;width:min(320px,88vw);box-shadow:0 18px 50px rgba(0,0,0,.3)}
input[type=password]{width:100%;box-sizing:border-box;font-size:1.6rem;letter-spacing:.35em;text-align:center;padding:10px;border:2px solid #1f4e79;border-radius:10px;margin:6px 0 12px}
label{display:flex;gap:8px;align-items:flex-start;font-size:.9rem;color:#444;margin-bottom:14px}
button{width:100%;padding:11px;border:0;border-radius:10px;background:#1f4e79;color:#fff;font-weight:600;font-size:1rem;cursor:pointer}
#m{min-height:1.4em;font-size:.88rem;color:#b3261e;margin:10px 0 0;text-align:center}
</style></head>
<body><div class="c">Pagina non disponibile.</div><div id="t"></div>
<div id="k"><form id="f" autocomplete="off">
<input type="password" id="p" inputmode="numeric" autocomplete="off" aria-label="Codice">
<label><input type="checkbox" id="q"> Questo è un mio computer: resta aperto 30 giorni</label>
<button>Entra</button><p id="m"></p></form></div>
<script>
(function(){
var C=${c},k=document.getElementById('k'),p=document.getElementById('p'),m=document.getElementById('m');
function apri(){k.classList.add('on');p.value='';m.textContent='';setTimeout(function(){p.focus()},30)}
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'){k.classList.remove('on');return}
  if(e.code===C.code&&e.ctrlKey===C.ctrl&&e.altKey===C.alt&&e.shiftKey===C.shift&&e.metaKey===C.meta){e.preventDefault();apri()}
});
var n=0,t0=0;document.getElementById('t').addEventListener('click',function(){var t=Date.now();if(t-t0>3000)n=0;t0=t;if(++n>=5){n=0;apri()}});
k.addEventListener('click',function(e){if(e.target===k)k.classList.remove('on')});
document.getElementById('f').addEventListener('submit',function(e){
  e.preventDefault();m.textContent='';
  fetch('/api/accesso',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pin:p.value,personale:document.getElementById('q').checked}),credentials:'same-origin'})
  .then(function(r){return r.json().catch(function(){return{}})})
  .then(function(j){if(j.ok){location.reload()}else{m.textContent=j.messaggio||'Codice non valido.';p.value='';p.focus()}})
  .catch(function(){m.textContent='Connessione assente. Riprova.'});
});
})();
</script></body></html>`;
}

export default async (request, context) => {
  if (await abilitato(request)) {
    const r = await context.next();
    const res = new Response(r.body, r);
    res.headers.set('Cache-Control', 'private, no-store');
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return res;
  }
  return new Response(paginaNeutra(), {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }
  });
};

export const config = { path: '/*', excludedPath: ['/api/*'] };
