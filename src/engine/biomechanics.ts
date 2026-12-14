/**
 * Pure biomechanics, between-the-legs dribble trajectory, posture model,
 * and interactive rhythm/form feedback engine.
 *
 * Coordinate convention (right-handed, Three.js):
 *   +Y = Up (y = 0 is hardwood floor)
 *   +Z = Athlete facing forward (toward camera)
 *   -X = Athlete's RIGHT side (viewer's left)
 *   +X = Athlete's LEFT side (viewer's right)
 */

import {
  Vec3,
  vec3,
  add,
  scale,
  normalize,
  lerp,
  lerpVec3,
  clamp,
  smoothstep,
  smootherstep,
  solveTwoBoneIK,
} from './kinematics';

export type StancePreset = 'pro' | 'mid' | 'high';
export type CameraPreset = 'portrait' | 'side' | 'pocket' | 'top';
export type TimingGrade = 'perfect' | 'good' | 'early' | 'late';

export const BALL_RADIUS = 0.121; // Regulation NBA size 7 basketball radius (meters)
export const IMPACT_PHASES = [0.24, 0.74] as const;

// 6'8" NBA All-Star wing proportions (long fluid wingspan, athletic legs, natural head scale)
export const ATHLETE_DIMS = {
  footHeight: 0.095,
  shinLength: 0.465,
  thighLength: 0.475,
  hipHalfWidth: 0.118,
  torsoLength: 0.525,
  shoulderHalfWidth: 0.198,
  upperArmLength: 0.345,
  forearmLength: 0.305,
  neckLength: 0.068,
  headRadius: 0.108,
} as const;

export interface StanceConfig {
  id: StancePreset;
  label: string;
  baseHipY: number;
  stanceHalfWidth: number;
  strideDepth: number;
  torsoPitchRad: number;
  pocketY: number;
  pocketX: number;
}

export const STANCE_CONFIGS: Record<StancePreset, StanceConfig> = {
  pro: {
    id: 'pro',
    label: 'Pro Low',
    baseHipY: 0.835,
    stanceHalfWidth: 0.315,
    strideDepth: 0.265,
    torsoPitchRad: 0.38,
    pocketY: 0.635,
    pocketX: 0.355,
  },
  mid: {
    id: 'mid',
    label: 'Balanced',
    baseHipY: 0.905,
    stanceHalfWidth: 0.27,
    strideDepth: 0.22,
    torsoPitchRad: 0.27,
    pocketY: 0.715,
    pocketX: 0.34,
  },
  high: {
    id: 'high',
    label: 'Upright',
    baseHipY: 0.968,
    stanceHalfWidth: 0.22,
    strideDepth: 0.16,
    torsoPitchRad: 0.14,
    pocketY: 0.81,
    pocketX: 0.32,
  },
};

export type HandContactPhase =
  | 'pocket-wrap'
  | 'push-snap'
  | 'release-follow'
  | 'catch-cushion'
  | 'off-hand-ready';

export interface HandContactState {
  /** 0 = off-ball, 1 = full fingertip & upper-palm contact on basketball surface */
  contactWeight: number;
  /** Exact 3D point on the outer basketball sphere where palm center meets leather */
  ballContactPoint: Vec3;
  /** Outward unit normal on the basketball sphere at the contact point */
  ballSurfaceNormal: Vec3;
  /** 0 = narrow relaxed fingers, 1 = wide athletic NBA hand splay wrapping the sphere */
  fingerSpread: number;
  /** 0 = extended release fingers, 1 = full spherical ball wrap curl */
  fingerCurl: number;
  /** Wrist flexion radians (+ = loaded cocked wrist, - = crisp gooseneck follow-through snap) */
  wristFlex: number;
  contactPhase: HandContactPhase;
}

