import * as THREE from 'three';
import {
  ATHLETE_DIMS,
  BALL_RADIUS,
  DribblePose,
  HandContactState,
  StancePreset,
  sampleBallTrajectory,
} from '../engine/biomechanics';
import { Vec3 } from '../engine/kinematics';
import { SoftBodySnapshot } from '../engine/softbody';
import {
  createBasketballTextures,
  createJerseyTexture,
  createProSkinTexture,
  createRealisticPGFaceTexture,
  createShortsMeshTexture,
} from './textures';
import { createSoftBodyMaterial } from './softBodyMaterials';

/**
 * Helper to build anatomically tapered muscle/limb LatheGeometry centered along +Y from 0..1.
 */
function createTaperedLimbGeometry(
  profile: Array<[number, number]>,
  radialSegments = 24
): THREE.LatheGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Photogrammetry-proportioned athletic male head BufferGeometry sculpted to align directly
 * with our front-projected Paul George face albedo (brow ridge, nasal bridge/tip, cheekbones,
 * athletic squared jaw & chin).
 */
function createSculptedPGHeadGeometry(radius: number): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(radius, 40, 32);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / radius; // -1..1
    const ny = y / radius; // -1..1
    const nz = z / radius; // -1..1

    // Realistic adult 6'8" male cranial proportions (natural width-to-height balance)
    x *= 0.91;
    y *= 1.06;
    z *= 0.98;

    // Slight upper-forehead taper & authentic skull crown fullness
    if (ny > 0.35) {
      const upper = (ny - 0.35) / 0.65;
      x *= 1 - 0.06 * upper * upper;
    }

    // Subtle brow ridge & orbital contour
    if (nz > 0.35 && ny > 0.04 && ny < 0.28) {
      const browEnv = Math.sin(((ny - 0.04) / 0.24) * Math.PI) * Math.max(0, 1 - Math.abs(nx) * 1.4);
      z += radius * 0.045 * browEnv;
    }

    // Sculpted anatomical nose bridge & tip matching pg_face_albedo nose location (ny ~ -0.10..0.06)
    if (nz > 0.5 && Math.abs(nx) < 0.24 && ny > -0.22 && ny < 0.14) {
      const noseX = Math.cos((Math.abs(nx) / 0.24) * (Math.PI * 0.5));
      const noseY = Math.sin(((ny + 0.22) / 0.36) * Math.PI);
      const tipBoost = ny < -0.02 ? 1.25 : 0.85;
      z += radius * 0.13 * noseX * noseX * noseY * tipBoost;
    }

    // Refined athletic cheekbones & masculine jaw/chin contour
    if (ny < 0.05) {
      const lower = Math.min(1, (-ny + 0.05) / 1.05);
      // Squared athletic jaw narrowing gracefully to chin
      const jawTaper = 1.0 - 0.29 * Math.pow(lower, 1.85);
      x *= jawTaper;
      if (nz > 0.1) {
        const chinFocus = Math.max(0, 1 - Math.abs(nx) * 1.35);
        z += radius * 0.11 * Math.sin(lower * Math.PI) * nz * (0.45 + 0.55 * chinFocus);
        y -= radius * 0.075 * lower * lower * nz;
      }
      // Slight under-jaw neck blend at back/bottom
      if (nz < 0 && lower > 0.5) {
        z *= 1 - 0.15 * (lower - 0.5);
      }
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Multi-joint articulated anatomical NBA hand with sculpted metacarpal palm,
 * thenar thumb mound, and 5 individually articulated multi-phalanx fingers that wrap
 * around the 12.1cm basketball surface during live contact.
 */
interface ArticulatedFingerRig {
  basePivot: THREE.Group;
  midPivot: THREE.Group;
  tipPivot: THREE.Group;
  baseSplayAngle: number;
  lengthFactor: number;
}

interface ArticulatedHandRig {
  root: THREE.Group;
  wristFlexPivot: THREE.Group;
  fingers: ArticulatedFingerRig[]; // [index, middle, ring, pinky]
  thumbBase: THREE.Group;
  thumbMid: THREE.Group;
  thumbTip: THREE.Group;
  isLeft: boolean;
  disposables: Array<{ dispose: () => void }>;
}

function createArticulatedProHand(
  isLeft: boolean,
  skinMat: THREE.Material
): ArticulatedHandRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const side = isLeft ? 1 : -1;

  const root = new THREE.Group();
  const wristFlexPivot = new THREE.Group();
  root.add(wristFlexPivot);

  // Carpal wrist joint cap bridging cleanly from forearm end
  const carpalGeo = new THREE.SphereGeometry(0.027, 14, 12);
  carpalGeo.scale(1.12, 0.72, 0.92);
  const carpal = new THREE.Mesh(carpalGeo, skinMat);
  carpal.castShadow = true;
  wristFlexPivot.add(carpal);

  // Sculpted anatomical metacarpal palm (slightly cupped underside facing -Y)
  const palmGeo = new THREE.BoxGeometry(0.086, 0.023, 0.092, 4, 2, 4);
  const pAttr = palmGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pAttr.count; i++) {
    let x = pAttr.getX(i);
    let y = pAttr.getY(i);
    let z = pAttr.getZ(i);
    const nz = (z + 0.046) / 0.092; // 0 = wrist heel, 1 = knuckle line
    // Taper slightly toward wrist heel; broaden subtly at MCP knuckles
    x *= 0.78 + 0.26 * nz;
    // Slight ergonomic palm arch (concave toward -Y to cup the basketball!)
    const arch = Math.max(0, 1 - (x / 0.045) ** 2) * 0.0045;
    y += arch;
    // Rounded corners
    const edge = Math.hypot(x / 0.048, (z - 0.002) / 0.05);
    if (edge > 0.85) {
      y *= Math.max(0.55, 1 - (edge - 0.85) * 0.9);
    }
    pAttr.setXYZ(i, x, y, z);
  }
  palmGeo.computeVertexNormals();
  const palmMesh = new THREE.Mesh(palmGeo, skinMat);
  palmMesh.position.set(0, 0.0, 0.046);
  palmMesh.castShadow = true;
  wristFlexPivot.add(palmMesh);

  // Thenar thumb muscle mound & hypothenar heel pad for realistic palm contour
  const thenarGeo = new THREE.SphereGeometry(0.023, 12, 10);
  thenarGeo.scale(0.88, 0.62, 1.38);
  const thenar = new THREE.Mesh(thenarGeo, skinMat);
  thenar.position.set(-side * 0.026, -0.005, 0.032);
  wristFlexPivot.add(thenar);

  const hypothenarGeo = new THREE.SphereGeometry(0.019, 12, 10);
  hypothenarGeo.scale(0.75, 0.6, 1.45);
  const hypothenar = new THREE.Mesh(hypothenarGeo, skinMat);
  hypothenar.position.set(side * 0.029, -0.004, 0.034);
  wristFlexPivot.add(hypothenar);

  disposables.push(carpalGeo, palmGeo, thenarGeo, hypothenarGeo);

  // Shared tapered phalanx builder along +Z (0..len)
  const makePhalanxMesh = (rBase: number, rTip: number, len: number): THREE.Mesh => {
    const geo = new THREE.CylinderGeometry(rTip, rBase, len, 10, 1);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, len * 0.5);
    disposables.push(geo);
    const m = new THREE.Mesh(geo, skinMat);
    m.castShadow = true;
    return m;
  };

  const makeJointCap = (r: number): THREE.Mesh => {
    const geo = new THREE.SphereGeometry(r, 10, 8);
    disposables.push(geo);
    const m = new THREE.Mesh(geo, skinMat);
    m.castShadow = true;
    return m;
  };

  // 4 Articulated Fingers: Index, Middle, Ring, Pinky (scaled to authentic 6'8" NBA wing hand span)
  // For right hand (side = -1): thumb is at +X (medial/inside), pinky is at -X (lateral/outside)
  // For left hand (side = +1): thumb is at -X (medial/inside), pinky is at +X (lateral/outside)
  const fingerSpecs = [
    { name: 'index', x: -side * 0.031, z: 0.09, len: [0.044, 0.029, 0.024], r: 0.0094, splay: -side * 0.24 },
    { name: 'middle', x: -side * 0.009, z: 0.094, len: [0.048, 0.032, 0.025], r: 0.0096, splay: -side * 0.05 },
    { name: 'ring', x: side * 0.012, z: 0.091, len: [0.044, 0.029, 0.023], r: 0.009, splay: side * 0.14 },
    { name: 'pinky', x: side * 0.032, z: 0.084, len: [0.035, 0.023, 0.02], r: 0.0079, splay: side * 0.34 },
  ];

  const fingers: ArticulatedFingerRig[] = fingerSpecs.map((spec) => {
    const basePivot = new THREE.Group();
    basePivot.position.set(spec.x, 0.0, spec.z);
    wristFlexPivot.add(basePivot);

    // MCP knuckle + proximal phalanx
    basePivot.add(makeJointCap(spec.r * 1.08));
    basePivot.add(makePhalanxMesh(spec.r, spec.r * 0.9, spec.len[0]));

    // PIP knuckle + middle phalanx
    const midPivot = new THREE.Group();
    midPivot.position.set(0, 0, spec.len[0]);
    basePivot.add(midPivot);
    midPivot.add(makeJointCap(spec.r * 0.92));
    midPivot.add(makePhalanxMesh(spec.r * 0.89, spec.r * 0.8, spec.len[1]));

    // DIP knuckle + distal fingertip pad
    const tipPivot = new THREE.Group();
    tipPivot.position.set(0, 0, spec.len[1]);
    midPivot.add(tipPivot);
    tipPivot.add(makeJointCap(spec.r * 0.8));
    tipPivot.add(makePhalanxMesh(spec.r * 0.78, spec.r * 0.66, spec.len[2]));

    // Rounded fingertip cushion pad
    const tipPad = makeJointCap(spec.r * 0.68);
    tipPad.scale.set(1.0, 0.82, 1.12);
    tipPad.position.set(0, -0.001, spec.len[2]);
    tipPivot.add(tipPad);

    return {
      basePivot,
      midPivot,
      tipPivot,
      baseSplayAngle: spec.splay,
      lengthFactor: spec.len[0] / 0.048,
    };
  });

  // Opposable 3-segment Anatomical Thumb (curves across the side/front hemisphere of the basketball)
  const thumbBase = new THREE.Group();
  thumbBase.position.set(-side * 0.038, -0.006, 0.034);
  wristFlexPivot.add(thumbBase);
  thumbBase.add(makeJointCap(0.0115));
  thumbBase.add(makePhalanxMesh(0.0115, 0.0102, 0.036));

  const thumbMid = new THREE.Group();
  thumbMid.position.set(0, 0, 0.036);
  thumbBase.add(thumbMid);
  thumbMid.add(makeJointCap(0.0102));
  thumbMid.add(makePhalanxMesh(0.01, 0.0088, 0.028));

  const thumbTip = new THREE.Group();
  thumbTip.position.set(0, 0, 0.028);
  thumbMid.add(thumbTip);
  thumbTip.add(makeJointCap(0.0088));
  thumbTip.add(makePhalanxMesh(0.0086, 0.0074, 0.023));
  const thumbPad = makeJointCap(0.0078);
  thumbPad.scale.set(1.05, 0.82, 1.15);
  thumbPad.position.set(0, -0.001, 0.023);
  thumbTip.add(thumbPad);

  return {
    root,
    wristFlexPivot,
    fingers,
    thumbBase,
    thumbMid,
    thumbTip,
    isLeft,
    disposables,
  };
}

