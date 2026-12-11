// Procedural vegetation: card-branch spruces, bare November trees, dead snags, leaf bushes, grass clumps, rocks.
// Everything is built once into a few geometry variants and drawn with InstancedMesh per 40 m cell.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { rng } from './util.js';
import { Tex, wetPatch } from './gfx.js';

const V3 = THREE.Vector3;

// a bent card: quad strip from `o` along `dir`, width along `side`, with droop applied to the far half
function card(out, o, dir, side, len, wid, droop, normalBias, uv = [0, 0, 1, 1], segs = 3) {
  const P = [], N = [], T = [], I = [];
  const base = out.pos.length / 3;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs; const d = droop * t * t;
    const c = new V3().copy(o).addScaledVector(dir, len * t); c.y -= d * len;
    for (let k = 0; k < 2; k++) {
      const s = k === 0 ? -0.5 : 0.5; const p = c.clone().addScaledVector(side, wid * s);
      out.pos.push(p.x, p.y, p.z);
      const n = normalBias.clone().addScaledVector(dir, 0.3).normalize(); out.nor.push(n.x, n.y, n.z);
      out.uv.push(uv[0] + (uv[2] - uv[0]) * t, uv[1] + (uv[3] - uv[1]) * (k === 0 ? 0 : 1));
    }
  }
  for (let i = 0; i < segs; i++) { const a = base + i * 2; out.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
}
function toGeo(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setIndex(b.idx); g.computeBoundingSphere(); return g;
}
const buf = () => ({ pos: [], nor: [], uv: [], idx: [] });

// tapered branch cylinder between two points
function limb(a, b, r0, r1, radial = 6) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1, true);
  // uv: wrap around, length scaled for bark tiling
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, r0 * 14), uv.getY(i) * len * 1.6);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), new V3().subVectors(b, a).normalize());
  g.applyQuaternion(q); g.translate(a.x, a.y, a.z);
  return g;
}

// ---------- spruce (unit: built at 4.2 m tall, instance-scaled) ----------
function makeSpruce(seed, Ht = 4.2) {
  const r = rng(seed);
  const trunk = limb(new V3(0, -0.3, 0), new V3(0, Ht, 0), 0.12, 0.01, 7);
  const lv = buf();
  const whorls = 17 + Math.floor(r() * 4);
  for (let w = 0; w < whorls; w++) {
    const t = 0.14 + (w / whorls) * 0.84; const y = t * Ht;
    const L = Math.pow(1 - t, 0.85) * Ht * 0.3 + 0.12;
    const nb = 5 + Math.floor(r() * 3); const a0 = r() * 6.28;
    for (let i = 0; i < nb; i++) {
      const a = a0 + (i / nb) * 6.28 + (r() - 0.5) * 0.5;
      const out = new V3(Math.cos(a), 0, Math.sin(a));
      const pitch = -0.15 - (1 - t) * 0.25 + (r() - 0.5) * 0.15;
      const dir = new V3(out.x, pitch, out.z).normalize();
      const side = new V3(-out.z, 0, out.x);
      const o = new V3(0, y + (r() - 0.5) * 0.05, 0);
      const nb_ = new V3(out.x * 0.6, 1, out.z * 0.6).normalize();
      const len = L * (0.8 + r() * 0.4), wid = len * 0.55;
      card(lv, o, dir, side, len, wid, 0.18 + r() * 0.1, nb_);
      // second card rolled around the branch axis for volume
      const side2 = side.clone().applyAxisAngle(dir, 1.15 + r() * 0.3);
      card(lv, o, dir, side2, len * 0.92, wid * 0.85, 0.15, nb_);
    }
  }
  // leader at the top
  for (let i = 0; i < 3; i++) { const a = i / 3 * 3.14; card(lv, new V3(0, Ht * 0.9, 0), new V3(0, 1, 0), new V3(Math.cos(a), 0, Math.sin(a)), Ht * 0.14, 0.22, 0, new V3(0, 1, 0)); }
  return { trunk, leaves: toGeo(lv) };
}

