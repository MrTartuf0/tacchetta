// tacchetta: parametric geometry kernel for a 3D-printable warm-up hangboard (no dependencies).
// Units: mm. Coordinates: x = length, y = width (deep edge at +y), z = from the back face (z=0, on the bed) to the rim.
// The body is a "loft" of one cross-section profile swept around the perimeter: the profile changes continuously
// with the perimeter position (rim height = edge depth), so the edge depth grows smoothly from one long side to the other.

export const DEFAULTS = {
  // plan shape
  length: 110,        // outer length
  width: 66,          // outer width
  cornerSoft: 16,     // corner softness: the outline is a superellipse "core" inflated by this radius
  squareness: 6,      // core superellipse exponent (2 = oval core, higher = squarer)
  // edges
  edgeDeep: 20,       // deep edge depth (long side +y)
  edgeShallow: 15,    // shallow edge depth (long side -y)
  crescendo: 0.6,     // shape of the depth transition around the ends: 0 = linear ramp (tilted plane), 1 = S-curve
  archDeep: 0,        // ergonomic arch along the deep side (mm at the centre, + deeper / - shallower)
  archShallow: 0,     // ergonomic arch along the shallow side
  edgeRadius: 6.5,    // rounding of the finger edge
  incut: 4,           // incut of the ledge, degrees (printable up to ~30)
  wall: 10,           // wall thickness at the rim
  rimRadius: 3.5,     // outer rounding of the rim
  floor: 8,           // floor (back) thickness under the pocket
  floorFillet: 4,     // fillet between ledge and back wall of the pocket
  // back edge
  backRoundW: 9,      // back rounding, horizontal extent
  backRoundH: 11,     // back rounding, vertical extent
  overhang: 45,       // max overhang from vertical for the printable back chamfer (deg); 90 = pure rounding
  // cord
  cord: 6,            // cord diameter
  holeClear: 2,       // hole diameter = cord + clearance
  holeSpacing: 64,    // distance between the two holes
  holeChamferBack: 1.5, // 45° chamfer on the back side of the holes (printable)
  holeFilletFront: 2, // rounding on the pocket side of the holes
  groove: 'groove',   // 'groove' = cord channel on the back joining the holes (as wide as the holes) | 'none'
  grooveDepth: 2,     // channel depth
  // grip texture modelled on the contact surfaces of the pocket (edge rounding, ledge, back fillet)
  grip: true,         // on/off (off = smooth, e.g. to use the slicer's fuzzy skin instead)
  gripPattern: 'lines', // 'lines' ridges parallel to the edge | 'voronoi' granite-like cells | 'pores' limestone-like pits | 'grain' random grain
  gripAmp: 0.15,      // half amplitude (mm)
  gripScale: 1.2,     // ridge spacing / grain size (mm)
  gripSeed: 7,        // pattern variant (grain only)
  // text softly engraved on the outer band (glyph outlines come from the caller, see placeText)
  textDepth: 0.8,     // depth at the centre of the strokes
  textSoftIn: 0.45,   // width of the rounded slope inside the letters
  textSoftOut: 0.1,   // the slope starts this far outside the letters
  // mesh
  stations: 320,      // perimeter resolution at quality 1
};

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smoother = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const DEG = Math.PI / 180;

// ---------------------------------------------------------------- parameters -> resolved geometry
export function resolve(params = {}) {
  const p = { ...DEFAULTS, ...params };
  for (const k of Object.keys(DEFAULTS)) if (typeof DEFAULTS[k] === 'number') p[k] = Number(p[k]);
  if (!['lines', 'voronoi', 'pores', 'grain'].includes(p.gripPattern)) p.gripPattern = 'lines';
  // random patterns refine the mesh in proportion to 1/scale: keep their cells big enough to print and to stay light
  p.gripScale = clamp(p.gripScale, p.gripPattern === 'lines' ? 0.5 : 1.2, 5);
  p.gripAmp = clamp(p.gripAmp, 0, 0.6);
  const warnings = [];
  const L = p.length, W = p.width;
  const floorT0 = clamp(p.floor, 2, 30);
  // cord holes: radius, back chamfer (45°, printable) and front rounding
  const r0 = clamp((p.cord + p.holeClear) / 2, 1, 12);
  const cb = clamp(p.holeChamferBack, 0, floorT0 * 0.35);
  const rf = clamp(p.holeFilletFront, 0, floorT0 * 0.4);
  const holeOuter = r0 + Math.max(cb, rf);
  let R = clamp(p.cornerSoft, 4, Math.min(W, L) / 2 - 1);
  if (W / 2 - R < holeOuter + 1.5) { R = Math.max(4, W / 2 - holeOuter - 1.5); warnings.push('corner'); }
  const a0 = L / 2 - R, b0 = W / 2 - R;
  const n0 = clamp(p.squareness, 2, 14);
  const gam = clamp(p.incut, 0, 30) * DEG;

  // depth range over the perimeter (arch can lower one side)
  const dMin = Math.min(p.edgeDeep + Math.min(0, p.archDeep), p.edgeShallow + Math.min(0, p.archShallow));
  const dMax = Math.max(p.edgeDeep + Math.max(0, p.archDeep), p.edgeShallow + Math.max(0, p.archShallow));
  if (dMin < 5) warnings.push('minDepth');

  let Ri = Math.max(0.5, p.edgeRadius), Rf = Math.max(0.3, p.floorFillet);
  const s1 = 1 + Math.sin(gam);
  const need = (Ri + Rf) * s1 + 0.6;
  if (dMin < need) {
    const s = Math.max(0.15, (dMin - 0.6) / ((Ri + Rf) * s1));
    Ri *= s; Rf *= s;
    warnings.push('radii');
  }
  const wall = clamp(p.wall, 3, Math.min(W, L) / 2 - 6);
  if (wall - Ri * Math.cos(gam) < 0.5) { Ri = (wall - 0.5) / Math.cos(gam); warnings.push('edgeWall'); }
  const dci = wall - Ri * Math.cos(gam);             // crest position (inward from the outline)
  let Ro = clamp(p.rimRadius, 0.5, dci);
  let flat = dci - Ro;
  if (flat < 0.25) { Ro = dci; flat = 0; }

  const floorT = floorT0;
  const Hmin = floorT + dMin;
  // back rounding (ellipse quarter), must leave a vertical outer wall below the rim rounding
  const A = clamp(p.backRoundW, 0.5, R - 1.5);
  let B = clamp(p.backRoundH, 0.5, Hmin - Ro - 0.8);
  if (B < p.backRoundH - 1e-9) warnings.push('backRound');
  const th = clamp(p.overhang, 10, 90) * DEG;
  let chamfer = th < 89 * DEG;
  let tc = Math.PI / 2, dc = A, zc = 0, dbf = A;
  if (chamfer) {
    tc = Math.atan((B / A) * Math.tan(th));
    if (tc >= Math.PI / 2 - 1e-3) { chamfer = false; tc = Math.PI / 2; }
    else {
      dc = A * (1 - Math.cos(tc)); zc = B * (1 - Math.sin(tc));
      dbf = dc + zc * Math.tan(th);
    }
  }
  if (dbf > R - 0.5) { warnings.push('chamfer'); }

  // fillet end must stay inside the swept band (d <= R)
  const cdMax = wall + Rf; // conservative
  if (cdMax > R - 0.5) {
    const over = cdMax - (R - 0.5);
    Rf = Math.max(0.3, Rf - over);
    warnings.push('floorFillet');
  }

  // cord holes along x on the floor: must stay inside the flat core region
  const xCore = (y) => a0 * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(y) / b0), n0)), 1 / n0);
  const hxMax = Math.min(a0 - holeOuter - 1, xCore(holeOuter + 0.5) - 1);
  const hxMin = holeOuter + 1;
  let hx = clamp(p.holeSpacing / 2, hxMin, Math.max(hxMin, hxMax));
  if (Math.abs(hx * 2 - p.holeSpacing) > 1e-6) warnings.push('holeSpacing:' + (2 * hx).toFixed(1));
  const grooveDepth = clamp(p.grooveDepth, 0.3, floorT - rf - 0.6);

  return {
    p, warnings, L, W, R, a0, b0, n0, gam, Ri, Rf, Ro, flat, dci, wall, floorT, A, B, th, chamfer, tc, dc, zc, dbf,
    dMin, dMax, r0, cb, rf, holeOuter, hx, grooveDepth,
  };
}

