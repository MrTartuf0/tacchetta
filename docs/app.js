// tacchetta configurator: UI. Works without three.js (controls, 2D section, text, STL export);
// the 3D preview, filament colours and backgrounds are added when three.js loads.
// Two modes share one state: "simple" (a few choices, for people who just want one) and "advanced" (every parameter).
import { DEFAULTS, resolve, profile, segCounts, buildBodyMesh, measure, textZones, toSTL, bandFrame, textField } from './hangboard-core.js';
import { fontFromData, fontFromOpentype, fitText } from './text.js';
import { FONTS } from './fonts.js';
import { t, setLang, getLang, guessLang, LANGS, num } from './i18n.js';
import { BACKGROUNDS, loadPanorama } from './backgrounds.js';

const $ = (i) => document.getElementById(i);
const $$ = (sel) => document.querySelectorAll(sel);
const OPENTYPE = 'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.module.js';

// ---------- what can be changed
// parameter rows: [key, min, max, step, unit]; the label is t('p.' + key)
const SPEC = [
  { id: 'edges', open: true, items: [['edgeDeep', 8, 35, 0.5, 'mm'], ['edgeShallow', 5, 30, 0.5, 'mm'], ['edgeRadius', 1, 10, 0.5, 'mm'], ['incut', 0, 15, 0.5, '°'],
    ['crescendo', 0, 1, 0.05, ''], ['archDeep', -5, 5, 0.25, 'mm'], ['archShallow', -5, 5, 0.25, 'mm']] },
  { id: 'grip', open: true, extra: 'grip', items: [['gripAmp', 0.05, 0.4, 0.01, 'mm'], ['gripScale', 0.6, 4, 0.1, 'mm'], ['gripSeed', 1, 30, 1, '']] },
  { id: 'shape', open: false, items: [['length', 80, 150, 1, 'mm'], ['width', 50, 90, 1, 'mm'], ['cornerSoft', 6, 30, 0.5, 'mm'], ['squareness', 2, 10, 0.1, ''],
    ['wall', 6, 16, 0.5, 'mm'], ['floor', 5, 14, 0.5, 'mm']] },
  { id: 'fillets', open: false, extra: 'overhang', items: [['rimRadius', 0.5, 6, 0.25, 'mm'], ['floorFillet', 0.5, 8, 0.25, 'mm'], ['backRoundW', 2, 14, 0.5, 'mm'], ['backRoundH', 2, 16, 0.5, 'mm']] },
  { id: 'cord', open: false, extra: 'groove', items: [['cord', 3, 10, 0.5, 'mm'], ['holeClear', 0.5, 4, 0.25, 'mm'], ['holeSpacing', 30, 80, 1, 'mm'], ['grooveDepth', 0.5, 4, 0.25, 'mm']] },
];
const KEYS = SPEC.flatMap((g) => g.items.map((i) => i[0]));
const PRESETS = [['pocket', {}], ['hard', { edgeDeep: 15, edgeShallow: 10, edgeRadius: 5, floorFillet: 3 }], ['big', { length: 120, width: 70 }], ['ergo', { archShallow: -3, crescendo: 0.25 }]];
const GRIPS = [['lines', { gripAmp: 0.15, gripScale: 1.2 }], ['voronoi', { gripAmp: 0.2, gripScale: 2.4 }], ['pores', { gripAmp: 0.25, gripScale: 2.2 }], ['grain', { gripAmp: 0.18, gripScale: 1.4 }]];
// filaments on the shelf; the last two are translucent
const PALETTE = [['bianco', '#f2f1ec'], ['grigio', '#9a9da1'], ['antracite', '#45494f'], ['nero', '#1d1e21'], ['azzurro', '#2a9fd8'], ['blu', '#2f3d5c'], ['turchese', '#13ada8'],
  ['rosso', '#cc1f2b'], ['arancione', '#ff5a14'], ['lime', '#dbe01b'], ['magenta', '#bb3f84'], ['trasp', '#e9eef0', 'clear'], ['verde-t', '#169443', 'clear', 'sparkle']];
const FINISHES = ['matte', 'satin', 'gloss', 'silk', 'clear'];
const POS = ['deep', 'shallow', 'end+', 'end-'];
const TSPEC = [['size', 3, 14, 0.1, 'mm'], ['depth', 0.3, 1.5, 0.05, 'mm'], ['soft', 0.05, 1, 0.05, 'mm'], ['tracking', -0.05, 0.25, 0.01, 'em']];
const LSPEC = [['fov', 30, 110, 1, '°'], ['blur', 0, 1, 0.01, ''], ['bright', 0.2, 3, 0.05, '×'], ['rot', 0, 360, 1, '°']];
// simple mode: each choice sets a few parameters and leaves the rest alone
const Q_SIZE = [['S', { length: 100, width: 62, holeSpacing: 54 }, '100 × 62 mm'], ['M', { length: 110, width: 66, holeSpacing: 64 }, '110 × 66 mm'], ['L', { length: 120, width: 70, holeSpacing: 64 }, '120 × 70 mm']];
const Q_EDGE = [['easy', { edgeDeep: 25, edgeShallow: 20, edgeRadius: 6.5, floorFillet: 4 }, '25 / 20 mm'], ['classic', { edgeDeep: 20, edgeShallow: 15, edgeRadius: 6.5, floorFillet: 4 }, '20 / 15 mm'],
  ['hard', { edgeDeep: 15, edgeShallow: 10, edgeRadius: 5, floorFillet: 3 }, '15 / 10 mm']];
const Q_GRIP = ['none', 'lines', 'voronoi'];
const Q_FONT = [['classic', 'serif-bi'], ['modern', 'sans-b'], ['elegant', 'serif-i']];
const Q_BG = ['gym', 'rock', 'studio'];

const TDEF = { value: '', font: 'serif-bi', center: 'deep', auto: true, size: 8, depth: 0.8, soft: 0.45, tracking: 0.02 };
const LDEF = { color: 'arancione', custom: '#7a5cff', finish: 'satin', bg: 'gym', fov: 80, blur: 0.03, bright: 1, rot: 80 };
const LS = 'pocket-hangboard-v1';
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 28).replace(/-+$/, '');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let state = { params: { ...DEFAULTS }, view: 'iso', zones: false, cut: false, preset: 'pocket', text: { ...TDEF }, look: { ...LDEF }, mode: 'simple', lang: 'en' };
let downloads = null, lastFull = null, built = null, viewer = null, lastTl = null, statusKey = 'stage.loading', viewerFailed = false;
let userFont = null, userFontName = '', userBg = null; // userBg: { name, type, data: ArrayBuffer }
const openGroups = {}; // which advanced groups are open, kept when the panel is drawn again

// ---------- small IndexedDB store for an uploaded font and background (kept on this device only)
function idb(mode, fn) {
  return new Promise((res, rej) => {
    let req; try { req = indexedDB.open('pocket-hangboard', 1); } catch (e) { rej(e); return; }
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onerror = () => rej(req.error);
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('files', mode), r = fn(tx.objectStore('files'));
      tx.oncomplete = () => { db.close(); res(r && r.result); };
      tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
    };
  });
}
const idbGet = (k) => idb('readonly', (s) => s.get(k)).catch(() => null);
const idbSet = (k, v) => idb('readwrite', (s) => s.put(v, k)).catch(() => null);