// ---------- bare deciduous / dead tree ----------
function makeBare(seed, dead = false) {
  const r = rng(seed); const limbs = []; const lv = buf();
  const H = dead ? 3.2 : 4.0;
  const grow = (a, dir, len, rad, depth) => {
    const b = a.clone().addScaledVector(dir, len);
    limbs.push(limb(a, b, rad, rad * 0.62, depth < 2 ? 7 : 5));
    if (depth >= (dead ? 2 : 3) || rad < 0.012) {
      if (!dead && r() < 0.55) { // a few clinging November leaves
        const n = new V3(r() - 0.5, 0.6, r() - 0.5).normalize(); const sd = new V3(-dir.z, 0, dir.x).normalize();
        card(lv, b, dir.clone().lerp(new V3(0, -1, 0), 0.4).normalize(), sd, 0.35, 0.35, 0.1, n, [0, 0, 1, 1], 1);
      }
      return;
    }
    const kids = dead ? 1 + (r() < 0.5 ? 1 : 0) : 2 + (r() < 0.4 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const spread = (depth === 0 ? 0.55 : 0.75) + r() * 0.35; const az = r() * 6.28;
      const nd = dir.clone().applyAxisAngle(new V3(Math.cos(az), 0, Math.sin(az)), spread).normalize();
      nd.y = Math.max(nd.y, depth === 0 ? 0.25 : -0.1); nd.normalize();
      grow(b, nd, len * (0.62 + r() * 0.15), rad * 0.62, depth + 1);
    }
    if (depth === 0) grow(b, new V3((r() - 0.5) * 0.2, 1, (r() - 0.5) * 0.2).normalize(), len * 0.7, rad * 0.7, depth + 1);
  };
  limbs.push(limb(new V3(0, -0.3, 0), new V3(0, H * 0.45, 0), dead ? 0.16 : 0.13, 0.1, 8));
  grow(new V3(0, H * 0.45, 0), new V3(0.05, 1, 0).normalize(), H * 0.32, 0.1, 0);
  return { trunk: mergeGeometries(limbs.map(g => g.index ? g.toNonIndexed() : g)), leaves: lv.pos.length ? toGeo(lv) : null };
}

// ---------- bush (unit radius ~0.6) ----------
function makeBush(seed) {
  const r = rng(seed); const lv = buf();
  const n = 16;
  for (let i = 0; i < n; i++) {
    const az = r() * 6.28, el = r() * 1.1; const d = new V3(Math.cos(az) * Math.cos(el), Math.sin(el) * 0.8 + 0.2, Math.sin(az) * Math.cos(el)).normalize();
    const c = d.clone().multiplyScalar(0.25 + r() * 0.25); c.y += 0.25;
    const side = new V3(-d.z, 0, d.x).normalize(); const up = new V3().crossVectors(d, side).normalize();
    const o = c.clone().addScaledVector(up, -0.35);
    card(lv, o, up, side, 0.75 + r() * 0.3, 0.75 + r() * 0.3, -0.05, d.clone().add(new V3(0, 0.4, 0)).normalize(), [0, 0, 1, 1], 1);
  }
  return { leaves: toGeo(lv) };
}

// ---------- grass clump ----------
function makeGrass(seed) {
  const r = rng(seed); const lv = buf();
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI + r() * 0.4; const side = new V3(Math.cos(a), 0, Math.sin(a));
    card(lv, new V3(0, -0.02, 0).addScaledVector(side, 0), new V3(0, 1, 0), side, 0.42 + r() * 0.12, 0.62, 0, new V3(0, 1, 0), [1, 0, 0, 1], 2);
  }
  // uv: grass card's root is at the image bottom (v=0 with flipY) — card() maps t along U, so swap to V
  const g = toGeo(lv); const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, v, 1 - u); }
  return { leaves: g };
}

// ---------- rock ----------
function makeRock(seed) {
  const r = rng(seed); const g = new THREE.IcosahedronGeometry(0.5, 3);
  const p = g.attributes.position; const v = new V3();
  const k1 = r() * 10, k2 = r() * 10;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const n = v.clone().normalize();
    const d = 1 + 0.18 * Math.sin(n.x * 3.1 + k1) * Math.cos(n.z * 2.7 + k2) + 0.08 * Math.sin(n.y * 7 + n.x * 5 + k1) + (r() - 0.5) * 0.03;
    v.copy(n).multiplyScalar(0.5 * d); v.y *= 0.62; if (v.y < -0.05) v.y = -0.05 + (v.y + 0.05) * 0.2; p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}

