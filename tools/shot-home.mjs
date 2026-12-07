// Landing page screenshots: each size, full page, plus console errors. node tools/shot-home.mjs [out]
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const out = process.argv[2] || '/tmp/home'; fs.mkdirSync(out, { recursive: true });
const BASE = process.env.BASE || 'http://localhost:8870';
const SIZES = { imac: [1920, 1080], laptop: [1728, 1117], lap: [1280, 800], phone: [390, 664], land: [844, 390] };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const k of (process.env.SIZES || 'imac,laptop,phone').split(',')) {
  const [w, h] = SIZES[k]; const mob = w < 900;
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: mob, hasTouch: mob });
  const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE + '/', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/${k}-hero.png` });
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } document.querySelectorAll('[data-rv]').forEach(e => e.classList.add('in')); scrollTo(0, 0); });
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/${k}-full.png`, fullPage: true });
  const over = await p.evaluate(() => [...document.querySelectorAll('h1,h2,h3')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth).map(e => e.textContent.slice(0, 40)));
  const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  console.log(k, errs.length ? 'ERRORS ' + errs.join(' | ') : 'no console errors', over.length ? 'OVERFLOW: ' + over.join(', ') : '', wide ? 'PAGE WIDER THAN SCREEN' : '');
  await p.close();
}
await b.close();