// ---------- drawing the interface (everything readable goes through t(), so a language change just draws it again)
const row = ([k, min, max, step, unit], ns, label) => `<div class="row"><label for="${ns}r-${k}">${label}</label><input type="range" id="${ns}r-${k}" min="${min}" max="${max}" step="${step}"><input type="number" id="${ns}n-${k}" min="${min}" max="${max}" step="${step}" aria-label="${esc(label)}"><span class="u">${unit}</span></div>`;
const swatch = ([id, hex, fin, fx]) => {
  const dots = fx === 'sparkle' ? 'radial-gradient(circle at 30% 32%,#fffc 0 1px,#0000 2px),radial-gradient(circle at 66% 56%,#fffa 0 1px,#0000 2px),radial-gradient(circle at 44% 76%,#fff9 0 1px,#0000 2px),' : '';
  const bg = dots + (fin === 'clear' ? `linear-gradient(135deg,${hex}e6,${hex}70),repeating-conic-gradient(#c9ccd0 0 25%,#fff 0 50%) 0 0/10px 10px` : hex);
  return `<button type="button" data-col="${id}" aria-label="${t('col.' + id)}" title="${t('col.' + id)}" aria-pressed="false" style="background:${bg}"></button>`;
};
const palette = () => `<div class="pal" role="group" aria-label="${t('look.filament')}">${PALETTE.map(swatch).join('')}<label class="cust" data-cust title="${t('look.custom')}"><input type="color" data-custom aria-label="${t('look.custom')}"></label></div><p class="cname" data-cname></p>`;
const qseg = (name, label, items, cls = '') => `<div class="qseg ${cls}" role="group" aria-label="${esc(label)}">${items.map(([v, txt, sub]) => `<button type="button" data-q${name}="${v}" aria-pressed="false"><span>${txt}</span>${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
const details = (id, title, body, open) => `<details data-g="${id}"${(openGroups[id] ?? open) ? ' open' : ''}><summary>${title}</summary>${body}</details>`;

function renderHeader() {
  $('hdr').innerHTML = `<div><div class="brand"><img class="logo" src="./logo-vitrocks.svg" alt="vit rocks" width="1778" height="425"><span class="sep" aria-hidden="true"></span><h1>${t('app.title')}</h1></div><p>${t('app.sub')}</p></div>
    <div class="acts">
      <div class="arow">
        <div class="segs" role="group" aria-label="${t('mode.label')}">${['simple', 'advanced'].map((m) => `<button type="button" class="sg" data-mode="${m}" aria-pressed="false">${t('mode.' + m)}</button>`).join('')}</div>
        <div class="segs" role="group" aria-label="${t('lang.label')}">${LANGS.map(([l, n]) => `<button type="button" class="sg" data-lang="${l}" lang="${l}" aria-pressed="false">${n}</button>`).join('')}</div>
      </div>
      <div class="arow">
        <label for="preset" class="sr">${t('hdr.preset')}</label>
        <select id="preset" class="adv-only">${PRESETS.map(([id]) => `<option value="${id}">${t('pre.' + id)}</option>`).join('')}<option value="custom">${t('pre.custom')}</option></select>
        <button class="btn adv-only" id="copy" type="button">${t('hdr.copy')}</button>
        <button class="btn pri" id="dl" type="button">${t('hdr.dl')}</button>
      </div>
    </div>`;
}
function renderStage() {
  $('stage').setAttribute('aria-label', t('stage.aria'));
  $('views').setAttribute('aria-label', t('view.group'));
  // simple mode keeps the views a gift-giver needs: the whole board, the text, and the board in use
  const advView = ['top', 'back', 'side'];
  $('views').innerHTML = ['iso', 'text', 'top', 'back', 'side', 'use20', 'use15'].map((v) => `<button class="seg${advView.includes(v) ? ' adv-only' : ''}" type="button" data-view="${v}" aria-pressed="false">${t('view.' + v)}</button>`).join('');
  $('tools').innerHTML = `<button class="seg" type="button" id="t-zones" aria-pressed="false">${t('tool.zones')}</button><button class="seg" type="button" id="t-cut" aria-pressed="false">${t('tool.cut')}</button>`;
  $('busy').textContent = t('busy');
  if (statusKey) $('status').textContent = t(statusKey);
  $('views').hidden = $('tools').hidden = viewerFailed;
}
function simplePanel() {
  return `<div id="simple">
    <p class="intro">${t('q.intro')}</p>
    <section class="qs"><h2>${t('q.size')}</h2>${qseg('size', t('q.size'), Q_SIZE.map(([id, , dims]) => [id, t('q.size.' + id), dims]))}</section>
    <section class="qs"><h2>${t('q.edges')}</h2>${qseg('edge', t('q.edges'), Q_EDGE.map(([id, , mm]) => [id, t('q.edge.' + id), mm]))}<p class="note">${t('q.edges.hint')}</p></section>
    <section class="qs"><h2>${t('q.grip')}</h2>${qseg('grip', t('q.grip'), Q_GRIP.map((id) => [id, t('q.grip.' + id)]))}</section>
    <section class="qs"><h2><label for="q-text">${t('q.text')}</label></h2><textarea id="q-text" class="tval" rows="2" maxlength="140" placeholder="${t('txt.ph')}" spellcheck="false"></textarea>
      <p class="ql">${t('q.style')}</p>${qseg('font', t('q.style'), Q_FONT.map(([id]) => [id, t('q.font.' + id)]))}
      <p class="ql">${t('txt.pos')}</p>${qseg('pos', t('txt.pos'), POS.map((p) => [p, t('pos.' + p), p === 'deep' ? t('q.pos.rec') : '']), 'two')}
      <p class="tinfo" data-tinfo aria-live="polite"></p></section>
    <section class="qs"><h2>${t('q.color')}</h2>${palette()}</section>
    <section class="qs"><h2>${t('q.bg')}</h2>${qseg('bg', t('q.bg'), Q_BG.map((id) => [id, t('q.bg.' + id)]))}<p class="note" data-credit></p></section>
    <button class="btn pri big" type="button" id="q-dl">${t('q.dl')}</button>
    <section class="qs"><h2>${t('q.print')}</h2><ul class="tips"><li>${t('q.print.1')}</li><li>${t('q.print.2')}</li><li>${t('q.print.3')}</li></ul></section>
    <p class="more">${t('q.more')} <button class="btn sm" type="button" data-mode="advanced">${t('q.moreBtn')}</button></p>
  </div>`;
}
function advancedPanel() {
  const extra = {
    overhang: `<label class="opt"><input type="checkbox" id="c-overhang"> ${t('opt.overhang')}</label>`,
    grip: `<label class="opt"><input type="checkbox" id="c-grip"> ${t('grip.on')}</label>
      <div class="opt"><label for="s-gpat">${t('grip.pattern')}</label><select id="s-gpat">${GRIPS.map(([id]) => `<option value="${id}">${t('gp.' + id)}</option>`).join('')}</select></div>
      <p class="note">${t('grip.note')}</p>`,
    groove: `<div class="opt"><label for="s-groove">${t('cord.back')}</label><select id="s-groove"><option value="groove">${t('cord.groove')}</option><option value="none">${t('cord.none')}</option></select></div>`,
  };
  const look = `${palette()}
    <div class="opt"><label for="s-fin">${t('look.finish')}</label><select id="s-fin">${FINISHES.map((f) => `<option value="${f}">${t('fin.' + f)}</option>`).join('')}</select></div>
    <div class="opt"><label for="s-bg">${t('look.bg')}</label><select id="s-bg"></select></div>
    <div class="opt"><button class="btn sm" type="button" id="bg-up">${t('bg.upload')}</button><input type="file" id="bg-file" accept=".hdr,.exr,.jpg,.jpeg,.png,.webp" hidden></div>
    <div id="bg-ctl">${LSPEC.map((s) => row(s, 'l', t('l.' + s[0]))).join('')}</div>
    <p class="note" data-credit></p><p class="note">${t('bg.note')}</p>`;
  const text = `<p class="note">${t('txt.note')}</p>
    <label class="tl" for="t-val">${t('txt.label')}</label>
    <textarea id="t-val" class="tval" rows="2" maxlength="140" placeholder="${t('txt.ph')}" spellcheck="false"></textarea>
    <div class="opt"><label for="t-font">${t('txt.font')}</label><select id="t-font"></select></div>
    <div class="opt"><button class="btn sm" type="button" id="t-up">${t('txt.upload')}</button><input type="file" id="t-file" accept=".ttf,.otf,.woff" hidden></div>
    <div class="opt"><label for="t-pos">${t('txt.pos')}</label><select id="t-pos">${POS.map((p) => `<option value="${p}">${t('pos.' + p)}</option>`).join('')}</select></div>
    <label class="opt"><input type="checkbox" id="t-auto"> ${t('txt.auto')}</label>
    ${TSPEC.map((s) => row(s, 't', t('t.' + s[0]))).join('')}
    <p class="tinfo" data-tinfo aria-live="polite"></p>
    <p class="note">${t('txt.note2')}</p>`;
  return `<div id="advanced">
    <p class="intro">${t('adv.intro')}</p>
    <figure class="secfig"><svg id="sec" role="img" aria-label="${t('sec.aria')}"></svg><figcaption>${t('sec.cap')}</figcaption></figure>
    ${details('look', t('g.look'), look, true)}
    ${details('text', t('g.text'), text, true)}
    ${SPEC.map((g) => details(g.id, t('g.' + g.id), g.items.map((i) => row(i, '', t('p.' + i[0]))).join('') + (g.extra ? extra[g.extra] : ''), g.open)).join('')}
    <div class="warn" id="warn"></div>
    ${details('zones', t('zones.title'), `<p class="note">${t('zones.note')}</p><ul class="zl" id="zones"></ul>`, false)}
    ${details('print', t('print.title'), `<ul class="tips">${[1, 2, 3, 4, 5, 6].map((i) => `<li>${t('print.' + i)}</li>`).join('')}</ul>`, false)}
  </div>`;
}
function renderDialog() { $('dlg-t').textContent = t('dlg.title'); $('dlg-note').textContent = t('dlg.note'); $('dlg-x').textContent = t('dlg.close'); }
function fontOptions() {
  if (!$('t-font')) return;
  $('t-font').innerHTML = Object.keys(FONTS).map((id) => `<option value="${id}">${t('font.' + id)}</option>`).join('') +
    `<option value="user">${userFontName ? esc(t('font.userN', { n: userFontName })) : t('font.user')}</option>`;
}
function bgOptions() {
  if (!$('s-bg')) return;
  $('s-bg').innerHTML = `<option value="studio">${t('bg.studio')}</option>` + BACKGROUNDS.map((b) => `<option value="${b.id}">${t('bg.' + b.id)}</option>`).join('') +
    (userBg ? `<option value="user">${esc(t('bg.user', { n: userBg.name }))}</option>` : '');
}
function renderAll() {
  setLang(state.lang);
  document.title = t('app.title');
  renderHeader(); renderStage(); renderDialog();
  $('panel').innerHTML = simplePanel() + advancedPanel();
  $('panel').setAttribute('aria-label', t('mode.' + state.mode));
  bindHeader(); bindStage(); bindPanel();
  fontOptions(); bgOptions(); syncControls();
  if (built) { info(); section(); }
  textInfo(lastTl);
  $('dl').disabled = $('q-dl').disabled = !downloads;
  if (!downloads) $('dl').title = $('q-dl').title = t('hdr.dlOff');
}

// ---------- keeping the controls in step with the state
const lookHex = (L) => (L.color === 'custom' ? L.custom : (PALETTE.find((p) => p[0] === L.color) || PALETTE[8])[1]);
const same = (obj) => Object.entries(obj).every(([k, v]) => Math.abs(state.params[k] - v) < 1e-9);
const press = (sel, on) => $$(sel).forEach((b) => b.setAttribute('aria-pressed', String(on(b))));
function syncControls() {
  const p = state.params, tx = state.text, L = state.look;
  document.body.classList.toggle('simple', state.mode === 'simple');
  $('simple').hidden = state.mode !== 'simple'; $('advanced').hidden = state.mode !== 'advanced';
  press('.sg[data-mode]', (b) => b.dataset.mode === state.mode);
  press('[data-lang]', (b) => b.dataset.lang === state.lang);
  press('[data-view]', (b) => b.dataset.view === state.view);
  $('t-zones').setAttribute('aria-pressed', String(state.zones)); $('t-cut').setAttribute('aria-pressed', String(state.cut));
  $('preset').value = state.preset;
  // simple
  press('[data-qsize]', (b) => same(Q_SIZE.find((q) => q[0] === b.dataset.qsize)[1]));
  press('[data-qedge]', (b) => same(Q_EDGE.find((q) => q[0] === b.dataset.qedge)[1]));
  press('[data-qgrip]', (b) => (b.dataset.qgrip === 'none' ? !p.grip : !!p.grip && p.gripPattern === b.dataset.qgrip));
  press('[data-qfont]', (b) => Q_FONT.find((q) => q[0] === b.dataset.qfont)[1] === tx.font);
  press('[data-qpos]', (b) => b.dataset.qpos === tx.center);
  press('[data-qbg]', (b) => b.dataset.qbg === L.bg);
  // advanced
  for (const k of KEYS) { $('r-' + k).value = p[k]; $('n-' + k).value = p[k]; }
  $('c-overhang').checked = p.overhang < 89;
  $('c-grip').checked = !!p.grip;
  $('s-gpat').value = GRIPS.some((g) => g[0] === p.gripPattern) ? p.gripPattern : 'lines';
  $('r-gripSeed').disabled = $('n-gripSeed').disabled = p.gripPattern === 'lines';
  $('r-gripScale').min = $('n-gripScale').min = p.gripPattern === 'lines' ? 0.6 : 1.2;
  $('s-groove').value = p.groove === 'none' ? 'none' : 'groove';
  for (const el of $$('.tval')) if (el.value !== tx.value) el.value = tx.value;
  $('t-font').value = tx.font === 'user' && !userFontName ? 'serif-bi' : tx.font;
  $('t-pos').value = tx.center; $('t-auto').checked = tx.auto;
  for (const [k] of TSPEC) { $('tr-' + k).value = tx[k]; $('tn-' + k).value = tx[k]; }
  $('tr-size').disabled = $('tn-size').disabled = tx.auto;
  for (const [k] of LSPEC) { $('lr-' + k).value = L[k]; $('ln-' + k).value = L[k]; }
  $('s-fin').value = L.finish; $('s-bg').value = L.bg; $('bg-ctl').hidden = L.bg === 'studio';
  for (const el of $$('[data-custom]')) el.value = L.custom;
  press('[data-col]', (b) => b.dataset.col === L.color);
  for (const el of $$('[data-cust]')) el.classList.toggle('on', L.color === 'custom');
  const name = PALETTE.some((x) => x[0] === L.color) ? t('col.' + L.color) : t('look.customHex', { hex: L.custom.toUpperCase() });
  const fin = t('fin.' + L.finish);
  for (const el of $$('[data-cname]')) el.textContent = name + ' · ' + fin.charAt(0).toLowerCase() + fin.slice(1);
  const credit = BACKGROUNDS.some((b) => b.id === L.bg) ? t('bg.credit.' + L.bg) : '';
  for (const el of $$('[data-credit]')) { el.textContent = credit; el.hidden = !credit; }
}

// ---------- state changes
function setParam(k, v, full) {
  state.params = { ...state.params, [k]: v };
  state.preset = 'custom'; $('preset').value = 'custom';
  schedule(full ? 1 : 0.5);
}
function setParams(obj) { state.params = { ...state.params, ...obj }; state.preset = 'custom'; syncControls(); schedule(1); }
function setGrip(id) {
  if (id === 'none') { setParams({ grip: false }); return; }
  const gp = GRIPS.find((g) => g[0] === id) || GRIPS[0];
  setParams({ grip: true, gripPattern: gp[0], ...gp[1] });
}
function setText(patch) {
  state.text = { ...state.text, ...patch };
  // a new position: turn the board to that side, so it's clear where the text goes
  if (patch.center && (state.view === 'text' || (state.mode === 'simple' && state.text.value.trim()))) { state.view = 'text'; viewer?.setView('text'); }
  syncControls(); schedule(1);
}
let textEdited = false; // after typing, simple mode turns the board to show the text
function setColor(id) {
  const pal = PALETTE.find((x) => x[0] === id);
  const finish = pal[2] === 'clear' ? 'clear' : (state.look.finish === 'clear' ? 'satin' : state.look.finish);
  state.look = { ...state.look, color: id, finish }; syncControls(); viewer?.setLook(); save();
}
async function setBg(id) {
  const b = BACKGROUNDS.find((x) => x.id === id);
  state.look = { ...state.look, bg: id, ...(b ? { rot: b.rot } : {}) };
  syncControls(); save();
  await viewer?.setBackground(true);
}
function setMode(m) {
  state.mode = m === 'advanced' ? 'advanced' : 'simple';
  syncControls(); viewer?.setZones(state.zones); viewer?.setCut(state.cut);
  $('panel').scrollTop = 0; $('panel').setAttribute('aria-label', t('mode.' + state.mode));
  save();
}
const advanced = () => state.mode === 'advanced';

// ---------- events
function bindRow(ns, k, get, set) {
  const r = $(ns + 'r-' + k), n = $(ns + 'n-' + k);
  r.addEventListener('input', () => { n.value = r.value; set(+r.value, false); });
  r.addEventListener('change', () => set(+r.value, true));
  n.addEventListener('change', () => {
    let v = +n.value; if (!isFinite(v)) v = get();
    v = Math.min(+n.max, Math.max(+n.min, v)); n.value = v; r.value = v; set(v, true);
  });
}
function bindHeader() {
  $('preset').addEventListener('change', (e) => {
    const pr = PRESETS.find((x) => x[0] === e.target.value); if (!pr) return;
    state.params = { ...DEFAULTS, ...pr[1] }; state.preset = pr[0]; syncControls(); schedule(1);
  });
  $('copy').addEventListener('click', copyParams);
  $('dl').addEventListener('click', download);
  for (const b of $$('#hdr [data-lang]')) b.addEventListener('click', () => { if (state.lang !== b.dataset.lang) { state.lang = b.dataset.lang; renderAll(); save(); } });
}
function bindStage() {
  for (const b of $$('[data-view]')) b.addEventListener('click', () => { state.view = b.dataset.view; syncControls(); viewer?.setView(state.view); save(); });
  $('t-zones').addEventListener('click', () => { state.zones = !state.zones; viewer?.setZones(state.zones); syncControls(); save(); });
  $('t-cut').addEventListener('click', () => { state.cut = !state.cut; viewer?.setCut(state.cut); syncControls(); save(); });
}
let typing = 0;
function bindPanel() {
  for (const b of $$('[data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode));
  // simple
  for (const b of $$('[data-qsize]')) b.addEventListener('click', () => setParams(Q_SIZE.find((q) => q[0] === b.dataset.qsize)[1]));
  for (const b of $$('[data-qedge]')) b.addEventListener('click', () => setParams(Q_EDGE.find((q) => q[0] === b.dataset.qedge)[1]));
  for (const b of $$('[data-qgrip]')) b.addEventListener('click', () => setGrip(b.dataset.qgrip));
  for (const b of $$('[data-qfont]')) b.addEventListener('click', () => setText({ font: Q_FONT.find((q) => q[0] === b.dataset.qfont)[1] }));
  for (const b of $$('[data-qpos]')) b.addEventListener('click', () => setText({ center: b.dataset.qpos }));
  for (const b of $$('[data-qbg]')) b.addEventListener('click', () => setBg(b.dataset.qbg));
  $('q-dl').addEventListener('click', download);
  // text (both panels)
  for (const el of $$('.tval')) el.addEventListener('input', (e) => {
    state.text = { ...state.text, value: e.target.value }; textEdited = true;
    for (const o of $$('.tval')) if (o !== e.target) o.value = e.target.value;
    for (const i of $$('[data-tinfo]')) i.textContent = state.text.value.trim() ? t('txt.updating') : '';
    clearTimeout(typing); typing = setTimeout(() => schedule(1), 550);
  });
  $('t-font').addEventListener('change', (e) => {
    if (e.target.value === 'user' && !userFont) { $('t-font').value = state.text.font === 'user' ? 'serif-bi' : state.text.font; $('t-file').click(); return; }
    setText({ font: e.target.value });
  });
  $('t-up').addEventListener('click', () => $('t-file').click());
  $('t-file').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const data = await f.arrayBuffer(); await useFont(data, f.name); idbSet('font', { name: f.name, data }); toast(t('toast.fontOk')); }
    catch (err) { console.error(err); toast(err && err.message === 'lib' ? t('toast.fontLib') : t('toast.fontBad')); }
  });
  $('t-pos').addEventListener('change', (e) => setText({ center: e.target.value }));
  $('t-auto').addEventListener('change', (e) => setText({ auto: e.target.checked }));
  for (const [k] of TSPEC) bindRow('t', k, () => state.text[k], (v, full) => { state.text = { ...state.text, [k]: v }; if (full) schedule(1); });
  // shape and grip
  for (const k of KEYS) bindRow('', k, () => state.params[k], (v, full) => setParam(k, v, full));
  $('c-overhang').addEventListener('change', (e) => setParam('overhang', e.target.checked ? 45 : 90, true));
  $('c-grip').addEventListener('change', (e) => setParam('grip', e.target.checked, true));
  $('s-gpat').addEventListener('change', (e) => setGrip(e.target.value));
  $('s-groove').addEventListener('change', (e) => setParam('groove', e.target.value, true));
  // colour and background
  for (const b of $$('[data-col]')) b.addEventListener('click', () => setColor(b.dataset.col));
  for (const el of $$('[data-custom]')) {
    el.addEventListener('input', (e) => { state.look = { ...state.look, color: 'custom', custom: e.target.value }; syncControls(); viewer?.setLook(); });
    el.addEventListener('change', () => save());
  }
  $('s-fin').addEventListener('change', (e) => { state.look = { ...state.look, finish: e.target.value }; syncControls(); viewer?.setLook(); save(); });
  $('s-bg').addEventListener('change', (e) => setBg(e.target.value));
  $('bg-up').addEventListener('click', () => $('bg-file').click());
  $('bg-file').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 120 * 1024 * 1024) { toast(t('toast.bgBig')); return; }
    userBg = { name: f.name, type: f.type, data: await f.arrayBuffer() };
    state.look = { ...state.look, bg: 'user' }; bgOptions(); syncControls();
    if (viewer) { const ok = await viewer.setBackground(true); if (ok) idbSet('bg', userBg); }
    else { idbSet('bg', userBg); toast(t('toast.bgLater')); }
    save();
  });
  for (const [k] of LSPEC) bindRow('l', k, () => state.look[k], (v, full) => { state.look = { ...state.look, [k]: v }; viewer?.setBackground(); if (full) save(); });
  for (const d of $$('details[data-g]')) d.addEventListener('toggle', () => { openGroups[d.dataset.g] = d.open; });
}
let opentype = null;
async function useFont(data, name) {
  if (!opentype) { try { opentype = await import(OPENTYPE); } catch (e) { throw new Error('lib'); } }
  const parse = opentype.parse || (opentype.default && opentype.default.parse);
  const font = parse(data);
  if (!font || !font.unitsPerEm || !font.charToGlyph('a')) throw new Error('font');
  userFont = fontFromOpentype(font, name.replace(/\.(ttf|otf|woff)$/i, ''));
  userFontName = userFont.name;
  state.text = { ...state.text, font: 'user' };
  fontOptions(); syncControls(); schedule(1);
}