export class Vegetation {
  constructor(scene, Q, world) { this.scene = scene; this.Q = Q; this.world = world; this.windMats = []; this.cells = []; this.shadowCasters = []; }
  materials() {
    const a2c = this.Q.msaa > 0;
    const bark = new THREE.MeshStandardMaterial({ map: Tex.get('bark.jpg'), normalMap: Tex.get('bark_n.jpg', { srgb: false }), roughness: 0.92, color: 0x9a948c, envMapIntensity: 0.4 });
    wetPatch(bark, { porosity: 0.35, gloss: 0.12 }); bark.normalScale.set(0.7, 0.7);
    const needle = new THREE.MeshStandardMaterial({ map: Tex.get('veg_pine.png'), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.75, color: 0x8a9688, envMapIntensity: 0.35, alphaToCoverage: a2c });
    const leaf = new THREE.MeshStandardMaterial({ map: Tex.get('veg_leaf.png'), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7, color: 0x8c9480, envMapIntensity: 0.35, alphaToCoverage: a2c });
    const dryLeaf = new THREE.MeshStandardMaterial({ map: Tex.get('veg_leaf.png'), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75, color: 0xc08a58, envMapIntensity: 0.3, alphaToCoverage: a2c });
    const grass = new THREE.MeshStandardMaterial({ map: Tex.get('veg_grass.png', { repeat: false }), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.65, color: 0x9aa088, envMapIntensity: 0.4, alphaToCoverage: a2c });
    const rock = new THREE.MeshStandardMaterial({ map: Tex.get('rock.jpg'), normalMap: Tex.get('rock_n.jpg', { srgb: false }), roughness: 0.85, color: 0xa8a8a8, envMapIntensity: 0.5 });
    wetPatch(rock, { porosity: 0.4, gloss: 0.55 });
    for (const m of [needle, leaf, dryLeaf, grass]) { m.envMapIntensity = 0.12; m.roughness = 0.9; wetPatch(m, { porosity: 0.12, gloss: 0.0, ripple: 0 }); this.addWind(m); }
    return { bark, needle, leaf, dryLeaf, grass, rock };
  }
  addWind(mat) {
    const u = this.world.windU; const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      prev?.(sh, r); sh.uniforms.uWindT = u;
      sh.vertexShader = 'uniform float uWindT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 ip = vec3(0.);
        #endif
        float hgt = max(position.y, 0.0); float sw = sin(uWindT*1.7 + ip.x*0.35 + ip.z*0.21)*0.5 + sin(uWindT*3.1 + ip.z*0.5 + position.x*2.0)*0.25;
        transformed.x += sw * 0.03 * hgt; transformed.z += sw * 0.018 * hgt;`);
    };
    const k = mat.customProgramCacheKey.bind(mat); mat.customProgramCacheKey = () => k() + '|wind';
  }
  build(lists) {
    const M = this.materials();
    const variants = {
      spruce: [0, 1, 2, 3].map(i => makeSpruce(100 + i)),
      bare: [0, 1, 2].map(i => makeBare(200 + i)),
      dead: [0, 1].map(i => makeBare(300 + i, true)),
      bush: [0, 1, 2].map(i => makeBush(400 + i)),
      grass: [0, 1].map(i => makeGrass(500 + i)),
      rock: [0, 1, 2].map(i => ({ rock: makeRock(600 + i) })),
    };
    const parts = { spruce: [['trunk', M.bark, true], ['leaves', M.needle, true]], bare: [['trunk', M.bark, true], ['leaves', M.dryLeaf, false]], dead: [['trunk', M.bark, true]], bush: [['leaves', M.leaf, true]], grass: [['leaves', M.grass, false]], rock: [['rock', M.rock, true]] };
    const far = { spruce: 190, bare: 190, dead: 190, bush: 120, grass: 40, rock: 120 };
    const Mx = new THREE.Matrix4(), Qn = new THREE.Quaternion(), S = new V3(), P = new V3(), Y = new V3(0, 1, 0), CS = 40;
    for (const [kind, items] of Object.entries(lists)) {
      const vs = variants[kind]; if (!vs || !items.length) continue;
      const CS = kind === 'grass' ? 40 : 90;
      // bucket by (variant, cell)
      const buckets = new Map();
      items.forEach((it, i) => { const v = it.v ?? (i % vs.length); const k = v + '|' + Math.floor(it.x / CS) + ',' + Math.floor(it.z / CS); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(it); });
      for (const [k, list] of buckets) {
        const [v, cell] = k.split('|'); const [cx, cz] = cell.split(',').map(Number);
        for (const [part, mat, shadow] of parts[kind]) {
          const geo = vs[+v][part]; if (!geo) continue;
          const im = new THREE.InstancedMesh(geo, mat, list.length);
          list.forEach((it, i) => { Qn.setFromAxisAngle(Y, it.ry); S.set(it.s, it.s * (it.sy ?? 1), it.s); P.set(it.x, it.y, it.z); Mx.compose(P, Qn, S); im.setMatrixAt(i, Mx); });
          im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
          im.castShadow = shadow && this.Q.shadows > 0 && (this.Q.shadows > 1 || kind !== 'bush');
          im.receiveShadow = kind !== 'grass';
          im.userData.surface = kind === 'rock' ? 'stone' : part === 'trunk' ? 'wood' : 'foliage';
          this.scene.add(im);
          this.cells.push({ mesh: im, x: (cx + 0.5) * CS, z: (cz + 0.5) * CS, far: far[kind] });
        }
      }
    }
  }
  update(cam) {
    for (const c of this.cells) c.mesh.visible = Math.hypot(c.x - cam.position.x, c.z - cam.position.z) < c.far;
  }
}