// ---------------------------------------------------------------- depth around the perimeter (the "crescendo")
export function depthAt(g, x, y) {
  const p = g.p;
  const v = clamp(y / (g.W / 2), -1, 1);
  const lin = (v + 1) / 2;
  const w = lerp(lin, smoother(lin), clamp(p.crescendo, 0, 1));
  const u = clamp(x / (g.L / 2), -1, 1);
  const bump = Math.pow(1 - u * u, 2);
  return p.edgeShallow + (p.edgeDeep - p.edgeShallow) * w + bump * (p.archDeep * w + p.archShallow * (1 - w));
}

// ---------------------------------------------------------------- core curve sampling (superellipse, by outline arc length)
function coreStations(g, N) {
  const { a0, b0, n0, R } = g;
  const K = 4096;
  const q = [];
  // two complementary parametrisations of the first quadrant, merged (dense in space and in normal angle)
  for (let k = 0; k <= K; k++) {
    const t = (k / K) * Math.PI / 2;
    q.push([a0 * Math.pow(Math.cos(t), 2 / n0), b0 * Math.pow(Math.sin(t), 2 / n0)]);
  }
  for (let k = 1; k < K; k++) {
    const phi = (k / K) * Math.PI / 2;
    const kk = Math.pow((b0 / a0) * Math.tan(phi), 1 / (n0 - 1));
    const u = Math.pow(1 + Math.pow(kk, n0), -1 / n0);
    q.push([a0 * u, b0 * kk * u]);
  }
  q.sort((P, Q) => Math.atan2(P[1] / b0, P[0] / a0) - Math.atan2(Q[1] / b0, Q[0] / a0));
  const quad = [];
  for (const P of q) {
    const last = quad[quad.length - 1];
    if (last && Math.hypot(P[0] - last[0], P[1] - last[1]) < 1e-6) continue;
    quad.push(P);
  }
  const normal = (x, y) => {
    const gx = Math.pow(Math.abs(x) / a0, n0 - 1) / a0 * Math.sign(x);
    const gy = Math.pow(Math.abs(y) / b0, n0 - 1) / b0 * Math.sign(y);
    const l = Math.hypot(gx, gy) || 1;
    return [gx / l, gy / l];
  };
  // full loop CCW starting at (a0, 0)
  const loop = [];
  for (let i = 0; i < quad.length; i++) loop.push([quad[i][0], quad[i][1]]);
  for (let i = quad.length - 2; i >= 0; i--) loop.push([-quad[i][0], quad[i][1]]);
  for (let i = 1; i < quad.length; i++) loop.push([-quad[i][0], -quad[i][1]]);
  for (let i = quad.length - 2; i > 0; i--) loop.push([quad[i][0], -quad[i][1]]);
  const M = loop.length;
  const nrm = loop.map(([x, y]) => normal(x, y));
  const cum = new Float64Array(M + 1);
  for (let i = 0; i < M; i++) {
    const j = (i + 1) % M;
    const ox = loop[j][0] + R * nrm[j][0] - loop[i][0] - R * nrm[i][0];
    const oy = loop[j][1] + R * nrm[j][1] - loop[i][1] - R * nrm[i][1];
    cum[i + 1] = cum[i] + Math.hypot(ox, oy);
  }
  const total = cum[M];
  const st = [];
  let seg = 0;
  for (let s = 0; s < N; s++) {
    const target = (s / N) * total;
    while (cum[seg + 1] < target) seg++;
    const t = (target - cum[seg]) / Math.max(1e-12, cum[seg + 1] - cum[seg]);
    const i = seg, j = (seg + 1) % M;
    const cx = lerp(loop[i][0], loop[j][0], t), cy = lerp(loop[i][1], loop[j][1], t);
    let nx = lerp(nrm[i][0], nrm[j][0], t), ny = lerp(nrm[i][1], nrm[j][1], t);
    const l = Math.hypot(nx, ny); nx /= l; ny /= l;
    st.push({ cx, cy, nx, ny });
  }
  return { st, perimeter: total };
}

