// First-person player: movement, stances, noise & visibility model, damage, camera feel.
// Weapons (Gewehr 98 / Luger P08 / knife) live in ./weapons/index.js.
import * as THREE from 'three';
import { clamp, damp, lerp } from './util.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Weapons } from './weapons/index.js';
import { Tex } from './gfx.js';

export class Player {
  constructor(camera, world, enemies, fx) {
    this.cam = camera; this.world = world; this.enemies = enemies; this.fx = fx;
    this.pos = new THREE.Vector3(6, 0, 70); this.yaw = Math.PI; this.pitch = 0; this.eyeY = 1.65; this.eyeH = 1.65;
    this.stance = 'stand'; this.vel = new THREE.Vector2(); this.health = 3; this.dead = false; this.speed = 0;
    this.aimT = 0; this.bob = 0; this.stepAcc = 0; this.visibility = 1; this.inBush = false; this.running = false; this.moving = false;
    this.control = false; this.hurtT = 0; this.gunRaise = 0; this.stats = { shots: 0, kills: 0, detected: 0, takedowns: 0 };
    this.vScene = new THREE.Scene();
    this.vCam = new THREE.PerspectiveCamera(56, 1, 0.01, 10);
    this.weapons = new Weapons({ camera, vScene: this.vScene, vCam: this.vCam, world, enemies, fx, player: this });
    this.weapons.onAmmo = () => this.onAmmo?.();
    this.weapons.onHit = h => this.onHit?.(h);
    this.buildIntroArm();
  }
  // the bare left sleeve raised during the intro: field-grey wool, the armband torn off
  buildIntroArm() {
    const arm = new THREE.Group(); this.arm = arm;
    const wool = Tex.get('cloth_wool.jpg').clone(); wool.repeat.set(2, 2); wool.needsUpdate = true;
    const tunic = new THREE.MeshStandardMaterial({ map: wool, normalMap: Tex.get('cloth_wool_n.jpg', { srgb: false }), color: 0x8e9286, roughness: 0.96 });
    const skinM = new THREE.MeshStandardMaterial({ map: Tex.get('skin.jpg'), normalMap: Tex.get('skin_n.jpg', { srgb: false }), roughness: 0.62, color: 0xb0a096 });
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.62, 24, 6, true), tunic); sleeve.rotation.x = Math.PI / 2; sleeve.position.z = 0.1; arm.add(sleeve);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.009, 8, 24), tunic); cuff.position.z = -0.205; arm.add(cuff);
    const wrist = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.06, 6, 12), skinM); wrist.rotation.x = Math.PI / 2; wrist.position.z = -0.24; wrist.scale.set(1.25, 0.85, 1); arm.add(wrist);
    const hand = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.07, 6, 14), skinM); hand.rotation.x = Math.PI / 2; hand.position.set(0, -0.004, -0.31); hand.scale.set(1.35, 0.55, 1); arm.add(hand);
    const scar = new THREE.Mesh(new THREE.CylinderGeometry(0.0605, 0.0605, 0.075, 18, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({ color: 0x8a8b74, roughness: 1, side: THREE.DoubleSide })); scar.rotation.x = Math.PI / 2; scar.position.z = 0.16; arm.add(scar);
    for (let i = 0; i < 9; i++) { const a = -0.9 + i * 0.22; const th = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.003, 0.02 + Math.random() * 0.025), new THREE.MeshStandardMaterial({ color: 0x2c2a22 })); th.position.set(Math.sin(a) * 0.062, Math.cos(a) * 0.062, 0.16 + (i % 2 ? 0.04 : -0.04)); th.rotation.set(Math.random() - 0.5, 0, a); arm.add(th); }
    arm.visible = false; this.weapons.vm.anchor.add(arm); this.armT = 0;
  }
  setAspect(a) { this.vCam.aspect = a; this.vCam.updateProjectionMatrix(); }
  respawn(cp) { this.pos.set(cp.x, this.world.heightAt(cp.x, cp.z), cp.z); this.yaw = cp.yaw; this.pitch = 0; this.health = 3; this.dead = false; this.stance = 'stand'; this.hurtT = 0; this.weapons.setAmmo(cp.ammo); }
  get ammo() { return this.weapons.ammo; }

  damage(src) {
    if (this.dead) return; this.health--; this.hurtT = 1; this.weapons.kick.vp -= 0.9; this.weapons.kick.shake += 1.2; Audio.hurt(); this.onHurt?.(src);
    if (src?.pos) this.hitFrom = { x: src.pos.x, z: src.pos.z, t: 1.6 };
    if (this.health <= 0) { this.dead = true; this.onDeath?.(src); }
  }
  emitNoise(r, kind = 'step') { this.enemies.noise(this.pos, r, kind); this.lastNoise = r; this.noiseT = 0.6; }
  takedown(g) { this.weapons.takedown(); this.enemies.kill(g, true); this.stats.takedowns++; this.emitNoise(2.0); }

  update(dt) {
    const look = Input.poll();
    const W = this.world;
    if (this.control && !this.dead) {
      const sens = this.aimT > 0.5 ? 0.5 : 1; this.yaw -= look.x * sens; this.pitch = clamp(this.pitch - look.y * sens, -1.35, 1.35);
      if (Input.consume('crouch')) { this.stance = this.stance === 'crouch' ? 'stand' : 'crouch'; Input.crouchToggled = this.stance === 'crouch'; this.onStance?.(this.stance); }
      const mx = Input.move.x, my = Input.move.y; const mag = Math.min(1, Math.hypot(mx, my));
      this.running = Input.run && mag > 0.3 && !Input.aim && my > 0.2; if (this.running && this.stance === 'crouch') { this.stance = 'stand'; Input.crouchToggled = false; this.onStance?.(this.stance); }
      const speed = this.running ? 4.6 : this.stance === 'crouch' ? 1.45 : (Input.aim ? 1.7 : 2.6);
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      const tx = (fx * my + rx * mx) * speed, tz = (fz * my + rz * mx) * speed;
      this.vel.x = damp(this.vel.x, tx, 9, dt); this.vel.y = damp(this.vel.y, tz, 9, dt);
    } else { this.vel.x = damp(this.vel.x, 0, 10, dt); this.vel.y = damp(this.vel.y, 0, 10, dt); this.running = false; }
    const sp = this.vel.length(); this.speed = sp; this.moving = sp > 0.25;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.y * dt;
    W.collide(this.pos, 0.33);
    const gy = W.heightAt(this.pos.x, this.pos.z); this.pos.y = damp(this.pos.y, gy, 18, dt);
    // footsteps & noise
    if (this.moving && this.control) {
      this.stepAcc += sp * dt; const stride = this.running ? 1.6 : this.stance === 'crouch' ? 0.85 : 1.25;
      if (this.stepAcc > stride) { this.stepAcc = 0; const surf = W.surfaceAt(this.pos.x, this.pos.z); Audio.step(surf, this.running ? 1.4 : this.stance === 'crouch' ? 0.45 : 0.9); this.emitNoise(this.running ? 13 : this.stance === 'crouch' ? 1.2 : 4.5); this.stepKick = this.running ? 1 : 0.5; }
      this.bob += sp * dt * (this.running ? 2.0 : 2.4);
    }
    this.noiseT = Math.max(0, (this.noiseT || 0) - dt);
    this.eyeH = damp(this.eyeH, this.stance === 'crouch' ? 1.02 : 1.62, 10, dt);
    this.eyeY = this.pos.y + this.eyeH;
    // visibility
    this.inBush = W.bushAt(this.pos.x, this.pos.z);
    const light = W.lightAt(this.pos.x, this.pos.y + 1, this.pos.z);
    let v = 0.62 + light * 1.25; if (this.stance === 'crouch') v *= 0.5; if (this.running) v *= 1.3; else if (!this.moving) v *= 0.8; if (this.inBush) v *= this.stance === 'crouch' ? 0.18 : 0.45; if (W.inside(this.pos.x, this.pos.z, 'HQ')) v *= 1.15;
    this.visibility = v; this.light = light;
    // camera (before the viewmodel reads it)
    const k = this.weapons.camOffsets();
    const bobA = this.moving ? (this.running ? 0.05 : 0.026) * (this.aimT > 0.5 ? 0.4 : 1) : 0; const by = Math.sin(this.bob * 2) * bobA, bx = Math.cos(this.bob) * bobA * 0.6;
    this.cam.position.set(this.pos.x + Math.cos(this.yaw) * bx, this.eyeY + by, this.pos.z - Math.sin(this.yaw) * bx);
    this.cam.rotation.set(this.pitch + k.pitch, this.yaw + k.yaw, Math.sin(this.bob) * bobA * 0.12 + k.roll, 'YXZ');
    this.updateWeapon(dt);
    const fov = lerp(72, 72 * this.weapons.def.adsFov, this.aimT) + k.fov;
    if (Math.abs(this.cam.fov - fov) > 0.02) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
    this.hurtT = Math.max(0, this.hurtT - dt * 0.8);
    if (this.hitFrom) { this.hitFrom.t -= dt; if (this.hitFrom.t <= 0) this.hitFrom = null; }
  }
  updateWeapon(dt) {
    const can = this.control && !this.dead;
    this.gunRaise = damp(this.gunRaise, this.control ? 1 : 0, 4, dt);
    this.aimT = this.weapons.update(dt, { control: can, dead: this.dead, aim: Input.aim, running: this.running, speed: this.speed, trigger: Input.fireHeld, raised: this.gunRaise > 0.5 || this.control });
    this.updateTorso();
  }
  updateTorso() {
    const k = this.armT || 0; this.arm.visible = k > 0.01; if (!this.arm.visible) return;
    this.arm.position.set(-0.18 + k * 0.08, -0.55 + k * 0.38, -0.36); this.arm.rotation.set(0.25 + (1 - k) * 0.6, -0.55, -1.25 + Math.sin(performance.now() / 700) * 0.03);
  }
}
