/**
 * Pure TypeScript Soft-Body Physics Engine for the 3D basketball athlete.
 * Implements sub-stepped second-order spring-mass tissue/muscle inertia,
 * multi-node Verlet hair chains with skull collision, radial cloth-ring
 * deformation for jersey & shorts fabric, and radial elastic ball waves.
 *
 * 100% decoupled from Three.js for deterministic unit testing.
 */

import { Vec3, vec3, sub, add, scale, length, clamp } from './kinematics';
import { DribblePose } from './biomechanics';

export type SoftBodyMode = 'natural' | 'dynamic' | 'off';

export interface SpringNodeState {
  offset: Vec3;
  velocity: Vec3;
  stiffness: number;
  damping: number;
  maxOffset: number;
}

export function createSpringNode(
  stiffness = 140,
  damping = 14,
  maxOffset = 0.045
): SpringNodeState {
  return {
    offset: vec3(0, 0, 0),
    velocity: vec3(0, 0, 0),
    stiffness,
    damping,
    maxOffset,
  };
}

/**
 * Advances a 3D damped spring-mass node with sub-stepping for unconditional stability.
 */
export function stepSpringNode(
  node: SpringNodeState,
  externalAccel: Vec3,
  dt: number
): void {
  const safeDt = clamp(dt, 0.001, 0.08);
  const steps = Math.max(1, Math.ceil(safeDt / 0.012));
  const h = safeDt / steps;

  for (let i = 0; i < steps; i++) {
    const ax = -node.stiffness * node.offset.x - node.damping * node.velocity.x + externalAccel.x;
    const ay = -node.stiffness * node.offset.y - node.damping * node.velocity.y + externalAccel.y;
    const az = -node.stiffness * node.offset.z - node.damping * node.velocity.z + externalAccel.z;

    node.velocity.x += ax * h;
    node.velocity.y += ay * h;
    node.velocity.z += az * h;

    node.offset.x += node.velocity.x * h;
    node.offset.y += node.velocity.y * h;
    node.offset.z += node.velocity.z * h;

    const mag = Math.hypot(node.offset.x, node.offset.y, node.offset.z);
    if (mag > node.maxOffset && mag > 1e-6) {
      const s = node.maxOffset / mag;
      node.offset.x *= s;
      node.offset.y *= s;
      node.offset.z *= s;
      node.velocity.x *= 0.65;
      node.velocity.y *= 0.65;
      node.velocity.z *= 0.65;
    }
  }
}

export interface VerletStrand {
  nodes: Vec3[];
  prevNodes: Vec3[];
  segmentLen: number;
  restDir: Vec3;
  stiffness: number;
}

export function createVerletStrand(
  anchor: Vec3,
  restDir: Vec3,
  segmentCount: number,
  segmentLen: number,
  stiffness = 0.24
): VerletStrand {
  const nodes: Vec3[] = [];
  const prevNodes: Vec3[] = [];
  const dirLen = Math.hypot(restDir.x, restDir.y, restDir.z) || 1;
  const nd = vec3(restDir.x / dirLen, restDir.y / dirLen, restDir.z / dirLen);

  for (let i = 0; i <= segmentCount; i++) {
    const p = vec3(
      anchor.x + nd.x * segmentLen * i,
      anchor.y + nd.y * segmentLen * i,
      anchor.z + nd.z * segmentLen * i
    );
    nodes.push({ ...p });
    prevNodes.push({ ...p });
  }

  return {
    nodes,
    prevNodes,
    segmentLen,
    restDir: nd,
    stiffness,
  };
}

/**
 * Steps a Verlet soft-body chain (used for stylized anime hair locks) with gravity,
 * aerodynamic drag, rest-pose shape memory, length constraints, and spherical head collision.
 */
