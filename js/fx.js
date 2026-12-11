// World-space combat effects: billboard particles (smoke, dust, sparks, blood mist, rain splashes),
// physical debris and brass casings, bullet-hole decals, tracers and muzzle-flash lights.
import * as THREE from 'three';
import { Tex } from './gfx.js';
import { emptyCase } from './weapons/models.js';

const V = THREE.Vector3; const _v = new V(), _v2 = new V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new V(1, 1, 1);

// ---- billboard particle system (one draw call per blend mode) ----
class Particles {
  constructor(scene, max, additive, atlas) {
    this.max = max; this.n = 0; this.list = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 4 * 3); this.corner = new Float32Array(max * 4 * 2); this.col = new Float32Array(max * 4 * 4); this.uv = new Float32Array(max * 4 * 2); this.vel = new Float32Array(max * 4 * 4);
    const idx = []; for (let i = 0; i < max; i++) { const b = i * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3); const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let k = 0; k < 4; k++) { this.corner[(b + k) * 2] = c[k][0]; this.corner[(b + k) * 2 + 1] = c[k][1]; } }
    g.setIndex(idx);
    const A = (n, arr, s) => { const a = new THREE.BufferAttribute(arr, s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.aPos = A('position', this.pos, 3); A('corner', this.corner, 2); this.aCol = A('pcol', this.col, 4); this.aUv = A('uv', this.uv, 2); this.aVel = A('vel', this.vel, 4);
    g.boundingSphere = new THREE.Sphere(new V(), 1e6);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tAtlas: { value: atlas }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 } },
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec2 corner; attribute vec4 pcol; attribute vec4 vel; varying vec2 vUv; varying vec4 vCol; varying float vFog;
        void main(){ vUv = uv; vCol = pcol; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float size = vel.w; vec2 c = corner;
          if (length(vel.xyz) > 0.001) { // stretched along screen-space velocity (sparks, tracers)
            vec3 vv = (modelViewMatrix * vec4(position + vel.xyz, 1.0)).xyz - mv.xyz; vec2 d = normalize(vv.xy + 1e-5); vec2 n = vec2(-d.y, d.x);
            mv.xy += d * c.x * size * (1.0 + length(vv.xy) * 6.0) + n * c.y * size * 0.25;
          } else { mv.xy += c * size; }
          vFog = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D tAtlas; uniform vec3 fogColor; uniform float fogDensity; varying vec2 vUv; varying vec4 vCol; varying float vFog;
        void main(){ vec4 t = texture2D(tAtlas, vUv); vec4 c = vec4(t.rgb * vCol.rgb, t.a * vCol.a);
          float f = 1.0 - exp(-fogDensity * fogDensity * vFog * vFog * 0.6);
          ${additive ? 'c.rgb *= c.a * (1.0 - f); gl_FragColor = vec4(c.rgb, 1.0);' : 'c.rgb = mix(c.rgb, fogColor, f); gl_FragColor = c;'} }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 12 : 11; scene.add(this.mesh);
  }
  spawn(p) { if (this.list.length >= this.max) this.list.shift(); this.list.push(p); return p; }
  update(dt, scene) {
    if (scene.fog) { this.mat.uniforms.fogColor.value.copy(scene.fog.color); this.mat.uniforms.fogDensity.value = scene.fog.density; }
    const L = this.list; let w = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; p.age += dt; if (p.age >= p.life) continue;
      p.v.y -= (p.g ?? 0) * dt; p.v.multiplyScalar(1 - (p.drag ?? 0) * dt); p.x.addScaledVector(p.v, dt);
      if (p.floor !== undefined && p.x.y < p.floor) { p.x.y = p.floor; p.v.set(0, 0, 0); }
      L[w++] = p;
    }
    L.length = w;
    const n = Math.min(w, this.max);
    for (let i = 0; i < n; i++) {
      const p = L[i]; const k = p.age / p.life; const size = p.s0 + (p.s1 - p.s0) * (1 - (1 - k) * (1 - k));
      const a = p.a * (p.fadeIn ? Math.min(1, k / p.fadeIn) : 1) * (1 - Math.pow(k, p.fadePow ?? 1.5));
      const [u0, v0] = p.tile;
      for (let c = 0; c < 4; c++) {
        const j = i * 4 + c;
        this.pos[j * 3] = p.x.x; this.pos[j * 3 + 1] = p.x.y; this.pos[j * 3 + 2] = p.x.z;
        this.col[j * 4] = p.c[0]; this.col[j * 4 + 1] = p.c[1]; this.col[j * 4 + 2] = p.c[2]; this.col[j * 4 + 3] = a;
        const cx = this.corner[j * 2], cy = this.corner[j * 2 + 1];
        // rotate corner for non-stretched particles via uv rotation
        const r = p.rot + (p.spin ?? 0) * p.age, cr = Math.cos(r), sr = Math.sin(r);
        const ux = (cx * cr - cy * sr) * 0.5 + 0.5, uy = (cx * sr + cy * cr) * 0.5 + 0.5;
        const uu = p.stretch ? cx * 0.5 + 0.5 : Math.min(1, Math.max(0, (ux - 0.5) * 0.98 + 0.5)), vv = p.stretch ? cy * 0.5 + 0.5 : Math.min(1, Math.max(0, (uy - 0.5) * 0.98 + 0.5));
        this.uv[j * 2] = u0 + uu * 0.5; this.uv[j * 2 + 1] = v0 + vv * 0.5;
        if (p.stretch) { this.vel[j * 4] = p.v.x * 0.016; this.vel[j * 4 + 1] = p.v.y * 0.016; this.vel[j * 4 + 2] = p.v.z * 0.016; } else { this.vel[j * 4] = this.vel[j * 4 + 1] = this.vel[j * 4 + 2] = 0; }
        this.vel[j * 4 + 3] = size;
      }
    }
    for (let i = n; i < this.max; i++) for (let c = 0; c < 4; c++) this.col[(i * 4 + c) * 4 + 3] = 0;
    this.mesh.geometry.setDrawRange(0, Math.max(n, 1) * 6);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aUv.needsUpdate = this.aVel.needsUpdate = true;
  }
}

