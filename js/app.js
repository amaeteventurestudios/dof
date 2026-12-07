import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SENSORS, STOPS, sensorOf, compute, fmtDist, fmtN, cocFor, dof as dofCalc } from './optics.js';
import { buildSet, buildHelpers } from './scene.js';
import { LensDOF } from './dof.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const STILL = params.has('still');
const touch = matchMedia('(pointer:coarse)').matches;
const LITE = params.has('lite') || touch;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------- state ----------------
const PRESETS = [
  { name: 'Portrait', sub: '85 mm · f/1.8', s: { sensor: 'ff', f: 85, N: 1.8, subject: 2.6, kind: 'person', look: 'dusk', bg: 25 } },
  { name: 'Headshot', sub: '135 mm · f/2', s: { sensor: 'ff', f: 135, N: 2, subject: 2.2, kind: 'person', look: 'dusk', bg: 30 } },
  { name: 'Street', sub: '35 mm · f/8', s: { sensor: 'ff', f: 35, N: 8, subject: 4, kind: 'person', look: 'day', bg: 30 } },
  { name: 'Landscape', sub: '24 mm · f/11 · hyperfocal', s: { sensor: 'ff', f: 24, N: 11, subject: 9, kind: 'person', look: 'day', hyper: true, bg: 60 } },
  { name: 'Phone', sub: '24 mm equiv · f/1.8', s: { sensor: 'phone', f: 6.9, N: 1.8, subject: 1.6, kind: 'person', look: 'dusk', bg: 20 } },
  { name: 'Pet', sub: 'APS-C · 56 mm · f/1.4', s: { sensor: 'apsc', f: 56, N: 1.4, subject: 2.2, kind: 'dog', look: 'dusk', bg: 15 } },
  { name: 'Wildlife', sub: '600 mm · f/4', s: { sensor: 'ff', f: 600, N: 4, subject: 22, kind: 'dog', look: 'day', bg: 70 } },
  { name: 'Close-up', sub: '100 mm · f/2.8', s: { sensor: 'ff', f: 100, N: 2.8, subject: 1.1, kind: 'flower', look: 'dusk', bg: 8 } },
  { name: 'Cinema', sub: 'Super 35 · 50 mm · f/2.8', s: { sensor: 's35', f: 50, N: 2.8, subject: 3, kind: 'person', look: 'dusk', bg: 20 } },
  { name: 'Medium format', sub: '110 mm · f/2', s: { sensor: 'mf', f: 110, N: 2, subject: 3, kind: 'person', look: 'dusk', bg: 20 } },
];

const st = {
  sensor: 'ff', f: 85, N: 1.8, subject: 2.6, focus: 2.6, link: true, kind: 'person', look: 'dusk',
  blades: 0, peak: false, coc: 'standard', units: 'imperial', big: touch ? 'lens' : 'set', bg: 25,
};
// restore from the link
try {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.has('f')) {
    for (const k of ['f', 'N', 'subject', 'focus', 'bg']) if (h.has(k)) st[k] = +h.get(k);
    for (const k of ['sensor', 'kind', 'look', 'coc', 'units']) if (h.has(k)) st[k] = h.get(k);
    if (h.has('blades')) st.blades = +h.get('blades');
    st.link = h.get('link') !== '0';
  } else if (localStorage.getItem('dof.units')) st.units = localStorage.getItem('dof.units');
} catch { /* ignore */ }

// shown values ease toward st, so every change animates
const cur = { f: st.f, N: st.N, subject: st.subject, focus: st.focus, bg: st.bg, sw: sensorOf(st.sensor).w, sh: sensorOf(st.sensor).h };

// ---------------- renderer and scene ----------------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LITE, powerPreference: 'high-performance', preserveDrawingBuffer: STILL });
const DPR = Math.min(devicePixelRatio || 1, LITE ? 1.5 : 2);
renderer.setPixelRatio(DPR);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;

const scene = new THREE.Scene();
const W = buildSet(scene);
W.onPhoto = () => { dirty.lens = true; };
const H = buildHelpers(scene);
W.setLook(st.look);
W.setSubject(st.kind, W.onPhoto);
if (st.units === 'imperial') W.setMarkerUnits('imperial');