// ---------------------------------------------------------------- cross-section profile (d = inward from outline, z = height)
export function segCounts(q, g) {
  const f = (n) => Math.max(2, Math.round(n * q));
  const c = { nE: f(16), nW: 4, nRo: f(10), nRi: f(22), nIW: 4, nF: f(10) };
  if (g && gripOn(g)) { // the texture needs a fine mesh on the pocket surfaces
    const h = g.p.gripScale / (g.p.gripPattern === 'lines' ? 6 : g.p.gripPattern === 'grain' ? 3.5 : 6);
    const wallMax = Math.max(0.5, (g.floorT + g.dMax - g.Ri * (1 + Math.sin(g.gam)) - g.floorT - g.Rf * (1 + Math.sin(g.gam))) / Math.cos(g.gam));
    c.nRi = Math.max(c.nRi, Math.ceil(g.Ri * (Math.PI / 2 + g.gam) / h));
    c.nIW = Math.max(c.nIW, Math.ceil(wallMax / h));
    c.nF = Math.max(c.nF, Math.ceil(g.Rf * (Math.PI / 2 + g.gam) / h));
  }
  return c;
}
export const gripOn = (g) => !!g.p.grip && g.p.gripAmp > 0 && g.p.gripScale > 0.2;
// index of the crest point and of the last point of the floor fillet in a profile
function profileMarks(g, c) {
  const start = 2 + (g.chamfer ? 1 : 0) + c.nE + c.nW + c.nRo + (g.flat > 0 ? 1 : 0); // first point of the edge rounding
  return { jCrest: start - 1, jEnd: start + c.nRi + c.nIW + c.nF - 1 };
}

// periodic cellular (Worley) noise: distances to the two nearest feature points and the id of the nearest cell
function makeCells(seed) {
  const hash = (x, y, k) => { let h = (x * 374761393 + y * 668265263 + k * 2246822519 + seed * 3266489917) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  return (x, y, px) => {
    const xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, f2 = 9, id = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy, wx = ((cx % px) + px) % px;
      const fx = cx + 0.1 + 0.8 * hash(wx, cy, 1), fy = cy + 0.1 + 0.8 * hash(wx, cy, 2), d = Math.hypot(x - fx, y - fy);
      if (d < f1) { f2 = f1; f1 = d; id = hash(wx, cy, 3); } else if (d < f2) f2 = d;
    }
    return [f1, f2, id];
  };
}

// periodic 2D gradient noise (period px cells along x), values about [-1, 1]
function makeNoise(seed) {
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const dot = (h, x, y) => { const a = (h & 15) * Math.PI / 8; return Math.cos(a) * x + Math.sin(a) * y; };
  return (x, y, px) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const X0 = ((xi % px) + px) % px, X1 = (X0 + 1) % px;
    const n00 = dot(hash(X0, yi), xf, yf), n10 = dot(hash(X1, yi), xf - 1, yf);
    const n01 = dot(hash(X0, yi + 1), xf, yf - 1), n11 = dot(hash(X1, yi + 1), xf - 1, yf - 1);
    const u = fade(xf), v = fade(yf);
    return 1.4 * ((n00 + (n10 - n00) * u) + ((n01 + (n11 - n01) * u) - (n00 + (n10 - n00) * u)) * v);
  };
}

export function profile(g, H, c) {
  const { R, A, B, floorT, Ro, flat, dci, Ri, Rf, gam, wall } = g;
  const pts = [[R, 0], [g.dbf, 0]];
  if (g.chamfer) pts.push([g.dc, g.zc]);
  for (let k = 1; k <= c.nE; k++) { const t = g.tc * (1 - k / c.nE); pts.push([A * (1 - Math.cos(t)), B * (1 - Math.sin(t))]); }
  for (let k = 1; k <= c.nW; k++) pts.push([0, B + (H - Ro - B) * k / c.nW]);
  for (let k = 1; k <= c.nRo; k++) { const a = Math.PI * (1 - 0.5 * k / c.nRo); pts.push([Ro + Ro * Math.cos(a), H - Ro + Ro * Math.sin(a)]); }
  if (flat > 0) pts.push([dci, H]);
  for (let k = 1; k <= c.nRi; k++) { const a = Math.PI / 2 - (Math.PI / 2 + gam) * k / c.nRi; pts.push([dci + Ri * Math.cos(a), H - Ri + Ri * Math.sin(a)]); }
  const zw0 = H - Ri * (1 + Math.sin(gam));
  const zft = floorT + Rf * (1 + Math.sin(gam));
  const lam = Math.max(0, (zw0 - zft) / Math.cos(gam));
  const dft = wall - lam * Math.sin(gam);
  for (let k = 1; k <= c.nIW; k++) { const l = lam * k / c.nIW; pts.push([wall - l * Math.sin(gam), zw0 - l * Math.cos(gam)]); }
  const cd = dft + Rf * Math.cos(gam);
  for (let k = 1; k <= c.nF; k++) { const a = (Math.PI - gam) + (Math.PI / 2 + gam) * k / c.nF; pts.push([cd + Rf * Math.cos(a), floorT + Rf + Rf * Math.sin(a)]); }
  pts.push([R, floorT]);
  return pts;
}