// Pre-allocated zero-GC scratch math for hand-to-ball contact alignment
const _hWrist = new THREE.Vector3();
const _hElbow = new THREE.Vector3();
const _hForearmDir = new THREE.Vector3();
const _hContactPt = new THREE.Vector3();
const _hNormal = new THREE.Vector3();
const _hTangentFwd = new THREE.Vector3();
const _hRight = new THREE.Vector3();
const _hFreeUp = new THREE.Vector3();
const _hFreeRight = new THREE.Vector3();
const _hMatContact = new THREE.Matrix4();
const _hMatFree = new THREE.Matrix4();
const _hQuatContact = new THREE.Quaternion();
const _hQuatFree = new THREE.Quaternion();
const _hQuatFinal = new THREE.Quaternion();
const _hContactPos = new THREE.Vector3();

function updateArticulatedHand(
  hand: ArticulatedHandRig,
  elbow: Vec3,
  wrist: Vec3,
  contact: HandContactState
): void {
  const side = hand.isLeft ? 1 : -1;
  _hElbow.set(elbow.x, elbow.y, elbow.z);
  _hWrist.set(wrist.x, wrist.y, wrist.z);

  // Forearm forward direction (from elbow through wrist)
  _hForearmDir.subVectors(_hWrist, _hElbow);
  if (_hForearmDir.lengthSq() < 1e-6) _hForearmDir.set(0, -0.5, 0.86);
  else _hForearmDir.normalize();

  // 1. Free-hand athletic orientation (palm faces downward/inward naturally along forearm)
  _hFreeUp.set(side * 0.25, 0.94, 0.22).normalize();
  _hFreeRight.crossVectors(_hFreeUp, _hForearmDir);
  if (_hFreeRight.lengthSq() < 1e-6) _hFreeRight.set(1, 0, 0);
  else _hFreeRight.normalize();
  _hFreeUp.crossVectors(_hForearmDir, _hFreeRight).normalize();
  _hMatFree.makeBasis(_hFreeRight, _hFreeUp, _hForearmDir);
  _hQuatFree.setFromRotationMatrix(_hMatFree);

  // 2. Exact basketball-surface tangent contact orientation (palm face -Y sits flush on leather!)
  _hContactPt.set(
    contact.ballContactPoint.x,
    contact.ballContactPoint.y,
    contact.ballContactPoint.z
  );
  _hNormal
    .set(contact.ballSurfaceNormal.x, contact.ballSurfaceNormal.y, contact.ballSurfaceNormal.z)
    .normalize();

  // Project vector from wrist -> contact point onto tangent plane of the basketball
  _hTangentFwd.subVectors(_hContactPt, _hWrist);
  _hTangentFwd.addScaledVector(_hNormal, -_hTangentFwd.dot(_hNormal));
  if (_hTangentFwd.lengthSq() < 1e-6) {
    _hTangentFwd.set(-side * 0.2, 0, 1).normalize();
  } else {
    _hTangentFwd.normalize();
  }
  _hRight.crossVectors(_hNormal, _hTangentFwd).normalize();
  _hTangentFwd.crossVectors(_hRight, _hNormal).normalize();
  _hMatContact.makeBasis(_hRight, _hNormal, _hTangentFwd);
  _hQuatContact.setFromRotationMatrix(_hMatContact);

  // Smoothly blend wrist orientation & position onto the basketball leather surface
  const w = contact.contactWeight;
  _hQuatFinal.copy(_hQuatFree).slerp(_hQuatContact, w);
  hand.root.quaternion.copy(_hQuatFinal);

  // Position palm center flush at BALL_RADIUS + 0.013 when contactWeight = 1 so fingertips wrap the sphere
  _hContactPos
    .copy(_hContactPt)
    .addScaledVector(_hNormal, 0.015)
    .addScaledVector(_hTangentFwd, -0.056);
  hand.root.position.lerpVectors(_hWrist, _hContactPos, w * 0.85);

  // Apply crisp wrist flexion (gooseneck snap on push release, cocked back on pocket load)
  hand.wristFlexPivot.rotation.set(contact.wristFlex * (1 - w * 0.72), 0, 0);

  // 3. Articulate all 4 fingers (splay wide & curl smoothly around the 12.1cm basketball radius!)
  // Remember in local hand space: +Z = finger length, -Y = palm underside (positive X rotation curls fingers DOWN toward -Y!)
  const curl = contact.fingerCurl;
  const spread = contact.fingerSpread;
  for (let i = 0; i < hand.fingers.length; i++) {
    const f = hand.fingers[i];
    const spreadRad = f.baseSplayAngle * (0.45 + spread * 0.95);
    const mcpCurl = 0.14 + curl * 0.52;
    const pipCurl = 0.16 + curl * 0.56;
    const dipCurl = 0.12 + curl * 0.44;

    f.basePivot.rotation.set(mcpCurl, spreadRad, 0);
    f.midPivot.rotation.set(pipCurl, 0, 0);
    f.tipPivot.rotation.set(dipCurl, 0, 0);
  }

  // Opposable thumb wraps inward & downward to lock the basketball securely in the pocket
  const thumbOut = -side * (0.44 + spread * 0.42);
  const thumbDrop = 0.24 + curl * 0.34;
  hand.thumbBase.rotation.set(thumbDrop, thumbOut, side * 0.46);
  hand.thumbMid.rotation.set(0.14 + curl * 0.38, -side * 0.08, 0);
  hand.thumbTip.rotation.set(0.12 + curl * 0.32, 0, 0);
}