export interface DribblePose {
  phase: number;
  activeHand: 'right' | 'left';
  pelvis: Vec3;
  pelvisYaw: number;
  torsoTop: Vec3;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  headCenter: Vec3;
  headYaw: number;
  headPitch: number;
  // Legs (right = -X, left = +X)
  rightHip: Vec3;
  rightKnee: Vec3;
  rightAnkle: Vec3;
  rightFootYaw: number;
  leftHip: Vec3;
  leftKnee: Vec3;
  leftAnkle: Vec3;
  leftFootYaw: number;
  // Arms & articulated hand-to-ball contact physics
  rightShoulder: Vec3;
  rightElbow: Vec3;
  rightWrist: Vec3;
  leftShoulder: Vec3;
  leftElbow: Vec3;
  leftWrist: Vec3;
  rightHandContact: HandContactState;
  leftHandContact: HandContactState;
  // Basketball
  ballPos: Vec3;
  ballScale: Vec3;
  ballSpinAxis: Vec3;
  ballSpinAngle: number;
  impactIntensity: number; // 0..1 spike right at floor contact
  // Biomechanical readouts
  kneeFlexionDeg: number;
  pocketHeightCm: number;
  hipDropCm: number;
  ballSpeedMs: number;
}

export interface TimingFeedback {
  grade: TimingGrade;
  deltaMs: number;
  label: string;
  cue: string;
}

export interface FormFeedbackSummary {
  stanceScore: number; // 0..100
  kneeAngleDeg: number;
  pocketHeightCm: number;
  postureStatus: 'Optimal' | 'Moderate' | 'Too High';
  coachingCue: string;
  activePhaseLabel: string;
  handContactLabel: string;
}

/**
 * Evaluates a single half-cycle (s in [0, 1)) for ball trajectory and hand contact.
 * direction = +1 means Right (-X) -> Left (+X); direction = -1 means Left (+X) -> Right (-X).
 */
function evaluateHalfCycleBall(
  s: number,
  direction: 1 | -1,
  cfg: StanceConfig
): {
  pos: Vec3;
  scale: Vec3;
  impactIntensity: number;
  pushHandWeight: number;
  catchHandWeight: number;
  verticalSpeed: number;
} {
  const startX = -direction * cfg.pocketX;
  const endX = direction * cfg.pocketX;
  const pocketY = cfg.pocketY;
  const pocketZ = 0.16;
  const bounceX = direction * 0.01;
  const bounceZ = 0.03;

  const releaseS = 0.17;
  const impactS = 0.48;
  const peakCatchS = 0.87;

  let x = startX;
  let y = pocketY;
  let z = pocketZ;
  let verticalSpeed = 0;

  if (s < releaseS) {
    // Load & downward wrist coil inside pocket
    const t = smoothstep(0, releaseS, s);
    x = lerp(startX, startX * 0.88, t);
    y = lerp(pocketY, pocketY - 0.09, t * t);
    z = lerp(pocketZ, pocketZ - 0.02, t);
    verticalSpeed = -2.2 * t;
  } else if (s < impactS) {
    // High-velocity downward push toward center sweet spot between legs
    const t = (s - releaseS) / (impactS - releaseS);
    const accelT = t * (0.65 + 0.35 * t);
    x = lerp(startX * 0.88, bounceX, smootherstep(0, 1, t));
    y = lerp(pocketY - 0.09, BALL_RADIUS, accelT);
    z = lerp(pocketZ - 0.02, bounceZ, smoothstep(0, 1, t));
    verticalSpeed = -(pocketY - BALL_RADIUS) * (3.5 + 2.5 * t);
  } else if (s < peakCatchS) {
    // Crisp ballistic rebound rising through the leg gap into opposite pocket
    const t = (s - impactS) / (peakCatchS - impactS);
    // Decelerating parabolic arc: 1 - (1 - t)^2
    const riseCurve = 1 - (1 - t) * (1 - t);
    x = lerp(bounceX, endX * 0.96, smoothstep(0, 1, t));
    y = lerp(BALL_RADIUS, pocketY + 0.02, riseCurve);
    // Slight arc toward front pocket after passing between legs
    z = lerp(bounceZ, pocketZ, smoothstep(0.1, 0.95, t));
    verticalSpeed = (pocketY - BALL_RADIUS) * 4.2 * (1 - t);
  } else {
    // Receiving hand cushion & smooth settle back to pocketY with zero slope at s = 1
    const t = smootherstep(peakCatchS, 1, s);
    x = lerp(endX * 0.96, endX, t);
    y = lerp(pocketY + 0.02, pocketY, t);
    z = pocketZ;
    verticalSpeed = -0.3 * Math.sin(t * Math.PI);
  }

  // Elastic micro-compression at hardwood contact
  const impactDist = Math.abs(s - impactS);
  const impactWindow = 0.042;
  const impactIntensity =
    impactDist < impactWindow ? Math.cos((impactDist / impactWindow) * (Math.PI * 0.5)) : 0;
  const squashY = 1 - 0.14 * impactIntensity;
  const stretchXZ = 1 + 0.075 * impactIntensity;

  // Hand-to-ball tracking weights (0..1)
  const pushHandWeight =
    s < releaseS
      ? 1
      : s < impactS
        ? 1 - smoothstep(releaseS, releaseS + 0.18, s)
        : 0;
  const catchHandWeight =
    s > impactS + 0.18 ? smoothstep(impactS + 0.18, peakCatchS - 0.08, s) : 0;

  return {
    pos: vec3(x, y, z),
    scale: vec3(stretchXZ, squashY, stretchXZ),
    impactIntensity,
    pushHandWeight,
    catchHandWeight,
    verticalSpeed,
  };
}

