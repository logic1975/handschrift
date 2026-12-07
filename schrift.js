// Handschriftbogen -> Zeichen, Text -> Striche.
import { PAGE_W, PAGE_H, MM, PT } from './goodnotes.js';

const U = PAGE_W / 892.92;                       // Raster des Bogens: 1/108 Zoll
const r = (top, s, n = 3) => [top, [...s].map(c => [c, n])];
const ROWS = [
  [[230, [['a', 5], ['b', 4]]], r(306, 'cd', 4), [382, [['e', 5], ['f', 4]]], r(458, 'gh', 4), [533, [['i', 5], ['j', 3]]], r(609, 'kl', 4),
    [685, [['m', 4], ['n', 5]]], r(761, 'op', 4), [836, [['q', 3], ['r', 5]]], r(912, 's', 5), [988, [['t', 5], ['u', 4]]], r(1063, 'vw', 4)],
  [[59, [['x', 3], ['y', 4]]], [135, [['z', 4], ['ä', 3]]], r(211, 'öü'), r(286, 'ß'), r(404, 'AB'), r(480, 'CD'), r(556, 'EF'), r(631, 'GH'), r(707, 'IJ'),
    r(783, 'KL'), r(859, 'MN'), r(934, 'OP'), r(1010, 'QR'), r(1086, 'ST')],
  [r(59, 'UV'), r(135, 'WX'), r(211, 'YZ'), r(286, 'ÄÖ'), r(362, 'Ü'), r(480, '01'), r(556, '23'), r(631, '45'), r(707, '67'), r(783, '89'), r(901, '.,'), r(976, ':;'), r(1052, '!?')],
  [r(59, '-_'), r(135, '()'), r(211, '"\''), r(286, '/'), r(404, '§€'), r(480, '&@'), r(556, '%°'), r(631, '+='), r(707, '#*'), r(783, '<>'), r(859, '[]'), r(976, '¯√'), r(1052, '∫Σ')],
  [r(59, '∞π'), r(135, 'Δ∂'), r(211, '±·'), r(286, '÷≤'), r(362, '≥≠'), r(438, '≈→'), r(514, '⇒∈'), r(589, '{}'), r(665, '|α'), r(741, 'βγ'), r(816, 'δθ'), r(892, 'λμ'), r(968, 'σφ'), r(1044, 'ω')],
];

export function bbox(strokes) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const put = (x, y) => { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); };
  for (const s of strokes) { put(...s.start); for (const q of s.quads) put(q[2], q[3]); }
  return [a, b, c, d];
}
const mapStroke = (s, f) => ({ start: f(...s.start), quads: s.quads.map(q => [...f(q[0], q[1]), ...f(q[2], q[3])]) });
const move = (st, dx) => st.map(s => mapStroke(s, (a, b) => [a + dx, b]));

/** Ordnet die Striche des ausgefüllten Bogens über die Kästchen zu. -> { Zeichen: [Variante, ...] }, relativ zu linkem Rand und Grundlinie */
export function glyphsFromSheet(pages) {
  const glyphs = {};
  ROWS.forEach((rows, p) => {
    const cells = [];
    for (const [top, groups] of rows) {
      let x = 105;
      for (const [ch, n] of groups) { for (let k = n; k--; x += 72) cells.push({ ch, x: x * U, top: top * U, st: [] }); x += 66; }
    }
    for (const s of pages[p] || []) {
      const [a, b, c, d] = bbox([s]), cx = (a + c) / 2, cy = (b + d) / 2;
      cells.find(z => cx >= z.x - 2 && cx <= z.x + 68 * U + 2 && cy >= z.top - 5 && cy <= z.top + 64 * U + 8)?.st.push(s);
    }
    for (const { ch, top, st } of cells) if (st.length) {
      const dx = bbox(st)[0], dy = top + 43 * U;
      // Im Bogen sitzen i-Punkte höher als in fließender Schrift und stießen sonst an die Zeile darüber
      const drop = s => /[ij]/.test(ch) && bbox([s])[3] - dy < -20 ? 8 : 0;
      (glyphs[ch] ??= []).push(st.map(s => mapStroke(s, (x, y) => [x - dx, y - dy + drop(s)])));
    }
  });
  if (['a', 'e', 'n', 'r', 's', 't'].some(c => !glyphs[c])) throw new Error('In dieser Datei ist kein ausgefüllter Handschriftbogen.');
  return glyphs;
}

