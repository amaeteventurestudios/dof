# Amaete DoF Simulator: working notes for Claude Code

A 3D depth of field simulator at dof-simulator.amaete.com: a street set with a camera and a subject, a see-through sharp zone that grows and shrinks with the lens settings, and a "through the lens" view with real blur and bokeh. Read `docs/HANDOFF.md` first.

- Static site, no build step. Three.js r160 vendored in `vendor/three/`; never load it from a CDN.
- `js/optics.js` is the maths (thin lens, hyperfocal, near/far, blur disc, crop, diffraction). No three.js, so Node tests it: `node tools/test-optics.mjs`. The blur shader in `js/dof.js` uses the same formula; change both together.
- The lens view shows real photos (owner, 2026-12-06: no drawn people): cut-out subjects and backdrops from Pexels in `photos/` (Pexels licence, credited in the footer). Subjects were cut out with rembg (isnet-general-use) and saved as WebP. The 3D street around them is only for the set view (layer 2); the lens camera sees layer 0 (the photos).
- Our own design and words. The reference sites (dofsimulator.net, jherr/depth-of-field) were looked at for features only; no code, art or text copied.
- Public content never mentions USG companies or Palasora. Brand is "Amaete DoF Simulator"; no full author name.
- Phone-first, but check the owner's screens: iMac 1920x1080, 16" laptop 1728x1117, phone 390x664 (and 390x844, 844x390). Never let 3D art cover text; centre headings on phones. Respect prefers-reduced-motion.
- US units (feet) by default, metres on the chip.

## Testing
Serve the repo root (`python3 -m http.server 8870`), then `node tools/shot.mjs /tmp/shots` (`SIZES=imac,laptop,lap,phone,phonel,land`, `ACT="__dof.preset(6)"`). It prints console errors (the SwiftShader "GPU stall" warning is harmless). `node tools/og.mjs` remakes `og.png`.
`window.__dof`: `st`, `cur`, `set(key, value)`, `preset(i)`, `swap('lens'|'set')`, `settle()`, `render()`, `compute()`. Use `?still` in headless runs.
