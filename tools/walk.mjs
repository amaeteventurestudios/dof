// Walk through every control the way a person would, and screenshot the set view with its picture-in-picture
// (desktop) or the lens and set views (phone) after each one. Checks that the lens view, the strip and the panel agree.
// node tools/walk.mjs [out]  env SIZES=laptop,phone  BASE=http://localhost:8870
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const out = process.argv[2] || '/tmp/walk';
const BASE = process.env.BASE || 'http://localhost:8870';
const SIZES = { imac: [1920, 1080], laptop: [1728, 1117], lap: [1280, 800], phone: [390, 664], land: [844, 390] };
fs.mkdirSync(out, { recursive: true });
const range = (id, t) => `(() => { const r = document.getElementById('${id}'); r.value = Math.round(${t} * r.max); r.dispatchEvent(new Event('input', { bubbles: true })); })()`;
const click = (sel) => `document.querySelector(${JSON.stringify(sel)}).click()`;
const STEPS = [
  ['start', ''],
  ['focal-14mm', range('rF', 0.21)], ['focal-400mm', range('rF', 0.88)], ['focal-50mm', range('rF', 0.45)],
  ['aperture-f1.4', range('rN', 0.1)], ['aperture-f16', range('rN', 0.75)], ['aperture-f2', range('rN', 0.2)],
  ['subject-near', range('rD', 0.35)], ['subject-far', range('rD', 0.7)], ['subject-mid', range('rD', 0.5)],
  ['focus-in-front', range('rS', 0.3)], ['focus-back-on-subject', click('#lockBtn')],
  ['background-close', range('rB', 0.25)], ['background-far', range('rB', 0.8)],
  ['sensor-phone', click('#sensors button[data-id="phone"]')], ['sensor-mft', click('#sensors button[data-id="mft"]')], ['sensor-medium', click('#sensors button[data-id="mf"]')], ['sensor-full', click('#sensors button[data-id="ff"]')],
  ['subject-dog', click('#subjects button[data-k="dog"]')], ['subject-flower', click('#subjects button[data-k="flower"]')], ['subject-person', click('#subjects button[data-k="person"]')],
  ['bokeh-6', click('#blades button[data-b="6"]')],
  ['look-toggle-1', click('#tLook')], ['look-toggle-2', click('#tLook')],
  ['show-sharp', click('#tPeak')], ['show-sharp-off', click('#tPeak')],
  ['strip-drag-subject', 'DRAG:dbSub:0.3'], ['strip-drag-camera', 'DRAG:dbCam:0.15'], ['strip-drag-focus', 'DRAG:dbFocus:-0.08'], ['strip-drag-bg', 'DRAG:dbBg:0.1'],
  ['strip-zoom', click('#dbZoom')], ['strip-zoom-off', click('#dbZoom')],
  ['save-setup', click('#saveBtn')], ['preset-portrait', click('#presets button:nth-child(1)')], ['load-saved', click('#savedList .row')],
  ...Array.from({ length: 10 }, (_, i) => [`preset-${i}`, `__dof.preset(${i})`]),
];
const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
for (const k of (process.env.SIZES || 'laptop,phone').split(',')) {
  const [w, h] = SIZES[k]; const mob = w < 900;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: mob, hasTouch: mob });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => errs.push('PAGE ' + e.message));
  await page.goto(`${BASE}/app/?still`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__dof, null, { timeout: 60000 }); await page.waitForTimeout(1500);
  await page.evaluate(() => localStorage.removeItem('dof.saved'));
  const shot = async (name) => {
    await page.evaluate(() => { __dof.settle(); __dof.render(); __dof.render(); });
    await page.waitForTimeout(250);
    if (mob) {
      await page.evaluate(() => { scrollTo(0, 0); __dof.swap('lens'); __dof.settle(); __dof.render(); __dof.render(); });
      await page.waitForTimeout(250); await page.screenshot({ path: `${out}/${k}-${name}-lens.png` });
      await page.evaluate(() => { __dof.swap('set'); __dof.settle(); __dof.render(); __dof.render(); });
      await page.waitForTimeout(250); await page.screenshot({ path: `${out}/${k}-${name}-set.png` });
    } else {
      await page.evaluate(() => { __dof.swap('set'); __dof.settle(); __dof.render(); __dof.render(); });
      await page.waitForTimeout(250); await page.screenshot({ path: `${out}/${k}-${name}.png` });
    }
    // agreement checks
    const c = await page.evaluate(() => {
      const st = __dof.st, R = __dof.compute(), L = __dof.lensCam;
      const t = id => document.getElementById(id).textContent;
      return { st: { ...st }, lensLayers: L.layers.mask, info: t('lfInfo'), stripTot: t('dbTot'), panelTot: t('sTotal'), stripNear: t('dbNear'), panelNear: t('sNear'), look: __dof.W.look, peak: st.peak };
    });
    if (!(c.lensLayers & 4)) problems.push(`${k} ${name}: lens does not see the street`);
    if (!c.info.startsWith(`${c.st.f} mm`)) problems.push(`${k} ${name}: lens label "${c.info}" vs ${c.st.f} mm`);
    if (c.stripNear !== c.panelNear) problems.push(`${k} ${name}: strip near ${c.stripNear} vs panel ${c.panelNear}`);
    if (c.look !== c.st.look) problems.push(`${k} ${name}: look ${c.look} vs state ${c.st.look}`);
    console.log(k, name.padEnd(24), `${c.st.f}mm f/${c.st.N} subj ${c.st.subject} focus ${c.st.focus} bg ${c.st.bg} ${c.st.sensor} ${c.st.kind} ${c.st.look}${c.peak ? ' peak' : ''}`);
  };
  for (const [name, act] of STEPS) {
    if (only && !only.test(name)) continue;
    if (act.startsWith('DRAG:')) {
      const [, id, frac] = act.split(':');
      await page.evaluate(() => scrollTo(0, 0));
      const el = await page.$('#' + id); await el.scrollIntoViewIfNeeded();
      const b = await el.boundingBox(); const sc = await (await page.$('#dbScene')).boundingBox();
      const x0 = id === 'dbFocus' ? b.x + b.width / 2 : b.x + b.width / 2, y0 = b.y + b.height * 0.6;
      await page.mouse.move(x0, y0); await page.mouse.down();
      for (let i = 1; i <= 5; i++) await page.mouse.move(x0 + sc.width * +frac * i / 5, y0);
      await page.mouse.up();
      if (mob) await page.evaluate(() => scrollTo(0, 0));
    } else if (act) { await page.evaluate(act); }
    await page.waitForTimeout(300);
    await shot(name);
  }
  console.log(k, errs.length ? 'ERRORS\n  ' + errs.join('\n  ') : 'no console errors');
  await ctx.close();
}
await browser.close();
console.log(problems.length ? 'PROBLEMS\n' + problems.join('\n') : 'all checks agree');
