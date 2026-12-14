import * as THREE from 'three';
import { HandContactState } from '../engine/biomechanics';
import { Vec3 } from '../engine/kinematics';

/**
 * Photorealistic 6'8" NBA wing articulated hand system mapped to the unified
 * Nano Banana Dorsal + Palmar PBR Hand Skin Atlas:
 * - Sculpted metacarpal dorsum & concave ball-cupping palm with extensor digitorum tendons,
 *   MCP knuckle domes, muscular thenar & hypothenar pads, ulnar styloid, and interdigital webbing.
 * - All 4 fingers + opposable thumb built as continuous 3-bone GPU-skinned meshes (ZERO
 *   segmented ball-joint rings!) with seamless dorsal-to-palmar pigment transitions, natural
 *   knuckle contour swells, plump volar fingertip pads, and 3D clearcoat keratin fingernails.
 */

export interface ArticulatedFingerRig {
  basePivot: THREE.Bone;
  midPivot: THREE.Bone;
  tipPivot: THREE.Bone;
  baseSplayAngle: number;
  lengthFactor: number;
}

export interface ArticulatedHandRig {
  root: THREE.Group;
  wristFlexPivot: THREE.Group;
  fingers: ArticulatedFingerRig[]; // [index, middle, ring, pinky]
  thumbBase: THREE.Bone;
  thumbMid: THREE.Bone;
  thumbTip: THREE.Bone;
  isLeft: boolean;
  disposables: Array<{ dispose: () => void }>;
}

/**
 * Maps surface normal Y (-1 = palmar underside, 0 = lateral/medial edge, +1 = dorsal back)
 * and longitudinal progress t (0 = base, 1 = tip) onto our 1024x1024 Dorsal+Palmar Nano Banana
 * Hand Skin Atlas with seamless feathered lateral pigment transitions.
 */
function computeDorsalPalmarAtlasUV(
  uSpan: number,
  ny: number,
  longitudinalT: number,
  isFinger: boolean
): [number, number] {
  const u = THREE.MathUtils.clamp(0.08 + uSpan * 0.84, 0.04, 0.96);

  if (ny >= 0.14) {
    const vMin = isFinger ? 0.72 : 0.55;
    const vMax = isFinger ? 0.96 : 0.91;
    const dorsalBlend = THREE.MathUtils.smoothstep(ny, 0.14, 0.56);
    const vTarget = THREE.MathUtils.lerp(vMin, vMax, longitudinalT);
    return [u, THREE.MathUtils.lerp(0.52, vTarget, dorsalBlend)];
  }

  if (ny <= -0.14) {
    const vMin = isFinger ? 0.08 : 0.1;
    const vMax = isFinger ? 0.42 : 0.44;
    const palmarBlend = THREE.MathUtils.smoothstep(-ny, 0.14, 0.56);
    const vTarget = THREE.MathUtils.lerp(vMax, vMin, longitudinalT);
    return [u, THREE.MathUtils.lerp(0.48, vTarget, palmarBlend)];
  }

  const borderT = (ny + 0.14) / 0.28;
  return [u, THREE.MathUtils.lerp(0.475, 0.525, borderT)];
}

/**
 * High-resolution sculpted metacarpal palm & dorsum geometry with extensor tendon ridges,
 * MCP knuckle domes, concave palmar cup, thenar/hypothenar muscle bellies, and seamless
 * Dorsal/Palmar Nano Banana Atlas UVs.
 */
