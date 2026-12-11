// Player weapons: Gewehr 98 (bolt action, stripper clips, single-round top-off) and Luger P08.
// Drives the ported viewmodel rig, does hitscan against the BVH'd world and guard hitboxes,
// and fires every piece of feedback: recoil, muzzle flash light, smoke, shells, impacts, sound, noise.
import * as THREE from 'three';
import { Viewmodel } from '../vm/viewmodel.js';
import { Rng } from '../vm/rng.js';
import { WeaponMaterials } from './materials.js';
import { WEAPON_DEFS } from './defs.js';
import { buildG98, buildP08 } from './models.js';
import { Tex } from '../gfx.js';
import { Audio } from '../audio.js';
import { Input } from '../input.js';

const V = THREE.Vector3; const _v = new V(), _v2 = new V(), _q = new THREE.Quaternion();
const DEG = Math.PI / 180;

export class Weapons {
  constructor({ camera, vScene, vCam, world, enemies, fx, player }) {
    Object.assign(this, { camera, vScene, vCam, world, enemies, fx, player });
    this.mats = new WeaponMaterials();
    this.vm = new Viewmodel({ rng: new Rng(1917), viewScene: vScene, camera, viewCamera: vCam }, this.mats);
    this.models = { rifle: buildG98(), pistol: buildP08() };
    for (const id of ['rifle', 'pistol']) this.vm.addWeapon(this.models[id], WEAPON_DEFS[id]);
    this.ammo = { rifle: { mag: 5, res: 10 }, pistol: { mag: 8, res: 8 } };
    this.cur = 'rifle'; this.activate('rifle');
    this.seq = []; this.busy = null; this.boltReady = true; this.boltOpen = false; this.spent = false; this.fireBuf = 0; this.lastShot = 0; this.time = 0;
    this.kick = { p: 0, y: 0, vp: 0, vy: 0, fov: 0, shake: 0 };
    this.raise = 1; this.stats = null;
    this.vm.onClipEvent = (n, c) => this.onEvent(n, c);
    this.vm.onParts = (w, res) => this.parts(w, res);
    this.buildFlash(); this.buildLights();
    this.ray = new THREE.Raycaster(); this.ray.firstHitOnly = true;
  }
  get def() { return WEAPON_DEFS[this.cur]; }
  activate(id) { this.vm.setActive(id); const d = WEAPON_DEFS[id]; if (d.shoulderR) this.vm.shoulderR.fromArray(d.shoulderR); if (d.shoulderL) this.vm.shoulderL.fromArray(d.shoulderL); }
  get a() { return this.ammo[this.cur]; }