const lensCam = new THREE.PerspectiveCamera(30, 1.5, 0.03, 1400);
lensCam.layers.set(0); lensCam.layers.enable(2); // the lens sees the same street and photos as the set view
const setCam = new THREE.PerspectiveCamera(42, 1, 0.05, 2400);
setCam.layers.enable(1); setCam.layers.enable(2);
const controls = new OrbitControls(setCam, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 0.6; controls.maxDistance = 900;
controls.enablePan = false;
const dofFx = new LensDOF(renderer, { lite: LITE });

// ---------------- layout ----------------
const stage = $('stage');
let SW = 1, SH = 1, PHONE = false;
const rects = { set: { x: 0, y: 0, w: 1, h: 1 }, lens: { x: 0, y: 0, w: 1, h: 1 } };
function layout() {
  SW = stage.clientWidth; SH = stage.clientHeight;
  renderer.setSize(SW, SH, false);
  const sen = sensorOf(st.sensor);
  const asp = sen.w / sen.h;
  const ruler = 4;
  const phone = SW < 560;
  // the big view fills the stage; the small one sits bottom-right above the ruler
  const full = { x: 0, y: 0, w: SW, h: SH };
  // big lens view keeps the sensor's shape, fitted above the ruler
  const avH = SH - ruler - (phone ? 50 : 76), avW = SW - (phone ? 12 : 40);
  let lw = Math.min(avW, avH * asp), lh = lw / asp;
  const bigLens = { x: (SW - lw) / 2, y: (phone ? 44 : 64) + (avH - lh) / 2, w: lw, h: lh };
  if (phone) { // one view at a time on phones
    if (st.big === 'lens') { rects.lens = bigLens; rects.set = { x: 0, y: 0, w: 0, h: 0 }; rects.setBig = false; }
    else { rects.set = full; rects.lens = { x: -9, y: -9, w: 1, h: 1 }; rects.setBig = true; }
  }
  const iw = Math.round(Math.min(phone ? SW * 0.42 : SW * 0.3, 420)), ih = Math.round(iw / asp);
  const inset = { x: SW - iw - (phone ? 8 : 16), y: SH - ruler - ih - (phone ? 6 : 12), w: iw, h: ih };
  if (!phone) {
    if (st.big === 'lens') { rects.lens = bigLens; rects.set = inset; rects.setBig = false; }
    else { rects.set = full; rects.lens = inset; rects.setBig = true; }
  }
  PHONE = phone;
  const lf = $('lensframe');
  Object.assign(lf.style, { left: rects.lens.x + 'px', top: rects.lens.y + 'px', width: rects.lens.w + 'px', height: rects.lens.h + 'px' });
  lf.classList.toggle('big', st.big === 'lens');
  setCam.aspect = rects.set.w / rects.set.h; setCam.updateProjectionMatrix();
  dofFx.setSize(rects.lens.w * DPR, rects.lens.h * DPR);
  lf.style.display = PHONE && st.big !== 'lens' ? 'none' : '';
  $('swap').style.display = PHONE ? 'none' : '';
  for (const b of $('views').children) b.classList.toggle('on', b.dataset.v === st.big);
  $('vtHint').textContent = st.big === 'lens' ? 'Tap anything to focus on it.' : 'Drag the subject to move it. The green slice is what looks sharp.';
  dirty.lens = true;
}

// ---------------- camera rig ----------------
function rig() {
  const sen = { w: cur.sw, h: cur.sh };
  const eye = W.subject.userData.eye;
  lensCam.position.set(0, eye, 0);
  lensCam.rotation.set(0, st.yaw || 0, 0);
  const v = cur.f * cur.focus * 1000 / Math.max(cur.focus * 1000 - cur.f, 1e-3);
  lensCam.fov = 2 * Math.atan(sen.h / (2 * v)) * 180 / Math.PI;
  lensCam.aspect = sen.w / sen.h;
  lensCam.near = Math.max(0.02, Math.min(0.15, cur.subject * 0.2));
  lensCam.updateProjectionMatrix();
  W.subjectHolder.position.set(0, 0, -cur.subject);
  W.subjectHolder.rotation.y = 0;
  // the photo backdrop closes the street at the background distance. Its natural size is a 60 degree view at that
  // distance and its horizon sits at the camera's eye level, so its ground meets the street's (the part below the
  // street's ground line is hidden by the paving, from both cameras). Grown, horizon kept, if the lens sees more.
  const bd = W.backdrop, asp = bd.userData.asp || 1.5, hz = bd.userData.hz ?? 0.5, D = Math.max(cur.bg, cur.subject + 0.3);
  const fw = sen.w * D / v, fh = sen.h * D / v;
  let bw = Math.max(1.15 * D, fw * 1.1), bh = bw / asp;
  const need = Math.max(fh * 0.55 / hz, fh * 0.55 / (1 - hz)); // half the frame height, above and below the horizon
  if (bh < need) { bh = need; bw = bh * asp; }
  bd.scale.set(bw, bh, 1); bd.position.set(0, eye + (hz - 0.5) * bh, -D);
  // light follows the subject
  const sub = W.subjectHolder.position;
  if (W.look === 'day') W.sun.position.set(sub.x - 9, 16, sub.z + 8); else W.sun.position.set(sub.x + 6, 7, sub.z - 26);
  W.sun.target.position.copy(sub); W.sun.target.updateMatrixWorld();
  W.key.position.set(1.6, eye + 1.4, 1.2); W.key.target.position.set(0, eye * 0.8, sub.z); W.key.target.updateMatrixWorld();
  // helpers
  H.userData.cam.position.set(0, eye, 0.04);
  H.userData.setLens(cur.f, eye);
  const N = cur.N, c = cocFor({ w: cur.sw, h: cur.sh }, st.coc);
  const d = dofCalc({ f: cur.f, N, s: cur.focus, c });
  const hw = sen.w / 2 / v, hh = sen.h / 2 / v;
  H.userData.update({ near: d.near, far: d.far, focus: cur.focus, subject: cur.subject, hw, hh, camY: eye, hyper: d.hyper });
  return d;
}

// ---------------- set camera framing ----------------
let frameTarget = new THREE.Vector3(), userOrbitAt = 0;
function autoFrame(instant = false, resetDir = false) {
  const R = compute({ ...st });
  const eye = W.subject.userData.eye;
  const reach = Math.min(Math.max(st.subject * 1.25, isFinite(R.far) ? Math.min(R.far, st.subject * 2.5) : st.subject * 2.2), 160);
  const span = Math.max(reach, 2.2);
  const tgt = new THREE.Vector3(0.4, Math.min(eye * 0.5, 1), -span * 0.55);
  const radius = span * 1.6 + 6;
  const dir = instant || resetDir || !frameTarget.lengthSq() ? (span > 12 ? new THREE.Vector3(-0.16, 0.74, 0.65) : new THREE.Vector3(-0.42, 0.6, 0.68)).normalize() : setCam.position.clone().sub(controls.target).normalize();
  frameAnim = { from: instant ? tgt.clone() : controls.target.clone(), to: tgt, r0: instant ? radius : setCam.position.distanceTo(controls.target), r1: radius, dir, t: instant ? 0.999 : 0 };
  frameTarget = tgt;
}
let frameAnim = null;
function stepFrame(dt) {
  if (!frameAnim) return false;
  const a = frameAnim;
  a.t = Math.min(1, a.t + dt / 0.9);
  const e = 1 - Math.pow(1 - a.t, 3);
  controls.target.lerpVectors(a.from, a.to, e);
  setCam.position.copy(controls.target).addScaledVector(a.dir, a.r0 + (a.r1 - a.r0) * e);
  if (a.t >= 1) frameAnim = null;
  return true;
}
controls.addEventListener('start', () => { userOrbitAt = performance.now(); frameAnim = null; });

// ---------------- UI ----------------
const fmt = (m, o) => fmtDist(m, st.units, o);
const logMap = (v, a, b) => Math.log(v / a) / Math.log(b / a);
const logUn = (t, a, b) => a * Math.pow(b / a, t);
const F_MIN = 4, F_MAX = 800, D_MIN = 0.2, D_MAX = 300;
const DETENTS = [8, 10, 12, 14, 16, 18, 20, 24, 28, 35, 40, 50, 56, 70, 85, 100, 105, 135, 150, 200, 300, 400, 500, 600, 800];

function setRange(el, t) { el.value = Math.round(t * 1000); el.style.setProperty('--p', (t * 100).toFixed(1) + '%'); }
const rF = $('rF'), rN = $('rN'), rS = $('rS'), rD = $('rD'), rB = $('rB');
rN.max = STOPS.length - 1;
rF.addEventListener('input', () => {
  let f = logUn(rF.value / 1000, F_MIN, F_MAX);
  for (const d of DETENTS) if (Math.abs(Math.log(f / d)) < 0.025) f = d;
  if (st.sensor === 'phone') f = Math.round(f * 10) / 10; else f = f < 20 ? Math.round(f * 10) / 10 : Math.round(f);
  st.f = f; changed();
});
rN.addEventListener('input', () => { st.N = STOPS[+rN.value]; changed(); });
rS.addEventListener('input', () => { st.focus = round2(logUn(rS.value / 1000, D_MIN, D_MAX)); if (st.link) st.subject = st.focus; changed(); });
rB.addEventListener('input', () => { st.bg = round2(logUn(rB.value / 1000, 1, D_MAX)); changed(); });
rD.addEventListener('input', () => { st.subject = round2(logUn(rD.value / 1000, D_MIN, D_MAX)); if (st.link) st.focus = st.subject; changed(); });
function round2(v) { return v < 10 ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10; }

$('lockBtn').addEventListener('click', () => { st.link = !st.link; if (st.link) st.focus = st.subject; changed(); });

// sensors
const sensBox = $('sensors');
for (const s of SENSORS) {
  const b = document.createElement('button'); b.className = 'sen'; b.dataset.id = s.id;
  const k = Math.min(1, 28 / Math.max(SENSORS.find(x => x.id === 'mf').w, 1));
  const scale = s.id === 'lf' ? k / 3 : k; // large format drawn three times smaller
  b.innerHTML = `<div class="box"><i style="width:${Math.max(6, s.w * scale * 1.6)}px;height:${Math.max(5, s.h * scale * 1.6)}px"></i></div><b>${s.name}</b>`;
  b.addEventListener('click', () => {
    // keep the same framing: scale the focal length with the sensor
    const old = sensorOf(st.sensor);
    st.f = Math.round(st.f * Math.hypot(s.w, s.h) / Math.hypot(old.w, old.h) * 10) / 10;
    if (st.f > 20) st.f = Math.round(st.f);
    st.sensor = s.id; changed(); layout();
    toast(`${s.name}: lens changed to ${st.f} mm to keep the same framing`);
  });
  sensBox.appendChild(b);
}
// segments
function seg(id, key, attr, cast = (v) => v, after) {
  const el = $(id);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    st[key] = cast(b.dataset[attr]); changed(); after?.();
  });
}
seg('subjects', 'kind', 'k', String, () => { W.setSubject(st.kind, W.onPhoto); autoFrame(false, true); });
seg('blades', 'blades', 'b', Number);
seg('cocs', 'coc', 'c');
seg('units', 'units', 'u', String, () => { localStorage.setItem('dof.units', st.units); W.setMarkerUnits(st.units); dirty.lens = true; drawSaved(); });
$('tPeak').addEventListener('click', () => { st.peak = !st.peak; changed(); toast(st.peak ? 'Show sharp: green outlines mark everything that is in focus in the lens view' : 'Sharp outlines off'); });
$('tLook').addEventListener('click', () => { st.look = st.look === 'day' ? 'dusk' : 'day'; W.setLook(st.look); changed(); toast(st.look === 'day' ? 'Daytime: street and lens view in daylight' : 'Dusk: lights on, best for bokeh'); });
$('swap').addEventListener('click', (e) => { e.stopPropagation(); st.big = st.big === 'lens' ? 'set' : 'lens'; layout(); });
$('views').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st.big = b.dataset.v; layout(); if (st.big === 'set') autoFrame(); });
$('recenter').addEventListener('click', () => autoFrame(false, true));