/**
 * Builds a sleek PG-inspired low-top signature basketball sneaker pivoted at ankle joint
 * with outsole flush at y = -ATHLETE_DIMS.footHeight.
 */
function createProSneaker(
  isLeft: boolean,
  upperMat: THREE.Material,
  accentMat: THREE.Material,
  soleMat: THREE.Material,
  collarMat: THREE.Material
): THREE.Group {
  const shoe = new THREE.Group();
  const h = ATHLETE_DIMS.footHeight;
  const side = isLeft ? 1 : -1;

  // Rubber traction outsole flush at y = -h
  const outsoleGeo = new THREE.BoxGeometry(0.11, 0.022, 0.3);
  const outsole = new THREE.Mesh(outsoleGeo, soleMat);
  outsole.position.set(0, -h + 0.011, 0.068);
  outsole.castShadow = true;
  outsole.receiveShadow = true;
  shoe.add(outsole);

  // Sculpted responsive midsole foam
  const midsoleGeo = new THREE.BoxGeometry(0.104, 0.025, 0.29);
  const midsole = new THREE.Mesh(midsoleGeo, upperMat);
  midsole.position.set(0, -h + 0.032, 0.065);
  midsole.castShadow = true;
  shoe.add(midsole);

  // Crimson-red heel stabilizer clip & forefoot zoom accent
  const heelClipGeo = new THREE.BoxGeometry(0.108, 0.034, 0.072);
  const heelClip = new THREE.Mesh(heelClipGeo, accentMat);
  heelClip.position.set(0, -h + 0.052, -0.044);
  heelClip.castShadow = true;
  shoe.add(heelClip);

  // Main upper vamp
  const vampGeo = new THREE.BoxGeometry(0.098, 0.056, 0.19);
  const vamp = new THREE.Mesh(vampGeo, upperMat);
  vamp.position.set(0, -h + 0.064, 0.044);
  vamp.castShadow = true;
  shoe.add(vamp);

  // Sleek tapered toebox
  const toeGeo = new THREE.SphereGeometry(0.048, 16, 12);
  toeGeo.scale(1.0, 0.62, 1.44);
  const toe = new THREE.Mesh(toeGeo, upperMat);
  toe.position.set(0, -h + 0.05, 0.146);
  toe.castShadow = true;
  shoe.add(toe);

  // Padded athletic ankle collar & tongue
  const collarGeo = new THREE.CylinderGeometry(0.047, 0.051, 0.074, 18);
  const collar = new THREE.Mesh(collarGeo, collarMat);
  collar.position.set(0, -h + 0.094, -0.008);
  collar.castShadow = true;
  shoe.add(collar);

  const lateralBarGeo = new THREE.BoxGeometry(0.01, 0.018, 0.125);
  const lateralBar = new THREE.Mesh(lateralBarGeo, accentMat);
  lateralBar.position.set(side * 0.05, -h + 0.052, 0.058);
  shoe.add(lateralBar);

  return shoe;
}

