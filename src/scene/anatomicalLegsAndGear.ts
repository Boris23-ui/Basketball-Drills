import * as THREE from 'three';
import { ATHLETE_DIMS } from '../engine/biomechanics';
import { Vec3 } from '../engine/kinematics';

/**
 * Photorealistic lower-body anatomical musculature (quads, VMO teardrop, hamstrings,
 * patella & patellar tendon, gastrocnemius medial/lateral calf heads, soleus, tibial crest,
 * Achilles tendon, medial/lateral malleoli), contoured NBA crew socks, compression tight cuff,
 * and sculpted PG13 low-top signature basketball sneakers.
 */

const _segA = new THREE.Vector3();
const _segB = new THREE.Vector3();
const _axisX = new THREE.Vector3();
const _axisY = new THREE.Vector3();
const _axisZ = new THREE.Vector3();
const _hint = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _basisQuat = new THREE.Quaternion();

/**
 * Twist-free right-handed orthonormal anatomical limb alignment:
 * - Local +Y (0..1) spans from `start` (proximal joint) to `end` (distal joint), scaled by segment length.
 * - Local +Z always faces the true anatomical ANTERIOR plane (`anteriorHint` projected orthogonal to +Y).
 * - Local -Z always faces POSTERIOR (hamstrings, popliteal hollow, gastrocnemius calves, Achilles, triceps).
 * - Determinant is strictly +1 so normals never invert and UVs never spin near vertical poses.
 */
export function orientAnatomicalSegment(
  obj: THREE.Object3D,
  start: Vec3,
  end: Vec3,
  anteriorHint: Vec3
): void {
  _segA.set(start.x, start.y, start.z);
  _segB.set(end.x, end.y, end.z);
  _axisY.subVectors(_segB, _segA);
  const len = _axisY.length();
  obj.position.copy(_segA);

  if (len < 1e-5) return;
  _axisY.divideScalar(len);

  _hint.set(anteriorHint.x, anteriorHint.y, anteriorHint.z);
  _axisZ.copy(_hint).addScaledVector(_axisY, -_hint.dot(_axisY));
  if (_axisZ.lengthSq() < 1e-6) {
    _axisZ.set(0, 0, 1).addScaledVector(_axisY, -_axisY.z);
    if (_axisZ.lengthSq() < 1e-6) _axisZ.set(1, 0, 0);
  }
  _axisZ.normalize();

  // Right-handed X = Y x Z
  _axisX.crossVectors(_axisY, _axisZ).normalize();
  _basisMat.makeBasis(_axisX, _axisY, _axisZ);
  _basisQuat.setFromRotationMatrix(_basisMat);

  obj.quaternion.copy(_basisQuat);
  obj.scale.set(1, len, 1);
}

/**
 * Orients a 1:1 unscaled joint mesh (such as the sculpted patella/knee) to match
 * the exact limb plane at `jointPos`.
 */
export function orientAnatomicalJoint(
  obj: THREE.Object3D,
  proximal: Vec3,
  jointPos: Vec3,
  distal: Vec3,
  anteriorHint: Vec3
): void {
  _segA.set(proximal.x, proximal.y, proximal.z);
  _segB.set(distal.x, distal.y, distal.z);
  _axisY.subVectors(_segB, _segA);
  if (_axisY.lengthSq() < 1e-6) _axisY.set(0, -1, 0);
  else _axisY.normalize();

  _hint.set(anteriorHint.x, anteriorHint.y, anteriorHint.z);
  _axisZ.copy(_hint).addScaledVector(_axisY, -_hint.dot(_axisY));
  if (_axisZ.lengthSq() < 1e-6) _axisZ.set(0, 0, 1);
  else _axisZ.normalize();

  _axisX.crossVectors(_axisY, _axisZ).normalize();
  _basisMat.makeBasis(_axisX, _axisY, _axisZ);
  _basisQuat.setFromRotationMatrix(_basisMat);

  obj.position.set(jointPos.x, jointPos.y, jointPos.z);
  obj.quaternion.copy(_basisQuat);
}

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

/**
 * Anatomically sculpted 6'8" NBA thigh BufferGeometry (y = 0 hip -> y = 1 knee):
 * - Anterior rectus femoris quad sweep (+Z)
 * - Outer vastus lateralis flare + subtle iliotibial (IT) band groove
 * - Prominent inner-distal vastus medialis obliquus (VMO "teardrop") above medial knee
 * - Posterior biceps femoris / semitendinosus hamstrings tapering into popliteal knee hollow (-Z)
 */