// presets
const presBox = $('presets');
PRESETS.forEach((p, i) => {
  const b = document.createElement('button'); b.className = 'pre';
  const sen = sensorOf(p.s.sensor); const c = cocFor(sen, 'standard');
  const d = dofCalc({ f: p.s.f, N: p.s.N, s: p.s.hyper ? 1 : p.s.subject, c });
  const pos = (m) => Math.max(0, Math.min(100, logMap(Math.min(m, 400), 0.3, 400) * 100)).toFixed(0) + '%';
  b.innerHTML = `<b>${p.name}</b><span>${p.sub}</span><i style="--a:${pos(d.near)};--b:${pos(isFinite(d.far) ? d.far : 400)}"></i>`;
  b.addEventListener('click', () => applyPreset(i));
  presBox.appendChild(b);
});
$('pPrev').addEventListener('click', () => presBox.scrollBy({ left: -300, behavior: 'smooth' }));
$('pNext').addEventListener('click', () => presBox.scrollBy({ left: 300, behavior: 'smooth' }));
let presetOn = -1;
function applyPreset(i) {
  const p = PRESETS[i].s;
  const kindChanged = p.kind !== st.kind;
  Object.assign(st, { sensor: p.sensor, f: p.f, N: p.N, subject: p.subject, kind: p.kind, look: p.look, link: !p.hyper, bg: p.bg || 25 });
  if (p.hyper) { const R = compute({ ...st, focus: 1 }); st.focus = round2(R.hyper); } else st.focus = p.subject;
  if (kindChanged) W.setSubject(st.kind, W.onPhoto);
  if (W.look !== st.look) W.setLook(st.look);
  presetOn = i;
  changed(true); layout(); autoFrame(false, true);
}

function hyperFocus() { const R = compute(st); st.link = false; st.focus = round2(R.hyper); changed(); toast('Focused at the hyperfocal distance: sharp from half of it to infinity'); }

