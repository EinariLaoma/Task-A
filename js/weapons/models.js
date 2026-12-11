// Procedural WWI weapons for 雨中醒来: Gewehr 98 bolt-action rifle and Luger P08 pistol.
// Built with the Assembly/geometry helpers ported from Claude-of-Duty (MIT) — see js/vm/LICENSE-claude-of-duty.txt.
// Weapon-local metres, origin at the web of the shooting hand, -Z toward the muzzle, +Y up, +X right.
import * as THREE from 'three';
import { Assembly, box, blob, latheZ, rodZ, extrude, ring } from '../vm/geometry.js';

// ---- cartridges (adapted from Claude-of-Duty parts.js) ----
export function cartridge(caseLen = 0.057, rimR = 0.0059, bulletLen = 0.022) {
  const neckR = rimR * 0.7;
  const brass = latheZ([[0, 0], [0, rimR], [0.0012, rimR * 0.97], [0.002, rimR * 0.86], [0.003, rimR * 0.98], [caseLen * 0.8, rimR * 0.92], [caseLen * 0.86, neckR], [caseLen, neckR]], 14);
  const bullet = latheZ([[caseLen - 0.004, neckR * 0.98], [caseLen + bulletLen * 0.4, neckR * 0.98], [caseLen + bulletLen * 0.8, neckR * 0.6], [caseLen + bulletLen, neckR * 0.12], [caseLen + bulletLen + 0.0004, 0]], 14);
  return { brass, bullet, length: caseLen + bulletLen };
}
export function emptyCase(caseLen = 0.057, rimR = 0.0059) {
  const neckR = rimR * 0.7;
  return latheZ([[0, 0], [0, rimR], [0.0012, rimR * 0.97], [0.002, rimR * 0.86], [0.003, rimR * 0.98], [caseLen * 0.8, rimR * 0.92], [caseLen * 0.86, neckR], [caseLen, neckR * 1.02], [caseLen, neckR * 0.85], [caseLen * 0.82, neckR * 0.85]], 14);
}
const rotX = (g, a) => { g.rotateX(a); return g; };

// side profile (z, y) → extruded along X; returns geometry centred on x=0
function profile(pts, width, bevel = 0.003, curve = 8) {
  const g = extrude(pts, width, { bevel, curveSegments: curve, bevelSegments: 2 });
  g.rotateY(Math.PI / 2); // shape x → -z ... fix sign below
  g.scale(1, 1, 1);
  return g;
}
// smooth a polyline with Catmull-Rom so stock silhouettes read as carved wood, not facets
function smoothPts(pts, n = 4, closed = true) {
  const v = pts.map(p => new THREE.Vector2(p[0], p[1]));
  const c = new THREE.SplineCurve(closed ? [...v, v[0]] : v);
  return c.getSpacedPoints(pts.length * n).slice(0, -1).map(p => [p.x, p.y]);
}