// ---------------------------------------------------------------- body mesh (watertight, indexed)
export function buildBodyMesh(params, quality = 1, extra = {}) {
  const g = params && params.p ? params : resolve(params);
  const text = extra && extra.text && extra.text.polys && extra.text.polys.length ? extra.text : null;
  let N = Math.max(64, Math.round((g.p.stations * quality) / 8) * 8);
  if (gripOn(g) && g.p.gripPattern !== 'lines') { const P0 = coreStations(g, 64).perimeter, k = g.p.gripPattern === 'grain' ? 3.5 : 6; N = Math.max(N, Math.ceil(P0 / (g.p.gripScale / k) / 8) * 8); }
  const { st, perimeter } = coreStations(g, N);
  const c = segCounts(quality, g);
  if (text) c.nW = 1;                               // the outer band is rebuilt as a fine grid below
  const profs = [];
  let M = -1;
  const depths = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const s = st[i];
    const ox = s.cx + g.R * s.nx, oy = s.cy + g.R * s.ny;
    const D = depthAt(g, ox, oy);
    depths[i] = D;
    const pr = profile(g, g.floorT + D, c);
    if (M < 0) M = pr.length; else if (pr.length !== M) throw new Error('profile size mismatch');
    profs.push(pr);
  }
  // ---- vertices of the swept ring
  const V = [];                                   // positions (dynamic)
  const T = [];                                   // triangles
  const addV = (x, y, z) => { V.push(x, y, z); return V.length / 3 - 1; };
  for (let i = 0; i < N; i++) {
    const s = st[i];
    for (let j = 0; j < M; j++) {
      const [d, z] = profs[i][j];
      const off = g.R - d;
      addV(s.cx + off * s.nx, s.cy + off * s.ny, z);
    }
  }
  if (gripOn(g)) applyGrip(g, st, profs, V, N, M, c);
  const jB = 1 + (g.chamfer ? 1 : 0) + c.nE;        // profile index of the bottom of the outer band (0, B)
  for (let i = 0; i < N; i++) {
    const i2 = (i + 1) % N;
    for (let j = 0; j < M - 1; j++) {
      if (text && j === jB) continue;
      const a = i * M + j, b = i2 * M + j, cc = i2 * M + j + 1, d = i * M + j + 1;
      T.push(a, b, cc, a, cc, d);
    }
  }
  if (text) buildTextBand(g, st, perimeter, depths, N, M, jB, text, quality, V, T, addV);
  // ---- cord holes (+ optional groove on the back), built explicitly so the mesh stays watertight
  const F = g.floorT, hx = g.hx, r0 = g.r0, cb = g.cb, rf = g.rf;
  const K = Math.max(16, Math.round((48 * quality) / 4) * 4);
  const hp = [[r0 + cb, 0]];                      // hole profile (r, z) from the back (z=0) to the floor (z=F)
  if (cb > 0.01) hp.push([r0, cb]);
  hp.push([r0, F - rf]);
  if (rf > 0.01) { const nA = Math.max(3, Math.round(8 * quality)); for (let k = 1; k <= nA; k++) { const a = Math.PI - (Math.PI / 2) * k / nA; hp.push([r0 + rf + rf * Math.cos(a), F - rf + rf * Math.sin(a)]); } }
  const groove = g.p.groove === 'groove';
  const gd = g.grooveDepth;
  const rAt = (z) => { for (let k = 1; k < hp.length; k++) if (z <= hp[k][1] + 1e-9) { const [r1, z1] = hp[k - 1], [r2, z2] = hp[k]; return r1 + (r2 - r1) * (z - z1) / Math.max(1e-9, z2 - z1); } return hp[hp.length - 1][0]; };
  const lower = [], upper = [];
  if (groove) {
    for (const q of hp) if (q[1] < gd - 1e-6) lower.push(q);
    lower.push([rAt(gd), gd]);
    upper.push([rAt(gd), gd]);
    for (const q of hp) if (q[1] > gd + 1e-6) upper.push(q);
  }
  const ang = (side, k) => (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (2 * Math.PI * k) / K; // circle sample angles
  const circle = (side, rr, z) => { const out = []; for (let k = 0; k < K; k++) { const a = ang(side, k); out.push(addV(side * hx + rr * Math.cos(a), rr * Math.sin(a), z)); } return out; };
  const stitch = (A, B) => { // A, B: equal-length closed loops, A below B; wall faces the void inside the loops
    const n = A.length;
    for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; T.push(A[k], B[k2], A[k2], A[k], B[k], B[k2]); }
  };
  let backHoles, floorHoles = [];
  const revolve = (side, prof, firstLoop) => { let prev = firstLoop || circle(side, prof[0][0], prof[0][1]); const first = prev; for (let j = 1; j < prof.length; j++) { const cur = circle(side, prof[j][0], prof[j][1]); stitch(prev, cur); prev = cur; } return { first, last: prev }; };
  if (groove) {
    // stadium loops (two half circles joined by straight edges) for z in [0, gd]
    const stadium = (rr, z) => {
      const out = [];
      for (let k = 0; k <= K / 2; k++) { const a = ang(1, k); out.push(addV(hx + rr * Math.cos(a), rr * Math.sin(a), z)); }
      for (let k = 0; k <= K / 2; k++) { const a = ang(-1, k); out.push(addV(-hx + rr * Math.cos(a), rr * Math.sin(a), z)); }
      return out; // length K + 2
    };
    let prev = stadium(lower[0][0], lower[0][1]);
    const bottom = prev;
    for (let j = 1; j < lower.length; j++) { const cur = stadium(lower[j][0], lower[j][1]); stitch(prev, cur); prev = cur; }
    const top = prev; // at z = gd
    // hole circles at z = gd share their outer half with the stadium
    const inner = (side) => { const rr = upper[0][0], out = []; for (let k = K / 2 + 1; k < K; k++) { const a = ang(side, k); out.push(addV(side * hx + rr * Math.cos(a), rr * Math.sin(a), gd)); } return out; };
    const inR = inner(1), inL = inner(-1);
    const cR = [...top.slice(0, K / 2 + 1), ...inR];
    const cL = [...top.slice(K / 2 + 1, K + 2), ...inL];
    // groove ceiling (faces -z): rectangle between the holes minus their inner half circles
    const ceil = [top[K + 1], top[0], ...[...inR].reverse(), top[K / 2], top[K / 2 + 1], ...[...inL].reverse()];
    for (const tri of earcut(ceil, V)) T.push(tri[0], tri[2], tri[1]);
    const R1 = revolve(1, upper, cR), L1 = revolve(-1, upper, cL);
    floorHoles = [R1.last, L1.last];
    backHoles = [{ loop: bottom, bridge: K / 4, side: 1 }];
  } else {
    const R1 = revolve(1, hp), L1 = revolve(-1, hp);
    floorHoles = [R1.last, L1.last];
    backHoles = [{ loop: R1.first, bridge: K / 4, side: 1 }, { loop: L1.first, bridge: K / 4, side: -1 }];
  }
  // ---- caps: core polygon with holes, bridged to the outer loop at stations 0 (+x) and N/2 (-x)
  const cap = (jEdge, holes, faceUp) => {
    const outer = []; for (let i = 0; i < N; i++) outer.push(i * M + jEdge);
    let poly = outer.slice();
    for (const h of holes) {
      const o = h.side > 0 ? 0 : N / 2;                 // outer vertex on the x axis
      const at = poly.indexOf(outer[o]);
      const L = h.loop, n = L.length, start = h.bridge;
      const ring = []; for (let k = 0; k <= n; k++) ring.push(L[(start - k + n * 2) % n]); // reverse orientation (CW)
      poly = [...poly.slice(0, at + 1), ...ring, ...poly.slice(at)];
    }
    for (const tri of earcut(poly, V)) { if (faceUp) T.push(tri[0], tri[1], tri[2]); else T.push(tri[0], tri[2], tri[1]); }
  };
  cap(0, backHoles, false);
  cap(M - 1, floorHoles.map((L, i) => ({ loop: L, bridge: K / 4, side: i === 0 ? 1 : -1 })), true);

  const pos = new Float32Array(V);
  const tris = new Uint32Array(T);
  // orientation check (signed volume)
  let vol = 0;
  for (let k = 0; k < tris.length; k += 3) {
    const a = tris[k] * 3, b = tris[k + 1] * 3, cc = tris[k + 2] * 3;
    vol += (pos[a] * (pos[b + 1] * pos[cc + 2] - pos[b + 2] * pos[cc + 1])
      - pos[a + 1] * (pos[b] * pos[cc + 2] - pos[b + 2] * pos[cc])
      + pos[a + 2] * (pos[b] * pos[cc + 1] - pos[b + 1] * pos[cc])) / 6;
  }
  if (vol < 0) for (let k = 0; k < tris.length; k += 3) { const x = tris[k + 1]; tris[k + 1] = tris[k + 2]; tris[k + 2] = x; }
  return { positions: pos, indices: tris, g, N, M, stations: st, depths, perimeter, volume: Math.abs(vol) };
}