// facts grid
function facts(R) {
  const items = [];
  const fv = (v) => `${Math.round(v)}°`;
  items.push(`<div class="fact"><small>Hyperfocal</small><b>${fmt(R.hyper)}</b><span>Focus here for sharp to infinity</span><button id="hfBtn">Focus there</button></div>`);
  items.push(`<div class="fact"><small>Angle of view</small><b>${fv(R.hfov)} × ${fv(R.vfov)}</b><span>Frame at the subject: ${fmt(R.frame.w)} wide</span></div>`);
  const bg = R.bgBlur * 100;
  items.push(`<div class="fact"><small>Background blur</small><b>${bg < 0.1 ? bg.toFixed(2) : bg.toFixed(1)}%</b><span>of the frame width, for lights far away</span></div>`);
  items.push(`<div class="fact"><small>Full-frame look</small><b>${Math.round(R.eqF)} mm f/${fmtN(R.eqN)}</b><span>Crop factor ${R.crop.toFixed(2)}x</span></div>`);
  const diff = st.N > R.diffN;
  items.push(`<div class="fact wide ${diff ? 'warn' : ''}"><small>Diffraction</small><b>${diff ? 'Softening the whole picture' : 'Not a problem yet'}</b><span>${diff ? `At f/${fmtN(st.N)} light spreads into ${(R.airy * 1000).toFixed(1)} µm spots, more than the ${(R.c * 1000).toFixed(0)} µm limit. Open up past f/${fmtN(R.diffN)}.` : `It starts to soften fine detail past about f/${fmtN(R.diffN)} on this sensor.`}</span></div>`);
  $('facts').innerHTML = items.join('');
  $('hfBtn').addEventListener('click', hyperFocus);
}

function syncUI() {
  const R = compute(st);
  setRange(rF, logMap(st.f, F_MIN, F_MAX));
  let ni = STOPS.findIndex(s => s >= st.N - 1e-6); if (ni < 0) ni = STOPS.length - 1;
  rN.value = ni; rN.style.setProperty('--p', (ni / (STOPS.length - 1) * 100).toFixed(1) + '%');
  setRange(rS, logMap(st.focus, D_MIN, D_MAX)); setRange(rD, logMap(st.subject, D_MIN, D_MAX)); setRange(rB, logMap(Math.max(st.bg, 1), 1, D_MAX));
  $('oB').textContent = fmt(Math.max(st.bg, st.subject + 0.3));
  $('oF').innerHTML = `${st.f} mm${R.crop > 1.05 || R.crop < 0.95 ? `<small>${Math.round(R.eqF)} mm FF</small>` : ''}`;
  $('oN').textContent = `f/${fmtN(st.N)}`;
  $('oS').textContent = fmt(st.focus);
  $('oD').textContent = fmt(st.subject);
  $('oSen').textContent = `${R.sen.name} · ${R.crop.toFixed(1)}x`;
  $('oCoc').textContent = `${R.c.toFixed(3)} mm`;
  $('lockBtn').setAttribute('aria-pressed', st.link);
  $('lockBtn').querySelector('span').textContent = st.link ? 'Focus follows the subject' : 'Focus is free. Tap to follow the subject again';
  $('ctlSubj').style.display = st.link ? 'none' : '';
  for (const b of sensBox.children) b.classList.toggle('on', b.dataset.id === st.sensor);
  for (const [id, key, attr] of [['subjects', 'kind', 'k'], ['blades', 'blades', 'b'], ['cocs', 'coc', 'c'], ['units', 'units', 'u']])
    for (const b of $(id).children) b.classList.toggle('on', String(st[key]) === b.dataset[attr]);
  $('tPeak').setAttribute('aria-pressed', st.peak);
  $('tLook').innerHTML = `<i class="lk ${st.look}"></i>${st.look === 'day' ? 'Day' : 'Dusk'}`;
  [...presBox.children].forEach((b, i) => b.classList.toggle('on', i === presetOn));
  $('lfInfo').textContent = `${st.f} mm · f/${fmtN(st.N)} · ${R.sen.name}`;
  facts(R);
}

function summary() {
  // readouts follow the animated values
  const sen = { w: cur.sw, h: cur.sh };
  const c = cocFor(sen, st.coc);
  const d = dofCalc({ f: cur.f, N: cur.N, s: cur.focus, c });
  $('sNear').textContent = fmt(d.near); $('sFar').textContent = fmt(d.far);
  $('sTotal').textContent = isFinite(d.total) ? fmt(d.total) : 'To infinity';
  const fr = d.front, bk = isFinite(d.back) ? d.back : fr * 4;
  $('sbFront').style.flexGrow = fr; $('sbBack').style.flexGrow = bk;
  const tot = fr + (isFinite(d.back) ? d.back : 0);
  $('sFront').textContent = `${fmt(fr)} in front${isFinite(d.back) ? ` (${Math.round(fr / tot * 100)}%)` : ''}`;
  $('sBack').textContent = isFinite(d.back) ? `${fmt(d.back)} behind (${Math.round(d.back / tot * 100)}%)` : 'everything behind';
  $('lfFocus').textContent = `Focus ${fmt(cur.focus)}`;
  return d;
}

let shareTimer = 0;
function changed(fromPreset = false) {
  if (!fromPreset) presetOn = -1;
  st.focus = Math.max(st.focus, st.f / 1000 * 1.6);
  st.subject = Math.max(st.subject, 0.2);
  syncUI();
  dirty.lens = true;
  clearTimeout(shareTimer);
  shareTimer = setTimeout(() => { history.replaceState(null, '', '#' + linkHash()); }, 400);
  if (!userRecently()) clearTimeout(frameTimer), frameTimer = setTimeout(() => autoFrame(), 350);
}
let frameTimer = 0;
const userRecently = () => performance.now() - userOrbitAt < 5000;
function linkHash() {
  const h = new URLSearchParams({ bg: st.bg, sensor: st.sensor, f: st.f, N: st.N, subject: st.subject, focus: st.focus, link: st.link ? 1 : 0, kind: st.kind, look: st.look, blades: st.blades, coc: st.coc, units: st.units });
  return h.toString();
}
$('share').addEventListener('click', async () => {
  const url = location.origin + location.pathname + '#' + linkHash();
  try { if (navigator.share && touch) await navigator.share({ title: 'Depth of field', url }); else { await navigator.clipboard.writeText(url); toast('Link copied. It opens these exact settings.'); } }
  catch { toast('Link copied to the address bar'); history.replaceState(null, '', '#' + linkHash()); }
});
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); }