/**
 * Evaluates the full 3D motion-capture skeleton and basketball state for any phase u in [0, 1).
 * Guaranteed continuous and periodic at u = 0 and u = 1.
 */
export function evaluateDribblePose(
  rawPhase: number,
  stance: StancePreset = 'pro',
  tempoBpm: number = 116
): DribblePose {
  const phase = ((rawPhase % 1) + 1) % 1;
  const cfg = STANCE_CONFIGS[stance];

  // Beat 1: u in [0, 0.5) => Right (-X) -> Left (+X)
  // Beat 2: u in [0.5, 1.0) => Left (+X) -> Right (-X)
  const isBeat1 = phase < 0.5;
  const s = isBeat1 ? phase * 2 : (phase - 0.5) * 2;
  const direction: 1 | -1 = isBeat1 ? 1 : -1;

  const ball = evaluateHalfCycleBall(s, direction, cfg);

  // Smooth alternating scissor stance factor: +1 = Left foot forward, -1 = Right foot forward
  // Transitions smoothly during the catch/load window around phase 0.45..0.55 and 0.95..0.05
  let leadLeftFactor: number;
  if (phase < 0.43) {
    leadLeftFactor = 1;
  } else if (phase < 0.57) {
    leadLeftFactor = lerp(1, -1, smootherstep(0.43, 0.57, phase));
  } else if (phase < 0.93) {
    leadLeftFactor = -1;
  } else {
    leadLeftFactor = lerp(-1, 1, smootherstep(0.93, 1.0, phase));
  }

  // Subtle foot lift strictly during the quick scissor switch (keeps feet 100% planted during bounce!)
  const switchLift1 =
    phase > 0.43 && phase < 0.57 ? Math.sin(((phase - 0.43) / 0.14) * Math.PI) * 0.032 : 0;
  const switchLift2 =
    phase > 0.93 ? Math.sin(((phase - 0.93) / 0.07) * Math.PI * 0.5) * 0.032 : 0;
  const footSwitchLift = Math.max(switchLift1, switchLift2);

  // Planted ankles (bottom of shoe sits flush on y = 0 -> ankle joint at footHeight)
  const leftAnkle = vec3(
    cfg.stanceHalfWidth + 0.025 * Math.max(0, leadLeftFactor),
    ATHLETE_DIMS.footHeight + footSwitchLift * (leadLeftFactor > 0 ? 0.5 : 1),
    cfg.strideDepth * leadLeftFactor
  );
  const rightAnkle = vec3(
    -cfg.stanceHalfWidth - 0.025 * Math.max(0, -leadLeftFactor),
    ATHLETE_DIMS.footHeight + footSwitchLift * (leadLeftFactor < 0 ? 0.5 : 1),
    -cfg.strideDepth * leadLeftFactor
  );

  // Authentic outward athletic toe splay
  const leftFootYaw = 0.22 + 0.06 * leadLeftFactor;
  const rightFootYaw = -0.22 + 0.06 * leadLeftFactor;

  // Pelvis rhythmic load-and-drive: dips slightly on the pound, rises subtly on the scissor exchange
  const rhythmDip = -0.042 * Math.sin(s * Math.PI) * (stance === 'high' ? 0.45 : 1);
  // Subtle lateral weight shift following the ball & lead hip
  const lateralShift = Math.cos(phase * Math.PI * 2) * -0.048;
  const pelvisZ = -0.055 + 0.02 * Math.sin(s * Math.PI);
  const pelvis = vec3(lateralShift, cfg.baseHipY + rhythmDip, pelvisZ);

  // Pelvis yaw turns slightly open toward the lead foot
  const pelvisYaw = -leadLeftFactor * 0.24;
  const cosPY = Math.cos(pelvisYaw);
  const sinPY = Math.sin(pelvisYaw);

  const rightHip = vec3(
    pelvis.x - ATHLETE_DIMS.hipHalfWidth * cosPY,
    pelvis.y - 0.03,
    pelvis.z + ATHLETE_DIMS.hipHalfWidth * sinPY
  );
  const leftHip = vec3(
    pelvis.x + ATHLETE_DIMS.hipHalfWidth * cosPY,
    pelvis.y - 0.03,
    pelvis.z - ATHLETE_DIMS.hipHalfWidth * sinPY
  );

  // Solve 2-bone analytical IK for both legs (knees bend naturally forward-outward)
  const rightKneePole = vec3(rightAnkle.x - 0.16, pelvis.y * 0.55, rightAnkle.z + 0.65);
  const leftKneePole = vec3(leftAnkle.x + 0.16, pelvis.y * 0.55, leftAnkle.z + 0.65);

  const rightLegIK = solveTwoBoneIK(
    rightHip,
    rightAnkle,
    ATHLETE_DIMS.thighLength,
    ATHLETE_DIMS.shinLength,
    rightKneePole
  );
  const leftLegIK = solveTwoBoneIK(
    leftHip,
    leftAnkle,
    ATHLETE_DIMS.thighLength,
    ATHLETE_DIMS.shinLength,
    leftKneePole
  );

  // Torso pitch, athletic counter-rotation (yaw), and shoulder drop (roll)
  const torsoPitch = cfg.torsoPitchRad + 0.055 * Math.sin(s * Math.PI);
  // Counter-rotate shoulders slightly into the active dribble push
  const activePushImpulse = Math.sin(clamp((s - 0.05) / 0.48, 0, 1) * Math.PI);
  const torsoYaw = pelvisYaw * 0.45 + direction * 0.14 * activePushImpulse;
  const torsoRoll = -direction * 0.065 * Math.sin(s * Math.PI);

  // Compute upper torso anchor (sternum / shoulder midpoint) from pelvis
  const torsoTop = vec3(
    pelvis.x + Math.sin(torsoRoll) * ATHLETE_DIMS.torsoLength * 0.65,
    pelvis.y + Math.cos(torsoPitch) * ATHLETE_DIMS.torsoLength,
    pelvis.z + Math.sin(torsoPitch) * ATHLETE_DIMS.torsoLength
  );

  const cosTY = Math.cos(torsoYaw);
  const sinTY = Math.sin(torsoYaw);
  const shW = ATHLETE_DIMS.shoulderHalfWidth;

  const rightShoulder = vec3(
    torsoTop.x - shW * cosTY,
    torsoTop.y - 0.056 - Math.sin(torsoRoll) * shW,
    torsoTop.z + shW * sinTY
  );
  const leftShoulder = vec3(
    torsoTop.x + shW * cosTY,
    torsoTop.y - 0.056 + Math.sin(torsoRoll) * shW,
    torsoTop.z - shW * sinTY
  );

  // Head stays UP scanning the court (counter-pitched against torso lean)
  const headCenter = vec3(
    torsoTop.x,
    torsoTop.y + ATHLETE_DIMS.neckLength + ATHLETE_DIMS.headRadius * 0.82,
    torsoTop.z + 0.036
  );
  const headYaw = -torsoYaw * 0.45;
  const headPitch = 0.04; // Eyes up on the defender/rim

  // Compute exact spherical contact normals & wrist targets so articulated 5-finger hands wrap onto the leather!
  // Pushing hand rolls from top-outside pocket hemisphere onto top-back push hemisphere before snapping off.
  const pushRollT = smoothstep(0.02, 0.24, s);
  const pushNormal = normalize(
    vec3(
      -direction * lerp(0.32, 0.56, pushRollT),
      lerp(0.9, 0.74, pushRollT),
      lerp(0.28, 0.36, pushRollT)
    )
  );
  const catchNormal = normalize(vec3(direction * 0.36, 0.87, 0.33));

  const pushContactPoint = add(ball.pos, scale(pushNormal, BALL_RADIUS));
  const catchContactPoint = add(ball.pos, scale(catchNormal, BALL_RADIUS));

  // Offset wrist ~7.8cm back-and-slightly-above the palm contact center so fingers curve forward over the ball
  const computeWristForBallContact = (
    contactPt: Vec3,
    normal: Vec3,
    sideSign: 1 | -1
  ): Vec3 => {
    const heelBack = normalize(vec3(sideSign * 0.42, 0.36, -0.83));
    return add(add(contactPt, scale(normal, 0.017)), scale(heelBack, 0.072));
  };

  const pushWristOnBall = computeWristForBallContact(
    pushContactPoint,
    pushNormal,
    direction === 1 ? -1 : 1
  );
  const catchWristOnBall = computeWristForBallContact(
    catchContactPoint,
    catchNormal,
    direction === 1 ? 1 : -1
  );

  // Neutral guard-hand ready positions
  const rightReady = vec3(-cfg.pocketX - 0.055, cfg.pocketY + 0.145, 0.23);
  const leftReady = vec3(cfg.pocketX + 0.055, cfg.pocketY + 0.145, 0.23);

  // Follow-through hand position right after pushing the ball through the legs
  const pushFollowPos = vec3(-direction * 0.175, cfg.pocketY - 0.14, 0.14);

  let rightWristTarget: Vec3;
  let leftWristTarget: Vec3;

  // Articulated finger curl/spread/wrist-flexion profiles for pushing & catching hands
  const releaseSnapPulse =
    s >= 0.14 && s <= 0.48 ? Math.sin(clamp((s - 0.14) / 0.34, 0, 1) * Math.PI) : 0;

  const pushContactState: HandContactState = {
    contactWeight: ball.pushHandWeight,
    ballContactPoint: pushContactPoint,
    ballSurfaceNormal: pushNormal,
    fingerSpread: lerp(0.42, 0.92, Math.max(ball.pushHandWeight, releaseSnapPulse * 0.7)),
    fingerCurl:
      ball.pushHandWeight > 0.35
        ? lerp(0.46, 0.64, ball.pushHandWeight)
        : lerp(0.32, 0.14, releaseSnapPulse),
    wristFlex:
      ball.pushHandWeight > 0.65
        ? lerp(0.28, -0.25, pushRollT)
        : lerp(0.05, -0.68, releaseSnapPulse),
    contactPhase:
      ball.pushHandWeight > 0.85
        ? 'pocket-wrap'
        : ball.pushHandWeight > 0.18
          ? 'push-snap'
          : releaseSnapPulse > 0.2
            ? 'release-follow'
            : 'off-hand-ready',
  };

  const catchAnticipate = smoothstep(0.42, 0.72, s);
  const catchContactState: HandContactState = {
    contactWeight: ball.catchHandWeight,
    ballContactPoint: catchContactPoint,
    ballSurfaceNormal: catchNormal,
    fingerSpread: lerp(0.45, 0.96, Math.max(catchAnticipate * 0.85, ball.catchHandWeight)),
    fingerCurl: lerp(0.24, 0.62, ball.catchHandWeight),
    wristFlex: lerp(0.08, 0.32, ball.catchHandWeight),
    contactPhase: ball.catchHandWeight > 0.2 ? 'catch-cushion' : 'off-hand-ready',
  };

  let rightHandContact: HandContactState;
  let leftHandContact: HandContactState;

  if (isBeat1) {
    // Beat 1: Right pushes, Left catches
    const rightFree =
      s < 0.65
        ? lerpVec3(pushFollowPos, rightReady, smoothstep(0.32, 0.68, s))
        : rightReady;
    rightWristTarget = lerpVec3(rightFree, pushWristOnBall, ball.pushHandWeight);

    const leftAwait = vec3(cfg.pocketX, cfg.pocketY - 0.03, 0.19);
    const leftPre = lerpVec3(leftReady, leftAwait, smoothstep(0.12, 0.56, s));
    leftWristTarget = lerpVec3(leftPre, catchWristOnBall, ball.catchHandWeight);

    rightHandContact = pushContactState;
    leftHandContact = catchContactState;
  } else {
    // Beat 2: Left pushes, Right catches
    const leftFree =
      s < 0.65
        ? lerpVec3(pushFollowPos, leftReady, smoothstep(0.32, 0.68, s))
        : leftReady;
    leftWristTarget = lerpVec3(leftFree, pushWristOnBall, ball.pushHandWeight);

    const rightAwait = vec3(-cfg.pocketX, cfg.pocketY - 0.03, 0.19);
    const rightPre = lerpVec3(rightReady, rightAwait, smoothstep(0.12, 0.56, s));
    rightWristTarget = lerpVec3(rightPre, catchWristOnBall, ball.catchHandWeight);

    leftHandContact = pushContactState;
    rightHandContact = catchContactState;
  }

  // Elbow pole vectors point outward and slightly back for athletic basketball posture
  const rightElbowPole = vec3(rightShoulder.x - 0.42, rightShoulder.y - 0.08, rightShoulder.z - 0.34);
  const leftElbowPole = vec3(leftShoulder.x + 0.42, leftShoulder.y - 0.08, leftShoulder.z - 0.34);

  const rightArmIK = solveTwoBoneIK(
    rightShoulder,
    rightWristTarget,
    ATHLETE_DIMS.upperArmLength,
    ATHLETE_DIMS.forearmLength,
    rightElbowPole
  );
  const leftArmIK = solveTwoBoneIK(
    leftShoulder,
    leftWristTarget,
    ATHLETE_DIMS.upperArmLength,
    ATHLETE_DIMS.forearmLength,
    leftElbowPole
  );

  // Spin dynamics: ball rotates naturally around travel perpendicular axis
  const ballSpinAxis = vec3(0.25, 0.15, direction);
  const ballSpinAngle = phase * Math.PI * 10;

  const avgKneeFlexion = (rightLegIK.flexionDeg + leftLegIK.flexionDeg) * 0.5;
  const beatsPerSecond = tempoBpm / 60;
  const ballSpeedMs = Math.abs(ball.verticalSpeed) * (beatsPerSecond / 1.8);

  return {
    phase,
    activeHand: isBeat1 ? 'right' : 'left',
    pelvis,
    pelvisYaw,
    torsoTop,
    torsoPitch,
    torsoYaw,
    torsoRoll,
    headCenter,
    headYaw,
    headPitch,
    rightHip,
    rightKnee: rightLegIK.mid,
    rightAnkle: rightLegIK.end,
    rightFootYaw,
    leftHip,
    leftKnee: leftLegIK.mid,
    leftAnkle: leftLegIK.end,
    leftFootYaw,
    rightShoulder,
    rightElbow: rightArmIK.mid,
    rightWrist: rightArmIK.end,
    leftShoulder,
    leftElbow: leftArmIK.mid,
    leftWrist: leftArmIK.end,
    rightHandContact,
    leftHandContact,
    ballPos: ball.pos,
    ballScale: ball.scale,
    ballSpinAxis,
    ballSpinAngle,
    impactIntensity: ball.impactIntensity,
    kneeFlexionDeg: Math.round(avgKneeFlexion),
    pocketHeightCm: Math.round(cfg.pocketY * 100),
    hipDropCm: Math.round((1.005 - pelvis.y) * 100),
    ballSpeedMs: Number(ballSpeedMs.toFixed(1)),
  };
}