function createSculptedMetacarpalGeometry(isLeft: boolean): THREE.BufferGeometry {
  const side = isLeft ? 1 : -1;
  const width = 0.088;
  const thickness = 0.0255;
  const length = 0.095;

  const geo = new THREE.BoxGeometry(width, thickness, length, 18, 8, 18);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  const knuckleXs = [-side * 0.031, -side * 0.009, side * 0.012, side * 0.032];

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / (width * 0.5);
    const ny = y / (thickness * 0.5);
    const nz = THREE.MathUtils.clamp((z + length * 0.5) / length, 0, 1);

    // Narrower carpal wrist tapering smoothly from oval forearm into broad oblique MCP knuckle line
    const wristTaper = 0.68 + 0.35 * Math.pow(nz, 0.76);
    const thumbFlare =
      nx * -side > 0 ? Math.sin(THREE.MathUtils.clamp(nz * 1.35, 0, 1) * Math.PI) * 0.0048 : 0;
    x = x * wristTaper - side * thumbFlare;

    const pinkySideT = THREE.MathUtils.clamp((nx * side + 1) * 0.5, 0, 1);
    z -= pinkySideT * 0.0075 * nz;

    const edgeRound = Math.sqrt(Math.max(0.2, 1 - 0.66 * nx * nx));
    const endRound =
      nz < 0.08 ? 0.86 + 0.14 * (nz / 0.08) : nz > 0.92 ? 0.84 + 0.16 * ((1 - nz) / 0.08) : 1.0;
    y *= edgeRound * endRound;

    const centerHollow = Math.max(0, 1 - (nx / 0.78) ** 2) * Math.sin(nz * Math.PI);
    if (ny < 0) {
      y += centerHollow * 0.0052 * Math.abs(ny);

      // Muscular thenar eminence (thumb base)
      const thenarDx = (x - -side * 0.025) / 0.022;
      const thenarDz = (nz - 0.38) / 0.28;
      y -= Math.exp(-(thenarDx * thenarDx + thenarDz * thenarDz)) * 0.0078 * Math.abs(ny);

      // Hypothenar heel pad (pinky side)
      const hypoDx = (x - side * 0.028) / 0.017;
      const hypoDz = (nz - 0.42) / 0.32;
      y -= Math.exp(-(hypoDx * hypoDx + hypoDz * hypoDz)) * 0.0054 * Math.abs(ny);

      // Distal transverse palmar callous cushion behind MCP knuckles
      const callousEnv =
        Math.exp(-(((nz - 0.89) / 0.08) ** 2)) * Math.max(0, 1 - (nx * 0.85) ** 2);
      y -= callousEnv * 0.0028 * Math.abs(ny);
    } else {
      y += centerHollow * 0.0024;
      for (let k = 0; k < knuckleXs.length; k++) {
        const kx = knuckleXs[k];
        const tendonCenterX = THREE.MathUtils.lerp(kx * 0.34, kx, nz);
        const tendonRidge =
          Math.exp(-(((x - tendonCenterX) / 0.0048) ** 2)) *
          Math.sin(THREE.MathUtils.clamp((nz - 0.08) / 0.88, 0, 1) * Math.PI);
        y += tendonRidge * 0.0018 * ny;

        const kDist = Math.hypot((x - kx) / 0.0105, (nz - 0.94) / 0.085);
        if (kDist < 1.0) {
          y += Math.cos(kDist * Math.PI * 0.5) * 0.0032 * ny;
        }
      }
    }

    pos.setXYZ(i, x, y, z);

    const uSpan = isLeft ? (nx + 1) * 0.5 : 1 - (nx + 1) * 0.5;
    const [uCoord, vCoord] = computeDorsalPalmarAtlasUV(uSpan, ny, nz, false);
    uv.setXY(i, uCoord, vCoord);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single seamless continuous 3-bone GPU-skinned finger or thumb BufferGeometry
 * spanning z in [-0.008 .. L0 + L1 + L2] with smooth organic oval cross-sections, gentle
 * PIP/DIP knuckle contours, plump volar fingertip pulp, recessed dorsal nail bed, and
 * seamless Dorsal/Palmar Nano Banana Atlas UVs (ZERO ball-joint sphere seams!).
 */
function createContinuousSkinnedDigitGeometry(
  lengths: readonly [number, number, number],
  baseRadius: number,
  uOffset: number
): THREE.BufferGeometry {
  const [l0, l1, l2] = lengths;
  const zMin = -0.0085;
  const totalLen = l0 + l1 + l2;
  const spanLen = totalLen - zMin;

  const radialSegs = 18;
  const zSegs = 32;
  const geo = new THREE.CylinderGeometry(1, 1, spanLen, radialSegs, zSegs, false);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, zMin + spanLen * 0.5);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const skinIndices = new Uint16Array(pos.count * 4);
  const skinWeights = new Float32Array(pos.count * 4);

  const pipZ = l0;
  const dipZ = l0 + l1;
  const pipBlend = 0.0075;
  const dipBlend = 0.0062;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    let z = pos.getZ(i);

    const t = THREE.MathUtils.clamp(z / totalLen, 0, 1);

    // Smooth 3-bone skin weights across PIP (z = l0) and DIP (z = l0 + l1) joints
    const wMid = THREE.MathUtils.smoothstep(z, pipZ - pipBlend, pipZ + pipBlend);
    const wTip = THREE.MathUtils.smoothstep(z, dipZ - dipBlend, dipZ + dipBlend);
    const w0 = 1 - wMid;
    const w1 = wMid * (1 - wTip);
    const w2 = wTip;

    skinIndices[i * 4] = 0;
    skinIndices[i * 4 + 1] = 1;
    skinIndices[i * 4 + 2] = 2;
    skinWeights[i * 4] = w0;
    skinWeights[i * 4 + 1] = w1;
    skinWeights[i * 4 + 2] = w2;

    const rad = Math.hypot(ux, uy);
    if (rad < 1e-5) {
      // Dome fingertip cap cleanly forward by 0.003m at distal end
      const capZ = z > totalLen * 0.5 ? totalLen + baseRadius * 0.42 : zMin;
      pos.setXYZ(i, 0, 0, capZ);
      uv.setXY(i, uOffset, z > totalLen * 0.5 ? 0.52 : 0.72);
      continue;
    }

    const nx = ux / rad;
    const ny = uy / rad; // +1 = dorsal knuckle/nail side, -1 = volar fingertip pad side

    // Natural smooth anatomical taper from MCP base -> distal fingertip
    let r = baseRadius * THREE.MathUtils.lerp(1.06, 0.72, Math.pow(t, 0.85));

    // Gentle organic bony swell at PIP and DIP joints (never sharp sphere beads!)
    const pipSwell = Math.exp(-(((z - pipZ) / 0.0075) ** 2)) * baseRadius * 0.065;
    const dipSwell = Math.exp(-(((z - dipZ) / 0.0062) ** 2)) * baseRadius * 0.055;
    // Slight fleshy volar pad fullness mid-proximal & mid-middle phalanx
    const volarPad =
      ny < 0
        ? (Math.exp(-(((z - l0 * 0.5) / (l0 * 0.36)) ** 2)) * 0.055 +
            Math.exp(-(((z - (l0 + l1 * 0.5)) / (l1 * 0.38)) ** 2)) * 0.05) *
          baseRadius *
          Math.abs(ny)
        : 0;
    // Slight proximal base flare to meld smoothly into metacarpal web
    const baseBlend = z < 0.006 ? THREE.MathUtils.smoothstep(0.006 - z, 0, 0.014) * baseRadius * 0.14 : 0;

    r += pipSwell + dipSwell + volarPad + baseBlend;

    // Rounded anatomical fingertip dome over the final 24% of distal phalanx
    const tipStart = totalLen - l2 * 0.34;
    if (z > tipStart) {
      const tipT = THREE.MathUtils.clamp((z - tipStart) / (totalLen - tipStart), 0, 1);
      const dome = Math.sqrt(Math.max(0.04, 1 - tipT * tipT * 0.92));
      r *= dome;
      z += Math.sin(tipT * Math.PI * 0.5) * baseRadius * 0.38;
    }

    // Oval finger cross-section (slightly wider horizontally than vertically)
    let x = nx * r * 1.07;
    let y = ny * r * 0.91;

    // Plump tactile volar fingertip grip pad (-Y) & subtly flattened dorsal nail bed (+Y) on distal phalanx
    if (z > dipZ) {
      const distalT = THREE.MathUtils.clamp((z - dipZ) / l2, 0, 1);
      if (ny < -0.15) {
        y -= Math.sin(distalT * Math.PI) * baseRadius * 0.11 * Math.abs(ny);
      } else if (ny > 0.35 && distalT > 0.2 && distalT < 0.92) {
        y *= 0.89;
      }
    }

    pos.setXYZ(i, x, y, z);

    const uSpan = THREE.MathUtils.clamp(uOffset + nx * 0.1, 0.05, 0.95);
    const [uCoord, vCoord] = computeDorsalPalmarAtlasUV(uSpan, ny, t, true);
    uv.setXY(i, uCoord, vCoord);
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved 3D anatomical keratin fingernail plate mounted cleanly on the distal bone (+Y dorsal nail bed).
 */
function createFingernailGeometry(width: number, length: number, archHeight: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, length, 10, 8);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);

    const nx = x / (width * 0.5);
    const nz = (z + length * 0.5) / length;

    let widthScale = 1.0;
    if (nz < 0.22) {
      widthScale = 0.72 + 0.28 * Math.sin((nz / 0.22) * Math.PI * 0.5);
    } else if (nz > 0.78) {
      const t = (nz - 0.78) / 0.22;
      widthScale = 1.0 - 0.2 * t * t;
    }
    x *= widthScale;

    const transverseArch = Math.max(0, 1 - nx * nx) * archHeight;
    const longitudinalArch = Math.sin(nz * Math.PI) * (archHeight * 0.26);
    y += transverseArch + longitudinalArch;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

