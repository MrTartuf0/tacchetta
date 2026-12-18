// Build a tacchetta from the command line: STL + 3MF, with optional engraved text, checked with manifold-3d.
//
//   node tools/build.mjs                                   default board (20 / 15 mm) -> out/tacchetta-20-15.*
//   node tools/build.mjs --edgeDeep 25 --edgeShallow 20    any parameter of docs/hangboard-core.js (DEFAULTS)
//   node tools/build.mjs --text "Marta" --font sans-b      text on the band: --font serif|serif-i|serif-b|serif-bi|sans|sans-b
//                        --pos deep --size 0               --pos deep|shallow|end+|end-, --size 0 = largest that fits
//   node tools/build.mjs --gripPattern voronoi --gripAmp 0.2 --gripScale 2.4 --out models/rock
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DEFAULTS, resolve, bandFrame, textField, buildBodyMesh, measure, toSTL, to3MF } from '../docs/hangboard-core.js';
import { fontFromData, fitText } from '../docs/text.js';
import { FONTS } from '../docs/fonts.js';

const args = process.argv.slice(2), opt = {}, params = {};
for (let i = 0; i < args.length; i++) {
  const k = args[i].replace(/^--/, ''), v = args[i + 1];
  if (v === undefined || v.startsWith('--')) { opt[k] = true; continue; }
  i++;
  if (k in DEFAULTS) params[k] = typeof DEFAULTS[k] === 'number' ? Number(v) : typeof DEFAULTS[k] === 'boolean' ? v !== 'false' : v;
  else opt[k] = v;
}
const p = { ...DEFAULTS, ...params };
const out = opt.out || `out/tacchetta-${p.edgeDeep}-${p.edgeShallow}`.replace(/\./g, '_');

const t0 = Date.now();
let extra = {}, textInfo = null;
if (opt.text) {
  const g = resolve(p), frame = bandFrame(g, 1600);
  const font = fontFromData(FONTS[opt.font || 'serif-bi'] || FONTS['serif-bi']);
  const r = fitText(g, frame, font, String(opt.text), { center: opt.pos || 'deep', size: Number(opt.size || 0), tracking: Number(opt.tracking ?? 0.02) });
  if (!(r.minMargin >= 0.3 && r.width <= 0.95 * frame.P)) { console.error('The text does not fit on the band: shorten it or use a smaller --size.'); process.exit(1); }
  extra = { text: { polys: r.polys, field: textField(r.polys) } };
  textInfo = { size_mm: +r.size.toFixed(2), length_mm: +r.width.toFixed(1), perimeter_mm: +frame.P.toFixed(1), missing: r.missing };
}
const body = buildBodyMesh(p, 1, extra);
const info = { ms: Date.now() - t0, triangles: body.indices.length / 3, volume_cm3: +(body.volume / 1000).toFixed(2), massPLA_g: Math.round((body.volume / 1000) * 1.24), measure: measure(body), warnings: body.g.warnings, text: textInfo };

// optional check: closed, manifold, two through-holes (genus 2)
try {
  const { default: Module } = await import('manifold-3d');
  const wasm = await Module(); wasm.setup();
  const m = wasm.Manifold.ofMesh(new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(body.positions), triVerts: Uint32Array.from(body.indices) }));
  info.manifold = { status: m.status(), genus: m.genus() };
} catch (e) { info.manifold = 'not checked (npm install to enable)'; }

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out + '.stl', toSTL(body.positions, body.indices, 'tacchetta'));
fs.writeFileSync(out + '.3mf', to3MF(body.positions, body.indices, 'tacchetta', (b) => zlib.deflateRawSync(b, { level: 9 })));
console.log(JSON.stringify(info, null, 1));
console.log(`written ${out}.stl and ${out}.3mf`);
