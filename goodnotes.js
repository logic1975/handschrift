// Liest und schreibt die Teile des .goodnotes-Formats, die für Stifttinte nötig sind.
const enc = new TextEncoder(), dec = new TextDecoder();
export const PAGE_W = 1091.34668, PAGE_H = 1543.46497, MM = PAGE_W / 210, PT = 132 / 72;
const FMT = 'vuA(v)A(S(uu))A(S(uuuu))vA(f)\0';

export function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
}
const view = b => new DataView(b.buffer, b.byteOffset, b.byteLength);

// --- ZIP ---
async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
export async function unzip(buf) {
  const b = new Uint8Array(buf), v = view(b), files = new Map();
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Das ist keine GoodNotes-Datei.');
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n--;) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nl)), o = v.getUint32(p + 42, true);
    const start = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true), raw = b.subarray(start, start + size);
    files.set(name, { read: async () => method ? pipe(raw, new DecompressionStream('deflate-raw')) : raw });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 8; k--;) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(b) { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; }
export async function zip(entries, date = new Date()) {
  const body = [], dir = []; let off = 0;
  const time = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1;
  const day = (date.getFullYear() - 1980) << 9 | (date.getMonth() + 1) << 5 | date.getDate();
  for (const [name, data] of entries) {
    const n = enc.encode(name), z = data.length ? await pipe(data, new CompressionStream('deflate-raw')) : data;
    const h = new Uint8Array(30), hv = view(h), c = new Uint8Array(46), cv = view(c);
    const common = (v, o) => {
      v.setUint16(o, 20, true); v.setUint16(o + 4, data.length ? 8 : 0, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, day, true);
      v.setUint32(o + 10, crc32(data), true); v.setUint32(o + 14, z.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, n.length, true);
    };
    hv.setUint32(0, 0x04034b50, true); common(hv, 4);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); common(cv, 6); cv.setUint32(42, off, true);
    body.push(h, n, z); dir.push(c, n); off += 30 + n.length + z.length;
  }
  const d = concat(dir), end = new Uint8Array(22), ev = view(end);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, d.length, true); ev.setUint32(16, off, true);
  return concat([...body, d, end]);
}

// --- Protobuf auf Drahtebene. Ganzzahlen als BigInt, weil sie 53 Bit überschreiten können ---
function varint(n) {
  const o = []; n = BigInt(n);
  while (n > 127n) { o.push(Number(n & 127n) | 128); n >>= 7n; }
  o.push(Number(n)); return Uint8Array.from(o);
}
function readVarint(b, i) {
  let r = 0n, s = 0n;
  for (;;) {
    if (i >= b.length) throw new Error('Die Datei ist beschädigt.');
    const c = b[i++]; r |= BigInt(c & 127) << s; s += 7n;
    if (c < 128) return [r, i];
  }
}
export function parse(b) {
  const out = []; let i = 0, k, v, n;
  while (i < b.length) {
    [k, i] = readVarint(b, i);
    const f = Number(k >> 3n), w = Number(k & 7n);
    if (w === 0) [v, i] = readVarint(b, i);
    else {
      if (w === 2) { [n, i] = readVarint(b, i); n = Number(n); } else if (w === 1) n = 8; else if (w === 5) n = 4; else throw new Error('Unbekanntes Dateiformat.');
      v = b.subarray(i, i += n);
    }
    out.push([f, v]);
  }
  return out;
}
export function records(b) {
  const out = []; let i = 0, n;
  while (i < b.length) { [n, i] = readVarint(b, i); out.push(b.subarray(i, i += Number(n))); }
  return out;
}
const joinRecords = rs => concat(rs.flatMap(r => [varint(r.length), r]));
const bytes = (f, v) => { if (typeof v === 'string') v = enc.encode(v); return concat([varint(f << 3 | 2), varint(v.length), v]); };
const int = (f, v) => concat([varint(f << 3), varint(v)]);
const f32 = (f, v) => { const b = new Uint8Array(4); view(b).setFloat32(0, v, true); return concat([varint(f << 3 | 5), b]); };
const f64 = (f, v) => { const b = new Uint8Array(8); view(b).setFloat64(0, v, true); return concat([varint(f << 3 | 1), b]); };
const msg = (f, ...p) => bytes(f, concat(p));

