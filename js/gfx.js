// Rendering core: renderer, post-processing chain, global rain-wet material patch, height fog, texture loading.
import * as THREE from 'three';
import { EffectComposer } from '../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from '../vendor/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from '../vendor/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from '../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/jsm/postprocessing/OutputPass.js';
import { Pass } from '../vendor/jsm/postprocessing/Pass.js';

// ---------- shared uniforms (time, wetness, lightning) ----------
export const U = {
  uTime: { value: 0 },
  uWet: { value: 1 },
  uFlash: { value: 0 },
};

// ---------- texture loading ----------
const texCache = new Map();
let maxAniso = 4;
export const Tex = {
  loader: null, manager: null, base: 'assets/tex/',
  init(renderer, manager) { this.manager = manager; this.loader = new THREE.TextureLoader(manager); maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()); },
  ready() { return (this.pending || 0) <= 0 ? Promise.resolve() : new Promise(r => (this._waiters ||= []).push(r)); },
  get(name, { srgb = true, repeat = true, flipY = true } = {}) {
    const key = name + (flipY ? '' : '#nf') + (srgb ? '' : '#lin');
    if (texCache.has(key)) return texCache.get(key);
    this.pending = (this.pending || 0) + 1;
    const done = () => { this.pending--; if (this.pending <= 0) (this._waiters || []).splice(0).forEach(f => f()); };
    const t = this.loader.load(this.base + name, done, undefined, e => { console.warn('tex fail', name); done(); });
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = flipY;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    texCache.set(key, t); return t;
  },
};

// ---------- GLSL helpers ----------
export const GLSL_NOISE = `
float wHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(wHash(i), wHash(i+vec2(1.,0.)), f.x), mix(wHash(i+vec2(0.,1.)), wHash(i+vec2(1.,1.)), f.x), f.y); }
vec2 wRipples(vec2 p, float t){
  p *= 2.6; vec2 acc = vec2(0.);
  for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){
    vec2 c = floor(p) + vec2(float(i), float(j)); float h = wHash(c);
    vec2 o = c + vec2(wHash(c+1.37), wHash(c+7.13));
    float ph = fract(t*1.35 + h); vec2 d = p - o; float r = length(d) + 1e-4;
    float x = r - ph*0.9; float w = sin(x*34.0) * exp(-x*x*90.0) * (1.0-ph) * (1.0-ph);
    acc += d / r * w;
  }
  return acc * 0.55;
}`;

// ---------- rain-wet material patch ----------
// opts: porosity (darkening), puddles (0..1), streaks (vertical wetness), gloss (how much roughness drops)
export function wetPatch(mat, opts = {}) {
  const o = Object.assign({ porosity: 0.45, puddles: 0, gloss: 0.45, ripple: 1 }, opts);
  const prev = mat.onBeforeCompile;
  mat.userData.wet = o;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uTime = U.uTime; sh.uniforms.uWet = U.uWet;
    sh.uniforms.uWetP = { value: new THREE.Vector4(o.porosity, o.puddles, o.gloss, o.ripple) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wetWP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wetWP = instanceMatrix * wetWP;
        #endif
        vWetPos = (modelMatrix * wetWP).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWetPos; uniform float uTime; uniform float uWet; uniform vec4 uWetP;
        ${GLSL_NOISE}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 wNg = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);
          float up = clamp(wNg.y, 0.0, 1.0);
          float wet = uWet;
          float pn = wNoise(vWetPos.xz * 0.33) * 0.62 + wNoise(vWetPos.xz * 1.21 + 3.1) * 0.38;
          float puddle = smoothstep(0.56, 0.63, pn) * smoothstep(0.88, 0.97, up) * uWetP.y * wet;
          float side = 1.0 - up;
          float streak = side * smoothstep(0.35, 0.75, wNoise(vec2(vWetPos.x * 3.1 + vWetPos.z * 3.1, vWetPos.y * 0.25 - uTime * 0.05)));
          float wetAmt = wet * (0.75 + 0.25 * streak);
          diffuseColor.rgb *= mix(1.0, 1.0 - uWetP.x, wetAmt);
          diffuseColor.rgb *= mix(1.0, 0.7, puddle);
          roughnessFactor = mix(roughnessFactor * (1.0 - uWetP.z * wetAmt), 0.035, puddle);
          if (puddle > 0.01 && uWetP.w > 0.0) {
            vec2 rp = wRipples(vWetPos.xz, uTime);
            vec3 nW = normalize(vec3(rp.x * 0.9, 1.0, rp.y * 0.9));
            normal = normalize(mix(normal, (viewMatrix * vec4(nW, 0.0)).xyz, puddle));
          }
        }`);
  };
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => prevKey() + '|wet';
  mat.needsUpdate = true;
  return mat;
}

// ---------- height fog (patch global chunks once) ----------
export const FogU = { fogHeight: { value: 2.0 }, fogFalloff: { value: 0.11 } };
let fogPatched = false;
export function patchFog() {
  if (fogPatched) return; fogPatched = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = `#ifdef USE_FOG
    varying float vFogDepth; varying float vFogWY;
  #endif`;
  C.fog_vertex = `#ifdef USE_FOG
    vFogDepth = - mvPosition.z;
    vFogWY = cameraPosition.y + (vec4(mvPosition.xyz, 0.0) * viewMatrix).y;
  #endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying float vFogDepth; varying float vFogWY;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
  #endif`;
  C.fog_fragment = `#ifdef USE_FOG
    #ifdef FOG_EXP2
      float hf = exp(-max(vFogWY - 1.5, 0.0) * 0.085);
      float fogFactor = 1.0 - exp(- fogDensity * fogDensity * vFogDepth * vFogDepth * (0.55 + 0.75 * hf));
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif`;
}