  // ---------- viewmodel lighting: follows the world's moon, nearest lamps and flashes ----------
  buildLights() {
    const S = this.vScene;
    this.hemi = new THREE.HemisphereLight(0x8a9cba, 0x2a2620, 0.55); S.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0xa9bcd8, 0.8); S.add(this.moon); S.add(this.moon.target);
    this.lamps = [0, 1].map(() => { const l = new THREE.PointLight(0xffa04a, 0, 10, 1.6); S.add(l); return l; });
    this.flashL = new THREE.PointLight(0xffb070, 0, 4, 2); S.add(this.flashL);
    // faint 'camera fill' so hands and wood stay readable in the dark, as most shooters do
    this.fill = new THREE.PointLight(0xa8b4c8, 0.12, 2.2, 2); S.add(this.fill);
    S.environment = this.world.scene.environment; S.environmentIntensity = 0.5;
  }
  updateLights(dt) {
    const W = this.world, c = this.camera.position;
    this.hemi.intensity = 0.45 + W.flash * 2.4; this.moon.intensity = W.moon.intensity * 0.85;
    this.moon.position.copy(c).add(W.moonOff); this.moon.target.position.copy(c); this.moon.target.updateMatrixWorld();
    const near = W.lamps.filter(l => l.light.visible && l.light.intensity > 0.01 && !l.transient).map(l => [l, l.light.position.distanceToSquared(c)]).sort((a, b) => a[1] - b[1]);
    this.lamps.forEach((L, i) => { const n = near[i]; if (n && n[1] < n[0].light.distance ** 2 * 1.3) { const s = n[0].light; L.position.copy(s.position); L.color.copy(s.color); L.intensity = s.intensity; L.distance = s.distance; L.decay = s.decay; L.visible = true; } else L.visible = false; });
    this.flashL.intensity = Math.max(0, this.flashL.intensity - dt * 220);
    this.fill.position.set(0.0, 0.32, 0.38).applyQuaternion(this.camera.quaternion).add(c);
  }

  // ---------- muzzle flash (lives in the viewmodel scene so it sits exactly on the muzzle) ----------
  buildFlash() {
    const g = this.flash = new THREE.Group(); this.vScene.add(g); g.visible = false;
    const add = THREE.AdditiveBlending;
    const front = new THREE.Sprite(new THREE.SpriteMaterial({ map: Tex.get('fx_flash_front.png', { repeat: false }), color: new THREE.Color(5, 3.4, 1.8), blending: add, transparent: true, depthWrite: false, fog: false }));
    g.add(front); this.flashFront = front;
    const sideMat = new THREE.MeshBasicMaterial({ map: Tex.get('fx_flash_side.png', { repeat: false }), color: new THREE.Color(5, 3.2, 1.6), blending: add, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.flashSides = [];
    for (let i = 0; i < 3; i++) { const geo = new THREE.PlaneGeometry(1, 0.5); geo.translate(0.5, 0, 0); const m = new THREE.Mesh(geo, sideMat); m.rotation.set(i * Math.PI / 3, -Math.PI / 2, 0, 'YXZ'); g.add(m); this.flashSides.push(m); }
    this.flashT = 0;
  }
  showFlash(scale) {
    const w = this.vm.active; this.vm.muzzleWorld(this.flash.position); this.vm.boreDir(_v);
    this.flash.quaternion.setFromUnitVectors(new V(0, 0, -1), _v);
    this.flash.visible = true; this.flashT = 0.045;
    this.flashFront.scale.setScalar(scale * (0.16 + Math.random() * 0.08)); this.flashFront.material.rotation = Math.random() * 6.28;
    this.flashSides.forEach((m, i) => { m.scale.set(scale * (0.22 + Math.random() * 0.16), scale * (0.12 + Math.random() * 0.06), 1); m.rotation.z = Math.random() * 6; });
    this.flashL.position.copy(this.flash.position); this.flashL.intensity = 9;
  }

  // ---------- input / state ----------
  update(dt, s) {
    this.time += dt;
    const can = s.control && !s.dead;
    const vm = this.vm;
    if (can) {
      if (Input.consume('fire')) this.fireBuf = 0.18;
      if (Input.consume('reload')) this.reload();
      if (Input.consume('swap')) this.switchTo(this.cur === 'rifle' ? 'pistol' : 'rifle');
      if (Input.consume('weapon1')) this.switchTo('rifle');
      if (Input.consume('weapon2')) this.switchTo('pistol');
    } else { Input.consume('fire'); }
    if (this.fireBuf > 0) { this.fireBuf -= dt; if (this.tryFire()) this.fireBuf = 0; }
    // sequence runner (bolt work / reload / switch)
    if (this.pendingCycle > 0) {
      this.pendingCycle -= dt;
      if (this.pendingCycle <= 0 && this.cur === 'rifle') { const a = this.ammo.rifle; if (a.mag > 0 || a.res === 0) this.play('cycle'); else { this.queueReload(); this.next(); } }
    } else if (!vm.clipPlaying && this.seq.length) this.next();
    else if (!vm.clipPlaying && this.busy) this.busy = null;
    const ads = can && s.aim && !s.running;
    vm.update(dt, { ads, sprint: s.running && !this.busy, speed: s.speed, trigger: s.trigger, lowReady: false });
    // lowered weapon (intro / cutscenes)
    this.raise += ((s.raised ? 1 : 0) - this.raise) * Math.min(1, dt * 4);
    if (this.raise < 0.999) { vm.rig.position.y -= (1 - this.raise) * 0.4; vm.rig.position.x += (1 - this.raise) * 0.08; vm.rig.rotateX(-(1 - this.raise) * 0.7); vm.rig.updateMatrixWorld(true); }
    vm.rig.visible = this.raise > 0.02;
    // flash timer
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.visible = false; }
    this.updateLights(dt);
    // camera kick springs
    const k = this.kick; const sp = 70, dm = 13;
    k.vp += (-sp * k.p - dm * k.vp) * dt; k.p += k.vp * dt; k.vy += (-sp * k.y - dm * k.vy) * dt; k.y += k.vy * dt;
    k.fov *= Math.exp(-dt * 9); k.shake *= Math.exp(-dt * 10);
    return vm.adsT;
  }
  parts(w, res) {
    const p = w.parts, ex = res.active ? res.extra : {};
    if (w.id === 'rifle') {
      const hold = this.boltOpen ? 1 : 0;
      const lift = res.active && ex.lift !== undefined ? ex.lift : hold, slide = res.active && ex.slide !== undefined ? ex.slide : hold;
      p.bolt.position.set(0, w.model.nodes.boltRest.pos[1], w.boltTravel.z * slide); p.bolt.rotation.set(0, 0, lift * 1.32);
      p.magazine.visible = (ex.clipVis ?? 0) > 0.5;
      this.attachToHand(p.round, (ex.roundVis ?? 0) > 0.5, [0.004, -0.026, -0.07], [0, Math.PI, 0]);
    } else {
      // Luger toggle: knee rises as the action cycles, stays up when empty
      const cyc = Math.max(this.vm.boltCycle > 0.5 ? (1 - this.vm.boltCycle) * 2 : this.vm.boltCycle * 2, this.vm.boltHold);
      p.slide.rotation.x = -cyc * 0.55; p.slide.position.y = w.model.nodes.slideRest.pos[1] + cyc * 0.008;
    }
    this.attachToHand(p.knife, (ex.knife ?? 0) > 0.5, [0.0, -0.03, -0.06], [0.3, 0, 0]);
  }
  attachToHand(obj, on, off, rot) {
    if (!obj) return; obj.visible = on; if (!on) return;
    _q.setFromEuler(new THREE.Euler(...rot));
    obj.position.copy(new V(...off).applyQuaternion(this.vm._handQuat).add(this.vm._handPos)); obj.quaternion.copy(this.vm._handQuat).multiply(_q);
  }
  play(name) { this.busy = name; return this.vm.play(name); }
  next() { const n = this.seq.shift(); if (typeof n === 'function') { n(); if (!this.vm.clipPlaying && this.seq.length) this.next(); } else this.play(n); }

  tryFire() {
    const a = this.a, d = this.def;
    if (this.busy) {
      // a shot request during a top-off interrupts the remaining rounds
      if (this.cur === 'rifle' && (this.busy === 'round' || this.seq.includes('round'))) { this.seq = this.seq.filter(x => x !== 'round'); }
      return false;
    }
    if (this.time - this.lastShot < d.fireDelay) return false;
    if (this.cur === 'rifle' && !this.boltReady) return false;
    if (a.mag <= 0) { Audio.sfx('dry', { gain: 0.6 }); if (a.res > 0) this.reload(); else this.player.onNoAmmo?.(); return true; }
    this.fire(); return true;
  }
  fire() {
    const d = this.def, a = this.a, vm = this.vm, P = this.player;
    a.mag--; this.lastShot = this.time; P.stats.shots++;
    // accuracy
    const moving = P.speed > 0.4; const ads = vm.adsT > 0.7;
    const spread = (ads ? (moving ? d.spreadAdsMove : d.spreadAds) : (d.spreadHip + (moving ? d.spreadMove : 0))) * DEG;
    const dir = new V(); this.camera.getWorldDirection(dir);
    if (spread > 0) { const r = Math.sqrt(Math.random()) * spread * 0.5, th = Math.random() * 6.28; const up = new V(0, 1, 0), right = new V().crossVectors(dir, up).normalize(); up.crossVectors(right, dir).normalize(); dir.addScaledVector(right, Math.cos(th) * Math.tan(r)).addScaledVector(up, Math.sin(th) * Math.tan(r)).normalize(); }
    // feedback
    vm.addRecoil(d.recoil.pitch * 0.5, (Math.random() - 0.5) * d.recoil.yaw, true);
    const kk = ads ? 0.75 : 1;
    this.kick.vp += d.camKick * 22 * kk; this.kick.vy += (Math.random() - 0.5) * d.camKickYaw * 30; P.pitch += d.camKick * 0.18 * kk;
    this.kick.fov += d.fovPunch; this.kick.shake += d.shake;
    this.showFlash(this.cur === 'rifle' ? 1 : 0.7);
    Audio.gunshot(this.cur === 'rifle' ? 'rifle' : 'pistol', 0);
    const muzzle = vm.muzzleWorld(new V());
    this.fx.flash(muzzle.clone().addScaledVector(dir, 0.6), this.cur === 'rifle' ? 1.3 : 0.9, 0xffb06a, 0.07);
    this.fx.smokePuff(muzzle, dir, this.cur === 'rifle' ? 6 : 3, this.cur === 'rifle' ? 1 : 0.6);
    P.emitNoise(d.noise, 'shot');
    this.hitscan(this.camera.position.clone(), dir, muzzle);
    this.onAmmo?.();
    // action
    if (this.cur === 'rifle') {
      this.boltReady = false; this.spent = true;
      this.pendingCycle = 0.16; this.busy = 'recoil';
    } else {
      this.fx.shell(vm.ejectWorld(new V()), vm.ejectVelocity(new V(), 2.2).add(new V(0, 1.2, 0)));
      if (a.mag === 0) vm.boltHold = 1;
    }
  }
  hitscan(o, dir, muzzle) {
    const d = this.def; const maxD = d.range;
    // world (BVH)
    this.ray.set(o, dir); this.ray.far = maxD; this.ray.near = 0.05;
    const wh = this.ray.intersectObjects(this.world.rayMeshes, false)[0];
    let best = wh ? { t: wh.distance, kind: 'world', point: wh.point, normal: wh.face ? wh.face.normal.clone().transformDirection(wh.object.matrixWorld) : new V(0, 1, 0), surface: wh.object.userData.surface || 'stone' } : null;
    // tree trunks (analytic cylinders)
    const fx = dir.x, fz = dir.z, fl = Math.hypot(fx, fz) || 1e-6;
    for (const c of this.world.circles) {
      if (!c.tree) continue; const ox = c.x - o.x, oz = c.z - o.z; const tc = (ox * fx + oz * fz) / (fl * fl); if (tc < 0) continue;
      const px = o.x + fx * tc - c.x, pz = o.z + fz * tc - c.z; const d2 = px * px + pz * pz; if (d2 > c.r * c.r) continue;
      const t = tc - Math.sqrt(c.r * c.r - d2) / fl; if (t <= 0 || (best && t >= best.t) || t > maxD) continue;
      const hp = o.clone().addScaledVector(dir, t); if (hp.y > this.world.heightAt(c.x, c.z) + 9) continue;
      best = { t, kind: 'world', point: hp, normal: new V(hp.x - c.x, 0, hp.z - c.z).normalize(), surface: 'wood' };
    }
    // guards
    const eh = this.enemies.hitscan(o, dir, best ? best.t : maxD);
    if (eh) best = { ...eh, kind: 'enemy' };
    const end = best ? best.point : o.clone().addScaledVector(dir, maxD);
    if (this.cur === 'rifle' || Math.random() < 0.5) this.fx.tracer(muzzle, end, this.cur === 'rifle' ? 0.016 : 0.01, 0.06);
    if (!best) return;
    if (best.kind === 'world') { this.fx.impact(best.point, best.normal.dot(dir) > 0 ? best.normal.negate() : best.normal, best.surface, dir); return; }
    const mult = best.part === 'head' ? d.headMult : best.part === 'limb' ? d.limbMult : 1;
    const res = this.enemies.damage(best.g, d.damage * mult, dir, best.part, best.point);
    this.fx.impact(best.point, dir.clone().negate(), 'flesh', dir, { silent: true });
    Audio.sfx('hitFlesh', { gain: 0.55, delay: Math.min(0.25, best.t / 340) });
    if (best.part === 'head') Audio.sfx('helmet', { gain: 0.45, delay: Math.min(0.25, best.t / 340), rate: 0.95 + Math.random() * 0.1 });
    if (res.killed) this.player.stats.kills++;
    this.onHit?.({ head: best.part === 'head', killed: res.killed });
  }
  queueReload() {
    const a = this.ammo.rifle; const need = 5 - a.mag; if (need <= 0 || a.res <= 0) return false;
    const seq = this.boltOpen ? [] : ['open'];
    if (a.mag === 0 && a.res >= 5) seq.push('clip'); else for (let i = 0; i < Math.min(need, a.res); i++) seq.push('round');
    seq.push('close'); this.seq = seq; return true;
  }
  reload() {
    if (this.busy) return;
    const a = this.a, d = this.def;
    if (a.res <= 0) { if (a.mag < d.magSize) this.player.onNoAmmo?.(); return; }
    if (this.cur === 'rifle') { if (this.queueReload()) { this.next(); this.player.emitNoise(2.5); } return; }
    if (a.mag >= d.magSize) return;
    this.play(a.mag === 0 ? 'reloadEmpty' : 'reloadTac'); this.player.emitNoise(2.5);
  }
  switchTo(id) {
    if (id === this.cur || this.busy) return;
    this.seq = ['holster', () => { this.cur = id; this.activate(id); if (id === 'pistol' && this.ammo.pistol.mag === 0) this.vm.boltHold = 1; this.onAmmo?.(); }, 'draw'];
    this.next(); Audio.sfx('magOut', { gain: 0.25, rate: 0.7 });
  }
  takedown() { const wasCycling = this.pendingCycle > 0 || this.busy === 'cycle'; this.pendingCycle = 0; this.seq = wasCycling && this.cur === 'rifle' ? ['cycle'] : []; this.vm.stopClip(); this.play('stab'); }
  onEvent(n) {
    const a = this.ammo[this.cur];
    switch (n) {
      case 'boltUp': Audio.sfx('boltUp', { gain: 0.55 }); break;
      case 'boltBack': Audio.sfx('boltBack', { gain: 0.6 }); this.boltOpen = this.busy === 'open';
        if (this.spent) { this.spent = false; this.fx.shell(this.vm.ejectWorld(new V()), this.vm.ejectVelocity(new V(), 1.6).add(new V(0, 1.4, 0))); }
        break;
      case 'boltFwd': Audio.sfx('boltFwd', { gain: 0.6 }); break;
      case 'boltDown': Audio.sfx('boltDown', { gain: 0.55 }); this.boltReady = true; this.boltOpen = false; break;
      case 'grabClip': Audio.sfx('magOut', { gain: 0.3 }); break;
      case 'clipIn': { Audio.sfx('clipIn', { gain: 0.55 }); const n2 = Math.min(5 - a.mag, a.res); a.mag += n2; a.res -= n2; this.onAmmo?.(); break; }
      case 'press': Audio.sfx('press', { gain: 0.5 }); break;
      case 'roundIn': Audio.sfx('clipIn', { gain: 0.35, rate: 1.3 }); if (a.res > 0) { a.mag++; a.res--; } this.onAmmo?.(); break;
      case 'magout': Audio.sfx('magOut', { gain: 0.45 }); break;
      case 'magin': { Audio.sfx('magIn', { gain: 0.55 }); const n2 = Math.min(WEAPON_DEFS.pistol.magSize - a.mag, a.res); a.mag += n2; a.res -= n2; this.onAmmo?.(); break; }
      case 'charge': Audio.sfx('toggle', { gain: 0.5 }); break;
      case 'boltrelease': this.vm.boltHold = 0; Audio.sfx('toggle', { gain: 0.5, rate: 1.2 }); break;
      case 'stab': Audio.sfx('stab', { gain: 0.6 }); break;
    }
    if (n === 'end' && this.cur === 'rifle' && this.busy === 'cycle') this.boltReady = true;
  }
  // camera offsets for the player controller
  camOffsets() { const k = this.kick; return { pitch: k.p, yaw: k.y, fov: k.fov, roll: (Math.random() - 0.5) * k.shake * 0.01 }; }
  setAmmo(s) { if (s) { this.ammo = JSON.parse(JSON.stringify(s)); } this.pendingCycle = 0; this.boltReady = true; this.boltOpen = false; this.seq = []; this.busy = null; this.vm.stopClip(); this.vm.boltHold = this.cur === 'pistol' && this.ammo.pistol.mag === 0 ? 1 : 0; }
  total(id = 'rifle') { const a = this.ammo[id]; return a.mag + a.res; }
}
