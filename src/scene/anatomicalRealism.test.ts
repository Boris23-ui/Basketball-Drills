import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ATHLETE_DIMS, evaluateDribblePose } from '../engine/biomechanics';
import { vec3 } from '../engine/kinematics';
import { createArticulatedProHand, updateArticulatedHand } from './anatomicalHands';
import {
  createContinuousSkinnedArm,
  createContinuousSkinnedLeg,
  createSculptedCrewSockGeometry,
  createSculptedKneeGeometry,
  createSculptedProSneaker,
  createSculptedShinGeometry,
  createSculptedThighGeometry,
  orientAnatomicalSegment,
  updateSkinnedLimb,
} from './anatomicalLegsAndGear';

function assertValidGeometry(geo: THREE.BufferGeometry, label: string) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  assert.ok(pos && pos.count > 0, `${label} must have vertices`);
  assert.ok(norm && norm.count === pos.count, `${label} must have vertex normals`);

  for (let i = 0; i < pos.count; i++) {
    assert.ok(
      Number.isFinite(pos.getX(i)) &&
        Number.isFinite(pos.getY(i)) &&
        Number.isFinite(pos.getZ(i)),
      `${label} vertex ${i} position must be finite`
    );
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    assert.ok(
      Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz),
      `${label} vertex ${i} normal must be finite`
    );
  }
}

test('orientAnatomicalSegment locks local +Z to anterior plane with +1 determinant and zero flip', () => {
  const obj = new THREE.Object3D();
  const pose = evaluateDribblePose(0.24, 'pro', 116);

  orientAnatomicalSegment(obj, pose.leftHip, pose.leftKnee, vec3(0.2, 0, 1));
  obj.updateMatrixWorld(true);

  // Local +Z transformed by quaternion must point forward (+Z world > 0.5), never flipped backward!
  const worldAnterior = new THREE.Vector3(0, 0, 1).applyQuaternion(obj.quaternion);
  assert.ok(
    worldAnterior.z > 0.5,
    `Anatomical anterior (+Z) must face forward (+Z world), got z=${worldAnterior.z}`
  );

  // Also check downward/backward angled shin (knee -> ankle)
  orientAnatomicalSegment(obj, pose.leftKnee, pose.leftAnkle, vec3(0.2, 0, 1));
  const shinAnterior = new THREE.Vector3(0, 0, 1).applyQuaternion(obj.quaternion);
  assert.ok(
    shinAnterior.z > 0.5,
    `Shin anterior tibial crest (+Z) must face forward even when shin angles backward, got z=${shinAnterior.z}`
  );

  // Determinant of rotation matrix must be +1 (strictly right-handed, no inverted normals)
  const rotMat = new THREE.Matrix4().makeRotationFromQuaternion(obj.quaternion);
  assert.ok(Math.abs(rotMat.determinant() - 1) < 1e-5, 'Rotation determinant must equal +1');
});

test('sculpted anatomical leg, knee, sock, and PG sneaker geometries are finite and grounded flush', () => {
  const leftThigh = createSculptedThighGeometry(true, 0);
  const rightThigh = createSculptedThighGeometry(false, 0.0012);
  const leftShin = createSculptedShinGeometry(true, 0);
  const leftKnee = createSculptedKneeGeometry(true, 0);
  const leftSock = createSculptedCrewSockGeometry(true);

  assertValidGeometry(leftThigh, 'leftThigh');
  assertValidGeometry(rightThigh, 'rightThigh');
  assertValidGeometry(leftShin, 'leftShin');
  assertValidGeometry(leftKnee, 'leftKnee');
  assertValidGeometry(leftSock, 'leftSock');

  const dummyMat = new THREE.MeshStandardMaterial();
  const sneaker = createSculptedProSneaker(true, {
    upperMeshMat: dummyMat,
    midsoleMat: dummyMat,
    accentMat: dummyMat,
    soleMat: dummyMat,
    collarMat: dummyMat,
    strapMat: dummyMat,
  });

  const box = new THREE.Box3().setFromObject(sneaker.group);
  assert.ok(
    Math.abs(box.min.y - -ATHLETE_DIMS.footHeight) < 0.002,
    `Sneaker outsole bottom must sit flush at -footHeight (${-ATHLETE_DIMS.footHeight}), got ${box.min.y}`
  );

  leftThigh.dispose();
  rightThigh.dispose();
  leftShin.dispose();
  leftKnee.dispose();
  leftSock.dispose();
  sneaker.disposables.forEach((d) => d.dispose());
  dummyMat.dispose();
});