/**
 * Generates sample points along the full between-the-legs figure-8 ball arc
 * for rendering the translucent motion-capture trajectory curve.
 */
export function sampleBallTrajectory(
  stance: StancePreset = 'pro',
  samples: number = 96
): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const pose = evaluateDribblePose(u, stance);
    pts.push(pose.ballPos);
  }
  return pts;
}

/**
 * Evaluates a user's interactive rhythm tap against the nearest hardwood bounce phase.
 * Each full cycle (phase 0..1) contains 2 bounces (at 0.24 and 0.74).
 */
export function evaluateTimingTap(phase: number, tempoBpm: number): TimingFeedback {
  const u = ((phase % 1) + 1) % 1;
  // Duration of one full 2-beat cycle in milliseconds
  const beatDurationMs = (60 / tempoBpm) * 1000;
  const cycleDurationMs = beatDurationMs * 2;

  // Find signed phase offset to nearest impact (negative = early, positive = late)
  let bestSignedDelta = 1;
  for (const impactU of IMPACT_PHASES) {
    let diff = u - impactU;
    if (diff > 0.5) diff -= 1;
    if (diff < -0.5) diff += 1;
    if (Math.abs(diff) < Math.abs(bestSignedDelta)) {
      bestSignedDelta = diff;
    }
  }

  const deltaMs = Math.round(bestSignedDelta * cycleDurationMs);
  const absMs = Math.abs(deltaMs);

  if (absMs <= 55) {
    return {
      grade: 'perfect',
      deltaMs,
      label: 'Perfect',
      cue: `Locked to bounce · ${deltaMs >= 0 ? '+' : ''}${deltaMs} ms`,
    };
  }
  if (absMs <= 125) {
    return {
      grade: 'good',
      deltaMs,
      label: 'On Rhythm',
      cue: `Clean pocket · ${deltaMs >= 0 ? '+' : ''}${deltaMs} ms`,
    };
  }
  if (deltaMs < 0) {
    return {
      grade: 'early',
      deltaMs,
      label: 'Early',
      cue: `Let the ball load — snap ${absMs} ms later`,
    };
  }
  return {
    grade: 'late',
    deltaMs,
    label: 'Late',
    cue: `Drive the wrist down ${absMs} ms earlier`,
  };
}