// ---- instanced rigid bits: debris chunks and brass casings ----
class Bits {
  constructor(scene, geo, mat, max, world) {
    this.world = world; this.max = max; this.list = [];
    this.mesh = new THREE.InstancedMesh(geo, mat, max); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    if (mat.vertexColors === false && geo.attributes.color === undefined) this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    scene.add(this.mesh);
  }
  spawn(b) { if (this.list.length >= this.max) this.list.shift(); b.q ||= new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)); b.w ||= new V((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30); b.age = 0; this.list.push(b); return b; }
  update(dt) {
    const L = this.list; let w = 0;
    for (const b of L) {
      b.age += dt; if (b.age > b.life) continue;
      if (!b.rest) {
        b.v.y -= 9.8 * dt; b.x.addScaledVector(b.v, dt);
        _q.setFromEuler(new THREE.Euler(b.w.x * dt, b.w.y * dt, b.w.z * dt)); b.q.multiply(_q);
        const gy = b.floor ?? this.world.heightAt(b.x.x, b.x.z);
        if (b.x.y < gy + b.r) {
          b.x.y = gy + b.r;
          if (Math.abs(b.v.y) > 0.8) { b.v.y *= -0.35; b.v.x *= 0.55; b.v.z *= 0.55; b.w.multiplyScalar(0.5); b.onBounce?.(b); }
          else { b.v.set(0, 0, 0); b.w.set(0, 0, 0); b.rest = true; }
        }
      }
      L[w++] = b;
    }
    L.length = w;
    for (let i = 0; i < w; i++) {
      const b = L[i]; const k = b.age > b.life - 0.5 ? (b.life - b.age) / 0.5 : 1;
      _s.setScalar(b.s * k); _m.compose(b.x, b.q, _s); this.mesh.setMatrixAt(i, _m);
      if (this.mesh.instanceColor) this.mesh.instanceColor.setXYZ(i, b.c[0], b.c[1], b.c[2]);
    }
    this.mesh.count = w; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export class FX {
  constructor(scene, world, audio) {
    this.scene = scene; this.world = world; this.audio = audio;
    // atlas 2x2: [smoke, dust; spark, glow]
    const atlas = new THREE.CanvasTexture(document.createElement('canvas'));
    this.atlas = atlas; this._buildAtlas();
    this.alpha = new Particles(scene, 420, false, atlas);
    this.add = new Particles(scene, 260, true, atlas);
    const chunkGeo = new THREE.DodecahedronGeometry(1, 0);
    this.chunks = new Bits(scene, chunkGeo, new THREE.MeshStandardMaterial({ roughness: 0.9, color: 0xffffff }), 160, world);
    const shellGeo = emptyCase(); shellGeo.rotateX(Math.PI / 2); shellGeo.translate(0, 0, 0);
    this.shells = new Bits(scene, shellGeo, new THREE.MeshStandardMaterial({ color: 0xc69a4a, metalness: 1, roughness: 0.3 }), 24, world);
    // decals
    this.decalTex = Tex.get('fx_hole.png', { repeat: false });
    this.decalMat = new THREE.MeshStandardMaterial({ map: this.decalTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: 0.9, color: 0xffffff });
    this.decalMatDirt = this.decalMat.clone(); this.decalMatDirt.color.set(0x5a4636);
    this.decals = []; this.decalGeo = new THREE.PlaneGeometry(1, 1);
    // tracers
    this.tracerMat = new THREE.MeshBasicMaterial({ map: Tex.get('fx_tracer.png', { repeat: false }), color: new THREE.Color(5, 3.6, 2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: true });
    this.tracers = [];
    // transient lights (muzzle flashes / impacts), registered with the world so rain and stealth see them
    this.lights = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffb468, 0, 14, 2); l.visible = false; scene.add(l); const lamp = { pos: new V(), light: l, base: 0, range: 14, flicker: false, ph: 0, transient: true }; world.lamps.push(lamp); this.lights.push({ l, lamp, t: 0 }); }
    this.noAO = [this.alpha.mesh, this.add.mesh];
  }
  _buildAtlas() {
    const c = this.atlas.image; c.width = c.height = 512; const x = c.getContext('2d');
    const files = [['fx_smoke.png', 0, 0], ['fx_dust.png', 256, 0], ['fx_spark.png', 0, 256], ['fx_glow.png', 256, 256]];
    let left = files.length;
    for (const [f, px, py] of files) { const im = new Image(); im.onload = () => { x.drawImage(im, px, py, 256, 256); if (--left === 0) this.atlas.needsUpdate = true; }; im.src = Tex.base + f; }
    this.atlas.colorSpace = THREE.SRGBColorSpace;
  }
  // tile offsets in uv space (flipY: row 0 at top → v 0.5)
  static T = { smoke: [0, 0.5], dust: [0.5, 0.5], spark: [0, 0], glow: [0.5, 0] };

  flash(pos, strength = 1, color = 0xffb468, dur = 0.06) {
    const s = this.lights.reduce((a, b) => (a.t < b.t ? a : b));
    s.l.position.copy(pos); s.l.color.set(color); s.l.visible = true; s.base = 9 * strength; s.l.intensity = s.base; s.t = dur; s.dur = dur; s.lamp.pos.copy(pos); s.lamp.base = s.base * 0.4;
  }
  smokePuff(pos, dir, n = 5, scale = 1) {
    for (let i = 0; i < n; i++) {
      const v = dir.clone().multiplyScalar(0.6 + Math.random() * 1.6 * scale).add(new V((Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.3, (Math.random() - 0.5) * 0.4));
      const g = 0.075 + Math.random() * 0.04;
      this.alpha.spawn({ x: pos.clone().addScaledVector(dir, 0.2 + i * 0.06), v, drag: 1.6, g: -0.15, age: 0, life: 1.4 + Math.random() * 1.2, s0: 0.06 * scale, s1: (0.45 + Math.random() * 0.35) * scale, a: 0.22, fadeIn: 0.05, c: [g, g * 1.02, g * 1.08], tile: FX.T.smoke, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 0.8 });
    }
  }
  sparks(pos, nrm, n = 8, speed = 6) {
    for (let i = 0; i < n; i++) {
      const v = nrm.clone().multiplyScalar(0.5 + Math.random()).add(new V(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(1.2)).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      this.add.spawn({ x: pos.clone(), v, g: 9.8, drag: 0.5, age: 0, life: 0.18 + Math.random() * 0.25, s0: 0.018, s1: 0.01, a: 1, c: [4, 2.6, 1.2], tile: FX.T.spark, rot: 0, stretch: true, fadePow: 3 });
    }
    this.add.spawn({ x: pos.clone().addScaledVector(nrm, 0.03), v: new V(), age: 0, life: 0.07, s0: 0.25, s1: 0.35, a: 1, c: [3, 2, 1.1], tile: FX.T.glow, rot: 0 });
  }
  debris(pos, nrm, color, n = 6, size = 0.02, speed = 3) {
    for (let i = 0; i < n; i++) {
      const v = nrm.clone().multiplyScalar(speed * (0.4 + Math.random())).add(new V((Math.random() - 0.5) * 2.4, Math.random() * 2, (Math.random() - 0.5) * 2.4));
      const k = 0.7 + Math.random() * 0.5;
      this.chunks.spawn({ x: pos.clone().addScaledVector(nrm, 0.02), v, s: size * (0.5 + Math.random()), r: size * 0.5, life: 4 + Math.random() * 3, c: [color[0] * k, color[1] * k, color[2] * k] });
    }
  }
  dust(pos, nrm, color, n = 4, scale = 1, speed = 1.2) {
    for (let i = 0; i < n; i++) {
      const v = nrm.clone().multiplyScalar(speed * (0.3 + Math.random())).add(new V((Math.random() - 0.5) * 0.6, Math.random() * 0.5, (Math.random() - 0.5) * 0.6));
      this.alpha.spawn({ x: pos.clone().addScaledVector(nrm, 0.05), v, drag: 3, g: -0.05, age: 0, life: 0.9 + Math.random() * 1.2, s0: 0.06 * scale, s1: (0.45 + Math.random() * 0.35) * scale, a: 0.55, fadeIn: 0.04, c: color, tile: FX.T.dust, rot: Math.random() * 6, spin: (Math.random() - 0.5) });
    }
  }
  decal(pos, nrm, size = 0.09, dirt = false) {
    let m = this.decals.length >= 70 ? this.decals.shift() : null;
    if (!m) { m = new THREE.Mesh(this.decalGeo, this.decalMat); m.renderOrder = 2; this.scene.add(m); }
    m.material = dirt ? this.decalMatDirt : this.decalMat;
    m.position.copy(pos).addScaledVector(nrm, 0.004); m.lookAt(_v.copy(pos).add(nrm)); m.rotateZ(Math.random() * 6.28); m.scale.setScalar(size * (0.8 + Math.random() * 0.4));
    this.decals.push(m);
  }
  tracer(from, to, width = 0.012, life = 0.07) {
    let t = this.tracers.find(t => t.age >= t.life);
    if (!t) { const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.tracerMat); mesh.frustumCulled = false; mesh.renderOrder = 13; this.scene.add(mesh); t = { mesh }; this.tracers.push(t); }
    t.a = from.clone(); t.b = to.clone(); t.age = 0; t.life = life; t.w = width; t.mesh.visible = true;
  }
  shell(pos, vel, surface = 'mud') {
    this.shells.spawn({ x: pos.clone(), v: vel.clone(), s: 1, r: 0.006, life: 8, c: [1, 1, 1], w: new V(20 + Math.random() * 20, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 10), onBounce: b => { if (!b.clinked) { b.clinked = true; this.audio?.shellDrop(this.world.surfaceAt(b.x.x, b.x.z), 0); } } });
  }
  // surface-aware bullet impact
  impact(pos, nrm, surface, dir, opts = {}) {
    const S = surface === 'ground' ? this.world.surfaceAt(pos.x, pos.z) : surface;
    switch (S) {
      case 'stone': case 'brick':
        this.sparks(pos, nrm, 6, 5); this.dust(pos, nrm, [0.5, 0.48, 0.45], 4, 0.9); this.debris(pos, nrm, [0.45, 0.43, 0.4], 5, 0.018); this.decal(pos, nrm, 0.08); break;
      case 'plaster':
        this.dust(pos, nrm, [0.75, 0.72, 0.66], 6, 1.2, 1.6); this.debris(pos, nrm, [0.7, 0.67, 0.6], 6, 0.02); this.decal(pos, nrm, 0.1); this.sparks(pos, nrm, 2, 4); break;
      case 'wood':
        this.dust(pos, nrm, [0.42, 0.33, 0.24], 3, 0.8); this.debris(pos, nrm, [0.55, 0.42, 0.3], 7, 0.016, 3.5); this.decal(pos, nrm, 0.07); break;
      case 'metal':
        this.sparks(pos, nrm, 14, 8); this.flash(pos, 0.3, 0xffc080, 0.04); this.decal(pos, nrm, 0.05); break;
      case 'foliage':
        this.debris(pos, nrm, [0.16, 0.22, 0.12], 6, 0.014, 1.5); break;
      case 'flesh':
        for (let i = 0; i < 6; i++) this.alpha.spawn({ x: pos.clone(), v: dir.clone().multiplyScalar(1.5 + Math.random() * 2).add(new V((Math.random() - 0.5) * 1.2, Math.random() * 0.8, (Math.random() - 0.5) * 1.2)), drag: 4, g: 1.2, age: 0, life: 0.35 + Math.random() * 0.35, s0: 0.05, s1: 0.28, a: 0.7, c: [0.32, 0.03, 0.03], tile: FX.T.dust, rot: Math.random() * 6 });
        break;
      default: { // mud / grass / cobble-mud: wet dirt spray + splash
        const wet = [0.18, 0.14, 0.1];
        this.debris(pos, nrm, [0.2, 0.15, 0.1], 8, 0.022, 3.6);
        this.dust(pos, nrm, [0.32, 0.27, 0.22], 3, 0.9, 2.2);
        for (let i = 0; i < 8; i++) this.alpha.spawn({ x: pos.clone(), v: nrm.clone().multiplyScalar(2 + Math.random() * 2.5).add(new V((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2)), g: 9.8, drag: 0.6, age: 0, life: 0.5 + Math.random() * 0.3, s0: 0.03, s1: 0.06, a: 0.85, c: wet, tile: FX.T.dust, rot: Math.random() * 6, floor: pos.y });
        this.decal(pos, nrm, 0.16, true);
      }
    }
    if (!opts.silent) { const d = this.camPos ? pos.distanceTo(this.camPos) : 5; this.audio?.impact(S === 'ground' ? 'mud' : S, d, opts.pan ?? 0); }
  }
  update(dt, camera) {
    this.camPos = camera.position;
    this.alpha.update(dt, this.scene); this.add.update(dt, this.scene);
    this.chunks.update(dt); this.shells.update(dt);
    for (const s of this.lights) { if (s.t > 0) { s.t -= dt; const k = Math.max(0, s.t / s.dur); s.l.intensity = s.base * k; s.lamp.base = s.base * 0.4 * k; if (s.t <= 0) { s.l.visible = false; s.l.intensity = 0; s.lamp.base = 0; } } }
    for (const t of this.tracers) {
      if (t.age >= t.life) { t.mesh.visible = false; continue; }
      t.age += dt; const k = t.age / t.life;
      // a short streak travelling along the path
      const a = _v.copy(t.a).lerp(t.b, Math.min(1, k * 1.2)); const b = _v2.copy(t.a).lerp(t.b, Math.min(1, k * 1.2 + 0.35));
      const mid = a.clone().add(b).multiplyScalar(0.5); const len = a.distanceTo(b);
      t.mesh.position.copy(mid); const dir = b.clone().sub(a).normalize();
      const toCam = camera.position.clone().sub(mid).normalize(); const side = new V().crossVectors(dir, toCam).normalize(); const nrm = new V().crossVectors(side, dir);
      _m.makeBasis(dir, side, nrm); t.mesh.quaternion.setFromRotationMatrix(_m); t.mesh.scale.set(len, t.w, 1);
    }
  }
}