// Pre-allocated zero-GC scratch vectors and quaternions
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _spinAxis = new THREE.Vector3();

function orientLimbSegment(mesh: THREE.Object3D, start: Vec3, end: Vec3) {
  _vA.set(start.x, start.y, start.z);
  _vB.set(end.x, end.y, end.z);
  _vDir.subVectors(_vB, _vA);
  const len = _vDir.length();
  mesh.position.copy(_vA);
  if (len > 1e-5) {
    _vDir.divideScalar(len);
    _quat.setFromUnitVectors(_up, _vDir);
    mesh.quaternion.copy(_quat);
    mesh.scale.set(1, len, 1);
  }
}

export interface AthleteRigHandle {
  root: THREE.Group;
  ballMesh: THREE.Mesh;
  mocapGroup: THREE.Group;
  setMocapVisible: (visible: boolean) => void;
  rebuildTrajectory: (stance: StancePreset) => void;
  updatePose: (pose: DribblePose, softBody?: SoftBodySnapshot, elapsedSec?: number) => void;
  dispose: () => void;
}

/**
 * Creates a photorealistic 6'8" Paul George-style NBA wing (#13) powered by
 * Nano Banana photogrammetry face/skin/pebbled-leather/jersey-mesh PBR textures,
 * articulated 5-finger ball-contact hands, and live soft-body muscle/cloth physics.
 */