export function createSculptedThighGeometry(
  isLeft: boolean,
  thicknessOffset = 0
): THREE.BufferGeometry {
  // With orientAnatomicalSegment (axisY pointing downward hip->knee, axisZ pointing +Z anterior):
  // axisX = axisY x axisZ points toward world -X (Athlete's Right).
  // Therefore for Right leg (isLeft=false): +nx is LATERAL, -nx is MEDIAL.
  // For Left leg (isLeft=true): -nx is LATERAL, +nx is MEDIAL.
  const sideSign = isLeft ? -1 : 1;

  const baseProfile: ReadonlyArray<[number, number]> = [
    [0.088, 0.0],
    [0.092, 0.24],
    [0.086, 0.48],
    [0.074, 0.72],
    [0.06, 0.9],
    [0.054, 1.0],
  ];

  const geo = new THREE.CylinderGeometry(1, 1, 1, 32, 26, false);
  geo.translate(0, 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const y = pos.getY(i); // 0 (hip) .. 1 (knee)
    const uz = pos.getZ(i);

    const rad = Math.hypot(ux, uz);
    if (rad < 1e-5) {
      // Cap center vertex
      pos.setXYZ(i, 0, y, 0);
      continue;
    }

    const nx = ux / rad;
    const nz = uz / rad; // +1 = anterior (quads), -1 = posterior (hamstrings)
    const lat = nx * sideSign; // +1 = lateral (outer thigh), -1 = medial (inner thigh)
    const med = -lat;

    let r = evalSmoothProfile(baseProfile, y) + thicknessOffset;

    // 1. Anterior Rectus Femoris sweep (peaks mid-upper thigh y ~ 0.38)
    const rectus =
      Math.max(0, nz) ** 1.5 * Math.exp(-(((y - 0.38) / 0.28) ** 2)) * 0.0085;

    // 2. Vastus Lateralis outer sweep (y ~ 0.22..0.72, outer-anterior quadrant)
    const vastusLatAngle = Math.max(0, lat * 0.82 + nz * 0.45);
    const vastusLat =
      vastusLatAngle ** 1.6 * Math.exp(-(((y - 0.46) / 0.27) ** 2)) * 0.0078;

    // Subtle IT-band longitudinal furrow along pure lateral flank
    const itGroove =
      Math.exp(-(((lat - 0.95) / 0.18) ** 2)) *
      Math.exp(-(((nz + 0.08) / 0.25) ** 2)) *
      Math.sin(THREE.MathUtils.clamp((y - 0.15) / 0.75, 0, 1) * Math.PI) *
      -0.0022;

    // 3. Signature Vastus Medialis Obliquus (VMO teardrop just above inner knee y ~ 0.77)
    const vmoAngle = Math.max(0, med * 0.74 + nz * 0.67);
    const vmo = vmoAngle ** 2.1 * Math.exp(-(((y - 0.77) / 0.13) ** 2)) * 0.0092;

    // 4. Adductor / Sartorius inner-upper thigh fullness (y ~ 0.18..0.46)
    const adductor =
      Math.max(0, med * 0.88 - nz * 0.2) ** 1.6 *
      Math.exp(-(((y - 0.28) / 0.22) ** 2)) *
      0.0055;

    // 5. Posterior Hamstring bellies + distal popliteal fossa hollow behind knee
    const hamstring =
      Math.max(0, -nz) ** 1.4 * Math.exp(-(((y - 0.44) / 0.28) ** 2)) * 0.0072;
    const poplitealHollow =
      Math.max(0, -nz - 0.35) * Math.exp(-(((y - 0.96) / 0.09) ** 2)) * -0.0055;

    r += rectus + vastusLat + itGroove + vmo + adductor + hamstring + poplitealHollow;

    pos.setXYZ(i, nx * r, y, nz * r);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted anatomical knee & patella shield geometry (+Z patella prominence & patellar tendon,
 * medial/lateral femoral epicondyles, and posterior popliteal flexion crease).
 */
export function createSculptedKneeGeometry(
  isLeft: boolean,
  thicknessOffset = 0
): THREE.BufferGeometry {
  const sideSign = isLeft ? -1 : 1;
  const baseR = 0.052 + thicknessOffset;
  const geo = new THREE.SphereGeometry(baseR, 22, 18);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i); // +Y points distally (toward shin) when oriented via orientAnatomicalJoint
    let z = pos.getZ(i);

    const nx = x / baseR;
    const ny = y / baseR; // -1 = superior (above patella), +1 = inferior (patellar tendon)
    const nz = z / baseR; // +1 = anterior (patella), -1 = posterior (popliteal crease)
    const med = -nx * sideSign;

    // Slightly broader femoral condyles across X, streamlined front-to-back
    x *= 1.05;
    z *= 0.95;

    // Prominent shield-shaped anterior Patella kneecap (ny in -0.35..0.38, |nx| < 0.55)
    if (nz > 0.25) {
      const patellaX = Math.exp(-((nx / 0.44) ** 2));
      const patellaY = Math.exp(-(((ny + 0.04) / 0.38) ** 2));
      z += 0.0068 * patellaX * patellaY * nz;

      // Inferior Patellar Ligament / Tendon cord extending down toward tibial tuberosity (ny > 0.25)
      const tendonX = Math.exp(-((nx / 0.24) ** 2));
      const tendonY = Math.exp(-(((ny - 0.56) / 0.32) ** 2));
      z += 0.0046 * tendonX * tendonY * nz;
    }

    // Subtle medial femoral epicondyle prominence
    if (med > 0.45) {
      x -= sideSign * 0.0028 * (med - 0.45) * Math.exp(-((ny / 0.65) ** 2));
    }

    // Posterior popliteal knee-bend hollow (-Z)
    if (nz < -0.3) {
      z += 0.0052 * Math.abs(nz + 0.3) * Math.exp(-((ny / 0.55) ** 2));
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Anatomically sculpted 6'8" NBA lower leg BufferGeometry (y = 0 knee -> y = 1 ankle):
 * - Sharp anterior tibial crest (shinbone ridge) & lateral tibialis anterior belly (+Z)
 * - Asymmetric high NBA gastrocnemius calf bellies (-Z): fuller/lower medial head + high lateral head
 * - Soleus taper into a taut narrow posterior Achilles tendon cord with retro-malleolar hollows
 * - Asymmetric medial malleolus (higher inner ankle bone) & lateral malleolus (lower outer ankle bone)
 */
export function createSculptedShinGeometry(
  isLeft: boolean,
  thicknessOffset = 0
): THREE.BufferGeometry {
  const sideSign = isLeft ? -1 : 1;

  const baseProfile: ReadonlyArray<[number, number]> = [
    [0.052, 0.0],
    [0.057, 0.24],
    [0.053, 0.44],
    [0.043, 0.66],
    [0.0345, 0.86],
    [0.0365, 0.95],
    [0.035, 1.0],
  ];

  const geo = new THREE.CylinderGeometry(1, 1, 1, 34, 30, false);
  geo.translate(0, 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const y = pos.getY(i); // 0 (knee) .. 1 (ankle)
    const uz = pos.getZ(i);

    const rad = Math.hypot(ux, uz);
    if (rad < 1e-5) {
      pos.setXYZ(i, 0, y, 0);
      continue;
    }

    const nx = ux / rad;
    const nz = uz / rad; // +1 = anterior shin, -1 = posterior calf / Achilles
    const lat = nx * sideSign; // +1 = lateral, -1 = medial
    const med = -lat;

    let r = evalSmoothProfile(baseProfile, y) + thicknessOffset;

    // 1. Tibial tuberosity & sharp anterior tibial crest (shinbone ridge running y = 0.06..0.84)
    const shinCrestAngle = Math.exp(-(((nx + sideSign * 0.08) / 0.26) ** 2)) * Math.max(0, nz);
    const tibialCrest =
      shinCrestAngle ** 1.4 *
      Math.sin(THREE.MathUtils.clamp((y - 0.02) / 0.88, 0, 1) * Math.PI) *
      0.0052;

    // Lateral Tibialis Anterior & Peroneus longus muscle belly (outer-front shin y ~ 0.16..0.64)
    const tibAntAngle = Math.max(0, lat * 0.65 + nz * 0.65);
    const tibAnterior =
      tibAntAngle ** 1.8 * Math.exp(-(((y - 0.34) / 0.22) ** 2)) * 0.0054;

    // 2. Asymmetric Gastrocnemius Calf Bellies (-Z)
    // Medial head: larger & extends slightly lower (peaks y ~ 0.31)
    const medGastrocAngle = Math.max(0, -nz * 0.78 + med * 0.52);
    const medGastroc =
      medGastrocAngle ** 1.9 * Math.exp(-(((y - 0.31) / 0.165) ** 2)) * 0.0145;

    // Lateral head: high & tight athletic outer calf peak (peaks y ~ 0.26)
    const latGastrocAngle = Math.max(0, -nz * 0.78 + lat * 0.52);
    const latGastroc =
      latGastrocAngle ** 1.9 * Math.exp(-(((y - 0.26) / 0.145) ** 2)) * 0.0118;

    // Subtle midline inter-gastrocnemius separation groove (nx ~ 0, nz < -0.7, y ~ 0.22..0.44)
    const calfCleft =
      Math.exp(-((nx / 0.2) ** 2)) *
      Math.max(0, -nz - 0.65) *
      Math.exp(-(((y - 0.32) / 0.13) ** 2)) *
      -0.0032;

    // 3. Lower Soleus & Taut Achilles Tendon Cord (y ~ 0.56..0.98)
    const achillesEnv = THREE.MathUtils.smoothstep(y, 0.54, 0.76);
    // Narrow lateral/medial flanks behind ankle (retro-malleolar hollows!)
    const retroHollow =
      achillesEnv *
      Math.exp(-(((nz + 0.48) / 0.32) ** 2)) *
      Math.abs(nx) *
      -0.0048;
    // Defined narrow posterior Achilles tendon ridge running down into heel calcaneus
    const achillesCord =
      achillesEnv *
      Math.exp(-((nx / 0.26) ** 2)) *
      Math.max(0, -nz - 0.55) *
      0.0085;

    // 4. Asymmetric Ankle Malleoli (bony inner & outer ankle prominences!)
    // Medial malleolus sits higher & slightly anterior (y ~ 0.93)
    const medMalleolus =
      Math.max(0, med - 0.45) ** 1.5 *
      Math.exp(-(((nz - 0.08) / 0.45) ** 2)) *
      Math.exp(-(((y - 0.93) / 0.042) ** 2)) *
      0.0085;
    // Lateral malleolus sits lower & slightly posterior (y ~ 0.962)
    const latMalleolus =
      Math.max(0, lat - 0.45) ** 1.5 *
      Math.exp(-(((nz + 0.12) / 0.45) ** 2)) *
      Math.exp(-(((y - 0.962) / 0.04) ** 2)) *
      0.0082;

    r +=
      tibialCrest +
      tibAnterior +
      medGastroc +
      latGastroc +
      calfCleft +
      retroHollow +
      achillesCord +
      medMalleolus +
      latMalleolus;

    pos.setXYZ(i, nx * r, y, nz * r);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Contoured NBA ribbed crew sock geometry (y = 0.61 .. 0.995 of shin) hugging the lower
 * soleus, Achilles tendon cord, and ankle malleoli with a plush ribbed welt cuff at the top.
 */
export function createSculptedCrewSockGeometry(isLeft: boolean): THREE.BufferGeometry {
  const yStart = 0.61;
  const yEnd = 0.995;

  // Build exact contoured sock mesh directly over y in [yStart..yEnd] so radii match ankle anatomy!
  const sideSign = isLeft ? -1 : 1;
  const baseProfile: ReadonlyArray<[number, number]> = [
    [0.052, 0.0],
    [0.057, 0.24],
    [0.053, 0.44],
    [0.043, 0.66],
    [0.0345, 0.86],
    [0.0365, 0.95],
    [0.035, 1.0],
  ];

  const sockGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 16, false);
  sockGeo.translate(0, 0.5, 0);
  const sPos = sockGeo.attributes.position as THREE.BufferAttribute;
  const sUv = sockGeo.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < sPos.count; i++) {
    const ux = sPos.getX(i);
    const t = sPos.getY(i); // 0 (top cuff at mid-shin) .. 1 (ankle collar inside sneaker)
    const uz = sPos.getZ(i);
    const y = THREE.MathUtils.lerp(yStart, yEnd, t);

    const rad = Math.hypot(ux, uz);
    if (rad < 1e-5) {
      sPos.setXYZ(i, 0, y, 0);
      continue;
    }

    const nx = ux / rad;
    const nz = uz / rad;
    const lat = nx * sideSign;
    const med = -lat;

    // Plush terry-cotton thickness + subtle top elastic welt cuff swell (t < 0.14)
    const cuffWelt = t < 0.14 ? Math.sin((t / 0.14) * Math.PI) * 0.0018 : 0;
    let r = evalSmoothProfile(baseProfile, y) + 0.0028 + cuffWelt;

    const achillesEnv = THREE.MathUtils.smoothstep(y, 0.54, 0.76);
    const achillesCord =
      achillesEnv * Math.exp(-((nx / 0.28) ** 2)) * Math.max(0, -nz - 0.55) * 0.0075;
    const retroHollow =
      achillesEnv * Math.exp(-(((nz + 0.48) / 0.34) ** 2)) * Math.abs(nx) * -0.0034;
    const medMalleolus =
      Math.max(0, med - 0.45) ** 1.5 *
      Math.exp(-(((y - 0.93) / 0.045) ** 2)) *
      0.0065;
    const latMalleolus =
      Math.max(0, lat - 0.45) ** 1.5 *
      Math.exp(-(((y - 0.962) / 0.045) ** 2)) *
      0.0062;

    r += achillesCord + retroHollow + medMalleolus + latMalleolus;

    sPos.setXYZ(i, nx * r, y, nz * r);
    // Top of sock (t=0) maps to v=0.04 (near canvas bottom where varsity stripes live!)
    sUv.setY(i, THREE.MathUtils.lerp(0.02, 0.98, t));
  }

  sockGeo.computeVertexNormals();
  return sockGeo;
}

export interface ProSneakerMaterials {
  upperMeshMat: THREE.Material;
  midsoleMat: THREE.Material;
  accentMat: THREE.Material;
  soleMat: THREE.Material;
  collarMat: THREE.Material;
  strapMat: THREE.Material;
}

/**
 * Evaluates the anatomical foot-last center X offset and half-width at normalized foot length s in [0..1]
 * (s = 0 is posterior calcaneus heel; s = 1 is anterior toe tip).
 * Captures real medial arch curve, wider forefoot ball + lateral stability outrigger, and tapered toebox!
 */
function sampleSneakerLast(
  s: number,
  side: number
): { centerX: number; halfWidth: number } {
  // Heel (s=0..0.25) -> midfoot arch waist (s~0.42) -> wide forefoot ball/outrigger (s~0.68) -> rounded toe (s=1.0)
  const heelRound = s < 0.12 ? Math.sqrt(Math.max(0.12, s / 0.12)) : 1.0;
  const toeRound = s > 0.74 ? Math.cos(((s - 0.74) / 0.26) * (Math.PI * 0.44)) : 1.0;

  const waistDip = Math.exp(-(((s - 0.4) / 0.14) ** 2)) * -0.0075;
  const forefootFlare = Math.exp(-(((s - 0.68) / 0.17) ** 2)) * 0.0095;

  const baseHalfW = (0.044 + s * 0.007 + waistDip + forefootFlare) * heelRound * toeRound;

  // Anatomical inward big-toe / medial arch curve + lateral forefoot outrigger shift
  // Remember in sneaker local coords (facing +Z): for Left shoe (side=+1), +X is lateral (outer), -X is medial (inner)!
  // Wait: in world coords, +Z is forward, +X is athlete's LEFT (outer side of left foot, inner side of right foot)!
  // Let's verify: Left foot is at world +X -> +X is LATERAL for Left foot (side = +1), -X is LATERAL for Right foot (side = -1)!
  const archInward = Math.exp(-(((s - 0.42) / 0.15) ** 2)) * (side * 0.0045);
  const outriggerShift = Math.exp(-(((s - 0.66) / 0.14) ** 2)) * (side * 0.0032);
  const bigToeBias = s > 0.72 ? -side * ((s - 0.72) / 0.28) * 0.004 : 0;

  return {
    centerX: archInward + outriggerShift + bigToeBias,
    halfWidth: Math.max(0.014, baseHalfW),
  };
}

/**
 * Builds a sculpted, anatomically lasted PG13 low-top signature NBA basketball sneaker
 * pivoted at the ankle joint with plantar rubber outsole flush at y = -ATHLETE_DIMS.footHeight.
 */
export function createSculptedProSneaker(
  isLeft: boolean,
  mats: ProSneakerMaterials
): { group: THREE.Group; disposables: Array<{ dispose: () => void }> } {
  const shoe = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const h = ATHLETE_DIMS.footHeight; // 0.095m
  const side = isLeft ? 1 : -1; // +X is lateral for left foot, -X is lateral for right foot

  const zBack = -0.074;
  const zFront = 0.228;
  const shoeLen = zFront - zBack; // 0.302m (NBA US size 13.5 / 14 proportion for 6'8" wing)

  // 1. Contoured Herringbone Rubber Traction Outsole (flush on court floor at y = -h)
  const outsoleGeo = new THREE.BoxGeometry(1, 0.015, shoeLen, 8, 2, 24);
  const oPos = outsoleGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < oPos.count; i++) {
    const nx = oPos.getX(i) * 2; // -1..1
    let y = oPos.getY(i); // -0.0075..+0.0075
    const zLocal = oPos.getZ(i); // -shoeLen/2 .. +shoeLen/2
    const s = THREE.MathUtils.clamp((zLocal + shoeLen * 0.5) / shoeLen, 0, 1);

    const { centerX, halfWidth } = sampleSneakerLast(s, side);
    const outriggerExtra =
      nx * side > 0 ? Math.exp(-(((s - 0.67) / 0.11) ** 2)) * 0.0055 : 0;
    const x = centerX + nx * (halfWidth + 0.003 + outriggerExtra);

    // Slight athletic toe-spring rocker at extreme tip (s > 0.88) while keeping stance planted flat!
    const toeRocker = s > 0.88 ? ((s - 0.88) / 0.12) ** 2 * 0.0055 : 0;
    if (y < 0) {
      y = -0.0075 + toeRocker;
    } else {
      y = 0.0075 + toeRocker * 1.15;
    }

    // Herringbone micro-serration along lateral/medial perimeter wall
    const wallSerration = Math.abs(nx) > 0.92 ? Math.sin(s * Math.PI * 38) * 0.0009 : 0;
    oPos.setXYZ(i, x + Math.sign(nx) * wallSerration, y, zBack + s * shoeLen);
  }
  outsoleGeo.computeVertexNormals();
  const outsole = new THREE.Mesh(outsoleGeo, mats.soleMat);
  outsole.position.y = -h + 0.0075;
  outsole.castShadow = true;
  outsole.receiveShadow = true;
  shoe.add(outsole);
  disposables.push(outsoleGeo);

  // 2. Sculpted Responsive Air-Zoom / Phylon Foam Midsole with Dynamic Lateral Wave
  const midsoleGeo = new THREE.BoxGeometry(1, 0.026, shoeLen * 0.99, 10, 4, 26);
  const mPos = midsoleGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < mPos.count; i++) {
    const nx = mPos.getX(i) * 2; // -1..1
    const ny = mPos.getY(i) / 0.013; // -1..1
    const zLocal = mPos.getZ(i);
    const s = THREE.MathUtils.clamp((zLocal + shoeLen * 0.495) / (shoeLen * 0.99), 0, 1);

    const { centerX, halfWidth } = sampleSneakerLast(s, side);
    // Midsole bevels slightly wider at base, narrower where it cradles the mesh upper
    const flare = ny < 0 ? 0.0035 : -0.0015;
    const outrigger =
      nx * side > 0 ? Math.exp(-(((s - 0.67) / 0.12) ** 2)) * 0.0045 * (1 - ny * 0.35) : 0;
    const x = centerX + nx * (halfWidth + flare + outrigger);

    // Dynamic sculpted midsole top line: thicker cushioned heel crash pad, sleek low-to-court forefoot
    const heelRise = (1 - THREE.MathUtils.smoothstep(s, 0.08, 0.58)) * 0.009;
    const lateralCageWave =
      nx * side > 0.5 ? Math.exp(-(((s - 0.48) / 0.13) ** 2)) * 0.0075 * Math.max(0, ny) : 0;
    const toeRocker = s > 0.88 ? ((s - 0.88) / 0.12) ** 2 * 0.0055 : 0;

    const yBottom = -h + 0.013 + toeRocker;
    const yTop = -h + 0.034 + heelRise + lateralCageWave + toeRocker * 0.85;
    const y = THREE.MathUtils.lerp(yBottom, yTop, (ny + 1) * 0.5);

    mPos.setXYZ(i, x, y, zBack + 0.0015 + s * shoeLen * 0.99);
  }
  midsoleGeo.computeVertexNormals();
  const midsole = new THREE.Mesh(midsoleGeo, mats.midsoleMat);
  midsole.castShadow = true;
  midsole.receiveShadow = true;
  shoe.add(midsole);
  disposables.push(midsoleGeo);

  // 3. Sculpted Engineered Jacquard Mesh Upper (Nano Banana `pro_sneaker_mesh_albedo` PBR!)
  // Smooth anatomical last shell from heel counter (s=0.03) through quarter, instep vamp, and sleek toebox (s=0.98)
  const upperLen = shoeLen * 0.95;
  const upperGeo = new THREE.BoxGeometry(1, 1, upperLen, 16, 10, 26);
  const uPos = upperGeo.attributes.position as THREE.BufferAttribute;
  const uUv = upperGeo.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < uPos.count; i++) {
    const nx = uPos.getX(i) * 2; // -1..1
    const ny = uPos.getY(i) * 2; // -1..1
    const zLocal = uPos.getZ(i);
    const s = THREE.MathUtils.clamp((zLocal + upperLen * 0.5) / upperLen, 0, 1);

    const { centerX, halfWidth } = sampleSneakerLast(0.03 + s * 0.95, side);

    // Anatomical dorsal foot profile height (ankle collar -> scooped Achilles/collar -> sloped instep -> sleek toebox)
    let topHeight: number;
    if (s < 0.34) {
      // Heel counter & low-top sculpted ankle collar with ergonomic lateral malleolus scoop
      const collarT = s / 0.34;
      const achillesTab = s < 0.1 ? (1 - s / 0.1) * 0.011 : 0;
      const ankleScoop = Math.sin(collarT * Math.PI) * -0.007;
      topHeight = 0.098 + achillesTab + ankleScoop;
    } else if (s < 0.76) {
      // Sloped athletic instep & midfoot throat
      const instepT = (s - 0.34) / 0.42;
      topHeight = THREE.MathUtils.lerp(0.094, 0.056, instepT ** 0.85);
    } else {
      // Sleek tapered low-profile basketball toebox
      const toeT = (s - 0.76) / 0.24;
      topHeight = THREE.MathUtils.lerp(0.056, 0.028, toeT ** 1.35);
    }

    const baseHeight = 0.027 + (1 - s) * 0.008;
    const tY = (ny + 1) * 0.5; // 0 = sole join, 1 = dorsal ridge

    // Smooth dome cross-section across the foot dorsum; ankle narrows naturally above midsole
    const upperTaper = 1 - tY * (s < 0.38 ? 0.22 : 0.14);
    const domeProfile = ny > 0 ? Math.sqrt(Math.max(0.08, 1 - 0.65 * nx * nx)) : 1.0;
    const yRel = THREE.MathUtils.lerp(baseHeight, baseHeight + (topHeight - baseHeight) * domeProfile, tY);

    const x = centerX + nx * halfWidth * upperTaper * (ny > 0.7 ? 0.92 : 1.0);
    const z = zBack + 0.008 + s * upperLen;

    uPos.setXYZ(i, x, -h + yRel, z);
    uUv.setXY(i, (nx + 1) * 0.5 + s * 0.5, tY * 0.65 + s * 0.35);
  }
  upperGeo.computeVertexNormals();
  const upperMesh = new THREE.Mesh(upperGeo, mats.upperMeshMat);
  upperMesh.castShadow = true;
  upperMesh.receiveShadow = true;
  shoe.add(upperMesh);
  disposables.push(upperGeo);

  // 4. Plush Padded Anatomical Ankle Collar Lining & Sculpted Tongue
  const collarGeo = new THREE.CylinderGeometry(0.044, 0.049, 0.052, 22);
  collarGeo.scale(0.95, 1, 1.14);
  const collar = new THREE.Mesh(collarGeo, mats.collarMat);
  collar.position.set(0, -h + 0.092, -0.006);
  collar.rotation.x = 0.12;
  collar.castShadow = true;
  shoe.add(collar);

  const tongueGeo = new THREE.BoxGeometry(0.054, 0.014, 0.086, 6, 2, 8);
  const tPos = tongueGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const tx = tPos.getX(i);
    const ty = tPos.getY(i);
    const tz = tPos.getZ(i);
    const arch = Math.max(0, 1 - (tx / 0.028) ** 2) * 0.0045;
    tPos.setXYZ(i, tx, ty + arch, tz);
  }
  tongueGeo.computeVertexNormals();
  const tongue = new THREE.Mesh(tongueGeo, mats.collarMat);
  tongue.position.set(0, -h + 0.086, 0.048);
  tongue.rotation.x = 0.44;
  tongue.castShadow = true;
  shoe.add(tongue);

  // Signature crimson PG13 woven tongue pull-tab loop
  const pullTabGeo = new THREE.BoxGeometry(0.018, 0.006, 0.022);
  const pullTab = new THREE.Mesh(pullTabGeo, mats.accentMat);
  pullTab.position.set(0, -h + 0.107, 0.016);
  pullTab.rotation.x = 0.36;
  shoe.add(pullTab);

  // 5. Four Flat Athletic Cross-Laces + Signature PG Forefoot Lockdown Strap
  const laceGeo = new THREE.BoxGeometry(0.056, 0.0045, 0.0085);
  for (let l = 0; l < 4; l++) {
    const t = l / 3;
    const lace = new THREE.Mesh(laceGeo, mats.upperMeshMat);
    lace.position.set(
      0,
      -h + THREE.MathUtils.lerp(0.089, 0.068, t),
      THREE.MathUtils.lerp(0.032, 0.092, t)
    );
    lace.rotation.set(0.42, (l % 2 === 0 ? 1 : -1) * 0.14, 0);
    shoe.add(lace);
  }

  // Diagonal midfoot-forefoot lockdown strap (signature PG series silhouette cue!)
  const strapGeo = new THREE.BoxGeometry(0.096, 0.007, 0.028, 10, 1, 2);
  const stPos = strapGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < stPos.count; i++) {
    const sx = stPos.getX(i);
    const sy = stPos.getY(i);
    const sz = stPos.getZ(i);
    // Curve strap cleanly over the instep dome
    const domeDrop = -((sx / 0.048) ** 2) * 0.017;
    stPos.setXYZ(i, sx, sy + domeDrop, sz);
  }
  strapGeo.computeVertexNormals();
  const strap = new THREE.Mesh(strapGeo, mats.strapMat);
  strap.position.set(side * 0.002, -h + 0.069, 0.105);
  strap.rotation.set(0.34, side * 0.18, 0);
  strap.castShadow = true;
  shoe.add(strap);

  // 6. Crimson TPU Heel Counter Clip, Lateral Forefoot Zoom Pod & Signature Lateral Swoosh/Wing
  const heelClipGeo = new THREE.CylinderGeometry(0.0465, 0.0485, 0.028, 20, 1, true, Math.PI * 0.58, Math.PI * 0.84);
  const heelClip = new THREE.Mesh(heelClipGeo, mats.accentMat);
  heelClip.position.set(0, -h + 0.044, -0.025);
  shoe.add(heelClip);

  // Forefoot lateral Zoom Air crimson accent pod recessed into outrigger midsole
  const zoomPodGeo = new THREE.BoxGeometry(0.008, 0.012, 0.066);
  const zoomPod = new THREE.Mesh(zoomPodGeo, mats.accentMat);
  zoomPod.position.set(side * 0.053, -h + 0.023, 0.124);
  zoomPod.rotation.y = side * 0.06;
  shoe.add(zoomPod);

  // Sleek sculpted metallic-crimson lateral signature wing check along outer quarter panel
  const wingGeo = new THREE.BoxGeometry(0.006, 0.015, 0.094, 1, 3, 10);
  const wPos = wingGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < wPos.count; i++) {
    const wx = wPos.getX(i);
    let wy = wPos.getY(i);
    const wz = wPos.getZ(i);
    const t = (wz + 0.047) / 0.094; // 0 = rear tail, 1 = front check hook
    // Sweep upward slightly toward rear tail, taper sleekly
    const taper = 0.35 + 0.65 * Math.sin(Math.pow(t, 0.65) * Math.PI);
    const sweepY = (1 - t) ** 1.6 * 0.016 - Math.sin(t * Math.PI) * 0.004;
    wy = wy * taper + sweepY;
    wPos.setXYZ(i, wx, wy, wz);
  }
  wingGeo.computeVertexNormals();
  const lateralWing = new THREE.Mesh(wingGeo, mats.accentMat);
  lateralWing.position.set(side * 0.047, -h + 0.056, 0.026);
  lateralWing.rotation.y = side * 0.05;
  shoe.add(lateralWing);

  disposables.push(
    collarGeo,
    tongueGeo,
    pullTabGeo,
    laceGeo,
    strapGeo,
    heelClipGeo,
    zoomPodGeo,
    wingGeo
  );

  return { group: shoe, disposables };
}

