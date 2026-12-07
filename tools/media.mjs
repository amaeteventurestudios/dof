// Renders the landing page's clips and pictures from the real simulator (nothing drawn by hand).
// node tools/media.mjs [clips|stills|shots]  (server on BASE). Writes home/*.mp4, home/*.jpg, home/shots/*.jpg, home/shots.json
import { createRequire } from 'module';
import fs from 'fs';
import { execFileSync } from 'child_process';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const BASE = process.env.BASE || 'http://localhost:8870';
const what = (process.argv[2] || 'clips,stills,shots').split(',');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(w, h) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await p.goto(`${BASE}/app/?still`); await p.waitForFunction(() => window.__dof); await p.waitForTimeout(1500);
  await p.addStyleTag({ content: '.toast{display:none!important}' });
  return p;
}
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const logLerp = (a, z, t) => a * Math.pow(z / a, t);
const CLEAN = '.top,.panel,.viewtag,.stagebtns,.dofbar,.lensframe,.labels,.guide,footer{display:none!important}.app{grid-template-columns:1fr!important;grid-template-rows:1fr!important;height:100vh!important}';
async function frame(p, file, clipSel) {
  let bb;
  if (clipSel === 'LENS') {
    const r = await p.evaluate(() => { __dof.settle(); const s = __dof.compute().sen; const r = __dof.og(s.w / s.h); __dof.render(); __dof.render(); return r; });
    const g = await (await p.$('#gl')).boundingBox();
    bb = { x: g.x + r.x, y: g.y + r.y, width: r.w, height: r.h };
  } else {
    await p.evaluate(() => { __dof.settle(); __dof.render(); __dof.render(); });
    bb = await (await p.$(clipSel)).boundingBox();
  }
  await p.screenshot({ path: file, clip: { x: Math.round(bb.x), y: Math.round(bb.y), width: Math.round(bb.width / 2) * 2, height: Math.round(bb.height / 2) * 2 } });
}
async function clip(name, w, h, setup, perFrame, sel, n = 72) {
  const dir = `/tmp/media-${name}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  const p = await open(w, h);
  if (sel === 'LENS') await p.addStyleTag({ content: CLEAN });
  else await p.addStyleTag({ content: '.top,.panel,.guide,footer{display:none!important}.app{grid-template-columns:1fr!important;height:100vh!important}' });
  await p.evaluate(setup); await p.waitForTimeout(800);
  for (let i = 0; i < n; i++) {
    const t = i / n, k = ease(t < 0.5 ? t * 2 : 2 - t * 2); // there and back, so it loops
    await p.evaluate(perFrame, k);
    await frame(p, `${dir}/${String(i).padStart(3, '0')}.png`, sel);
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '18', '-i', `${dir}/%03d.png`, '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart', `home/${name}.mp4`]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${dir}/000.png`, '-q:v', '4', `home/${name}.jpg`]);
  await p.close(); console.log('clip', name);
}
if (what.includes('clips')) {
  // the aperture opens and closes: the sharp zone in the set view, the lens view and the strip all move together
  await clip('clip-aperture', 1200, 860, () => { __dof.preset(0); __dof.set('subject', 3.2); __dof.set('focus', 3.2); __dof.swap('set'); window.dispatchEvent(new Event('resize')); }, (k) => { __dof.st.N = +(1.4 * Math.pow(16 / 1.4, k)).toFixed(2); __dof.set('N', __dof.st.N); }, '#app', 64);
  // a focus pull through the lens
  await clip('clip-focus', 1280, 900, () => { __dof.preset(0); __dof.set('f', 70); __dof.set('N', 1.4); __dof.set('subject', 3.2); __dof.st.link = false; __dof.swap('lens'); }, (k) => { __dof.set('focus', +(0.9 * Math.pow(3.2 / 0.9, k)).toFixed(3)); }, 'LENS', 64);
  // zooming from wide to tele at the same aperture
  await clip('clip-zoom', 1280, 900, () => { __dof.preset(0); __dof.set('N', 2); __dof.set('subject', 4); __dof.set('focus', 4); __dof.swap('lens'); }, (k) => { __dof.set('f', Math.round(24 * Math.pow(135 / 24, k))); }, 'LENS', 64);
}
if (what.includes('stills')) {
  // the same frame at f/1.8 and f/11, for the before-and-after slider
  const p = await open(1200, 800); await p.addStyleTag({ content: CLEAN });
  await p.evaluate(() => { __dof.preset(0); __dof.set('f', 85); __dof.set('subject', 3); __dof.set('focus', 3); __dof.swap('lens'); });
  for (const N of [1.8, 11]) { await p.evaluate((N) => __dof.set('N', N), N); await frame(p, `/tmp/still-${N}.png`, 'LENS'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `/tmp/still-${N}.png`, '-q:v', '3', `home/f${String(N).replace('.', '')}.jpg`]); }
  await p.close(); console.log('stills');
}
if (what.includes('hero')) {
  // the hero's aperture ring: one frame per stop, same shot
  fs.mkdirSync('home/hero', { recursive: true });
  const p = await open(1200, 800); await p.addStyleTag({ content: CLEAN });
  await p.evaluate(() => { __dof.preset(0); __dof.set('f', 85); __dof.set('subject', 3); __dof.set('focus', 3); __dof.swap('lens'); });
  for (const N of [1.4, 2, 2.8, 4, 5.6, 8, 11, 16]) { await p.evaluate((N) => __dof.set('N', N), N); await frame(p, `/tmp/hero-${N}.png`, 'LENS'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `/tmp/hero-${N}.png`, '-vf', 'scale=1020:-2', '-q:v', '4', `home/hero/${String(N).replace('.', '')}.jpg`]); }
  await p.close(); console.log('hero');
}
if (what.includes('shots')) {
  const p = await open(1080, 720); await p.addStyleTag({ content: CLEAN }); const out = [];
  for (let i = 0; i < 10; i++) {
    await p.evaluate((i) => { __dof.preset(i); __dof.swap('lens'); }, i); await p.waitForTimeout(600);
    await frame(p, `/tmp/shot-${i}.png`, 'LENS');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `/tmp/shot-${i}.png`, '-vf', 'scale=720:-2', '-q:v', '4', `home/shots/${i}.jpg`]);
    await p.waitForTimeout(500);
    out.push(await p.evaluate(() => ({ hash: location.hash.slice(1), info: document.getElementById('lfInfo').textContent, name: document.querySelector('#presets .on b')?.textContent || '' })));
  }
  fs.writeFileSync('home/shots.json', JSON.stringify(out, null, 1)); await p.close(); console.log('shots');
}
await b.close();
