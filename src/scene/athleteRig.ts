import * as THREE from 'three';
import {
  ATHLETE_DIMS,
  BALL_RADIUS,
  DribblePose,
  StancePreset,
  sampleBallTrajectory,
} from '../engine/biomechanics';
import { Vec3, vec3 } from '../engine/kinematics';
import { SoftBodySnapshot } from '../engine/softbody';
import {
  createBasketballTextures,
  createCompressionKnitTextures,
  createFingernailTextures,
  createJerseyTextures,
  createProHandAtlasTextures,
  createProLimbSkinTextures,
  createRealisticPGFaceTextures,
  createShortsTextures,
  createShortsWaistTextures,
  createSneakerMeshTextures,
  createSockKnitTextures,
} from './textures';
import { createSoftBodyMaterial } from './softBodyMaterials';
import { createArticulatedProHand, updateArticulatedHand } from './anatomicalHands';
import {
  createContinuousSkinnedArm,
  createContinuousSkinnedLeg,
  createSculptedProSneaker,
  updateSkinnedLimb,
} from './anatomicalLegsAndGear';

/**
 * Helper to build smooth tapered LatheGeometry centered along +Y from 0..1.
 */
function createTaperedLimbGeometry(
  profile: Array<[number, number]>,
  radialSegments = 26
): THREE.LatheGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Photogrammetry-proportioned athletic male head BufferGeometry sculpted to align directly
 * with our front-projected Paul George face albedo (brow ridge, balanced nasal bridge/tip,
 * cheekbones, athletic squared jaw & chin).
 */
