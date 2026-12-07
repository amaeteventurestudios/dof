# Amaete DoF Simulator: working notes for Claude Code

A 3D depth of field simulator at dof-simulator.amaete.com: a street set with a camera and a subject, a see-through sharp zone that grows and shrinks with the lens settings, and a "through the lens" view with real blur and bokeh. Read `docs/HANDOFF.md` first.

- Static site, no build step. Three.js r160 vendored in `vendor/three/`; never load it from a CDN.
- `js/optics.js` is the maths (thin lens, hyperfocal, near/far, blur disc, crop, diffraction). No three.js, so Node tests it: `node tools/test-optics.mjs`. The blur shader in `js/dof.js` uses the same formula; change both together.
- The lens view shows real photos (owner, 2026-12-06: no drawn people): cut-out subjects and backdrops from Pexels in `photos/` (Pexels licence, credited in the footer). Subjects were cut out with rembg (isnet-general-use) and saved as WebP. Both cameras see one world: photos (layer 0) and the street (layer 2); helpers and distance markers are layer 1, set view only. The backdrop photo's horizon (`hz` in BACKDROPS) sits at the camera's eye level so its ground meets the street. Owner rule (2026-12-06): whatever the set view shows, the lens view must show too.
- Our own design and words. The reference sites (dofsimulator.net, jherr/depth-of-field) were looked at for features only; no code, art or text copied.
- Public content never mentions USG companies or Palasora. Brand is "Amaete DoF Simulator"; no full author name.
- Phone-first, but check the owner's screens: iMac 1920x1080, 16" laptop 1728x1117, phone 390x664 (and 390x844, 844x390). Never let 3D art cover text; centre headings on phones. Respect prefers-reduced-motion.
- US units (feet) by default, metres on the chip.

- Landing page at `/` (`index.html`, `css/home.css`, `js/home.js`); the simulator lives at `/app/` (`app/index.html`). Old links with settings in the hash (`/#f=...`) forward to `/app/`. Every picture and clip on the landing page is rendered by the simulator: `node tools/media.mjs clips,stills,hero,shots` writes `home/`. Re-run it after changing the look. `node tools/shot-home.mjs` checks the landing page at each size (headings must stay on one line).
- The depth of field strip under the stage (`drawBar` in js/app.js) is the shot seen from the side: drag the camera, subject, focus line and background. Saved setups live in localStorage (`dof.saved`).

## Testing
Serve the repo root (`python3 -m http.server 8870`), then `node tools/shot.mjs /tmp/shots` (`SIZES=imac,laptop,lap,phone,phonel,land`, `ACT="__dof.preset(6)"`). It prints console errors (the SwiftShader "GPU stall" warning is harmless). `node tools/og.mjs` remakes `og.png`.
`node tools/walk.mjs /tmp/walk` (SIZES=laptop,phone) presses every control like a person, screenshots after each, and checks the lens view, strip and panel agree. Run it before every push.
`window.__dof`: `st`, `cur`, `set(key, value)`, `preset(i)`, `swap('lens'|'set')`, `settle()`, `render()`, `compute()`. Use `?still` in headless runs.