export function createAthleteRig(maxAnisotropy: number): AthleteRigHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Photorealistic PBR Materials (Nano Banana textures + calibrated subtle soft-body tissue/cloth shaders)
  const faceTex = createRealisticPGFaceTexture(maxAnisotropy);
  const skinTex = createProSkinTexture(maxAnisotropy);
  const jerseyTex = createJerseyTexture(maxAnisotropy);
  const shortsTex = createShortsMeshTexture(maxAnisotropy);

  const faceSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: faceTex,
      color: 0xffffff,
      roughness: 0.46,
      metalness: 0.0,
    }),
    'skin',
    { rimColor: new THREE.Color(0xffe4cc), rimStrength: 0.08, sssStrength: 0.06 }
  );

  const skinRightArmSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: skinTex,
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.0,
    }),
    'skin',
    { rimColor: new THREE.Color(0xffe4cc), rimStrength: 0.09, sssStrength: 0.06 }
  );

  const skinLeftLegSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: skinTex,
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.0,
    }),
    'skin',
    { rimColor: new THREE.Color(0xffe4cc), rimStrength: 0.09, sssStrength: 0.06 }
  );

  // Tight athletic low-fade buzzed scalp texture material
  const fadeHairMat = new THREE.MeshStandardMaterial({
    color: 0x151313,
    roughness: 0.92,
    metalness: 0.0,
  });

  const jerseySb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: jerseyTex,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.03,
    }),
    'cloth',
    { rimColor: new THREE.Color(0xc7dcff), rimStrength: 0.12, clothInvertV: false }
  );

  const shortsSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: shortsTex,
      color: 0xffffff,
      roughness: 0.8,
      metalness: 0.03,
      side: THREE.DoubleSide,
    }),
    'cloth',
    { rimColor: new THREE.Color(0xbcd3ff), rimStrength: 0.11, clothInvertV: true }
  );

  const sleeveLeftArmSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x121620,
      roughness: 0.64,
      metalness: 0.05,
    }),
    'skin',
    { rimColor: new THREE.Color(0xaecbff), rimStrength: 0.14, sssStrength: 0.0 }
  );

  const sleeveRightLegSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x121620,
      roughness: 0.64,
      metalness: 0.05,
    }),
    'skin',
    { rimColor: new THREE.Color(0xaecbff), rimStrength: 0.14, sssStrength: 0.0 }
  );

  const bandMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.84,
    metalness: 0.0,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.86,
    metalness: 0.0,
  });
  const shoeUpperMat = new THREE.MeshStandardMaterial({
    color: 0xf4f6fa,
    roughness: 0.34,
    metalness: 0.08,
  });
  const shoeAccentMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.32,
    metalness: 0.12,
  });
  const shoeSoleMat = new THREE.MeshStandardMaterial({
    color: 0x181e29,
    roughness: 0.86,
    metalness: 0.02,
  });
  const shoeCollarMat = new THREE.MeshStandardMaterial({
    color: 0x121722,
    roughness: 0.68,
    metalness: 0.04,
  });

  disposables.push(
    faceTex,
    skinTex,
    jerseyTex,
    shortsTex,
    faceSb.material,
    skinRightArmSb.material,
    skinLeftLegSb.material,
    fadeHairMat,
    jerseySb.material,
    shortsSb.material,
    sleeveLeftArmSb.material,
    sleeveRightLegSb.material,
    bandMat,
    sockMat,
    shoeUpperMat,
    shoeAccentMat,
    shoeSoleMat,
    shoeCollarMat
  );

  // 2. Sculpted Pelvis & Soft-Body Draping Basketball Shorts Waist
  const pelvisGroup = new THREE.Group();
  const waistGeo = new THREE.CylinderGeometry(0.15, 0.165, 0.19, 26, 6);
  waistGeo.scale(1.08, 1, 0.8);
  const waistMesh = new THREE.Mesh(waistGeo, shortsSb.material);
  waistMesh.position.y = -0.02;
  waistMesh.castShadow = true;
  pelvisGroup.add(waistMesh);

  const hipSeatGeo = new THREE.SphereGeometry(0.155, 22, 16);
  hipSeatGeo.scale(1.1, 0.65, 0.84);
  const hipSeatMesh = new THREE.Mesh(hipSeatGeo, shortsSb.material);
  hipSeatMesh.position.y = -0.085;
  hipSeatMesh.castShadow = true;
  pelvisGroup.add(hipSeatMesh);

  const waistbandGeo = new THREE.CylinderGeometry(0.154, 0.154, 0.024, 26);
  waistbandGeo.scale(1.08, 1, 0.8);
  const waistbandMesh = new THREE.Mesh(waistbandGeo, shoeAccentMat);
  waistbandMesh.position.y = 0.068;
  pelvisGroup.add(waistbandMesh);
  root.add(pelvisGroup);
  disposables.push(waistGeo, hipSeatGeo, waistbandGeo);

  // 3. Soft-Body Flowing Athletic Torso & #13 Pro Mesh Jersey
  const torsoGroup = new THREE.Group();
  const torsoProfile: Array<[number, number]> = [
    [0.152, -0.02],
    [0.146, 0.08],
    [0.149, 0.22],
    [0.162, 0.38],
    [0.184, 0.56],
    [0.206, 0.74],
    [0.2, 0.88],
    [0.164, 0.96],
    [0.1, 1.02],
  ];
  const torsoGeo = createTaperedLimbGeometry(torsoProfile, 32);
  torsoGeo.rotateY(Math.PI / 2);
  torsoGeo.scale(1.05, 1, 0.72);
  const torsoMesh = new THREE.Mesh(torsoGeo, jerseySb.material);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Organic sloping trapezius & clavicle bridge seamlessly connecting neck into shoulders
  const trapGeo = new THREE.SphereGeometry(0.155, 22, 16);
  trapGeo.scale(1.18, 0.38, 0.65);
  const trapMesh = new THREE.Mesh(trapGeo, skinRightArmSb.material);
  trapMesh.position.set(0, 0.955, 0.002);
  torsoGroup.add(trapMesh);

  const jerseyStrapGeo = new THREE.CapsuleGeometry(0.058, 0.26, 8, 16);
  jerseyStrapGeo.rotateZ(Math.PI / 2);
  const jerseyStrap = new THREE.Mesh(jerseyStrapGeo, jerseySb.material);
  jerseyStrap.position.set(0, 0.89, -0.004);
  jerseyStrap.castShadow = true;
  torsoGroup.add(jerseyStrap);

  root.add(torsoGroup);
  disposables.push(torsoGeo, trapGeo, jerseyStrapGeo);

  // Continuous athletic NBA wing neck (natural sternocleidomastoid fullness)
  const neckProfile: Array<[number, number]> = [
    [0.072, -0.08],
    [0.062, 0.32],
    [0.056, 0.76],
    [0.059, 1.0],
  ];
  const neckGeo = createTaperedLimbGeometry(neckProfile, 20);
  const neckMesh = new THREE.Mesh(neckGeo, skinRightArmSb.material);
  neckMesh.castShadow = true;
  root.add(neckMesh);
  disposables.push(neckGeo);

  // 4. Photorealistic Paul George-Style Sculpted Head + Crisp Low-Taper Fade
  const headGroup = new THREE.Group();
  const rHead = ATHLETE_DIMS.headRadius;
  const headGeo = createSculptedPGHeadGeometry(rHead);
  const headMesh = new THREE.Mesh(headGeo, faceSb.material);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Sculpted ears matching medium-brown skin albedo
  const earGeo = new THREE.SphereGeometry(0.019, 12, 10);
  earGeo.scale(0.38, 1.08, 0.72);
  const leftEar = new THREE.Mesh(earGeo, skinRightArmSb.material);
  leftEar.position.set(0.094, -0.008, -0.006);
  const rightEar = new THREE.Mesh(earGeo, skinRightArmSb.material);
  rightEar.position.set(-0.094, -0.008, -0.006);
  headGroup.add(leftEar, rightEar);

  // Tight velvety NBA low-fade crown cap (sits cleanly behind the sharp forehead line-up)
  const fadeCapGeo = new THREE.SphereGeometry(
    rHead * 1.022,
    28,
    18,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.41
  );
  fadeCapGeo.scale(0.915, 1.068, 0.985);
  const fadeCap = new THREE.Mesh(fadeCapGeo, fadeHairMat);
  fadeCap.position.set(0, 0.008, -0.008);
  fadeCap.rotation.x = -0.17;
  fadeCap.castShadow = true;
  headGroup.add(fadeCap);

  root.add(headGroup);
  disposables.push(headGeo, earGeo, fadeCapGeo);

  // 5. Soft-Body Sculpted 6'8" Wing Legs, Mesh Shorts Trunks, Compression Tight & Sneakers
  const thighProfile: Array<[number, number]> = [
    [0.09, 0.0],
    [0.092, 0.24],
    [0.081, 0.56],
    [0.063, 0.86],
    [0.054, 1.0],
  ];
  const thighGeo = createTaperedLimbGeometry(thighProfile, 24);

  const shortsLegProfile: Array<[number, number]> = [
    [0.092, -0.04],
    [0.1, 0.14],
    [0.105, 0.34],
    [0.109, 0.52],
    [0.112, 0.64],
  ];
  const shortsLegGeo = createTaperedLimbGeometry(shortsLegProfile, 24);

  const shinProfile: Array<[number, number]> = [
    [0.053, 0.0],
    [0.064, 0.26],
    [0.055, 0.56],
    [0.039, 0.85],
    [0.037, 1.0],
  ];
  const shinGeo = createTaperedLimbGeometry(shinProfile, 24);

  const sockTubeGeo = new THREE.CylinderGeometry(0.044, 0.04, 0.32, 18);
  sockTubeGeo.translate(0, 0.84, 0);

  const makeThighGroup = (legMat: THREE.Material) => {
    const g = new THREE.Group();
    const leg = new THREE.Mesh(thighGeo, legMat);
    leg.castShadow = true;
    const shortsTrunk = new THREE.Mesh(shortsLegGeo, shortsSb.material);
    shortsTrunk.castShadow = true;
    g.add(leg, shortsTrunk);
    return g;
  };

  const makeShinGroup = (legMat: THREE.Material) => {
    const g = new THREE.Group();
    const calf = new THREE.Mesh(shinGeo, legMat);
    calf.castShadow = true;
    const sock = new THREE.Mesh(sockTubeGeo, sockMat);
    sock.castShadow = true;
    g.add(calf, sock);
    return g;
  };

  const rightThighGroup = makeThighGroup(sleeveRightLegSb.material);
  const leftThighGroup = makeThighGroup(skinLeftLegSb.material);
  const rightShinGroup = makeShinGroup(sleeveRightLegSb.material);
  const leftShinGroup = makeShinGroup(skinLeftLegSb.material);

  const kneeJointGeo = new THREE.SphereGeometry(0.053, 16, 14);
  const rightKneeMesh = new THREE.Mesh(kneeJointGeo, sleeveRightLegSb.material);
  const leftKneeMesh = new THREE.Mesh(kneeJointGeo, skinLeftLegSb.material);
  rightKneeMesh.castShadow = true;
  leftKneeMesh.castShadow = true;

  const rightShoe = createProSneaker(false, shoeUpperMat, shoeAccentMat, shoeSoleMat, shoeCollarMat);
  const leftShoe = createProSneaker(true, shoeUpperMat, shoeAccentMat, shoeSoleMat, shoeCollarMat);

  root.add(
    rightThighGroup,
    leftThighGroup,
    rightShinGroup,
    leftShinGroup,
    rightKneeMesh,
    leftKneeMesh,
    rightShoe,
    leftShoe
  );
  disposables.push(thighGeo, shortsLegGeo, shinGeo, sockTubeGeo, kneeJointGeo);

  // 6. Sculpted Anatomical Arms + Articulated 5-Finger Pro Hands
  const upperArmProfile: Array<[number, number]> = [
    [0.057, -0.04],
    [0.06, 0.16],
    [0.055, 0.38],
    [0.049, 0.68],
    [0.042, 0.94],
    [0.039, 1.0],
  ];
  const upperArmGeo = createTaperedLimbGeometry(upperArmProfile, 22);

  // Authentic NBA shooting sleeve starting cleanly below the left deltoid cap
  const shootingSleeveUpperProfile: Array<[number, number]> = [
    [0.0565, 0.21],
    [0.057, 0.38],
    [0.0505, 0.68],
    [0.0435, 0.94],
    [0.0405, 1.0],
  ];
  const shootingSleeveUpperGeo = createTaperedLimbGeometry(shootingSleeveUpperProfile, 22);

  const forearmProfile: Array<[number, number]> = [
    [0.041, 0.0],
    [0.045, 0.24],
    [0.037, 0.6],
    [0.029, 0.92],
    [0.027, 1.0],
  ];
  const forearmGeo = createTaperedLimbGeometry(forearmProfile, 22);

  const deltoidGeo = new THREE.SphereGeometry(0.058, 18, 14);
  deltoidGeo.scale(0.94, 1.06, 0.92);
  const elbowGeo = new THREE.SphereGeometry(0.04, 14, 12);

  const rightDeltoid = new THREE.Mesh(deltoidGeo, skinRightArmSb.material);
  const leftDeltoid = new THREE.Mesh(deltoidGeo, skinRightArmSb.material);
  rightDeltoid.castShadow = true;
  leftDeltoid.castShadow = true;

  const rightUpperArm = new THREE.Mesh(upperArmGeo, skinRightArmSb.material);
  rightUpperArm.castShadow = true;

  const leftUpperArm = new THREE.Group();
  const leftUpperSkin = new THREE.Mesh(upperArmGeo, skinRightArmSb.material);
  leftUpperSkin.castShadow = true;
  const leftUpperSleeve = new THREE.Mesh(shootingSleeveUpperGeo, sleeveLeftArmSb.material);
  leftUpperSleeve.castShadow = true;
  leftUpperArm.add(leftUpperSkin, leftUpperSleeve);

  const rightElbowMesh = new THREE.Mesh(elbowGeo, skinRightArmSb.material);
  const leftElbowMesh = new THREE.Mesh(elbowGeo, sleeveLeftArmSb.material);

  const rightForearmGroup = new THREE.Group();
  const rightForearmMesh = new THREE.Mesh(forearmGeo, skinRightArmSb.material);
  rightForearmMesh.castShadow = true;
  const wristBandGeo = new THREE.CylinderGeometry(0.036, 0.035, 0.14, 16);
  wristBandGeo.translate(0, 0.86, 0);
  const rightWristBand = new THREE.Mesh(wristBandGeo, bandMat);
  rightForearmGroup.add(rightForearmMesh, rightWristBand);

  const leftForearmMesh = new THREE.Mesh(forearmGeo, sleeveLeftArmSb.material);
  leftForearmMesh.castShadow = true;

  // Articulated 5-finger hands with realistic palm contour & live ball-surface wrapping
  const rightHandRig = createArticulatedProHand(false, skinRightArmSb.material);
  const leftHandRig = createArticulatedProHand(true, skinRightArmSb.material);

  root.add(
    rightDeltoid,
    leftDeltoid,
    rightUpperArm,
    leftUpperArm,
    rightElbowMesh,
    leftElbowMesh,
    rightForearmGroup,
    leftForearmMesh,
    rightHandRig.root,
    leftHandRig.root
  );
  disposables.push(
    upperArmGeo,
    shootingSleeveUpperGeo,
    forearmGeo,
    deltoidGeo,
    elbowGeo,
    wristBandGeo,
    ...rightHandRig.disposables,
    ...leftHandRig.disposables
  );

  // 7. Photorealistic Pebbled Leather Soft-Body Pro NBA Basketball
  const ballTextures = createBasketballTextures(maxAnisotropy);
  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 40, 32);
  const ballSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: ballTextures.map,
      bumpMap: ballTextures.bumpMap,
      bumpScale: 0.0042,
      roughness: 0.52,
      metalness: 0.02,
    }),
    'ball',
    { rimColor: new THREE.Color(0xffb47a), rimStrength: 0.14 }
  );
  const ballMesh = new THREE.Mesh(ballGeo, ballSb.material);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = true;
  root.add(ballMesh);
  disposables.push(ballTextures, ballGeo, ballSb.material);

  // 8. Optional Motion-Capture Overlay (Joint Markers, Kinematic Vectors & Ball Trajectory Curve)
  const mocapGroup = new THREE.Group();
  const jointCount = 15;
  const markerGeo = new THREE.SphereGeometry(0.017, 12, 10);
  const markerArmMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  const markerBodyMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const markerMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < jointCount; i++) {
    const m = new THREE.Mesh(markerGeo, i >= 9 ? markerArmMat : markerBodyMat);
    mocapGroup.add(m);
    markerMeshes.push(m);
  }

  const bonePairsCount = 14;
  const bonePositions = new Float32Array(bonePairsCount * 2 * 3);
  const boneLineGeo = new THREE.BufferGeometry();
  boneLineGeo.setAttribute('position', new THREE.BufferAttribute(bonePositions, 3));
  const boneLineMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.85,
  });
  const boneLines = new THREE.LineSegments(boneLineGeo, boneLineMat);
  mocapGroup.add(boneLines);

  let trajMesh: THREE.Mesh | null = null;
  const trajMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.65,
  });

  const rebuildTrajectory = (stance: StancePreset) => {
    if (trajMesh) {
      mocapGroup.remove(trajMesh);
      trajMesh.geometry.dispose();
    }
    const pts = sampleBallTrajectory(stance, 96).map((p) => new THREE.Vector3(p.x, p.y, p.z));
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const tubeGeo = new THREE.TubeGeometry(curve, 112, 0.0085, 8, true);
    trajMesh = new THREE.Mesh(tubeGeo, trajMat);
    mocapGroup.add(trajMesh);
  };
  rebuildTrajectory('pro');

  mocapGroup.visible = false;
  root.add(mocapGroup);
  disposables.push(markerGeo, markerArmMat, markerBodyMat, boneLineGeo, boneLineMat, trajMat);

  // Per-frame zero-allocation rig + articulated hand-contact + soft-body shader update
  const updatePose = (pose: DribblePose, softBody?: SoftBodySnapshot, elapsedSec = 0) => {
    // Pelvis
    pelvisGroup.position.set(pose.pelvis.x, pose.pelvis.y, pose.pelvis.z);
    pelvisGroup.rotation.set(pose.torsoPitch * 0.35, pose.pelvisYaw, pose.torsoRoll * 0.4);

    // Torso
    orientLimbSegment(torsoGroup, pose.pelvis, pose.torsoTop);
    torsoGroup.rotateY(pose.torsoYaw);

    // Continuous anatomical neck
    orientLimbSegment(neckMesh, pose.torsoTop, pose.headCenter);

    // Photogrammetry sculpted PG head
    headGroup.position.set(pose.headCenter.x, pose.headCenter.y, pose.headCenter.z);
    headGroup.rotation.set(pose.headPitch, pose.headYaw, 0);

    // Legs
    orientLimbSegment(rightThighGroup, pose.rightHip, pose.rightKnee);
    orientLimbSegment(leftThighGroup, pose.leftHip, pose.leftKnee);
    orientLimbSegment(rightShinGroup, pose.rightKnee, pose.rightAnkle);
    orientLimbSegment(leftShinGroup, pose.leftKnee, pose.leftAnkle);

    rightKneeMesh.position.set(pose.rightKnee.x, pose.rightKnee.y, pose.rightKnee.z);
    leftKneeMesh.position.set(pose.leftKnee.x, pose.leftKnee.y, pose.leftKnee.z);

    rightShoe.position.set(pose.rightAnkle.x, pose.rightAnkle.y, pose.rightAnkle.z);
    rightShoe.rotation.set(0, pose.rightFootYaw, 0);
    leftShoe.position.set(pose.leftAnkle.x, pose.leftAnkle.y, pose.leftAnkle.z);
    leftShoe.rotation.set(0, pose.leftFootYaw, 0);

    // Arms & 5-finger articulated hands locked smoothly onto basketball leather during contact
    rightDeltoid.position.set(pose.rightShoulder.x, pose.rightShoulder.y, pose.rightShoulder.z);
    leftDeltoid.position.set(pose.leftShoulder.x, pose.leftShoulder.y, pose.leftShoulder.z);
    orientLimbSegment(rightUpperArm, pose.rightShoulder, pose.rightElbow);
    orientLimbSegment(leftUpperArm, pose.leftShoulder, pose.leftElbow);
    rightElbowMesh.position.set(pose.rightElbow.x, pose.rightElbow.y, pose.rightElbow.z);
    leftElbowMesh.position.set(pose.leftElbow.x, pose.leftElbow.y, pose.leftElbow.z);
    orientLimbSegment(rightForearmGroup, pose.rightElbow, pose.rightWrist);
    orientLimbSegment(leftForearmMesh, pose.leftElbow, pose.leftWrist);

    updateArticulatedHand(rightHandRig, pose.rightElbow, pose.rightWrist, pose.rightHandContact);
    updateArticulatedHand(leftHandRig, pose.leftElbow, pose.leftWrist, pose.leftHandContact);

    // Basketball
    ballMesh.position.set(pose.ballPos.x, pose.ballPos.y, pose.ballPos.z);
    ballMesh.scale.set(pose.ballScale.x, pose.ballScale.y, pose.ballScale.z);
    _spinAxis.set(pose.ballSpinAxis.x, pose.ballSpinAxis.y, pose.ballSpinAxis.z).normalize();
    ballMesh.quaternion.setFromAxisAngle(_spinAxis, pose.ballSpinAngle);

    // Apply live soft-body muscle, cloth drape & leather impact wave uniforms
    if (softBody) {
      jerseySb.uniforms.uInertia.value.set(
        softBody.torsoInertia.x,
        softBody.torsoInertia.y,
        softBody.torsoInertia.z
      );
      jerseySb.uniforms.uBillow.value = softBody.clothBillow;
      jerseySb.uniforms.uTime.value = elapsedSec;

      shortsSb.uniforms.uInertia.value.set(
        softBody.pelvisInertia.x,
        softBody.pelvisInertia.y,
        softBody.pelvisInertia.z
      );
      shortsSb.uniforms.uBillow.value = softBody.clothBillow * 1.15;
      shortsSb.uniforms.uTime.value = elapsedSec;

      skinRightArmSb.uniforms.uInertia.value.set(
        softBody.rightArmInertia.x,
        softBody.rightArmInertia.y,
        softBody.rightArmInertia.z
      );
      sleeveLeftArmSb.uniforms.uInertia.value.set(
        softBody.leftArmInertia.x,
        softBody.leftArmInertia.y,
        softBody.leftArmInertia.z
      );
      sleeveRightLegSb.uniforms.uInertia.value.set(
        softBody.rightLegInertia.x,
        softBody.rightLegInertia.y,
        softBody.rightLegInertia.z
      );
      skinLeftLegSb.uniforms.uInertia.value.set(
        softBody.leftLegInertia.x,
        softBody.leftLegInertia.y,
        softBody.leftLegInertia.z
      );

      // Subtle leather compression wave on both hardwood bounce and active palm catch/wrap
      const handContactRipple =
        Math.max(pose.rightHandContact.contactWeight, pose.leftHandContact.contactWeight) * 0.25;
      ballSb.uniforms.uRipplePhase.value = softBody.ballRipplePhase;
      ballSb.uniforms.uRippleAmp.value = Math.max(softBody.ballRippleAmp, handContactRipple);
    }

    // Motion-capture markers & vector skeleton (only when toggled on)
    if (mocapGroup.visible) {
      const joints: Vec3[] = [
        pose.pelvis,
        pose.torsoTop,
        pose.headCenter,
        pose.rightHip,
        pose.rightKnee,
        pose.rightAnkle,
        pose.leftHip,
        pose.leftKnee,
        pose.leftAnkle,
        pose.rightShoulder,
        pose.rightElbow,
        pose.rightWrist,
        pose.leftShoulder,
        pose.leftElbow,
        pose.leftWrist,
      ];
      for (let i = 0; i < joints.length; i++) {
        markerMeshes[i].position.set(joints[i].x, joints[i].y, joints[i].z);
      }

      const pairs: Array<[Vec3, Vec3]> = [
        [pose.pelvis, pose.torsoTop],
        [pose.torsoTop, pose.headCenter],
        [pose.pelvis, pose.rightHip],
        [pose.rightHip, pose.rightKnee],
        [pose.rightKnee, pose.rightAnkle],
        [pose.pelvis, pose.leftHip],
        [pose.leftHip, pose.leftKnee],
        [pose.leftKnee, pose.leftAnkle],
        [pose.torsoTop, pose.rightShoulder],
        [pose.rightShoulder, pose.rightElbow],
        [pose.rightElbow, pose.rightWrist],
        [pose.torsoTop, pose.leftShoulder],
        [pose.leftShoulder, pose.leftElbow],
        [pose.leftElbow, pose.leftWrist],
      ];

      const attr = boneLineGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pairs.length; i++) {
        const [a, b] = pairs[i];
        attr.setXYZ(i * 2, a.x, a.y, a.z);
        attr.setXYZ(i * 2 + 1, b.x, b.y, b.z);
      }
      attr.needsUpdate = true;
    }
  };

  return {
    root,
    ballMesh,
    mocapGroup,
    setMocapVisible: (visible: boolean) => {
      mocapGroup.visible = visible;
    },
    rebuildTrajectory,
    updatePose,
    dispose: () => {
      if (trajMesh) trajMesh.geometry.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