function createSculptedPGHeadGeometry(radius: number): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(radius, 40, 32);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / radius;
    const ny = y / radius;
    const nz = z / radius;

    x *= 0.91;
    y *= 1.06;
    z *= 0.99;

    if (ny > 0.35) {
      const upper = (ny - 0.35) / 0.65;
      x *= 1 - 0.06 * upper * upper;
    }

    if (nz > 0.35 && ny > 0.04 && ny < 0.28) {
      const browEnv =
        Math.sin(((ny - 0.04) / 0.24) * Math.PI) * Math.max(0, 1 - Math.abs(nx) * 1.4);
      z += radius * 0.038 * browEnv;
    }

    // Balanced anatomical nose bridge & tip (clean realistic side silhouette)
    if (nz > 0.5 && Math.abs(nx) < 0.23 && ny > -0.21 && ny < 0.14) {
      const noseX = Math.cos((Math.abs(nx) / 0.23) * (Math.PI * 0.5));
      const noseY = Math.sin(((ny + 0.21) / 0.35) * Math.PI);
      const tipBoost = ny < -0.02 ? 1.15 : 0.85;
      z += radius * 0.092 * noseX * noseX * noseY * tipBoost;
    }

    if (ny < 0.05) {
      const lower = Math.min(1, (-ny + 0.05) / 1.05);
      const jawTaper = 1.0 - 0.28 * Math.pow(lower, 1.85);
      x *= jawTaper;
      if (nz > 0.1) {
        const chinFocus = Math.max(0, 1 - Math.abs(nx) * 1.35);
        z += radius * 0.095 * Math.sin(lower * Math.PI) * nz * (0.45 + 0.55 * chinFocus);
        y -= radius * 0.068 * lower * lower * nz;
      }
      if (nz < 0 && lower > 0.5) {
        z *= 1 - 0.14 * (lower - 0.5);
      }
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

// Pre-allocated zero-GC scratch vectors and quaternions
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _spinAxis = new THREE.Vector3();

function orientSymmetricSegment(mesh: THREE.Object3D, start: Vec3, end: Vec3) {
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

function computeLegAnteriorHint(hip: Vec3, knee: Vec3, ankle: Vec3, footYaw: number): Vec3 {
  const midX = (hip.x + ankle.x) * 0.5;
  const midY = (hip.y + ankle.y) * 0.5;
  const midZ = (hip.z + ankle.z) * 0.5;
  return vec3(
    Math.sin(footYaw) + (knee.x - midX) * 1.8,
    (knee.y - midY) * 0.4,
    Math.cos(footYaw) + (knee.z - midZ) * 1.8
  );
}

function computeUpperArmAnteriorHint(shoulder: Vec3, elbow: Vec3, wrist: Vec3): Vec3 {
  return vec3(
    wrist.x - elbow.x + (shoulder.x < 0 ? 0.08 : -0.08),
    wrist.y - elbow.y + 0.06,
    wrist.z - elbow.z + 0.22
  );
}

function computeForearmAnteriorHint(shoulder: Vec3, elbow: Vec3, wrist: Vec3): Vec3 {
  return vec3(
    shoulder.x - elbow.x + (wrist.x - elbow.x) * 0.15,
    shoulder.y - elbow.y + 0.12,
    shoulder.z - elbow.z + 0.24
  );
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
 * Nano Banana photogrammetry PBR textures (matte-satin skin, seamless GPU-skinned legs/arms/fingers,
 * dorsal/palmar hand atlas, 3D clearcoat keratin fingernails, matte micro-ribbed compression knit,
 * ribbed varsity crew socks, sculpted PG13 jacquard-mesh sneakers, #13 jersey/shorts, and pebbled ball).
 */
export function createAthleteRig(maxAnisotropy: number): AthleteRigHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Nano Banana Photogrammetry PBR Texture Sets (Calibrated Matte-Satin Skin & Matte Knit Fabrics)
  const faceTex = createRealisticPGFaceTextures(maxAnisotropy);
  const limbSkinTex = createProLimbSkinTextures(maxAnisotropy);
  const handAtlasTex = createProHandAtlasTextures(maxAnisotropy);
  const nailTex = createFingernailTextures(maxAnisotropy);
  const compressionTex = createCompressionKnitTextures(maxAnisotropy);
  const sockTex = createSockKnitTextures(maxAnisotropy, true);
  const wristBandTex = createSockKnitTextures(maxAnisotropy, false);
  const sneakerMeshTex = createSneakerMeshTextures(maxAnisotropy);
  const jerseyTex = createJerseyTextures(maxAnisotropy);
  const shortsLegTex = createShortsTextures(maxAnisotropy);
  const shortsWaistTex = createShortsWaistTextures(maxAnisotropy);

  const faceSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: faceTex.map,
      bumpMap: faceTex.bumpMap,
      bumpScale: 0.0014,
      roughnessMap: faceTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.42,
    }),
    'skin',
    { rimColor: new THREE.Color(0xffe4cc), rimStrength: 0.045, sssStrength: 0.055 }
  );

  // Non-skinned matte-satin skin material for neck, ears, and shoulder trapezius bridge
  const neckSkinMat = new THREE.MeshStandardMaterial({
    map: limbSkinTex.map,
    bumpMap: limbSkinTex.bumpMap,
    bumpScale: 0.0018,
    roughnessMap: limbSkinTex.roughnessMap,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.42,
  });

  // Seamless GPU-skinned matte-satin skin materials for arms and bare left leg
  const skinRightArmSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: limbSkinTex.map,
      bumpMap: limbSkinTex.bumpMap,
      bumpScale: 0.0019,
      roughnessMap: limbSkinTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.42,
    }),
    'skinnedLimb',
    { rimColor: new THREE.Color(0xffe4cc), rimStrength: 0.05, sssStrength: 0.06 }
  );

  const skinLeftArmSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: limbSkinTex.map,
      bumpMap: limbSkinTex.bumpMap,
      bumpScale: 0.0019,
      roughnessMap: limbSkinTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.42,
    }),
    'skinnedLimb',
    { rimColor: new THREE.Color(0xffe4cc), rimStrength: 0.05, sssStrength: 0.06 }
  );

  const skinLeftLegSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: limbSkinTex.map,
      bumpMap: limbSkinTex.bumpMap,
      bumpScale: 0.0022,
      roughnessMap: limbSkinTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.42,
    }),
    'skinnedLimb',
    { rimColor: new THREE.Color(0xffe4cc), rimStrength: 0.05, sssStrength: 0.06 }
  );

  // Dorsal + Palmar Nano Banana Hand Skin PBR Material (natural matte-satin human skin, zero plastic glare)
  const handSkinMat = new THREE.MeshStandardMaterial({
    map: handAtlasTex.map,
    bumpMap: handAtlasTex.bumpMap,
    bumpScale: 0.0022,
    roughnessMap: handAtlasTex.roughnessMap,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.42,
  });

  const fingernailMat = new THREE.MeshPhysicalMaterial({
    map: nailTex.map,
    bumpMap: nailTex.bumpMap,
    bumpScale: 0.0006,
    color: 0xffffff,
    roughness: 0.28,
    metalness: 0.0,
    clearcoat: 0.42,
    clearcoatRoughness: 0.2,
    envMapIntensity: 0.65,
  });

  const fadeHairMat = new THREE.MeshStandardMaterial({
    color: 0x151313,
    bumpMap: faceTex.bumpMap,
    bumpScale: 0.0016,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.25,
  });

  const jerseySb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: jerseyTex.map,
      bumpMap: jerseyTex.bumpMap,
      bumpScale: 0.0026,
      roughnessMap: jerseyTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.45,
    }),
    'cloth',
    { rimColor: new THREE.Color(0xc7dcff), rimStrength: 0.08, clothInvertV: false }
  );

  // Clean unstriped navy mesh for pelvis/waist (eliminates center-crotch stripe artifact)
  const shortsWaistSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: shortsWaistTex.map,
      bumpMap: shortsWaistTex.bumpMap,
      bumpScale: 0.0024,
      roughnessMap: shortsWaistTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.42,
      side: THREE.DoubleSide,
    }),
    'cloth',
    { rimColor: new THREE.Color(0xbcd3ff), rimStrength: 0.07, clothInvertV: true }
  );

  // Side-piped navy mesh strictly for outer shorts leg trunks
  const shortsLegSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: shortsLegTex.map,
      bumpMap: shortsLegTex.bumpMap,
      bumpScale: 0.0026,
      roughnessMap: shortsLegTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.42,
      side: THREE.DoubleSide,
    }),
    'cloth',
    { rimColor: new THREE.Color(0xbcd3ff), rimStrength: 0.07, clothInvertV: true }
  );

  // Matte Dri-FIT micro-ribbed elastane compression knit (authentic athletic fabric, never shiny latex)
  const sleeveLeftArmSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: compressionTex.map,
      bumpMap: compressionTex.bumpMap,
      bumpScale: 0.0024,
      roughnessMap: compressionTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.3,
    }),
    'skinnedLimb',
    { rimColor: new THREE.Color(0xaecbff), rimStrength: 0.06, sssStrength: 0.0 }
  );

  const sleeveRightLegSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: compressionTex.map,
      bumpMap: compressionTex.bumpMap,
      bumpScale: 0.0026,
      roughnessMap: compressionTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.3,
    }),
    'skinnedLimb',
    { rimColor: new THREE.Color(0xaecbff), rimStrength: 0.06, sssStrength: 0.0 }
  );

  const bandMat = new THREE.MeshStandardMaterial({
    map: wristBandTex.map,
    bumpMap: wristBandTex.bumpMap,
    bumpScale: 0.003,
    roughnessMap: wristBandTex.roughnessMap,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });

  const sockMat = new THREE.MeshStandardMaterial({
    map: sockTex.map,
    bumpMap: sockTex.bumpMap,
    bumpScale: 0.0034,
    roughnessMap: sockTex.roughnessMap,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });

  const shoeUpperMat = new THREE.MeshStandardMaterial({
    map: sneakerMeshTex.map,
    bumpMap: sneakerMeshTex.bumpMap,
    bumpScale: 0.0028,
    roughnessMap: sneakerMeshTex.roughnessMap,
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.03,
    envMapIntensity: 0.55,
  });

  const shoeMidsoleMat = new THREE.MeshStandardMaterial({
    color: 0xf4f6fb,
    bumpMap: sneakerMeshTex.bumpMap,
    bumpScale: 0.0008,
    roughness: 0.58,
    metalness: 0.03,
    envMapIntensity: 0.45,
  });

  const shoeAccentMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.34,
    metalness: 0.18,
  });

  const shoeSoleMat = new THREE.MeshStandardMaterial({
    color: 0x1a202c,
    roughness: 0.86,
    metalness: 0.02,
  });

  const shoeCollarMat = new THREE.MeshStandardMaterial({
    color: 0x131926,
    bumpMap: compressionTex.bumpMap,
    bumpScale: 0.0016,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });

  const shoeStrapMat = new THREE.MeshStandardMaterial({
    color: 0x151c2c,
    bumpMap: compressionTex.bumpMap,
    bumpScale: 0.002,
    roughness: 0.64,
    metalness: 0.06,
    envMapIntensity: 0.4,
  });

  disposables.push(
    faceTex,
    limbSkinTex,
    handAtlasTex,
    nailTex,
    compressionTex,
    sockTex,
    wristBandTex,
    sneakerMeshTex,
    jerseyTex,
    shortsLegTex,
    shortsWaistTex,
    faceSb.material,
    neckSkinMat,
    skinRightArmSb.material,
    skinLeftArmSb.material,
    skinLeftLegSb.material,
    handSkinMat,
    fingernailMat,
    fadeHairMat,
    jerseySb.material,
    shortsWaistSb.material,
    shortsLegSb.material,
    sleeveLeftArmSb.material,
    sleeveRightLegSb.material,
    bandMat,
    sockMat,
    shoeUpperMat,
    shoeMidsoleMat,
    shoeAccentMat,
    shoeSoleMat,
    shoeCollarMat,
    shoeStrapMat
  );

  // 2. Sculpted Pelvis & Soft-Body Draping Basketball Shorts Waist (Clean Unstriped Mesh)
  const pelvisGroup = new THREE.Group();
  const waistGeo = new THREE.CylinderGeometry(0.15, 0.165, 0.19, 28, 6);
  waistGeo.scale(1.08, 1, 0.82);
  const waistMesh = new THREE.Mesh(waistGeo, shortsWaistSb.material);
  waistMesh.position.y = -0.02;
  waistMesh.castShadow = true;
  pelvisGroup.add(waistMesh);

  const hipSeatGeo = new THREE.SphereGeometry(0.155, 22, 16);
  hipSeatGeo.scale(1.1, 0.65, 0.84);
  const hipSeatMesh = new THREE.Mesh(hipSeatGeo, shortsWaistSb.material);
  hipSeatMesh.position.y = -0.085;
  hipSeatMesh.castShadow = true;
  pelvisGroup.add(hipSeatMesh);

  const waistbandGeo = new THREE.CylinderGeometry(0.154, 0.154, 0.024, 28);
  waistbandGeo.scale(1.08, 1, 0.82);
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
    [0.204, 0.88],
    [0.172, 0.96],
    [0.104, 1.02],
  ];
  const torsoGeo = createTaperedLimbGeometry(torsoProfile, 32);
  torsoGeo.rotateY(Math.PI / 2);
  torsoGeo.scale(1.06, 1, 0.73);
  const torsoMesh = new THREE.Mesh(torsoGeo, jerseySb.material);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Organic sloping trapezius & broad pectoral/shoulder-socket bridge seamlessly meeting fused deltoids
  const trapGeo = new THREE.SphereGeometry(0.168, 24, 16);
  trapGeo.scale(1.24, 0.36, 0.66);
  const trapMesh = new THREE.Mesh(trapGeo, neckSkinMat);
  trapMesh.position.set(0, 0.942, 0.002);
  torsoGroup.add(trapMesh);

  const jerseyStrapGeo = new THREE.CapsuleGeometry(0.062, 0.27, 8, 16);
  jerseyStrapGeo.rotateZ(Math.PI / 2);
  const jerseyStrap = new THREE.Mesh(jerseyStrapGeo, jerseySb.material);
  jerseyStrap.position.set(0, 0.888, -0.004);
  jerseyStrap.castShadow = true;
  torsoGroup.add(jerseyStrap);

  root.add(torsoGroup);
  disposables.push(torsoGeo, trapGeo, jerseyStrapGeo);

  // Continuous athletic NBA wing neck
  const neckProfile: Array<[number, number]> = [
    [0.072, -0.08],
    [0.062, 0.32],
    [0.056, 0.76],
    [0.059, 1.0],
  ];
  const neckGeo = createTaperedLimbGeometry(neckProfile, 22);
  const neckMesh = new THREE.Mesh(neckGeo, neckSkinMat);
  neckMesh.castShadow = true;
  root.add(neckMesh);
  disposables.push(neckGeo);

  // 4. Photorealistic Paul George-Style Sculpted Head + Flush Low-Taper Fade
  const headGroup = new THREE.Group();
  const rHead = ATHLETE_DIMS.headRadius;
  const headGeo = createSculptedPGHeadGeometry(rHead);
  const headMesh = new THREE.Mesh(headGeo, faceSb.material);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  const earGeo = new THREE.SphereGeometry(0.0185, 14, 12);
  earGeo.scale(0.36, 1.06, 0.7);
  const leftEar = new THREE.Mesh(earGeo, neckSkinMat);
  leftEar.position.set(0.092, -0.008, -0.006);
  const rightEar = new THREE.Mesh(earGeo, neckSkinMat);
  rightEar.position.set(-0.092, -0.008, -0.006);
  headGroup.add(leftEar, rightEar);

  // Flush low-taper buzzed crown cap (no overhanging lip in side profile)
  const fadeCapGeo = new THREE.SphereGeometry(
    rHead * 1.007,
    28,
    18,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.37
  );
  fadeCapGeo.scale(0.912, 1.064, 0.992);
  const fadeCap = new THREE.Mesh(fadeCapGeo, fadeHairMat);
  fadeCap.position.set(0, 0.004, -0.005);
  fadeCap.rotation.x = -0.14;
  fadeCap.castShadow = true;
  headGroup.add(fadeCap);

  root.add(headGroup);
  disposables.push(headGeo, earGeo, fadeCapGeo);

  // 5. Seamless Continuous 2-Bone GPU-Skinned 6'8" NBA Legs + Ribbed Socks + PG13 Sneakers
  const leftLegRig = createContinuousSkinnedLeg(
    true,
    skinLeftLegSb.material,
    shortsLegSb.material,
    sockMat,
    0
  );
  const rightLegRig = createContinuousSkinnedLeg(
    false,
    sleeveRightLegSb.material,
    shortsLegSb.material,
    sockMat,
    0.0012
  );

  const sneakerMats = {
    upperMeshMat: shoeUpperMat,
    midsoleMat: shoeMidsoleMat,
    accentMat: shoeAccentMat,
    soleMat: shoeSoleMat,
    collarMat: shoeCollarMat,
    strapMat: shoeStrapMat,
  };
  const rightSneaker = createSculptedProSneaker(false, sneakerMats);
  const leftSneaker = createSculptedProSneaker(true, sneakerMats);

  root.add(leftLegRig.group, rightLegRig.group, rightSneaker.group, leftSneaker.group);
  disposables.push(
    ...leftLegRig.disposables,
    ...rightLegRig.disposables,
    ...rightSneaker.disposables,
    ...leftSneaker.disposables
  );

  // 6. Seamless Continuous 2-Bone GPU-Skinned Arms (Fused Deltoids, Zero Elbow Seams) + GPU-Skinned Hands
  const rightArmRig = createContinuousSkinnedArm(false, skinRightArmSb.material, null, bandMat);
  const leftArmRig = createContinuousSkinnedArm(
    true,
    skinLeftArmSb.material,
    sleeveLeftArmSb.material,
    null
  );

  const rightHandRig = createArticulatedProHand(false, handSkinMat, fingernailMat);
  const leftHandRig = createArticulatedProHand(true, handSkinMat, fingernailMat);

  root.add(rightArmRig.group, leftArmRig.group, rightHandRig.root, leftHandRig.root);
  disposables.push(
    ...rightArmRig.disposables,
    ...leftArmRig.disposables,
    ...rightHandRig.disposables,
    ...leftHandRig.disposables
  );

  // 7. Photorealistic Pebbled Leather Soft-Body Pro NBA Basketball
  const ballTextures = createBasketballTextures(maxAnisotropy);
  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 44, 34);
  const ballSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: ballTextures.map,
      bumpMap: ballTextures.bumpMap,
      bumpScale: 0.0044,
      roughnessMap: ballTextures.roughnessMap,
      roughness: 0.56,
      metalness: 0.02,
      envMapIntensity: 0.55,
    }),
    'ball',
    { rimColor: new THREE.Color(0xffb47a), rimStrength: 0.08 }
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

  // Per-frame zero-allocation rig + GPU-skinned legs/arms/hands + soft-body shader update
  const updatePose = (pose: DribblePose, softBody?: SoftBodySnapshot, elapsedSec = 0) => {
    // Pelvis
    pelvisGroup.position.set(pose.pelvis.x, pose.pelvis.y, pose.pelvis.z);
    pelvisGroup.rotation.set(pose.torsoPitch * 0.35, pose.pelvisYaw, pose.torsoRoll * 0.4);

    // Torso & Neck
    orientSymmetricSegment(torsoGroup, pose.pelvis, pose.torsoTop);
    torsoGroup.rotateY(pose.torsoYaw);
    orientSymmetricSegment(neckMesh, pose.torsoTop, pose.headCenter);

    // Sculpted PG Head
    headGroup.position.set(pose.headCenter.x, pose.headCenter.y, pose.headCenter.z);
    headGroup.rotation.set(pose.headPitch, pose.headYaw, 0);

    // Continuous GPU-Skinned Legs (Zero Knee Seams!)
    const rightLegFwd = computeLegAnteriorHint(
      pose.rightHip,
      pose.rightKnee,
      pose.rightAnkle,
      pose.rightFootYaw
    );
    const leftLegFwd = computeLegAnteriorHint(
      pose.leftHip,
      pose.leftKnee,
      pose.leftAnkle,
      pose.leftFootYaw
    );

    updateSkinnedLimb(
      rightLegRig,
      pose.rightHip,
      pose.rightKnee,
      pose.rightAnkle,
      rightLegFwd,
      rightLegFwd
    );
    updateSkinnedLimb(
      leftLegRig,
      pose.leftHip,
      pose.leftKnee,
      pose.leftAnkle,
      leftLegFwd,
      leftLegFwd
    );

    rightSneaker.group.position.set(pose.rightAnkle.x, pose.rightAnkle.y, pose.rightAnkle.z);
    rightSneaker.group.rotation.set(0, pose.rightFootYaw, 0);
    leftSneaker.group.position.set(pose.leftAnkle.x, pose.leftAnkle.y, pose.leftAnkle.z);
    leftSneaker.group.rotation.set(0, pose.leftFootYaw, 0);

    // Continuous GPU-Skinned Arms (Fused Deltoids, Zero Elbow Seams!)
    updateSkinnedLimb(
      rightArmRig,
      pose.rightShoulder,
      pose.rightElbow,
      pose.rightWrist,
      computeUpperArmAnteriorHint(pose.rightShoulder, pose.rightElbow, pose.rightWrist),
      computeForearmAnteriorHint(pose.rightShoulder, pose.rightElbow, pose.rightWrist)
    );
    updateSkinnedLimb(
      leftArmRig,
      pose.leftShoulder,
      pose.leftElbow,
      pose.leftWrist,
      computeUpperArmAnteriorHint(pose.leftShoulder, pose.leftElbow, pose.leftWrist),
      computeForearmAnteriorHint(pose.leftShoulder, pose.leftElbow, pose.leftWrist)
    );

    // Continuous GPU-Skinned 5-Finger Articulated Hands locked onto basketball leather
    updateArticulatedHand(rightHandRig, pose.rightElbow, pose.rightWrist, pose.rightHandContact);
    updateArticulatedHand(leftHandRig, pose.leftElbow, pose.leftWrist, pose.leftHandContact);

    // Basketball
    ballMesh.position.set(pose.ballPos.x, pose.ballPos.y, pose.ballPos.z);
    ballMesh.scale.set(pose.ballScale.x, pose.ballScale.y, pose.ballScale.z);
    _spinAxis.set(pose.ballSpinAxis.x, pose.ballSpinAxis.y, pose.ballSpinAxis.z).normalize();
    ballMesh.quaternion.setFromAxisAngle(_spinAxis, pose.ballSpinAngle);

    // Live soft-body muscle, cloth drape & leather impact wave uniforms
    if (softBody) {
      jerseySb.uniforms.uInertia.value.set(
        softBody.torsoInertia.x,
        softBody.torsoInertia.y,
        softBody.torsoInertia.z
      );
      jerseySb.uniforms.uBillow.value = softBody.clothBillow;
      jerseySb.uniforms.uTime.value = elapsedSec;

      shortsWaistSb.uniforms.uInertia.value.set(
        softBody.pelvisInertia.x,
        softBody.pelvisInertia.y,
        softBody.pelvisInertia.z
      );
      shortsWaistSb.uniforms.uBillow.value = softBody.clothBillow * 0.45;
      shortsWaistSb.uniforms.uTime.value = elapsedSec;

      shortsLegSb.uniforms.uInertia.value.set(
        softBody.pelvisInertia.x,
        softBody.pelvisInertia.y,
        softBody.pelvisInertia.z
      );
      shortsLegSb.uniforms.uBillow.value = softBody.clothBillow * 1.15;
      shortsLegSb.uniforms.uTime.value = elapsedSec;

      skinRightArmSb.uniforms.uInertia.value.set(
        softBody.rightArmInertia.x,
        softBody.rightArmInertia.y,
        softBody.rightArmInertia.z
      );
      skinLeftArmSb.uniforms.uInertia.value.set(
        softBody.leftArmInertia.x,
        softBody.leftArmInertia.y,
        softBody.leftArmInertia.z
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