// ---------------------------------------------------------------- text on the outer band
// Outline frame: point, outward normal and rim height at outline arc length u (periodic, 0..P).
export function bandFrame(g, n = 1024) {
  const { st, perimeter: P } = coreStations(g, n);
  const at = (u) => {
    const uu = ((u % P) + P) % P, f = (uu / P) * n, i = Math.floor(f) % n, t = f - Math.floor(f), a = st[i], b = st[(i + 1) % n];
    let nx = a.nx + (b.nx - a.nx) * t, ny = a.ny + (b.ny - a.ny) * t; const l = Math.hypot(nx, ny); nx /= l; ny /= l;
    const cx = a.cx + (b.cx - a.cx) * t, cy = a.cy + (b.cy - a.cy) * t, x = cx + g.R * nx, y = cy + g.R * ny;
    return { x, y, nx, ny, H: g.floorT + depthAt(g, x, y) };
  };
  const zLo = g.B, zHi = (u) => at(u).H - g.Ro, zMid = (u) => (zLo + zHi(u)) / 2;
  return { P, at, zLo, zHi, zMid };
}
// Glyphs in text space (mm, baseline y=0, x along the line; each {contours:[[[x,y],..],..], xc}) -> polygons on the band (u, z).
// Each glyph is centred on the band's middle line and turned to follow its slope (which follows the crescendo).
export function placeText(g, frame, glyphs, width, center = 'deep') {
  const P = frame.P;
  const uC = { deep: P / 4, shallow: (3 * P) / 4, 'end+': 0, 'end-': P / 2 }[center] ?? P / 4;
  let yTop = -1e9, yBot = 1e9;
  for (const gq of glyphs) for (const cn of gq.contours) for (const q of cn) { yTop = Math.max(yTop, q[1]); yBot = Math.min(yBot, q[1]); }
  const yMid = (yTop + yBot) / 2, u0 = uC - width / 2;
  let minMargin = 1e9;
  const polys = [];
  for (const gq of glyphs) {
    if (!gq.contours.length) continue;
    const uc = u0 + gq.xc, th = Math.atan(frame.zMid(uc + 0.5) - frame.zMid(uc - 0.5)), c = Math.cos(th), sn = Math.sin(th), vc = frame.zMid(uc);
    for (const cn of gq.contours) polys.push(cn.map(([x, y]) => {
      const lx = x - gq.xc, ly = y - yMid, u = uc + lx * c - ly * sn, v = vc + lx * sn + ly * c;
      minMargin = Math.min(minMargin, v - frame.zLo, frame.zHi(u) - v);
      return [u, v];
    }));
  }
  return { polys, minMargin, width, extent: yTop - yBot, u0, u1: u0 + width };
}
// squared Euclidean distance transform (Felzenszwalb-Huttenlocher) to the pixels where mask == target
function edt(mask, W, H, target) {
  const n = Math.max(W, H), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), out = new Float64Array(W * H), INF = 1e20;
  const pass = (len) => {
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < len; q++) {
      let s2 = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s2 <= z[k]) { k--; s2 = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s2; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  };
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) f[x] = mask[y * W + x] === target ? 0 : INF; pass(W); for (let x = 0; x < W; x++) out[y * W + x] = d[x]; }
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = out[y * W + x]; pass(H); for (let y = 0; y < H; y++) out[y * W + x] = d[y]; }
  return out;
}
// signed distance (mm, + inside the letters) sampled on a fine raster of the text polygons (even-odd fill)
export function textField(polys, h = 0.04, pad = 1.5) {
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const pl of polys) for (const [u, v] of pl) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  u0 -= pad; v0 -= pad; u1 += pad; v1 += pad;
  const W = Math.ceil((u1 - u0) / h) + 1, H = Math.ceil((v1 - v0) / h) + 1, inside = new Uint8Array(W * H);
  const rows = Array.from({ length: H }, () => []);
  for (const pl of polys) for (let k = 0; k < pl.length; k++) {
    const a = pl[k], b = pl[(k + 1) % pl.length]; if (a[1] === b[1]) continue;
    const ya = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - v0) / h - 0.5)), yb = Math.min(H - 1, Math.floor((Math.max(a[1], b[1]) - v0) / h - 0.5));
    for (let y = ya; y <= yb; y++) rows[y].push(a[0], a[1], b[0], b[1]);
  }
  const xs = [];
  for (let y = 0; y < H; y++) {
    const v = v0 + (y + 0.5) * h, r = rows[y]; xs.length = 0;
    for (let k = 0; k < r.length; k += 4) { const va = r[k + 1], vb = r[k + 3]; if ((va <= v) !== (vb <= v)) xs.push(r[k] + ((v - va) * (r[k + 2] - r[k])) / (vb - va)); }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.ceil((xs[k] - u0) / h - 0.5)), xb = Math.min(W - 1, Math.floor((xs[k + 1] - u0) / h - 0.5));
      for (let x = xa; x <= xb; x++) inside[y * W + x] ^= 1;
    }
  }
  const dIn = edt(inside, W, H, 1), dOut = edt(inside, W, H, 0), sd = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) sd[i] = inside[i] ? (Math.sqrt(dOut[i]) - 0.5) * h : -(Math.sqrt(dIn[i]) - 0.5) * h;
  const sample = (u, v) => {
    const fx = (u - u0) / h - 0.5, fy = (v - v0) / h - 0.5;
    if (fx < 0 || fy < 0 || fx > W - 1.001 || fy > H - 1.001) return -9;
    const x = Math.floor(fx), y = Math.floor(fy), tx = fx - x, ty = fy - y, i = y * W + x;
    return (sd[i] * (1 - tx) + sd[i + 1] * tx) * (1 - ty) + (sd[i + W] * (1 - tx) + sd[i + W + 1] * tx) * ty;
  };
  return { sample, u0, u1, v0, v1 };
}
// The outer band (z from B to rim - Ro) as a fine grid, zipped to the coarse rows above and below; letters pressed in softly.
function buildTextBand(g, st, P, depths, N, M, jB, text, quality, V, T, addV) {
  const p = g.p, D = p.textDepth, bIn = Math.max(0.05, p.textSoftIn), bOut = Math.max(0, p.textSoftOut);
  const field = text.field || textField(text.polys);
  const fine = Math.max(0.12, 0.2 / quality), coarse = P / N;
  const lo = field.u0 - 1, hi = field.u1 + 1;
  const inText = (u) => { for (const k of [-1, 0, 1]) { const w = u + k * P; if (w >= lo && w <= hi) return w; } return null; };
  const cols = []; // column positions (0..P), fine over the text, coarse elsewhere
  for (let u = 0; u < P - 1e-9;) { cols.push(u); u += inText(u) !== null ? fine : coarse; }
  const K = cols.length;
  const rimH = (u) => { const f = (u / P) * N, i = Math.floor(f) % N, t = f - Math.floor(f); return g.floorT + depths[i] + (depths[(i + 1) % N] - depths[i]) * t; };
  const frameAt = (u) => { const f = (u / P) * N, i = Math.floor(f) % N, t = f - Math.floor(f), a = st[i], b = st[(i + 1) % N];
    let nx = a.nx + (b.nx - a.nx) * t, ny = a.ny + (b.ny - a.ny) * t; const l = Math.hypot(nx, ny); nx /= l; ny /= l;
    return { x: a.cx + (b.cx - a.cx) * t + g.R * nx, y: a.cy + (b.cy - a.cy) * t + g.R * ny, nx, ny }; };
  let bandMax = 0; for (let i = 0; i < N; i++) bandMax = Math.max(bandMax, g.floorT + depths[i] - g.Ro - g.B);
  const Rr = Math.max(6, Math.ceil(bandMax / fine));
  const grid = new Int32Array(K * (Rr - 1));
  for (let k = 0; k < K; k++) {
    const u = cols[k], fr = frameAt(u), top = rimH(u) - g.Ro, wu = inText(u);
    for (let r = 1; r < Rr; r++) {
      const z = g.B + ((top - g.B) * r) / Rr;
      let dep = 0;
      if (wu !== null) { const sdv = field.sample(wu, z); if (sdv > -bOut) dep = D * smoother((sdv + bOut) / (bOut + bIn)); }
      grid[k * (Rr - 1) + (r - 1)] = addV(fr.x - dep * fr.nx, fr.y - dep * fr.ny, z);
    }
  }
  const G = (k, r) => grid[(k % K) * (Rr - 1) + (r - 1)];
  for (let k = 0; k < K; k++) for (let r = 1; r < Rr - 1; r++) { const a = G(k, r), b = G(k + 1, r), c = G(k + 1, r + 1), d = G(k, r + 1); T.push(a, b, c, a, c, d); }
  // zipper between a lower and an upper periodic row (u positions ascending from 0)
  const zip = (lowIdx, lowU, upIdx, upU) => {
    const nl = lowIdx.length, nu = upIdx.length; let i = 0, k = 0;
    while (i < nl || k < nu) {
      const nextL = i + 1 < nl ? lowU[i + 1] : P + lowU[0], nextU = k + 1 < nu ? upU[k + 1] : P + upU[0];
      if (i < nl && (k >= nu || nextL <= nextU)) { T.push(lowIdx[i], lowIdx[(i + 1) % nl], upIdx[k % nu]); i++; }
      else { T.push(lowIdx[i % nl], upIdx[(k + 1) % nu], upIdx[k % nu]); k++; }
    }
  };
  const stU = Array.from({ length: N }, (_, i) => (i * P) / N);
  const bottom = Array.from({ length: N }, (_, i) => i * M + jB), topRow = Array.from({ length: N }, (_, i) => i * M + jB + 1);
  zip(bottom, stU, Array.from({ length: K }, (_, k) => G(k, 1)), cols);
  zip(Array.from({ length: K }, (_, k) => G(k, Rr - 1)), cols, topRow, stU);
}

