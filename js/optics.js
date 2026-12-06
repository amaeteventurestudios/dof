// Thin-lens depth of field. No three.js, so Node can import and test it.
// Units: millimetres for the lens and sensor, metres for distances in the scene.

export const SENSORS = [
  { id: 'ff',    name: 'Full frame',        w: 36,   h: 24 },
  { id: 'apsc',  name: 'APS-C',             w: 23.5, h: 15.6 },
  { id: 'apsc16',name: 'APS-C (1.6x)',      w: 22.3, h: 14.9 },
  { id: 'mft',   name: 'Micro Four Thirds', w: 17.3, h: 13 },
  { id: 'one',   name: '1-inch',            w: 13.2, h: 8.8 },
  { id: 'phone', name: 'Phone main camera', w: 9.8,  h: 7.35 },
  { id: 's35',   name: 'Super 35 (cinema)', w: 24.9, h: 18.7 },
  { id: 'mf',    name: 'Medium format',     w: 43.8, h: 32.9 },
  { id: 'lf',    name: 'Large format 4x5',  w: 127,  h: 102 },
];

export const FF_DIAG = Math.hypot(36, 24);

// Full stops, halves and thirds all land on this list (rounded the way lenses print them).
export const STOPS = [0.95, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 14, 16, 18, 20, 22, 25, 29, 32, 45, 64];

export function sensorOf(id) { return SENSORS.find(s => s.id === id) || SENSORS[0]; }
export function diag(s) { return Math.hypot(s.w, s.h); }
export function crop(s) { return FF_DIAG / diag(s); }

// Circle of confusion: the usual "diagonal / 1442" (0.030 mm on full frame); strict is for big prints and pixel peeping.
export const COC_MODES = { standard: 1442, strict: 3000, loose: 1000 };
export function cocFor(s, mode = 'standard') { return diag(s) / (COC_MODES[mode] || 1442); }

// f mm, N f-number, s metres, c mm.
export function dof({ f, N, s, c }) {
  const S = s * 1000;                       // focus distance in mm
  const H = f * f / (N * c) + f;            // hyperfocal, mm
  const near = S * (H - f) / (H + S - 2 * f);
  const far = S < H ? S * (H - f) / (H - S) : Infinity;
  return {
    hyper: H / 1000,
    near: Math.max(near, f) / 1000,
    far: far / 1000,
    total: far === Infinity ? Infinity : (far - near) / 1000,
    front: (S - near) / 1000,
    back: far === Infinity ? Infinity : (far - S) / 1000,
  };
}

// Blur disc on the sensor (mm) of a point at distance d (m) when focused at s (m).
export function blurMM({ f, N, s }, d) {
  const S = s * 1000, D = d * 1000;
  if (!isFinite(D)) return (f / N) * f / (S - f);
  return (f / N) * (f / (S - f)) * Math.abs(D - S) / D;
}

// Image distance and angle of view (degrees) for a sensor side of length side mm.
export function imageDist(f, s) { const S = s * 1000; return S > f ? f * S / (S - f) : f * 50; }
export function aov(side, f, s = Infinity) {
  const v = isFinite(s) ? imageDist(f, s) : f;
  return 2 * Math.atan(side / (2 * v)) * 180 / Math.PI;
}
// Size of the frame (m) at the focus distance.
export function frameAt(sen, f, s) {
  const v = imageDist(f, s);
  return { w: sen.w * s * 1000 / v / 1000, h: sen.h * s * 1000 / v / 1000 };
}

// Diffraction: Airy disc diameter (mm) for green light, and the f-number where it reaches the CoC.
export const LAMBDA = 0.00055;
export function airy(N) { return 2.44 * LAMBDA * N; }
export function diffractionN(c) { return c / (2.44 * LAMBDA); }

export function compute(st) {
  const sen = sensorOf(st.sensor);
  const c = cocFor(sen, st.coc);
  const k = crop(sen);
  const d = dof({ f: st.f, N: st.N, s: st.focus, c });
  const L = { f: st.f, N: st.N, s: st.focus };
  const bInf = blurMM(L, Infinity);
  return {
    sen, c, crop: k, ...d,
    eqF: st.f * k, eqN: st.N * k,
    hfov: aov(sen.w, st.f, st.focus), vfov: aov(sen.h, st.f, st.focus),
    frame: frameAt(sen, st.f, st.focus),
    bgBlur: bInf / sen.w,                  // background (infinity) blur disc as a share of frame width
    subjBlur: blurMM(L, st.subject) / sen.w,
    diffN: diffractionN(c), airy: airy(st.N),
  };
}

// ---- Units ----
const FT = 0.3048;
export function fmtDist(m, units = 'metric', { short = false } = {}) {
  if (!isFinite(m)) return '∞';
  if (units === 'imperial') {
    const ft = m / FT;
    if (ft < 3) { const inch = ft * 12; return `${inch < 10 ? inch.toFixed(1) : Math.round(inch)} in`; }
    if (ft < 100) return `${ft < 10 ? ft.toFixed(1) : Math.round(ft)} ft`;
    if (ft < 5280) return `${Math.round(ft)} ft`;
    return `${(ft / 5280).toFixed(1)} mi`;
  }
  if (m < 1) return `${(m * 100).toFixed(m < 0.1 ? 1 : 0)} cm`;
  if (m < 10) return `${m.toFixed(2)} m`;
  if (m < 100) return `${m.toFixed(1)} m`;
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}
export function fmtN(N) { return N < 10 ? (Math.round(N * 10) / 10).toString() : Math.round(N).toString(); }