// ---------- text on the band: layout cached until the shape or the text change
const fontCache = {};
function currentFont() {
  const id = state.text.font;
  if (id === 'user') return userFont;
  return fontCache[id] || (fontCache[id] = fontFromData(FONTS[id] || FONTS['serif-bi']));
}
let tcache = { key: '', res: null };
function textLayout() {
  const tx = state.text, txt = tx.value.trim();
  if (!txt) return null;
  const font = currentFont();
  if (!font) return { pending: true };
  const p = { ...state.params }; for (const k of ['grip', 'gripPattern', 'gripAmp', 'gripScale', 'gripSeed']) delete p[k];
  const key = JSON.stringify([p, txt, tx.font, userFontName, tx.center, tx.auto ? 0 : tx.size, tx.tracking]);
  if (tcache.key === key) return tcache.res;
  const g = resolve(state.params), frame = bandFrame(g, 1600);
  const r = fitText(g, frame, font, txt, { center: tx.center, size: tx.auto ? 0 : tx.size, tracking: tx.tracking });
  const ok = r.polys.length > 0 && r.minMargin >= 0.3 && r.width <= 0.95 * frame.P;
  const res = { ...r, P: frame.P, ok, cap: ((font.cap || font.upm * 0.66) / font.upm) * r.size, field: ok ? textField(r.polys) : null };
  tcache = { key, res };
  return res;
}
const buildKey = () => JSON.stringify([state.params, state.text.value.trim() ? state.text : null, state.text.font === 'user' ? userFontName : '']);
function textInfo(tl) {
  const tx = state.text;
  for (const el of $$('[data-tinfo]')) {
    el.replaceChildren();
    if (!tx.value.trim() || !tl) continue;
    if (tl.pending) { el.textContent = t('txt.loadingFont'); continue; }
    el.append(t('txt.info', { s: num(tl.size), c: num(tl.cap), w: Math.round(tl.width), p: Math.round(tl.P) }));
    let warn = '';
    if (!tl.ok) warn = tl.width > 0.95 * tl.P ? t('txt.tooLong') : t('txt.outside');
    else if (!tl.fits) warn = tx.auto ? t('txt.minSize') : t('txt.tight');
    if (tl.missing && tl.missing.length) warn += (warn ? ' ' : '') + t('txt.missing', { c: tl.missing.join(' ') });
    if (warn) { const s = document.createElement('span'); s.className = 'w'; s.textContent = warn; el.append(document.createElement('br'), s); }
  }
  if (tl && !tl.pending && tx.auto) { $('tr-size').value = $('tn-size').value = Math.round(tl.size * 10) / 10; }
}

