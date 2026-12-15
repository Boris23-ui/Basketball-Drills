import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ATHLETE_DIMS, evaluateDribblePose } from '../engine/biomechanics';
import { vec3 } from '../engine/kinematics';
import { updateArticulatedHand } from './anatomicalHands';
import {
  BjdLimbPart,
  createBjdArticulatedHand,
  createBjdClaySneaker,
  createBjdCoreRig,
  createBjdHeadGeometry,
  createBjdJointBall,
  createBjdNeckGeometry,
  createBjdSegmentedLimbGeometry,
  createBjdShortSleeveGeometry,
  createBjdShortsLegGeometry,
  orientMetricObject,
  updateBjdCoreRig,
  updateBjdJointBall,
} from './bjdMannequin';

function assertBjdGeometryValid(
  geo: THREE.BufferGeometry,
  label: string,
  requireCreviceAo = false
) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const col = geo.attributes.color as THREE.BufferAttribute;
  assert.ok(pos && pos.count > 0, `${label} must have vertices`);
  assert.ok(norm && norm.count === pos.count, `${label} must have vertex normals`);
  assert.ok(col && col.count === pos.count, `${label} must have baked vertex-color AO`);

  let minAo = 1;
  let maxAo = 0;

  for (let i = 0; i < pos.count; i++) {
    assert.ok(
      Number.isFinite(pos.getX(i)) &&
        Number.isFinite(pos.getY(i)) &&
        Number.isFinite(pos.getZ(i)),
      `${label} vertex ${i} position must be finite`
    );
    assert.ok(
      Number.isFinite(norm.getX(i)) &&
        Number.isFinite(norm.getY(i)) &&
        Number.isFinite(norm.getZ(i)),
      `${label} vertex ${i} normal must be finite`
    );
    const ao = col.getX(i);
    assert.ok(Number.isFinite(ao) && ao >= 0.05 && ao <= 1.01, `${label} AO out of bounds: ${ao}`);
    minAo = Math.min(minAo, ao);
    maxAo = Math.max(maxAo, ao);
  }

  if (requireCreviceAo) {
    assert.ok(minAo <= 0.3, `${label} should include recessed dark crevice AO (min=${minAo})`);
    assert.ok(maxAo >= 0.9, `${label} should include bright studio surface vertices (max=${maxAo})`);
  }
}

test('BJD head, neck, short sleeves, and shorts leg cuffs have finite geometry and baked AO', () => {
  const head = createBjdHeadGeometry();
  const neck = createBjdNeckGeometry();
  const rSleeve = createBjdShortSleeveGeometry(false);
  const lSleeve = createBjdShortSleeveGeometry(true);
  const rShorts = createBjdShortsLegGeometry(false);
  const lShorts = createBjdShortsLegGeometry(true);

  assertBjdGeometryValid(head, 'bjdHead');
  assertBjdGeometryValid(neck, 'bjdNeck');
  assertBjdGeometryValid(rSleeve, 'rightShortSleeve', true);
  assertBjdGeometryValid(lSleeve, 'leftShortSleeve', true);
  assertBjdGeometryValid(rShorts, 'rightShortsLeg', true);
  assertBjdGeometryValid(lShorts, 'leftShortsLeg', true);

  head.dispose();
  neck.dispose();
  rSleeve.dispose();
  lSleeve.dispose();
  rShorts.dispose();
  lShorts.dispose();
});

test('BJD 6-bone GPU-skinned core locks pelvis, chest, hip, and shoulder bones with normalized weights', () => {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
  const core = createBjdCoreRig(mat, mat);

  let skinnedCount = 0;
  core.group.traverse((child) => {
    if (child instanceof THREE.SkinnedMesh) {
      skinnedCount += 1;
      assertBjdGeometryValid(child.geometry, 'coreSkinnedMesh');
      const sw = child.geometry.attributes.skinWeight as THREE.BufferAttribute;
      assert.ok(sw && sw.count > 0, 'Core layer must have skinWeight attribute');
      for (let i = 0; i < sw.count; i++) {
        const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
        assert.ok(Math.abs(sum - 1) < 1e-4, `Core skin weight sum must equal 1, got ${sum}`);
      }
    }
  });
  assert.equal(
    skinnedCount,
    7,
    'Unified core rig must contain bareCore, cropTop, 2 short sleeves, shortsPelvis, and 2 shorts leg trunks'
  );

  const pose = evaluateDribblePose(0.24, 'pro', 116);
  updateBjdCoreRig(core, pose);

  assert.ok(
    Math.hypot(
      core.pelvisBone.position.x - pose.pelvis.x,
      core.pelvisBone.position.y - pose.pelvis.y,
      core.pelvisBone.position.z - pose.pelvis.z
    ) < 1e-5,
    'pelvisBone must track pose.pelvis exactly'
  );
  assert.ok(
    Math.hypot(
      core.chestBone.position.x - pose.torsoTop.x,
      core.chestBone.position.y - pose.torsoTop.y,
      core.chestBone.position.z - pose.torsoTop.z
    ) < 1e-5,
    'chestBone must track pose.torsoTop exactly'
  );
  assert.ok(
    Math.hypot(
      core.leftHipBone.position.x - pose.leftHip.x,
      core.leftHipBone.position.y - pose.leftHip.y,
      core.leftHipBone.position.z - pose.leftHip.z
    ) < 1e-5,
    'leftHipBone must track pose.leftHip exactly'
  );
  assert.ok(
    Math.hypot(
      core.rightShoulderBone.position.x - pose.rightShoulder.x,
      core.rightShoulderBone.position.y - pose.rightShoulder.y,
      core.rightShoulderBone.position.z - pose.rightShoulder.z
    ) < 1e-5,
    'rightShoulderBone must track pose.rightShoulder exactly'
  );

  core.disposables.forEach((d) => d.dispose());
  mat.dispose();
});