// ============================================================================
// Continuous GPU-Skinned 2-Bone Anatomical Legs & Arms (Zero Ball-Joint Seams)
// ============================================================================

export interface SkinnedLimbRig {
  group: THREE.Group;
  proximalBone: THREE.Bone;
  distalBone: THREE.Bone;
  skeleton: THREE.Skeleton;
  primaryMesh: THREE.SkinnedMesh;
  disposables: Array<{ dispose: () => void }>;
}

const _skQ0 = new THREE.Quaternion();
const _skQ1 = new THREE.Quaternion();
const _skQRel = new THREE.Quaternion();
const _skP0 = new THREE.Vector3();
const _skP1 = new THREE.Vector3();
const _skP2 = new THREE.Vector3();

function computeSegmentQuaternion(
  start: Vec3,
  end: Vec3,
  anteriorHint: Vec3,
  outQuat: THREE.Quaternion
): number {
  _segA.set(start.x, start.y, start.z);
  _segB.set(end.x, end.y, end.z);
  _axisY.subVectors(_segB, _segA);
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
  _basisMat.makeBasis(_axisX, _axisY, _axisZ);
  outQuat.setFromRotationMatrix(_basisMat);
  return len;
}

/**
 * Updates a 2-bone continuous GPU-skinned limb (hip->knee->ankle or shoulder->elbow->wrist)
 * so proximal and distal bones match exact IK endpoints with twist-free anatomical alignment.
 */