// grain on the pocket surfaces: displacement along the surface normal, faded out at the crest and at the floor
function applyGrip(g, st, profs, V, N, M, c) {
  const { jCrest, jEnd } = profileMarks(g, c);
  const lam = g.p.gripScale, A = g.p.gripAmp, ramp = Math.max(0.8, lam);
  const jw = jCrest + c.nRi; // wall tangent point: perimeter of the pocket measured there
  const sIn = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    const a = (i * M + jw) * 3, b = (((i + 1) % N) * M + jw) * 3;
    sIn[i + 1] = sIn[i] + Math.hypot(V[b] - V[a], V[b + 1] - V[a + 1]);
  }
  const P = sIn[N], nCells = Math.max(8, Math.round(P / lam));
  const seed = Math.round(g.p.gripSeed) | 0, pat = g.p.gripPattern;
  const noise = makeNoise(seed), noise2 = makeNoise(seed + 101), cells = makeCells(seed + 7);
  for (let i = 0; i < N; i++) {
    const pr = profs[i], s = st[i];
    const u = (sIn[i] / P) * nCells;
    const tc = [0];
    for (let j = jCrest + 1; j <= jEnd; j++) tc.push(tc[tc.length - 1] + Math.hypot(pr[j][0] - pr[j - 1][0], pr[j][1] - pr[j - 1][1]));
    const Tend = tc[tc.length - 1];
    for (let j = jCrest + 1; j < jEnd; j++) {
      const t = tc[j - jCrest];
      const w = smoother(t / ramp) * smoother((Tend - t) / ramp);
      if (w <= 0) continue;
      const v = t / lam;
      let h;
      if (pat === 'grain') h = A * w * (0.78 * noise(u, v, nCells) + 0.32 * noise2(2 * u + 0.37, 2 * v + 0.61, 2 * nCells));
      else if (pat === 'voronoi') {                    // raised cells with soft grooves between them, slightly uneven heights
        const [f1, f2, id] = cells(u, v, nCells);
        h = A * w * (2 * smoother((f2 - f1) / 0.42) - 1 + 0.35 * (id - 0.5));
      } else if (pat === 'pores') {                    // scattered round pits of varying size on a faint grain
        const [f1, , id] = cells(u, v, nCells), r = 0.24 + 0.2 * id, pit = 1 - smoother(f1 / r);
        h = A * w * (-(0.7 + 0.6 * id) * pit * pit * 2 + 0.25 * noise(u * 1.7, v * 1.7, Math.round(nCells * 1.7)));
      } else h = A * w * Math.sin(2 * Math.PI * v);   // ridges at constant distance from the crest
      const td = pr[j + 1][0] - pr[j - 1][0], tz = pr[j + 1][1] - pr[j - 1][1], tl = Math.hypot(td, tz) || 1;
      const nd = -tz / tl, nz = td / tl;             // 2D normal pointing out of the material (into the pocket)
      const k = (i * M + j) * 3;
      V[k] += -nd * s.nx * h; V[k + 1] += -nd * s.ny * h; V[k + 2] += nz * h;
    }
  }
}