/**
 * Computes concise, actionable live biomechanical form feedback.
 */
export function computeFormFeedback(
  pose: DribblePose,
  stance: StancePreset
): FormFeedbackSummary {
  const s = (pose.phase % 0.5) * 2;
  let activePhaseLabel = 'Pocket Load';
  if (s >= 0.17 && s < 0.44) activePhaseLabel = 'Pound Through';
  else if (s >= 0.44 && s < 0.54) activePhaseLabel = 'Floor Impact';
  else if (s >= 0.54 && s < 0.85) activePhaseLabel = 'Cross Rebound';
  else if (s >= 0.85) activePhaseLabel = 'Catch & Shift';

  const rC = pose.rightHandContact;
  const lC = pose.leftHandContact;
  const dominant = rC.contactWeight >= lC.contactWeight ? { side: 'Right', state: rC } : { side: 'Left', state: lC };
  let handContactLabel = 'Open Flight';
  if (dominant.state.contactWeight > 0.75) {
    handContactLabel =
      dominant.state.contactPhase === 'catch-cushion'
        ? `${dominant.side} Catch Wrap`
        : `${dominant.side} Finger Wrap`;
  } else if (dominant.state.contactWeight > 0.18) {
    handContactLabel = `${dominant.side} Wrist Snap`;
  }

  if (stance === 'pro') {
    return {
      stanceScore: 96,
      kneeAngleDeg: pose.kneeFlexionDeg,
      pocketHeightCm: pose.pocketHeightCm,
      postureStatus: 'Optimal',
      coachingCue: 'Wide finger pads on the leather — crisp gooseneck snap through the gap.',
      activePhaseLabel,
      handContactLabel,
    };
  }

  if (stance === 'mid') {
    return {
      stanceScore: 84,
      kneeAngleDeg: pose.kneeFlexionDeg,
      pocketHeightCm: pose.pocketHeightCm,
      postureStatus: 'Moderate',
      coachingCue: 'Good control — drop hips 7 cm lower for faster crossover burst.',
      activePhaseLabel,
      handContactLabel,
    };
  }

  return {
    stanceScore: 62,
    kneeAngleDeg: pose.kneeFlexionDeg,
    pocketHeightCm: pose.pocketHeightCm,
    postureStatus: 'Too High',
    coachingCue: 'Stance too tall — bend knees past 40° to keep the bounce tight.',
    activePhaseLabel,
    handContactLabel,
  };
}

