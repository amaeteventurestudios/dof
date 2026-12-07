// The set: a pedestrian street that runs away from the camera, with lamps, string lights, trees,
// distance markers and a subject. 1 unit = 1 metre. The camera stands at the origin and looks down -z.
// Layer 0: what the lens sees. Layer 1: set-view helpers only (camera model, sharp zone, frustum).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o });

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function pavingTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#8d8479'; g.fillRect(0, 0, w, h);
    const n = 8, s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = 128 + (rnd() - 0.5) * 22;
      g.fillStyle = `rgb(${v + 12},${v + 4},${v - 6})`;
      const off = (y % 2) * s / 2;
      g.fillRect(x * s + off + 2, y * s + 2, s - 4, s - 4);
      g.fillRect(x * s + off + 2 - w, y * s + 2, s - 4, s - 4);
    }
  });
}

function windowTex(seed) {
  let s = seed;
  const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const cols = 4, rows = 8;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (r() < 0.42) continue;
      const warm = r();
      g.fillStyle = warm < 0.7 ? `hsl(${32 + r() * 12},90%,${55 + r() * 20}%)` : `hsl(${200 + r() * 20},40%,${60 + r() * 15}%)`;
      g.fillRect(x * w / cols + 14, y * h / rows + 14, w / cols - 28, h / rows - 26);
    }
  });
}

function facadeTex(seed, base) {
  let s = seed;
  const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const cols = 4, rows = 8;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      g.fillStyle = 'rgba(20,24,32,.85)';
      g.fillRect(x * w / cols + 12, y * h / rows + 12, w / cols - 24, h / rows - 22);
      g.fillStyle = 'rgba(255,255,255,.08)';
      g.fillRect(x * w / cols + 10, y * h / rows + h / rows - 12, w / cols - 20, 3);
    }
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, w, 6);
  });
}