// ---------- build
let timer = 0, pendingQ = 0;
function schedule(q) {
  pendingQ = Math.max(pendingQ, q);
  clearTimeout(timer);
  timer = setTimeout(run, q >= 1 ? 10 : 25);
}
function run() {
  const q = pendingQ; pendingQ = 0;
  const heavy = q >= 1 && (state.text.value.trim() || (state.params.grip && state.params.gripPattern !== 'lines'));
  if (!heavy) { rebuild(q); save(); return; }
  $('busy').hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => { rebuild(q); $('busy').hidden = true; save(); }));
}
function rebuild(q) {
  const full = q >= 1;
  let params = full ? state.params : { ...state.params, grip: false }, xtra = {}, tl = null;
  if (full && state.text.value.trim()) {
    try { tl = textLayout(); } catch (e) { console.error(e); tl = null; }
    if (tl && tl.ok) {
      xtra = { text: { polys: tl.polys, field: tl.field } };
      params = { ...params, textDepth: state.text.depth, textSoftIn: state.text.soft, textSoftOut: 0.1 };
    }
  }
  let body;
  try { body = buildBodyMesh(params, q, xtra); }
  catch (e) { console.error(e); toast(t('toast.invalid')); return; }
  const key = buildKey();
  if (full) lastFull = { vert: body.positions, tri: body.indices, key, text: !!xtra.text };
  else if (lastFull && lastFull.key !== key) lastFull = null;
  built = { body, g: body.g, vol: body.volume, text: !!xtra.text };
  info(); section();
  if (full) { lastTl = tl; textInfo(tl); }
  viewer?.setModel(built, state);
  if (full && textEdited && built.text && state.mode === 'simple' && state.view !== 'text') { state.view = 'text'; syncControls(); viewer?.setView('text'); }
  if (full) textEdited = false;
}

