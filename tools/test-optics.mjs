import { dof, blurMM } from '../js/optics.js';
const ok = (n, a, b, tol) => { const p = Math.abs(a - b) <= tol; console.log(`${p ? 'ok  ' : 'FAIL'} ${n}: ${a.toFixed(3)} (want ${b})`); if (!p) process.exitCode = 1; };
// 50 mm f/2.8 at 3 m, c = 0.030 mm (standard tables: H 29.8 m, near 2.73 m, far 3.33 m)
let d = dof({ f: 50, N: 2.8, s: 3, c: 0.03 });
ok('H 50/2.8', d.hyper, 29.81, 0.05); ok('near', d.near, 2.73, 0.01); ok('far', d.far, 3.33, 0.01);
// 24 mm f/11 focused at H: far is infinite, near is about H/2
d = dof({ f: 24, N: 11, s: 1.77, c: 0.03 });
ok('H 24/11', d.hyper, 1.769, 0.01); ok('near at H', d.near, 0.885, 0.01); console.log(d.far === Infinity ? 'ok   far = infinity' : 'FAIL far');
// background blur at infinity for 85 f/1.4 at 3 m: 1.77 mm
ok('blur inf', blurMM({ f: 85, N: 1.4, s: 3 }, Infinity), 1.77, 0.02);