// ---------------------------------------------------------------- ear clipping (simple polygon, CCW, may contain bridge duplicates)
export function earcut(poly, V) {
  const n = poly.length, out = [];
  if (n < 3) return out;
  const X = (i) => V[poly[i] * 3], Y = (i) => V[poly[i] * 3 + 1];
  const prev = new Int32Array(n), next = new Int32Array(n);
  for (let i = 0; i < n; i++) { prev[i] = (i + n - 1) % n; next[i] = (i + 1) % n; }
  // signed area to make sure the polygon is CCW
  let A = 0; for (let i = 0; i < n; i++) A += X(i) * Y(next[i]) - X(next[i]) * Y(i);
  const sgn = A >= 0 ? 1 : -1;
  const cross = (a, b, c) => sgn * ((X(b) - X(a)) * (Y(c) - Y(a)) - (Y(b) - Y(a)) * (X(c) - X(a)));
  const inTri = (a, b, c, p) => {
    const px = X(p), py = Y(p);
    const d1 = sgn * ((X(b) - X(a)) * (py - Y(a)) - (Y(b) - Y(a)) * (px - X(a)));
    const d2 = sgn * ((X(c) - X(b)) * (py - Y(b)) - (Y(c) - Y(b)) * (px - X(b)));
    const d3 = sgn * ((X(a) - X(c)) * (py - Y(c)) - (Y(a) - Y(c)) * (px - X(c)));
    return d1 >= -1e-12 && d2 >= -1e-12 && d3 >= -1e-12;
  };
  let count = n, i = 0, stall = 0;
  const isEar = (b) => {
    const a = prev[b], c = next[b];
    if (cross(a, b, c) <= 1e-10) return false;
    const ia = poly[a], ib = poly[b], ic = poly[c];
    for (let p = next[c]; p !== a; p = next[p]) {
      const ip = poly[p]; if (ip === ia || ip === ib || ip === ic) continue;
      if (cross(prev[p], p, next[p]) > 1e-10) continue; // only reflex/collinear vertices can block an ear
      if (inTri(a, b, c, p)) return false;
    }
    return true;
  };
  while (count > 3) {
    if (isEar(i)) {
      const a = prev[i], c = next[i];
      out.push([poly[a], poly[i], poly[c]]);
      next[a] = c; prev[c] = a; count--; i = c; stall = 0;
    } else {
      i = next[i];
      if (++stall > count) { // degenerate leftovers: clip the most convex vertex
        let best = i, bv = -Infinity, q = i;
        for (let k = 0; k < count; k++) { const v = cross(prev[q], q, next[q]); if (v > bv) { bv = v; best = q; } q = next[q]; }
        const a = prev[best], c = next[best];
        if (bv > 1e-12) out.push([poly[a], poly[best], poly[c]]);
        next[a] = c; prev[c] = a; count--; i = c; stall = 0;
      }
    }
  }
  const a = prev[i], c = next[i];
  if (cross(a, i, c) > 1e-12) out.push([poly[a], poly[i], poly[c]]);
  return out;
}

export function buildManifold(wasm, params, quality = 1) {
  const { Manifold, Mesh } = wasm;
  const body = buildBodyMesh(params, quality);
  const mesh = new Mesh({ numProp: 3, vertProperties: body.positions, triVerts: body.indices });
  const manifold = Manifold.ofMesh(mesh);
  return { manifold, body, g: body.g };
}

// ---------------------------------------------------------------- info, text zones
export function measure(body) {
  const { g, stations, depths, N } = body;
  // depth at the centre of the long sides (stations at quarter turns)
  const iDeep = N / 4, iShallow = (3 * N) / 4;
  let zmax = 0, zminRim = 1e9;
  for (let i = 0; i < N; i++) { zmax = Math.max(zmax, g.floorT + depths[i]); zminRim = Math.min(zminRim, g.floorT + depths[i]); }
  return {
    size: [g.L, g.W, zmax],
    depthDeep: depths[iDeep], depthShallow: depths[iShallow],
    thickDeep: g.floorT + depths[iDeep], thickShallow: g.floorT + depths[iShallow],
    rimLow: zminRim, pocket: [g.L - 2 * g.wall, g.W - 2 * g.wall],
    holeD: 2 * g.r0, holeSpacing: 2 * g.hx,
  };
}