export function updateSkinnedLimb(
  rig: SkinnedLimbRig,
  joint0: Vec3,
  joint1: Vec3,
  joint2: Vec3,
  anteriorHint0: Vec3,
  anteriorHint1: Vec3 = anteriorHint0
): void {
  const len0 = computeSegmentQuaternion(joint0, joint1, anteriorHint0, _skQ0);
  computeSegmentQuaternion(joint1, joint2, anteriorHint1, _skQ1);

  _skP0.set(joint0.x, joint0.y, joint0.z);
  _skP1.set(joint1.x, joint1.y, joint1.z);
  _skP2.set(joint2.x, joint2.y, joint2.z);

  rig.proximalBone.position.copy(_skP0);
  rig.proximalBone.quaternion.copy(_skQ0);

  // Child distalBone sits along proximalBone's local +Y at exact IK length len0, with relative bend rotation
  rig.distalBone.position.set(0, len0, 0);
  _skQRel.copy(_skQ0).invert().multiply(_skQ1);
  rig.distalBone.quaternion.copy(_skQRel);
}

/**
 * Builds ONE seamless continuous sculpted leg BufferGeometry spanning hip (y=0) through knee (y=L1)
 * to ankle (y=L1+L2) with smooth dual-bone GPU skinning weights across the patella/popliteal knee zone.
 */