test('articulated pro hand includes dorsal/palmar atlas UVs, 5 fingernails, and live ball contact curl', () => {
  const skinMat = new THREE.MeshStandardMaterial();
  const nailMat = new THREE.MeshPhysicalMaterial();
  const hand = createArticulatedProHand(false, skinMat, nailMat);

  let nailMeshCount = 0;
  hand.root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      assertValidGeometry(child.geometry, 'handMesh');
      const uv = child.geometry.attributes.uv as THREE.BufferAttribute;
      assert.ok(uv && uv.count > 0, 'Every hand mesh must have valid UVs');
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        assert.ok(u >= -0.01 && u <= 1.01 && v >= -0.01 && v <= 1.01, `UV out of [0,1]: (${u},${v})`);
      }
      if (child.material === nailMat) {
        nailMeshCount += 1;
      }
    }
  });

  assert.equal(nailMeshCount, 5, 'Hand must include sculpted 3D fingernails on all 4 fingers + thumb');

  const pose = evaluateDribblePose(0.05, 'pro', 116);
  updateArticulatedHand(hand, pose.rightElbow, pose.rightWrist, pose.rightHandContact);
  assert.ok(
    hand.fingers[0].basePivot.rotation.x > 0.3,
    'Index finger should curl around the basketball during pocket contact'
  );

  hand.disposables.forEach((d) => d.dispose());
  skinMat.dispose();
  nailMat.dispose();
});

test('GPU-skinned seamless legs, arms, and fingers have normalized skin weights and valid bones', () => {
  const dummyMat = new THREE.MeshStandardMaterial();
  const leg = createContinuousSkinnedLeg(true, dummyMat, dummyMat, dummyMat, 0);
  const arm = createContinuousSkinnedArm(true, dummyMat, dummyMat, null);
  const pose = evaluateDribblePose(0.24, 'pro', 116);

  updateSkinnedLimb(leg, pose.leftHip, pose.leftKnee, pose.leftAnkle, vec3(0.2, 0, 1));
  updateSkinnedLimb(arm, pose.leftShoulder, pose.leftElbow, pose.leftWrist, vec3(0, 0, 1));

  for (const rig of [leg, arm]) {
    const geo = rig.primaryMesh.geometry;
    assertValidGeometry(geo, 'skinnedLimb');
    const sw = geo.attributes.skinWeight as THREE.BufferAttribute;
    assert.ok(sw && sw.count > 0, 'Skinned limb must have skinWeight attribute');
    for (let i = 0; i < sw.count; i++) {
      const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
      assert.ok(Math.abs(sum - 1) < 1e-4, `Skin weight sum must equal 1, got ${sum}`);
    }
  }

  assert.ok(
    Math.abs(leg.distalBone.position.y - ATHLETE_DIMS.thighLength) < 1e-3,
    'Knee bone must sit at exact thigh length along proximal thigh bone'
  );
  assert.ok(
    Math.abs(arm.distalBone.position.y - ATHLETE_DIMS.upperArmLength) < 1e-3,
    'Elbow bone must sit at exact upper arm length along proximal arm bone'
  );

  leg.disposables.forEach((d) => d.dispose());
  arm.disposables.forEach((d) => d.dispose());
  dummyMat.dispose();
});