// --- Zufall mit Startwert, damit Vorschau und Export gleich sind ---
function rng(seed) {
  const u = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const g = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  return { u, n: (m, s) => m + s * Math.max(-2.2, Math.min(2.2, g())) };
}
/** Langsam wandernder Wert (Standardabweichung s, Gedächtnis k) */
const wander = (R, s, k) => { let v = R.n(0, s); return () => v = v * k + R.n(0, s * Math.sqrt(1 - k * k)); };

const ALIAS = { '“': '"', '”': '"', '‟': '"', '«': '"', '»': '"', '’': "'", '‘': "'", '‚': ',', '´': "'", '`': "'", '•': '·', '×': '·', '⋅': '·', '−': '-', '‐': '-', '‑': '-',
  '∑': 'Σ', '∆': 'Δ', 'ϕ': 'φ', 'ε': '∈', 'µ': 'μ', 'ẞ': 'ß', '⟶': '→' };
export function normalize(text) {
  return text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/…/g, '...').replace(/[­​-‍﻿]/g, '').replace(/[^\S\n]/g, ' ');
}
function lookup(glyphs, ch) {
  if (glyphs[ch]) return { sign: ch };
  if (ch === '„') return glyphs['"'] && { sign: '"', low: true };
  if (ch === '–' || ch === '—') return glyphs['-'] && { sign: '-', wide: ch === '–' ? 1.7 : 2.4 };
  const up = '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(ch);
  if (up >= 0) return glyphs[up] && { sign: String(up), up: true };
  const a = ALIAS[ch] ?? ch.normalize('NFD')[0];
  return glyphs[a] && { sign: a };
}

// Seitenprofil je Höhenband, damit Buchstaben wie von Hand ineinandergreifen
const BAND = 5;
function profile(st) {
  const L = new Map(), Rt = new Map();
  const put = (x, y) => { const b = Math.round(y / BAND); L.set(b, Math.min(L.get(b) ?? Infinity, x)); Rt.set(b, Math.max(Rt.get(b) ?? -Infinity, x)); };
  for (const s of st) {
    let [x, y] = s.start; put(x, y);
    for (const q of s.quads) {
      for (const t of [.25, .5, .75, 1]) { const i = 1 - t; put(i * i * x + 2 * i * t * q[0] + t * t * q[2], i * i * y + 2 * i * t * q[1] + t * t * q[3]); }
      [x, y] = [q[2], q[3]];
    }
  }
  return { L, R: Rt };
}
/** Verschiebung, bei der b die Tinte von a gerade berührt. null, wenn sie sich in der Höhe nicht begegnen */
function touch(a, b) {
  let m = -Infinity;
  for (const [k, x] of b.L) for (const d of [-1, 0, 1]) if (a.R.has(k + d)) m = Math.max(m, a.R.get(k + d) - x);
  return m === -Infinity ? null : m;
}

// Kennwerte, an echter Handschrift gemessen (Einheiten: 132 pro Zoll)
export const STYLE = { scale: 1, gap: 3, gapSd: 2.2, overlap: .3, space: 36, spaceSd: 10, base: 1.5, jitter: .7, lean: -4, slant: 1.6, size: .035, join: .6 };
export const LINE = 25 * PT;
const isLow = c => /[a-zäöüß]/.test(c);