function createContinuousLegGeometry(
  isLeft: boolean,
  thicknessOffset: number
): THREE.BufferGeometry {
  const L1 = ATHLETE_DIMS.thighLength; // 0.475m
  const L2 = ATHLETE_DIMS.shinLength; // 0.465m
  const totalLen = L1 + L2;
  const sideSign = isLeft ? -1 : 1;

  const thighProfile: ReadonlyArray<[number, number]> = [
    [0.09, 0.0],
    [0.092, 0.24],
    [0.085, 0.48],
    [0.073, 0.72],
    [0.059, 0.89],
    [0.0525, 1.0],
  ];
  const shinProfile: ReadonlyArray<[number, number]> = [
    [0.0525, 0.0],
    [0.0565, 0.24],
    [0.0525, 0.44],
    [0.043, 0.66],
    [0.0345, 0.86],
    [0.0365, 0.95],
    [0.0345, 1.0],
  ];

  // Open-ended tube with dense vertical rings across hip -> quads -> patella -> calves -> Achilles -> ankle
  const geo = new THREE.CylinderGeometry(1, 1, totalLen, 32, 60, false);
  geo.translate(0, totalLen * 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const skinIndices = new Uint16Array(pos.count * 4);
  const skinWeights = new Float32Array(pos.count * 4);

  const kneeHalfBlend = 0.068;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const y = pos.getY(i); // 0..totalLen
    const uz = pos.getZ(i);

    const wDistal = THREE.MathUtils.smoothstep(y, L1 - kneeHalfBlend, L1 + kneeHalfBlend);
    const wProximal = 1 - wDistal;
    skinIndices[i * 4] = 0;
    skinIndices[i * 4 + 1] = 1;
    skinWeights[i * 4] = wProximal;
    skinWeights[i * 4 + 1] = wDistal;

    // Continuous limb V coordinate (0 at hip, 0.5 at knee, 1.0 at ankle)
    uv.setY(i, y / totalLen);

    const rad = Math.hypot(ux, uz);
    if (rad < 1e-5) {
      pos.setXYZ(i, 0, y, 0);
      continue;
    }

    const nx = ux / rad;
    const nz = uz / rad; // +1 = anterior (quads, patella, tibial crest), -1 = posterior (hamstrings, calves, Achilles)
    const lat = nx * sideSign;
    const med = -lat;

    const uThigh = THREE.MathUtils.clamp(y / L1, 0, 1);
    const uShin = THREE.MathUtils.clamp((y - L1) / L2, 0, 1);

    let r =
      (y <= L1
        ? evalSmoothProfile(thighProfile, uThigh)
        : evalSmoothProfile(shinProfile, uShin)) + thicknessOffset;

    // --- Thigh musculature (fades cleanly into knee) ---
    const thighMask = 1 - THREE.MathUtils.smoothstep(y, L1 * 0.86, L1 * 1.04);
    if (thighMask > 0.001) {
      const rectus =
        Math.max(0, nz) ** 1.5 * Math.exp(-(((uThigh - 0.38) / 0.28) ** 2)) * 0.0085;
      const vastusLat =
        Math.max(0, lat * 0.82 + nz * 0.45) ** 1.6 *
        Math.exp(-(((uThigh - 0.46) / 0.27) ** 2)) *
        0.0078;
      const itGroove =
        Math.exp(-(((lat - 0.95) / 0.18) ** 2)) *
        Math.exp(-(((nz + 0.08) / 0.25) ** 2)) *
        Math.sin(THREE.MathUtils.clamp((uThigh - 0.15) / 0.75, 0, 1) * Math.PI) *
        -0.0022;
      const vmo =
        Math.max(0, med * 0.74 + nz * 0.67) ** 2.1 *
        Math.exp(-(((uThigh - 0.77) / 0.13) ** 2)) *
        0.0092;
      const adductor =
        Math.max(0, med * 0.88 - nz * 0.2) ** 1.6 *
        Math.exp(-(((uThigh - 0.28) / 0.22) ** 2)) *
        0.0055;
      const hamstring =
        Math.max(0, -nz) ** 1.4 * Math.exp(-(((uThigh - 0.44) / 0.28) ** 2)) * 0.0072;
      r += (rectus + vastusLat + itGroove + vmo + adductor + hamstring) * thighMask;
    }

    // --- Seamless Continuous Knee / Patella & Popliteal Crease Zone (centered at y = L1) ---
    const dyKnee = y - L1;
    const kneeZone = Math.exp(-((dyKnee / 0.06) ** 2));
    if (kneeZone > 0.002) {
      // Anterior shield-shaped Patella kneecap (slightly superior to joint line) + inferior Patellar tendon
      const patella =
        Math.max(0, nz) ** 2.0 *
        Math.exp(-((nx / 0.45) ** 2)) *
        Math.exp(-(((dyKnee + 0.012) / 0.032) ** 2)) *
        0.0075;
      const patellarTendon =
        Math.max(0, nz) ** 2.2 *
        Math.exp(-((nx / 0.25) ** 2)) *
        Math.exp(-(((dyKnee - 0.034) / 0.028) ** 2)) *
        0.0046;
      // Subtle medial/lateral femoral epicondyle bony flare
      const condyle = Math.abs(nx) ** 2.0 * kneeZone * 0.0038;
      // Posterior popliteal fossa crease behind knee so bent knee folds naturally
      const popliteal =
        Math.max(0, -nz - 0.25) * Math.exp(-((dyKnee / 0.044) ** 2)) * -0.0068;
      r += patella + patellarTendon + condyle + popliteal;
    }

    // --- Lower leg / calf / tibial crest / Achilles / malleoli (emerges smoothly below knee) ---
    const shinMask = THREE.MathUtils.smoothstep(y, L1 * 0.96, L1 + 0.05);
    if (shinMask > 0.001) {
      const tibialCrest =
        (Math.exp(-(((nx + sideSign * 0.08) / 0.26) ** 2)) * Math.max(0, nz)) ** 1.4 *
        Math.sin(THREE.MathUtils.clamp((uShin - 0.02) / 0.88, 0, 1) * Math.PI) *
        0.0052;
      const tibAnterior =
        Math.max(0, lat * 0.65 + nz * 0.65) ** 1.8 *
        Math.exp(-(((uShin - 0.34) / 0.22) ** 2)) *
        0.0054;
      const medGastroc =
        Math.max(0, -nz * 0.78 + med * 0.52) ** 1.9 *
        Math.exp(-(((uShin - 0.31) / 0.165) ** 2)) *
        0.0145;
      const latGastroc =
        Math.max(0, -nz * 0.78 + lat * 0.52) ** 1.9 *
        Math.exp(-(((uShin - 0.26) / 0.145) ** 2)) *
        0.0118;
      const calfCleft =
        Math.exp(-((nx / 0.2) ** 2)) *
        Math.max(0, -nz - 0.65) *
        Math.exp(-(((uShin - 0.32) / 0.13) ** 2)) *
        -0.0032;

      const achillesEnv = THREE.MathUtils.smoothstep(uShin, 0.54, 0.76);
      const retroHollow =
        achillesEnv *
        Math.exp(-(((nz + 0.48) / 0.32) ** 2)) *
        Math.abs(nx) *
        -0.0048;
      const achillesCord =
        achillesEnv *
        Math.exp(-((nx / 0.26) ** 2)) *
        Math.max(0, -nz - 0.55) *
        0.0085;

      const medMalleolus =
        Math.max(0, med - 0.45) ** 1.5 *
        Math.exp(-(((nz - 0.08) / 0.45) ** 2)) *
        Math.exp(-(((uShin - 0.93) / 0.042) ** 2)) *
        0.0085;
      const latMalleolus =
        Math.max(0, lat - 0.45) ** 1.5 *
        Math.exp(-(((nz + 0.12) / 0.45) ** 2)) *
        Math.exp(-(((uShin - 0.962) / 0.04) ** 2)) *
        0.0082;

      r +=
        (tibialCrest +
          tibAnterior +
          medGastroc +
          latGastroc +
          calfCleft +
          retroHollow +
          achillesCord +
          medMalleolus +
          latMalleolus) *
        shinMask;
    }

    pos.setXYZ(i, nx * r, y, nz * r);
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a seamless 2-bone GPU-skinned NBA leg (hip->knee->ankle) with zero knee joint seam,
 * plus attached basketball shorts trunk (on proximalBone) and contoured ribbed crew sock (on distalBone).
 */
export function createContinuousSkinnedLeg(
  isLeft: boolean,
  legMat: THREE.Material,
  shortsMat: THREE.Material,
  sockMat: THREE.Material,
  thicknessOffset = 0
): SkinnedLimbRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const group = new THREE.Group();

  const proximalBone = new THREE.Bone();
  const distalBone = new THREE.Bone();
  distalBone.position.set(0, ATHLETE_DIMS.thighLength, 0);
  proximalBone.add(distalBone);

  const skeleton = new THREE.Skeleton([proximalBone, distalBone]);
  const legGeo = createContinuousLegGeometry(isLeft, thicknessOffset);
  const legMesh = new THREE.SkinnedMesh(legGeo, legMat);
  legMesh.add(proximalBone);
  legMesh.bind(skeleton);
  legMesh.frustumCulled = false;
  legMesh.castShadow = true;
  legMesh.receiveShadow = true;
  group.add(legMesh);

  // Flowing NBA mesh basketball shorts leg trunk attached directly to proximalBone (scaled to thighLength)
  const shortsProfile: Array<[number, number]> = [
    [0.095, -0.025],
    [0.104, 0.068],
    [0.11, 0.16],
    [0.114, 0.245],
    [0.117, 0.308],
  ];
  const shortsPts = shortsProfile.map(([r, y]) => new THREE.Vector2(r, y));
  const shortsGeo = new THREE.LatheGeometry(shortsPts, 28);
  shortsGeo.computeVertexNormals();
  // Rotate +-PI/2 so Lathe phi=0 (u=0 red/white stripe) aligns cleanly with outer lateral thigh flank
  shortsGeo.rotateY(isLeft ? -Math.PI / 2 : Math.PI / 2);
  const shortsMesh = new THREE.Mesh(shortsGeo, shortsMat);
  shortsMesh.castShadow = true;
  proximalBone.add(shortsMesh);

  // Contoured NBA ribbed crew sock attached directly to distalBone (scaled to shinLength)
  const sockGeo = createSculptedCrewSockGeometry(isLeft);
  sockGeo.scale(1, ATHLETE_DIMS.shinLength, 1);
  const sockMesh = new THREE.Mesh(sockGeo, sockMat);
  sockMesh.castShadow = true;
  distalBone.add(sockMesh);

  disposables.push(legGeo, shortsGeo, sockGeo);

  return {
    group,
    proximalBone,
    distalBone,
    skeleton,
    primaryMesh: legMesh,
    disposables,
  };
}

/**
 * Builds ONE seamless continuous sculpted arm BufferGeometry with fused rounded deltoid cap
 * (y = -0.056m .. shoulder 0 -> biceps/triceps -> elbow/olecranon L1 -> forearm -> oval wrist L1+L2).
 */
function createContinuousArmGeometry(
  isLeft: boolean,
  thicknessOffset: number,
  yMin: number,
  yMaxOverride: number | null,
  includeDeltoidCap: boolean
): THREE.BufferGeometry {
  const L1 = ATHLETE_DIMS.upperArmLength; // 0.345m
  const L2 = ATHLETE_DIMS.forearmLength; // 0.305m
  const totalLimbLen = L1 + L2;
  const yMax = yMaxOverride ?? totalLimbLen;
  const spanLen = yMax - yMin;
  const sideSign = isLeft ? -1 : 1;

  const upperProfile: ReadonlyArray<[number, number]> = [
    [0.056, 0.0],
    [0.057, 0.18],
    [0.051, 0.44],
    [0.045, 0.72],
    [0.039, 0.94],
    [0.0375, 1.0],
  ];
  const forearmProfile: ReadonlyArray<[number, number]> = [
    [0.0375, 0.0],
    [0.043, 0.22],
    [0.0385, 0.48],
    [0.0305, 0.76],
    [0.0265, 0.94],
    [0.026, 1.0],
  ];

  const geo = new THREE.CylinderGeometry(1, 1, spanLen, 28, 52, false);
  geo.translate(0, yMin + spanLen * 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const skinIndices = new Uint16Array(pos.count * 4);
  const skinWeights = new Float32Array(pos.count * 4);

  const elbowHalfBlend = 0.046;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const y = pos.getY(i);
    const uz = pos.getZ(i);

    const wDistal = THREE.MathUtils.smoothstep(y, L1 - elbowHalfBlend, L1 + elbowHalfBlend);
    const wProximal = 1 - wDistal;
    skinIndices[i * 4] = 0;
    skinIndices[i * 4 + 1] = 1;
    skinWeights[i * 4] = wProximal;
    skinWeights[i * 4 + 1] = wDistal;

    // Global limb V coordinate (0 at shoulder, 0.53 at elbow, 1.0 at wrist) so skin & sleeve share identical deformation
    uv.setY(i, THREE.MathUtils.clamp(y / totalLimbLen, 0, 1));

    const rad = Math.hypot(ux, uz);
    if (rad < 1e-5) {
      pos.setXYZ(i, 0, y, 0);
      continue;
    }

    const nx = ux / rad;
    const nz = uz / rad; // +1 = anterior biceps/flexors, -1 = posterior triceps/olecranon
    const lat = nx * sideSign;

    const uUpper = THREE.MathUtils.clamp(y / L1, 0, 1);
    const uFore = THREE.MathUtils.clamp((y - L1) / L2, 0, 1);

    let r: number;
    if (includeDeltoidCap && y < 0) {
      // Smooth anatomical hemispherical deltoid shoulder dome capping y in [yMin .. 0]
      const capT = THREE.MathUtils.clamp((y - yMin) / Math.max(1e-4, -yMin), 0, 1);
      const dome = Math.sqrt(Math.max(0.02, 1 - (1 - capT) * (1 - capT)));
      r = (0.056 + thicknessOffset) * dome;
    } else {
      r =
        (y <= L1
          ? evalSmoothProfile(upperProfile, uUpper)
          : evalSmoothProfile(forearmProfile, uFore)) + thicknessOffset;
    }

    // Upper-arm deltoid sweep, biceps peak & triceps horseshoe
    const upperMask =
      THREE.MathUtils.smoothstep(y, -0.04, 0.02) *
      (1 - THREE.MathUtils.smoothstep(y, L1 * 0.85, L1 * 1.04));
    if (upperMask > 0.001) {
      const deltoidCap =
        Math.max(0, lat * 0.85 + 0.15) ** 1.3 *
        Math.exp(-(((uUpper - 0.08) / 0.18) ** 2)) *
        0.0068;
      const biceps =
        Math.max(0, nz) ** 1.7 * Math.exp(-(((uUpper - 0.5) / 0.22) ** 2)) * 0.0062;
      const triceps =
        Math.max(0, -nz) ** 1.5 * Math.exp(-(((uUpper - 0.35) / 0.22) ** 2)) * 0.0056;
      r += (deltoidCap + biceps + triceps) * upperMask;
    }

    // Continuous elbow / bony olecranon tip (-Z) & cubital flexion hollow (+Z)
    const dyElbow = y - L1;
    const elbowZone = Math.exp(-((dyElbow / 0.036) ** 2));
    if (elbowZone > 0.002) {
      const olecranon = Math.max(0, -nz - 0.35) * elbowZone * 0.0052;
      const cubitalHollow = Math.max(0, nz - 0.35) * elbowZone * -0.0038;
      r += olecranon + cubitalHollow;
    }

    // Forearm brachioradialis, flexors & wrist taper
    const foreMask = THREE.MathUtils.smoothstep(y, L1 * 0.96, L1 + 0.04);
    if (foreMask > 0.001) {
      const brachioradialis =
        Math.max(0, nz * 0.72 + lat * 0.55) ** 1.7 *
        Math.exp(-(((uFore - 0.26) / 0.18) ** 2)) *
        0.0054;
      const flexors =
        Math.max(0, nz * 0.78 - lat * 0.45) ** 1.6 *
        Math.exp(-(((uFore - 0.3) / 0.2) ** 2)) *
        0.0042;
      r += (brachioradialis + flexors) * foreMask;
    }

    // Smooth oval radioulnar wrist cross-section bridging cleanly into carpal hand heel
    const wristOval = THREE.MathUtils.smoothstep(uFore, 0.65, 1.0) * foreMask;
    const scaleX = 1 + wristOval * 0.12;
    const scaleZ = 1 - wristOval * 0.14;

    pos.setXYZ(i, nx * r * scaleX, y, nz * r * scaleZ);
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a seamless 2-bone GPU-skinned NBA arm (deltoid->biceps->elbow->forearm->wrist)
 * with zero shoulder or elbow ball-joint seams. On the left arm, binds a seamless continuous
 * Nano Banana compression shooting sleeve onto the exact same Skeleton.
 */
export function createContinuousSkinnedArm(
  isLeft: boolean,
  skinMat: THREE.Material,
  sleeveMat: THREE.Material | null,
  wristBandMat: THREE.Material | null
): SkinnedLimbRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const group = new THREE.Group();

  const proximalBone = new THREE.Bone();
  const distalBone = new THREE.Bone();
  distalBone.position.set(0, ATHLETE_DIMS.upperArmLength, 0);
  proximalBone.add(distalBone);

  const skeleton = new THREE.Skeleton([proximalBone, distalBone]);
  // On left arm with compression sleeve, tuck bare deltoid skin cleanly inside the sleeve top cuff (0.26*L1) so skin & sleeve can NEVER z-fight!
  const skinYMax = isLeft && sleeveMat ? ATHLETE_DIMS.upperArmLength * 0.26 : null;
  const armGeo = createContinuousArmGeometry(isLeft, 0, -0.056, skinYMax, true);
  const armMesh = new THREE.SkinnedMesh(armGeo, skinMat);
  armMesh.add(proximalBone);
  armMesh.bind(skeleton);
  armMesh.frustumCulled = false;
  armMesh.castShadow = true;
  armMesh.receiveShadow = true;
  group.add(armMesh);
  disposables.push(armGeo);

  // Seamless continuous left-arm Dri-FIT compression shooting sleeve bound to the exact same skeleton
  if (isLeft && sleeveMat) {
    const sleeveGeo = createContinuousArmGeometry(
      true,
      0.0022,
      ATHLETE_DIMS.upperArmLength * 0.21,
      null,
      false
    );
    const sleeveMesh = new THREE.SkinnedMesh(sleeveGeo, sleeveMat);
    sleeveMesh.bind(skeleton);
    sleeveMesh.frustumCulled = false;
    sleeveMesh.castShadow = true;
    sleeveMesh.receiveShadow = true;
    group.add(sleeveMesh);
    disposables.push(sleeveGeo);
  }

  // Ribbed terry athletic wristband on bare right wrist
  if (!isLeft && wristBandMat) {
    const bandGeo = new THREE.CylinderGeometry(0.032, 0.034, 0.048, 22);
    bandGeo.scale(1.1, 1, 0.88);
    const bandMesh = new THREE.Mesh(bandGeo, wristBandMat);
    bandMesh.position.set(0, ATHLETE_DIMS.forearmLength * 0.86, 0);
    bandMesh.castShadow = true;
    distalBone.add(bandMesh);
    disposables.push(bandGeo);
  }

  return {
    group,
    proximalBone,
    distalBone,
    skeleton,
    primaryMesh: armMesh,
    disposables,
  };
}

