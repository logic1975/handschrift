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

/** Wie hastig ist ein Buchstabe geschrieben? -> [Stützpunkte, scharfe Knicke, weite Sprünge zwischen zwei Stützpunkten] */
function drive(st) {
  let n = 0, sharp = 0, far = 0;
  for (const { start: [x, y], quads } of st) {
    const p = [[x, y], ...quads.map(q => [q[0], q[1]]), ...quads.slice(-1).map(q => [q[2], q[3]])];
    for (let i = 1; i < p.length; i++) {
      const u = [p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]], v = p[i + 1] && [p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]];
      n++; if (Math.hypot(...u) > 8) far++;
      if (v && u[0] * v[0] + u[1] * v[1] < 0) sharp++;
    }
  }
  return [n, sharp, far];
}
const inkLength = st => st.reduce((n, { start: [x, y], quads }) => { for (const q of quads) { n += Math.hypot(q[2] - x, q[3] - y); [x, y] = [q[2], q[3]]; } return n; }, 0);

/** Liest die Datei mit echten Wortteilen. -> Map: Buchstabenfolge -> [Fundstelle] */
export function readParts(data) {
  if (data?.format !== 'handschrift-teile-1') throw new Error('In dieser Datei sind keine Schriftteile.');
  const index = new Map(), all = {}, letter = c => /\p{L}/u.test(c);
  for (const { a, e, v, g = 0, u } of data.teile) {
    const units = u.map(([t, q, st, m]) => ({ t, q, m, st: st.map(([x, y, ...q]) => ({ start: [x, y], quads: Array.from({ length: q.length / 4 }, (_, i) => q.slice(i * 4, i * 4 + 4)) })) }));
    for (const o of units) if (letter(o.t[0])) { const [, t, , b] = bbox(o.st); o.top = t; o.low = b; (all[o.t] ??= []).push(o); }
    for (const o of units) o.drive = drive(o.st);
    for (let i = 0; i < units.length; i++) {
      let text = '';
      for (let j = i, rough = 0; j < units.length; j++) {
        text += units[j].t; rough += Math.max(0, units[j].q - 1.5);
        if (/^[.,]$/.test(text)) { const [l, t, r, b] = bbox(units[j].st); if (units[j].st.length > 1 || t < -8 || b > 15 || r - l > 8 || inkLength(units[j].st) > Math.hypot(r - l, b - t) * 1.2 + 1 || (text === '.' && (t < -5 || b > 4))) continue; }
        else if (!letter(text[0]) || !letter(text.at(-1))) continue;
        // m & 1: flüchtig geschrieben, nur mitten im Teil oder im ganzen Wort lesbar. m & 2: mit dem nächsten verschlungen
        const whole = a && e && !i && j === units.length - 1;
        if (!whole && (units[i].m & 1 || units[j].m || units[i - 1]?.m & 2)) continue;
        if (!index.has(text)) index.set(text, []);
        index.get(text).push({ units: units.slice(i, j + 1), rough, loose: (units[i].m & 1) + (units[j].m & 1), fast: v, airy: g, before: i ? units[i - 1].t.at(-1) : a ? '^' : '', after: j < units.length - 1 ? units[j + 1].t[0] : e ? '$' : '' });
      }
    }
  }
  // Wie hoch und tief steht ein Buchstabe im Vergleich zu seinen Artgenossen? Damit passen Teile an den Nahtstellen zusammen
  for (const v of Object.values(all)) {
    if (v.length < 6) continue;
    const low = median(v.map(o => o.low)), high = median(v.map(o => o.low - o.top));
    for (const o of v) { o.sink = Math.max(-6, Math.min(6, o.low - low)); o.grown = Math.max(-.4, Math.min(.4, Math.log(Math.max(o.low - o.top, 1) / high))); }
  }
  for (const v of index.values()) for (const p of v) {
    const [n, sharp, far] = p.units.reduce((a, u) => a.map((x, i) => x + u.drive[i]), [0, 0, 0]);
    p.sharp = sharp / (n + 10); p.far = far / (n + 10);
  }
  return index;
}
/** Mittlere Abweichung eines Teils, bei wenigen Buchstaben vorsichtig */
const offset = (units, key) => { const v = units.filter(u => u[key] !== undefined).map(u => u[key]); return v.length ? median(v) * v.length / (v.length + 1) : 0; };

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
// Mit echten Wortteilen: Schwankungen wie in sieben Seiten Notizen gemessen (540 Wortabstände, 170 Abstände an Komma und Punkt, 362 Wörter)
export const NATURAL = { ...STYLE, least: 17, stop: 8.12, stopSd: 6.31, after: 20.1, afterSd: 9.62, margin: 8, mood: .1, lean: -6,
  // Gemeinsam so eingestellt, dass 33 Messwerte je Zeile zu 96 echten Zeilen passen (analyse/blindtest/passe.mjs)
  space: 48.8, spaceSd: 13.6, lineMood: .224, gap: 3.47, mark: 8.64, inkAdd: .705, inkSd: 2.17, airy: 1.88, join: .806,                       // Abstände
  scale: 1.032, line: .088, word: 0, even: .64, small: -.015, unitSd: .1215, high: .0176, highSd: .0645, anchor: .607, deep: .12, dotUp: 2.04,  // Größe und Höhe
  lift: -1.45, base: 1.61, wordBase: .471, climb: .041, incline: 1.02, lineSlant: 2.3, wordSlant: 3.32, unitSlant: .03, wide: 1.0295, wideSd: .0213, amp: .433, // Lage und Neigung
  rough: .179, loose: .554, fast: 1.5, sharp: .586, far: 5.54,                                                                             // Auswahl der Teile
  // Abstand von Tinte zu Tinte nach diesem Buchstaben, Mittelwert aus 2765 Paaren
  ink: { e: 1.6, i: 4.8, a: 2.7, t: 2.9, n: 3.2, r: 2.4, h: 3, s: 2.3, o: 4.2, c: 2.4, d: 1.9, l: 2.5, u: 2.9, m: 2.5, b: 2.5, g: 1, p: 3.4, w: 4.8, f: 2.5, v: 1.9 } };
