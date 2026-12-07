// Makes og.png (1200x630) from the live lens view. Server running on BASE.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const BASE = process.env.BASE || 'http://localhost:8870';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await p.goto(`${BASE}/app/?still`); await p.waitForFunction(() => window.__dof);
await p.addStyleTag({ content: `.top,.panel,.viewtag,.stagebtns,.dofbar,.lensframe{display:none!important}.app{grid-template-columns:1fr!important;height:630px!important}
#og{position:fixed;left:56px;top:50%;transform:translateY(-50%);z-index:99;font-family:Inter,system-ui,sans-serif;color:#f3efe8;text-shadow:0 2px 20px rgba(0,0,0,.6)}
#og b{display:block;font-size:68px;font-weight:900;letter-spacing:-.03em;line-height:1}#og span{display:block;font-size:24px;font-weight:600;margin-top:12px;color:#47e0a8}
#og i{display:block;font-style:normal;font-size:16px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#e3643f;margin-bottom:10px}` });
await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div id="og"><i>Amaete</i><b>Depth of Field<br>Simulator in 3D</b><span>See what stays sharp. Look through the lens.</span></div>'); __dof.preset(0); __dof.st.yaw = 0.09; __dof.set('f', 70); __dof.set('N', 1.4); __dof.set('subject', 3.2); __dof.set('focus', 3.2); __dof.swap('lens'); window.dispatchEvent(new Event('resize')); });
await p.waitForTimeout(2500);
await p.evaluate(() => { __dof.settle(); __dof.og0(); __dof.render(); __dof.render(); });
await p.waitForTimeout(500);
await p.screenshot({ path: 'og.png' });
await b.close();