// Rectangular areas reserved for text (flat or straight-walled), in model coordinates.
export function textZones(g) {
  const p = g.p, m = 2;
  const zones = [];
  // back face: flat region = outline inset by dbf. Bands above / below the cord channel.
  const inset = g.dbf + m;
  const yIn = p.groove === 'groove' ? g.r0 + g.cb + m : (g.r0 + g.cb + m);
  const yOut = g.W / 2 - inset;
  // x extent where the inset outline still covers y = yOut: march along x
  const xAt = (y) => { // half-length of the inset outline at height y (outline approx = core inflated by R, minus inset)
    const rr = g.R - inset; // inflation remaining
    let best = 0;
    for (let k = 0; k <= 400; k++) {
      const phi = (k / 400) * Math.PI / 2;
      let cx, cy;
      if (k === 0) { cx = g.a0; cy = 0; } else if (k === 400) { cx = 0; cy = g.b0; }
      else { const kk = Math.pow((g.b0 / g.a0) * Math.tan(phi), 1 / (g.n0 - 1)); const u = Math.pow(1 + Math.pow(kk, g.n0), -1 / g.n0); cx = g.a0 * u; cy = g.b0 * kk * u; }
      const X = cx + rr * Math.cos(phi), Y = cy + rr * Math.sin(phi);
      if (Y >= y) best = Math.max(best, X);
    }
    return best;
  };
  if (yOut - yIn > 4) {
    // choose the band top that maximises the rectangle area inside the flat back face
    let best = { a: 0, y: yOut, x: 0 };
    for (let k = 1; k <= 40; k++) {
      const yt = yIn + (yOut - yIn) * k / 40;
      const xh = xAt(yt);
      const a = xh * (yt - yIn);
      if (a > best.a) best = { a, y: yt, x: xh };
    }
    const hxz = Math.max(0, best.x - 0.5);
    zones.push({ id: 'back-top', label: 'Retro (sopra)', face: 'back', x: [-hxz, hxz], y: [yIn, best.y], z: 0 });
    zones.push({ id: 'back-bottom', label: 'Retro (sotto)', face: 'back', x: [-hxz, hxz], y: [-best.y, -yIn], z: 0 });
  }
  // vertical outer band all around (between back rounding and rim rounding): grows with the crescendo
  const hMin = g.floorT + g.dMin - g.Ro - g.B - 2 * 0.8, hMax = g.floorT + g.dMax - g.Ro - g.B - 2 * 0.8;
  if (hMax > 3) zones.push({ id: 'band', label: 'Fascia esterna, tutto il giro', face: 'band', length: coreStations(g, 64).perimeter, hMin: Math.max(0, hMin), hMax, z0: g.B + 0.8 });
  return zones;
}

// ---------------------------------------------------------------- exporters
export function toSTL(vert, tri, name = 'tacchetta') {
  const nT = tri.length / 3;
  const buf = new ArrayBuffer(84 + nT * 50);
  const dv = new DataView(buf);
  const hdr = ('binary STL ' + name).slice(0, 79);
  for (let i = 0; i < hdr.length; i++) dv.setUint8(i, hdr.charCodeAt(i));
  dv.setUint32(80, nT, true);
  let o = 84;
  for (let t = 0; t < nT; t++) {
    const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, c = tri[t * 3 + 2] * 3;
    const ux = vert[b] - vert[a], uy = vert[b + 1] - vert[a + 1], uz = vert[b + 2] - vert[a + 2];
    const vx = vert[c] - vert[a], vy = vert[c + 1] - vert[a + 1], vz = vert[c + 2] - vert[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true); o += 12;
    for (const k of [a, b, c]) { dv.setFloat32(o, vert[k], true); dv.setFloat32(o + 4, vert[k + 1], true); dv.setFloat32(o + 8, vert[k + 2], true); o += 12; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files, deflateRaw) { // files: [{name, data: Uint8Array}]; deflateRaw optional (Uint8Array -> Uint8Array)
  const enc = new TextEncoder();
  const parts = []; const central = []; let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name); const crc = crc32(f.data); const size = f.data.length;
    const packed = deflateRaw ? deflateRaw(f.data) : f.data, method = deflateRaw ? 8 : 0, csize = packed.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0, true); lh.setUint16(8, 0, true);
    lh.setUint16(8, method, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, csize, true);
    lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, packed);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0, true);
    ch.setUint16(10, method, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, csize, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true);
    ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
    ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + csize;
  }
  const cdSize = central.reduce((s, a) => s + a.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const total = all.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(total); let o = 0; for (const a of all) { out.set(a, o); o += a.length; }
  return out;
}

export function to3MF(vert, tri, name = 'tacchetta', deflateRaw) {
  const enc = new TextEncoder();
  const nV = vert.length / 3, nT = tri.length / 3;
  const vs = new Array(nV), ts = new Array(nT);
  for (let i = 0; i < nV; i++) vs[i] = `<vertex x="${+vert[i * 3].toFixed(4)}" y="${+vert[i * 3 + 1].toFixed(4)}" z="${+vert[i * 3 + 2].toFixed(4)}"/>`;
  for (let i = 0; i < nT; i++) ts[i] = `<triangle v1="${tri[i * 3]}" v2="${tri[i * 3 + 1]}" v3="${tri[i * 3 + 2]}"/>`;
  const safe = name.replace(/[<>&"]/g, '');
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n<metadata name="Title">${safe}</metadata>\n<metadata name="Application">Pocket Hangboard configurator</metadata>\n<resources>\n<object id="1" name="${safe}" type="model">\n<mesh>\n<vertices>\n${vs.join('\n')}\n</vertices>\n<triangles>\n${ts.join('\n')}\n</triangles>\n</mesh>\n</object>\n</resources>\n<build>\n<item objectid="1"/>\n</build>\n</model>\n`;
  const types = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n`;
  return zipStore([
    { name: '[Content_Types].xml', data: enc.encode(types) },
    { name: '_rels/.rels', data: enc.encode(rels) },
    { name: '3D/3dmodel.model', data: enc.encode(model) },
  ], deflateRaw);
}