// --- Strichgeometrie ---
function lz4Decode(b) {
  const v = view(b), out = []; let i = 0;
  for (;;) {
    const m = dec.decode(b.subarray(i, i + 4));
    if (m === 'bv4$') return Uint8Array.from(out);
    if (m === 'bv4-') { const n = v.getUint32(i + 4, true); for (const x of b.subarray(i + 8, i + 8 + n)) out.push(x); i += 8 + n; continue; }
    if (m !== 'bv41') throw new Error('Unbekannte Kompression in der Datei.');
    const end = i + 12 + v.getUint32(i + 8, true); i += 12;
    while (i < end) {
      const t = b[i++]; let l = t >> 4, c;
      if (l === 15) do { c = b[i++]; l += c; } while (c === 255);
      while (l--) out.push(b[i++]);
      if (i >= end) break;
      const o = b[i] | b[i + 1] << 8; i += 2; l = t & 15;
      if (l === 15) do { c = b[i++]; l += c; } while (c === 255);
      for (l += 4; l--;) out.push(out[out.length - o]);
    }
  }
}
// Gültiger LZ4-Block, der nur aus Literalen besteht. Das ZIP darum herum komprimiert ohnehin.
function lz4Encode(b) {
  const head = [Math.min(b.length, 15) << 4];
  if (b.length >= 15) { let r = b.length - 15; while (r >= 255) { head.push(255); r -= 255; } head.push(r); }
  const h = new Uint8Array(12), v = view(h);
  h.set(enc.encode('bv41')); v.setUint32(4, b.length, true); v.setUint32(8, head.length + b.length, true);
  return concat([h, Uint8Array.from(head), b, enc.encode('bv4$')]);
}
function decodeGeometry(t) {
  const v = view(t); let i = 8 + FMT.length;
  if (dec.decode(t.subarray(8, i)) !== FMT) throw new Error('Unbekannter Stifttyp. Bitte den Bogen mit dem Kugelschreiber ausfüllen.');
  const f = () => { i += 4; return v.getFloat32(i - 4, true); }, u = () => { i += 4; return v.getUint32(i - 4, true); };
  i += 2; const width = f(), kinds = u(); i += kinds * 2;
  const starts = Array.from({ length: u() }, () => [f(), f()]);
  const quads = Array.from({ length: u() }, () => [f(), f(), f(), f()]);
  return { width, start: starts[0], quads };
}
function encodeGeometry({ start, quads }, width) {
  const n = quads.length, size = 8 + FMT.length + 6 + 4 + 2 * (n + 1) + 12 + 4 + 16 * n + 6;
  const b = new Uint8Array(size), v = view(b); let i = 4;
  const u16 = x => { v.setUint16(i, x, true); i += 2; }, u32 = x => { v.setUint32(i, x, true); i += 4; }, f = x => { v.setFloat32(i, x, true); i += 4; };
  b.set(enc.encode('tpl\0')); u32(size); b.set(enc.encode(FMT), i); i += FMT.length;
  u16(2); f(width); u32(n + 1); u16(0); for (let k = n; k--;) u16(1);
  u32(1); f(start[0]); f(start[1]); u32(n); for (const q of quads) q.forEach(f); u16(1); u32(0);
  return b;
}

const nextId = u => {
  const h = (BigInt('0x' + u.replaceAll('-', '')) + 1n).toString(16).toUpperCase().padStart(32, '0');
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
};

/** Seiten in Dokumentreihenfolge, je eine Liste nicht gelöschter Striche {start, quads, width}. */
export async function readPages(buf) {
  const z = await unzip(buf);
  const get = async n => { const f = z.get(n); if (!f) throw new Error('Das ist keine GoodNotes-Datei.'); return f.read(); };
  const notes = new Map(records(await get('index.notes.pb')).map(r => { const d = Object.fromEntries(parse(r)); return [dec.decode(d[1]), dec.decode(d[2])]; }));
  const pages = [];
  for (const r of records(await get('index.events.pb'))) for (const [f, v] of parse(r)) if (f === 54) {
    const d = Object.fromEntries(parse(v));
    pages.push([dec.decode(parse(d[4])[0][1]), nextId(dec.decode(d[2]))]);
  }
  pages.sort((a, b) => a[0] < b[0] ? -1 : 1);
  const out = [];
  for (const [, id] of pages) {
    const st = [];
    if (notes.has(id)) for (const r of records(await get(notes.get(id)))) for (const [f, v] of parse(r)) if (f === 7) {
      const d = Object.fromEntries(parse(v));
      if (d[14] === 1n || !d[2]) continue;
      const g = decodeGeometry(lz4Decode(d[2]));
      if (g.start) st.push(g);
    }
    out.push(st);
  }
  return out;
}

const rnd32 = () => crypto.getRandomValues(new Uint32Array(1))[0];
const uid = () => crypto.randomUUID().toUpperCase();
const stamp = (f, n = 1) => msg(f, int(1, n), int(2, rnd32()));
const stamped = (f, v) => msg(f, bytes(1, v), stamp(2));
const emptyStamped = f => msg(f, stamp(2));
const rgba = (f, c) => msg(f, ...c.map((x, i) => f32(i + 1, x)));

