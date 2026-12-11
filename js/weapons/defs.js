// Weapon definitions and bolt-action animation clips (Gewehr 98, Luger P08).
import * as THREE from 'three';
import { Clip, buildClips } from '../vm/clips.js';

const v3 = (x, y, z) => [x, y, z];
const N = a => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

// wrist target that puts the gap between thumb and index finger on point P
function pinchAt(P, finger, back, reach = 0.072, lift = 0.018) {
  const f = N(finger), b = N(back);
  return { p: add(add(P, f, -reach), b, lift), finger: f, back: b };
}

function makeStab(nodes) {
  const G = nodes.gripR; const g = { p: G.pos, finger: G.finger, back: G.back, pose: 'grip' };
  const key = (t, h, pose = 'pinch', ease) => ({ t, p: h.p, finger: h.finger, back: h.back, pose, ease });
  const wRot = (t, p, r, ease) => ({ t, p, r, ease });
  const ST = 0.8;
  const stabA = { p: v3(0.07, -0.05, 0.06), finger: N([0, -0.2, -1]), back: N([0.9, 0.4, 0]) };
  const stabB = { p: v3(0.02, 0.0, -0.22), finger: N([-0.1, -0.35, -0.93]), back: N([0.95, 0.25, 0]) };
  const stab = new Clip('stab', ST, {
    weapon: [wRot(0, v3(0, 0, 0), v3(0, 0, 0)), wRot(0.2 * ST, v3(-0.1, -0.12, 0.08), v3(-0.5, 0.45, 0.55), 'out'), wRot(0.75 * ST, v3(-0.1, -0.12, 0.08), v3(-0.5, 0.45, 0.55)), wRot(1 * ST, v3(0, 0, 0), v3(0, 0, 0), 'out')],
    rhand: [{ ...g, t: 0 }, key(0.22 * ST, stabA, 'grip', 'out'), key(0.42 * ST, stabB, 'grip', 'back'), key(0.62 * ST, stabA, 'grip'), { ...g, t: 1 * ST, ease: 'out' }],
    extra: [{ t: 0, knife: 0 }, { t: 0.15 * ST, knife: 0 }, { t: 0.17 * ST, knife: 1 }, { t: 0.8 * ST, knife: 1 }, { t: 0.82 * ST, knife: 0 }, { t: 1 * ST, knife: 0 }],
    events: [{ t: 0.4 * ST, name: 'stab' }, { t: 0.995 * ST, name: 'end' }],
  });
  return stab;
}