function info() {
  const { body, g, vol } = built; const m = measure(body);
  const chips = [
    `<b>${num(m.size[0])} × ${num(m.size[1])} × ${num(m.size[2])}</b> mm`,
    `${t('chip.edges')} <b>${num(m.depthDeep)} / ${num(m.depthShallow)}</b> mm`,
    `${t('chip.pocket')} ${num(m.pocket[0])} × ${num(m.pocket[1])}`,
    t('chip.holes', { d: num(m.holeD), s: num(m.holeSpacing) }),
    t('chip.mass', { g: Math.round(vol / 1000 * 1.24) }),
  ];
  if (built.text) chips.push(t('chip.text'));
  $('chips').innerHTML = chips.map((c) => `<span class="chip">${c}</span>`).join('');
  $('warn').textContent = g.warnings.map((w) => { const [code, v] = w.split(':'); return t('warn.' + code, { v: v ? num(+v) : '' }); }).join(' · ');
  $('zones').innerHTML = textZones(g).map((z) => {
    const dims = z.face === 'band' ? `${num(z.length)} × ${num(z.hMin)}–${num(z.hMax)} mm` : `${num(z.x[1] - z.x[0])} × ${num(z.y[1] - z.y[0])} mm`;
    return `<li><span>${t('zone.' + z.id)}</span><b>${dims}</b></li>`;
  }).join('') || `<li>${t('zones.none')}</li>`;
}

// 2D cross-section at the centre (x = 0): always available, even without WebGL
function section() {
  const { g } = built, p = g.p, c = segCounts(1);
  const side = (D, s) => profile(g, g.floorT + D, c).map(([d, z]) => [s * (g.W / 2 - d), z]);
  const deep = side(p.edgeDeep + p.archDeep, 1), shal = side(p.edgeShallow + p.archShallow, -1);
  const back = [];
  if (p.groove !== 'none') {
    const r0 = g.r0, cb = g.cb, gd = g.grooveDepth, rb = Math.max(r0, r0 + cb - gd);
    back.push([-(r0 + cb), 0], [-rb, Math.min(cb, gd)], [-rb, gd], [rb, gd], [rb, Math.min(cb, gd)], [r0 + cb, 0]);
  }
  const pts = [...deep, ...shal.reverse(), ...back];
  const pad = 9, W = g.W, H = g.floorT + Math.max(p.edgeDeep, p.edgeShallow) + 2;
  const X = (y) => (W / 2 + y + pad).toFixed(2), Y = (z) => (H - z + pad * 0.6).toFixed(2); // seen from the +x end: deep side on the right
  const d = 'M' + pts.map(([y, z]) => `${X(y)} ${Y(z)}`).join('L') + 'Z';
  const yIn = W / 2 - g.wall - 3;
  const tick = (y, z) => `<line x1="${(+X(y) - 1.2).toFixed(2)}" y1="${Y(z)}" x2="${(+X(y) + 1.2).toFixed(2)}" y2="${Y(z)}" class="dl"/>`;
  const dim = (y, z0, z1, label, anchor) => `<line x1="${X(y)}" y1="${Y(z0)}" x2="${X(y)}" y2="${Y(z1)}" class="dl"/>${tick(y, z0)}${tick(y, z1)}<text x="${(+X(y) + (anchor === 'end' ? -1.8 : 1.8)).toFixed(2)}" y="${((+Y(z0) + +Y(z1)) / 2 + 1.2).toFixed(2)}" text-anchor="${anchor}" class="dt">${label}</text>`;
  const zDeep = g.floorT + p.edgeDeep + p.archDeep, zSh = g.floorT + p.edgeShallow + p.archShallow;
  $('sec').setAttribute('viewBox', `0 0 ${W + 2 * pad} ${H + pad * 1.4}`);
  $('sec').innerHTML = `<path d="${d}" class="sp"/>` +
    dim(yIn, g.floorT, zDeep, `${num(zDeep - g.floorT)} mm`, 'end') +
    dim(-yIn, g.floorT, zSh, `${num(zSh - g.floorT)} mm`, 'start') +
    `<text x="${X(0)}" y="${Y(-4.8)}" text-anchor="middle" class="dt mu">${t('sec.floor', { v: num(g.floorT) })}</text>`;
}

// ---------- persistence, actions
function save() { try { localStorage.setItem(LS, JSON.stringify(state)); } catch (e) { /* storage unavailable */ } }
let tt = 0;
function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), 2600); }
function diffParams() { const o = {}; for (const k of Object.keys(DEFAULTS)) if (state.params[k] !== DEFAULTS[k]) o[k] = state.params[k]; return o; }
async function copyParams() {
  const txt = JSON.stringify({ preset: state.preset, params: { ...DEFAULTS, ...state.params }, changed: diffParams(), text: state.text, look: state.look }, null, 1);
  try { await navigator.clipboard.writeText(txt); toast(t('toast.copied')); }
  catch (e) { $('dlg-txt').value = txt; $('dlg').classList.add('on'); $('dlg-txt').select(); }
}
$('dlg-x').addEventListener('click', () => $('dlg').classList.remove('on'));
async function download() {
  if (!downloads) return;
  if (!lastFull || lastFull.key !== buildKey()) rebuild(1);
  if (!lastFull) { toast(t('toast.notReady')); return; }
  const p = state.params, s = lastFull.text ? slug(state.text.value) : '';
  const name = `tacchetta-${p.edgeDeep}-${p.edgeShallow}`.replace(/\./g, '_') + (s ? '-' + s : '') + '.stl';
  try { await downloads.save({ filename: name, data: new Blob([toSTL(lastFull.vert, lastFull.tri, 'tacchetta')]) }); toast(t('toast.saved')); }
  catch (e) { toast(e && e.code === 'declined' ? t('toast.cancel') : t('toast.noDl')); }
}