/** -> { pages: [[Strich]], missing: [Zeichen] } */
export function layout(text, glyphs, { seed = 1, size = 1, left = 15 * MM, right = 12 * MM, style: S = STYLE } = {}) {
  const R = rng(seed), pages = [[]], missing = new Set(), recent = {};
  const base = wander(R, S.base, .93), slant = wander(R, S.slant, .96), grow = wander(R, S.size, .9);
  const lineH = LINE, first = 50 * PT, rowsPerPage = Math.floor((PAGE_H - 12 * MM - first) / lineH) + 1, max = PAGE_W - right;

  function pick(sign) {
    const vs = glyphs[sign], used = recent[sign] ??= [];
    const free = vs.map((_, i) => i).filter(i => !used.includes(i)), i = free[Math.floor(R.u() * free.length)];
    used.push(i);
    while (used.length >= Math.min(vs.length, 4)) used.shift();
    return vs[i];
  }
  function word(w) {
    const out = [], wordSize = 1 + R.n(0, .02), wordBase = R.n(0, S.base * .6);
    let prev = null;
    for (const ch of w) {
      const hit = lookup(glyphs, ch);
      if (!hit) { missing.add(ch); continue; }
      const k = S.scale * size * wordSize * (1 + grow()) * (hit.up ? .6 : 1), sh = Math.tan((S.lean + slant()) * Math.PI / 180), dy = (base() + wordBase + R.n(0, S.jitter)) * size + (hit.low ? 30 * k : hit.up ? -14 * size : 0);
      const p1 = R.u() * 6.283, p2 = R.u() * 6.283, amp = .35 * size;      // sanfte Verformung, damit keine Variante zweimal gleich aussieht
      let st = pick(hit.sign).map(s => mapStroke(s, (a, b) => [
        k * a * (hit.wide ?? 1) - sh * k * b + amp * Math.sin(b / 9 + p1), k * b + dy + amp * Math.sin(a / 9 + p2)]));
      st = move(st, -bbox(st)[0]);
      const gap = R.n(S.gap, S.gapSd) * size;
      if (prev) {
        // Abstand zwischen der Tinte, nicht zwischen den Kästchen, aber nur begrenzt ineinanderschieben
        const t = touch(prev.prof, profile(st)), wide = bbox(st)[2];
        const slim = Math.min(prev.right - prev.left, wide) < 7 * size;      // i, l, Punkt: sonst verschwinden sie im Nachbarn
        const limit = prev.right - Math.min(prev.right - prev.left, wide) * S.overlap;
        st = move(st, t === null ? prev.right + gap : Math.max(t + Math.max(gap, (slim ? 4.5 : 1) * size), limit));
        if (isLow(prev.ch) && isLow(ch) && R.u() < S.join) connect(prev.st, st, size);
      }
      const b = bbox(st);
      out.push(...st);
      prev = { ch, st, left: b[0], right: b[2], prof: profile(st) };
    }
    return { st: out, w: prev ? prev.right : 0 };
  }

  let row = 0, x = left, tilt = R.n(0, .0025), indent = 0;
  const newline = () => {
    if (++row >= rowsPerPage) { row = 0; pages.push([]); }
    indent = Math.abs(R.n(0, 1.2 * MM)); x = left + indent; tilt = R.n(0, .0025);
  };
  const place = st => {
    const y = first + row * lineH, x0 = x;
    for (const s of st) pages.at(-1).push(mapStroke(s, (a, b) => [a + x0, b + y + (a + x0 - left) * tilt]));
  };
  normalize(text).trimEnd().split('\n').forEach((para, i) => {
    if (i) newline();
    for (const token of para.split(' ')) {
      if (!token) continue;
      let t = word(token);
      if (x + t.w > max && x > left + indent) newline();
      if (x + t.w > max) {                                          // sehr lange Wörter (Links) in Stücke teilen
        const chars = [...token], n = Math.ceil(t.w * 1.1 / (max - left - 4 * MM)), step = Math.ceil(chars.length / n);
        for (let c = 0; c < chars.length; c += step) { if (c) newline(); t = word(chars.slice(c, c + step).join('')); if (c + step < chars.length) place(t.st); }
      }
      place(t.st);
      x += t.w + Math.max(17, R.n(S.space, S.spaceSd)) * size;
    }
  });
  if (pages.length > 1 && !pages.at(-1).length) pages.pop();
  return { pages, missing: [...missing] };
}

/** Verlängert den Auslauf eines Buchstabens bis zum nächsten Anstrich. Jeder Buchstabe bleibt ein eigener Strich und damit einzeln radierbar. */
function connect(a, b, size) {
  let s = null;
  for (const t of a) if (t.quads.length && (!s || t.quads.at(-1)[2] > s.quads.at(-1)[2])) s = t;
  const n = b[0];
  if (!s || !n.quads.length) return;
  const q = s.quads.at(-1), [ex, ey] = [q[2], q[3]], [nx, ny] = n.start, dx = nx - ex, dy = ny - ey;
  if (dx < .5 || dx > 9 * size || Math.abs(dy) > 9 * size) return;
  const tx = ex - q[0], ty = ey - q[1], l = Math.hypot(tx, ty) || 1;
  if (tx / l < .2) return;                                          // Auslauf zeigt nicht nach rechts
  const h = Math.hypot(dx, dy) * .5;
  s.quads.push([ex + tx / l * h, ey + ty / l * h, nx, ny]);
}
