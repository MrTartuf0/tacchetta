// Builds docs/fonts.js: glyph outlines + kerning for the built-in fonts (subset of Latin characters).
import opentype from 'opentype.js';
import fs from 'node:fs';
// usage: node tools/makefonts.mjs [folder with the Liberation 2.x TTF files]   (Debian/Ubuntu: apt install fonts-liberation2)
const DIR = (process.argv[2] || '/usr/share/fonts/truetype/liberation/').replace(/\/?$/, '/');
const FILES = [
  ['serif', 'Serif tipo Times', 'LiberationSerif-Regular.ttf'],
  ['serif-i', 'Serif tipo Times corsivo', 'LiberationSerif-Italic.ttf'],
  ['serif-b', 'Serif tipo Times grassetto', 'LiberationSerif-Bold.ttf'],
  ['serif-bi', 'Serif tipo Times grassetto corsivo', 'LiberationSerif-BoldItalic.ttf'],
  ['sans', 'Sans tipo Arial', 'LiberationSans-Regular.ttf'],
  ['sans-b', 'Sans tipo Arial grassetto', 'LiberationSans-Bold.ttf'],
];
const codes = [];
for (let c = 32; c <= 126; c++) codes.push(c);
for (let c = 160; c <= 255; c++) codes.push(c);
codes.push(0x2018, 0x2019, 0x201C, 0x201D, 0x2013, 0x2014, 0x2026, 0x20AC);
const chars = codes.map((c) => String.fromCodePoint(c));
const enc = (cmds) => cmds.map((c) => {
  const r = Math.round;
  if (c.type === 'M' || c.type === 'L') return `${c.type}${r(c.x)} ${r(c.y)}`;
  if (c.type === 'Q') return `Q${r(c.x1)} ${r(c.y1)} ${r(c.x)} ${r(c.y)}`;
  if (c.type === 'C') return `C${r(c.x1)} ${r(c.y1)} ${r(c.x2)} ${r(c.y2)} ${r(c.x)} ${r(c.y)}`;
  return 'Z';
}).join('');
const out = {};
for (const [id, name, file] of FILES) {
  const b = fs.readFileSync(DIR + file);
  const f = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const g = {}, glyphs = {};
  for (const ch of chars) {
    const gl = f.charToGlyph(ch);
    if (!gl || (gl.index === 0 && ch !== ' ')) continue;
    glyphs[ch] = gl;
    g[ch] = [gl.advanceWidth, enc(gl.path.commands)];
  }
  const k = {};
  const list = Object.keys(glyphs);
  const tables = f.position.getKerningTables('latn') || f.position.getKerningTables('DFLT') || [];
  for (const a of list) for (const c of list) {
    const v = tables.length ? f.position.getKerningValue(tables, glyphs[a].index, glyphs[c].index) : (f.kerningPairs[glyphs[a].index + ',' + glyphs[c].index] || 0);
    if (v) k[a + c] = v;
  }
  out[id] = { name, upm: f.unitsPerEm, asc: f.ascender, desc: f.descender, cap: (f.tables.os2 && f.tables.os2.sCapHeight) || 0, g, k };
  console.log(id, Object.keys(g).length, 'glyphs', Object.keys(k).length, 'kern pairs');
}
const ofl = fs.readFileSync(new URL('./OFL-1.1.txt', import.meta.url), 'utf8');
const header = `/*
Built-in fonts for the tacchetta configurator: glyph outlines (font units, y up) and kerning pairs
for a subset of Latin characters, converted from the Liberation Serif and Liberation Sans fonts, version 2.1.5.

Digitized data copyright (c) 2010 Google Corporation, with Reserved Font Arimo, Tinos and Cousine.
Copyright (c) 2012 Red Hat, Inc., with Reserved Font Name Liberation.

This subset is a Modified Version of that Font Software: it is offered under the names
"Serif tipo Times" and "Sans tipo Arial" and does not use the Reserved Font Names.
It is licensed under the SIL Open Font License, Version 1.1, reproduced below.

${ofl.replace(/\*\//g, '* /')}
*/
`;
fs.writeFileSync(new URL('../docs/fonts.js', import.meta.url), header + 'export const FONTS = ' + JSON.stringify(out) + ';\n');
console.log('bytes', fs.statSync(new URL('../docs/fonts.js', import.meta.url)).size);
