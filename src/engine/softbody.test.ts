import test from 'node:test';
import assert from 'node:assert/strict';
import { vec3, distance } from './kinematics';
import { evaluateDribblePose } from './biomechanics';
import {
  SoftBodyAthletePhysics,
  createSpringNode,
  stepSpringNode,
  createVerletStrand,
  stepVerletStrand,
  computeStrandLength,
} from './softbody';

test('stepSpringNode reacts to acceleration, clamps max offset, and settles smoothly', () => {
  const node = createSpringNode(140, 14, 0.05);
  stepSpringNode(node, vec3(0, -30, 0), 0.016);
  assert.ok(node.offset.y < 0, 'Downward impulse must displace spring node downward');

  // Extreme impulse must remain bounded and finite
  for (let i = 0; i < 40; i++) {
    stepSpringNode(node, vec3(1000, -1000, 0), 0.05);
  }
  const mag = Math.hypot(node.offset.x, node.offset.y, node.offset.z);
  assert.ok(Number.isFinite(mag) && mag <= 0.0501, 'Spring offset must never diverge beyond maxOffset');

  // Without external impulse, damped spring settles near zero
  for (let i = 0; i < 120; i++) {
    stepSpringNode(node, vec3(0, 0, 0), 0.016);
  }
  assert.ok(
    Math.hypot(node.offset.x, node.offset.y, node.offset.z) < 0.002,
    'Damped spring should settle back to rest'
  );
});

test('stepVerletStrand preserves strand length and enforces head sphere collision', () => {
  const headCenter = vec3(0, 1.6, 0);
  const anchor = vec3(0, 1.7, 0.07);
  const strand = createVerletStrand(anchor, vec3(0, -1, 0), 4, 0.025, 0.2);
  const colliderRadius = 0.098;

  for (let i = 0; i < 30; i++) {
    stepVerletStrand(strand, anchor, headCenter, colliderRadius, 0.016, 1.0);
  }

  // Root remains pinned to anchor
  assert.ok(distance(strand.nodes[0], anchor) < 1e-6);

  // Total strand length stays close to 4 * 0.025 = 0.10
  const totalLen = computeStrandLength(strand.nodes);
  assert.ok(Math.abs(totalLen - 0.1) < 0.012, `Strand length should stay near 0.10m, got ${totalLen}`);

  // All free nodes stay outside or on the head collider sphere
  for (let i = 1; i < strand.nodes.length; i++) {
    const distToHead = distance(strand.nodes[i], headCenter);
    assert.ok(
      distToHead >= colliderRadius - 0.004,
      `Hair node ${i} must not clip inside skull (dist=${distToHead})`
    );
  }
});

test('SoftBodyAthletePhysics produces organic finite inertia and hair motion across a dribble cycle', () => {
  const physics = new SoftBodyAthletePhysics();
  let maxTorsoInertia = 0;
  let maxBallRipple = 0;

  for (let step = 0; step < 60; step++) {
    const phase = (step / 60) % 1;
    const pose = evaluateDribblePose(phase, 'pro', 116);
    const snap = physics.step(pose, 0.016, 'natural');

    const torsoMag = Math.hypot(snap.torsoInertia.x, snap.torsoInertia.y, snap.torsoInertia.z);
    assert.ok(Number.isFinite(torsoMag), 'Torso soft-body inertia must be finite');
    maxTorsoInertia = Math.max(maxTorsoInertia, torsoMag);
    maxBallRipple = Math.max(maxBallRipple, snap.ballRippleAmp);
    assert.equal(snap.hairStrands.length, 11, 'All 11 stylized anime hair strands must be simulated');
  }

  assert.ok(maxTorsoInertia > 0.001, 'Torso soft-body should exhibit real inertial flex during dribble');
  assert.ok(maxBallRipple > 0.5, 'Basketball soft-body impact ripple should trigger on bounce');

  // Off mode should suppress inertial flex cleanly
  const pose = evaluateDribblePose(0.24, 'pro', 116);
  physics.reset(pose);
  const offSnap = physics.step(pose, 0.016, 'off');
  assert.equal(offSnap.clothBillow, 0);
});
