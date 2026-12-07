// Landing page. The pictures and clips are rendered by the simulator itself (tools/media.mjs);
// the hero's numbers come from the same lens maths (optics.js).
import { dof, fmtDist, cocFor, sensorOf, STOPS as ALL_STOPS, fmtN } from './optics.js';

const $ = (id) => document.getElementById(id);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = (m) => fmtDist(m, 'imperial');
$('yr').textContent = new Date().getFullYear();

// nav border once the page scrolls
const nav = $('nav');
addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 8), { passive: true });

// ---------- hero: an aperture ring over real renders ----------
const STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16];
const frames = $('heroFrames');
const imgs = STOPS.map((N) => { const i = new Image(); i.src = `home/hero/${String(N).replace('.', '')}.jpg`; i.alt = `Portrait at f/${N}`; i.decoding = 'async'; frames.appendChild(i); return i; });
const F = 85, S = 3, C = cocFor(sensorOf('ff'), 'standard');
const range = $('hRange');
const W = 600, H = 74, MAXM = 9, X0 = 34;
const xm = (m) => X0 + Math.min(m, MAXM) / MAXM * (W - X0 - 14);
const CAM = '<g transform="translate(14 14) scale(.33)" fill="#0b0c0f"><circle cx="27" cy="18" r="11"/><path d="M15 36 Q27 29 39 36 L41 94 L14 94 Z"/><path d="M15 92 L18 164 L27 164 L28.5 106 L31 164 L40 164 L41 92 Z"/><path d="M19 40 L31 31 L37 22M33 42 L44 33 L46 23" fill="none" stroke="#0b0c0f" stroke-width="8" stroke-linecap="round"/><rect x="31" y="11" width="19" height="13" rx="2.5"/><rect x="48" y="13" width="10" height="9" rx="1.5"/></g>';
function setStop(t) {
  // t: 0..7 along the stops
  const i = Math.min(6, Math.floor(t)), k = t - i;
  imgs.forEach((im, j) => { im.style.opacity = j === i ? 1 : j === i + 1 ? k : 0; });
  imgs[i].style.opacity = 1;
  const N = STOPS[i] * Math.pow(STOPS[i + 1] / STOPS[i], k);
  // show the nearest real third stop, the way a camera would
  const shown = fmtN(ALL_STOPS.reduce((a, b) => Math.abs(Math.log(b / N)) < Math.abs(Math.log(a / N)) ? b : a));
  $('hN').textContent = `f/${shown}`; $('hNo').textContent = `f/${shown}`;
  range.style.setProperty('--p', (t / 7 * 100).toFixed(1) + '%');
  const d = dof({ f: F, N, s: S, c: C });
  $('hNear').textContent = fmt(d.near); $('hFar').textContent = fmt(d.far);
  $('hTot').textContent = isFinite(d.total) ? fmt(d.total) : 'To infinity';
  const n = xm(d.near), f = isFinite(d.far) ? xm(d.far) : W - 14;
  let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><rect y="${H - 12}" width="${W}" height="12" fill="#3a302c"/>`;
  s += `<rect x="${n}" y="0" width="${Math.max(2, f - n)}" height="${H - 12}" fill="rgba(71,224,168,.25)"/><rect x="${n}" width="2" height="${H - 12}" fill="#6cb8ff"/><rect x="${f - 2}" width="2" height="${H - 12}" fill="#ffb46b"/>`;
  for (let m = 1; m <= 8; m++) s += `<rect x="${xm(m)}" y="${H - 12}" width="1" height="4" fill="rgba(255,255,255,.4)"/>`;
  s += CAM;
  s += `<image href="photos/person.webp" x="${xm(S) - 8}" y="${H - 64}" height="52" width="16" preserveAspectRatio="xMidYMax meet" style="filter:brightness(0)"/>`;
  s += `<rect x="${xm(S) - .5}" y="0" width="1.5" height="${H - 12}" fill="#e3643f"/></svg>`;
  $('heroStrip').innerHTML = s;
}
let auto = !REDUCED, autoT = 0.35;
range.addEventListener('input', () => { auto = false; setStop(range.value / 100); });
setStop(1);
range.value = 100;
let last = performance.now();
function tick(now) {
  const dt = (now - last) / 1000; last = now;
  if (auto) {
    autoT += dt * 0.11;
    const t = (Math.sin(autoT * Math.PI * 2 - Math.PI / 2) + 1) / 2 * 7; // f/1.4 to f/16 and back
    range.value = t * 100; setStop(t);
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// ---------- reveal on scroll, counters ----------
const io = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); count(e.target); }
}, { threshold: 0.12 });
document.querySelectorAll('[data-rv]').forEach((el) => io.observe(el));
function count(root) {
  root.querySelectorAll('[data-count]').forEach((el) => {
    const to = +el.dataset.count, suf = el.dataset.suffix || '', t0 = performance.now();
    const step = (now) => {
      const k = REDUCED ? 1 : Math.min(1, (now - t0) / 1400), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(to * e) + suf; if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// videos play only while on screen
const vio = new IntersectionObserver((es) => { for (const e of es) { const v = e.target; if (e.isIntersecting && !REDUCED) v.play().catch(() => {}); else v.pause(); } }, { threshold: 0.2 });
document.querySelectorAll('video').forEach((v) => { if (REDUCED) v.removeAttribute('autoplay'); vio.observe(v); });

// ---------- before and after ----------
const cmp = $('compare');
let cmpDrag = false;
const setX = (e) => { const r = cmp.getBoundingClientRect(); const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); cmp.style.setProperty('--x', (x * 100).toFixed(2) + '%'); };
cmp.addEventListener('pointerdown', (e) => { cmpDrag = true; cmp.setPointerCapture(e.pointerId); setX(e); });
cmp.addEventListener('pointermove', (e) => { if (cmpDrag) setX(e); });
cmp.addEventListener('pointerup', () => { cmpDrag = false; });
// a small hint of movement when it first shows
const cio = new IntersectionObserver((es) => {
  if (!es[0].isIntersecting || REDUCED) return; cio.disconnect();
  const t0 = performance.now();
  const go = (now) => { const k = Math.min(1, (now - t0) / 1800); if (cmpDrag) return; const x = 50 + Math.sin(k * Math.PI * 2) * 18 * (1 - k); cmp.style.setProperty('--x', x + '%'); if (k < 1) requestAnimationFrame(go); };
  requestAnimationFrame(go);
}, { threshold: 0.5 });
cio.observe(cmp);

// ---------- ready-made shots ----------
const NAMES = [['Portrait', 'Soft background, sharp eyes'], ['Headshot', 'Tight and creamy'], ['Street', 'Everything readable'], ['Landscape', 'Focused at hyperfocal'], ['Phone', 'Why phones look sharp'], ['Pet', 'APS-C at f/1.4'], ['Wildlife', '600 mm from far away'], ['Close-up', 'A sunflower at 3.6 ft'], ['Cinema', 'Super 35 at f/2.8'], ['Medium format', 'The big-sensor look']];
const row = $('shRow'), dots = $('shDots');
fetch('home/shots.json').then((r) => r.json()).then((list) => {
  list.forEach((s, i) => {
    const a = document.createElement('a'); a.className = 'shot'; a.href = `app/#${s.hash}`;
    a.innerHTML = `<div class="im"><img src="home/shots/${i}.jpg" alt="${NAMES[i][0]}: ${s.info}" loading="lazy"></div><div class="tx"><div><h3>${NAMES[i][0]}</h3><small>${s.info.replace(' · Full frame', '')}</small></div><span class="go">Open →</span></div>`;
    row.appendChild(a);
    const d = document.createElement('i'); dots.appendChild(d);
  });
  syncDots();
});
const per = () => { const c = row.querySelector('.shot'); return c ? c.getBoundingClientRect().width + 18 : 300; };
$('shPrev').addEventListener('click', () => row.scrollBy({ left: -per() * 2, behavior: 'smooth' }));
$('shNext').addEventListener('click', () => row.scrollBy({ left: per() * 2, behavior: 'smooth' }));
function syncDots() { const i = Math.round(row.scrollLeft / per()); [...dots.children].forEach((d, j) => d.classList.toggle('on', j === i)); }
row.addEventListener('scroll', syncDots, { passive: true });