/** Hintergrund-PDF: leeres oder liniertes A4, Linienabstand 25 pt. */
function paperPdf(n, ruled) {
  let s = '';
  if (ruled) { s = '0.8157 0.8235 0.8275 rg\n'; for (let y = 50; y < 830; y += 25) s += `0 ${(841.89 - y).toFixed(2)} 595.28 0.5 re f\n`; }
  const obj = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${Array.from({ length: n }, (_, i) => `${i + 4} 0 R`).join(' ')}]/Count ${n}>>`, `<</Length ${s.length}>>stream\n${s}\nendstream`];
  for (let i = n; i--;) obj.push('<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<<>>/Contents 3 0 R>>');
  let b = '%PDF-1.7\n'; const off = [];
  obj.forEach((o, i) => { off.push(b.length); b += `${i + 1} 0 obj${o}endobj\n`; });
  const x = b.length;
  b += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n` + off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  return enc.encode(b + `trailer<</Size ${obj.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
}

const ORDER = '123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const MAX_PAGES = ORDER.length;

/** Baut ein neues Dokument. pages: Liste von Strichlisten; thumbnail: JPEG-Bytes. */
export async function writeDocument({ title, pages, width, color = [30 / 255, 27 / 255, 27 / 255, 1], ruled = false, thumbnail }) {
  if (pages.length > MAX_PAGES) throw new Error(`Der Text ist zu lang. Möglich sind höchstens ${MAX_PAGES} Seiten auf einmal.`);
  const doc = uid(), folder = uid(), att = uid(), attFile = uid(), pdf = paperPdf(pages.length, ruled);
  const device = BigInt(rnd32()) << 30n | BigInt(rnd32() >>> 2), now = Date.now();
  let clock = 1760978475465;
  const ev = (id, kind, ...p) => concat([bytes(1, id), msg(kind, ...p)]);
  const events = [
    ev(doc, 30, bytes(1, doc), stamped(2, title), stamped(3, folder), stamped(6, 'P'), stamped(7, folder), bytes(9, 'auto'), f64(10, now), bytes(11, uid()),
      int(13, device), int(14, clock++), bytes(17, ''), bytes(18, ''), emptyStamped(19), int(20, 24)),
    ev(att, 6, bytes(1, att), bytes(2, attFile), int(5, pdf.length), bytes(6, doc), f64(10, now), bytes(11, uid()),
      msg(12, int(1, 1), int(2, pages.length)), int(14, device), int(15, clock++), int(16, 24)),
  ];
  const bgs = pages.map(uid), ids = pages.map(uid), noteIds = ids.map(nextId);
  bgs.forEach((id, i) => events.push(ev(id, 2, bytes(1, doc), bytes(2, id), bytes(4, att), int(5, i + 1), msg(8, f32(1, PAGE_W), f32(2, PAGE_H)), f64(10, now), bytes(11, uid()),
    emptyStamped(12), emptyStamped(13), int(15, device), int(16, clock++), emptyStamped(17), emptyStamped(19), int(21, 24))));
  ids.forEach((id, i) => events.push(ev(id, 54, bytes(1, doc), bytes(2, id), stamped(3, bgs[i]), stamped(4, 'Fid~d' + ORDER[i]), f64(10, now), bytes(11, uid()),
    int(13, device), int(14, clock++), int(15, 24),
    msg(17, msg(1, msg(2, rgba(1, [.8666667, .8666667, .8666667, 1]), rgba(2, [1, 1, 1, 1]))), stamp(2)))));
  let c = 1000;
  const notes = pages.map(st => joinRecords(st.flatMap((s, i) => {
    const id = uid(), v = [int(1, 2), int(2, rnd32())];
    return [
      concat([bytes(1, id), msg(2, ...v), int(8, device), int(9, c++), int(14, 5381), int(16, 24)]),
      msg(7, bytes(1, id), bytes(2, lz4Encode(encodeGeometry(s, width))), rgba(4, color), bytes(6, ''), msg(7, msg(1, int(1, i + 1), int(2, rnd32()))),
        bytes(9, ''), msg(15, ...v), bytes(20, ''), int(21, 24)),
    ];
  })));
  const none = new Uint8Array();
  return zip([
    ['document.info.pb', none], ['index.search.pb', none],
    ['index.notes.pb', joinRecords(noteIds.map(n => concat([bytes(1, n), bytes(2, 'notes/' + n)])))],
    ...notes.map((n, i) => ['notes/' + noteIds[i], n]),
    ['index.events.pb', joinRecords(events)], ['thumbnail.jpg', thumbnail],
    ['index.attachments.pb', joinRecords([concat([bytes(1, att), bytes(2, 'attachments/' + attFile)])])],
    ['attachments/' + attFile, pdf], ['schema.pb', int(1, 24)],
  ]);
}