// =====================================================================================
export function buildG98() {
  const bore = 0.05;          // bore axis height over the hand web
  const sightY = bore + 0.03; // iron sight line
  const body = new Assembly('g98-body');
  const zRecRear = 0.012, zRecFront = -0.205, zMuzzle = -0.84;

  // ---- stock: butt + wrist + semi pistol grip (walnut). Profile drawn in (−z, y) so extrude/rotate maps to −Z forward.
  const stockPts = smoothPts([
    [-0.34, 0.036], [-0.2, 0.028], [-0.08, 0.018], [-0.02, bore - 0.017], [0.02, bore - 0.02], [0.03, bore - 0.045],
    [0.0, -0.025], [-0.035, -0.07], [-0.065, -0.078], [-0.09, -0.06], [-0.2, -0.085], [-0.34, -0.112],
  ], 5);
  const stock = profile(stockPts, 0.043, 0.006, 10);
  body.add(stock, 'wood');
  // forend under receiver + barrel (narrower), with the magazine housing bulge
  const forePts = smoothPts([
    [0.02, bore - 0.004], [0.2, bore + 0.002], [0.5, bore + 0.002], [0.7, bore - 0.002], [0.715, bore - 0.014], [0.7, bore - 0.024],
    [0.45, bore - 0.03], [0.24, bore - 0.034], [0.14, bore - 0.058], [0.05, bore - 0.06], [0.02, bore - 0.045],
  ], 4);
  const fore = profile(forePts, 0.035, 0.005, 8);
  body.add(fore, 'wood');
  // upper handguard (half-round wood over the barrel)
  const hg = latheZ([[0, 0.0145], [0.006, 0.016], [0.26, 0.0155], [0.27, 0.012]], 20, -Math.PI * 0.55, Math.PI * 1.1);
  body.add(hg, 'wood', { y: bore, z: -0.27, rz: 0 });
  // butt plate (steel) and grip cap
  body.add(box(0.046, 0.152, 0.008, 0.002, 2), 'steel', { y: -0.038, z: 0.343, rx: 0.06 });

  // ---- receiver: rear bridge, front ring, tang
  body.add(rodZ(0.0158, 0.0158, 0.034, 28, 0.002), 'steel', { y: bore, z: zRecRear - 0.017 });
  body.add(rodZ(0.0172, 0.0172, 0.042, 28, 0.0025), 'steel', { y: bore, z: zRecFront + 0.021 });
  // receiver walls along the action opening (left wall taller: G98 thumb cut on the left)
  body.add(box(0.004, 0.022, 0.14, 0.0012, 2), 'steel', { x: -0.0135, y: bore - 0.002, z: -0.093 });
  body.add(box(0.004, 0.016, 0.14, 0.0012, 2), 'steel', { x: 0.0135, y: bore - 0.006, z: -0.093 });
  body.add(box(0.026, 0.006, 0.15, 0.0015, 2), 'steel', { y: bore - 0.016, z: -0.093 });
  body.add(box(0.012, 0.006, 0.06, 0.002, 2), 'steel', { y: bore - 0.012, z: zRecRear + 0.03, rx: 0.12 }); // tang
  // stripper clip guides on the bridge
  body.addMirrored(box(0.003, 0.006, 0.012, 0.0008, 1), 'steel', { x: 0.0075, y: bore + 0.017, z: zRecRear - 0.03 });
  // magazine floorplate + trigger guard
  body.add(box(0.026, 0.006, 0.095, 0.002, 2), 'steel', { y: bore - 0.061, z: -0.085 });
  const guard = ring(0.026, 0.0032, 18, 8, Math.PI * 1.15); guard.rotateY(Math.PI / 2); guard.rotateX(Math.PI * 0.42);
  body.add(guard, 'steel', { y: bore - 0.058, z: -0.012 });
  body.add(box(0.008, 0.004, 0.06, 0.0015, 1), 'steel', { y: bore - 0.062, z: -0.012 });
  // barrel: stepped taper, crown
  body.add(latheZ([[0, 0.0112], [0.06, 0.0112], [0.062, 0.0104], [0.3, 0.0096], [0.302, 0.0089], [zRecFront - zMuzzle - 0.002, 0.0081], [zRecFront - zMuzzle, 0.0074], [zRecFront - zMuzzle, 0.0032]], 22), 'steel', { y: bore, z: zRecFront, ry: Math.PI });
  // bands: lower band and nose cap with bayonet lug
  body.add(latheZ([[0, 0.0], [0, 0.021], [0.012, 0.021], [0.012, 0.0]], 24), 'steel_dark', { y: bore - 0.01, z: -0.51, sy: 0.92 });
  body.add(latheZ([[0, 0.0], [0, 0.0195], [0.03, 0.0185], [0.03, 0.0]], 24), 'steel_dark', { y: bore - 0.008, z: -0.715, sy: 0.9 });
  body.add(box(0.008, 0.01, 0.045, 0.0015, 1), 'steel_dark', { y: bore - 0.03, z: -0.73 });
  // cleaning rod
  body.add(rodZ(0.0028, 0.0028, 0.12, 10, 0.0005), 'steel_bright', { y: bore - 0.022, z: -0.79 });
  body.add(latheZ([[0, 0], [0, 0.0045], [0.008, 0.0045], [0.01, 0.0]], 12), 'steel_bright', { y: bore - 0.022, z: -0.86 });
  // front sight: barleycorn blade on a base
  body.add(box(0.014, 0.008, 0.022, 0.002, 2), 'steel', { y: bore + 0.011, z: zMuzzle + 0.025 });
  const blade = extrude([[-0.0035, 0], [0.0035, 0], [0.0012, 0.011], [-0.0012, 0.011]], 0.004, { bevel: 0.0003 });
  body.add(blade, 'steel_dark', { y: sightY - 0.011, z: zMuzzle + 0.025 });
  // Lange rear sight: base, leaf, notch block (V notch top at sightY)
  const rz = -0.265;
  body.add(box(0.024, 0.012, 0.07, 0.002, 2), 'steel', { y: bore + 0.012, z: rz - 0.02 });
  body.add(box(0.02, 0.004, 0.08, 0.001, 1), 'steel', { y: bore + 0.0175, z: rz - 0.015, rx: -0.03 });
  body.addMirrored(box(0.0075, 0.007, 0.006, 0.0008, 1), 'steel_dark', { x: 0.0055, y: sightY - 0.0035, z: rz });
  body.add(box(0.019, 0.003, 0.006, 0.0006, 1), 'steel_dark', { y: sightY - 0.0085, z: rz });
  // sling swivel & screws
  body.add(ring(0.008, 0.0014, 12, 6), 'steel', { y: bore - 0.045, z: -0.5, ry: Math.PI / 2 });
  for (const z of [-0.035, -0.13]) body.add(rodZ(0.003, 0.003, 0.004, 10), 'steel_bright', { y: bore - 0.064, z, rx: Math.PI / 2 });

  // ---- bolt (moving): rotates about the bore axis, then slides back
  const bolt = new Assembly('g98-bolt');
  bolt.add(rodZ(0.0089, 0.0089, 0.185, 20, 0.0012), 'steel_bright', { z: -0.075 });
  bolt.add(box(0.004, 0.0035, 0.16, 0.0008, 1), 'steel_bright', { x: 0, y: 0.009, z: -0.08 }); // guide rib
  bolt.add(latheZ([[0, 0.0105], [0.004, 0.0112], [0.032, 0.0108], [0.04, 0.009], [0.052, 0.0055], [0.058, 0.0]], 18), 'steel', { z: 0.012 }); // shroud + cocking piece
  bolt.add(box(0.012, 0.004, 0.012, 0.001, 1), 'steel', { x: 0, y: 0.012, z: 0.04 }); // safety flag
  // straight bolt handle with ball knob, sticking out to the right
  bolt.add(rodZ(0.0045, 0.0038, 0.058, 12, 0.0008), 'steel_bright', { x: 0.036, y: -0.002, z: 0.004, ry: Math.PI / 2 });
  bolt.add(new THREE.SphereGeometry(0.0108, 18, 12), 'steel_bright', { x: 0.068, y: -0.004, z: 0.004 });
  // ---- stripper clip with five rounds (moving part "magazine")
  const clip = new Assembly('g98-clip');
  clip.add(box(0.012, 0.062, 0.0028, 0.0006, 1), 'steel_dark', { y: 0.0, z: 0.0015 });
  clip.addMirrored(box(0.0015, 0.062, 0.008, 0.0004, 1), 'steel_dark', { x: 0.006, z: -0.003 });
  const rd = cartridge();
  for (let i = 0; i < 5; i++) { const y = 0.024 - i * 0.0118; clip.add(rd.brass, 'brass', { y, z: 0.0 , ry: Math.PI }); clip.add(rd.bullet, 'copper', { y, z: 0, ry: Math.PI }); }
  // ---- single loose round (moving part "round") for topping off
  const round = new Assembly('g98-round');
  round.add(rd.brass, 'brass', { ry: Math.PI }); round.add(rd.bullet, 'copper', { ry: Math.PI });
  // ---- trigger
  const trigger = new Assembly('g98-trigger');
  trigger.add(extrude([[0, 0], [0.004, -0.006], [0.0035, -0.02], [-0.001, -0.024], [-0.003, -0.012]], 0.005, { bevel: 0.0006 }), 'steel', { ry: Math.PI / 2 });
  // ---- knife (moving, rides the right hand for takedowns)
  const knife = new Assembly('g98-knife');
  knife.add(extrude([[0, -0.003], [0.12, -0.002], [0.135, 0.004], [0.11, 0.008], [0, 0.007]], 0.0028, { bevel: 0.0004 }), 'steel_bright', { ry: -Math.PI / 2 });
  knife.add(box(0.016, 0.022, 0.1, 0.005, 2), 'wood', { y: 0.002, z: 0.05 });

  const handZ = -0.315;
  return {
    id: 'rifle', label: 'Gewehr 98', fxClass: 'rifle', body,
    moving: { bolt, magazine: clip, round, trigger, knife },
    nodes: {
      muzzle: [0, bore, zMuzzle - 0.002], chamber: [0, bore, -0.1],
      eject: [0.016, bore + 0.012, -0.075], ejectDir: [0.75, 0.62, 0.2],
      sight: [0, sightY, rz], sightAxis: [0, 0, -1], ironSight: [0, sightY, rz],
      gripR: { pos: [0.026, 0.026, 0.118], finger: [0.06, -0.46, -0.886], back: [0.97, 0.1, 0.05] },
      gripL: { pos: [-0.052, bore - 0.072, handZ + 0.075], finger: [0.55, 0.78, -0.3], back: [-0.82, 0.5, 0.25] },
      handguard: { axis: [0, bore - 0.014, 0], dir: [0, 0, 1], r: 0.021, z0: handZ + 0.05, z1: handZ - 0.06 },
      magSeat: { pos: [0, bore + 0.048, zRecRear - 0.03], rot: [0, 0, 0] },
      boltRest: { pos: [0, bore, 0], rot: [0, 0, 0] }, boltTravel: [0, 0, 0.105],
      knob: [0.068, bore - 0.004, 0.004],
      triggerPivot: { pos: [0, bore - 0.04, -0.006], rot: [0, 0, 0] }, triggerPull: -0.28,
    },
    shell: { caseLen: 0.057, rimR: 0.0059 },
    magSize: { len: 0.06 },
  };
}

