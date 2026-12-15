import * as THREE from 'three';
import { ATHLETE_DIMS, DribblePose } from '../engine/biomechanics';
import { Vec3 } from '../engine/kinematics';
import { ArticulatedFingerRig, ArticulatedHandRig } from './anatomicalHands';

/**
 * Studio White-Model ("白模") Articulated BJD Athletic Mannequin System
 * Faithfully implements the hybrid body configuration from the reference video:
 * - Featureless sculpted oval studio mannequin head & slender SCM-contoured neck
 * - Unified 6-bone GPU-skinned core (pelvis + chest + hips + shoulders):
 *   seamless high-waisted compression biker shorts flowing continuously over smooth
 *   rounded glutes into snug stitched thigh trunks, exposed sculpted hourglass midriff,
 *   and fitted short-sleeve compression crop top with raglan seams & dark recessed cuffs
 * - Precision double-walled beveled hollow-cup BJD limb shells with hairline porcelain
 *   crevices and baked per-vertex crevice ambient occlusion
 * - Exposed BJD spherical/peanut ball joints at all 8 major articulations
 *   (elbows, wrists, knees with patella shield & lateral seam, ankles) backed by
 *   charcoal internal hinge cores so deep basketball flexion never shows hollow gaps
 * - Smooth continuous 5-finger GPU-skinned alabaster clay hands with beveled carpal cuff
 * - Monochrome matte clay chunky lug-soled platform sneakers with snug open ankle collar
 */

// Zero-GC scratch math for per-frame posing
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _axisX = new THREE.Vector3();
const _axisY = new THREE.Vector3();
const _axisZ = new THREE.Vector3();
const _hint = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _qProx = new THREE.Quaternion();
const _qDist = new THREE.Quaternion();
const _qMid = new THREE.Quaternion();
const _qPelvis = new THREE.Quaternion();
const _qChest = new THREE.Quaternion();
const _spineUp = new THREE.Vector3();
const _pelvisUp = new THREE.Vector3();
const _bindLimbQuat = new THREE.Quaternion(0, 0, 1, 0); // 180deg around Z: +Y down, +Z front, +X = (-1,0,0)

function evalSmoothProfile(profile: ReadonlyArray<[number, number]>, t: number): number {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    if (clamped >= y0 && clamped <= y1) {
      const u = (clamped - y0) / Math.max(1e-5, y1 - y0);
      const s = u * u * (3 - 2 * u);
      return THREE.MathUtils.lerp(r0, r1, s);
    }
  }
  return profile[profile.length - 1][0];
}

function setVertexAo(colors: Float32Array, index: number, ao: number): void {
  const c = THREE.MathUtils.clamp(ao, 0.08, 1.0);
  colors[index * 3] = c;
  colors[index * 3 + 1] = c;
  colors[index * 3 + 2] = c;
}

/**
 * Right-handed unscaled (1:1 metric) anatomical basis alignment:
 * - Local +Y points from `start` -> `end`
 * - Local +Z aligns with `anteriorHint` orthogonalized against +Y
 * - Local +X = +Y × +Z (determinant strictly +1)
 */
export function computeMetricLimbFrame(
  start: Vec3,
  end: Vec3,
  anteriorHint: Vec3,
  outQuat: THREE.Quaternion
): number {
  _vA.set(start.x, start.y, start.z);
  _vB.set(end.x, end.y, end.z);
  _axisY.subVectors(_vB, _vA);
  const len = _axisY.length();
  if (len < 1e-5) {
    outQuat.identity();
    return 0;
  }
  _axisY.divideScalar(len);

  _hint.set(anteriorHint.x, anteriorHint.y, anteriorHint.z);
  _axisZ.copy(_hint).addScaledVector(_axisY, -_hint.dot(_axisY));
  if (_axisZ.lengthSq() < 1e-6) {
    _axisZ.set(0, 0, 1).addScaledVector(_axisY, -_axisY.z);
    if (_axisZ.lengthSq() < 1e-6) _axisZ.set(1, 0, 0);
  }
  _axisZ.normalize();

  _axisX.crossVectors(_axisY, _axisZ).normalize();
  _mat4.makeBasis(_axisX, _axisY, _axisZ);
  outQuat.setFromRotationMatrix(_mat4);
  return len;
}

export function orientMetricObject(
  obj: THREE.Object3D,
  start: Vec3,
  end: Vec3,
  anteriorHint: Vec3
): number {
  const len = computeMetricLimbFrame(start, end, anteriorHint, _qProx);
  obj.position.set(start.x, start.y, start.z);
  obj.quaternion.copy(_qProx);
  return len;
}

// ============================================================================
// 1. Sculpted Featureless Oval BJD Studio Head & Slender Anatomical Neck
// ============================================================================