function rifleClips(nodes, def) {
  const base = buildClips(nodes, def); // draw / holster / inspect (left hand stays on the forend)
  const bore = nodes.boltRest.pos[1];
  const G = nodes.gripR;
  const K = nodes.knob; // bolt knob, closed
  const A = 1.32; // bolt lift (rad)
  const kx = K[0], ky = K[1] - bore;
  const KU = v3(kx * Math.cos(A) - ky * Math.sin(A), bore + kx * Math.sin(A) + ky * Math.cos(A), K[2]);
  const TR = nodes.boltTravel[2];
  const KB = v3(KU[0], KU[1], KU[2] + TR);
  // hand frames on the knob
  const fD = [-0.42, 0.05, -0.9], bD = [0.45, 0.88, 0.1];   // knob down: hand over the right side
  const fU = [-0.62, -0.3, -0.72], bU = [0.62, 0.72, -0.1]; // knob up: hand above, pulling back
  const hD = pinchAt(K, fD, bD), hU = pinchAt(KU, fU, bU), hB = pinchAt(KB, fU, bU);
  const g = { p: G.pos, finger: G.finger, back: G.back, pose: 'grip' };
  const key = (t, h, pose = 'pinch', ease) => ({ t, p: h.p, finger: h.finger, back: h.back, pose, ease });
  const wRot = (t, p, r, ease) => ({ t, p, r, ease });

  // ---- cycle: full bolt throw after a shot
  const C = def.cycleTime;
  const cycle = new Clip('cycle', C, {
    weapon: [wRot(0, v3(0, 0, 0), v3(0, 0, 0)), wRot(0.14 * C, v3(-0.004, 0.006, 0.01), v3(0.05, -0.05, 0.16)), wRot(0.62 * C, v3(-0.006, 0.01, 0.016), v3(0.06, -0.08, 0.22)), wRot(1 * C, v3(0, 0, 0), v3(0, 0, 0), 'out')],
    rhand: [{ ...g, t: 0 }, key(0.16 * C, hD, 'pinch', 'out'), key(0.3 * C, hU), key(0.46 * C, hB, 'pinch', 'out'), key(0.6 * C, hU, 'pinch', 'back'), key(0.72 * C, hD), { ...g, t: 1 * C, ease: 'out' }],
    extra: [{ t: 0, lift: 0, slide: 0 }, { t: 0.17 * C, lift: 0, slide: 0 }, { t: 0.29 * C, lift: 1, slide: 0, ease: 'out' }, { t: 0.31 * C, lift: 1, slide: 0 }, { t: 0.46 * C, lift: 1, slide: 1, ease: 'out' }, { t: 0.6 * C, lift: 1, slide: 0, ease: 'back' }, { t: 0.71 * C, lift: 0, slide: 0 }, { t: 1 * C, lift: 0, slide: 0 }],
    events: [{ t: 0.28 * C, name: 'boltUp' }, { t: 0.44 * C, name: 'boltBack' }, { t: 0.58 * C, name: 'boltFwd' }, { t: 0.7 * C, name: 'boltDown' }, { t: 0.995 * C, name: 'end' }],
  });

  // ---- open: bolt up and back, hand stays on the knob
  const O = 0.48;
  const open = new Clip('open', O, {
    weapon: [wRot(0, v3(0, 0, 0), v3(0, 0, 0)), wRot(1 * O, v3(-0.008, 0.01, 0.02), v3(0.08, -0.1, 0.32))],
    rhand: [{ ...g, t: 0 }, key(0.3 * O, hD, 'pinch', 'out'), key(0.6 * O, hU), key(1 * O, hB, 'pinch', 'out')],
    extra: [{ t: 0, lift: 0, slide: 0 }, { t: 0.32 * O, lift: 0, slide: 0 }, { t: 0.6 * O, lift: 1, slide: 0, ease: 'out' }, { t: 1 * O, lift: 1, slide: 1, ease: 'out' }],
    events: [{ t: 0.58 * O, name: 'boltUp' }, { t: 0.95 * O, name: 'boltBack' }],
  });
  const heldW = v3(-0.008, 0.01, 0.02), heldR = v3(0.08, -0.1, 0.32);

  // ---- clip: stripper-clip load with the bolt open
  const seat = nodes.magSeat.pos;
  const pouch = v3(0.2, -0.2, 0.1);
  const fC = [-0.15, -0.2, -0.97], bC = [0.75, 0.62, -0.2];
  const hold = { p: add(seat, v3(0.045, 0.04, 0.085)), finger: N(fC), back: N(bC) };
  const away = { p: pouch, finger: N([-0.3, 0.2, -0.93]), back: N([0.6, 0.75, 0.2]) };
  const thumbPress = (dy) => ({ p: add(seat, v3(0.03, 0.07 + dy, 0.06)), finger: N([-0.35, -0.75, -0.55]), back: N([0.55, 0.3, -0.78]) });
  const CL = 1.85;
  const clip = new Clip('clip', CL, {
    weapon: [wRot(0, heldW, heldR), wRot(0.25 * CL, v3(-0.01, 0.0, 0.02), v3(0.16, -0.14, 0.42)), wRot(0.55 * CL, v3(-0.01, -0.004, 0.02), v3(0.1, -0.12, 0.38)), wRot(0.85 * CL, v3(-0.01, 0.004, 0.02), v3(0.12, -0.1, 0.34)), wRot(1 * CL, heldW, heldR)],
    rhand: [key(0, hB), key(0.14 * CL, away, 'open', 'out'), key(0.24 * CL, away, 'pinch'), key(0.4 * CL, hold, 'pinch', 'out'), key(0.47 * CL, hold, 'pinch'), key(0.52 * CL, thumbPress(0), 'cup'), key(0.6 * CL, thumbPress(-0.022), 'cup', 'out'), key(0.66 * CL, thumbPress(-0.004), 'cup'), key(0.74 * CL, thumbPress(-0.03), 'cup', 'out'), key(0.86 * CL, hB, 'pinch', 'out'), key(1 * CL, hB)],
    parts: [{ t: 0, mag: 1, magVisible: 1 }, { t: 0.24 * CL, mag: 1 }, { t: 0.4 * CL, mag: 1, ease: 'out' }, { t: 0.44 * CL, mag: 0 }, { t: 1 * CL, mag: 0 }],
    extra: [{ t: 0, lift: 1, slide: 1, clipVis: 0 }, { t: 0.2 * CL, clipVis: 0, lift: 1, slide: 1 }, { t: 0.21 * CL, clipVis: 1, lift: 1, slide: 1 }, { t: 0.52 * CL, clipVis: 1, push: 0, lift: 1, slide: 1 }, { t: 0.74 * CL, clipVis: 1, push: 1, lift: 1, slide: 1 }, { t: 1 * CL, clipVis: 1, push: 1, lift: 1, slide: 1 }],
    events: [{ t: 0.22 * CL, name: 'grabClip' }, { t: 0.44 * CL, name: 'clipIn' }, { t: 0.6 * CL, name: 'press' }, { t: 0.74 * CL, name: 'press' }, { t: 0.995 * CL, name: 'end' }],
  });

  // ---- round: top off a single cartridge through the open action
  const R = 0.72;
  const port = add(nodes.chamber, v3(0.006, 0.03, 0.03));
  const atPort = { p: add(port, v3(0.04, 0.03, 0.07)), finger: N([-0.4, -0.45, -0.8]), back: N([0.65, 0.5, -0.55]) };
  const round = new Clip('round', R, {
    weapon: [wRot(0, heldW, heldR), wRot(0.5 * R, v3(-0.01, 0, 0.02), v3(0.12, -0.12, 0.38)), wRot(1 * R, heldW, heldR)],
    rhand: [key(0, hB), key(0.25 * R, away, 'pinch', 'out'), key(0.55 * R, atPort, 'pinch', 'out'), key(0.66 * R, { ...atPort, p: add(atPort.p, v3(-0.004, -0.014, -0.006)) }, 'pinch'), key(1 * R, hB, 'pinch', 'out')],
    extra: [{ t: 0, lift: 1, slide: 1, roundVis: 0 }, { t: 0.24 * R, roundVis: 0, lift: 1, slide: 1 }, { t: 0.26 * R, roundVis: 1, lift: 1, slide: 1 }, { t: 0.66 * R, roundVis: 1, lift: 1, slide: 1 }, { t: 0.68 * R, roundVis: 0, lift: 1, slide: 1 }, { t: 1 * R, roundVis: 0, lift: 1, slide: 1 }],
    events: [{ t: 0.66 * R, name: 'roundIn' }, { t: 0.995 * R, name: 'end' }],
  });

  // ---- close: bolt forward and down, hand back to the grip
  const CS = 0.52;
  const close = new Clip('close', CS, {
    weapon: [wRot(0, heldW, heldR), wRot(0.45 * CS, v3(-0.006, 0.008, 0.012), v3(0.06, -0.06, 0.22), 'back'), wRot(1 * CS, v3(0, 0, 0), v3(0, 0, 0), 'out')],
    rhand: [key(0, hB), key(0.32 * CS, hU, 'pinch', 'back'), key(0.5 * CS, hD), { ...g, t: 1 * CS, ease: 'out' }],
    extra: [{ t: 0, lift: 1, slide: 1, clipVis: 1 }, { t: 0.3 * CS, lift: 1, slide: 0, clipVis: 0, ease: 'back' }, { t: 0.48 * CS, lift: 0, slide: 0, clipVis: 0 }, { t: 1 * CS, lift: 0, slide: 0, clipVis: 0 }],
    events: [{ t: 0.26 * CS, name: 'boltFwd' }, { t: 0.46 * CS, name: 'boltDown' }, { t: 0.995 * CS, name: 'end' }],
  });

  return { ...base, cycle, open, clip, round, close, stab: makeStab(nodes) };
}