export const LINE = 25 * PT;
const isWord = c => /[\p{L}\d⁰¹²³⁴-⁹]/u.test(c);
const isLow = c => /[a-zäöüß]/.test(c);

/** -> { pages: [[Strich]], missing: [Zeichen] } */
export function layout(text, glyphs, { seed = 1, size = 1, left = 15 * MM, right = 12 * MM, parts = null, style: S = parts ? NATURAL : STYLE } = {}) {
  const R = rng(seed), pages = [[]], missing = new Set(), recent = {};
  const base = wander(R, S.base, .93), slant = wander(R, S.slant, .96), grow = wander(R, S.size, .9);
  const lineH = LINE, first = 50 * PT + (S.lift ?? 0) * size, rowsPerPage = Math.floor((PAGE_H - 12 * MM - first) / lineH) + 1, max = PAGE_W - right;

  // Stimmung: Abstände, Größe und Neigung wandern von Zeile zu Zeile
  const mood = 1 + R.n(0, S.mood ?? 0), lineMood = () => Math.max(.6, mood + R.n(0, S.lineMood ?? 0)); let airy = lineMood(), lineSize = 1 + R.n(0, S.line ?? 0), lineSlant = R.n(S.incline ?? 0, S.lineSlant ?? 0);
  function pick(sign) {
    const vs = glyphs[sign], used = recent[sign] ??= [];
    const free = vs.map((_, i) => i).filter(i => !used.includes(i)), i = free[Math.floor(R.u() * free.length)];
    used.push(i);
    while (used.length >= Math.min(vs.length, 4)) used.shift();
    return vs[i];
  }
  const worn = new Map(); let clock = 0;                            // wann ein echtes Teil zuletzt benutzt wurde
  /** Zerlegt ein Wort in möglichst wenige echte Teile. Was fehlt, kommt aus dem Bogen. -> [{ text, part? }] */
  function plan(w, airy = 0) {
    const cs = [...w].map(c => c === '’' ? "'" : c), n = cs.length, best = Array(n + 1).fill(null);
    if (!parts) return cs.map((_, i) => ({ text: [...w][i] }));
    best[0] = { cost: 0 };
    for (let i = 0; i < n; i++) {
      const go = (j, cost, part) => { if (!best[j] || best[i].cost + cost < best[j].cost) best[j] = { cost: best[i].cost + cost, from: i, part }; };
      go(i + 1, /\p{L}/u.test(cs[i]) ? 1.5 : /[.,]/.test(cs[i]) && parts.has(cs[i]) ? 6 : 1, null);
      const before = i && /[\p{L}']/u.test(cs[i - 1]) ? cs[i - 1] : '^';
      for (let j = i + 1; j <= n; j++) {
        const found = parts.get(cs.slice(i, j).join('')), after = j < n && /[\p{L}']/u.test(cs[j]) ? cs[j] : '$';
        if (!found) continue;
        for (let k = Math.min(found.length, 24), at = Math.floor(R.u() * found.length); k--; at++) {
          const p = found[at % found.length], age = clock - Math.max(...p.units.map(u => worn.get(u) ?? -1e9));
          // rough: wie weit die Buchstaben von ihrer üblichen Form abweichen
          // fast, sharp, far: hastig geschrieben
          // loose: flüchtiger Buchstabe am Rand eines ganzen Wortes; lange Teile fallen bei Wiederholung stärker auf
          // gleiche Nachbarn wie im Original passen am besten; eben Benutztes soll sich nicht wiederholen
          go(j, (j - i > 1 ? 1 : 1.25) + (p.before === before ? 0 : .2) + (p.after === after ? 0 : .2) + (age < 300 ? 1.4 : age < 1000 ? .9 : age < 2500 ? .4 : 0) * (1 + Math.min(1, p.rough) + Math.min(3, Math.max(0, j - i - 2)) * .3) + R.u() * .4 + (j - i > 2 ? .08 : .3) * S.rough * p.rough + (p.fast ? S.fast : 0) + p.sharp * S.sharp + p.far * S.far + p.loose * S.loose + Math.abs(p.airy - airy) * .22, p);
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
    const out = [], before = [], used = [], wordSize = 1 + R.n(0, S.word ?? .02), climb = R.n(0, S.climb ?? 0), wordBase = R.n(0, S.base * (S.wordBase ?? .6)), wordSlant = R.n(0, S.wordSlant ?? 0);
    // Innerhalb eines Wortes bleiben Größe, Neigung und Höhe fast gleich
    const calm = S.wordSlant ? .4 : 1;
    let prev = null, clash = 0;
    const loose = R.n(0, S.airy ?? 0), pieces = plan(w, loose);           // locker oder eng, aber das ganze Wort gleich
    for (const [i, { text, part }] of pieces.entries()) {
      const hit = part ? {} : lookup(glyphs, text), ch = text[0], end = text.at(-1);
      if (!hit) { missing.add(text); continue; }
      // Echte Teile bringen ihre Neigung schon mit
      const k = (part ? Math.exp(-S.even * offset(part.units, 'grown')) : 1) * S.scale * size * lineSize * wordSize * (1 + grow() * calm) * (hit.up ? .6 : 1), sh = Math.tan(((part ? 0 : S.lean) + slant() * (part ? .8 : 1) * calm + lineSlant + wordSlant) * Math.PI / 180), dy = (base() * (calm + .2 * (calm < 1)) + wordBase + R.n(0, S.jitter)) * size - (part ? .85 * k * offset(part.units, 'sink') : 0) + (hit.low ? 36 * k : hit.up ? -14 * size : 0);
      const p1 = R.u() * 6.283, p2 = R.u() * 6.283, amp = (part ? S.amp : .25) * size, wide = part ? S.wide + R.n(0, S.wideSd) : 1;      // sanfte Verformung, damit keine Variante zweimal gleich aussieht
      const units = part ? part.units.map(u => u.st) : [pick(hit.sign)];
      if (part) used.push(...part.units);
      // Echte Buchstaben sind ungleicher hoch als die ausgewählten: kleine etwas niedriger, große etwas höher, jeder ein wenig anders
      const tall = units.map((_, i) => { const c = part ? part.units[i].t : text; return Math.exp(R.n(/^[acemnorsuvwxz]+$/.test(c) ? S.small ?? 0 : /^[bdfhklt]/.test(c) ? S.high ?? 0 : 0, /^[bdfhklt]/.test(c) ? S.highSd ?? S.unitSd ?? 0 : S.unitSd ?? 0)); });
      // Kleine Buchstaben schließen eher oben bündig ab, deshalb verschiebt sich beim Verkleinern der Fuß
      const foot = units.map((_, i) => /^[acemnorsuvwxz]+$/.test(part ? part.units[i].t : text) ? (tall[i] - 1) * 14 * (S.anchor ?? 0) : 0);
      const tip = units.map(() => R.n(0, S.unitSlant ?? 0)), dot = s => S.dotUp && isDot(s) ? S.dotUp : 0;
      let st = units.flatMap((u, i) => u.map(s => tall[i] === 1 ? s : mapStroke(s, (a, b) => [a - b * tip[i], foot[i] + b * tall[i] * (b > 3 ? 1 + (S.deep ?? 0) * Math.min(1, (b - 3) / 5) : 1) - dot(s)]))).map(s => mapStroke(s, (a, b) => [
        k * a * (hit.wide ?? wide) - sh * k * b + amp * Math.sin(b / 9 + p1), k * b + dy + amp * Math.sin(a / 9 + p2)]));
      st = move(st, -bbox(st)[0]);
      const head = () => st.slice(0, units[0].length), tail = () => st.slice(-units.at(-1).length);
      const gap = R.n(S.gap, S.gapSd) * size;
      if (prev) {
        if (isWord(prev.ch) && isWord(ch)) {
          // Abstand zwischen der Tinte, nicht zwischen den Kästchen, aber nur begrenzt ineinanderschieben
          const t = touch(prev.prof, profile(st)), [l, , rt] = bbox(head()), wide = rt - l, num = /\d/.test(ch);
          const slim = Math.min(prev.right - prev.left, wide) < 7 * size;    // i, l: sonst verschwinden sie im Nachbarn
          const limit = prev.right - Math.min(prev.right - prev.left, wide) * (num ? 0 : /[TFPVWY]/.test(prev.ch) ? .5 : S.overlap);
          const inkAfter = S.ink?.[prev.ch] ?? (/\p{Lu}/u.test(prev.ch) ? 1.8 : 2.8);
          if (S.ink && !num && t !== null) st = move(st, Math.max(t + Math.min(Math.max(2.2, inkAfter + 2.2), Math.max(slim ? 2.2 : -.6, R.n(inkAfter - .25 + S.inkAdd + loose, S.inkSd))) * size, prev.right - Math.min(prev.right - prev.left, wide) * (/[TFPVWY]/.test(prev.ch) ? .5 : .3)));
          else st = move(st, t === null ? prev.right + gap : Math.max(t + Math.max(gap, (parts && prev.ch === 'c' ? 6 : slim || num ? 4.5 : parts ? 3.8 : 3) * size), limit));
        } else {
          // Satzzeichen stehen frei und greifen nie in den Nachbarbuchstaben
          st = move(st, prev.right + (S.stop && i === pieces.length - 1 && /[.,]/.test(ch) && isWord(prev.ch) ? Math.max(5, R.n(S.stop, S.stopSd)) : Math.max(4, R.n(isWord(prev.ch) || isWord(ch) ? S.mark : S.mark * .7, 1.5))) * size);
        }
        if (isLow(prev.ch) && prev.ch !== 'i' && isLow(ch) && R.u() < S.join) connect(prev.st, head(), size);
      }
      const ink = points(st);
      // Eine Berührung ist natürlich, längeres Übereinanderschreiben nicht
      if (before.length) clash += Math.max(0, crowd(ink, before.slice(-2).flat(), 1.6 * size) - (S.ink ? 3 : 2));
      before.push(ink);
      out.push(...st);
      prev = { ch: end, st: tail(), left: bbox(tail())[0], right: bbox(st)[2], prof: profile(st) };
    }
    return { st: climb ? out.map(s => mapStroke(s, (a, b) => [a, b + (a - prev.right / 2) * climb])) : out, w: prev ? prev.right : 0, clash, used };
  }

  let above = [], line = [];                                        // Tinte der vorigen und der laufenden Zeile
  let row = 0, x = left, tilt = R.n(0, .0025), indent = 0;
  const newline = () => {
    above = line.map(([a, b]) => [a, b - lineH]); line = [];
    if (++row >= rowsPerPage) { row = 0; pages.push([]); above = []; }
    indent = Math.abs(R.n(0, S.margin ?? 1.2 * MM)); lineSize = 1 + R.n(0, S.line ?? 0); lineSlant = R.n(S.incline ?? 0, S.lineSlant ?? 0); x = left + indent; tilt = R.n(0, .0025); airy = lineMood();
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
      x += t.w + (S.after && /[.,]$/.test(token) ? Math.max(10, R.n(S.after, S.afterSd)) : Math.max(S.least ?? 17, R.n(S.space * airy, S.spaceSd))) * size;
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