// ---------- footer wordmark: a focus point slides along the letters ----------
const wm = $('wordmark');
const letters = [...'DoF Simulator'].map((ch) => { const s = document.createElement('span'); s.textContent = ch === ' ' ? ' ' : ch; wm.appendChild(s); return s; });
let wmFocus = 0, wmTarget = null;
function wmDraw() {
  letters.forEach((s, i) => { const d = Math.abs(i - wmFocus); s.style.filter = `blur(${Math.min(14, d * d * 0.45).toFixed(1)}px)`; s.classList.toggle('sh', d < 1.6); });
}
wm.parentElement.addEventListener('pointermove', (e) => {
  const r = wm.getBoundingClientRect(); wmTarget = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (letters.length - 1);
});
wm.parentElement.addEventListener('pointerleave', () => { wmTarget = null; });
let wmT = 0;
(function loop(now) {
  wmT = now / 1000;
  const goal = wmTarget ?? (REDUCED ? (letters.length - 1) / 2 : ((Math.sin(wmT * 0.5) + 1) / 2) * (letters.length - 1));
  wmFocus += (goal - wmFocus) * 0.08; wmDraw();
  requestAnimationFrame(loop);
})(0);

// headings stay on one line: shrink any that would wrap or overflow
function fitHeads() {
  document.querySelectorAll('h1, h2').forEach((h) => {
    h.style.fontSize = '';
    const P = h.parentElement, cs = getComputedStyle(P);
    const box = P.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (h.scrollWidth > box) h.style.fontSize = (parseFloat(getComputedStyle(h).fontSize) * box / h.scrollWidth * 0.98) + 'px';
  });
}
fitHeads(); addEventListener('resize', fitHeads); document.fonts?.ready.then(fitHeads);
