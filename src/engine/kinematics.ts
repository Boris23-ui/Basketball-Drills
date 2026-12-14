/**
 * Pure 3D vector math and analytical 2-bone Inverse Kinematics (IK) solver.
 * Decoupled from Three.js for deterministic unit testing and zero-allocation evaluation.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TwoBoneIKResult {
  mid: Vec3;
  end: Vec3;
  flexionDeg: number;
}

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function length(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-8) return { x: 0, y: 1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Analytical 2-bone IK solver using the Law of Cosines.
 * Given root joint (shoulder/hip), target end-effector (wrist/ankle),
 * upper segment length L1, lower segment length L2, and a pole hint vector
 * pointing toward the desired bend plane (e.g., forward for knees, back-out for elbows).
 */
export function solveTwoBoneIK(
  root: Vec3,
  target: Vec3,
  L1: number,
  L2: number,
  poleHint: Vec3
): TwoBoneIKResult {
  const toTarget = sub(target, root);
  const rawDist = length(toTarget);

  const minReach = Math.abs(L1 - L2) + 0.015;
  const maxReach = L1 + L2 - 0.004;
  const d = clamp(rawDist, minReach, maxReach);

  const dir = rawDist > 1e-6 ? scale(toTarget, 1 / rawDist) : vec3(0, -1, 0);
  const clampedEnd = add(root, scale(dir, d));

  // Law of cosines for angle at root and interior angle at mid joint
  const cosAlpha = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  const cosGamma = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const interiorAngleDeg = (Math.acos(cosGamma) * 180) / Math.PI;
  const flexionDeg = Math.max(0, 180 - interiorAngleDeg);

  // Project poleHint onto plane perpendicular to `dir`
  const poleFromRoot = sub(poleHint, root);
  const proj = dot(poleFromRoot, dir);
  let bendDir = sub(poleFromRoot, scale(dir, proj));
  const bendLen = length(bendDir);

  if (bendLen < 1e-5) {
    // Fallback orthogonal axis if pole aligns with limb vector
    const fallback = Math.abs(dir.y) < 0.9 ? vec3(0, 1, 0) : vec3(0, 0, 1);
    bendDir = normalize(cross(fallback, dir));
  } else {
    bendDir = scale(bendDir, 1 / bendLen);
  }

  const alongDist = L1 * cosAlpha;
  const perpDist = L1 * sinAlpha;

  const mid: Vec3 = {
    x: root.x + dir.x * alongDist + bendDir.x * perpDist,
    y: root.y + dir.y * alongDist + bendDir.y * perpDist,
    z: root.z + dir.z * alongDist + bendDir.z * perpDist,
  };

  return { mid, end: clampedEnd, flexionDeg };
}
