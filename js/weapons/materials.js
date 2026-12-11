// Viewmodel materials: walnut, blued steel, brass, knitted wool gloves, field-grey wool sleeves.
// Replaces Claude-of-Duty's GPU material forge with the textures generated for this project.
import * as THREE from 'three';
import { Tex } from '../gfx.js';

export class WeaponMaterials {
  constructor(envMap) { this.env = envMap; this.cache = new Map(); this.lib = null; }
  t(name, repeat, srgb = true) { const t = Tex.get(name, { srgb }).clone(); t.repeat.set(repeat, repeat); t.needsUpdate = true; return t; }
  get(key) {
    if (this.cache.has(key)) return this.cache.get(key);
    let m;
    const steel = (tint, rough) => new THREE.MeshStandardMaterial({ map: this.t('gun_steel.jpg', 3), normalMap: this.t('gun_steel_n.jpg', 3, false), roughnessMap: this.t('gun_steel_mr.jpg', 3, false), metalnessMap: this.t('gun_steel_mr.jpg', 3, false), color: tint, metalness: 1, roughness: rough, envMapIntensity: 0.9 });
    switch (key) {
      case 'wood': m = new THREE.MeshStandardMaterial({ map: this.t('gun_wood.jpg', 2.4), normalMap: this.t('gun_wood_n.jpg', 2.4, false), roughnessMap: this.t('gun_wood_r.jpg', 2.4, false), roughness: 0.8, color: 0x9a8a7e, envMapIntensity: 0.7 }); m.normalScale.set(0.6, 0.6); break;
      case 'steel': m = steel(0xffffff, 1.0); break;
      case 'steel_bright': m = steel(0xc8ccd2, 0.75); m.map = null; m.color.setRGB(0.42, 0.43, 0.45); break;
      case 'steel_dark': m = steel(0x8a8a8a, 1.1); break;
      case 'brass': m = new THREE.MeshStandardMaterial({ color: 0xc89a48, metalness: 1, roughness: 0.32, envMapIntensity: 1.0 }); break;
      case 'copper': m = new THREE.MeshStandardMaterial({ color: 0xa86a44, metalness: 1, roughness: 0.38, envMapIntensity: 1.0 }); break;
      case 'glove': m = new THREE.MeshStandardMaterial({ map: this.t('cloth_wool.jpg', 6), normalMap: this.t('cloth_wool_n.jpg', 14, false), color: 0x9a8f80, roughness: 0.97, envMapIntensity: 0.35 }); m.normalScale.set(1.4, 1.4); break;
      case 'glove_pad': m = new THREE.MeshStandardMaterial({ map: this.t('cloth_wool.jpg', 6), normalMap: this.t('cloth_wool_n.jpg', 14, false), color: 0x7a7064, roughness: 0.97, envMapIntensity: 0.3 }); break;
      case 'glove_seam': m = new THREE.MeshStandardMaterial({ color: 0x3a342c, roughness: 1, envMapIntensity: 0.2 }); break;
      case 'sleeve': m = new THREE.MeshStandardMaterial({ map: this.t('cloth_wool.jpg', 3), normalMap: this.t('cloth_wool_n.jpg', 9, false), color: 0x9a9e90, roughness: 0.96, envMapIntensity: 0.3 }); m.normalScale.set(1.2, 1.2); break;
      case 'cavity': m = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9 }); break;
      default: m = new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.8, roughness: 0.45 });
    }
    m.name = 'vm-' + key;
    this.cache.set(key, m); return m;
  }
  reticle() { return new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }); }
  reticleOutline() { return this.reticle(); }
}
