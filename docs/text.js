// Text layout for the outer band, shared by the configurator (browser) and the Node tools.
import { placeText } from './hangboard-core.js';

// "M x y L x y Q x1 y1 x y C x1 y1 x2 y2 x y Z" (font units, y up) -> commands
export function parsePath(str) {
  const out = [], re = /([MLQCZ])([^MLQCZ]*)/g; let m;
  while ((m = re.exec(str))) {
    const n = m[2].trim() ? m[2].trim().split(/[\s,]+/).map(Number) : [];
    if (m[1] === 'M' || m[1] === 'L') out.push({ type: m[1], x: n[0], y: n[1] });
    else if (m[1] === 'Q') out.push({ type: 'Q', x1: n[0], y1: n[1], x: n[2], y: n[3] });
    else if (m[1] === 'C') out.push({ type: 'C', x1: n[0], y1: n[1], x2: n[2], y2: n[3], x: n[4], y: n[5] });
    else out.push({ type: 'Z' });
  }
  return out;
}

// font-unit commands (y up) -> contours in mm, curves split about every `tol` mm
export function flatten(cmds, scale, xOff, tol = 0.15) {
  const out = []; let cur = null, x0 = 0, y0 = 0;
  const P = (x, y) => [xOff + x * scale, y * scale];
  const seg = (len) => Math.max(2, Math.ceil((len * scale) / tol));
  for (const c of cmds) {
    if (c.type === 'M') { cur = [P(c.x, c.y)]; out.push(cur); x0 = c.x; y0 = c.y; }
    else if (c.type === 'L') { cur.push(P(c.x, c.y)); x0 = c.x; y0 = c.y; }
    else if (c.type === 'Q') {
      const n = seg(Math.hypot(c.x1 - x0, c.y1 - y0) + Math.hypot(c.x - c.x1, c.y - c.y1));
      for (let k = 1; k <= n; k++) { const t = k / n, a = (1 - t) ** 2, b = 2 * t * (1 - t), d = t * t; cur.push(P(a * x0 + b * c.x1 + d * c.x, a * y0 + b * c.y1 + d * c.y)); }
      x0 = c.x; y0 = c.y;
    } else if (c.type === 'C') {
      const n = seg(Math.hypot(c.x1 - x0, c.y1 - y0) + Math.hypot(c.x2 - c.x1, c.y2 - c.y1) + Math.hypot(c.x - c.x2, c.y - c.y2));
      for (let k = 1; k <= n; k++) { const t = k / n, a = (1 - t) ** 3, b = 3 * t * (1 - t) ** 2, e = 3 * t * t * (1 - t), d = t ** 3; cur.push(P(a * x0 + b * c.x1 + e * c.x2 + d * c.x, a * y0 + b * c.y1 + e * c.y2 + d * c.y)); }
      x0 = c.x; y0 = c.y;
    }
  }
  return out.map((cn) => { const a = cn[0], b = cn[cn.length - 1]; return Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6 ? cn.slice(0, -1) : cn; }).filter((cn) => cn.length >= 3);
}

// built-in font data (fonts.js) -> adapter
export function fontFromData(fd) {
  const cache = new Map();
  return {
    name: fd.name, upm: fd.upm, cap: fd.cap,
    glyph(ch) {
      const e = fd.g[ch]; if (!e) return null;
      if (!cache.has(ch)) cache.set(ch, parsePath(e[1]));
      return { adv: e[0], cmds: cache.get(ch) };
    },
    kern(a, b) { return fd.k[a + b] || 0; },
  };
}

// opentype.js font (user upload) -> adapter
export function fontFromOpentype(font, name) {
  const tables = (font.position && (font.position.getKerningTables('latn') || font.position.getKerningTables('DFLT'))) || [];
  const gl = (ch) => { const g = font.charToGlyph(ch); return g && (g.index !== 0 || ch === ' ') ? g : null; };
  return {
    name: name || (font.names && font.names.fullName && (font.names.fullName.en || Object.values(font.names.fullName)[0])) || 'Font caricato',
    upm: font.unitsPerEm, cap: (font.tables.os2 && font.tables.os2.sCapHeight) || Math.round(font.unitsPerEm * 0.7),
    glyph(ch) { const g = gl(ch); return g ? { adv: g.advanceWidth, cmds: g.path.commands } : null; },
    kern(a, b) {
      const ga = gl(a), gb = gl(b); if (!ga || !gb) return 0;
      if (tables.length) return font.position.getKerningValue(tables, ga.index, gb.index) || 0;
      return (font.kerningPairs && font.kerningPairs[ga.index + ',' + gb.index]) || 0;
    },
  };
}

// glyphs in text space (mm): baseline y = 0, x along the line
export function layoutText(font, text, size, tracking = 0, tol = 0.15) {
  const s = size / font.upm, glyphs = [], missing = new Set();
  const chars = Array.from(text.replace(/\s+/g, ' ').trim());
  let x = 0;
  chars.forEach((ch, i) => {
    let g = font.glyph(ch);
    if (!g) { missing.add(ch); g = font.glyph('?') || font.glyph(' '); if (!g) return; }
    glyphs.push({ contours: flatten(g.cmds, s, x, tol), xc: x + (g.adv * s) / 2 });
    x += g.adv * s + tracking * size;
    if (i + 1 < chars.length) x += font.kern(ch, chars[i + 1]) * s;
  });
  return { glyphs, width: Math.max(0, x - tracking * size), missing: [...missing] };
}

// lay the text on the band: largest size that keeps the margins (auto) or the given size
export function fitText(g, frame, font, text, opt = {}) {
  const o = { center: 'deep', margin: 0.9, maxSize: 12, minSize: 2.5, maxLen: 0.92, tracking: 0.02, size: 0, tol: 0.15, ...opt };
  const at = (size) => { const L = layoutText(font, text, size, o.tracking, o.tol); return { size, ...placeText(g, frame, L.glyphs, L.width, o.center), missing: L.missing }; };
  const ok = (r) => r.minMargin >= o.margin && r.width <= o.maxLen * frame.P;
  if (o.size > 0) { const r = at(o.size); return { ...r, fits: ok(r) }; }
  let lo = o.minSize, hi = o.maxSize, best = null;
  for (let it = 0; it < 22; it++) { const mid = (lo + hi) / 2, r = at(mid); if (ok(r)) { best = r; lo = mid; } else hi = mid; }
  if (best) return { ...best, fits: true };
  const r = at(o.minSize); return { ...r, fits: false };
}