// ---------- viewmodel overlay pass ----------
class ViewmodelPass extends Pass {
  constructor(scene, camera) { super(); this.scene = scene; this.camera = camera; this.needsSwap = false; this.enabled = true; }
  render(renderer, writeBuffer, readBuffer) {
    const ac = renderer.autoClear; renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.clearDepth(); renderer.render(this.scene, this.camera);
    renderer.autoClear = ac;
  }
}

// ---------- final grade: vignette, grain, CA, damage tint, FXAA-lite ----------
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uHurt: { value: 0 }, uFxaa: { value: 0 }, uFlashW: { value: 0 }, uLow: { value: 0 }, uAim: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime; uniform float uHurt; uniform float uFxaa; uniform float uFlashW; uniform float uAim; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    vec3 fxaa(vec2 uv){
      vec2 px = 1.0/uRes; vec3 rgbM = texture2D(tDiffuse, uv).rgb;
      vec3 rgbNW = texture2D(tDiffuse, uv+vec2(-1.,-1.)*px).rgb, rgbNE = texture2D(tDiffuse, uv+vec2(1.,-1.)*px).rgb;
      vec3 rgbSW = texture2D(tDiffuse, uv+vec2(-1.,1.)*px).rgb, rgbSE = texture2D(tDiffuse, uv+vec2(1.,1.)*px).rgb;
      vec3 L = vec3(0.299,0.587,0.114); float lNW=dot(rgbNW,L), lNE=dot(rgbNE,L), lSW=dot(rgbSW,L), lSE=dot(rgbSE,L), lM=dot(rgbM,L);
      float lMin=min(lM,min(min(lNW,lNE),min(lSW,lSE))), lMax=max(lM,max(max(lNW,lNE),max(lSW,lSE)));
      vec2 dir = vec2(-((lNW+lNE)-(lSW+lSE)), ((lNW+lSW)-(lNE+lSE)));
      float dr = max((lNW+lNE+lSW+lSE)*0.03125, 1./128.); float rcp = 1./(min(abs(dir.x),abs(dir.y))+dr);
      dir = clamp(dir*rcp, -8., 8.)*px;
      vec3 a = 0.5*(texture2D(tDiffuse, uv+dir*(1./3.-.5)).rgb + texture2D(tDiffuse, uv+dir*(2./3.-.5)).rgb);
      vec3 b = a*0.5 + 0.25*(texture2D(tDiffuse, uv-dir*0.5).rgb + texture2D(tDiffuse, uv+dir*0.5).rgb);
      float lb = dot(b,L); return (lb<lMin||lb>lMax) ? a : b;
    }
    void main(){
      vec2 uv = vUv; vec2 c = uv - 0.5; float r2 = dot(c,c);
      vec3 col;
      if (uFxaa > 0.5) col = fxaa(uv); else col = texture2D(tDiffuse, uv).rgb;
      // subtle chromatic aberration toward the edges
      float ca = r2 * 0.006 * (1.0 + uHurt * 2.0);
      col.r = mix(col.r, texture2D(tDiffuse, uv - c * ca).r, 0.85);
      col.b = mix(col.b, texture2D(tDiffuse, uv + c * ca).b, 0.85);
      // grade: cool shadows, faint warm highlights, slight contrast
      float l = dot(col, vec3(0.2126,0.7152,0.0722));
      col = mix(col, col * vec3(0.92, 0.98, 1.08), smoothstep(0.35, 0.0, l) * 0.6);
      col = mix(col, col * vec3(1.05, 1.0, 0.94), smoothstep(0.45, 0.9, l) * 0.5);
      col = (col - 0.5) * 1.04 + 0.5;
      // damage: desaturate + red edge
      float gray = dot(col, vec3(0.3,0.59,0.11)); col = mix(col, vec3(gray), uHurt * 0.55);
      col = mix(col, col * vec3(1.35, 0.45, 0.4), uHurt * smoothstep(0.08, 0.35, r2) * 0.9);
      // vignette (stronger when aiming)
      col *= mix(1.0, smoothstep(0.85, 0.18, r2 * (1.0 + uAim * 0.5)), 0.55 + uAim * 0.2);
      // film grain
      float g = h(uv * uRes + fract(uTime * 13.7) * 100.0) - 0.5; col += g * (0.035 + 0.02 * (1.0 - l));
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

export class Renderer {
  constructor(canvas, Q) {
    this.Q = Q;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.setPixelRatio(Q.dpr);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = Q.exposure ?? 1.25;
    r.shadowMap.enabled = Q.shadows > 0; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.autoClear = false;
    patchFog();
  }
  setupPost(scene, camera, vScene, vCam) {
    const Q = this.Q, r = this.r;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: Q.msaa });
    const comp = this.composer = new EffectComposer(r, rt);
    comp.setPixelRatio(1);
    this.renderPass = new RenderPass(scene, camera); comp.addPass(this.renderPass);
    if (Q.ao) {
      const ao = this.ao = new GTAOPass(scene, camera, size.x, size.y);
      ao.output = GTAOPass.OUTPUT.Default; ao.blendIntensity = 0.85;
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      // keep transparent / additive helpers out of the AO normal pass
      const orig = ao.render.bind(ao); this.noAO = [];
      // sprites, points, lines and anything transparent must stay out of the AO depth/normal prepass
      const hide = [];
      ao.render = (...a) => {
        hide.length = 0;
        scene.traverseVisible(o => { const m = o.material; if (o.isSprite || o.isPoints || o.isLine || (m && (m.transparent || m.blending === THREE.AdditiveBlending))) hide.push(o); });
        for (const o of this.noAO) if (o.visible) hide.push(o);
        for (const o of hide) o.visible = false; orig(...a); for (const o of hide) o.visible = true;
      };
      comp.addPass(ao);
    }
    this.vmPass = new ViewmodelPass(vScene, vCam); comp.addPass(this.vmPass);
    if (Q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.55, 0.55, 0.9); comp.addPass(this.bloom); }
    comp.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader); this.grade.uniforms.uFxaa.value = Q.msaa ? 0 : 1; comp.addPass(this.grade);
    this.vmEnabled = true;
  }
  resize(w, h) {
    this.r.setSize(w, h, false);
    const s = this.r.getDrawingBufferSize(new THREE.Vector2());
    if (this.composer) { this.composer.setSize(s.x, s.y); this.grade.uniforms.uRes.value.set(s.x, s.y); this.ao?.setSize(s.x, s.y); }
  }
  render(dt, opts = {}) {
    this.vmPass.enabled = !!opts.viewmodel;
    const g = this.grade.uniforms; g.uTime.value += dt; g.uHurt.value = opts.hurt || 0; g.uAim.value = opts.aim || 0;
    this.composer.render(dt);
  }
}

// ---------- quality tiers ----------
export function qualityFor(level, isTouch) {
  const dpr = devicePixelRatio || 1;
  if (level === 'low') return { low: true, level, dpr: Math.min(dpr, isTouch ? 1.5 : 1), msaa: 0, ao: false, bloom: true, shadows: 1, shadowSize: 1024, trees: 420, grass: 900, exposure: 1.45 };
  if (level === 'medium') return { low: false, level, dpr: Math.min(dpr, isTouch ? 2 : 1.25), msaa: isTouch ? 0 : 4, ao: !isTouch, bloom: true, shadows: 1, shadowSize: 2048, trees: 560, grass: 1500, exposure: 1.45 };
  return { low: false, level: 'high', dpr: Math.min(dpr, 2), msaa: 4, ao: true, bloom: true, shadows: 2, shadowSize: 4096, trees: 680, grass: 2400, exposure: 1.45 };
}