// ---------------- depth of field strip: the shot from the side ----------------
// Linear scale from the camera (0) to a range that fits the shot; the last stretch squeezes the far distance up to infinity.
const dbScene = $('dbScene');
const DB = { zoom: false, frozen: null, camX: 0 };
const GROUND = 24;
function niceStep(range, units) {
  const u = units === 'imperial' ? 0.3048 : 1, r = range / u / 6;
  const p = Math.pow(10, Math.floor(Math.log10(r))), n = r / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p * u;
}
function dbDomain(d) {
  if (DB.frozen) return DB.frozen;
  if (DB.zoom) {
    const far = isFinite(d.far) ? d.far : Math.max(d.near * 3, cur.focus * 2);
    const span = Math.max(far - d.near, 0.05);
    return { a: Math.max(0, d.near - span * 0.45), b: far + span * 0.45 };
  }
  const want = Math.max(cur.subject * 1.45, Math.min(cur.bg, cur.subject * 4) * 1.12, isFinite(d.far) ? Math.min(d.far * 1.08, cur.subject * 3) : 0, cur.focus * 1.2, 1.5);
  const st_ = niceStep(want, st.units);
  return { a: 0, b: Math.ceil(want / st_) * st_ };
}
function dbX(m, D, w) {
  // 7% to 86% linear; 86% to 96% squeezed (b .. 25b); infinity at 97.5%
  const L0 = w * 0.07, L1 = w * 0.86, L2 = w * 0.96;
  if (m === Infinity) return w * 0.975;
  if (m <= D.b) return L0 + (m - D.a) / (D.b - D.a) * (L1 - L0);
  return L1 + Math.min(1, Math.log(m / D.b) / Math.log(25)) * (L2 - L1);
}
function dbInv(x, D, w) {
  const L0 = w * 0.07, L1 = w * 0.86, L2 = w * 0.96;
  if (x <= L1) return D.a + (x - L0) / (L1 - L0) * (D.b - D.a);
  return D.b * Math.pow(25, Math.min(1, (x - L1) / (L2 - L1)));
}
let subImgKind = '';
function drawBar(d) {
  const w = dbScene.clientWidth, h = dbScene.clientHeight; if (!w) return;
  dbScene.classList.toggle('day', W.look === 'day');
  const D = dbDomain(d), gy = h - GROUND;
  // numbers
  const c = cocFor({ w: cur.sw, h: cur.sh }, st.coc);
  const tot = d.front + (isFinite(d.back) ? d.back : 0);
  $('dbTot').textContent = isFinite(d.total) ? fmt(d.total) : 'to infinity';
  $('dbNear').textContent = fmt(d.near); $('dbFar').textContent = fmt(d.far);
  $('dbCoc').textContent = `${c.toFixed(3)} mm`;
  $('dbFront').textContent = `${fmt(d.front)}${isFinite(d.back) ? ` (${Math.round(d.front / tot * 100)}%)` : ''}`;
  $('dbBack').textContent = isFinite(d.back) ? `${fmt(d.back)} (${Math.round(d.back / tot * 100)}%)` : 'everything';
  $('dbHyp').textContent = w < 600 ? fmt(d.hyper) : `${fmt(d.hyper)} (sharp from ${fmt(d.hyper / 2)})`;
  // ground, ticks, hyperfocal
  const step = niceStep(D.b - D.a, st.units), u = st.units === 'imperial' ? 0.3048 : 1;
  let s = `<rect x="0" y="${gy}" width="${w}" height="${GROUND}" fill="${W.look === 'day' ? '#b9b2a6' : '#3a302c'}"/><rect x="0" y="${gy}" width="${w}" height="2" fill="${W.look === 'day' ? '#8f887d' : '#5a4a42'}"/>`;
  const first = Math.ceil(D.a / step) * step;
  for (let m = first; m <= D.b + 1e-6; m += step) {
    const x = dbX(m, D, w); const v = +(m / u).toFixed(2);
    s += `<line x1="${x}" x2="${x}" y1="${gy + 2}" y2="${gy + 7}" stroke="currentColor" opacity=".6"/><text x="${x}" y="${gy + 18}" text-anchor="middle">${v}${m === first || m + step > D.b + 1e-6 ? (st.units === 'imperial' ? ' ft' : ' m') : ''}</text>`;
    for (let k = 1; k < 5; k++) { const xm = dbX(m + step * k / 5, D, w); if (m + step * k / 5 <= D.b) s += `<line x1="${xm}" x2="${xm}" y1="${gy + 2}" y2="${gy + 5}" stroke="currentColor" opacity=".35"/>`; }
  }
  if (w > 600) for (const k of [3, 10]) { const x = dbX(D.b * k, D, w); s += `<line x1="${x}" x2="${x}" y1="${gy + 2}" y2="${gy + 6}" stroke="currentColor" opacity=".5"/><text x="${x}" y="${gy + 18}" text-anchor="middle" opacity=".75">${Math.round(D.b * k / u)}</text>`; }
  s += `<text x="${w * 0.975}" y="${gy + 19}" text-anchor="middle" style="font-size:14px">∞</text>`;
  const hc = W.look === 'day' ? '#a86a00' : '#ffd166';
  if (isFinite(d.hyper)) { const x = dbX(d.hyper, D, w); s += `<path d="M${x - 6} ${gy - 1}l6 -8l6 8z" fill="${hc}"/><text x="${x}" y="${gy - 12}" text-anchor="middle" style="fill:${hc}">H</text>`; }
  $('dbSvg').setAttribute('viewBox', `0 0 ${w} ${h}`); $('dbSvg').innerHTML = s;
  $('dbSvg').style.color = W.look === 'day' ? '#1d222a' : '#f3efe8';
  // sharp zone
  const zn = dbX(d.near, D, w), zf = dbX(d.far, D, w);
  Object.assign($('dbZone').style, { left: zn + 'px', width: Math.max(2, zf - zn) + 'px' });
  // camera, subject, focus, background
  const camX = dbX(DB.camX, D, w);
  const cam = $('dbCam'); cam.style.left = (camX - cam.offsetWidth * 0.42) + 'px';
  cam.style.visibility = DB.camX < D.a - 0.01 ? 'hidden' : '';
  const img = $('dbSubImg'), S = W.subject.userData;
  if (subImgKind !== st.kind) { subImgKind = st.kind; img.src = new URL(`../photos/${st.kind}.webp`, import.meta.url).href; }
  const hh = (h - GROUND - 26) * Math.max(0.36, Math.min(1, (S.height || 1.78) / 1.78));
  const sub = $('dbSub'); sub.style.height = hh + 'px';
  const fx = { person: 0.5, dog: 0.4, flower: 0.33 }[st.kind] ?? 0.5;
  sub.style.left = (dbX(DB.camX + cur.subject, D, w) - sub.offsetWidth * fx) + 'px';
  $('dbFocus').style.left = dbX(DB.camX + cur.focus, D, w) + 'px';
  const bgM = DB.camX + Math.max(cur.bg, cur.subject + 0.3), bgel = $('dbBg');
  bgel.style.left = (dbX(bgM, D, w) - bgel.offsetWidth / 2) + 'px';
  // labels: the focus line is named only when it leaves the subject; crowded names hide
  const sx = dbX(DB.camX + cur.subject, D, w), fxp = dbX(DB.camX + cur.focus, D, w), bx = dbX(bgM, D, w);
  $('dbFocus').classList.toggle('quiet', st.link || Math.abs(fxp - sx) < 56);
  $('dbFocus').classList.toggle('linked', st.link);
  bgel.classList.toggle('quiet', Math.abs(bx - sx) < 74);
  sub.classList.toggle('quiet', Math.abs(sx - camX) < 64);
}
$('dbZoom').addEventListener('click', () => { DB.zoom = !DB.zoom; $('dbZoom').setAttribute('aria-pressed', DB.zoom); $('dbZoom').textContent = DB.zoom ? 'Show all' : 'Zoom'; });
function dbDrag(el, onMove) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    el.setPointerCapture(e.pointerId); el.classList.add('drag');
    const d = dofCalc({ f: cur.f, N: cur.N, s: cur.focus, c: cocFor({ w: cur.sw, h: cur.sh }, st.coc) });
    DB.frozen = dbDomain(d);
    const start = { subject: st.subject, focus: st.focus, bg: st.bg };
    const move = (ev) => {
      const r = dbScene.getBoundingClientRect();
      onMove(dbInv(ev.clientX - r.left, DB.frozen, r.width), start);
      cur.subject = st.subject; cur.focus = st.focus; cur.bg = Math.max(st.bg, st.subject + 0.3);
      changed();
    };
    const up = () => {
      el.removeEventListener('pointermove', move); el.classList.remove('drag');
      DB.frozen = null; DB.camX = 0; userOrbitAt = 0; changed();
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up, { once: true }); el.addEventListener('pointercancel', up, { once: true });
  });
}
const clampD = v => round2(Math.max(0.2, Math.min(300, v)));
dbDrag($('dbSub'), (m) => { st.subject = clampD(m - DB.camX); if (st.link) st.focus = st.subject; });
dbDrag($('dbFocus'), (m) => { st.focus = clampD(m - DB.camX); st.link = Math.abs(st.focus - st.subject) < 0.03 * st.subject; if (st.link) st.focus = st.subject; });
dbDrag($('dbBg'), (m) => { st.bg = clampD(Math.max(m - DB.camX, st.subject + 0.3)); });
dbDrag($('dbCam'), (m, s0) => {
  // moving the camera moves every distance by the same amount
  const lim = Math.min(s0.subject, s0.focus) - 0.2;
  DB.camX = Math.max(-s0.subject * 2, Math.min(lim, m));
  st.subject = clampD(s0.subject - DB.camX); st.focus = clampD(s0.focus - DB.camX); st.bg = clampD(s0.bg - DB.camX);
});