export function stepVerletStrand(
  strand: VerletStrand,
  anchorWorld: Vec3,
  headCenter: Vec3,
  colliderRadius: number,
  dt: number,
  flexScale = 1.0
): void {
  const safeDt = clamp(dt, 0.001, 0.05);
  const dtSq = safeDt * safeDt;
  const drag = 0.91;
  const gravityY = -7.8 * flexScale;

  // Pin root node to scalp anchor
  strand.nodes[0].x = anchorWorld.x;
  strand.nodes[0].y = anchorWorld.y;
  strand.nodes[0].z = anchorWorld.z;
  strand.prevNodes[0].x = anchorWorld.x;
  strand.prevNodes[0].y = anchorWorld.y;
  strand.prevNodes[0].z = anchorWorld.z;

  // Verlet integration for free strand nodes
  for (let i = 1; i < strand.nodes.length; i++) {
    const cur = strand.nodes[i];
    const prev = strand.prevNodes[i];

    const vx = (cur.x - prev.x) * drag;
    const vy = (cur.y - prev.y) * drag;
    const vz = (cur.z - prev.z) * drag;

    prev.x = cur.x;
    prev.y = cur.y;
    prev.z = cur.z;

    // Rest-pose shape retention force (gives anime hair its sculpted volume while still bouncing)
    const restX = anchorWorld.x + strand.restDir.x * strand.segmentLen * i;
    const restY = anchorWorld.y + strand.restDir.y * strand.segmentLen * i;
    const restZ = anchorWorld.z + strand.restDir.z * strand.segmentLen * i;

    const kRest = strand.stiffness / Math.max(0.45, flexScale);

    cur.x += vx + (restX - cur.x) * kRest;
    cur.y += vy + gravityY * dtSq + (restY - cur.y) * kRest;
    cur.z += vz + (restZ - cur.z) * kRest;
  }

  // Iterative distance constraints + cranium sphere collision push-out
  for (let iter = 0; iter < 4; iter++) {
    strand.nodes[0].x = anchorWorld.x;
    strand.nodes[0].y = anchorWorld.y;
    strand.nodes[0].z = anchorWorld.z;

    for (let i = 1; i < strand.nodes.length; i++) {
      const a = strand.nodes[i - 1];
      const b = strand.nodes[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dy, dz) || 1e-6;
      const diff = (dist - strand.segmentLen) / dist;

      if (i === 1) {
        b.x -= dx * diff;
        b.y -= dy * diff;
        b.z -= dz * diff;
      } else {
        a.x += dx * diff * 0.25;
        a.y += dy * diff * 0.25;
        a.z += dz * diff * 0.25;
        b.x -= dx * diff * 0.75;
        b.y -= dy * diff * 0.75;
        b.z -= dz * diff * 0.75;
      }

      // Keep hair strands outside head sphere so they never clip through the face
      const hx = b.x - headCenter.x;
      const hy = b.y - headCenter.y;
      const hz = b.z - headCenter.z;
      const hDist = Math.hypot(hx, hy, hz);
      if (hDist < colliderRadius && hDist > 1e-5) {
        const push = colliderRadius / hDist;
        b.x = headCenter.x + hx * push;
        b.y = headCenter.y + hy * push;
        b.z = headCenter.z + hz * push;
      }
    }
  }
}

export interface HairStrandSpec {
  localAnchor: Vec3;
  restDir: Vec3;
  segmentLen: number;
  baseRadius: number;
}

/**
 * Sculpted stylized anime-human hairstyle layout: layered athletic bangs framing the brow,
 * side temple locks, and flowing tapered back/crown locks.
 */
