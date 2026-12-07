// Screenshots at the owner's screens, with console errors.
// node tools/shot.mjs [out] ; env SIZES=imac,laptop,phone,land  BASE=http://localhost:8870  ACT="js" HASH="f=85&..."
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const out = process.argv[2] || '/tmp/dof';
const BASE = process.env.BASE || 'http://localhost:8870';
const SIZES = { imac: [1920, 1080], laptop: [1728, 1117], lap: [1280, 800], phone: [390, 664], phonel: [390, 844], land: [844, 390] };
const pick = (process.env.SIZES || 'imac,laptop,phone').split(',');
import fs from 'fs'; fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const k of pick) {
  const [w, h] = SIZES[k]; const mob = w < 900 && k !== 'lap';
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: mob, hasTouch: mob });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 300)); });
  page.on('pageerror', e => errs.push('PAGE ' + e.message));
  await page.goto(`${BASE}/app/?still${process.env.Q || ''}#${process.env.HASH || ''}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__dof, null, { timeout: 60000 }); await page.waitForTimeout(1500);
  if (process.env.ACT) { await page.evaluate(process.env.ACT); await page.waitForTimeout(1500); }
  await page.evaluate(() => { __dof.settle(); __dof.render(); __dof.render(); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${k}.png` });
  if (process.env.FULL) await page.screenshot({ path: `${out}/${k}-full.png`, fullPage: true });
  console.log(k, errs.length ? errs.join('\n  ') : 'no console errors');
  await ctx.close();
}
await browser.close();
