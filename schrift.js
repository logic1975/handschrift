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

const isDot = s => { const [a, b, c, d] = bbox([s]); return Math.max(c - a, d - b) < 5 && d < -14; };          // Punkte von i, j und Umlauten
const median = v => { const a = [...v].sort((x, y) => x - y), n = a.length; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };

/** Schneidet winzige Häkchen ab, die beim Auf- und Absetzen des Stifts entstehen */
function trim(s) {
  const pts = q => [q[2], q[3]], all = [s.start, ...s.quads.map(pts)];
  const len = all.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - all[i][0], p[1] - all[i][1]), 0);
  if (len < 14) return s;
  const hook = list => {                                            // Anzahl Stücke bis zu einem scharfen Knick kurz nach dem Anfang
    let l = 0;
    for (let i = 1; i < list.length - 1 && l < 3; i++) {
      const [ax, ay] = list[i - 1], [bx, by] = list[i], [cx, cy] = list[i + 1], u = [bx - ax, by - ay], v = [cx - bx, cy - by];
      l += Math.hypot(...u);
      if (l < 3 && u[0] * v[0] + u[1] * v[1] < -.2 * Math.hypot(...u) * Math.hypot(...v)) return i;
    }
    return 0;
  };
  const a = hook(all), b = hook([...all].reverse());
  return { start: all[a], quads: s.quads.slice(a, s.quads.length - b) };
}

// Im Bogen steht jedes Zeichen einzeln und breit. Im Fließtext sind viele schmaler: Faktoren aus echten Wortbreiten
const WIDTH = { a: .9, c: .72, e: .82, f: .75, g: .78, h: .82, k: .78, l: .8, n: 1.1, o: .9, r: .74, s: .84, t: .66, u: .9, w: 1.05, z: .8, ä: .9, ö: .9, ü: .95, F: .85, G: .85, K: .85 };
const widthOf = ch => WIDTH[ch] ?? (/\d/.test(ch) ? .8 : 1);

/** Gleicht die Varianten eines Zeichens einander an: Ausreißer bei Größe und Höhe rücken zur Mitte, die Form bleibt. */
export function harmonize(glyphs) {
  const out = {};
  for (const [ch, variants] of Object.entries(glyphs)) {
    const vs = variants.map(v => v.map(trim));
    if (!/[\p{L}\d]/u.test(ch)) { out[ch] = vs; continue; }
    const body = vs.map(v => { const b = v.filter(s => !isDot(s)); return bbox(b.length ? b : v); });
    const height = median(body.map(b => b[3] - b[1])), bottom = median(body.map(b => b[3]));
    // Buchstaben ohne Unterlänge stehen auf der Linie, die übrigen behalten ihre mittlere Tiefe
    const foot = /[fgjpqyßGJQβγμφ]/.test(ch) ? bottom : -.5;
    out[ch] = vs.map((v, i) => {
      const [, top, , low] = body[i], k = Math.min(1.5, Math.max(.65, (height / Math.max(low - top, 1)) ** .7)), y = low + (foot - low) * .8;
      const kx = k * widthOf(ch), deep = ch === 'G' ? .6 : /[fgjpqy]/.test(ch) ? .9 : 1;   // Unterlängen nicht in die nächste Zeile
      return v.map(s => mapStroke(s, isDot(s) ? (a, b) => [a * kx, b + (y - low) * .5] : (a, b) => { const v = (b - low) * k + y; return [a * kx, v > 0 ? v * deep : v]; }));
    });
  }
  return out;
}

