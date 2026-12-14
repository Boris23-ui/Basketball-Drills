import test from 'node:test';
import assert from 'node:assert/strict';
import { solveTwoBoneIK, distance, vec3 } from './kinematics';
import {
  BALL_RADIUS,
  IMPACT_PHASES,
  evaluateDribblePose,
  evaluateTimingTap,
  computeFormFeedback,
  sampleBallTrajectory,
  computeResponsiveCameraPose,
} from './biomechanics';

test('solveTwoBoneIK preserves exact segment lengths and reaches target', () => {
  const root = vec3(0, 1.0, 0);
  const target = vec3(0.15, 0.45, 0.2);
  const L1 = 0.46;
  const L2 = 0.45;
  const pole = vec3(0.15, 0.7, 0.8);

  const res = solveTwoBoneIK(root, target, L1, L2, pole);

  assert.ok(Math.abs(distance(root, res.mid) - L1) < 1e-5, 'Upper segment length must match L1');
  assert.ok(Math.abs(distance(res.mid, res.end) - L2) < 1e-5, 'Lower segment length must match L2');
  assert.ok(distance(res.end, target) < 1e-5, 'Reachable end effector must hit target');
  assert.ok(res.mid.z > root.z, 'Knee pole hint must bend forward (+Z)');
  assert.ok(res.flexionDeg > 30 && res.flexionDeg < 130, 'Flexion angle should be realistic');
});

test('evaluateDribblePose is periodic, continuous, and hits floor at both impact phases', () => {
  const startPose = evaluateDribblePose(0, 'pro', 116);
  const endPose = evaluateDribblePose(0.99999, 'pro', 116);

  assert.ok(
    distance(startPose.ballPos, endPose.ballPos) < 0.01,
    'Ball trajectory must loop continuously from phase 1 back to 0'
  );

  for (const impactPhase of IMPACT_PHASES) {
    const impactPose = evaluateDribblePose(impactPhase, 'pro', 116);
    assert.ok(
      Math.abs(impactPose.ballPos.y - BALL_RADIUS) < 0.005,
      `Ball must touch hardwood (y=${BALL_RADIUS}) at phase ${impactPhase}`
    );
    assert.ok(
      Math.abs(impactPose.ballPos.x) < 0.05,
      'Ball must pass between the legs near center line at impact'
    );
    assert.ok(impactPose.impactIntensity > 0.95, 'Impact intensity should peak at floor bounce');
  }

  // Verify ball crosses cleanly from right side (-X) to left side (+X)
  const rightPocket = evaluateDribblePose(0.02, 'pro', 116);
  const leftPocket = evaluateDribblePose(0.52, 'pro', 116);
  assert.ok(rightPocket.ballPos.x < -0.25, 'Beat 1 begins in right hand pocket (-X)');
  assert.ok(leftPocket.ballPos.x > 0.25, 'Beat 2 begins in left hand pocket (+X)');
});

test('evaluateDribblePose reflects stance depth in knee flexion and coaching feedback', () => {
  const proPose = evaluateDribblePose(0.24, 'pro', 116);
  const highPose = evaluateDribblePose(0.24, 'high', 116);

  assert.ok(
    proPose.kneeFlexionDeg > highPose.kneeFlexionDeg + 15,
    'Pro Low stance should produce significantly deeper knee flexion than Upright stance'
  );

  const proFeedback = computeFormFeedback(proPose, 'pro');
  const highFeedback = computeFormFeedback(highPose, 'high');
  assert.equal(proFeedback.postureStatus, 'Optimal');
  assert.equal(highFeedback.postureStatus, 'Too High');
  assert.ok(proFeedback.stanceScore > highFeedback.stanceScore);
});

test('evaluateTimingTap grades perfect, early, and late taps accurately', () => {
  const perfect = evaluateTimingTap(0.24, 120);
  assert.equal(perfect.grade, 'perfect');
  assert.equal(perfect.deltaMs, 0);

  const early = evaluateTimingTap(0.1, 120);
  assert.equal(early.grade, 'early');
  assert.ok(early.deltaMs < 0);

  const late = evaluateTimingTap(0.39, 120);
  assert.equal(late.grade, 'late');
  assert.ok(late.deltaMs > 0);
});

test('sampleBallTrajectory returns finite figure-8 coordinates', () => {
  const pts = sampleBallTrajectory('pro', 64);
  assert.equal(pts.length, 65);
  for (const p of pts) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    assert.ok(p.y >= BALL_RADIUS - 1e-4, 'Ball must never clip below the floor');
  }
});

test('computeResponsiveCameraPose pulls camera back on narrow portrait phone screens', () => {
  const basePos = [0.34, 1.24, 3.92] as const;
  const baseTarget = [0, 0.78, 0.04] as const;

  const desktop = computeResponsiveCameraPose(basePos, baseTarget, 1440 / 900);
  const phone = computeResponsiveCameraPose(basePos, baseTarget, 390 / 844);

  assert.equal(desktop.pos[2], basePos[2]);
  assert.ok(phone.pos[2] > desktop.pos[2] + 1.0, 'Phone portrait camera must pull back to fit full stance');
  assert.ok(phone.target[1] < desktop.target[1], 'Phone portrait target should nudge down for thumb bar clearance');
});

test('evaluateDribblePose locks active hand contact point onto basketball sphere with realistic finger curl', () => {
  const pocketPose = evaluateDribblePose(0.05, 'pro', 116);
  const rc = pocketPose.rightHandContact;
  assert.equal(rc.contactWeight, 1, 'Right hand should be in full pocket contact at phase 0.05');

  const contactDist = distance(rc.ballContactPoint, pocketPose.ballPos);
  assert.ok(
    Math.abs(contactDist - BALL_RADIUS) < 1e-4,
    `Hand contact point must lie exactly on basketball sphere (got ${contactDist})`
  );

  const wristDist = distance(pocketPose.rightWrist, pocketPose.ballPos);
  assert.ok(
    wristDist > BALL_RADIUS + 0.01 && wristDist < BALL_RADIUS + 0.14,
    `Active wrist must sit cleanly outside the leather surface (got ${wristDist})`
  );
  assert.ok(rc.fingerCurl > 0.45 && rc.fingerSpread > 0.75, 'Pocket hand must spread and curl around the ball');

  const fb = computeFormFeedback(pocketPose, 'pro');
  assert.ok(fb.handContactLabel.includes('Right'), 'Form feedback should reflect active right-hand wrap');
});