test('BJD double-walled beveled limb shells and ball joints encode socket crevices and valid frames', () => {
  const parts: BjdLimbPart[] = ['upperArm', 'forearm', 'thigh', 'shin'];
  for (const part of parts) {
    for (const isLeft of [false, true]) {
      const geo = createBjdSegmentedLimbGeometry(part, isLeft);
      assertBjdGeometryValid(geo, `${isLeft ? 'left' : 'right'}_${part}`, true);
      geo.dispose();
    }
  }

  const clayMat = new THREE.MeshStandardMaterial({ vertexColors: true });
  const darkMat = new THREE.MeshStandardMaterial();
  const pose = evaluateDribblePose(0.24, 'pro', 116);

  const kneeBall = createBjdJointBall('knee', clayMat, darkMat);
  const elbowBall = createBjdJointBall('elbow', clayMat, darkMat);
  const wristBall = createBjdJointBall('wrist', clayMat, darkMat);
  const ankleBall = createBjdJointBall('ankle', clayMat, darkMat);

  updateBjdJointBall(kneeBall, pose.leftHip, pose.leftKnee, pose.leftAnkle, vec3(0.2, 0, 1));
  updateBjdJointBall(elbowBall, pose.rightShoulder, pose.rightElbow, pose.rightWrist, vec3(0, 0, 1));

  const rotMat = new THREE.Matrix4().makeRotationFromQuaternion(kneeBall.group.quaternion);
  assert.ok(Math.abs(rotMat.determinant() - 1) < 1e-4, 'Joint ball basis must be right-handed (+1 det)');

  const metricObj = new THREE.Object3D();
  orientMetricObject(metricObj, pose.leftHip, pose.leftKnee, vec3(0.2, 0, 1));
  const segRot = new THREE.Matrix4().makeRotationFromQuaternion(metricObj.quaternion);
  assert.ok(Math.abs(segRot.determinant() - 1) < 1e-4, 'Metric limb segment basis must have +1 det');

  for (const j of [kneeBall, elbowBall, wristBall, ankleBall]) {
    j.disposables.forEach((d) => d.dispose());
  }
  clayMat.dispose();
  darkMat.dispose();
});

test('BJD clay articulated hand and chunky lug-soled sneaker validate weights and floor grounding', () => {
  const clayMat = new THREE.MeshStandardMaterial({ vertexColors: true });
  const darkMat = new THREE.MeshStandardMaterial();

  const hand = createBjdArticulatedHand(false, clayMat);
  let skinnedDigits = 0;
  hand.root.traverse((child) => {
    if (child instanceof THREE.SkinnedMesh) {
      skinnedDigits += 1;
      assertBjdGeometryValid(child.geometry, 'bjdDigit');
      const sw = child.geometry.attributes.skinWeight as THREE.BufferAttribute;
      for (let i = 0; i < sw.count; i++) {
        const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
        assert.ok(Math.abs(sum - 1) < 1e-4, `Finger skin weights must sum to 1, got ${sum}`);
      }
    } else if (child instanceof THREE.Mesh) {
      assertBjdGeometryValid(child.geometry, 'bjdHandPart');
    }
  });
  assert.equal(skinnedDigits, 5, 'BJD clay hand must have 5 GPU-skinned articulated digits');

  const pose = evaluateDribblePose(0.05, 'pro', 116);
  updateArticulatedHand(hand, pose.rightElbow, pose.rightWrist, pose.rightHandContact);
  assert.ok(hand.fingers[0].basePivot.rotation.x > 0.3, 'BJD index finger must curl onto basketball');

  const sneaker = createBjdClaySneaker(true, clayMat, darkMat);
  const box = new THREE.Box3().setFromObject(sneaker.group);
  assert.ok(
    Math.abs(box.min.y - -ATHLETE_DIMS.footHeight) < 0.002,
    `BJD lug-sole outsole must sit flush at -footHeight (${-ATHLETE_DIMS.footHeight}), got ${box.min.y}`
  );

  hand.disposables.forEach((d) => d.dispose());
  sneaker.disposables.forEach((d) => d.dispose());
  clayMat.dispose();
  darkMat.dispose();
});