export const WEAPON_DEFS = {
  rifle: {
    id: 'rifle', label: 'Gewehr 98', short: 'G98', magSize: 5, reserve: 10,
    damage: 160, headMult: 2, limbMult: 0.55, range: 300,
    cycleTime: 0.9, fireDelay: 0.05,
    spreadHip: 2.4, spreadAds: 0.04, spreadMove: 2.2, spreadAdsMove: 0.6,
    noise: 85,
    recoil: { pitch: 0.016, yaw: 0.004, kickBack: 0.055, kickUp: 0.016, roll: 0.09, punch: 0.6, freq: 6.2, damping: 0.36 },
    camKick: 0.052, camKickYaw: 0.012, fovPunch: 2.4, shake: 0.6,
    adsTime: 0.3, adsFov: 0.6, viewFov: 0.78, vmFov: 56,
    reloadTac: 2.0, reloadEmpty: 2.6, inspectTime: 3.0, drawTime: 0.7, holsterTime: 0.42,
    hipPos: [0.118, -0.158, -0.235], hipRot: [0.01, -0.045, -0.05],
    adsCant: [0, 0, 0], eyeRelief: 0.34,
    sprintPos: [0.06, -0.21, -0.2], sprintRot: [-0.42, 0.82, 0.38],
    lowReadyPos: [0.1, -0.24, -0.22], lowReadyRot: [-0.5, 0.2, -0.05],
    swayScale: 1.25, bobScale: 1.1, magLen: 0.06,
    magHand: 'r', magHandOffset: [0.006, -0.03, -0.07], magHandRot: [0, 0, 0],
    shoulderR: [0.215, -0.285, 0.17], shoulderL: [-0.19, -0.24, 0.02],
    buildClips: rifleClips,
  },
  pistol: {
    id: 'pistol', label: 'Luger P08', short: 'P08', magSize: 8, reserve: 8,
    damage: 55, headMult: 2.8, limbMult: 0.6, range: 90,
    cycleTime: 0.12, fireDelay: 0.16,
    spreadHip: 1.4, spreadAds: 0.25, spreadMove: 1.2, spreadAdsMove: 0.5,
    noise: 60,
    recoil: { pitch: 0.012, yaw: 0.006, kickBack: 0.03, kickUp: 0.024, roll: 0.05, punch: 0.4, freq: 8.5, damping: 0.42 },
    camKick: 0.03, camKickYaw: 0.01, fovPunch: 1.2, shake: 0.35,
    adsTime: 0.18, adsFov: 0.82, viewFov: 0.9, vmFov: 56,
    reloadTac: 1.7, reloadEmpty: 2.2, inspectTime: 2.6, drawTime: 0.45, holsterTime: 0.32,
    hipPos: [0.09, -0.1, -0.26], hipRot: [-0.03, 0.05, -0.06],
    adsCant: [0, 0, 0], eyeRelief: 0.36,
    sprintPos: [0.08, -0.24, -0.26], sprintRot: [-0.5, 0.45, 0.12],
    lowReadyPos: [0.09, -0.24, -0.3], lowReadyRot: [-0.45, 0.1, -0.06],
    swayScale: 1.15, bobScale: 1.05, magLen: 0.105,
    shoulderR: [0.2, -0.24, 0.12], shoulderL: [-0.2, -0.24, 0.08],
    buildClips: (nodes, def) => ({ ...buildClips(nodes, def), stab: makeStab(nodes) }),
  },
};