export const ANIME_HAIR_SPECS: HairStrandSpec[] = [
  // Parted side-swept upper forehead bangs (frame above eyebrows without blocking the eyes)
  { localAnchor: vec3(-0.022, 0.104, 0.068), restDir: vec3(-0.74, -0.42, 0.52), segmentLen: 0.016, baseRadius: 0.014 },
  { localAnchor: vec3(-0.048, 0.094, 0.056), restDir: vec3(-0.72, -0.58, 0.38), segmentLen: 0.017, baseRadius: 0.014 },
  { localAnchor: vec3(0.016, 0.106, 0.07), restDir: vec3(0.68, -0.44, 0.58), segmentLen: 0.016, baseRadius: 0.015 },
  { localAnchor: vec3(0.048, 0.094, 0.056), restDir: vec3(0.72, -0.58, 0.38), segmentLen: 0.017, baseRadius: 0.014 },
  // Left & Right tapered temple locks framing cheekbones cleanly outside the eyes
  { localAnchor: vec3(-0.082, 0.068, 0.024), restDir: vec3(-0.46, -0.86, 0.2), segmentLen: 0.023, baseRadius: 0.015 },
  { localAnchor: vec3(0.082, 0.068, 0.024), restDir: vec3(0.46, -0.86, 0.2), segmentLen: 0.023, baseRadius: 0.015 },
  // Crown / swept side volume locks
  { localAnchor: vec3(-0.072, 0.086, -0.024), restDir: vec3(-0.48, -0.78, -0.39), segmentLen: 0.028, baseRadius: 0.019 },
  { localAnchor: vec3(0.072, 0.086, -0.024), restDir: vec3(0.48, -0.78, -0.39), segmentLen: 0.028, baseRadius: 0.019 },
  // Flowing back athletic layered nape locks
  { localAnchor: vec3(-0.038, 0.076, -0.076), restDir: vec3(-0.22, -0.86, -0.46), segmentLen: 0.031, baseRadius: 0.021 },
  { localAnchor: vec3(0.0, 0.082, -0.084), restDir: vec3(0.0, -0.86, -0.51), segmentLen: 0.032, baseRadius: 0.022 },
  { localAnchor: vec3(0.038, 0.076, -0.076), restDir: vec3(0.22, -0.86, -0.46), segmentLen: 0.031, baseRadius: 0.021 },
];

export interface SoftBodySnapshot {
  torsoInertia: Vec3;
  pelvisInertia: Vec3;
  rightArmInertia: Vec3;
  leftArmInertia: Vec3;
  rightLegInertia: Vec3;
  leftLegInertia: Vec3;
  clothBillow: number; // 0..1 radial cloth breathing/flare on downward lunge
  ballRipplePhase: number;
  ballRippleAmp: number;
  hairStrands: Vec3[][];
}

function rotateLocalByYawPitch(v: Vec3, yaw: number, pitch: number): Vec3 {
  // Apply pitch around X, then yaw around Y
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const y1 = v.y * cp - v.z * sp;
  const z1 = v.y * sp + v.z * cp;
  const x1 = v.x;

  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  return vec3(x1 * cy + z1 * sy, y1, -x1 * sy + z1 * cy);
}

/**
 * Stateful real-time Soft-Body Physics orchestrator for the athlete.
 */
export class SoftBodyAthletePhysics {
  private torsoSpring = createSpringNode(135, 11.5, 0.048);
  private pelvisSpring = createSpringNode(115, 10.5, 0.055);
  private rightArmSpring = createSpringNode(165, 12.5, 0.042);
  private leftArmSpring = createSpringNode(165, 12.5, 0.042);
  private rightLegSpring = createSpringNode(150, 12.0, 0.042);
  private leftLegSpring = createSpringNode(150, 12.0, 0.042);

  private hairStrands: VerletStrand[] = [];
  private initialized = false;

  private prevPelvis = vec3(0, 0, 0);
  private prevTorso = vec3(0, 0, 0);
  private prevRightWrist = vec3(0, 0, 0);
  private prevLeftWrist = vec3(0, 0, 0);
  private prevRightKnee = vec3(0, 0, 0);
  private prevLeftKnee = vec3(0, 0, 0);

