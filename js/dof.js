// Physical depth of field for the lens view.
// 1. the scene renders into a HalfFloat target with a depth texture;
// 2. each pixel's blur disc comes from the thin-lens formula (same maths as optics.js);
// 3. half-resolution gather with tile max, so blurred foreground spreads over sharp background;
// 4. composite with the sharp image, tone map, optional focus peaking.
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const COMMON = `
#include <packing>
uniform sampler2D tDepth; uniform float camNear, camFar;
uniform float uF, uN, uS, uSensorW, uWpx;
float distAt(vec2 uv){ float z = texture2D(tDepth, uv).x; return -perspectiveDepthToViewZ(z, camNear, camFar); }
// signed blur radius in full-resolution pixels: negative in front of focus, positive behind
float cocPx(float d){
  float D = d * 1000.;
  float cmm = (uF / uN) * (uF / (uS - uF)) * (D - uS) / D;
  return 0.5 * cmm / uSensorW * uWpx;
}
`;

function pass(frag, uniforms) {
  return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
}

export class LensDOF {
  constructor(renderer, { lite = false } = {}) {
    this.r = renderer;
    this.lite = lite;
    const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: lite ? 0 : 4 });
    this.scene.depthTexture = new THREE.DepthTexture(4, 4); this.scene.depthTexture.type = THREE.FloatType;
    this.half = rt(2, 2); this.tile = rt(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.tile2 = rt(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.blur = rt(2, 2); this.fill = rt(2, 2);
    this.out = rt(4, 4); // cached result: re-composited every frame without re-blurring
    this.out.texture.colorSpace = THREE.NoColorSpace;

    const lens = {
      tDepth: { value: this.scene.depthTexture }, camNear: { value: 0.05 }, camFar: { value: 1000 },
      uF: { value: 50 }, uN: { value: 2.8 }, uS: { value: 3000 }, uSensorW: { value: 36 }, uWpx: { value: 1000 },
    };
    this.lens = lens;
    this.TILE = 8;
    const SAMPLES = lite ? 44 : 96;

    this.mPrep = pass(`${COMMON}
      uniform sampler2D tColor; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tColor, vUv + uTexel*vec2(-.25,-.25)).rgb + texture2D(tColor, vUv + uTexel*vec2(.25,-.25)).rgb
               + texture2D(tColor, vUv + uTexel*vec2(-.25,.25)).rgb + texture2D(tColor, vUv + uTexel*vec2(.25,.25)).rgb;
        float d = distAt(vUv);
        gl_FragColor = vec4(c*.25, cocPx(d)*0.5); // half-res pixels
      }`, { ...lens, tColor: { value: this.scene.texture }, uTexel: { value: new THREE.Vector2() } });

    this.mTile = pass(`
      uniform sampler2D tHalf; uniform vec2 uHalfTexel; uniform float uTile; varying vec2 vUv;
      void main(){
        vec2 base = vUv - uHalfTexel * uTile * .5;
        float m = 0.;
        for (int y = 0; y < ${this.TILE}; y++) for (int x = 0; x < ${this.TILE}; x++) {
          m = max(m, abs(texture2D(tHalf, base + (vec2(x, y) + .5) * uHalfTexel).a));
        }
        gl_FragColor = vec4(m, 0., 0., 1.);
      }`, { tHalf: { value: this.half.texture }, uHalfTexel: { value: new THREE.Vector2() }, uTile: { value: this.TILE } });

    this.mNeighbor = pass(`
      uniform sampler2D tTile; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        float m = 0.;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) m = max(m, texture2D(tTile, vUv + vec2(x, y) * uTexel).r);
        gl_FragColor = vec4(m, 0., 0., 1.);
      }`, { tTile: { value: this.tile.texture }, uTexel: { value: new THREE.Vector2() } });

    this.mGather = pass(`
      uniform sampler2D tHalf, tTile; uniform vec2 uTexel; uniform float uMaxR, uBlades, uRot; varying vec2 vUv;
      #define N ${SAMPLES}
      const float GA = 2.39996323;
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      float shape(float a){
        if (uBlades < 3.) return 1.;
        float seg = 6.2831853 / uBlades;
        float x = mod(a + uRot, seg) - seg * .5;
        return cos(seg * .5) / cos(x);
      }
      void main(){
        vec4 c0 = texture2D(tHalf, vUv);
        float r0 = abs(c0.a);
        float R = min(texture2D(tTile, vUv).r, uMaxR);
        if (R < .75) { gl_FragColor = vec4(c0.rgb, r0); return; }
        float rot = ign(gl_FragCoord.xy) * 6.2831853;
        vec3 acc = c0.rgb; float wsum = 1.; float fg = 0.;
        for (int i = 0; i < N; i++) {
          float fi = float(i) + .5;
          float rho = sqrt(fi / float(N));
          float a = fi * GA + rot;
          float sh = shape(a);
          vec2 o = vec2(cos(a), sin(a)) * rho * sh * R;
          vec4 s = texture2D(tHalf, vUv + o * uTexel);
          float cs = s.a;
          // a sample behind this pixel can't blur over it by more than this pixel's own blur
          float rs = cs > c0.a ? min(abs(cs), r0) : abs(cs);
          float w = clamp(rs - rho * R + 1., 0., 1.);
          acc += s.rgb * w; wsum += w;
          if (cs < -1. && cs < c0.a - 1.) fg += w;
        }
        float fgFrac = fg / float(N);
        gl_FragColor = vec4(acc / wsum, max(r0, fgFrac * 10.));
      }`, { tHalf: { value: this.half.texture }, tTile: { value: this.tile2.texture }, uTexel: { value: new THREE.Vector2() }, uMaxR: { value: 40 }, uBlades: { value: 0 }, uRot: { value: 0.3 } });

    this.mFill = pass(`
      uniform sampler2D tBlur; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec4 c = texture2D(tBlur, vUv);
        if (c.a < 2.) { gl_FragColor = c; return; }
        vec3 s = c.rgb * 4.;
        s += texture2D(tBlur, vUv + vec2(1., 0.) * uTexel).rgb * 2. + texture2D(tBlur, vUv - vec2(1., 0.) * uTexel).rgb * 2.;
        s += texture2D(tBlur, vUv + vec2(0., 1.) * uTexel).rgb * 2. + texture2D(tBlur, vUv - vec2(0., 1.) * uTexel).rgb * 2.;
        s += texture2D(tBlur, vUv + uTexel).rgb + texture2D(tBlur, vUv - uTexel).rgb;
        s += texture2D(tBlur, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tBlur, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
        gl_FragColor = vec4(s / 16., c.a);
      }`, { tBlur: { value: this.blur.texture }, uTexel: { value: new THREE.Vector2() } });

    this.mComp = pass(`${COMMON}
      uniform sampler2D tColor, tBlur; uniform vec2 uTexel; uniform float uPeak, uCocMM, uExposure, uOff; varying vec2 vUv;
      // the same filmic curve the set view uses (three.js ACES), so both views look alike
      vec3 rrt(vec3 v){ vec3 a = v * (v + .0245786) - .000090537; vec3 b = v * (.983729 * v + .4329510) + .238081; return a / b; }
      vec3 aces(vec3 c){
        const mat3 I = mat3(vec3(.59719, .07600, .02840), vec3(.35458, .90834, .13383), vec3(.04823, .01566, .83777));
        const mat3 O = mat3(vec3(1.60475, -.10208, -.00327), vec3(-.53108, 1.10813, -.07276), vec3(-.07367, -.00605, 1.07602));
        c *= uExposure / .6; c = O * rrt(I * c); return clamp(c, 0., 1.);
      }
      vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
      float luma(vec2 uv){ return dot(texture2D(tColor, uv).rgb, vec3(.299, .587, .114)); }
      void main(){
        vec3 sharp = texture2D(tColor, vUv).rgb;
        float d = distAt(vUv);
        float r = abs(cocPx(d));
        vec4 b = texture2D(tBlur, vUv);
        float t = uOff > .5 ? 0. : smoothstep(.6, 1.6, max(r, b.a * 2.));
        vec3 c = mix(sharp, b.rgb, t);
        vec3 o = aces(c);
        // focus peaking: outline what is inside the circle of confusion
        if (uPeak > .5) {
          float D = d * 1000.;
          float cmm = abs((uF / uN) * (uF / (uS - uF)) * (D - uS) / D);
          if (cmm <= uCocMM && t < .5) {
            float gx = luma(vUv + vec2(uTexel.x, 0.)) - luma(vUv - vec2(uTexel.x, 0.));
            float gy = luma(vUv + vec2(0., uTexel.y)) - luma(vUv - vec2(0., uTexel.y));
            float e = smoothstep(.04, .18, length(vec2(gx, gy)) / (luma(vUv) + .15));
            o = mix(o, vec3(.28, 1., .66), e * .9);
          }
        }
        vec2 q = vUv - .5; o *= 1. - dot(q, q) * .35;
        gl_FragColor = vec4(toSRGB(o), 1.);
      }`, { ...lens, tColor: { value: this.scene.texture }, tBlur: { value: this.fill.texture }, uTexel: { value: new THREE.Vector2() }, uPeak: { value: 0 }, uCocMM: { value: 0.03 }, uExposure: { value: 1 }, uOff: { value: 0 } });

    this.mCopy = pass('uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv); }', { t: { value: this.out.texture } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mPrep);
    this.quad.frustumCulled = false;
    this.qs = new THREE.Scene(); this.qs.add(this.quad);
    this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.w = 0; this.h = 0;
  }

  setSize(w, h) {
    w = Math.max(4, Math.round(w)); h = Math.max(4, Math.round(h));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.scene.setSize(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.half.setSize(hw, hh); this.blur.setSize(hw, hh); this.fill.setSize(hw, hh);
    const tw = Math.ceil(hw / this.TILE), th = Math.ceil(hh / this.TILE);
    this.tile.setSize(tw, th); this.tile2.setSize(tw, th);
    this.out.setSize(w, h);
    this.mPrep.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.mTile.uniforms.uHalfTexel.value.set(1 / hw, 1 / hh);
    this.mNeighbor.uniforms.uTexel.value.set(1 / tw, 1 / th);
    this.mGather.uniforms.uTexel.value.set(1 / hw, 1 / hh);
    this.mFill.uniforms.uTexel.value.set(1 / hw, 1 / hh);
    this.mComp.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.lens.uWpx.value = w;
  }

  run(m, target) {
    this.quad.material = m;
    this.r.setRenderTarget(target);
    this.r.render(this.qs, this.qc);
  }

  // Renders the lens view into this.out (cached).
  render(scene, camera, p) {
    const L = this.lens;
    L.camNear.value = camera.near; L.camFar.value = camera.far;
    L.uF.value = p.f; L.uN.value = p.N; L.uS.value = Math.max(p.focus * 1000, p.f * 1.02); L.uSensorW.value = p.sensorW;
    this.mGather.uniforms.uBlades.value = p.blades || 0;
    this.mComp.uniforms.uPeak.value = p.peak ? 1 : 0;
    this.mComp.uniforms.uCocMM.value = p.coc;
    this.mComp.uniforms.uExposure.value = p.exposure || 1;
    this.mComp.uniforms.uOff.value = p.off ? 1 : 0;
    this.mGather.uniforms.uMaxR.value = Math.min(64, this.h * 0.09);
    const r = this.r;
    const prevAuto = r.autoClear;
    r.autoClear = true;
    r.setRenderTarget(this.scene); r.clear(); r.render(scene, camera);
    this.run(this.mPrep, this.half);
    this.run(this.mTile, this.tile);
    this.run(this.mNeighbor, this.tile2);
    this.run(this.mGather, this.blur);
    this.run(this.mFill, this.fill);
    this.run(this.mComp, this.out);
    r.autoClear = prevAuto;
    r.setRenderTarget(null);
  }

  // Draws the cached result into the current viewport.
  present() {
    this.quad.material = this.mCopy;
    this.r.render(this.qs, this.qc);
  }
}
