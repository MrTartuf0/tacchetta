// Checks that every choice of the simple mode (3 sizes x 3 edge pairs x 3 grips, each with text) gives a closed,
// printable mesh with the two cord holes: manifold-3d status NoError and genus 2.   node tools/validate.mjs
import { DEFAULTS, resolve, bandFrame, textField, buildBodyMesh } from '../docs/hangboard-core.js';
import { fontFromData, fitText } from '../docs/text.js';
import { FONTS } from '../docs/fonts.js';

const { default: Module } = await import('manifold-3d');
const wasm = await Module(); wasm.setup();
const SIZE = { S: { length: 100, width: 62, holeSpacing: 54 }, M: { length: 110, width: 66, holeSpacing: 64 }, L: { length: 120, width: 70, holeSpacing: 64 } };
const EDGE = { easy: { edgeDeep: 25, edgeShallow: 20, edgeRadius: 6.5, floorFillet: 4 }, classic: { edgeDeep: 20, edgeShallow: 15, edgeRadius: 6.5, floorFillet: 4 }, hard: { edgeDeep: 15, edgeShallow: 10, edgeRadius: 5, floorFillet: 3 } };
const GRIP = { none: { grip: false }, lines: { grip: true, gripPattern: 'lines', gripAmp: 0.15, gripScale: 1.2 }, voronoi: { grip: true, gripPattern: 'voronoi', gripAmp: 0.2, gripScale: 2.4 } };
let bad = 0;
for (const [sn, s] of Object.entries(SIZE)) for (const [en, e] of Object.entries(EDGE)) for (const [gn, gp] of Object.entries(GRIP)) {
  const params = { ...DEFAULTS, ...s, ...e, ...gp };
  const g = resolve(params), frame = bandFrame(g, 1600);
  const txt = gn === 'lines' ? 'Lo que niegas te somete, lo que aceptas te transforma' : 'Marta';
  const r = fitText(g, frame, fontFromData(FONTS['sans-b']), txt, { center: 'deep' });
  const fits = r.minMargin >= 0.3 && r.width <= 0.95 * frame.P;
  const body = buildBodyMesh(params, 1, fits ? { text: { polys: r.polys, field: textField(r.polys) } } : {});
  const m = wasm.Manifold.ofMesh(new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(body.positions), triVerts: Uint32Array.from(body.indices) }));
  const ok = fits && m.status() === 'NoError' && m.genus() === 2;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${sn} ${en.padEnd(7)} ${gn.padEnd(7)} text ${r.size.toFixed(1)} mm  ${m.status()} genus ${m.genus()}  ${body.indices.length / 3} triangles${g.warnings.length ? '  warnings: ' + g.warnings.join(', ') : ''}`);
}
console.log(bad ? `${bad} problem(s)` : 'all good');
process.exit(bad ? 1 : 0);