// ---------------- saved setups ----------------
const SAVE_KEYS = ['f', 'N', 'subject', 'focus', 'bg', 'sensor', 'kind', 'look', 'blades', 'coc', 'link'];
function loadSaved() { try { return JSON.parse(localStorage.getItem('dof.saved') || '[]'); } catch { return []; } }
function drawSaved() {
  const L = loadSaved(), box = $('savedList');
  box.innerHTML = L.length ? '' : '<div class="empty">Nothing saved yet. Set up a shot and press Save.</div>';
  L.forEach((v, i) => {
    const r = document.createElement('div'); r.className = 'row';
    r.innerHTML = `<b>${v.f} mm · f/${fmtN(v.N)}</b><small>${fmt(v.subject)} · ${sensorOf(v.sensor).name}</small><button aria-label="Remove">×</button>`;
    r.addEventListener('click', (e) => {
      if (e.target.closest('button')) { const M = loadSaved(); M.splice(i, 1); localStorage.setItem('dof.saved', JSON.stringify(M)); drawSaved(); toast('Removed'); return; }
      const kindChanged = v.kind !== st.kind;
      for (const k of SAVE_KEYS) if (k in v) st[k] = v[k];
      if (kindChanged) W.setSubject(st.kind, W.onPhoto);
      if (W.look !== st.look) W.setLook(st.look);
      changed(); layout(); autoFrame(false, true); toast('Setup loaded');
    });
    box.appendChild(r);
  });
}
$('saveBtn').addEventListener('click', () => {
  const L = loadSaved(); const v = {}; for (const k of SAVE_KEYS) v[k] = st[k];
  L.unshift(v); localStorage.setItem('dof.saved', JSON.stringify(L.slice(0, 12))); drawSaved(); toast('Saved. It stays in this browser.');
});
drawSaved();