function labelTex(text, { bg = '#f5efe6', fg = '#1d1a17', w = 256, h = 128, font = 72 } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill();
    g.fillStyle = fg; g.font = `800 ${font}px Inter, system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4);
  });
}

// ---------- subjects: real photos (Pexels), cut out, standing as cards ----------
// h: real height in metres; fx, fy: where the face is in the picture (0..1 from left, from top); base: stand height.
// files live at the site root; this module is at /js/, so paths work from any page
const ROOT = new URL('../', import.meta.url).href;
export const SUBJECTS = {
  person: { src: ROOT + 'photos/person.webp', h: 1.78, fx: 0.5, fy: 0.075, name: 'Person' },
  dog: { src: ROOT + 'photos/dog.webp', h: 0.82, fx: 0.22, fy: 0.13, name: 'Dog' },
  flower: { src: ROOT + 'photos/flower.webp', h: 0.68, fx: 0.235, fy: 0.29, base: 0.78, name: 'Flower' },
};
// hz: the photo's horizon (eye level) as a fraction from the top, so its ground lines up with the street's
export const BACKDROPS = { dusk: { src: ROOT + 'photos/night.jpg', hz: 0.6 }, day: { src: ROOT + 'photos/day.jpg', hz: 0.68 } };
const loader = new THREE.TextureLoader();
const texCache = {};
function photoTex(src, onLoad) {
  if (texCache[src]) { if (texCache[src].image) queueMicrotask(() => onLoad?.()); else texCache[src].userData.wait.push(onLoad); return texCache[src]; }
  const t = loader.load(src, () => { for (const f of t.userData.wait) f?.(); });
  t.userData.wait = [onLoad];
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  texCache[src] = t; return t;
}

function photoSubject(kind, onLoad) {
  const S = SUBJECTS[kind] || SUBJECTS.person;
  const g = new THREE.Group();
  const card = new THREE.Group(); g.add(card);
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  const base = S.base || 0;
  const tex = photoTex(S.src, () => {
    const asp = tex.image.width / tex.image.height;
    const w = S.h * asp;
    mesh.scale.set(w, S.h, 1);
    mesh.position.set((0.5 - S.fx) * w, base + S.h / 2, 0);
    onLoad?.();
  });
  mat.map = tex;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
  mesh.castShadow = true;
  card.add(mesh);
  if (base) { // a plinth for the vase
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, base, 32), std('#e9e1d6', { roughness: 0.5 }));
    pl.position.y = base / 2; pl.castShadow = true; card.add(pl);
  }
  g.userData = { eye: base + S.h * (1 - S.fy), height: base + S.h, front: 0, name: S.name, card };
  return g;
}

// ---------- the street ----------
export function buildSet(scene) {
  const W = {};
  const L0 = new THREE.Group(); scene.add(L0);

  // sky dome
  const skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top, mid, bot; varying vec3 vP; void main(){ float y = vP.y; vec3 c = y > 0. ? mix(mid, top, pow(clamp(y*2.2,0.,1.),0.7)) : mix(mid, bot, clamp(-y*6.,0.,1.)); gl_FragColor = vec4(c,1.); }',
  }));
  sky.renderOrder = -1;
  scene.add(sky);
  W.sky = skyU;

  // ground: paving down the middle, darker beds to the sides
  const pave = pavingTex(); pave.wrapS = pave.wrapT = THREE.RepeatWrapping; pave.repeat.set(4, 120);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 480), std('#ffffff', { map: pave, roughness: 0.92 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0, -200); ground.receiveShadow = true; L0.add(ground);
  const curb = std('#6b655d');
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 480), curb); c.position.set(s * 7.15, 0.06, -200); c.receiveShadow = true; L0.add(c);
  }
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(400, 900), std('#3d3a35', { roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.set(0, -0.01, -300); outer.receiveShadow = true; L0.add(outer);

  // buildings on both sides
  const facades = ['#c9b8a2', '#a98f78', '#8e9aa3', '#b99b84', '#d6cbb9', '#7e7468'];
  W.windows = [];
  let z = 14;
  let k = 0;
  while (z > -330) {
    const d = 9 + rnd() * 9;
    for (const s of [-1, 1]) {
      const h = 9 + rnd() * 16, depth = 10;
      const base = facades[(k + (s > 0 ? 3 : 0)) % facades.length];
      const ft = facadeTex(1000 + k * 7 + s, base); ft.wrapS = ft.wrapT = THREE.RepeatWrapping;
      const wt = windowTex(2000 + k * 13 + s); wt.wrapS = wt.wrapT = THREE.RepeatWrapping;
      const floors = Math.round(h / 3.2), bays = Math.max(1, Math.round(d / 3.4));
      ft.repeat.set(bays / 4, floors / 8); wt.repeat.set(bays / 4, floors / 8);
      const mat = std('#ffffff', { map: ft, emissiveMap: wt, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: 0.85 });
      const side = std(base, { roughness: 0.9 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(depth, h, d - 0.4), [s < 0 ? mat : side, s < 0 ? side : mat, side, side, side, side]);
      b.position.set(s * (7.3 + depth / 2), h / 2, z - d / 2); b.castShadow = true; b.receiveShadow = true; L0.add(b);
      // cornice
      const cn = new THREE.Mesh(new THREE.BoxGeometry(depth + 0.5, 0.35, d - 0.2), std('#e8e0d3'));
      cn.position.set(b.position.x - s * 0.25, h + 0.17, b.position.z); L0.add(cn);
      // awning on the ground floor
      if (rnd() < 0.6) {
        const aw = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, d - 1.6), std(['#d4583f', '#2f5d62', '#e2b04a', '#5a4b8a'][k % 4], { roughness: 0.7 }));
        aw.position.set(s * 6.65, 2.9, z - d / 2); aw.rotation.z = s * 0.25; aw.castShadow = true; L0.add(aw);
      }
      W.windows.push(mat);
    }
    z -= d; k++;
  }

  // lamp posts with glowing heads
  const poleMat = std('#2a2c30', { metalness: 0.6, roughness: 0.4 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: '#ffe2b0', emissive: new THREE.Color('#ffc979'), emissiveIntensity: 6 });
  W.bulbs = [bulbMat];
  for (let i = 0; i < 26; i++) {
    const zz = -5 - i * 11;
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(s * 5.6, 0, zz + (s > 0 ? 5.5 : 0));
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 4.2, 10), poleMat); p.position.y = 2.1; p.castShadow = true; g.add(p);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.05), poleMat); arm.position.set(-s * 0.3, 4.15, 0); g.add(arm);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), bulbMat); head.position.set(-s * 0.62, 4.0, 0); g.add(head);
      L0.add(g);
    }
  }

  // string lights across the street: hundreds of tiny bulbs, the best bokeh in the scene
  const sMat = new THREE.MeshStandardMaterial({ color: '#fff2d0', emissive: new THREE.Color('#ffd27a'), emissiveIntensity: 9 });
  const sMat2 = new THREE.MeshStandardMaterial({ color: '#d8f0ff', emissive: new THREE.Color('#9fd8ff'), emissiveIntensity: 7 });
  W.bulbs.push(sMat, sMat2);
  const bulb = new THREE.SphereGeometry(0.045, 8, 6);
  const per = 26, spans = 22;
  const ib = new THREE.InstancedMesh(bulb, sMat, per * spans), ib2 = new THREE.InstancedMesh(bulb, sMat2, per * spans);
  const wire = [];
  const m4 = new THREE.Matrix4();
  let n1 = 0, n2 = 0;
  for (let j = 0; j < spans; j++) {
    const zz = -9 - j * 8.5, x0 = -7.2, x1 = 7.2, top = 5.6, sag = 1.1;
    for (let i = 0; i <= 40; i++) { const t = i / 40; wire.push(new THREE.Vector3(x0 + (x1 - x0) * t, top - sag * 4 * t * (1 - t), zz + (j % 2 ? 1.2 : -1.2) * Math.sin(t * Math.PI))); }
    wire.push(null);
    for (let i = 0; i < per; i++) {
      const t = (i + 0.5) / per;
      m4.makeTranslation(x0 + (x1 - x0) * t, top - sag * 4 * t * (1 - t) - 0.06, zz + (j % 2 ? 1.2 : -1.2) * Math.sin(t * Math.PI));
      if ((i + j) % 5 === 0) ib2.setMatrixAt(n2++, m4); else ib.setMatrixAt(n1++, m4);
    }
  }
  ib.count = n1; ib2.count = n2; L0.add(ib, ib2);
  const pts = []; for (let i = 0; i < wire.length - 1; i++) if (wire[i] && wire[i + 1]) pts.push(wire[i], wire[i + 1]);
  L0.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#1b1b1d' })));

  // trees in planters
  const leaf = [std('#3f6b3a', { flatShading: true }), std('#56803f', { flatShading: true }), std('#2f5a3a', { flatShading: true })];
  const trunk = std('#4a3626');
  const planter = std('#cfc5b6', { roughness: 0.7 });
  for (let i = 0; i < 18; i++) {
    for (const s of [-1, 1]) {
      const zz = -10 - i * 14 + (s > 0 ? 7 : 0);
      const g = new THREE.Group(); g.position.set(s * 3.6, 0, zz);
      const pl = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.5, 1.3, 2, 0.06), planter); pl.position.y = 0.25; pl.castShadow = pl.receiveShadow = true; g.add(pl);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 2.2, 8), trunk); tr.position.y = 1.5; tr.castShadow = true; g.add(tr);
      for (let c = 0; c < 4; c++) {
        const r = 0.6 + rnd() * 0.5;
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaf[(i + c) % 3]);
        b.position.set((rnd() - 0.5) * 0.9, 2.7 + rnd() * 0.9, (rnd() - 0.5) * 0.9); b.castShadow = true; g.add(b);
      }
      L0.add(g);
    }
  }

  // benches and bollards for scale
  const wood = std('#8a5a35'), iron = std('#2a2c30', { metalness: 0.5, roughness: 0.5 });
  for (let i = 0; i < 9; i++) {
    const zz = -16 - i * 26, s = i % 2 ? 1 : -1;
    const g = new THREE.Group(); g.position.set(s * 4.9, 0, zz); g.rotation.y = s * Math.PI / 2;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 0.45), wood); seat.position.y = 0.45; seat.castShadow = true; g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.4, 0.05), wood); back.position.set(0, 0.75, -0.2); back.castShadow = true; g.add(back);
    for (const x of [-0.8, 0.8]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.45), iron); l.position.set(x, 0.22, 0); g.add(l); }
    L0.add(g);
  }

  // distance markers: little number stands on the right edge of the walk, plus a tape line on the ground
  W.markers = new THREE.Group(); L0.add(W.markers);
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 300), new THREE.MeshStandardMaterial({ color: '#f1ebe1', roughness: 0.6 }));
  tape.rotation.x = -Math.PI / 2; tape.position.set(1.9, 0.003, -150); L0.add(tape); W.tape = tape;
  W.markerList = [];
  for (const m of [1, 2, 3, 4, 5, 7, 10, 15, 20, 30, 50, 100]) {
    const g = new THREE.Group(); g.position.set(1.9, 0, -m);
    const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.035), new THREE.MeshStandardMaterial({ color: '#f1ebe1' }));
    tick.rotation.x = -Math.PI / 2; tick.position.y = 0.004; g.add(tick);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 8), iron); post.position.y = 0.21; g.add(post);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshStandardMaterial({ map: labelTex(`${m} m`), roughness: 0.6 }));
    plate.position.set(0, 0.48, 0.01); g.add(plate);
    plate.userData.m = m;
    W.markerList.push({ m, plate, g });
    W.markers.add(g);
  }
  W.setMarkerUnits = (units) => {
    for (const k of W.markerList) {
      const ft = k.m / 0.3048;
      k.plate.material.map?.dispose();
      k.plate.material.map = labelTex(units === 'imperial' ? `${ft < 10 ? ft.toFixed(1) : Math.round(ft)} ft` : `${k.m} m`, { font: units === 'imperial' ? 60 : 72 });
      k.plate.material.needsUpdate = true;
    }
  };

  // lights
  W.hemi = new THREE.HemisphereLight('#9fb6d8', '#3a3026', 0.6); scene.add(W.hemi);
  W.sun = new THREE.DirectionalLight('#ffd7a8', 2.2);
  W.sun.castShadow = true; W.sun.shadow.mapSize.set(2048, 2048); W.sun.shadow.bias = -0.0004; W.sun.shadow.normalBias = 0.02;
  const sc = W.sun.shadow.camera; sc.left = -12; sc.right = 12; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 80;
  scene.add(W.sun, W.sun.target);
  W.key = new THREE.SpotLight('#ffe6c4', 0, 30, 0.42, 1, 1); // a soft key light on the subject at dusk
  scene.add(W.key, W.key.target);
  scene.fog = new THREE.Fog('#2a3350', 60, 420);
  W.fog = scene.fog;

  // the street and the photos are one world: both cameras see layers 0 and 2. Distance markers are set-view helpers (layer 1).
  L0.traverse(o => o.layers.set(2));
  sky.layers.set(2);
  W.markers.traverse(o => o.layers.set(1)); W.tape.layers.set(1);

  // the subject: a photo card
  W.subjectHolder = new THREE.Group(); scene.add(W.subjectHolder);
  W.setSubject = (kind, onLoad) => {
    W.subjectHolder.clear();
    const s = photoSubject(kind, onLoad);
    W.subjectHolder.add(s);
    W.subject = s;
    return s;
  };

  // the backdrop: a photo wall at the background distance, with its bright lights lifted so they bloom into bokeh
  const bdU = { map: { value: null }, uBoost: { value: 3 } };
  W.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: bdU, fog: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D map; uniform float uBoost; varying vec2 vUv;
      vec3 lin(vec3 c){ return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
      void main(){
        vec3 s = texture2D(map, vUv).rgb;
        vec3 c = lin(s);
        float l = max(s.r, max(s.g, s.b));
        c *= 1. + uBoost * pow(smoothstep(.78, 1., l), 2.);
        gl_FragColor = vec4(c, 1.);
      }`,
  }));
  scene.add(W.backdrop);
  W.setBackdrop = (look, onLoad) => {
    const B = BACKDROPS[look] || BACKDROPS.dusk;
    W.backdrop.userData.hz = B.hz;
    const t = photoTex(B.src, () => { W.backdrop.userData.asp = t.image.width / t.image.height; onLoad?.(); });
    bdU.map.value = t; bdU.uBoost.value = look === 'day' ? 1.2 : 4;
  };

  // looks: dusk (lights on, best bokeh) and day
  W.setLook = (look) => {
    const day = look === 'day';
    if (day) {
      skyU.top.value.set('#5b8fd1'); skyU.mid.value.set('#cfe3f4'); skyU.bot.value.set('#a99f92');
      W.hemi.color.set('#cfe2ff'); W.hemi.groundColor.set('#6b5d4c'); W.hemi.intensity = 1.1;
      W.sun.color.set('#fff1dc'); W.sun.intensity = 3.2;
      W.fog.color.set('#c9d8e6'); W.fog.near = 80; W.fog.far = 600;
      W.key.intensity = 0;
      W.setBackdrop?.('day', W.onPhoto);
      for (const m of W.windows) m.emissiveIntensity = 0;
      W.bulbs[0].emissiveIntensity = 0.4; W.bulbs[1].emissiveIntensity = 0.6; W.bulbs[2].emissiveIntensity = 0.5;
    } else {
      skyU.top.value.set('#141c3a'); skyU.mid.value.set('#d9775a'); skyU.bot.value.set('#3a2e2c');
      W.hemi.color.set('#7f93c0'); W.hemi.groundColor.set('#2c2420'); W.hemi.intensity = 0.55;
      W.sun.color.set('#ff9e6b'); W.sun.intensity = 1.1;
      W.fog.color.set('#3b3550'); W.fog.near = 50; W.fog.far = 380;
      W.key.intensity = 26;
      W.setBackdrop?.('dusk', W.onPhoto);
      for (const m of W.windows) m.emissiveIntensity = 2.4;
      W.bulbs[0].emissiveIntensity = 7; W.bulbs[1].emissiveIntensity = 12; W.bulbs[2].emissiveIntensity = 9;
    }
    W.look = look;
  };
  return W;
}

