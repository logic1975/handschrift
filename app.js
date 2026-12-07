import { readPages, writeDocument, PAGE_W, PAGE_H, PT } from './goodnotes.js';
import { glyphsFromSheet, harmonize, layout, readParts, LINE } from './schrift.js';

const $ = id => document.getElementById(id);
const PEN = 2.598;                               // 0,5 mm
let glyphs = null, parts = null, seed = newSeed(), result = null, ready = null;
function newSeed() { return crypto.getRandomValues(new Uint32Array(1))[0]; }

// --- Speicher auf dem Gerät ---
const db = new Promise((ok, no) => {
  const r = indexedDB.open('handschrift', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('daten');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function store(mode, f) {
  const t = (await db).transaction('daten', mode), r = f(t.objectStore('daten'));
  return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
}

function status(text, error = false) { $('status').textContent = text; $('status').classList.toggle('error', error); }

function draw(canvas, strokes, ruled, scale) {
  canvas.width = Math.round(PAGE_W * scale); canvas.height = Math.round(PAGE_H * scale);
  const c = canvas.getContext('2d');
  c.scale(scale, scale); c.fillStyle = '#fff'; c.fillRect(0, 0, PAGE_W, PAGE_H);
  if (ruled) { c.fillStyle = '#d0d2d3'; for (let y = 50 * PT; y < 830 * PT; y += LINE) c.fillRect(0, y, PAGE_W, .9); }
  c.strokeStyle = '#1e1b1b'; c.lineWidth = PEN; c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  for (const s of strokes) {
    c.moveTo(...s.start);
    if (s.quads.length) for (const q of s.quads) c.quadraticCurveTo(...q); else c.lineTo(...s.start);
  }
  c.stroke();
}

function render() {
  ready = null;
  const text = $('text').value, ruled = $('paper').value === 'ruled';
  result = glyphs && text.trim() ? layout(text, glyphs, { seed, size: Number($('size').value), parts: $('look').value === 'real' ? parts : null }) : null;
  const pages = result?.pages ?? [[]], box = $('pages');
  while (box.children.length > pages.length) box.lastChild.remove();
  while (box.children.length < pages.length) box.append(document.createElement('canvas'));
  const scale = Math.min(2, (box.clientWidth || 800) * devicePixelRatio / PAGE_W);
  pages.forEach((p, i) => draw(box.children[i], p, ruled, pages.length > 8 ? Math.min(1, scale) : scale));
  $('variant').disabled = $('export').disabled = !result;
  $('export').textContent = 'An GoodNotes senden';
  if (result?.missing.length) status(`Diese Zeichen fehlen im Bogen und wurden ausgelassen: ${result.missing.join(' ')}`, true);
  else status(!glyphs ? 'Es fehlt noch der Handschriftbogen.' : result && pages.length > 1 ? `${pages.length} Seiten` : '');
}
let timer;
const later = () => { ready = null; clearTimeout(timer); timer = setTimeout(render, 200); };

function showSheet() {
  $('setup').hidden = !!glyphs;
  $('sheet').textContent = glyphs ? `${Object.keys(glyphs).length} Zeichen mit ${Object.values(glyphs).flat().length} Varianten, nur auf diesem Gerät gespeichert.` : 'Noch kein Bogen gewählt.';
}
function showParts(data) {
  $('lookrow').hidden = !parts;
  $('partsinfo').textContent = parts ? `${data.teile.length} Wortteile aus echten Notizen, nur auf diesem Gerät gespeichert.` : 'Mit echten Wortteilen aus Notizen wirkt die Schrift natürlicher. Dafür gibt es eine eigene Datei (Schriftteile.json).';
}
/** Nimmt den Bogen oder die Datei mit Schriftteilen entgegen */
async function loadSheet(file) {
  status('Datei wird gelesen …');
  try {
    if (new Uint8Array(await file.slice(0, 1).arrayBuffer())[0] === 123) {      // { am Anfang: Schriftteile
      let data; try { data = JSON.parse(await file.text()); } catch { throw new Error('Diese Datei ist beschädigt.'); }
      const p = readParts(data);
      await store('readwrite', s => s.put(data, 'teile'));
      parts = p; navigator.storage?.persist?.(); showParts(data); render();
      if (glyphs) status('Schriftteile geladen.');
      return;
    }
    const g = glyphsFromSheet(await readPages(await file.arrayBuffer()));
    await store('readwrite', s => s.put(g, 'zeichen'));
    glyphs = harmonize(g); navigator.storage?.persist?.();
    showSheet(); render();
  } catch (e) { status(e.message || 'Die Datei konnte nicht gelesen werden.', true); }
}

async function makeFile() {
  const c = document.createElement('canvas'), ruled = $('paper').value === 'ruled';
  draw(c, result.pages[0], ruled, .4);
  const jpg = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .8));
  const title = 'Handschrift ' + new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }).replace(/[:/]/g, '.').replace(',', '');
  const data = await writeDocument({ title, pages: result.pages, width: PEN, ruled, thumbnail: new Uint8Array(await jpg.arrayBuffer()) });
  return new File([data], title + '.goodnotes', { type: 'application/octet-stream' });
}
async function send() {
  if (!ready) { clearTimeout(timer); render(); }
  if (!result) return;
  try {
    ready ??= await makeFile();
    if (navigator.canShare?.({ files: [ready] })) { await navigator.share({ files: [ready] }); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(ready); a.download = ready.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    status('Datei gespeichert. Öffne sie in „Dateien“ mit GoodNotes.');
  } catch (e) {
    if (e.name === 'AbortError') return;
    if (e.name === 'NotAllowedError') { $('export').textContent = 'Fertig, jetzt senden'; return; }   // Safari verlangt einen frischen Tipp
    status(e.message, true);
  }
}

function setText(t) { $('text').value = t; localStorage.setItem('text', t); seed = newSeed(); render(); }
/** Text aus dem Kurzbefehl: …/#text=… Der Teil nach # wird nie an einen Server geschickt. */
function fromAddress() {
  const m = location.hash.match(/^#text=(.*)$/s);
  if (!m) return false;
  history.replaceState(null, '', location.pathname);
  try { setText(decodeURIComponent(m[1])); } catch { status('Der Text aus dem Kurzbefehl ist nicht lesbar. Bitte im Kurzbefehl „URL codieren“ verwenden.', true); }
  return true;
}

$('text').addEventListener('input', () => { localStorage.setItem('text', $('text').value); later(); });
$('size').addEventListener('input', () => { localStorage.setItem('size', $('size').value); later(); });
$('paper').addEventListener('change', () => { localStorage.setItem('paper', $('paper').value); render(); });
$('variant').addEventListener('click', () => { seed = newSeed(); render(); });
$('export').addEventListener('click', send);
$('choose').addEventListener('click', () => $('file').click());
$('addparts').addEventListener('click', () => $('file').click());
$('look').addEventListener('change', () => { localStorage.setItem('look', $('look').value); render(); });
$('replace').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadSheet(f); });
$('paste').addEventListener('click', async () => {
  try { const t = await navigator.clipboard.readText(); if (t) setText(t); else status('Die Zwischenablage enthält keinen Text.'); }
  catch { status('Einfügen wurde nicht erlaubt. Du kannst auch lange ins Textfeld tippen und „Einsetzen“ wählen.', true); }
});
addEventListener('hashchange', fromAddress);
addEventListener('resize', later);

$('address').textContent = location.origin + location.pathname.replace(/index\.html$/, '') + '#text=';
$('text').value = localStorage.getItem('text') ?? '';
$('size').value = localStorage.getItem('size') ?? '1';
$('paper').value = localStorage.getItem('paper') ?? 'ruled';
try { const g = await store('readonly', s => s.get('zeichen')); glyphs = g ? harmonize(g) : null; } catch { status('Der Speicher auf dem Gerät ist nicht verfügbar.', true); }
$('look').value = localStorage.getItem('look') ?? 'real';
let saved; try { saved = await store('readonly', s => s.get('teile')); parts = saved ? readParts(saved) : null; } catch { parts = null; }
showParts(saved);
showSheet();
if (!fromAddress()) render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