const browserDownloads = {
  async save({ filename, data }) {
    const url = URL.createObjectURL(data), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
};

// ---------- 3D viewer (optional)
async function initViewer() {
  const stage = $('stage'), cv = $('cv');
  let THREE, OrbitControls, RoomEnvironment, toCreasedNormals;
  try {
    THREE = await import('three');
    [{ OrbitControls }, { RoomEnvironment }, { toCreasedNormals }] = await Promise.all([
      import('three/addons/controls/OrbitControls.js'), import('three/addons/environments/RoomEnvironment.js'), import('three/addons/utils/BufferGeometryUtils.js')]);
  } catch (e) { console.error(e); return fail('stage.noLib'); }
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); }
  catch (e) { return fail('stage.noGL'); }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const studioEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = studioEnv;
  scene.environmentIntensity = 0.75;
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 4000);
  const controls = new OrbitControls(camera, cv);
  controls.enableDamping = true; controls.minDistance = 90; controls.maxDistance = 900;
  // on touch screens a vertical swipe over the preview scrolls the page; sideways turns the board, two fingers zoom
  if (matchMedia('(pointer: coarse)').matches) cv.style.touchAction = 'pan-y';
  const sun = new THREE.DirectionalLight(0xffffff, 1.7);
  sun.position.set(-140, 300, 180); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -160, right: 160, top: 160, bottom: -160, near: 50, far: 900 });
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -0.0004;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(200, 80, -160); scene.add(fill);
  const under = new THREE.DirectionalLight(0xffffff, 0.9); under.position.set(-60, -300, 120); scene.add(under);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const pivot = new THREE.Group(); scene.add(pivot);
  const model = new THREE.Group(); pivot.add(model);
  const clipModel = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0), clipWorld = new THREE.Plane();
  const mat = new THREE.MeshPhysicalMaterial({ color: lookHex(state.look), roughness: 0.55, metalness: 0 });
  const cutMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f, side: THREE.BackSide });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.castShadow = true; mesh.receiveShadow = true;
  const cutMesh = new THREE.Mesh(mesh.geometry, cutMat); cutMesh.visible = false;
  model.add(mesh, cutMesh);
  const zoneGroup = new THREE.Group(); model.add(zoneGroup);
  const zoneMat = new THREE.MeshBasicMaterial({ color: 0x2f6bff, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  const cordMat = new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.85 });
  const cord = new THREE.Mesh(new THREE.BufferGeometry(), cordMat); cord.castShadow = true; model.add(cord);
  const resize = () => { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(stage);
  const VIEWS = {
    iso: { rot: [-Math.PI / 2, 0, 0], y: 0, cam: [-150, 165, 205], tgt: [0, 10, 0] },
    top: { rot: [-Math.PI / 2, 0, 0], y: 0, cam: [0, 330, 45], tgt: [0, 10, 0] },
    back: { rot: [-Math.PI / 2, 0, 0], y: 0, cam: [0, -300, 45], tgt: [0, 10, 0] },
    side: { rot: [-Math.PI / 2, 0, 0], y: 0, cam: [300, 18, 0.01], tgt: [0, 14, 0] },
    use20: { rot: [0, 0, Math.PI], y: 120, cam: [120, 175, 300], tgt: [0, 130, 0] },
    use15: { rot: [0, 0, 0], y: 120, cam: [120, 175, 300], tgt: [0, 130, 0] },
    // facing the side of the band that holds the text (the deep edge side faces -z once the board lies flat)
    text: { rot: [-Math.PI / 2, 0, 0], y: 0, get cam() { return { deep: [45, 72, -250], shallow: [-45, 72, 250], 'end+': [250, 72, 45], 'end-': [-250, 72, -45] }[state.text.center] || [45, 72, -250]; }, tgt: [0, 16, 0] },
  };
  let anim = null, cur = null;
  const buildZones = () => {
    for (const ch of [...zoneGroup.children]) { ch.geometry.dispose(); zoneGroup.remove(ch); }
    const { body, g } = cur;
    for (const z of textZones(g)) {
      if (z.face === 'back') {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(z.x[1] - z.x[0], z.y[1] - z.y[0]), zoneMat);
        m.position.set((z.x[0] + z.x[1]) / 2, (z.y[0] + z.y[1]) / 2, -0.3); m.rotation.x = Math.PI;
        zoneGroup.add(m);
      } else if (z.face === 'band') {
        const pos = [], idx = [], n = body.stations.length, Ro = g.Ro;
        body.stations.forEach((s, i) => {
          const ox = s.cx + (g.R + 0.35) * s.nx, oy = s.cy + (g.R + 0.35) * s.ny, top = g.floorT + body.depths[i] - Ro - 0.8;
          pos.push(ox, oy, z.z0, ox, oy, top);
          const a = 2 * i, b = 2 * ((i + 1) % n); idx.push(a, b, a + 1, a + 1, b, b + 1);
        });
        const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx);
        zoneGroup.add(new THREE.Mesh(sg, zoneMat));
      }
    }
    zoneGroup.visible = state.zones && advanced();
  };
  const buildCord = () => {
    const use = state.view === 'use20' || state.view === 'use15';
    cord.visible = use && !!cur; if (!cord.visible) return;
    const { g } = cur, p = g.p;
    const deepDown = state.view === 'use20', s = deepDown ? -1 : 1;
    const dTop = deepDown ? p.edgeShallow : p.edgeDeep;
    const r = p.cord / 2, F = g.floorT, hx = g.hx, Htop = F + dTop;
    const yc = s * (g.W / 2 - g.dci - g.Ri * 0.3), zc = Htop + r * 0.85;
    const zb = p.groove === 'none' ? -r * 0.9 : g.grooveDepth - r;
    const up = s * 260;
    const strand = (sx) => [
      [sx * 0.05, up, zc + 4], [sx * 0.5, up * 0.5, zc + 2], [sx * 0.96, yc + s * 10, zc + 0.8], [sx, yc, zc],
      [sx, yc * 0.6, F + Math.min(11, dTop * 0.6)], [sx, yc * 0.18, F + r + 1], [sx, 0, F + r * 0.1], [sx, 0, F * 0.45],
      [sx - Math.sign(sx) * r * 0.35, 0, zb + r * 0.7], [sx - Math.sign(sx) * r * 1.5, 0, zb],
    ];
    const pts = [...strand(hx), [0, 0, zb], ...strand(-hx).reverse()];
    const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)), false, 'centripetal');
    cord.geometry.dispose(); cord.geometry = new THREE.TubeGeometry(curve, 420, r, 12, false);
  };

  // filament look
  const white = new THREE.Color(1, 1, 1);
  // sparkle: a few tiny flakes (0.25 mm) tilted at random; each one flashes only when it mirrors the main light into
  // the camera, so the glints come and go as the board turns, as in shimmery filaments. The mesh has no UVs: the flakes
  // come from a hash of the position in model space (millimetres).
  const sparkleU = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.sparkle = sparkleU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpPos = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSpPos; uniform float sparkle;
      vec3 spHash3(vec3 p) { p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yxz + 19.19); return fract((p.xxy + p.yxx) * p.zyx); }`)
      .replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0
      if (sparkle > 0.0) {
        vec3 cell = floor(vSpPos * 4.0);
        if (spHash3(cell).x < 0.07) {
          vec3 fn = normalize(normal + (spHash3(cell + 7.31) - 0.5) * 1.1);
          vec3 hv = normalize(directionalLights[0].direction + geometryViewDir);
          outgoingLight += directionalLights[0].color * pow(max(dot(fn, hv), 0.0), 140.0) * 1.6 * sparkle;
        }
      }
      #endif
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'sparkle-v2';
  const setLook = () => {
    const L = state.look, c = new THREE.Color(lookHex(L)), f = L.finish, pal = PALETTE.find((x) => x[0] === L.color);
    sparkleU.value = pal && pal[3] === 'sparkle' ? 1 : 0;
    mat.roughness = { matte: 0.82, satin: 0.55, gloss: 0.22, silk: 0.3, clear: 0.3 }[f] ?? 0.55;
    mat.metalness = f === 'silk' ? 0.35 : 0;
    mat.clearcoat = f === 'gloss' ? 0.8 : 0; mat.clearcoatRoughness = 0.12;
    mat.sheen = f === 'silk' ? 0.5 : 0; mat.sheenRoughness = 0.4; mat.sheenColor.copy(c);
    if (f === 'clear') {
      // printed PETG is never glass-clear: layer lines and the gaps between extrusions scatter the light, so it comes out
      // milky and frosted, see-through only where it's thin; coloured ones turn deep like bottle glass where it's thick
      const light = c.getHSL({}).l > 0.8;
      mat.transmission = light ? 0.8 : 0.7; mat.thickness = 8; mat.ior = 1.57;
      mat.roughness = light ? 0.45 : 0.32;
      mat.clearcoat = 0.3; mat.clearcoatRoughness = 0.25; // the outer skin of a PETG print is glossy
      mat.color.copy(c).lerp(white, light ? 0.2 : 0.06);
      mat.attenuationColor.copy(c); mat.attenuationDistance = light ? 35 : 22;
    } else { mat.transmission = 0; mat.color.copy(c); mat.attenuationDistance = Infinity; }
    mat.needsUpdate = true;
  };

  // backgrounds: studio colour, panorama (HDR, EXR or 2:1 image) or a flat photo behind the canvas.
  // The panorama is drawn by a full-screen quad with its own, wider field of view: through the model's 30° lens the scene
  // would look magnified. It is an ordinary opaque mesh, so translucent filaments still see it through themselves.
  const bgMat = new THREE.ShaderMaterial({
    name: 'WideBackground',
    uniforms: THREE.UniformsUtils.merge([THREE.ShaderLib.backgroundCube.uniforms, { camRot: { value: new THREE.Matrix3() }, tanHalf: { value: new THREE.Vector2(1, 1) } }]),
    vertexShader: `uniform mat3 camRot; uniform vec2 tanHalf; varying vec3 vWorldDirection;
      void main() { vWorldDirection = camRot * vec3(position.x * tanHalf.x, position.y * tanHalf.y, -1.0); gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: THREE.ShaderLib.backgroundCube.fragmentShader,
    depthTest: false, depthWrite: false, fog: false,
  });
  Object.defineProperty(bgMat, 'envMap', { get() { return this.uniforms.envMap.value; } }); // lets three pick the CUBE_UV shader variant
  bgMat.uniforms.flipEnvMap.value = 1;
  const bgQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
  bgQuad.frustumCulled = false; bgQuad.renderOrder = -1e9; bgQuad.visible = false; scene.add(bgQuad);
  const m4 = new THREE.Matrix4(), eNeg = new THREE.Euler(), euler = new THREE.Euler(), sunHome = sun.position.clone();
  let bgPm = null; // PMREM of the panorama: sharp at blur 0, blurred like three's own backgrounds above it
  let bgTex = null, envTex = null, light = null, bgKind = 'studio', bgSrc = null, flatUrl = '';
  const stageColor = () => new THREE.Color(getComputedStyle(stage).backgroundColor);
  // direction of the brightest light in an uploaded HDR (coarse grid, weighted by solid angle), three.js equirect convention
  const brightest = (d, topFirst) => {
    const W = d.width, H = d.height, ch = d.data.length / (W * H), half = d.type === THREE.HalfFloatType, rd = THREE.DataUtils.fromHalfFloat;
    if (ch < 3) return null;
    const v = (i) => (half ? rd(d.data[i]) : d.data[i]);
    const gw = 128, gh = 64, sx = W / gw, sy = H / gh;
    let best = -1, bx = 0, by = 0;
    for (let gy = 2; gy < gh / 2; gy++) for (let gx = 0; gx < gw; gx++) { // upper hemisphere only
      const y = Math.floor((gy + 0.5) * sy), rowi = topFirst ? y : H - 1 - y, x = Math.floor((gx + 0.5) * sx), i = (rowi * W + x) * ch;
      const lum = 0.2126 * v(i) + 0.7152 * v(i + 1) + 0.0722 * v(i + 2), el = (0.5 - (gy + 0.5) / gh) * Math.PI, sc = lum * Math.cos(el);
      if (sc > best) { best = sc; bx = gx; by = gy; }
    }
    if (!(best > 0)) return null;
    const th = (0.5 - (by + 0.5) / gh) * Math.PI, ph = ((bx + 0.5) / gw - 0.5) * 2 * Math.PI;
    return [Math.cos(th) * Math.cos(ph), Math.sin(th), Math.cos(th) * Math.sin(ph)];
  };
  const texFrom = async (src) => {
    const ext = (src.name.split('.').pop() || '').toLowerCase();
    if (ext === 'hdr' || ext === 'exr') {
      const mod = ext === 'hdr' ? await import('three/addons/loaders/RGBELoader.js') : await import('three/addons/loaders/EXRLoader.js');
      const loader = ext === 'hdr' ? new mod.RGBELoader() : new mod.EXRLoader();
      loader.setDataType(THREE.HalfFloatType);
      const d = loader.parse(src.data);
      if (!d || !d.data) throw new Error('parse');
      const tex = new THREE.DataTexture(d.data, d.width, d.height, d.format ?? THREE.RGBAFormat, d.type);
      tex.colorSpace = THREE.LinearSRGBColorSpace; tex.flipY = ext === 'hdr';
      tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      tex.mapping = THREE.EquirectangularReflectionMapping; tex.needsUpdate = true;
      return { kind: 'equirect', tex, sun: brightest(d, ext === 'hdr'), sunE: 0.9, coherence: 0.5 };
    }
    const blob = new Blob([src.data], { type: src.type || 'image/jpeg' }), url = URL.createObjectURL(blob);
    const img = new Image(); img.src = url; await img.decode();
    if (Math.abs(img.naturalWidth / img.naturalHeight - 2) > 0.1) return { kind: 'flat', url };
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace; tex.mapping = THREE.EquirectangularReflectionMapping; tex.needsUpdate = true;
    return { kind: 'equirect', tex, url, sunE: 0.9, coherence: 0.5 };
  };
  const applyBg = () => {
    const L = state.look, bgimg = $('bgimg');
    const use = state.view === 'use20' || state.view === 'use15';
    bgQuad.visible = false; sun.color.set(0xffffff); sun.shadow.radius = 5;
    if (bgKind === 'equirect' && bgTex) {
      scene.background = null; scene.environment = envTex || bgTex; scene.environmentIntensity = L.bright;
      euler.set(0, (L.rot * Math.PI) / 180, 0);
      scene.environmentRotation.copy(euler);
      if (!bgPm) { bgPm = pmrem.fromEquirectangular(bgTex); bgMat.uniforms.envMap.value = bgPm.texture; bgMat.toneMapped = bgTex.colorSpace !== THREE.SRGBColorSpace; bgMat.needsUpdate = true; }
      // views that look straight up or down see the poles of the panorama, its least detailed part: blur them a little more
      bgMat.uniforms.backgroundBlurriness.value = state.view === 'top' || state.view === 'back' ? Math.max(L.blur, 0.3) : L.blur;
      bgMat.uniforms.backgroundIntensity.value = L.bright;
      eNeg.set(-euler.x, -euler.y, -euler.z); bgMat.uniforms.backgroundRotation.value.setFromMatrix4(m4.makeRotationFromEuler(eNeg));
      bgQuad.visible = true;
      // the shadow comes from the panorama's main light, turned with it; a single sun casts a crisper shadow than many lamps
      if (light && light.sun) sun.position.set(...light.sun).applyEuler(euler).multiplyScalar(380); else sun.position.copy(sunHome);
      if (light && light.sunColor) sun.color.setRGB(...light.sunColor, THREE.LinearSRGBColorSpace);
      sun.intensity = (light ? light.sunE : 0.9) * L.bright;
      sun.shadow.radius = light && light.coherence > 0.9 ? 2 : 6;
      fill.intensity = 0; under.intensity = 0.15 * L.bright; ground.material.opacity = 0.3;
      bgimg.hidden = true;
    } else if (bgKind === 'flat') {
      scene.background = null; scene.environment = studioEnv; scene.environmentIntensity = 0.75 * L.bright;
      sun.position.copy(sunHome); sun.intensity = 1.5; fill.intensity = 0.3; under.intensity = 0.8; ground.material.opacity = 0.22;
      bgimg.hidden = false; bgimg.style.backgroundImage = `url("${flatUrl}")`;
      bgimg.style.setProperty('--bb', (L.blur * 24).toFixed(1) + 'px'); bgimg.style.setProperty('--br', L.bright.toFixed(2));
    } else {
      scene.background = stageColor(); scene.environment = studioEnv; scene.environmentIntensity = 0.75;
      sun.position.copy(sunHome); sun.intensity = 1.7; fill.intensity = 0.35; under.intensity = 0.9; ground.material.opacity = 0.16;
      bgimg.hidden = true;
    }
    ground.visible = bgKind === 'studio' || !use;
  };
  const setBackground = async (changed) => {
    const want = state.look.bg;
    if (!changed || want === bgSrc) { applyBg(); return true; }
    const builtin = BACKGROUNDS.find((b) => b.id === want);
    const src = want === 'user' ? userBg : null;
    if (want === 'studio' || (!src && !builtin)) { bgKind = 'studio'; bgSrc = 'studio'; applyBg(); return want === 'studio'; }
    $('busy').hidden = false;
    try {
      const r = builtin ? await loadPanorama(THREE, builtin) : await texFrom(src);
      if (state.look.bg !== want) return false; // changed meanwhile
      if (envTex) envTex.dispose();
      if (bgTex) bgTex.dispose();
      if (bgPm) { bgPm.dispose(); bgPm = null; }
      if (flatUrl) URL.revokeObjectURL(flatUrl);
      bgTex = r.tex || null; envTex = r.env || null; light = { sun: r.sun, sunColor: r.sunColor, sunE: r.sunE ?? 0.9, coherence: r.coherence ?? 0.5 };
      flatUrl = r.kind === 'flat' ? r.url : ''; bgKind = r.kind; bgSrc = want;
      applyBg(); return true;
    } catch (e) {
      console.error(e); toast(t('toast.bgBad'));
      state.look = { ...state.look, bg: 'studio' }; bgKind = 'studio'; bgSrc = 'studio'; syncControls(); applyBg(); return false;
    } finally { $('busy').hidden = true; }
  };
  const recolor = () => { if (bgKind === 'studio') applyBg(); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);
  new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });

  const la = $('lbl-a'), lb = $('lbl-b'), v3 = new THREE.Vector3();
  const place = (el, x, y, z) => {
    v3.set(x, y, z).applyMatrix4(model.matrixWorld).project(camera);
    if (v3.z > 1 || state.view === 'back' || state.view === 'text') { el.style.display = 'none'; return; } // the text view looks at the band, where the labels would cover it
    el.style.display = 'block';
    el.style.transform = `translate(${(v3.x * 0.5 + 0.5) * stage.clientWidth}px, ${(-v3.y * 0.5 + 0.5) * stage.clientHeight}px) translate(-50%,-50%)`;
  };
  const loop = (now) => {
    requestAnimationFrame(loop);
    if (anim) {
      const k = Math.min(1, (now - anim.t0) / 480), e = 1 - Math.pow(1 - k, 3);
      camera.position.lerpVectors(anim.p0, anim.to, e); controls.target.lerpVectors(anim.q0, anim.tt, e);
      if (k >= 1) anim = null;
    }
    controls.update();
    model.updateMatrixWorld(true);
    if (bgQuad.visible) {
      camera.updateMatrixWorld();
      bgMat.uniforms.camRot.value.setFromMatrix4(camera.matrixWorld);
      const tn = Math.tan(THREE.MathUtils.degToRad(state.look.fov) / 2);
      bgMat.uniforms.tanHalf.value.set(tn * camera.aspect, tn);
    }
    clipWorld.copy(clipModel).applyMatrix4(model.matrixWorld);
    if (cur) {
      const { g } = cur, p = g.p, yIn = g.W / 2 - g.dci;
      la.textContent = `${num(p.edgeDeep + p.archDeep)} mm`; lb.textContent = `${num(p.edgeShallow + p.archShallow)} mm`;
      place(la, 0, yIn, g.floorT + p.edgeDeep + p.archDeep + 5);
      place(lb, 0, -yIn, g.floorT + p.edgeShallow + p.archShallow + 5);
    }
    renderer.render(scene, camera);
  };
  viewer = {
    setModel(b) {
      cur = b;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(b.body.positions, 3));
      geo.setIndex(new THREE.BufferAttribute(b.body.indices, 1));
      const sm = toCreasedNormals(geo, THREE.MathUtils.degToRad(30)); geo.dispose();
      mesh.geometry.dispose(); mesh.geometry = sm; cutMesh.geometry = sm;
      buildZones(); buildCord();
    },
    setView(name, instant) {
      const v = VIEWS[name] || VIEWS.iso;
      pivot.rotation.set(...v.rot); pivot.position.y = v.y;
      const to = new THREE.Vector3(...v.cam), tt2 = new THREE.Vector3(...v.tgt);
      if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) { camera.position.copy(to); controls.target.copy(tt2); anim = null; }
      else anim = { t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), to, tt: tt2 };
      buildCord(); applyBg();
    },
    setLook,
    setBackground,
    setZones(on) { zoneGroup.visible = on && advanced(); },
    setCut(on) {
      const planes = on && advanced() ? [clipWorld] : [];
      mat.clippingPlanes = planes; cutMat.clippingPlanes = planes; cordMat.clippingPlanes = planes; zoneMat.clippingPlanes = planes;
      cutMesh.visible = planes.length > 0; mat.needsUpdate = cutMat.needsUpdate = cordMat.needsUpdate = zoneMat.needsUpdate = true;
    },
  };
  resize();
  setLook();
  viewer.setView(state.view, true); viewer.setCut(state.cut);
  if (built) viewer.setModel(built);
  await setBackground(true);
  statusKey = ''; $('status').style.display = 'none';
  requestAnimationFrame(loop);
}
function fail(key) { viewerFailed = true; statusKey = key; $('status').textContent = t(key); $('status').classList.add('off'); $('views').hidden = $('tools').hidden = true; }