// ---------- set-view helpers (layer 1) ----------
export function buildHelpers(scene) {
  const H = new THREE.Group(); scene.add(H);
  const L1 = o => o.traverse(c => c.layers.set(1));

  // camera on a tripod
  const cam = new THREE.Group(); H.add(cam);
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.11, 0.08, 3, 0.015), std('#1d1e22', { roughness: 0.45, metalness: 0.3 }));
  cam.add(body);
  const grip = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.1, 0.06, 2, 0.012), std('#141416', { roughness: 0.8 })); grip.position.set(0.07, -0.005, -0.02); cam.add(grip);
  const hump = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.04, 0.06, 2, 0.01), std('#1d1e22')); hump.position.set(0, 0.07, 0); cam.add(hump);
  const lensMat = std('#18191c', { roughness: 0.35, metalness: 0.4 });
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 1, 28), lensMat); lens.rotation.x = Math.PI / 2; cam.add(lens);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.004, 8, 32), std('#d4583f', { emissive: new THREE.Color('#d4583f'), emissiveIntensity: 0.4 })); cam.add(ring);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.03, 28), new THREE.MeshStandardMaterial({ color: '#203040', metalness: 0.9, roughness: 0.05 })); cam.add(glass);
  const legs = new THREE.Group(); cam.add(legs);
  const legMat = std('#2a2b2f', { metalness: 0.5, roughness: 0.5 });
  H.userData.legs = [];
  for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.008, 1, 8), legMat); legs.add(l); H.userData.legs.push({ l, a: i / 3 * Math.PI * 2 + Math.PI / 6 }); }
  H.userData.cam = cam; H.userData.lens = lens; H.userData.ring = ring; H.userData.glass = glass;
  H.userData.setLens = (f, height) => {
    const len = 0.035 + Math.min(0.42, Math.log2(f / 8 + 1) * 0.045);
    const r = 0.03 + Math.min(0.05, f / 8000) ;
    lens.scale.set(r / 0.036, len, r / 0.036); lens.position.z = -0.04 - len / 2;
    ring.position.z = -0.04 - len * 0.85; ring.scale.setScalar(r / 0.036 * 1.05);
    glass.position.z = -0.04 - len - 0.001; glass.rotation.y = Math.PI; glass.scale.setScalar(r / 0.036);
    for (const { l, a } of H.userData.legs) {
      const foot = new THREE.Vector3(Math.cos(a) * height * 0.38, -height, Math.sin(a) * height * 0.38);
      const mid = foot.clone().multiplyScalar(0.5);
      l.position.copy(mid); l.scale.y = foot.length();
      l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), foot.clone().normalize().negate());
    }
  };

  // sharp zone: a frustum slice between near and far
  const zoneMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uT: { value: 0 }, uCol: { value: new THREE.Color('#47e0a8') }, uA: { value: 1 } },
    vertexShader: 'varying vec3 vW; varying vec3 vN; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform float uT; uniform vec3 uCol; uniform float uA; varying vec3 vW; varying vec3 vN;
      void main(){
        float scan = 0.5 + 0.5*sin(vW.z*6. + uT*3.);
        float grid = smoothstep(0.92,1.,abs(sin(vW.z*3.14159))) * 0.25;
        float a = (0.10 + 0.07*scan + grid) * uA;
        gl_FragColor = vec4(uCol, a);
      }`,
  });
  const zone = new THREE.Mesh(new THREE.BufferGeometry(), zoneMat); H.add(zone);
  const zoneEdge = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#7dffc9', transparent: true, opacity: 0.9, fog: false }));
  H.add(zoneEdge);
  // blurred regions before and after
  const blurMat = new THREE.MeshBasicMaterial({ color: '#ff8a5c', transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const front = new THREE.Mesh(new THREE.BufferGeometry(), blurMat); H.add(front);
  const back = new THREE.Mesh(new THREE.BufferGeometry(), blurMat); H.add(back);
  const frustum = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, fog: false })); H.add(frustum);
  // focus plane frame
  const focus = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffffff', fog: false })); H.add(focus);
  const focusFill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, fog: false })); H.add(focusFill);
  // hyperfocal ring on the ground
  const hyper = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 48), new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.9, side: THREE.DoubleSide, fog: false, depthWrite: false }));
  hyper.rotation.x = -Math.PI / 2; H.add(hyper);

  // a dashed line on the ground from the camera to the subject
  const lineMat = new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 0.25, gapSize: 0.18, transparent: true, opacity: 0.8, fog: false });
  const sline = new THREE.Line(new THREE.BufferGeometry(), lineMat); H.add(sline);

  function slice(z0, z1, hw, hh, y0) {
    // box-shaped frustum slice from distance z0 to z1; half extents grow linearly with distance (hw, hh per metre)
    const c = [];
    for (const z of [z0, z1]) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.push(new THREE.Vector3(sx * hw * z, y0 + sy * hh * z, -z));
    const idx = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];
    const pos = []; for (const i of idx) pos.push(c[i].x, c[i].y, c[i].z);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const e = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
    const ep = []; for (const i of e) ep.push(c[i].x, c[i].y, c[i].z);
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
    return { g, eg, c };
  }
  const CAP = 260;
  H.userData.update = ({ near, far, focus: s, subject, hw, hh, camY, hyper: Hd, t }) => {
    const n = Math.max(0.02, near), f = Math.min(isFinite(far) ? far : CAP, CAP);
    const z = slice(n, f, hw, hh, camY);
    zone.geometry.dispose(); zone.geometry = z.g;
    zoneEdge.geometry.dispose(); zoneEdge.geometry = z.eg;
    const fr = slice(0.05, n, hw, hh, camY); front.geometry.dispose(); front.geometry = fr.g;
    const bk = slice(f, CAP, hw, hh, camY); back.geometry.dispose(); back.geometry = bk.g; back.visible = f < CAP - 1;
    // outer frustum lines
    const fp = []; for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) fp.push(0, camY, 0, sx * hw * CAP, camY + sy * hh * CAP, -CAP);
    frustum.geometry.dispose(); frustum.geometry = new THREE.BufferGeometry(); frustum.geometry.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    const fc = []; for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) fc.push(a[0] * hw * s, camY + a[1] * hh * s, -s, b[0] * hw * s, camY + b[1] * hh * s, -s);
    focus.geometry.dispose(); focus.geometry = new THREE.BufferGeometry(); focus.geometry.setAttribute('position', new THREE.Float32BufferAttribute(fc, 3));
    focusFill.position.set(0, camY, -s); focusFill.scale.set(hw * s * 2, hh * s * 2, 1);
    hyper.visible = isFinite(Hd) && Hd < CAP; hyper.position.set(0, 0.02, -Hd);
    hyper.scale.setScalar(Math.max(0.5, Math.min(Hd * 0.06, 8)));
    sline.geometry.dispose(); sline.geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.015, 0), new THREE.Vector3(0, 0.015, -subject)]); sline.computeLineDistances();
  };
  H.userData.tick = (t) => { zoneMat.uniforms.uT.value = t; };
  L1(H);
  return H;
}