// =====================================================================================
export function buildP08() {
  const bore = 0.034, sightY = bore + 0.0175;
  const body = new Assembly('p08-body');
  const gripA = 0.98; // strongly raked Luger grip
  // frame (steel) around the grip, and walnut checkered panels
  const Z = pts => pts.map(([z, y]) => [-z, y]);
  const framePts = Z([[-0.07, bore - 0.012], [0.03, bore - 0.012], [0.042, bore - 0.022], [0.1, -0.086], [0.096, -0.101], [0.064, -0.101], [-0.006, -0.004], [-0.03, bore - 0.03], [-0.075, bore - 0.03]]);
  body.add(profile(smoothPts(framePts, 3), 0.026, 0.003, 6), 'steel');
  body.addMirrored(profile(smoothPts(Z([[0.014, -0.006], [0.086, -0.084], [0.07, -0.092], [0.002, -0.012]]), 3), 0.004, 0.0012, 6), 'wood', { x: 0.0135 });
  // trigger guard
  const tg = ring(0.016, 0.0026, 16, 8, Math.PI * 1.2); tg.rotateY(Math.PI / 2); tg.rotateX(Math.PI * 0.35);
  body.add(tg, 'steel', { y: bore - 0.036, z: -0.03 });
  // receiver / barrel extension and barrel
  body.add(box(0.022, 0.018, 0.1, 0.0025, 2), 'steel', { y: bore - 0.002, z: -0.02 });
  body.add(latheZ([[0, 0.0098], [0.012, 0.0098], [0.014, 0.0072], [0.1, 0.0068], [0.1, 0.003]], 20), 'steel', { y: bore, z: -0.068, ry: Math.PI });
  body.add(extrude([[-0.0025, 0], [0.0025, 0], [0.001, 0.0085], [-0.001, 0.0085]], 0.004, { bevel: 0.0003 }), 'steel_dark', { y: sightY - 0.0085, z: -0.162 });
  // magazine base visible at the grip heel
  body.add(box(0.022, 0.012, 0.03, 0.003, 2), 'wood', { y: -0.104, z: 0.086, rx: -0.2 });
  // ---- toggle (moving "slide"): rear link with knurled knobs + rear sight notch
  const toggle = new Assembly('p08-toggle');
  toggle.add(box(0.016, 0.012, 0.05, 0.002, 2), 'steel_bright', { y: 0.0, z: 0.0 });
  for (const sx of [-1, 1]) toggle.add(latheZ([[0, 0.0085], [0.004, 0.0092], [0.011, 0.0092], [0.013, 0.006], [0.014, 0]], 16), 'steel', { x: sx * 0.006, y: 0.002, z: 0.022, ry: sx * Math.PI / 2 });
  toggle.addMirrored(box(0.005, 0.006, 0.004, 0.0006, 1), 'steel_dark', { x: 0.0035, y: sightY - bore - 0.003, z: 0.012 });
  // magazine (moving)
  const mag = new Assembly('p08-mag');
  mag.add(box(0.02, 0.105, 0.026, 0.002, 2), 'steel_dark', { y: 0.0 });
  mag.add(box(0.022, 0.012, 0.03, 0.003, 2), 'wood', { y: -0.056 });
  const pr = cartridge(0.019, 0.0048, 0.011);
  mag.add(pr.brass, 'brass', { y: 0.054, z: 0.012, ry: Math.PI }); mag.add(pr.bullet, 'copper', { y: 0.054, z: 0.012, ry: Math.PI });
  const knife = new Assembly('p08-knife');
  knife.add(extrude([[0, -0.003], [0.12, -0.002], [0.135, 0.004], [0.11, 0.008], [0, 0.007]], 0.0028, { bevel: 0.0004 }), 'steel_bright', { ry: -Math.PI / 2 });
  knife.add(box(0.016, 0.022, 0.1, 0.005, 2), 'wood', { y: 0.002, z: 0.05 });
  const trigger = new Assembly('p08-trigger');
  trigger.add(extrude([[0, 0], [0.004, -0.004], [0.003, -0.016], [-0.002, -0.017]], 0.004, { bevel: 0.0005 }), 'steel', { ry: Math.PI / 2 });
  return {
    id: 'pistol', label: 'Luger P08', fxClass: 'pistol', body,
    moving: { slide: toggle, magazine: mag, trigger, knife },
    nodes: {
      muzzle: [0, bore, -0.17], chamber: [0, bore, -0.03],
      eject: [0.004, bore + 0.016, -0.03], ejectDir: [0.25, 1, 0.3],
      sight: [0, sightY, 0.045], sightAxis: [0, 0, -1], ironSight: [0, sightY, 0.045],
      gripR: { pos: [0.026, -0.004, 0.084], finger: [0.0, -0.62, -0.785], back: [0.98, 0.05, -0.15] },
      gripL: { pos: [-0.034, -0.03, 0.088], finger: [0.34, -0.28, -0.9], back: [0.15, 0.93, -0.33] },
      magSeat: { pos: [0, -0.046, 0.05], rot: [-0.6, 0, 0] },
      slideRest: { pos: [0, bore + 0.012, 0.032], rot: [0, 0, 0] }, slideTravel: [0, 0.0, 0.004],
      triggerPivot: { pos: [0, bore - 0.025, -0.032], rot: [0, 0, 0] }, triggerPull: -0.3,
    },
    shell: { caseLen: 0.019, rimR: 0.0048 },
    magSize: { len: 0.105 },
  };
}
