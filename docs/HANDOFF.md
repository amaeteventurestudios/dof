# Handoff: Amaete DoF Simulator

Built 2026-12-06. Live address: dof-simulator.amaete.com (shared Oracle server, through the noveniqe deploy desk: `deploy/sites3d/sites.json`, id `dof`, repo `dof`, no sign-in).

## What is on the page
- Stage: Set view (orbit, drag the subject, sharp zone as a green frustum slice, amber blur regions before and after, focus plane, hyperfocal ring, distance posts every few metres) and Lens view (what the camera sees, with physical blur). On desktop the other view sits as a picture in picture; on phones one view at a time, Lens first.
- Tap in the Lens view to focus on anything (focus unlinks from the subject; the ruler shows a second green knob).
- Distance ruler (log scale, camera to infinity): sharp band, subject knob and focus knob you can drag, hyperfocal marker.
- Panel: summary (near, far, total, front/behind split), ten preset shots, focal length (log slider with detents), aperture (third stops), focus distance with a link to the subject, subject distance when unlinked, nine sensors (changing sensor keeps the framing by scaling the focal length), subject (person, dog, flower), bokeh shape (round, 9 or 6 blades), facts (hyperfocal with "focus there", angle of view and frame size, background blur, full-frame equivalent, diffraction), sharpness standard (circle of confusion: diagonal / 1000, 1442 or 3000).
- Chips: focus peaking, dusk or daylight, reframe. Share copies a link with every setting in the hash.
- Guide below the app: four animated cards and four words to know, then the footer.

## Photos (2026-12-06)
The owner asked for real pictures instead of drawn ones. `photos/person.webp`, `dog.webp`, `flower.webp` are Pexels photos cut out with rembg; `night.jpg` (plaza with string lights) and `day.jpg` (tree-lined street) are the backdrops. In `js/scene.js` each subject is a card standing at the subject distance (real height, face position `fx`, `fy`), and the backdrop is a wall at the background distance (a 60 degree view at that distance, grown if the lens sees more); its bright lights are lifted so they bloom into bokeh. The card turns to face the set camera only while the set view draws. Background distance has its own slider and each preset sets it.

## How the blur works (`js/dof.js`)
Scene to a HalfFloat target with depth. Per pixel, blur radius = 0.5 * (f/N) * f/(S - f) * |D - S| / D mm, converted to pixels by sensor width. Half resolution: prep (colour + signed radius), 8x8 tile max, 3x3 neighbour max, a golden-spiral gather (96 samples desktop, 44 on touch) shaped by the blade count, where a sample behind the pixel is clamped to the pixel's own radius so background never bleeds over a sharp subject while blurred foreground does spread. Then a small fill pass and the full-resolution composite (ACES, sRGB, vignette, focus peaking). The lens image is cached and only re-blurred when something it sees changes.

## Ideas not built yet
Saved settings to compare side by side, portrait orientation, teleconverters, a studio backdrop scene, more subjects, narration.