// ---------------- pointer: drag the subject on the set, tap to focus in the lens ----------------
const ray = new THREE.Raycaster(); ray.layers.set(0);
const lensRay = new THREE.Raycaster(); lensRay.layers.set(0); lensRay.layers.enable(2);
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let dragging = false;
function inRect(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
function ndc(x, y, r) { return new THREE.Vector2((x - r.x) / r.w * 2 - 1, -((y - r.y) / r.h) * 2 + 1); }
canvas.addEventListener('pointerdown', (e) => {
  const b = canvas.getBoundingClientRect(); const x = e.clientX - b.left, y = e.clientY - b.top;
  if (!rects.setBig && inRect(x, y, rects.lens)) return; // lensframe handles it
  if (!inRect(x, y, rects.set) || (rects.setBig && inRect(x, y, rects.lens))) return;
  ray.setFromCamera(ndc(x, y, rects.set), setCam);
  const hit = ray.intersectObject(W.subjectHolder, true)[0];
  if (hit) {
    dragging = true; controls.enabled = false; canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  }
}, { capture: true });
canvas.addEventListener('pointermove', (e) => {
  const b = canvas.getBoundingClientRect(); const x = e.clientX - b.left, y = e.clientY - b.top;
  if (!dragging) {
    if (e.pointerType === 'mouse' && inRect(x, y, rects.set)) {
      ray.setFromCamera(ndc(x, y, rects.set), setCam);
      canvas.style.cursor = ray.intersectObject(W.subjectHolder, true).length ? 'grab' : '';
    }
    return;
  }
  ray.setFromCamera(ndc(x, y, rects.set), setCam);
  const p = new THREE.Vector3();
  if (ray.ray.intersectPlane(ground, p)) {
    const z = Math.max(0.25, Math.min(250, -p.z));
    st.subject = round2(z); if (st.link) st.focus = st.subject;
    cur.subject = st.subject; if (st.link) cur.focus = st.focus;
    changed();
  }
});
canvas.addEventListener('pointerup', () => { if (dragging) { dragging = false; controls.enabled = true; canvas.style.cursor = ''; userOrbitAt = performance.now(); } });

$('lensframe').addEventListener('click', (e) => {
  if (e.target.closest('.swap')) return;
  const lf = $('lensframe').getBoundingClientRect();
  if (!rects.setBig || st.big === 'lens') {
    const v = new THREE.Vector2((e.clientX - lf.left) / lf.width * 2 - 1, -((e.clientY - lf.top) / lf.height) * 2 + 1);
    lensRay.setFromCamera(v, lensCam);
    const hits = lensRay.intersectObjects(scene.children, true).filter(h => h.object.visible && h.object.layers.mask & 5 && !(h.object.isPoints || h.object.isLine) && !(h.object.material && h.object.material.side === THREE.BackSide && h.distance > 500));
    const hit = hits[0];
    const dist = hit ? Math.max(0.2, -hit.point.clone().sub(lensCam.position).z) : 300;
    st.link = Math.abs(dist - st.subject) < 0.05 * st.subject;
    st.focus = round2(dist); if (st.link) st.focus = st.subject;
    const ring = $('focusring'); ring.style.left = (e.clientX - lf.left) + 'px'; ring.style.top = (e.clientY - lf.top) + 'px';
    ring.classList.remove('go'); void ring.offsetWidth; ring.classList.add('go');
    changed();
    toast(st.link ? 'Focused on the subject' : `Focused at ${fmt(st.focus)}. The subject is now ${st.focus < st.subject ? 'behind' : 'in front of'} the focus.`);
  } else {
    st.big = 'lens'; layout();
  }
});

// ---------------- labels ----------------
const labels = {};
for (const k of ['near', 'far', 'focus', 'hyp']) { const d = document.createElement('div'); d.className = 'lbl ' + k; $('labels').appendChild(d); labels[k] = d; }
function project(v) {
  const p = v.clone().project(setCam);
  return { x: rects.set.x + (p.x + 1) / 2 * rects.set.w, y: rects.set.y + (1 - p.y) / 2 * rects.set.h, ok: p.z < 1 && p.z > -1 };
}
function placeLabels(d) {
  $('labels').style.display = rects.setBig ? '' : 'none';
  if (!rects.setBig) return;
  const eye = W.subject.userData.eye;
  const v = cur.f * cur.focus * 1000 / (cur.focus * 1000 - cur.f);
  const hh = cur.sh / 2 / v;
  const set = (k, pos, html, show = true, below = false) => {
    const L = labels[k];
    L.classList.toggle('below', below);
    const p = project(pos);
    const vis = show && p.ok && inRect(p.x, p.y, { x: rects.set.x + 30, y: rects.set.y + 40, w: rects.set.w - 60, h: rects.set.h - 60 }) && !(rects.setBig && inRect(p.x, p.y, { x: rects.lens.x - 60, y: rects.lens.y - 20, w: rects.lens.w + 120, h: rects.lens.h + 40 }));
    L.classList.toggle('hide', !vis);
    if (vis) { L.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,${below ? '0' : '-100%'})`; L.innerHTML = html; L._p = p; } else L._p = null;
  };
  const hwz = cur.sw / 2 / v;
  const top = () => 0.02;
  const pn = new THREE.Vector3(hwz * d.near + 0.15, top(), -d.near), fz = Math.min(d.far, 250), pf = new THREE.Vector3(hwz * fz + 0.15, top(), -fz);
  const a = project(pn), b = project(pf);
  if (Math.hypot(a.x - b.x, a.y - b.y) < 150) {
    // a thin zone: one label for both ends
    set('near', pn.clone().lerp(pf, 0.5).setY(Math.min(pn.y, pf.y)), `<small>Sharp zone</small>${fmt(d.near)} to ${fmt(d.far)}`, true, true);
    set('far', pf, '', false);
  } else {
    set('near', pn, `<small>Near</small>${fmt(d.near)}`, true, true);
    set('far', pf, `<small>Far</small>${fmt(d.far)}`, isFinite(d.far), true);
  }
  set('focus', new THREE.Vector3(0, W.subject.userData.height + 0.15, -cur.subject), `<small>${st.link ? 'Subject · in focus' : 'Subject'}</small>${fmt(cur.subject)}`, rects.setBig || true);
  set('hyp', new THREE.Vector3(0, 0.05, -d.hyper), `<small>Hyperfocal</small>${fmt(d.hyper)}`, isFinite(d.hyper) && d.hyper < 250);
  // keep labels from piling up: drop the less important one when two overlap
  const order = ['focus', 'near', 'far', 'hyp'];
  const shown = [];
  for (const k of order) {
    const L = labels[k]; if (!L._p) continue;
    const bw = L.offsetWidth || 80, bh = L.offsetHeight || 34;
    const box = { x: L._p.x - bw / 2, y: L.classList.contains('below') ? L._p.y : L._p.y - bh, w: bw, h: bh };
    if (shown.some(b => box.x < b.x + b.w + 4 && box.x + box.w + 4 > b.x && box.y < b.y + b.h + 4 && box.y + box.h + 4 > b.y)) { L.classList.add('hide'); continue; }
    shown.push(box);
  }
}

// ---------------- loop ----------------
const dirty = { lens: true };
let last = performance.now(), t0 = last;
function ease(a, b, k, log = false) {
  if (log) { const la = Math.log(a), lb = Math.log(b); const v = la + (lb - la) * k; return Math.abs(lb - v) < 1e-4 ? b : Math.exp(v); }
  const v = a + (b - a) * k; return Math.abs(b - v) < 1e-5 * Math.max(1, Math.abs(b)) ? b : v;
}
function stepValues(dt) {
  const k = REDUCED || STILL ? 1 : 1 - Math.exp(-dt * (performance.now() - t0 < 3200 ? 1.8 : 9));
  const sen = sensorOf(st.sensor);
  let moved = false;
  for (const [key, target, log] of [['f', st.f, true], ['N', st.N, true], ['subject', st.subject, true], ['focus', st.focus, true], ['sw', sen.w, true], ['sh', sen.h, true], ['bg', Math.max(st.bg, st.subject + 0.3), true]]) {
    const v = ease(cur[key], target, k, log);
    if (v !== cur[key]) { cur[key] = v; moved = true; }
  }
  return moved;
}

let frameCount = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = (now - t0) / 1000;
  const moved = stepValues(dt);
  if (moved) dirty.lens = true;
  const d = rig();
  stepFrame(dt);
  // a slow idle drift of the set camera, for life
  if (!REDUCED && !STILL && !dragging && performance.now() - userOrbitAt > 7000 && !frameAnim) {
    const off = setCam.position.clone().sub(controls.target);
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(t * 0.18) * dt * 0.05);
    setCam.position.copy(controls.target).add(off);
  }
  controls.update();
  H.userData.tick(t);

  // lens view: re-blur only when something it sees changed
  if (dirty.lens) {
    const sen = sensorOf(st.sensor);
    const c = cocFor({ w: cur.sw, h: cur.sh }, st.coc);
    dofFx.render(scene, lensCam, { f: cur.f, N: cur.N, focus: cur.focus, sensorW: cur.sw, coc: c, blades: st.blades, peak: st.peak, exposure: W.look === 'day' ? 1.05 : 1.75 });
    dirty.lens = false;
    void sen;
  }
  renderer.setRenderTarget(null);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, SW, SH);
  renderer.setClearColor('#07080a', 1);
  renderer.clear();
  const draw = (r, fn) => {
    const y = SH - r.y - r.h;
    renderer.setViewport(r.x, y, r.w, r.h); renderer.setScissor(r.x, y, r.w, r.h); renderer.setScissorTest(true);
    fn();
  };
  const order = rects.setBig ? ['set', 'lens'] : ['lens', 'set'];
  for (const k of order) {
    if (rects[k].w < 4) continue;
    if (k === 'set') draw(rects.set, () => { renderer.clearDepth(); const card = W.subject.userData.card; const sp = setCam.position.clone().sub(W.subjectHolder.position); card.rotation.y = Math.atan2(sp.x, sp.z); renderer.toneMappingExposure = W.look === 'day' ? 1.05 : 1.75; renderer.render(scene, setCam); card.rotation.y = 0; });
    else draw(rects.lens, () => dofFx.present());
  }
  renderer.setScissorTest(false);
  const ds = summary();
  placeLabels(ds);
  if (frameCount++ % 2 === 0 || moved) drawBar(ds);
  if (!STILL) requestAnimationFrame(frame);
}

// ---------------- start ----------------
addEventListener('resize', () => { layout(); autoFrame(true); });
const ro = new ResizeObserver(() => { layout(); });
ro.observe(stage);
syncUI();
layout();
autoFrame(true);
stepFrame(1);
if (!REDUCED && !STILL && !location.hash.includes('f=')) {
  // opening move: a focus pull from near to the subject while the aperture opens up
  cur.focus = 0.45; cur.N = 11; cur.f = Math.max(24, st.f * 0.5);
}
document.getElementById('yr').textContent = new Date().getFullYear();
requestAnimationFrame(frame);

// test hooks
window.__dof = {
  lensCam, W, rects: () => rects,
  st, cur, set(k, v) { st[k] = v; if (k === 'kind') W.setSubject(v, W.onPhoto); if (k === 'look') W.setLook(v); if (k === 'sensor') layout(); changed(); },
  preset: applyPreset, swap(v) { st.big = v; layout(); }, settle() { for (const k of ['f', 'N', 'subject', 'focus']) cur[k] = st[k]; const s = sensorOf(st.sensor); cur.sw = s.w; cur.sh = s.h; frameAnim && (frameAnim.t = 0.999); stepFrame(1); dirty.lens = true; },
  og(asp = 1.5) { const h = Math.min(SW / asp, SH), w = h * asp; if (w < SW) { rects.lens = { x: (SW - w) / 2, y: 0, w, h }; rects.set = { x: 0, y: 0, w: 0, h: 0 }; rects.setBig = false; dofFx.setSize(w, h); dirty.lens = true; return rects.lens; } return this.og0(); },
  og0() { const h = SW / 1.5; rects.lens = { x: 0, y: (SH - h) / 2, w: SW, h }; rects.set = { x: 0, y: 0, w: 0, h: 0 }; rects.setBig = false; dofFx.setSize(SW, h); dirty.lens = true; return rects.lens; },
  render() { last = performance.now(); frame(performance.now()); }, compute: () => compute(st),
};