export function createBjdHeadGeometry(radius: number = ATHLETE_DIMS.headRadius): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 44, 34);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / radius;
    const ny = y / radius;
    const nz = z / radius;

    // Sleek ~8.2-head feminine studio mannequin egg/oval proportion
    x *= 0.79;
    y *= 1.13;
    z *= 0.94;

    // Gentle occipital cranium dome fullness
    if (ny > 0.15 && nz < 0) {
      const occ = Math.sin(THREE.MathUtils.clamp((ny - 0.15) / 0.85, 0, 1) * Math.PI);
      z -= radius * 0.068 * occ * Math.abs(nz);
    }

    // Subtle temple narrowing for clean studio softbox highlight catch
    if (ny > 0.05 && ny < 0.58 && Math.abs(nx) > 0.55) {
      const tempEnv = Math.sin(((ny - 0.05) / 0.53) * Math.PI);
      x *= 1 - 0.048 * tempEnv * (Math.abs(nx) - 0.55);
    }

    // Refined blank mannequin facial planes (NO eyes/nostrils/mouth — pure studio form!)
    if (nz > 0.35) {
      const browEnv =
        Math.exp(-(((ny - 0.21) / 0.16) ** 2)) * Math.exp(-((nx / 0.62) ** 2));
      z += radius * 0.024 * browEnv * nz;

      const bridgeY = Math.exp(-(((ny + 0.04) / 0.25) ** 2));
      const bridgeX = Math.exp(-((nx / 0.22) ** 2));
      z += radius * 0.046 * bridgeY * bridgeX * nz;

      const cheekHollow =
        Math.exp(-(((Math.abs(nx) - 0.42) / 0.22) ** 2)) *
        Math.exp(-(((ny - 0.02) / 0.22) ** 2));
      z -= radius * 0.018 * cheekHollow * nz;
    }

    // Crisp tapered jawline & graceful chin projecting cleanly ahead of slender neck
    if (ny < 0.1) {
      const lower = THREE.MathUtils.clamp((0.1 - ny) / 1.1, 0, 1);
      const jawTaper = 1.0 - 0.46 * Math.pow(lower, 1.72);
      x *= jawTaper;

      if (nz > 0.08) {
        const chinCenter = Math.max(0, 1 - Math.abs(nx) * 1.45);
        z += radius * 0.074 * Math.sin(lower * Math.PI) * nz * (0.4 + 0.6 * chinCenter);
        y -= radius * 0.044 * lower * lower * nz;
      }
      if (nz < -0.05 && lower > 0.36) {
        z *= 1 - 0.26 * (lower - 0.36);
      }
    }

    // Faint sculptural ear-plane boss on side profile
    if (Math.abs(nx) > 0.82 && ny > -0.18 && ny < 0.14 && nz > -0.26 && nz < 0.08) {
      const earEnv =
        Math.exp(-(((ny + 0.02) / 0.12) ** 2)) * Math.exp(-(((nz + 0.09) / 0.12) ** 2));
      x += Math.sign(nx) * radius * 0.024 * earEnv;
    }

    pos.setXYZ(i, x, y, z);

    const submentalAo =
      ny < -0.58 ? THREE.MathUtils.lerp(1.0, 0.72, THREE.MathUtils.smoothstep(-ny, 0.58, 0.96)) : 1.0;
    setVertexAo(colors, i, submentalAo);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createBjdNeckGeometry(): THREE.BufferGeometry {
  // Spans y in [-0.14 .. 0.98] along torsoTop -> headCenter, tucked cleanly into skull base & crewneck
  const geo = new THREE.CylinderGeometry(1, 1, 1.12, 28, 22, false);
  geo.translate(0, 0.42, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  // Slender elegant feminine mannequin neck (r ~ 0.038..0.041m) matching t=6s, 17s, 22.5s
  const neckProfile: ReadonlyArray<[number, number]> = [
    [0.052, 0.0],
    [0.044, 0.18],
    [0.0385, 0.46],
    [0.038, 0.74],
    [0.041, 0.94],
    [0.043, 1.0],
  ];

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const y = pos.getY(i);
    const uz = pos.getZ(i);

    const t = THREE.MathUtils.clamp((y + 0.14) / 1.12, 0, 1);
    const rad = Math.hypot(ux, uz);
    if (rad < 1e-5) {
      pos.setXYZ(i, 0, y, -0.012);
      setVertexAo(colors, i, 0.6);
      continue;
    }

    const nx = ux / rad;
    const nz = uz / rad;
    let r = evalSmoothProfile(neckProfile, t);

    // Subtle sternocleidomastoid (SCM) V-tendons & anterior suprasternal hollow
    const scmTargetX = THREE.MathUtils.lerp(0.18, 0.68, t);
    const scmRidge =
      Math.max(0, nz + 0.12) *
      Math.exp(-(((Math.abs(nx) - scmTargetX) / 0.24) ** 2)) *
      Math.sin(t * Math.PI) *
      0.0024;

    const sternalHollow =
      Math.max(0, nz - 0.55) *
      Math.exp(-((nx / 0.28) ** 2)) *
      Math.exp(-(((t - 0.16) / 0.12) ** 2)) *
      -0.0036;

    const trapFlare =
      Math.abs(nx) ** 1.6 * (1 - THREE.MathUtils.smoothstep(t, 0.04, 0.3)) * 0.008;

    r += scmRidge + sternalHollow + trapFlare;

    // Set neck subtly posteriorly beneath the skull base so chin & jawline project cleanly in side profile!
    const zOffset = THREE.MathUtils.lerp(-0.005, -0.015, t);
    const x = nx * r * 1.0;
    const z = nz * r * 0.96 + zOffset;
    pos.setXYZ(i, x, y, z);

    const collarAo = THREE.MathUtils.lerp(0.68, 1.0, THREE.MathUtils.smoothstep(t, 0.08, 0.26));
    const jawAo = THREE.MathUtils.lerp(1.0, 0.72, THREE.MathUtils.smoothstep(t, 0.74, 0.96));
    setVertexAo(colors, i, collarAo * jawAo);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// 2. Unified 6-Bone GPU-Skinned Core: High-Waisted Compression Biker Shorts
//    (Pelvis + Glutes + Snug Thigh Trunks) + Exposed Sculpted Hourglass Midriff
//    + Fitted Short-Sleeve Compression Crop Top (Chest + Raglan Sleeves)
// ============================================================================

/**
 * Shared anatomical surface evaluator for the studio BJD torso core (y = -0.115..0.520m,
 * where y = 0 is pelvis center and y = L = 0.515m is torsoTop / clavicle notch).
 */
function sampleBjdCoreCrossSection(
  y: number,
  nx: number,
  nz: number,
  L: number
): { x: number; z: number } {
  const v = y / L; // -0.22..1.01

  // Width (half-X): smooth V-taper below hip -> rounded hip sweep -> hourglass waist -> ribcage -> shoulders
  const halfXProfile: ReadonlyArray<[number, number]> = [
    [0.072, 0.0], // v = -0.22 (clean anatomical crotch saddle — zero boxy bottom!)
    [0.146, 0.08], // v = -0.12 (lower hip / upper thigh curve)
    [0.168, 0.17], // v = -0.01 (smooth widest hip/trochanter curve matching thigh trunks)
    [0.144, 0.27], // v = 0.11 (lower high-waistband)
    [0.113, 0.37], // v = 0.24 (top of high waistband)
    [0.097, 0.46], // v = 0.35 (narrowest exposed hourglass waist!)
    [0.106, 0.56], // v = 0.47 (crop top underbust band)
    [0.125, 0.68], // v = 0.62 (mid ribcage / bust level)
    [0.148, 0.81], // v = 0.78 (axilla / upper chest)
    [0.164, 0.9], // v = 0.89 (clean squared athletic shoulder line)
    [0.126, 0.96], // v = 0.96 (trapezius slope)
    [0.056, 1.0], // v = 1.01 (snug crewneck collar base!)
  ];

  // Depth (half-Z): smooth low-slung rounded glutes -> sleek waist -> athletic ribcage -> clavicle
  const halfZProfile: ReadonlyArray<[number, number]> = [
    [0.072, 0.0],
    [0.104, 0.1],
    [0.104, 0.2],
    [0.085, 0.3],
    [0.073, 0.39],
    [0.068, 0.47],
    [0.078, 0.56],
    [0.094, 0.69],
    [0.092, 0.82],
    [0.076, 0.92],
    [0.055, 1.0],
  ];

  const tNorm = THREE.MathUtils.clamp((v + 0.22) / 1.23, 0, 1);
  const rx = evalSmoothProfile(halfXProfile, tNorm);
  const rz = evalSmoothProfile(halfZProfile, tNorm);

  const sqFactor = 1.0 + 0.048 * (nx * nx * nz * nz);
  let x = nx * rx * sqFactor;
  let z = nz * rz * sqFactor;

  // Natural graceful spinal S-curve (gentle lumbar lordosis inward at waist, smooth glute sweep — NO sharp shelf!)
  const spineCenterZ =
    Math.exp(-(((v - 0.34) / 0.18) ** 2)) * 0.013 -
    Math.exp(-(((v - 0.73) / 0.18) ** 2)) * 0.01 -
    Math.exp(-(((v + 0.1) / 0.18) ** 2)) * 0.008;
  z += spineCenterZ;

  // 1. Smooth, Broad, Low-Slung Anatomical Glutes (-Z, v in -0.22..0.14) matching t=16s, 17s profile!
  if (nz < -0.05 && v < 0.22) {
    const gluteV = Math.exp(-(((v + 0.1) / 0.175) ** 2));
    const gluteDome =
      Math.exp(-(((Math.abs(nx) - 0.44) / 0.48) ** 2)) * Math.max(0, -nz) ** 1.3;
    const gluteCleft =
      Math.exp(-((nx / 0.14) ** 2)) * Math.max(0, -nz - 0.55) * gluteV * 0.009;
    z -= gluteV * gluteDome * 0.022;
    z += gluteCleft;
  }

  // 2. Smooth Lower Abdomen & Clean Anatomical V-Tapered Pelvic Front (+Z, v < 0.24)
  if (nz > 0.1 && v < 0.26) {
    const lowerBelly =
      Math.exp(-(((v - 0.05) / 0.14) ** 2)) * Math.exp(-((nx / 0.65) ** 2)) * nz;
    z += lowerBelly * 0.006;
    if (v < -0.02) {
      const crotchT = THREE.MathUtils.clamp((-0.02 - v) / 0.2, 0, 1);
      x *= 1 - 0.36 * crotchT * crotchT * Math.max(0, nz);
    }
  }

  // 3. Exposed Midriff Athletic Rectus Abdominis & Linea Alba (v in 0.24..0.52)
  if (v > 0.2 && v < 0.55) {
    const abMask = Math.sin(THREE.MathUtils.clamp((v - 0.2) / 0.35, 0, 1) * Math.PI);
    if (nz > 0.25) {
      const lineaAlba = Math.exp(-((nx / 0.13) ** 2)) * Math.max(0, nz - 0.3) * -0.0042;
      const rectusBands =
        Math.exp(-(((Math.abs(nx) - 0.32) / 0.2) ** 2)) * Math.max(0, nz - 0.25) * 0.0038;
      const obliqueGroove =
        Math.exp(-(((Math.abs(nx) - 0.64) / 0.14) ** 2)) * Math.max(0, nz - 0.2) * -0.0024;
      z += (lineaAlba + rectusBands + obliqueGroove) * abMask;
    } else if (nz < -0.3) {
      const lumbarGroove = Math.exp(-((nx / 0.18) ** 2)) * Math.max(0, -nz - 0.45) * 0.0068;
      z += lumbarGroove * abMask;
    }
  }

  // 4. Sculpted Athletic-Feminine Bust / Chest Contour (+Z, v in 0.46..0.88)
  if (nz > 0.08 && v > 0.46 && v < 0.89) {
    const bustCenterX = 0.41;
    const bustV = (v - 0.645) / 0.115;
    const bustX = (Math.abs(nx) - bustCenterX) / 0.37;
    const bustDome = Math.exp(-(bustV * bustV * 1.1 + bustX * bustX * 1.25));
    const sternumBridge =
      Math.exp(-((nx / 0.22) ** 2)) * Math.exp(-(((v - 0.66) / 0.11) ** 2)) * 0.017;
    const upperSlope =
      Math.exp(-(((v - 0.74) / 0.1) ** 2)) * Math.exp(-((nx / 0.65) ** 2)) * 0.011;
    z += (bustDome * 0.044 + sternumBridge + upperSlope) * Math.max(0, nz) ** 0.85;
    x += Math.sign(nx) * bustDome * 0.006 * Math.max(0, nz);
  }

  // 5. Subtle Clavicle & Upper-Back Scapular Contour
  if (v > 0.7 && v < 0.98) {
    if (nz > 0.3) {
      const clavEnv =
        Math.exp(-(((v - 0.905) / 0.024) ** 2)) *
        Math.sin(THREE.MathUtils.clamp((Math.abs(nx) - 0.12) / 0.68, 0, 1) * Math.PI);
      z += clavEnv * 0.0038 * nz;
    } else if (nz < -0.25) {
      const scapEnv =
        Math.exp(-(((v - 0.79) / 0.095) ** 2)) *
        Math.exp(-(((Math.abs(nx) - 0.46) / 0.26) ** 2));
      const upperSpineGroove =
        Math.exp(-((nx / 0.15) ** 2)) * Math.exp(-(((v - 0.76) / 0.14) ** 2)) * 0.0055;
      z -= scapEnv * 0.0072 * Math.abs(nz);
      z += upperSpineGroove * Math.abs(nz);
    }
  }

  return { x, z };
}

/**
 * Builds one seamless GPU-skinned layer of the studio BJD torso core on the 6-bone core skeleton:
 * 0 = pelvisBone, 1 = chestBone, 2 = rightHipBone, 3 = leftHipBone, 4 = rightShoulderBone, 5 = leftShoulderBone.
 */
function createSkinnedCoreLayerGeometry(
  yMin: number,
  yMax: number,
  L: number,
  radialSegs: number,
  heightSegs: number,
  layerKind: 'bareCore' | 'cropTop' | 'shortsPelvis'
): THREE.BufferGeometry {
  const span = yMax - yMin;
  const geo = new THREE.CylinderGeometry(1, 1, span, radialSegs, heightSegs, true);
  geo.translate(0, yMin + span * 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const skinIndices = new Uint16Array(pos.count * 4);
  const skinWeights = new Float32Array(pos.count * 4);

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const y = pos.getY(i);
    const uz = pos.getZ(i);
    const v = y / L;
    const tLayer = THREE.MathUtils.clamp((y - yMin) / span, 0, 1);

    const rad = Math.hypot(ux, uz);
    const nx = rad > 1e-5 ? ux / rad : 0;
    const nz = rad > 1e-5 ? uz / rad : 1;

    const base = sampleBjdCoreCrossSection(y, nx, nz, L);
    let x = base.x;
    let z = base.z;
    let ao = 1.0;

    // Default 2-bone spine weights across pelvis -> bare midriff -> upper chest
    const wChest = THREE.MathUtils.smoothstep(v, 0.2, 0.54);
    let wPelvis = 1 - wChest;
    let hipBoneIdx = 0;
    let wHip = 0;

    if (layerKind === 'shortsPelvis' && v < -0.02) {
      // Smoothly blend outer lower hip/glute vertices partially onto left/right hip bones
      // so the compression shorts flow organically with alternating scissor stances!
      const lowerMask = THREE.MathUtils.smoothstep(-v, 0.02, 0.21);
      const latMask = THREE.MathUtils.smoothstep(Math.abs(x), 0.035, 0.135);
      wHip = lowerMask * latMask * 0.34;
      wPelvis = Math.max(0, 1 - wChest - wHip);
      hipBoneIdx = x < 0 ? 2 : 3;
    }

    skinIndices[i * 4] = 0;
    skinIndices[i * 4 + 1] = 1;
    skinIndices[i * 4 + 2] = hipBoneIdx;
    skinWeights[i * 4] = wPelvis;
    skinWeights[i * 4 + 1] = wChest;
    skinWeights[i * 4 + 2] = wHip;

    if (layerKind === 'bareCore') {
      const underCropAo =
        v > 0.42
          ? THREE.MathUtils.lerp(1.0, 0.44, THREE.MathUtils.smoothstep(v, 0.43, 0.505))
          : 1.0;
      const aboveWaistAo =
        v < 0.34
          ? THREE.MathUtils.lerp(0.6, 1.0, THREE.MathUtils.smoothstep(v, 0.275, 0.335))
          : 1.0;
      ao = underCropAo * aboveWaistAo;
    } else if (layerKind === 'cropTop') {
      let thickness = 0.0026;

      if (tLayer < 0.03) {
        const lipT = tLayer / 0.03;
        thickness = THREE.MathUtils.lerp(-0.001, 0.0034, lipT);
        ao = THREE.MathUtils.lerp(0.28, 0.82, lipT);
      } else if (tLayer < 0.13) {
        thickness = 0.0034;
        const topSeamDist = Math.abs(tLayer - 0.125);
        if (topSeamDist < 0.012) {
          thickness -= 0.001 * (1 - topSeamDist / 0.012);
          ao *= 0.86;
        }
      }

      if (v > 0.72 && v < 0.96 && nz > 0.1) {
        const raglanTargetX = THREE.MathUtils.lerp(0.86, 0.36, (v - 0.72) / 0.24);
        const raglanDist = Math.abs(Math.abs(nx) - raglanTargetX);
        if (raglanDist < 0.045) {
          const groove = Math.cos((raglanDist / 0.045) * Math.PI * 0.5);
          thickness -= 0.0009 * groove;
          ao *= 1 - 0.1 * groove;
        }
      }

      if (tLayer > 0.91) {
        const collarT = (tLayer - 0.91) / 0.09;
        if (collarT < 0.65) {
          thickness += Math.sin((collarT / 0.65) * Math.PI) * 0.003;
          if (collarT < 0.15) ao *= 0.86;
        } else {
          const inT = (collarT - 0.65) / 0.35;
          thickness = THREE.MathUtils.lerp(0.0028, -0.0025, inT);
          ao *= THREE.MathUtils.lerp(0.92, 0.48, inT);
        }
      }

      if (nz > 0.2 && v > 0.51 && v < 0.6) {
        const underBust =
          Math.exp(-(((v - 0.555) / 0.025) ** 2)) *
          Math.exp(-(((Math.abs(nx) - 0.38) / 0.35) ** 2)) *
          nz;
        ao *= 1 - 0.18 * underBust;
      }

      x += nx * thickness;
      z += nz * thickness;
    } else if (layerKind === 'shortsPelvis') {
      let thickness = 0.0026;

      if (tLayer > 0.95) {
        const lipT = (tLayer - 0.95) / 0.05;
        thickness = THREE.MathUtils.lerp(0.0032, -0.001, lipT);
        ao = THREE.MathUtils.lerp(0.92, 0.56, lipT);
      } else if (v > 0.145) {
        thickness = 0.0032;
        const seamDist = Math.abs(v - 0.152);
        if (seamDist < 0.014) {
          const seam = Math.cos((seamDist / 0.014) * Math.PI * 0.5);
          thickness -= 0.0012 * seam;
          ao *= 1 - 0.18 * seam;
        }
      }

      if (v < -0.1) {
        const bottomT = THREE.MathUtils.smoothstep(-v, 0.1, 0.22);
        ao *= THREE.MathUtils.lerp(1.0, 0.74, bottomT);
      }

      x += nx * thickness;
      z += nz * thickness;
    }

    pos.setXYZ(i, x, y, z);
    uv.setY(i, tLayer);
    setVertexAo(colors, i, ao);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sleek anatomical crotch / pelvic under-saddle cap (compact, zero boxy step!) attached to pelvisBone.
 */
function createPelvisSeatCapGeometry(L: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.088, 22, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 1.15;
    const y = pos.getY(i) * 0.78 - L * 0.145;
    const z = pos.getZ(i) * 0.95 - 0.008;
    pos.setXYZ(i, x, y, z);
    setVertexAo(colors, i, 0.72);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a seamless 2-bone GPU-skinned compression short sleeve directly in bind-pose space
 * (blending smoothly from chestBone across the rounded athletic deltoid into shoulderBone,
 * ending in a double-stitched hem cuff & recessed dark interior shadow cavity).
 */
export function createBjdShortSleeveGeometry(isLeft: boolean): THREE.BufferGeometry {
  const L = ATHLETE_DIMS.torsoLength;
  const shW = ATHLETE_DIMS.shoulderHalfWidth;
  const L1 = ATHLETE_DIMS.upperArmLength;
  const sideWorld = isLeft ? 1 : -1;
  const shCenterX = sideWorld * shW;
  const shCenterY = L - 0.056;
  const sleeveEnd = L1 * 0.29; // ~0.097m down upper arm
  const capStart = -0.042;
  const shBoneIdx = isLeft ? 5 : 4;

  const rings = 30;
  const radialSegs = 28;
  const geo = new THREE.CylinderGeometry(1, 1, 1, radialSegs, rings, true);
  geo.translate(0, 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const skinIndices = new Uint16Array(pos.count * 4);
  const skinWeights = new Float32Array(pos.count * 4);

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const t = pos.getY(i);
    const uz = pos.getZ(i);
    const rad = Math.hypot(ux, uz);
    const nx = rad > 1e-5 ? ux / rad : 0;
    const nz = rad > 1e-5 ? uz / rad : 1;
    // In world bind space: +X is left (lateral for left), -X is right (lateral for right)
    const lat = nx * sideWorld;

    let dAlongArm: number;
    let r: number;
    let ao = 1.0;

    if (t < 0.26) {
      const capT = t / 0.26;
      dAlongArm = THREE.MathUtils.lerp(capStart, 0.008, capT);
      const dome = Math.sqrt(Math.max(0.03, 1 - (1 - capT) * (1 - capT)));
      r = 0.04 * dome;
      if (lat < 0) r += Math.abs(lat) * 0.011 * dome;
      ao = THREE.MathUtils.lerp(0.92, 1.0, capT);
    } else if (t < 0.82) {
      const bodyT = (t - 0.26) / 0.56;
      dAlongArm = THREE.MathUtils.lerp(0.008, sleeveEnd, bodyT);
      const deltCurve = Math.sin(bodyT * Math.PI) * 0.0018;
      r = THREE.MathUtils.lerp(0.04, 0.036, bodyT) + deltCurve;
      if (lat < 0 && bodyT < 0.45) {
        r += Math.abs(lat) * (1 - bodyT / 0.45) * 0.006;
      }
      const stitchDist = Math.abs(bodyT - 0.85);
      if (stitchDist < 0.05) {
        const s = Math.cos((stitchDist / 0.05) * Math.PI * 0.5);
        r -= 0.0007 * s;
        ao *= 1 - 0.14 * s;
      }
      if (lat < -0.3) {
        ao *= THREE.MathUtils.lerp(1.0, 0.78, Math.abs(lat + 0.3) * (1 - bodyT * 0.5));
      }
    } else if (t < 0.9) {
      const lipT = (t - 0.82) / 0.08;
      const ang = lipT * Math.PI;
      dAlongArm = sleeveEnd + Math.sin(ang) * 0.0024;
      r = THREE.MathUtils.lerp(0.036, 0.0325, lipT);
      ao = THREE.MathUtils.lerp(0.95, 0.26, lipT);
    } else {
      const inT = (t - 0.9) / 0.1;
      dAlongArm = THREE.MathUtils.lerp(sleeveEnd, sleeveEnd - 0.022, inT);
      r = THREE.MathUtils.lerp(0.0325, 0.029, inT);
      ao = 0.12;
    }

    // Bind-pose world coordinates (arm hangs straight along -Y from shCenterY)
    // Flip winding parity cleanly by mapping y downward (negate dAlongArm -> flip X sign to preserve outward normal!)
    const wx = shCenterX - nx * r * 1.02;
    const wy = shCenterY - dAlongArm;
    const wz = nz * r * 0.98;
    pos.setXYZ(i, wx, wy, wz);
    uv.setY(i, t);
    setVertexAo(colors, i, ao);

    // Smooth GPU skinning blend: upper deltoid cap blends chestBone -> shoulderBone, cuff is 100% shoulderBone!
    const wArm = THREE.MathUtils.smoothstep(dAlongArm, -0.028, 0.044);
    skinIndices[i * 4] = 1; // chestBone
    skinIndices[i * 4 + 1] = shBoneIdx;
    skinWeights[i * 4] = 1 - wArm;
    skinWeights[i * 4 + 1] = wArm;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a seamless 2-bone GPU-skinned compression biker shorts thigh trunk in bind-pose space!
 * Smoothly blends pelvisBone -> hipBone across the hip/glute socket so the shorts hug the
 * hips & upper thighs continuously with ZERO protruding canister rim or seam step!
 */
export function createBjdShortsLegGeometry(isLeft: boolean): THREE.BufferGeometry {
  const hipHW = ATHLETE_DIMS.hipHalfWidth; // 0.102m
  const L1 = ATHLETE_DIMS.thighLength;
  const sideWorld = isLeft ? 1 : -1;
  const hipCenterX = sideWorld * hipHW;
  const hipCenterY = -0.03;
  const cuffEnd = L1 * 0.315; // ~0.150m down upper thigh
  const capStart = -0.068; // Extends smoothly up into the iliac hip & glute contour!
  const hipBoneIdx = isLeft ? 3 : 2;

  const rings = 34;
  const radialSegs = 32;
  const geo = new THREE.CylinderGeometry(1, 1, 1, radialSegs, rings, true);
  geo.translate(0, 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const skinIndices = new Uint16Array(pos.count * 4);
  const skinWeights = new Float32Array(pos.count * 4);

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const t = pos.getY(i);
    const uz = pos.getZ(i);
    const rad = Math.hypot(ux, uz);
    const nx = rad > 1e-5 ? ux / rad : 0;
    const nz = rad > 1e-5 ? uz / rad : 1;
    // Remember we negate nx when mapping to world X to keep outward normals with -Y progression
    const wnx = -nx;
    const lat = wnx * sideWorld; // +1 = outer hip flank, -1 = inner groin

    let dAlongThigh: number;
    let r: number;
    let ao = 1.0;

    if (t < 0.24) {
      // Smoothly tucked hip/glute upper skirt sitting strictly INSIDE/TANGENT to the pelvis shorts contour!
      const capT = t / 0.24;
      dAlongThigh = THREE.MathUtils.lerp(capStart, 0.012, capT);
      // Taper slightly inward at top so the top boundary NEVER protrudes outside the pelvis wall
      const topTaper = THREE.MathUtils.lerp(0.84, 1.0, Math.sin(capT * Math.PI * 0.5));
      r = 0.0725 * topTaper;
      ao = THREE.MathUtils.lerp(0.92, 1.0, capT);
    } else if (t < 0.84) {
      const bodyT = (t - 0.24) / 0.6;
      dAlongThigh = THREE.MathUtils.lerp(0.012, cuffEnd, bodyT);
      // Sleek skin-tight compression spandex fit (ZERO bulky canister!): 0.0725 -> 0.0685 hugging the bare thigh!
      r = THREE.MathUtils.lerp(0.0725, 0.0685, Math.pow(bodyT, 0.9));

      // Subtle tangent sweep on posterior glute fold fading cleanly down thigh
      if (nz < 0) {
        r += Math.abs(nz) * (1 - bodyT) * 0.0085;
      }
      if (nz > 0) {
        r += nz * Math.sin(bodyT * Math.PI) * 0.0028;
      }

      // Signature 2.2cm flatlock double-stitched hem cuff band (t=6s, 9s, 14s, 21s, 29.5s)
      if (bodyT > 0.83) {
        r += 0.0012;
        const topStitchDist = Math.abs(bodyT - 0.842);
        if (topStitchDist < 0.032) {
          const groove = Math.cos((topStitchDist / 0.032) * Math.PI * 0.5);
          r -= 0.0011 * groove;
          ao *= 1 - 0.2 * groove;
        }
      }
      if (lat < -0.35 && bodyT < 0.45) {
        ao *= THREE.MathUtils.lerp(1.0, 0.74, Math.abs(lat + 0.35) * (1 - bodyT * 2.2));
      }
    } else if (t < 0.91) {
      const lipT = (t - 0.84) / 0.07;
      const ang = lipT * Math.PI;
      dAlongThigh = cuffEnd + Math.sin(ang) * 0.002;
      r = THREE.MathUtils.lerp(0.0695, 0.065, lipT);
      ao = THREE.MathUtils.lerp(0.94, 0.3, lipT);
    } else {
      const inT = (t - 0.91) / 0.09;
      dAlongThigh = THREE.MathUtils.lerp(cuffEnd, cuffEnd - 0.018, inT);
      r = THREE.MathUtils.lerp(0.065, 0.0615, inT);
      ao = 0.14;
    }

    // Pull inner edge slightly away from midline near top so left/right cuffs never clash at groin
    const rx = r * (lat < 0 ? 0.96 : 1.0);
    const rz = r * 1.03;

    const wx = hipCenterX + wnx * rx;
    const wy = hipCenterY - dAlongThigh;
    const wz = nz * rz;
    pos.setXYZ(i, wx, wy, wz);
    uv.setY(i, t);
    setVertexAo(colors, i, ao);

    // Smooth GPU skinning blend: upper hip skirt is 100% pelvisBone -> blends smoothly to 100% hipBone at cuff!
    const wThigh = THREE.MathUtils.smoothstep(dAlongThigh, -0.042, 0.072);
    skinIndices[i * 4] = 0; // pelvisBone
    skinIndices[i * 4 + 1] = hipBoneIdx;
    skinWeights[i * 4] = 1 - wThigh;
    skinWeights[i * 4 + 1] = wThigh;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

export interface BjdCoreRig {
  group: THREE.Group;
  pelvisBone: THREE.Bone;
  chestBone: THREE.Bone;
  rightHipBone: THREE.Bone;
  leftHipBone: THREE.Bone;
  rightShoulderBone: THREE.Bone;
  leftShoulderBone: THREE.Bone;
  skeleton: THREE.Skeleton;
  disposables: Array<{ dispose: () => void }>;
}

export function createBjdCoreRig(
  bareClayMat: THREE.Material,
  activewearMat: THREE.Material
): BjdCoreRig {
  const L = ATHLETE_DIMS.torsoLength;
  const hipHW = ATHLETE_DIMS.hipHalfWidth;
  const shW = ATHLETE_DIMS.shoulderHalfWidth;
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Unified 6-bone metric core skeleton in exact standing bind pose:
  // 0: pelvisBone, 1: chestBone, 2: rightHipBone, 3: leftHipBone, 4: rightShoulderBone, 5: leftShoulderBone
  const pelvisBone = new THREE.Bone();
  const chestBone = new THREE.Bone();
  const rightHipBone = new THREE.Bone();
  const leftHipBone = new THREE.Bone();
  const rightShoulderBone = new THREE.Bone();
  const leftShoulderBone = new THREE.Bone();

  pelvisBone.position.set(0, 0, 0);
  chestBone.position.set(0, L, 0);

  rightHipBone.position.set(-hipHW, -0.03, 0);
  rightHipBone.quaternion.copy(_bindLimbQuat);
  leftHipBone.position.set(hipHW, -0.03, 0);
  leftHipBone.quaternion.copy(_bindLimbQuat);

  rightShoulderBone.position.set(-shW, L - 0.056, 0);
  rightShoulderBone.quaternion.copy(_bindLimbQuat);
  leftShoulderBone.position.set(shW, L - 0.056, 0);
  leftShoulderBone.quaternion.copy(_bindLimbQuat);

  const skeletonRoot = new THREE.Group();
  skeletonRoot.add(
    pelvisBone,
    chestBone,
    rightHipBone,
    leftHipBone,
    rightShoulderBone,
    leftShoulderBone
  );
  group.add(skeletonRoot);
  skeletonRoot.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton([
    pelvisBone,
    chestBone,
    rightHipBone,
    leftHipBone,
    rightShoulderBone,
    leftShoulderBone,
  ]);

  const addSkinnedLayer = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.bind(skeleton);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
    return mesh;
  };

  // 1. Bare sculpted mannequin midriff & upper torso base
  addSkinnedLayer(createSkinnedCoreLayerGeometry(L * 0.24, L * 0.99, L, 40, 32, 'bareCore'), bareClayMat);

  // 2. Sculpted compression crop top torso + seamless GPU-skinned short sleeves
  addSkinnedLayer(createSkinnedCoreLayerGeometry(L * 0.475, L * 1.005, L, 44, 34, 'cropTop'), activewearMat);
  addSkinnedLayer(createBjdShortSleeveGeometry(false), activewearMat);
  addSkinnedLayer(createBjdShortSleeveGeometry(true), activewearMat);

  // 3. Sculpted high-waisted biker shorts pelvis + seamless GPU-skinned snug thigh trunks
  addSkinnedLayer(createSkinnedCoreLayerGeometry(-L * 0.21, L * 0.3, L, 44, 32, 'shortsPelvis'), activewearMat);
  addSkinnedLayer(createBjdShortsLegGeometry(false), activewearMat);
  addSkinnedLayer(createBjdShortsLegGeometry(true), activewearMat);

  // Compact anatomical pelvic saddle closure attached to pelvisBone
  const seatCapGeo = createPelvisSeatCapGeometry(L);
  const seatCapMesh = new THREE.Mesh(seatCapGeo, activewearMat);
  seatCapMesh.castShadow = true;
  pelvisBone.add(seatCapMesh);
  disposables.push(seatCapGeo);

  return {
    group,
    pelvisBone,
    chestBone,
    rightHipBone,
    leftHipBone,
    rightShoulderBone,
    leftShoulderBone,
    skeleton,
    disposables,
  };
}

export interface CoreLimbHints {
  rightLegFwd: Vec3;
  leftLegFwd: Vec3;
  rightUpperArmFwd: Vec3;
  leftUpperArmFwd: Vec3;
}

export function updateBjdCoreRig(
  core: BjdCoreRig,
  pose: DribblePose,
  hints?: CoreLimbHints
): void {
  // 1. Spine axis pelvis -> torsoTop
  _vA.set(pose.pelvis.x, pose.pelvis.y, pose.pelvis.z);
  _vB.set(pose.torsoTop.x, pose.torsoTop.y, pose.torsoTop.z);
  _spineUp.subVectors(_vB, _vA);
  if (_spineUp.lengthSq() < 1e-6) _spineUp.set(0, 1, 0);
  else _spineUp.normalize();

  _hint.set(Math.sin(pose.torsoYaw), 0, Math.cos(pose.torsoYaw));
  _axisZ.copy(_hint).addScaledVector(_spineUp, -_hint.dot(_spineUp)).normalize();
  _axisX.crossVectors(_spineUp, _axisZ).normalize();
  _mat4.makeBasis(_axisX, _spineUp, _axisZ);
  _qChest.setFromRotationMatrix(_mat4);

  _pelvisUp.set(0, 0.58, 0).addScaledVector(_spineUp, 0.42).normalize();
  _hint.set(Math.sin(pose.pelvisYaw), 0, Math.cos(pose.pelvisYaw));
  _axisZ.copy(_hint).addScaledVector(_pelvisUp, -_hint.dot(_pelvisUp)).normalize();
  _axisX.crossVectors(_pelvisUp, _axisZ).normalize();
  _mat4.makeBasis(_axisX, _pelvisUp, _axisZ);
  _qPelvis.setFromRotationMatrix(_mat4);

  core.pelvisBone.position.copy(_vA);
  core.pelvisBone.quaternion.copy(_qPelvis);

  core.chestBone.position.copy(_vB);
  core.chestBone.quaternion.copy(_qChest);

  // 2. Hip & shoulder sleeve bones tracking exact limb frames for zero-seam garment deformation!
  const defaultFwd = { x: 0, y: 0, z: 1 };

  computeMetricLimbFrame(
    pose.rightHip,
    pose.rightKnee,
    hints?.rightLegFwd ?? defaultFwd,
    _qProx
  );
  core.rightHipBone.position.set(pose.rightHip.x, pose.rightHip.y, pose.rightHip.z);
  core.rightHipBone.quaternion.copy(_qProx);

  computeMetricLimbFrame(
    pose.leftHip,
    pose.leftKnee,
    hints?.leftLegFwd ?? defaultFwd,
    _qProx
  );
  core.leftHipBone.position.set(pose.leftHip.x, pose.leftHip.y, pose.leftHip.z);
  core.leftHipBone.quaternion.copy(_qProx);

  computeMetricLimbFrame(
    pose.rightShoulder,
    pose.rightElbow,
    hints?.rightUpperArmFwd ?? defaultFwd,
    _qProx
  );
  core.rightShoulderBone.position.set(
    pose.rightShoulder.x,
    pose.rightShoulder.y,
    pose.rightShoulder.z
  );
  core.rightShoulderBone.quaternion.copy(_qProx);

  computeMetricLimbFrame(
    pose.leftShoulder,
    pose.leftElbow,
    hints?.leftUpperArmFwd ?? defaultFwd,
    _qProx
  );
  core.leftShoulderBone.position.set(
    pose.leftShoulder.x,
    pose.leftShoulder.y,
    pose.leftShoulder.z
  );
  core.leftShoulderBone.quaternion.copy(_qProx);
}

// ============================================================================
// 3. Precision Double-Walled Beveled Hollow-Cup BJD Limb Shells (Hairline Crevices)
// ============================================================================

export type BjdLimbPart = 'upperArm' | 'forearm' | 'thigh' | 'shin';

interface BjdShellSpec {
  yStart: number;
  yEnd: number;
  proximalCup: boolean;
  distalCup: boolean;
  proximalCrescent: number;
  distalCrescent: number;
  profile: ReadonlyArray<[number, number]>;
}

function getBjdShellSpec(part: BjdLimbPart): BjdShellSpec {
  const { upperArmLength, forearmLength, thighLength, shinLength } = ATHLETE_DIMS;
  switch (part) {
    case 'upperArm':
      return {
        yStart: upperArmLength * 0.22, // Tucked cleanly inside dark sleeve cuff
        yEnd: upperArmLength - 0.0175, // Tight hairline bevel rim above elbow BJD ball
        proximalCup: false,
        distalCup: true,
        proximalCrescent: 0,
        distalCrescent: 0.0022,
        profile: [
          [0.031, 0.0],
          [0.0315, 0.28],
          [0.0294, 0.62],
          [0.0268, 0.88],
          [0.0262, 1.0],
        ],
      };
    case 'forearm':
      return {
        yStart: 0.0175, // Tight hairline bevel rim below elbow BJD ball
        yEnd: forearmLength - 0.013, // Sleek hairline rim above wrist BJD ball
        proximalCup: true,
        distalCup: true,
        proximalCrescent: 0.002,
        distalCrescent: 0.001,
        profile: [
          [0.0262, 0.0],
          [0.0295, 0.24],
          [0.026, 0.54],
          [0.0212, 0.82],
          [0.0195, 1.0],
        ],
      };
    case 'thigh':
      return {
        yStart: thighLength * 0.25, // Tucked cleanly inside snug shorts hem cuff
        yEnd: thighLength - 0.0255, // Crisp hairline crescent bevel hugging knee BJD ball
        proximalCup: false,
        distalCup: true,
        proximalCrescent: 0,
        distalCrescent: 0.0052,
        profile: [
          [0.0665, 0.0],
          [0.0642, 0.28],
          [0.0582, 0.58],
          [0.0504, 0.84],
          [0.0468, 1.0],
        ],
      };
    case 'shin':
      return {
        yStart: 0.0255, // Crisp hairline crescent bevel hugging below knee BJD ball
        yEnd: shinLength - 0.0215, // Balanced chic slender rim above bright ankle BJD ball
        proximalCup: true,
        distalCup: true,
        proximalCrescent: 0.0048,
        distalCrescent: 0.0018,
        profile: [
          [0.0458, 0.0],
          [0.0496, 0.22],
          [0.0468, 0.44],
          [0.0392, 0.68],
          [0.0322, 0.88],
          [0.0294, 1.0],
        ],
      };
  }
}

/**
 * Builds a true 3D double-walled beveled hollow-cup BJD limb shell with razor-crisp hairline
 * porcelain socket bevels, sculpted feminine athletic contours, and deep charcoal interior sockets.
 */
export function createBjdSegmentedLimbGeometry(
  part: BjdLimbPart,
  isLeft: boolean
): THREE.BufferGeometry {
  const spec = getBjdShellSpec(part);
  const sideSign = isLeft ? -1 : 1;

  const radialSegs = 32;
  const totalRings = 44;
  const geo = new THREE.CylinderGeometry(1, 1, 1, radialSegs, totalRings, true);
  geo.translate(0, 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const pStart = spec.proximalCup ? 0.12 : 0.0;
  const pEnd = spec.distalCup ? 0.88 : 1.0;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const t = pos.getY(i);
    const uz = pos.getZ(i);

    const rad = Math.hypot(ux, uz);
    const nx = rad > 1e-5 ? ux / rad : 0;
    const nz = rad > 1e-5 ? uz / rad : 1;
    const lat = nx * sideSign;
    const med = -lat;

    // Balanced crescent cut visible cleanly from front, side, AND rear
    const proxYEdge = spec.yStart + spec.proximalCrescent * (nz * 0.55 + Math.abs(nx) * 0.25);
    const distYEdge = spec.yEnd - spec.distalCrescent * (nz * 0.55 + Math.abs(nx) * 0.25);

    const evalOuterRadius = (u: number): { rx: number; rz: number } => {
      let r = evalSmoothProfile(spec.profile, u);
      let scaleX = 1.0;
      let scaleZ = 1.0;

      if (part === 'upperArm') {
        const bicep = Math.max(0, nz) ** 1.6 * Math.exp(-(((u - 0.45) / 0.28) ** 2)) * 0.0024;
        const tricep = Math.max(0, -nz) ** 1.5 * Math.exp(-(((u - 0.35) / 0.28) ** 2)) * 0.0022;
        r += bicep + tricep;
        scaleX = 0.96;
        scaleZ = 1.04;
      } else if (part === 'forearm') {
        const brachio =
          Math.max(0, nz * 0.7 + lat * 0.55) ** 1.6 *
          Math.exp(-(((u - 0.24) / 0.22) ** 2)) *
          0.003;
        const wristOval = THREE.MathUtils.smoothstep(u, 0.58, 1.0);
        r += brachio;
        scaleX = 1.0 + wristOval * 0.09;
        scaleZ = 1.0 - wristOval * 0.09;
      } else if (part === 'thigh') {
        const quad = Math.max(0, nz) ** 1.5 * Math.exp(-(((u - 0.44) / 0.32) ** 2)) * 0.0058;
        const outerSweep =
          Math.max(0, lat * 0.85 + nz * 0.25) ** 1.6 *
          Math.exp(-(((u - 0.32) / 0.32) ** 2)) *
          0.0042;
        const ham = Math.max(0, -nz) ** 1.4 * Math.exp(-(((u - 0.42) / 0.3) ** 2)) * 0.0048;
        r += quad + outerSweep + ham;
        scaleX = 0.98;
        scaleZ = 1.04;
      } else if (part === 'shin') {
        // Signature BJD calf profile: crisp straight anterior shin + sculpted gastrocnemius tapering into chic ankle
        const anteriorShin =
          Math.max(0, nz) ** 1.6 * Math.exp(-(((u - 0.24) / 0.32) ** 2)) * 0.0024;
        const medCalf =
          Math.max(0, -nz * 0.78 + med * 0.52) ** 1.7 *
          Math.exp(-(((u - 0.29) / 0.19) ** 2)) *
          0.011;
        const latCalf =
          Math.max(0, -nz * 0.76 + lat * 0.55) ** 1.7 *
          Math.exp(-(((u - 0.24) / 0.17) ** 2)) *
          0.009;
        const achillesTaper =
          THREE.MathUtils.smoothstep(u, 0.58, 0.88) *
          Math.exp(-(((nz + 0.45) / 0.34) ** 2)) *
          Math.abs(nx) *
          -0.0022;
        r += anteriorShin + medCalf + latCalf + achillesTaper;
        scaleX = 0.97;
        scaleZ = 1.03;
      }

      return { rx: r * scaleX, rz: r * scaleZ };
    };

    let y: number;
    let rx: number;
    let rz: number;
    let ao = 1.0;

    if (spec.proximalCup && t < pStart) {
      const edgeR = evalOuterRadius(0);
      const localT = t / pStart;
      if (localT < 0.45) {
        const inT = localT / 0.45;
        y = THREE.MathUtils.lerp(proxYEdge + 0.013, proxYEdge + 0.0008, inT);
        const s = THREE.MathUtils.lerp(0.76, 0.9, inT);
        rx = edgeR.rx * s;
        rz = edgeR.rz * s;
        ao = THREE.MathUtils.lerp(0.1, 0.24, inT);
      } else {
        const lipT = (localT - 0.45) / 0.55;
        const ang = lipT * (Math.PI * 0.5);
        y = proxYEdge + (1 - Math.cos(ang)) * 0.0028 - Math.sin(ang) * 0.0008;
        const s = THREE.MathUtils.lerp(0.9, 1.0, Math.sin(ang));
        rx = edgeR.rx * s;
        rz = edgeR.rz * s;
        ao = THREE.MathUtils.lerp(0.28, 0.98, Math.pow(lipT, 0.65));
      }
    } else if (spec.distalCup && t > pEnd) {
      const edgeR = evalOuterRadius(1);
      const localT = (t - pEnd) / (1 - pEnd);
      if (localT < 0.55) {
        const lipT = localT / 0.55;
        const ang = lipT * (Math.PI * 0.5);
        y = distYEdge - (1 - Math.sin(ang)) * 0.0028 + Math.cos(ang) * 0.0008;
        const s = THREE.MathUtils.lerp(1.0, 0.9, 1 - Math.cos(ang));
        rx = edgeR.rx * s;
        rz = edgeR.rz * s;
        ao = THREE.MathUtils.lerp(0.98, 0.28, Math.pow(lipT, 1.45));
      } else {
        const inT = (localT - 0.55) / 0.45;
        y = THREE.MathUtils.lerp(distYEdge - 0.0008, distYEdge - 0.013, inT);
        const s = THREE.MathUtils.lerp(0.9, 0.76, inT);
        rx = edgeR.rx * s;
        rz = edgeR.rz * s;
        ao = THREE.MathUtils.lerp(0.24, 0.1, inT);
      }
    } else {
      const u = THREE.MathUtils.clamp((t - pStart) / (pEnd - pStart), 0, 1);
      y = THREE.MathUtils.lerp(
        proxYEdge + (spec.proximalCup ? 0.0028 : 0),
        distYEdge - (spec.distalCup ? 0.0028 : 0),
        u
      );
      const rr = evalOuterRadius(u);
      rx = rr.rx;
      rz = rr.rz;

      // Crisp dark emergence shadow where upper arm emerges from sleeve & thigh emerges from shorts cuff
      if (!spec.proximalCup) {
        ao *= THREE.MathUtils.lerp(0.26, 1.0, THREE.MathUtils.smoothstep(u, 0.04, 0.19));
      }
      if (spec.proximalCup && u < 0.04) {
        ao *= THREE.MathUtils.lerp(0.92, 1.0, u / 0.04);
      }
      if (spec.distalCup && u > 0.96) {
        ao *= THREE.MathUtils.lerp(1.0, 0.92, (u - 0.96) / 0.04);
      }
    }

    pos.setXYZ(i, nx * rx, y, nz * rz);
    uv.setY(i, t);
    setVertexAo(colors, i, ao);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// 4. Exposed BJD Spherical / Peanut Ball Joints (Flush Hairline Fit)
// ============================================================================

export type BjdJointKind = 'knee' | 'elbow' | 'wrist' | 'ankle';

export interface BjdJointBallRig {
  group: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
}

/**
 * Builds a precision exposed BJD ball joint flush-matched to its beveled limb cups:
 * - Stays bright smooth alabaster clay across the full visible dome with crisp hairline dark
 *   socket-pole crevices (never oversized black rubber bands!)
 * - Subtle lateral BJD articulation seam visible on side profile (t=17s)
 * - Compact dark charcoal internal hinge core hidden strictly inside the cups so deep bends
 *   never show empty gaps while keeping crevice lines razor-thin!
 */
export function createBjdJointBall(
  kind: BjdJointKind,
  resinMat: THREE.Material,
  darkSocketMat: THREE.Material
): BjdJointBallRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const dims =
    kind === 'knee'
      ? { r: 0.0435, sx: 1.01, sy: 0.94, sz: 1.0, coreLen: 0.072, coreR: 0.036 }
      : kind === 'elbow'
        ? { r: 0.0252, sx: 0.98, sy: 0.96, sz: 0.98, coreLen: 0.046, coreR: 0.0205 }
        : kind === 'ankle'
          ? { r: 0.0278, sx: 0.98, sy: 1.04, sz: 1.0, coreLen: 0.052, coreR: 0.022 }
          : { r: 0.0188, sx: 1.04, sy: 0.98, sz: 0.94, coreLen: 0.036, coreR: 0.015 };

  const ballGeo = new THREE.SphereGeometry(dims.r, 28, 22);
  const pos = ballGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / dims.r;
    const ny = y / dims.r;
    const nz = z / dims.r;

    x *= dims.sx;
    y *= dims.sy;
    z *= dims.sz;

    let ao = 1.0;

    if (kind === 'knee') {
      // Flush sculpted anterior patella dome (subtle +7%, never protruding like a marble!)
      if (nz > 0.15) {
        const patella =
          Math.exp(-((nx / 0.62) ** 2)) * Math.exp(-((ny / 0.56) ** 2)) * nz;
        z += dims.r * 0.068 * patella;
      }
      // Subtle lateral vertical BJD articulation seam (matching t=17s side profile!)
      const lateralFlank = Math.max(0, Math.abs(nx) - 0.56);
      const seamLine = Math.exp(-(((nz + 0.04) / 0.09) ** 2)) * lateralFlank;
      if (seamLine > 0.01) {
        const indent = Math.min(1, seamLine * 2.0);
        x *= 1 - 0.024 * indent;
        ao *= 1 - 0.46 * indent;
      }
      // Subtle hairline rear popliteal articulation crease so straight-rear views stay legible
      if (nz < -0.55) {
        const rearLine = Math.exp(-((ny / 0.09) ** 2)) * Math.abs(nz + 0.55);
        ao *= 1 - 0.52 * Math.min(1, rearLine * 2.4);
      }
    } else if (kind === 'elbow') {
      const lateralFlank = Math.max(0, Math.abs(nx) - 0.6);
      const seamLine = Math.exp(-((nz / 0.1) ** 2)) * lateralFlank;
      if (seamLine > 0.01) {
        ao *= 1 - 0.36 * Math.min(1, seamLine * 2.1);
      }
    }

    // Razor-crisp hairline polar socket shadow ONLY near the very top/bottom socket rims (|ny| > 0.72)
    const poleOcc = THREE.MathUtils.smoothstep(Math.abs(ny), 0.72, 0.96);
    ao *= THREE.MathUtils.lerp(1.0, 0.2, poleOcc);

    pos.setXYZ(i, x, y, z);
    setVertexAo(colors, i, ao);
  }

  ballGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  ballGeo.computeVertexNormals();

  const ballMesh = new THREE.Mesh(ballGeo, resinMat);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = true;
  group.add(ballMesh);

  // Dark charcoal internal hinge connector spanning snugly into both beveled cups
  const coreGeo = new THREE.CylinderGeometry(dims.coreR, dims.coreR, dims.coreLen, 20, 1);
  const coreMesh = new THREE.Mesh(coreGeo, darkSocketMat);
  group.add(coreMesh);

  disposables.push(ballGeo, coreGeo);
  return { group, disposables };
}

export function updateBjdJointBall(
  joint: BjdJointBallRig,
  proximal: Vec3,
  jointPos: Vec3,
  distal: Vec3,
  anteriorProx: Vec3,
  anteriorDist: Vec3 = anteriorProx
): void {
  computeMetricLimbFrame(proximal, jointPos, anteriorProx, _qProx);
  computeMetricLimbFrame(jointPos, distal, anteriorDist, _qDist);
  _qMid.copy(_qProx).slerp(_qDist, 0.5);
  joint.group.position.set(jointPos.x, jointPos.y, jointPos.z);
  joint.group.quaternion.copy(_qMid);
}

// ============================================================================
// 5. Sleek Sculpted Clay-Model 5-Finger Articulated Hands + Beveled Carpal Cuff
// ============================================================================

function createBjdPalmGeometry(isLeft: boolean): THREE.BufferGeometry {
  const side = isLeft ? 1 : -1;
  const width = 0.075;
  const thickness = 0.022;
  const length = 0.086;

  const geo = new THREE.BoxGeometry(width, thickness, length, 18, 8, 18);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const knuckleXs = [-side * 0.0265, -side * 0.008, side * 0.0105, side * 0.0275];

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / (width * 0.5);
    const ny = y / (thickness * 0.5);
    const nz = THREE.MathUtils.clamp((z + length * 0.5) / length, 0, 1);

    const wristTaper = 0.64 + 0.37 * Math.pow(nz, 0.72);
    const thumbFlare =
      nx * -side > 0 ? Math.sin(THREE.MathUtils.clamp(nz * 1.35, 0, 1) * Math.PI) * 0.004 : 0;
    x = x * wristTaper - side * thumbFlare;

    const pinkySideT = THREE.MathUtils.clamp((nx * side + 1) * 0.5, 0, 1);
    z -= pinkySideT * 0.007 * nz;

    const edgeRound = Math.sqrt(Math.max(0.22, 1 - 0.64 * nx * nx));
    const endRound =
      nz < 0.09 ? 0.88 + 0.12 * (nz / 0.09) : nz > 0.92 ? 0.85 + 0.15 * ((1 - nz) / 0.08) : 1.0;
    y *= edgeRound * endRound;

    const centerHollow = Math.max(0, 1 - (nx / 0.8) ** 2) * Math.sin(nz * Math.PI);
    let ao = 1.0;
    if (ny < 0) {
      y += centerHollow * 0.0044 * Math.abs(ny);
      const thenarDx = (x - -side * 0.021) / 0.019;
      const thenarDz = (nz - 0.36) / 0.28;
      y -= Math.exp(-(thenarDx * thenarDx + thenarDz * thenarDz)) * 0.0062 * Math.abs(ny);
      const hypoDx = (x - side * 0.024) / 0.015;
      const hypoDz = (nz - 0.42) / 0.32;
      y -= Math.exp(-(hypoDx * hypoDx + hypoDz * hypoDz)) * 0.0042 * Math.abs(ny);
      ao *= 1 - 0.12 * centerHollow * Math.abs(ny);
    } else {
      y += centerHollow * 0.002;
      for (let k = 0; k < knuckleXs.length; k++) {
        const kx = knuckleXs[k];
        const kDist = Math.hypot((x - kx) / 0.009, (nz - 0.94) / 0.08);
        if (kDist < 1.0) {
          y += Math.cos(kDist * Math.PI * 0.5) * 0.0022 * ny;
        }
      }
    }

    // Crisp hairline carpal base AO meeting exposed BJD wrist ball
    if (nz < 0.1) {
      ao *= THREE.MathUtils.lerp(0.26, 1.0, THREE.MathUtils.smoothstep(nz, 0.01, 0.1));
    }

    pos.setXYZ(i, x, y, z);
    setVertexAo(colors, i, ao);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function createBjdSkinnedDigitGeometry(
  lengths: readonly [number, number, number],
  baseRadius: number
): THREE.BufferGeometry {
  const [l0, l1, l2] = lengths;
  const zMin = -0.007;
  const totalLen = l0 + l1 + l2;
  const spanLen = totalLen - zMin;

  const geo = new THREE.CylinderGeometry(1, 1, spanLen, 16, 28, false);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, zMin + spanLen * 0.5);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const skinIndices = new Uint16Array(pos.count * 4);
  const skinWeights = new Float32Array(pos.count * 4);

  const pipZ = l0;
  const dipZ = l0 + l1;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    let z = pos.getZ(i);

    const t = THREE.MathUtils.clamp(z / totalLen, 0, 1);

    const wMid = THREE.MathUtils.smoothstep(z, pipZ - 0.007, pipZ + 0.007);
    const wTip = THREE.MathUtils.smoothstep(z, dipZ - 0.0058, dipZ + 0.0058);
    skinIndices[i * 4] = 0;
    skinIndices[i * 4 + 1] = 1;
    skinIndices[i * 4 + 2] = 2;
    skinWeights[i * 4] = 1 - wMid;
    skinWeights[i * 4 + 1] = wMid * (1 - wTip);
    skinWeights[i * 4 + 2] = wTip;

    const rad = Math.hypot(ux, uy);
    if (rad < 1e-5) {
      const capZ = z > totalLen * 0.5 ? totalLen + baseRadius * 0.4 : zMin;
      pos.setXYZ(i, 0, 0, capZ);
      setVertexAo(colors, i, 0.96);
      continue;
    }

    const nx = ux / rad;
    const ny = uy / rad;

    let r = baseRadius * THREE.MathUtils.lerp(1.04, 0.68, Math.pow(t, 0.86));
    r += Math.exp(-(((z - pipZ) / 0.007) ** 2)) * baseRadius * 0.05;
    r += Math.exp(-(((z - dipZ) / 0.0058) ** 2)) * baseRadius * 0.04;

    const tipStart = totalLen - l2 * 0.34;
    if (z > tipStart) {
      const tipT = THREE.MathUtils.clamp((z - tipStart) / (totalLen - tipStart), 0, 1);
      r *= Math.sqrt(Math.max(0.04, 1 - tipT * tipT * 0.92));
      z += Math.sin(tipT * Math.PI * 0.5) * baseRadius * 0.36;
    }

    pos.setXYZ(i, nx * r * 1.05, ny * r * 0.91, z);

    const baseAo = THREE.MathUtils.lerp(0.76, 1.0, THREE.MathUtils.smoothstep(z, -0.004, 0.014));
    setVertexAo(colors, i, baseAo);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

function createColoredBridgeSphere(radius: number, aoValue = 0.92): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 14, 12);
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    setVertexAo(colors, i, aoValue);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function createBjdArticulatedHand(
  isLeft: boolean,
  clayMat: THREE.Material
): ArticulatedHandRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const side = isLeft ? 1 : -1;

  const root = new THREE.Group();
  const wristFlexPivot = new THREE.Group();
  root.add(wristFlexPivot);

  // Smooth beveled carpal wrist collar hugging snugly over the distal hemisphere of the wrist ball (zero pinch!)
  const carpalRimGeo = new THREE.CylinderGeometry(0.023, 0.021, 0.02, 22, 4, false);
  carpalRimGeo.rotateX(Math.PI / 2);
  carpalRimGeo.scale(1.12, 0.82, 1.0);
  const cPos = carpalRimGeo.attributes.position as THREE.BufferAttribute;
  const cColors = new Float32Array(cPos.count * 3);
  for (let i = 0; i < cPos.count; i++) {
    const cz = cPos.getZ(i);
    const t = (cz + 0.01) / 0.02;
    setVertexAo(cColors, i, THREE.MathUtils.lerp(0.26, 0.98, THREE.MathUtils.smoothstep(t, 0.06, 0.55)));
  }
  carpalRimGeo.setAttribute('color', new THREE.BufferAttribute(cColors, 3));
  const carpalRim = new THREE.Mesh(carpalRimGeo, clayMat);
  carpalRim.position.set(0, 0, 0.016);
  carpalRim.castShadow = true;
  wristFlexPivot.add(carpalRim);

  const palmGeo = createBjdPalmGeometry(isLeft);
  const palmMesh = new THREE.Mesh(palmGeo, clayMat);
  palmMesh.position.set(0, 0, 0.052);
  palmMesh.castShadow = true;
  palmMesh.receiveShadow = true;
  wristFlexPivot.add(palmMesh);

  const thumbWebGeo = createColoredBridgeSphere(0.0185, 0.88);
  thumbWebGeo.scale(0.95, 0.54, 1.48);
  const thumbWeb = new THREE.Mesh(thumbWebGeo, clayMat);
  thumbWeb.position.set(-side * 0.024, -0.002, 0.044);
  thumbWeb.rotation.y = -side * 0.38;
  wristFlexPivot.add(thumbWeb);

  const interWebGeo = createColoredBridgeSphere(0.0076, 0.84);
  interWebGeo.scale(1.2, 0.48, 1.05);
  const webPositions: Array<[number, number]> = [
    [-side * 0.017, 0.091],
    [side * 0.0012, 0.092],
    [side * 0.019, 0.088],
  ];
  for (const [wx, wz] of webPositions) {
    const webMesh = new THREE.Mesh(interWebGeo, clayMat);
    webMesh.position.set(wx, -0.001, wz);
    wristFlexPivot.add(webMesh);
  }

  disposables.push(carpalRimGeo, palmGeo, thumbWebGeo, interWebGeo);

  const makeSkinnedDigit = (
    pos: [number, number, number],
    lengths: readonly [number, number, number],
    baseRadius: number
  ): { baseBone: THREE.Bone; midBone: THREE.Bone; tipBone: THREE.Bone } => {
    const baseBone = new THREE.Bone();
    const midBone = new THREE.Bone();
    const tipBone = new THREE.Bone();
    midBone.position.set(0, 0, lengths[0]);
    tipBone.position.set(0, 0, lengths[1]);
    baseBone.add(midBone);
    midBone.add(tipBone);

    const skeleton = new THREE.Skeleton([baseBone, midBone, tipBone]);
    const digitGeo = createBjdSkinnedDigitGeometry(lengths, baseRadius);
    const digitMesh = new THREE.SkinnedMesh(digitGeo, clayMat);
    digitMesh.position.set(pos[0], pos[1], pos[2]);
    digitMesh.add(baseBone);
    digitMesh.bind(skeleton);
    digitMesh.frustumCulled = false;
    digitMesh.castShadow = true;
    digitMesh.receiveShadow = true;
    wristFlexPivot.add(digitMesh);

    disposables.push(digitGeo);
    return { baseBone, midBone, tipBone };
  };

  const fingerSpecs = [
    { x: -side * 0.0265, z: 0.094, len: [0.041, 0.027, 0.022] as const, r: 0.0083, splay: -side * 0.22 },
    { x: -side * 0.008, z: 0.097, len: [0.045, 0.03, 0.023] as const, r: 0.0085, splay: -side * 0.05 },
    { x: side * 0.0105, z: 0.093, len: [0.041, 0.027, 0.0215] as const, r: 0.008, splay: side * 0.13 },
    { x: side * 0.0275, z: 0.087, len: [0.033, 0.0215, 0.0185] as const, r: 0.0071, splay: side * 0.3 },
  ];

  const fingers: ArticulatedFingerRig[] = fingerSpecs.map((spec) => {
    const { baseBone, midBone, tipBone } = makeSkinnedDigit([spec.x, 0, spec.z], spec.len, spec.r);
    return {
      basePivot: baseBone,
      midPivot: midBone,
      tipPivot: tipBone,
      baseSplayAngle: spec.splay,
      lengthFactor: spec.len[0] / 0.045,
    };
  });

  const thumb = makeSkinnedDigit(
    [-side * 0.032, -0.004, 0.042],
    [0.033, 0.025, 0.021] as const,
    0.0098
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

// ============================================================================
// 6. Monochrome Matte Clay Chunky Lug-Soled Platform Footwear (Snug Open Collar)
// ============================================================================

function sampleBjdBootLast(s: number, side: number): { centerX: number; halfWidth: number } {
  const heelRound = s < 0.14 ? Math.sqrt(Math.max(0.14, s / 0.14)) : 1.0;
  const toeRound = s > 0.72 ? Math.cos(((s - 0.72) / 0.28) * (Math.PI * 0.45)) : 1.0;
  const waistDip = Math.exp(-(((s - 0.38) / 0.14) ** 2)) * -0.006;
  const forefootFlare = Math.exp(-(((s - 0.68) / 0.18) ** 2)) * 0.0078;
  const baseHalfW = (0.039 + s * 0.006 + waistDip + forefootFlare) * heelRound * toeRound;

  const archShift = Math.exp(-(((s - 0.4) / 0.16) ** 2)) * (side * 0.0036);
  const toeBias = s > 0.72 ? -side * ((s - 0.72) / 0.28) * 0.0032 : 0;

  return {
    centerX: archShift + toeBias,
    halfWidth: Math.max(0.014, baseHalfW),
  };
}

export function createBjdClaySneaker(
  isLeft: boolean,
  footwearMat: THREE.Material,
  darkSocketMat: THREE.Material
): { group: THREE.Group; disposables: Array<{ dispose: () => void }> } {
  const shoe = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const h = ATHLETE_DIMS.footHeight; // 0.095m
  const side = isLeft ? 1 : -1;

  const zBack = -0.066;
  const zFront = 0.202;
  const shoeLen = zFront - zBack;

  // 1. Chunky Platform Sole + Arch Cutout + Geometric Notched Lug Wall
  const soleHeight = 0.03;
  const soleGeo = new THREE.BoxGeometry(1, soleHeight, shoeLen, 10, 4, 34);
  const sPos = soleGeo.attributes.position as THREE.BufferAttribute;
  const sColors = new Float32Array(sPos.count * 3);

  for (let i = 0; i < sPos.count; i++) {
    const nx = sPos.getX(i) * 2;
    const ny = sPos.getY(i) / (soleHeight * 0.5);
    const zLocal = sPos.getZ(i);
    const s = THREE.MathUtils.clamp((zLocal + shoeLen * 0.5) / shoeLen, 0, 1);

    const { centerX, halfWidth } = sampleBjdBootLast(s, side);

    const platformFlare = ny < 0 ? 0.0056 : 0.002;
    const isArchGap = s > 0.28 && s < 0.44;
    const lugWave =
      !isArchGap && Math.abs(nx) > 0.72 && ny < 0.15
        ? Math.sin(s * Math.PI * 24) * 0.0028 * (1 - (ny + 1) * 0.35)
        : 0;
    const x = centerX + nx * (halfWidth + platformFlare) + Math.sign(nx) * Math.max(0, lugWave);

    const archNotch =
      ny < -0.55 && isArchGap
        ? Math.sin(((s - 0.28) / 0.16) * Math.PI) * 0.011
        : 0;
    const toeRocker = s > 0.88 ? ((s - 0.88) / 0.12) ** 2 * 0.005 : 0;

    const heelLift = (1 - THREE.MathUtils.smoothstep(s, 0.18, 0.54)) * 0.005;
    const yBottom = -h + archNotch + toeRocker;
    const yTop = -h + soleHeight + heelLift + toeRocker * 0.6;
    const y = THREE.MathUtils.lerp(yBottom, yTop, (ny + 1) * 0.5);

    sPos.setXYZ(i, x, y, zBack + s * shoeLen);

    let ao = 0.96;
    if (ny > 0.78) ao *= 0.82;
    if (lugWave < -0.0005) ao *= 0.72;
    if (archNotch > 0.002) ao *= 0.62;
    setVertexAo(sColors, i, ao);
  }
  soleGeo.setAttribute('color', new THREE.BufferAttribute(sColors, 3));
  soleGeo.computeVertexNormals();
  const soleMesh = new THREE.Mesh(soleGeo, footwearMat);
  soleMesh.castShadow = true;
  soleMesh.receiveShadow = true;
  shoe.add(soleMesh);
  disposables.push(soleGeo);

  // 2. Smooth Monolithic Featureless Matte Clay Vamp & Rounded Toebox
  const upperLen = shoeLen * 0.93;
  const upperGeo = new THREE.BoxGeometry(1, 1, upperLen, 16, 10, 26);
  const uPos = upperGeo.attributes.position as THREE.BufferAttribute;
  const uColors = new Float32Array(uPos.count * 3);

  for (let i = 0; i < uPos.count; i++) {
    const nx = uPos.getX(i) * 2;
    const ny = uPos.getY(i) * 2;
    const zLocal = uPos.getZ(i);
    const s = THREE.MathUtils.clamp((zLocal + upperLen * 0.5) / upperLen, 0, 1);

    const { centerX, halfWidth } = sampleBjdBootLast(0.03 + s * 0.94, side);

    let topHeight: number;
    if (s < 0.34) {
      const colT = s / 0.34;
      const scoop = Math.sin(colT * Math.PI) * -0.0075;
      topHeight = 0.079 + scoop;
    } else if (s < 0.72) {
      const instT = (s - 0.34) / 0.38;
      topHeight = THREE.MathUtils.lerp(0.077, 0.055, Math.pow(instT, 0.88));
    } else {
      const toeT = (s - 0.72) / 0.28;
      topHeight = THREE.MathUtils.lerp(0.055, 0.032, Math.pow(toeT, 1.45));
    }

    const baseHeight = 0.026 + (1 - s) * 0.006;
    const tY = (ny + 1) * 0.5;

    const upperTaper = 1 - tY * (s < 0.36 ? 0.28 : 0.14);
    const domeProfile = ny > 0 ? Math.sqrt(Math.max(0.08, 1 - 0.62 * nx * nx)) : 1.0;
    const yRel = THREE.MathUtils.lerp(
      baseHeight,
      baseHeight + (topHeight - baseHeight) * domeProfile,
      tY
    );

    const x = centerX + nx * halfWidth * upperTaper;
    const z = zBack + 0.008 + s * upperLen;

    uPos.setXYZ(i, x, -h + yRel, z);

    const weltAo = THREE.MathUtils.lerp(0.74, 1.0, THREE.MathUtils.smoothstep(tY, 0.0, 0.24));
    setVertexAo(uColors, i, weltAo);
  }
  upperGeo.setAttribute('color', new THREE.BufferAttribute(uColors, 3));
  upperGeo.computeVertexNormals();
  const upperMesh = new THREE.Mesh(upperGeo, footwearMat);
  upperMesh.castShadow = true;
  upperMesh.receiveShadow = true;
  shoe.add(upperMesh);
  disposables.push(upperGeo);

  // 3. Snug Scooped Ankle Collar Rim hugging the bright exposed BJD ankle ball
  const collarRingGeo = new THREE.CylinderGeometry(0.0335, 0.037, 0.03, 26, 8, true);
  const crPos = collarRingGeo.attributes.position as THREE.BufferAttribute;
  const crColors = new Float32Array(crPos.count * 3);
  for (let i = 0; i < crPos.count; i++) {
    let x = crPos.getX(i);
    let y = crPos.getY(i);
    let z = crPos.getZ(i);
    const t = (y + 0.015) / 0.03;
    const rad = Math.hypot(x, z);
    const nx = rad > 1e-5 ? x / rad : 0;

    const ankleScoop = -Math.abs(nx) * 0.0038 * t;
    const bevelPinch = t > 0.82 ? 1 - ((t - 0.82) / 0.18) * 0.08 : 1.0;
    x *= 0.96 * bevelPinch;
    z *= 1.08 * bevelPinch;
    y += ankleScoop;
    crPos.setXYZ(i, x, y, z);

    const ao = t > 0.8 ? THREE.MathUtils.lerp(0.96, 0.28, (t - 0.8) / 0.2) : 0.98;
    setVertexAo(crColors, i, ao);
  }
  collarRingGeo.setAttribute('color', new THREE.BufferAttribute(crColors, 3));
  collarRingGeo.computeVertexNormals();
  const collarRing = new THREE.Mesh(collarRingGeo, footwearMat);
  collarRing.position.set(0, -0.033, 0.001);
  collarRing.castShadow = true;
  shoe.add(collarRing);

  const cavityGeo = new THREE.CylinderGeometry(0.0285, 0.03, 0.026, 22);
  cavityGeo.scale(0.95, 1.0, 1.06);
  const cavityMesh = new THREE.Mesh(cavityGeo, darkSocketMat);
  cavityMesh.position.set(0, -0.033, 0.001);
  shoe.add(cavityMesh);

  disposables.push(collarRingGeo, cavityGeo);

  return { group: shoe, disposables };
}