function createSoftBridgeGeometry(radius: number, uOffset: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 14, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const ny = THREE.MathUtils.clamp(y / Math.max(1e-5, radius), -1, 1);
    const nx = THREE.MathUtils.clamp(x / Math.max(1e-5, radius), -1, 1);
    const uSpan = THREE.MathUtils.clamp(uOffset + nx * 0.1, 0.05, 0.95);
    const [uCoord, vCoord] = computeDorsalPalmarAtlasUV(uSpan, ny, 0.62, false);
    uv.setXY(i, uCoord, vCoord);
  }

  geo.computeVertexNormals();
  return geo;
}

export function createArticulatedProHand(
  isLeft: boolean,
  handSkinMat: THREE.Material,
  nailMat: THREE.Material
): ArticulatedHandRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const side = isLeft ? 1 : -1;

  const root = new THREE.Group();
  const wristFlexPivot = new THREE.Group();
  root.add(wristFlexPivot);

  // 1. Sculpted Carpal Wrist Bridge + Ulnar Styloid Process
  const carpalGeo = createSoftBridgeGeometry(0.029, 0.5);
  carpalGeo.scale(1.12, 0.72, 1.02);
  const carpal = new THREE.Mesh(carpalGeo, handSkinMat);
  carpal.position.set(0, 0.001, 0.002);
  carpal.castShadow = true;
  wristFlexPivot.add(carpal);

  const ulnarStyloidGeo = createSoftBridgeGeometry(0.009, 0.82);
  ulnarStyloidGeo.scale(0.85, 0.82, 1.35);
  const ulnarStyloid = new THREE.Mesh(ulnarStyloidGeo, handSkinMat);
  ulnarStyloid.position.set(side * 0.026, 0.007, -0.002);
  wristFlexPivot.add(ulnarStyloid);

  // 2. Sculpted Metacarpal Palm & Dorsum + Thumb Web + Interdigital Webbing
  const palmGeo = createSculptedMetacarpalGeometry(isLeft);
  const palmMesh = new THREE.Mesh(palmGeo, handSkinMat);
  palmMesh.position.set(0, 0.0, 0.046);
  palmMesh.castShadow = true;
  palmMesh.receiveShadow = true;
  wristFlexPivot.add(palmMesh);

  const thumbWebGeo = createSoftBridgeGeometry(0.022, 0.16);
  thumbWebGeo.scale(0.98, 0.56, 1.52);
  const thumbWeb = new THREE.Mesh(thumbWebGeo, handSkinMat);
  thumbWeb.position.set(-side * 0.029, -0.003, 0.036);
  thumbWeb.rotation.y = -side * 0.38;
  wristFlexPivot.add(thumbWeb);

  const webPositions: Array<[number, number]> = [
    [-side * 0.02, 0.088],
    [side * 0.0015, 0.089],
    [side * 0.022, 0.084],
  ];
  const interWebGeo = createSoftBridgeGeometry(0.009, 0.5);
  interWebGeo.scale(1.22, 0.5, 1.05);
  for (const [wx, wz] of webPositions) {
    const webMesh = new THREE.Mesh(interWebGeo, handSkinMat);
    webMesh.position.set(wx, -0.001, wz);
    wristFlexPivot.add(webMesh);
  }

  disposables.push(carpalGeo, ulnarStyloidGeo, palmGeo, thumbWebGeo, interWebGeo);

  const makeSkinnedDigit = (
    pos: [number, number, number],
    lengths: readonly [number, number, number],
    baseRadius: number,
    uOff: number
  ): { baseBone: THREE.Bone; midBone: THREE.Bone; tipBone: THREE.Bone } => {
    const baseBone = new THREE.Bone();
    const midBone = new THREE.Bone();
    const tipBone = new THREE.Bone();
    midBone.position.set(0, 0, lengths[0]);
    tipBone.position.set(0, 0, lengths[1]);
    baseBone.add(midBone);
    midBone.add(tipBone);

    const skeleton = new THREE.Skeleton([baseBone, midBone, tipBone]);
    const digitGeo = createContinuousSkinnedDigitGeometry(lengths, baseRadius, uOff);
    const digitMesh = new THREE.SkinnedMesh(digitGeo, handSkinMat);
    digitMesh.position.set(pos[0], pos[1], pos[2]);
    digitMesh.add(baseBone);
    digitMesh.bind(skeleton);
    digitMesh.frustumCulled = false;
    digitMesh.castShadow = true;
    digitMesh.receiveShadow = true;
    wristFlexPivot.add(digitMesh);

    // Mount 3D curved keratin fingernail directly onto the distal tipBone
    const tipRadius = baseRadius * 0.74;
    const nailGeo = createFingernailGeometry(tipRadius * 1.44, lengths[2] * 0.58, tipRadius * 0.24);
    const nailMesh = new THREE.Mesh(nailGeo, nailMat);
    nailMesh.position.set(0, tipRadius * 0.72, lengths[2] * 0.58);
    nailMesh.rotation.x = 0.06;
    tipBone.add(nailMesh);

    disposables.push(digitGeo, nailGeo);
    return { baseBone, midBone, tipBone };
  };

  // 3. Four Seamless Continuous GPU-Skinned Fingers
  const fingerSpecs = [
    {
      name: 'index',
      x: -side * 0.031,
      z: 0.091,
      len: [0.044, 0.029, 0.024] as const,
      r: 0.0098,
      splay: -side * 0.22,
      uOff: 0.22,
    },
    {
      name: 'middle',
      x: -side * 0.009,
      z: 0.095,
      len: [0.048, 0.032, 0.025] as const,
      r: 0.0101,
      splay: -side * 0.05,
      uOff: 0.42,
    },
    {
      name: 'ring',
      x: side * 0.012,
      z: 0.091,
      len: [0.044, 0.029, 0.023] as const,
      r: 0.0094,
      splay: side * 0.13,
      uOff: 0.62,
    },
    {
      name: 'pinky',
      x: side * 0.032,
      z: 0.084,
      len: [0.035, 0.023, 0.02] as const,
      r: 0.0083,
      splay: side * 0.3,
      uOff: 0.82,
    },
  ];

  const fingers: ArticulatedFingerRig[] = fingerSpecs.map((spec) => {
    const { baseBone, midBone, tipBone } = makeSkinnedDigit(
      [spec.x, 0.0, spec.z],
      spec.len,
      spec.r,
      spec.uOff
    );
    return {
      basePivot: baseBone,
      midPivot: midBone,
      tipPivot: tipBone,
      baseSplayAngle: spec.splay,
      lengthFactor: spec.len[0] / 0.048,
    };
  });

  // 4. Seamless Continuous GPU-Skinned Opposable Thumb + 3D Keratin Thumbnail
  const thumb = makeSkinnedDigit(
    [-side * 0.038, -0.005, 0.034],
    [0.036, 0.028, 0.0235] as const,
    0.0118,
    0.12
  );

  return {
    root,
    wristFlexPivot,
    fingers,
    thumbBase: thumb.baseBone,
    thumbMid: thumb.midBone,
    thumbTip: thumb.tipBone,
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

export function updateArticulatedHand(
  hand: ArticulatedHandRig,
  elbow: Vec3,
  wrist: Vec3,
  contact: HandContactState
): void {
  const side = hand.isLeft ? 1 : -1;
  _hElbow.set(elbow.x, elbow.y, elbow.z);
  _hWrist.set(wrist.x, wrist.y, wrist.z);

  _hForearmDir.subVectors(_hWrist, _hElbow);
  if (_hForearmDir.lengthSq() < 1e-6) _hForearmDir.set(0, -0.5, 0.86);
  else _hForearmDir.normalize();

  _hFreeUp.set(side * 0.25, 0.94, 0.22).normalize();
  _hFreeRight.crossVectors(_hFreeUp, _hForearmDir);
  if (_hFreeRight.lengthSq() < 1e-6) _hFreeRight.set(1, 0, 0);
  else _hFreeRight.normalize();
  _hFreeUp.crossVectors(_hForearmDir, _hFreeRight).normalize();
  _hMatFree.makeBasis(_hFreeRight, _hFreeUp, _hForearmDir);
  _hQuatFree.setFromRotationMatrix(_hMatFree);

  _hContactPt.set(
    contact.ballContactPoint.x,
    contact.ballContactPoint.y,
    contact.ballContactPoint.z
  );
  _hNormal
    .set(contact.ballSurfaceNormal.x, contact.ballSurfaceNormal.y, contact.ballSurfaceNormal.z)
    .normalize();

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

  const w = contact.contactWeight;
  _hQuatFinal.copy(_hQuatFree).slerp(_hQuatContact, w);
  hand.root.quaternion.copy(_hQuatFinal);

  _hContactPos
    .copy(_hContactPt)
    .addScaledVector(_hNormal, 0.0145)
    .addScaledVector(_hTangentFwd, -0.056);
  hand.root.position.lerpVectors(_hWrist, _hContactPos, w * 0.86);

  hand.wristFlexPivot.rotation.set(contact.wristFlex * (1 - w * 0.72), 0, 0);

  // Articulated 3-bone GPU-skinned fingers with natural finger cascade
  const curl = contact.fingerCurl;
  const spread = contact.fingerSpread;
  for (let i = 0; i < hand.fingers.length; i++) {
    const f = hand.fingers[i];
    const cascade = 1 + i * 0.045;
    const spreadRad = f.baseSplayAngle * (0.42 + spread * 0.88);
    const mcpCurl = (0.14 + curl * 0.51) * cascade;
    const pipCurl = (0.16 + curl * 0.55) * cascade;
    const dipCurl = (0.12 + curl * 0.43) * cascade;

    f.basePivot.rotation.set(mcpCurl, spreadRad, 0);
    f.midPivot.rotation.set(pipCurl, 0, 0);
    f.tipPivot.rotation.set(dipCurl, 0, 0);
  }

  // Opposable thumb wraps naturally around the basketball hemisphere
  const thumbOut = -side * (0.44 + spread * 0.42);
  const thumbDrop = 0.24 + curl * 0.34;
  hand.thumbBase.rotation.set(thumbDrop, thumbOut, side * 0.46);
  hand.thumbMid.rotation.set(0.14 + curl * 0.38, -side * 0.08, 0);
  hand.thumbTip.rotation.set(0.12 + curl * 0.32, 0, 0);
}
