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
import { createBasketballTextures } from './textures';
import {
  createBjdActivewearTextures,
  createBjdFootwearTextures,
  createBjdResinTextures,
} from './bjdTextures';
import { createSoftBodyMaterial } from './softBodyMaterials';
import { updateArticulatedHand } from './anatomicalHands';
import {
  createBjdArticulatedHand,
  createBjdClaySneaker,
  createBjdCoreRig,
  createBjdHeadGeometry,
  createBjdJointBall,
  createBjdNeckGeometry,
  createBjdSegmentedLimbGeometry,
  orientMetricObject,
  updateBjdCoreRig,
  updateBjdJointBall,
} from './bjdMannequin';

// Pre-allocated zero-GC scratch vectors and quaternions
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _spinAxis = new THREE.Vector3();
const _handFwd = new THREE.Vector3();

function orientScaledNeckSegment(mesh: THREE.Object3D, start: Vec3, end: Vec3) {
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
 * Creates the Studio White-Model ("白模") Articulated BJD Athletic Mannequin basketball player:
 * - Featureless sculpted oval studio mannequin head & slender anatomical neck
 * - Unified 6-bone GPU-skinned core (seamless high-waisted biker shorts + snug thigh trunks +
 *   exposed sculpted hourglass midriff + fitted short-sleeve compression crop top)
 * - Double-walled beveled hollow-cup BJD limb shells with hairline porcelain crevices
 * - Exposed BJD spherical/peanut ball joints at all 8 major joints (elbows, wrists, knees, ankles)
 * - Continuous 5-finger articulated alabaster clay hands wrapping onto the pebbled NBA basketball
 * - Monochrome matte clay chunky lug-soled platform sneakers with snug open ankle-ball collars
 */
export function createAthleteRig(maxAnisotropy: number): AthleteRigHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Studio Cycles White-Model ("白模") PBR Material Suite (calibrated for rich sculptural shading)
  const resinTex = createBjdResinTextures(maxAnisotropy);
  const activewearTex = createBjdActivewearTextures(maxAnisotropy);
  const footwearTex = createBjdFootwearTextures(maxAnisotropy);

  // Satin-matte alabaster porcelain/resin for head, neck, BJD limb shells & exposed joint balls
  const bjdResinRigidSb = createSoftBodyMaterial(
    new THREE.MeshPhysicalMaterial({
      map: resinTex.map,
      bumpMap: resinTex.bumpMap,
      bumpScale: 0.0007,
      roughnessMap: resinTex.roughnessMap,
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.48,
      metalness: 0.0,
      clearcoat: 0.1,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.24,
    }),
    'clayResin',
    {
      rimColor: new THREE.Color(0xdbe8ff),
      rimStrength: 0.065,
      clayWrapStrength: 0.0,
      skinned: false,
    }
  );

  // GPU-skinned satin-matte alabaster resin for continuous bare midriff & articulated clay fingers
  const bjdResinSkinnedSb = createSoftBodyMaterial(
    new THREE.MeshPhysicalMaterial({
      map: resinTex.map,
      bumpMap: resinTex.bumpMap,
      bumpScale: 0.0007,
      roughnessMap: resinTex.roughnessMap,
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.48,
      metalness: 0.0,
      clearcoat: 0.1,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.24,
    }),
    'clayResin',
    {
      rimColor: new THREE.Color(0xdbe8ff),
      rimStrength: 0.065,
      clayWrapStrength: 0.0,
      skinned: true,
    }
  );

  // Matte micro-ribbed monochrome activewear compression knit for unified 6-bone skinned crop top & shorts
  const activewearCoreSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: activewearTex.map,
      bumpMap: activewearTex.bumpMap,
      bumpScale: 0.0014,
      roughnessMap: activewearTex.roughnessMap,
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.18,
      side: THREE.DoubleSide,
    }),
    'clayCloth',
    {
      rimColor: new THREE.Color(0xd4dff2),
      rimStrength: 0.045,
      clayWrapStrength: 0.0,
      skinned: true,
    }
  );

  // Monochrome matte sculpted EVA/rubber clay for chunky lug-soled footwear
  const footwearSb = createSoftBodyMaterial(
    new THREE.MeshStandardMaterial({
      map: footwearTex.map,
      bumpMap: footwearTex.bumpMap,
      bumpScale: 0.001,
      roughnessMap: footwearTex.roughnessMap,
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.0,
      envMapIntensity: 0.22,
      side: THREE.DoubleSide,
    }),
    'clayResin',
    {
      rimColor: new THREE.Color(0xd4dff2),
      rimStrength: 0.045,
      clayWrapStrength: 0.0,
      skinned: false,
    }
  );

  // Deep charcoal studio AO material for recessed BJD internal hinge cores & ankle boot cavities
  const darkSocketMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c21,
    roughness: 0.96,
    metalness: 0.02,
    envMapIntensity: 0.05,
  });

  disposables.push(
    resinTex,
    activewearTex,
    footwearTex,
    bjdResinRigidSb.material,
    bjdResinSkinnedSb.material,
    activewearCoreSb.material,
    footwearSb.material,
    darkSocketMat
  );

  // 2. Unified 6-Bone GPU-Skinned Core (High-Waisted Shorts + Thigh Trunks + Bare Midriff + Crop Top + Short Sleeves)
  const coreRig = createBjdCoreRig(bjdResinSkinnedSb.material, activewearCoreSb.material);
  root.add(coreRig.group);
  disposables.push(...coreRig.disposables);

  // 3. Continuous Slender Sculpted Neck & Featureless Oval BJD Studio Head
  const neckGeo = createBjdNeckGeometry();
  const neckMesh = new THREE.Mesh(neckGeo, bjdResinRigidSb.material);
  neckMesh.castShadow = true;
  neckMesh.receiveShadow = true;
  root.add(neckMesh);

  const headGroup = new THREE.Group();
  const headGeo = createBjdHeadGeometry(ATHLETE_DIMS.headRadius);
  const headMesh = new THREE.Mesh(headGeo, bjdResinRigidSb.material);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);
  root.add(headGroup);
  disposables.push(neckGeo, headGeo);

  // 4. Precision Double-Walled Beveled Hollow-Cup BJD Limb Shells
  const makeLimbMesh = (geo: THREE.BufferGeometry) => {
    const m = new THREE.Mesh(geo, bjdResinRigidSb.material);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    disposables.push(geo);
    return m;
  };

  const rightUpperArm = makeLimbMesh(createBjdSegmentedLimbGeometry('upperArm', false));
  const leftUpperArm = makeLimbMesh(createBjdSegmentedLimbGeometry('upperArm', true));
  const rightForearm = makeLimbMesh(createBjdSegmentedLimbGeometry('forearm', false));
  const leftForearm = makeLimbMesh(createBjdSegmentedLimbGeometry('forearm', true));
  const rightThigh = makeLimbMesh(createBjdSegmentedLimbGeometry('thigh', false));
  const leftThigh = makeLimbMesh(createBjdSegmentedLimbGeometry('thigh', true));
  const rightShin = makeLimbMesh(createBjdSegmentedLimbGeometry('shin', false));
  const leftShin = makeLimbMesh(createBjdSegmentedLimbGeometry('shin', true));

  // 5. Iconic Exposed BJD Ball Joints (Elbows, Wrists, Knees w/ Patella Shield, Ankles)
  const rightKneeBall = createBjdJointBall('knee', bjdResinRigidSb.material, darkSocketMat);
  const leftKneeBall = createBjdJointBall('knee', bjdResinRigidSb.material, darkSocketMat);
  const rightAnkleBall = createBjdJointBall('ankle', bjdResinRigidSb.material, darkSocketMat);
  const leftAnkleBall = createBjdJointBall('ankle', bjdResinRigidSb.material, darkSocketMat);
  const rightElbowBall = createBjdJointBall('elbow', bjdResinRigidSb.material, darkSocketMat);
  const leftElbowBall = createBjdJointBall('elbow', bjdResinRigidSb.material, darkSocketMat);
  const rightWristBall = createBjdJointBall('wrist', bjdResinRigidSb.material, darkSocketMat);
  const leftWristBall = createBjdJointBall('wrist', bjdResinRigidSb.material, darkSocketMat);

  for (const b of [
    rightKneeBall,
    leftKneeBall,
    rightAnkleBall,
    leftAnkleBall,
    rightElbowBall,
    leftElbowBall,
    rightWristBall,
    leftWristBall,
  ]) {
    root.add(b.group);
    disposables.push(...b.disposables);
  }

  // 6. Continuous 5-Finger Articulated Alabaster Clay Hands + Chunky Lug-Soled Clay Sneakers
  const rightHandRig = createBjdArticulatedHand(false, bjdResinSkinnedSb.material);
  const leftHandRig = createBjdArticulatedHand(true, bjdResinSkinnedSb.material);

  const rightSneaker = createBjdClaySneaker(false, footwearSb.material, darkSocketMat);
  const leftSneaker = createBjdClaySneaker(true, footwearSb.material, darkSocketMat);

  root.add(rightHandRig.root, leftHandRig.root, rightSneaker.group, leftSneaker.group);
  disposables.push(
    ...rightHandRig.disposables,
    ...leftHandRig.disposables,
    ...rightSneaker.disposables,
    ...leftSneaker.disposables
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
      envMapIntensity: 0.45,
    }),
    'ball',
    { rimColor: new THREE.Color(0xffb47a), rimStrength: 0.07 }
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

  // Per-frame zero-allocation rig + BJD segmented limb/joint + soft-body update
  const updatePose = (pose: DribblePose, softBody?: SoftBodySnapshot, elapsedSec = 0) => {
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
    const rightUpperFwd = computeUpperArmAnteriorHint(
      pose.rightShoulder,
      pose.rightElbow,
      pose.rightWrist
    );
    const rightForeFwd = computeForearmAnteriorHint(
      pose.rightShoulder,
      pose.rightElbow,
      pose.rightWrist
    );
    const leftUpperFwd = computeUpperArmAnteriorHint(
      pose.leftShoulder,
      pose.leftElbow,
      pose.leftWrist
    );
    const leftForeFwd = computeForearmAnteriorHint(
      pose.leftShoulder,
      pose.leftElbow,
      pose.leftWrist
    );

    // 1. Unified 6-bone GPU-skinned Core (Pelvis/Shorts + Thigh Trunks -> Midriff -> Crop Top + Short Sleeves)
    updateBjdCoreRig(coreRig, pose, {
      rightLegFwd,
      leftLegFwd,
      rightUpperArmFwd: rightUpperFwd,
      leftUpperArmFwd: leftUpperFwd,
    });

    // 2. Slender Sculpted Neck & Featureless Studio Head
    orientScaledNeckSegment(neckMesh, pose.torsoTop, pose.headCenter);
    headGroup.position.set(pose.headCenter.x, pose.headCenter.y, pose.headCenter.z);
    headGroup.rotation.set(pose.headPitch, pose.headYaw, 0);

    // 3. Lower Body: BJD Thighs/Shins, Knee/Ankle Balls, Clay Boots
    orientMetricObject(rightThigh, pose.rightHip, pose.rightKnee, rightLegFwd);
    orientMetricObject(leftThigh, pose.leftHip, pose.leftKnee, leftLegFwd);
    orientMetricObject(rightShin, pose.rightKnee, pose.rightAnkle, rightLegFwd);
    orientMetricObject(leftShin, pose.leftKnee, pose.leftAnkle, leftLegFwd);

    updateBjdJointBall(
      rightKneeBall,
      pose.rightHip,
      pose.rightKnee,
      pose.rightAnkle,
      rightLegFwd,
      rightLegFwd
    );
    updateBjdJointBall(
      leftKneeBall,
      pose.leftHip,
      pose.leftKnee,
      pose.leftAnkle,
      leftLegFwd,
      leftLegFwd
    );

    const rightAnkleDown = vec3(pose.rightAnkle.x, pose.rightAnkle.y - 0.1, pose.rightAnkle.z);
    const leftAnkleDown = vec3(pose.leftAnkle.x, pose.leftAnkle.y - 0.1, pose.leftAnkle.z);
    const rightFootFwd = vec3(Math.sin(pose.rightFootYaw), 0, Math.cos(pose.rightFootYaw));
    const leftFootFwd = vec3(Math.sin(pose.leftFootYaw), 0, Math.cos(pose.leftFootYaw));

    updateBjdJointBall(
      rightAnkleBall,
      pose.rightKnee,
      pose.rightAnkle,
      rightAnkleDown,
      rightLegFwd,
      rightFootFwd
    );
    updateBjdJointBall(
      leftAnkleBall,
      pose.leftKnee,
      pose.leftAnkle,
      leftAnkleDown,
      leftLegFwd,
      leftFootFwd
    );

    rightSneaker.group.position.set(pose.rightAnkle.x, pose.rightAnkle.y, pose.rightAnkle.z);
    rightSneaker.group.rotation.set(0, pose.rightFootYaw, 0);
    leftSneaker.group.position.set(pose.leftAnkle.x, pose.leftAnkle.y, pose.leftAnkle.z);
    leftSneaker.group.rotation.set(0, pose.leftFootYaw, 0);

    // 4. Upper Body: BJD Upper Arms/Forearms, Elbow/Wrist Balls, 5-Finger Clay Hands
    orientMetricObject(rightUpperArm, pose.rightShoulder, pose.rightElbow, rightUpperFwd);
    orientMetricObject(leftUpperArm, pose.leftShoulder, pose.leftElbow, leftUpperFwd);
    orientMetricObject(rightForearm, pose.rightElbow, pose.rightWrist, rightForeFwd);
    orientMetricObject(leftForearm, pose.leftElbow, pose.leftWrist, leftForeFwd);

    updateBjdJointBall(
      rightElbowBall,
      pose.rightShoulder,
      pose.rightElbow,
      pose.rightWrist,
      rightUpperFwd,
      rightForeFwd
    );
    updateBjdJointBall(
      leftElbowBall,
      pose.leftShoulder,
      pose.leftElbow,
      pose.leftWrist,
      leftUpperFwd,
      leftForeFwd
    );

    updateArticulatedHand(rightHandRig, pose.rightElbow, pose.rightWrist, pose.rightHandContact);
    updateArticulatedHand(leftHandRig, pose.leftElbow, pose.leftWrist, pose.leftHandContact);

    _handFwd.set(0, 0, 0.1).applyQuaternion(rightHandRig.root.quaternion);
    updateBjdJointBall(
      rightWristBall,
      pose.rightElbow,
      pose.rightWrist,
      vec3(
        pose.rightWrist.x + _handFwd.x,
        pose.rightWrist.y + _handFwd.y,
        pose.rightWrist.z + _handFwd.z
      ),
      rightForeFwd,
      rightForeFwd
    );

    _handFwd.set(0, 0, 0.1).applyQuaternion(leftHandRig.root.quaternion);
    updateBjdJointBall(
      leftWristBall,
      pose.leftElbow,
      pose.leftWrist,
      vec3(
        pose.leftWrist.x + _handFwd.x,
        pose.leftWrist.y + _handFwd.y,
        pose.leftWrist.z + _handFwd.z
      ),
      leftForeFwd,
      leftForeFwd
    );

    // 5. Basketball
    ballMesh.position.set(pose.ballPos.x, pose.ballPos.y, pose.ballPos.z);
    ballMesh.scale.set(pose.ballScale.x, pose.ballScale.y, pose.ballScale.z);
    _spinAxis.set(pose.ballSpinAxis.x, pose.ballSpinAxis.y, pose.ballSpinAxis.z).normalize();
    ballMesh.quaternion.setFromAxisAngle(_spinAxis, pose.ballSpinAngle);

    // 6. Soft-Body Compression Cloth & Basketball Impact Wave Uniforms
    if (softBody) {
      activewearCoreSb.uniforms.uInertia.value.set(
        softBody.torsoInertia.x,
        softBody.torsoInertia.y,
        softBody.torsoInertia.z
      );
      activewearCoreSb.uniforms.uBillow.value = softBody.clothBillow;
      activewearCoreSb.uniforms.uTime.value = elapsedSec;

      bjdResinSkinnedSb.uniforms.uInertia.value.set(
        softBody.torsoInertia.x * 0.45,
        softBody.torsoInertia.y * 0.45,
        softBody.torsoInertia.z * 0.45
      );
      bjdResinRigidSb.uniforms.uInertia.value.set(0, 0, 0);

      const handContactRipple =
        Math.max(pose.rightHandContact.contactWeight, pose.leftHandContact.contactWeight) * 0.25;
      ballSb.uniforms.uRipplePhase.value = softBody.ballRipplePhase;
      ballSb.uniforms.uRippleAmp.value = Math.max(softBody.ballRippleAmp, handContactRipple);
    }

    // 7. Motion-capture markers & vector skeleton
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