/** Liest die Datei mit echten Wortteilen. -> Map: Buchstabenfolge -> [Fundstelle] */
export function readParts(data) {
  if (data?.format !== 'handschrift-teile-1') throw new Error('In dieser Datei sind keine Schriftteile.');
  const index = new Map(), letter = c => /\p{L}/u.test(c);
  for (const { a, e, u } of data.teile) {
    const units = u.map(([t, q, st]) => ({ t, q, st: st.map(([x, y, ...q]) => ({ start: [x, y], quads: Array.from({ length: q.length / 4 }, (_, i) => q.slice(i * 4, i * 4 + 4)) })) }));
    for (let i = 0; i < units.length; i++) {
      let text = '';
      for (let j = i, rough = 0; j < units.length; j++) {
        text += units[j].t; rough += Math.max(0, units[j].q - 1.5);
        if (!letter(text[0]) || !letter(text.at(-1))) continue;
        if (!index.has(text)) index.set(text, []);
        index.get(text).push({ units: units.slice(i, j + 1), rough, before: i ? units[i - 1].t.at(-1) : a ? '^' : '', after: j < units.length - 1 ? units[j + 1].t[0] : e ? '$' : '' });
      }
    }
  }
  return index;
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
export const STYLE = { scale: 1, gap: 3, gapSd: 2.2, overlap: .2, mark: 7, space: 34, spaceSd: 6, base: 1.3, jitter: .4, lean: -4, slant: 1.3, size: .02, join: .7 };
export const LINE = 25 * PT;
const isWord = c => /[\p{L}\d⁰¹²³⁴-⁹]/u.test(c);
const isLow = c => /[a-zäöüß]/.test(c);

/** -> { pages: [[Strich]], missing: [Zeichen] } */
export function layout(text, glyphs, { seed = 1, size = 1, left = 15 * MM, right = 12 * MM, style: S = STYLE, parts = null } = {}) {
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
  const worn = new Map(); let clock = 0;                            // wann ein echtes Teil zuletzt benutzt wurde
  /** Zerlegt ein Wort in möglichst wenige echte Teile. Was fehlt, kommt aus dem Bogen. -> [{ text, part? }] */
  function plan(w) {
    const cs = [...w].map(c => c === '’' ? "'" : c), n = cs.length, best = Array(n + 1).fill(null);
    if (!parts) return cs.map((_, i) => ({ text: [...w][i] }));
    best[0] = { cost: 0 };
    for (let i = 0; i < n; i++) {
      const go = (j, cost, part) => { if (!best[j] || best[i].cost + cost < best[j].cost) best[j] = { cost: best[i].cost + cost, from: i, part }; };
      go(i + 1, /\p{L}/u.test(cs[i]) ? 1.5 : 1, null);
      const before = i && /[\p{L}']/u.test(cs[i - 1]) ? cs[i - 1] : '^';
      for (let j = i + 1; j <= n; j++) {
        const found = parts.get(cs.slice(i, j).join('')), after = j < n && /[\p{L}']/u.test(cs[j]) ? cs[j] : '$';
        if (!found) continue;
        for (let k = Math.min(found.length, 24), at = Math.floor(R.u() * found.length); k--; at++) {
          const p = found[at % found.length], age = clock - (worn.get(p.units[0]) ?? -1e9);
          // rough: wie weit die Buchstaben von ihrer üblichen Form abweichen
          // gleiche Nachbarn wie im Original passen am besten; eben Benutztes soll sich nicht wiederholen
          go(j, 1 + (p.before === before ? 0 : .2) + (p.after === after ? 0 : .2) + (age < 60 ? .9 : age < 200 ? .3 : 0) + R.u() * .4 + p.rough * .45, p);
        }
      }
    }
    const out = [];
    for (let j = n; j; j = best[j].from) out.unshift({ text: [...w].slice(best[j].from, j).join(''), part: best[j].part });
    return out;
  }
  /** Schreibt das Wort mehrfach und nimmt die sauberste Fassung */
  function word(w, x0 = 0, above = null) {
    let best = null;
    for (let i = 0; i < 6; i++) {
      const c = write(w);
      const near = above?.filter(p => p[0] > x0 - 5 && p[0] < x0 + c.w + 5);
      c.cost = c.clash + (near?.length ? crowd(points(c.st, x0, 0), near, 2.5 * size) : 0);
      if (!best || c.cost < best.cost) best = c;
      if (!best.cost) break;
    }
    for (const u of best.used) worn.set(u, clock++);
    return best;
  }
  function write(w) {
    const out = [], before = [], used = [], wordSize = 1 + R.n(0, .02), wordBase = R.n(0, S.base * .6);
    let prev = null, clash = 0;
    for (const { text, part } of plan(w)) {
      const hit = part ? {} : lookup(glyphs, text), ch = text[0], end = text.at(-1);
      if (!hit) { missing.add(text); continue; }
      // Echte Teile bringen ihre Neigung schon mit
      const k = S.scale * size * wordSize * (1 + grow()) * (hit.up ? .6 : 1), sh = Math.tan(((part ? 0 : S.lean) + slant() * (part ? .5 : 1)) * Math.PI / 180), dy = (base() + wordBase + R.n(0, S.jitter)) * size + (hit.low ? 36 * k : hit.up ? -14 * size : 0);
      const p1 = R.u() * 6.283, p2 = R.u() * 6.283, amp = .25 * size;      // sanfte Verformung, damit keine Variante zweimal gleich aussieht
      const units = part ? part.units.map(u => u.st) : [pick(hit.sign)];
      if (part) used.push(...part.units);
      let st = units.flat().map(s => mapStroke(s, (a, b) => [
        k * a * (hit.wide ?? 1) - sh * k * b + amp * Math.sin(b / 9 + p1), k * b + dy + amp * Math.sin(a / 9 + p2)]));
      st = move(st, -bbox(st)[0]);
      const head = () => st.slice(0, units[0].length), tail = () => st.slice(-units.at(-1).length);
      const gap = R.n(S.gap, S.gapSd) * size;
      if (prev) {
        if (isWord(prev.ch) && isWord(ch)) {
          // Abstand zwischen der Tinte, nicht zwischen den Kästchen, aber nur begrenzt ineinanderschieben
          const t = touch(prev.prof, profile(st)), [l, , rt] = bbox(head()), wide = rt - l, num = /\d/.test(ch);
          const slim = Math.min(prev.right - prev.left, wide) < 7 * size;    // i, l: sonst verschwinden sie im Nachbarn
          const limit = prev.right - Math.min(prev.right - prev.left, wide) * (num ? 0 : /[TFPVWY]/.test(prev.ch) ? .5 : S.overlap);
          st = move(st, t === null ? prev.right + gap : Math.max(t + Math.max(gap, (parts && prev.ch === 'c' ? 6 : slim || num ? 4.5 : parts ? 3.8 : 3) * size), limit));
        } else {
          // Satzzeichen stehen frei und greifen nie in den Nachbarbuchstaben
          st = move(st, prev.right + Math.max(4, R.n(isWord(prev.ch) || isWord(ch) ? S.mark : S.mark * .7, 1.5)) * size);
        }
        if (isLow(prev.ch) && prev.ch !== 'i' && isLow(ch) && R.u() < S.join) connect(prev.st, head(), size);
      }
      const ink = points(st);
      // Eine Berührung ist natürlich, längeres Übereinanderschreiben nicht
      if (before.length) clash += Math.max(0, crowd(ink, before.slice(-2).flat(), 1.6 * size) - 2);
      before.push(ink);
      out.push(...st);
      prev = { ch: end, st: tail(), left: bbox(tail())[0], right: bbox(st)[2], prof: profile(st) };
    }
    return { st: out, w: prev ? prev.right : 0, clash, used };
  }

  let above = [], line = [];                                        // Tinte der vorigen und der laufenden Zeile
  let row = 0, x = left, tilt = R.n(0, .0025), indent = 0;
  const newline = () => {
    above = line.map(([a, b]) => [a, b - lineH]); line = [];
    if (++row >= rowsPerPage) { row = 0; pages.push([]); above = []; }
    indent = Math.abs(R.n(0, 1.2 * MM)); x = left + indent; tilt = R.n(0, .0025);
  };
  const place = st => {
    const y = first + row * lineH, x0 = x;
    line.push(...points(st, x0, 0));
    for (const s of st) pages.at(-1).push(mapStroke(s, (a, b) => [a + x0, b + y + (a + x0 - left) * tilt]));
  };
  normalize(text).trimEnd().split('\n').forEach((para, i) => {
    if (i) newline();
    for (const token of para.split(' ')) {
      if (!token) continue;
      let t = word(token, x, above);
      if (x + t.w > max && x > left + indent) { newline(); t = word(token, x, above); }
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

/** Punkte entlang der Striche, etwa alle zwei Einheiten */
function points(st, dx = 0, dy = 0) {
  const out = [];
  for (const s of st) {
    let [x, y] = s.start, last = null;
    const put = (a, b) => { if (!last || Math.hypot(a - last[0], b - last[1]) >= 2) { out.push([a + dx, b + dy]); last = [a, b]; } };
    put(x, y);
    for (const q of s.quads) {
      for (const t of [.5, 1]) { const i = 1 - t; put(i * i * x + 2 * i * t * q[0] + t * t * q[2], i * i * y + 2 * i * t * q[1] + t * t * q[3]); }
      [x, y] = [q[2], q[3]];
    }
  }
  return out;
}
/** Wie viele Punkte von a liegen näher als d an b? */
function crowd(a, b, d) {
  let n = 0;
  for (const [x, y] of a) if (b.some(([u, v]) => Math.abs(u - x) < d && Math.abs(v - y) < d)) n++;
  return n;
}

/** Verlängert den Auslauf eines Buchstabens bis zum nächsten Anstrich. Jeder Buchstabe bleibt ein eigener Strich und damit einzeln radierbar. */
function connect(a, b, size) {
  // Punkte von i, j und Umlauten dürfen nie verbunden werden, nur die Buchstaben selbst
  const body = st => st.filter(s => s.quads.length && bbox([s])[3] - bbox([s])[1] > 5 * size);
  const from = body(a), n = body(b)[0], right = bbox(a)[2], [x0, , x1] = bbox(b);
  const s = from.find(t => right - t.quads.at(-1)[2] < 1.5 * size);          // nur ein Auslauf, der den Buchstaben rechts abschließt
  if (!s || !n || n.start[0] - x0 > Math.max(2 * size, (x1 - x0) * .2)) return; // nächster Buchstabe muss links beginnen
  const q = s.quads.at(-1), [ex, ey] = [q[2], q[3]], [nx, ny] = n.start, dx = nx - ex, dy = ny - ey;
  if (ey < -7 * size) return;                                       // v, w, r, o enden oben: verbunden würde aus „vi“ ein „ui“
  if (dx < .5 || dx > 9 * size || Math.abs(dy) > 8 * size) return;
  const tx = ex - q[0], ty = ey - q[1], l = Math.hypot(tx, ty) || 1;
  if (tx / l < .3) return;                                          // Auslauf zeigt nicht nach rechts
  const h = Math.hypot(dx, dy) * .5;
  s.quads.push([ex + tx / l * h, ey + ty / l * h, nx, ny]);
}