/**
 * Computes responsive camera position & target offset so narrow vertical phone
 * screens (9:16 portrait) frame the entire athlete head-to-sneakers above the
 * bottom thumb bar without horizontal cropping.
 */
export function computeResponsiveCameraPose(
  basePos: readonly [number, number, number],
  baseTarget: readonly [number, number, number],
  aspect: number
): { pos: [number, number, number]; target: [number, number, number] } {
  const safeAspect = clamp(aspect, 0.38, 2.4);
  if (safeAspect >= 0.85) {
    return {
      pos: [basePos[0], basePos[1], basePos[2]],
      target: [baseTarget[0], baseTarget[1], baseTarget[2]],
    };
  }

  // Pull back smoothly along the view ray as screen narrows to portrait phone (e.g., 390x844 => 0.46)
  const narrowT = clamp((0.85 - safeAspect) / (0.85 - 0.44), 0, 1);
  const distMultiplier = 1 + narrowT * 0.42;

  const dx = basePos[0] - baseTarget[0];
  const dy = basePos[1] - baseTarget[1];
  const dz = basePos[2] - baseTarget[2];

  // Shift target slightly downward so athlete centers cleanly in the upper 82% above thumb controls
  const targetYShift = -0.06 * narrowT;

  return {
    pos: [
      baseTarget[0] + dx * distMultiplier,
      baseTarget[1] + targetYShift + dy * distMultiplier,
      baseTarget[2] + dz * distMultiplier,
    ],
    target: [baseTarget[0], baseTarget[1] + targetYShift, baseTarget[2]],
  };
}