  private prevPelvisVel = vec3(0, 0, 0);
  private prevTorsoVel = vec3(0, 0, 0);
  private prevRightWristVel = vec3(0, 0, 0);
  private prevLeftWristVel = vec3(0, 0, 0);
  private prevRightKneeVel = vec3(0, 0, 0);
  private prevLeftKneeVel = vec3(0, 0, 0);

  private ballRippleAmp = 0;
  private ballRipplePhase = 0;
  private clothBillow = 0;

  public reset(pose: DribblePose): void {
    this.prevPelvis = { ...pose.pelvis };
    this.prevTorso = { ...pose.torsoTop };
    this.prevRightWrist = { ...pose.rightWrist };
    this.prevLeftWrist = { ...pose.leftWrist };
    this.prevRightKnee = { ...pose.rightKnee };
    this.prevLeftKnee = { ...pose.leftKnee };

    this.prevPelvisVel = vec3(0, 0, 0);
    this.prevTorsoVel = vec3(0, 0, 0);
    this.prevRightWristVel = vec3(0, 0, 0);
    this.prevLeftWristVel = vec3(0, 0, 0);
    this.prevRightKneeVel = vec3(0, 0, 0);
    this.prevLeftKneeVel = vec3(0, 0, 0);

    this.torsoSpring = createSpringNode(135, 11.5, 0.048);
    this.pelvisSpring = createSpringNode(115, 10.5, 0.055);
    this.rightArmSpring = createSpringNode(165, 12.5, 0.042);
    this.leftArmSpring = createSpringNode(165, 12.5, 0.042);
    this.rightLegSpring = createSpringNode(150, 12.0, 0.042);
    this.leftLegSpring = createSpringNode(150, 12.0, 0.042);

    this.hairStrands = ANIME_HAIR_SPECS.map((spec) => {
      const worldOffset = rotateLocalByYawPitch(spec.localAnchor, pose.headYaw, pose.headPitch);
      const anchor = add(pose.headCenter, worldOffset);
      const worldDir = rotateLocalByYawPitch(spec.restDir, pose.headYaw, pose.headPitch);
      return createVerletStrand(anchor, worldDir, 4, spec.segmentLen, 0.24);
    });

    this.ballRippleAmp = 0;
    this.ballRipplePhase = 0;
    this.clothBillow = 0;
    this.initialized = true;
  }