// ---------- start
async function start(data) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { saved = null; }
  const src = (data && data.params) ? data : saved;
  if (src && src.params) {
    state = { ...state, ...src, params: { ...DEFAULTS, ...src.params }, text: { ...TDEF, ...(src.text || {}) }, look: { ...LDEF, ...(src.look || {}) } };
    if (typeof src.color === 'number' && !src.look) state.look.color = ['antracite', 'bianco', 'arancione', 'azzurro', 'bianco', 'turchese'][src.color] || LDEF.color;
    delete state.color;
    if (!src.mode) state.mode = 'advanced'; // people who already used the full configurator keep it
  }
  if (!src || !src.lang) state.lang = guessLang();
  if (!PALETTE.some((p) => p[0] === state.look.color) && state.look.color !== 'custom') state.look.color = LDEF.color;
  if (!FINISHES.includes(state.look.finish)) state.look.finish = 'satin';
  userBg = await idbGet('bg');
  if (state.look.bg !== 'studio' && !(state.look.bg === 'user' && userBg) && !BACKGROUNDS.some((b) => b.id === state.look.bg)) state.look.bg = LDEF.bg;
  renderAll();
  window.claude?.hot?.snapshot?.(() => state);
  const storedFont = state.text.font === 'user' ? idbGet('font') : null;
  pendingQ = 1; run();
  initViewer();
  if (storedFont) {
    const f = await storedFont;
    if (f && f.data) { try { await useFont(f.data, f.name); } catch (e) { console.error(e); setText({ font: 'serif-bi' }); toast(t('toast.fontFail')); } }
    else setText({ font: 'serif-bi' });
  }
  try { downloads = await window.claude?.use?.('downloads'); } catch (e) { downloads = null; }
  if (!downloads && !window.claude) downloads = browserDownloads; // outside Claude (e.g. GitHub Pages): a normal browser download
  $('dl').disabled = $('q-dl').disabled = !downloads;
  if (!downloads) $('dl').title = $('q-dl').title = t('hdr.dlOff');
}
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