  public step(pose: DribblePose, dt: number, mode: SoftBodyMode = 'natural'): SoftBodySnapshot {
    if (!this.initialized) {
      this.reset(pose);
    }

    const safeDt = clamp(dt, 0.001, 0.06);
    const gain = mode === 'off' ? 0 : mode === 'dynamic' ? 1.65 : 1.0;

    // Estimate bone velocities & accelerations (inertial reaction opposes bone acceleration)
    const computeAccel = (cur: Vec3, prevPos: Vec3, prevVel: Vec3) => {
      const vx = (cur.x - prevPos.x) / safeDt;
      const vy = (cur.y - prevPos.y) / safeDt;
      const vz = (cur.z - prevPos.z) / safeDt;

      // Clamp acceleration to prevent teleport/scrubbing spikes
      const ax = clamp((vx - prevVel.x) / safeDt, -28, 28);
      const ay = clamp((vy - prevVel.y) / safeDt, -28, 28);
      const az = clamp((vz - prevVel.z) / safeDt, -28, 28);

      prevPos.x = cur.x;
      prevPos.y = cur.y;
      prevPos.z = cur.z;
      prevVel.x = vx;
      prevVel.y = vy;
      prevVel.z = vz;

      // Soft tissue lags behind acceleration -> negate acceleration
      return vec3(-ax * 0.42 * gain, -ay * 0.48 * gain, -az * 0.42 * gain);
    };

    const pelvisAccel = computeAccel(pose.pelvis, this.prevPelvis, this.prevPelvisVel);
    const torsoAccel = computeAccel(pose.torsoTop, this.prevTorso, this.prevTorsoVel);
    const rightArmAccel = computeAccel(pose.rightWrist, this.prevRightWrist, this.prevRightWristVel);
    const leftArmAccel = computeAccel(pose.leftWrist, this.prevLeftWrist, this.prevLeftWristVel);
    const rightLegAccel = computeAccel(pose.rightKnee, this.prevRightKnee, this.prevRightKneeVel);
    const leftLegAccel = computeAccel(pose.leftKnee, this.prevLeftKnee, this.prevLeftKneeVel);

    // Add subtle gravity-drop cloth impulse on hardwood impact beat
    if (pose.impactIntensity > 0.5 && gain > 0) {
      this.ballRippleAmp = Math.max(this.ballRippleAmp, pose.impactIntensity * gain);
    }
    this.ballRipplePhase += safeDt * 34;
    this.ballRippleAmp = Math.max(0, this.ballRippleAmp - safeDt * 3.8);

    stepSpringNode(this.pelvisSpring, pelvisAccel, safeDt);
    stepSpringNode(this.torsoSpring, torsoAccel, safeDt);
    stepSpringNode(this.rightArmSpring, rightArmAccel, safeDt);
    stepSpringNode(this.leftArmSpring, leftArmAccel, safeDt);
    stepSpringNode(this.rightLegSpring, rightLegAccel, safeDt);
    stepSpringNode(this.leftLegSpring, leftLegAccel, safeDt);

    // Cloth billow reacts smoothly to downward vertical speed & lateral sway
    const targetBillow =
      gain === 0
        ? 0
        : clamp(
            (Math.abs(this.prevPelvisVel.y) * 0.7 + Math.abs(this.prevPelvisVel.x) * 0.9) * gain,
            0,
            1
          );
    this.clothBillow += (targetBillow - this.clothBillow) * clamp(safeDt * 10, 0, 1);

    // Step all Verlet anime hair strands with cranium collision
    const colliderRadius = 0.098;
    const hairFlex = mode === 'off' ? 0.15 : mode === 'dynamic' ? 1.5 : 1.0;

    for (let i = 0; i < ANIME_HAIR_SPECS.length; i++) {
      const spec = ANIME_HAIR_SPECS[i];
      const strand = this.hairStrands[i];
      const worldOffset = rotateLocalByYawPitch(spec.localAnchor, pose.headYaw, pose.headPitch);
      const anchorWorld = add(pose.headCenter, worldOffset);
      strand.restDir = rotateLocalByYawPitch(spec.restDir, pose.headYaw, pose.headPitch);

      if (mode === 'off') {
        for (let n = 0; n < strand.nodes.length; n++) {
          const p = add(anchorWorld, scale(strand.restDir, strand.segmentLen * n));
          strand.nodes[n].x = p.x;
          strand.nodes[n].y = p.y;
          strand.nodes[n].z = p.z;
          strand.prevNodes[n].x = p.x;
          strand.prevNodes[n].y = p.y;
          strand.prevNodes[n].z = p.z;
        }
      } else {
        stepVerletStrand(strand, anchorWorld, pose.headCenter, colliderRadius, safeDt, hairFlex);
      }
    }

    return {
      torsoInertia: { ...this.torsoSpring.offset },
      pelvisInertia: { ...this.pelvisSpring.offset },
      rightArmInertia: { ...this.rightArmSpring.offset },
      leftArmInertia: { ...this.leftArmSpring.offset },
      rightLegInertia: { ...this.rightLegSpring.offset },
      leftLegInertia: { ...this.leftLegSpring.offset },
      clothBillow: this.clothBillow,
      ballRipplePhase: this.ballRipplePhase,
      ballRippleAmp: this.ballRippleAmp,
      hairStrands: this.hairStrands.map((s) => s.nodes),
    };
  }
}

export function computeStrandLength(nodes: Vec3[]): number {
  let total = 0;
  for (let i = 1; i < nodes.length; i++) {
    total += length(sub(nodes[i], nodes[i - 1]));
  }
  return total;
}
