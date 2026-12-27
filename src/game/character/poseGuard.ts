import * as THREE from 'three';
import type { CharacterRig } from './types';

/**
 * Canonical 26-bone local rest offsets shared by CharacterRig and GlbCharacterVisualsHandle.
 * Locking non-pelvis bone positions to these exact values every frame prevents any bone length
 * drift, elongation, or skinning shear across Knight, Elf, Mage, Seraph, and .glb armor sets.
 */
export const CANONICAL_SKELETON_OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0.94, 0], // 0: pelvis
  [0, 0.14, 0], // 1: waist
  [0, 0.2, 0], // 2: chest
  [0, 0.305, 0.005], // 3: neck
  [0, 0.092, 0.01], // 4: head
  [-0.24, 0.18, -0.01], // 5: leftShoulder
  [0, -0.265, 0], // 6: leftElbow
  [0, -0.35, 0.025], // 7: leftWrist
  [0.24, 0.18, -0.01], // 8: rightShoulder
  [0, -0.265, 0], // 9: rightElbow
  [0, -0.35, 0.025], // 10: rightWrist
  [-0.104, -0.02, 0], // 11: leftHip
  [0, -0.46, 0], // 12: leftKnee
  [0, -0.4, 0], // 13: leftAnkle
  [0.104, -0.02, 0], // 14: rightHip
  [0, -0.46, 0], // 15: rightKnee
  [0, -0.4, 0], // 16: rightAnkle
  [-0.042, 0.035, -0.105], // 17: leftWingRoot
  [-0.34, 0.16, -0.01], // 18: leftWingMid
  [-0.35, 0.06, 0], // 19: leftWingTip
  [0.042, 0.035, -0.105], // 20: rightWingRoot
  [0.34, 0.16, -0.01], // 21: rightWingMid
  [0.35, 0.06, 0], // 22: rightWingTip
  [0, 0.272, -0.184], // 23: capeUpper
  [0, -0.34, -0.01], // 24: capeMid
  [0, -0.36, 0], // 25: capeLower
];

const BONE_L_WING_ROOT = 17;
const BONE_R_WING_ROOT = 20;

export function sanitizeFinite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

export function wrapSignedAngle(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function sanitizeQuaternion(q: THREE.Quaternion): void {
  if (
    !Number.isFinite(q.x) ||
    !Number.isFinite(q.y) ||
    !Number.isFinite(q.z) ||
    !Number.isFinite(q.w)
  ) {
    q.identity();
    return;
  }
  const lenSq = q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w;
  if (lenSq < 1e-8) {
    q.identity();
  } else if (Math.abs(lenSq - 1) > 1e-4) {
    q.normalize();
  }
}

/**
 * Enforces rigid unit scale (1, 1, 1) and canonical rest bone lengths on the 26-bone GLB skeleton.
 * Only the two wing root bones are permitted uniform spread scaling during Seraphic bloom.
 */
export function lockSkeletonRestTransforms(
  bones: readonly THREE.Bone[],
  leftWingScale: number,
  rightWingScale: number,
): void {
  const count = Math.min(bones.length, CANONICAL_SKELETON_OFFSETS.length);
  for (let i = 0; i < count; i++) {
    const bone = bones[i];
    if (i > 0) {
      const off = CANONICAL_SKELETON_OFFSETS[i];
      bone.position.set(off[0], off[1], off[2]);
    }
    sanitizeQuaternion(bone.quaternion);
    if (i === BONE_L_WING_ROOT) {
      bone.scale.setScalar(THREE.MathUtils.clamp(sanitizeFinite(leftWingScale, 1), 0.18, 1.0));
    } else if (i === BONE_R_WING_ROOT) {
      bone.scale.setScalar(THREE.MathUtils.clamp(sanitizeFinite(rightWingScale, 1), 0.18, 1.0));
    } else {
      bone.scale.set(1, 1, 1);
    }
  }
}

/**
 * Enforces rigid unit scale and canonical bone offsets on the procedural CharacterRig so
 * weapon/VFX mounts (swords, bow, orbs, upgrade lightnings) stay locked to exact hands.
 */
export function lockRigUnitScalesAndOffsets(rig: CharacterRig): void {
  rig.pelvis.scale.set(1, 1, 1);
  rig.waist.scale.set(1, 1, 1);
  rig.chest.scale.set(1, 1, 1);
  rig.neck.scale.set(1, 1, 1);
  rig.head.scale.set(1, 1, 1);

  rig.leftShoulder.scale.set(1, 1, 1);
  rig.leftElbow.scale.set(1, 1, 1);
  rig.leftWrist.scale.set(1, 1, 1);
  rig.rightShoulder.scale.set(1, 1, 1);
  rig.rightElbow.scale.set(1, 1, 1);
  rig.rightWrist.scale.set(1, 1, 1);

  rig.leftHip.scale.set(1, 1, 1);
  rig.leftKnee.scale.set(1, 1, 1);
  rig.leftAnkle.scale.set(1, 1, 1);
  rig.rightHip.scale.set(1, 1, 1);
  rig.rightKnee.scale.set(1, 1, 1);
  rig.rightAnkle.scale.set(1, 1, 1);

  rig.leftTasset.scale.set(1, 1, 1);
  rig.rightTasset.scale.set(1, 1, 1);
  rig.capeUpper.scale.set(1, 1, 1);
  rig.capeMid.scale.set(1, 1, 1);
  rig.capeLower.scale.set(1, 1, 1);
  rig.leftWingMid.scale.set(1, 1, 1);
  rig.leftWingTip.scale.set(1, 1, 1);
  rig.rightWingMid.scale.set(1, 1, 1);
  rig.rightWingTip.scale.set(1, 1, 1);

  // Enforce canonical rest limb segment lengths so no node ever drifts
  rig.waist.position.set(0, 0.14, 0);
  rig.chest.position.set(0, 0.2, 0);
  rig.neck.position.set(0, 0.305, 0.005);
  rig.head.position.set(0, 0.092, 0.01);

  rig.leftShoulder.position.set(-0.24, 0.18, -0.01);
  rig.leftElbow.position.set(0, -0.265, 0);
  rig.leftWrist.position.set(0, -0.35, 0.025);

  rig.rightShoulder.position.set(0.24, 0.18, -0.01);
  rig.rightElbow.position.set(0, -0.265, 0);
  rig.rightWrist.position.set(0, -0.35, 0.025);

  rig.leftHip.position.set(-0.104, -0.02, 0);
  rig.leftKnee.position.set(0, -0.46, 0);
  rig.leftAnkle.position.set(0, -0.4, 0);

  rig.rightHip.position.set(0.104, -0.02, 0);
  rig.rightKnee.position.set(0, -0.46, 0);
  rig.rightAnkle.position.set(0, -0.4, 0);
}

export interface PoseClampTargets {
  spineLeanX: number;
  spineTwistY: number;
  spineSideZ: number;
  pelvisYaw: number;
  pelvisRoll: number;
  leftHipX: number;
  rightHipX: number;
  leftHipY: number;
  rightHipY: number;
  leftHipZ: number;
  rightHipZ: number;
  leftKneeSwing: number;
  rightKneeSwing: number;
  leftAnkleX: number;
  rightAnkleX: number;
  leftShoulderX: number;
  rightShoulderX: number;
  leftShoulderY: number;
  rightShoulderY: number;
  leftShoulderZ: number;
  rightShoulderZ: number;
  leftElbowX: number;
  rightElbowX: number;
  leftWristX: number;
  rightWristX: number;
  leftWristY: number;
  rightWristY: number;
  leftWristZ: number;
  rightWristZ: number;
}

/**
 * Anatomically clamps every joint and distributes excessive shoulder axial twist smoothly
 * into wrist pronation/supination so LBS meshes never candy-wrap, pinch, or hyperextend.
 */
export function clampAndDistributePose(
  p: PoseClampTargets,
  isDead: boolean,
  allowBowAimSpine = false,
  allowHighKick = false,
): void {
  const maxSpineForward = isDead ? 0.64 : 0.42;
  p.spineLeanX = THREE.MathUtils.clamp(sanitizeFinite(p.spineLeanX), allowHighKick ? -0.34 : -0.28, maxSpineForward);
  p.spineTwistY = THREE.MathUtils.clamp(
    sanitizeFinite(p.spineTwistY),
    allowHighKick ? -0.72 : -0.52,
    allowBowAimSpine && !isDead ? 0.79 : allowHighKick ? 0.72 : 0.52,
  );
  p.spineSideZ = THREE.MathUtils.clamp(sanitizeFinite(p.spineSideZ), allowHighKick ? -0.32 : -0.16, allowHighKick ? 0.32 : 0.16);
  p.pelvisYaw = THREE.MathUtils.clamp(sanitizeFinite(p.pelvisYaw), allowHighKick ? -0.56 : -0.36, allowHighKick ? 0.56 : 0.36);
  p.pelvisRoll = THREE.MathUtils.clamp(sanitizeFinite(p.pelvisRoll), allowHighKick ? -0.36 : -0.14, allowHighKick ? 0.36 : 0.14);

  p.leftHipX = THREE.MathUtils.clamp(sanitizeFinite(p.leftHipX), -0.92, 0.62);
  p.rightHipX = THREE.MathUtils.clamp(sanitizeFinite(p.rightHipX), allowHighKick ? -2.02 : -0.92, 0.62);
  // Keep hip axial twist strictly bounded to prevent thigh/groin mesh twisting
  p.leftHipY = THREE.MathUtils.clamp(sanitizeFinite(p.leftHipY), -0.22, 0.22);
  p.rightHipY = THREE.MathUtils.clamp(sanitizeFinite(p.rightHipY), allowHighKick ? -0.58 : -0.22, allowHighKick ? 0.58 : 0.22);
  p.leftHipZ = THREE.MathUtils.clamp(sanitizeFinite(p.leftHipZ), -0.24, 0.24);
  p.rightHipZ = THREE.MathUtils.clamp(sanitizeFinite(p.rightHipZ), -0.24, allowHighKick ? 1.05 : 0.24);

  // Knees can only flex forward (>= 0.02 rad); never hyperextend backward
  const maxKnee = isDead ? 1.88 : 1.46;
  p.leftKneeSwing = THREE.MathUtils.clamp(sanitizeFinite(p.leftKneeSwing, 0.04), 0.02, maxKnee);
  p.rightKneeSwing = THREE.MathUtils.clamp(sanitizeFinite(p.rightKneeSwing, 0.04), 0.02, maxKnee);

  p.leftAnkleX = THREE.MathUtils.clamp(sanitizeFinite(p.leftAnkleX), -0.46, 0.48);
  p.rightAnkleX = THREE.MathUtils.clamp(sanitizeFinite(p.rightAnkleX), -0.46, 0.48);

  // Shoulders & twist distribution to forearm/wrist to prevent deltoid candy-wrapping
  p.leftShoulderX = THREE.MathUtils.clamp(sanitizeFinite(p.leftShoulderX), -2.08, 0.72);
  p.rightShoulderX = THREE.MathUtils.clamp(sanitizeFinite(p.rightShoulderX), -2.08, 0.72);

  const rawLeftShY = sanitizeFinite(p.leftShoulderY);
  const clampedLeftShY = THREE.MathUtils.clamp(rawLeftShY, -0.42, 0.42);
  const leftTwistBleed = (rawLeftShY - clampedLeftShY) * 0.45;
  p.leftShoulderY = clampedLeftShY;

  const rawRightShY = sanitizeFinite(p.rightShoulderY);
  const clampedRightShY = THREE.MathUtils.clamp(rawRightShY, -0.42, 0.42);
  const rightTwistBleed = (rawRightShY - clampedRightShY) * 0.45;
  p.rightShoulderY = clampedRightShY;

  p.leftShoulderZ = THREE.MathUtils.clamp(sanitizeFinite(p.leftShoulderZ), -1.08, 0.28);
  p.rightShoulderZ = THREE.MathUtils.clamp(sanitizeFinite(p.rightShoulderZ), -0.28, 1.08);

  // Elbows only flex along their natural hinge axis (negative X in CharacterRig)
  p.leftElbowX = THREE.MathUtils.clamp(sanitizeFinite(p.leftElbowX, -0.14), -1.48, -0.06);
  p.rightElbowX = THREE.MathUtils.clamp(sanitizeFinite(p.rightElbowX, -0.14), -1.48, -0.06);

  p.leftWristX = THREE.MathUtils.clamp(sanitizeFinite(p.leftWristX), -0.54, 0.58);
  p.rightWristX = THREE.MathUtils.clamp(sanitizeFinite(p.rightWristX), -0.54, 0.58);
  p.leftWristY = THREE.MathUtils.clamp(sanitizeFinite(p.leftWristY) + leftTwistBleed, -0.44, 0.44);
  p.rightWristY = THREE.MathUtils.clamp(sanitizeFinite(p.rightWristY) + rightTwistBleed, -0.44, 0.44);
  p.leftWristZ = THREE.MathUtils.clamp(sanitizeFinite(p.leftWristZ), -0.38, 0.38);
  p.rightWristZ = THREE.MathUtils.clamp(sanitizeFinite(p.rightWristZ), -0.38, 0.38);
}

export interface HeadNeckClampOut {
  pitch: number;
  yaw: number;
  roll: number;
}

export function clampHeadNeckAngles(
  pitch: number,
  yaw: number,
  roll: number,
  out: HeadNeckClampOut,
  maxYaw = 0.78,
): void {
  out.pitch = THREE.MathUtils.clamp(sanitizeFinite(pitch), -0.54, 0.58);
  out.yaw = THREE.MathUtils.clamp(sanitizeFinite(yaw), -maxYaw, maxYaw);
  out.roll = THREE.MathUtils.clamp(sanitizeFinite(roll), -0.22, 0.22);
}

export interface GroundContactParams {
  leftHipX: number;
  leftHipZ: number;
  leftKneeX: number;
  leftAnkleX: number;
  rightHipX: number;
  rightHipZ: number;
  rightKneeX: number;
  rightAnkleX: number;
  idleW: number;
  walkW: number;
  runW: number;
  gaitPhase: number;
  airWeight: number;
  combatStanceWeight: number;
  breathBob: number;
  hoverLift: number;
  isPlunging: boolean;
  isSliding: boolean;
  isDead: boolean;
  customPelvisYOverride: number | null;
  airLift?: number;
}

export interface GroundContactResult {
  pelvisY: number;
  runFlightLift: number;
}

const HIP_Y_DROP = 0.02;
const THIGH_LEN = 0.46;
const SHIN_LEN = 0.4;
const FOOT_SOLE_DROP = 0.06;
const FOOT_TIP_RADIUS = 0.056;

function computeLegVerticalReach(
  hipX: number,
  hipZ: number,
  kneeX: number,
  ankleX: number,
): number {
  const cosHipZ = Math.cos(hipZ);
  const thighDrop = THIGH_LEN * Math.cos(hipX) * cosHipZ;
  const shinDrop = SHIN_LEN * Math.cos(hipX + kneeX) * cosHipZ;
  // Account for heel/toe pitch geometry so pitched feet never sink below y = 0
  const worldFootPitch = Math.abs(hipX + kneeX + ankleX);
  const footTiltClearance = Math.sin(Math.min(0.65, worldFootPitch)) * FOOT_TIP_RADIUS;
  return HIP_Y_DROP + thighDrop + shinDrop + FOOT_SOLE_DROP + footTiltClearance;
}

/**
 * Computes exact grounded pelvis Y from post-clamp leg flexion so the supporting stance foot
 * sits flush on y = 0 in Idle, Walk, Crouch, Landing, and Attack, while permitting brief
 * athletic double-flight lift during Run and graceful elevation during Seraph Hover.
 */
export function computeGroundedPelvisY(
  params: GroundContactParams,
  out: GroundContactResult,
): void {
  const leftReach = computeLegVerticalReach(
    params.leftHipX,
    params.leftHipZ,
    params.leftKneeX,
    params.leftAnkleX,
  );
  const rightReach = computeLegVerticalReach(
    params.rightHipX,
    params.rightHipZ,
    params.rightKneeX,
    params.rightAnkleX,
  );

  // Stance foot is whichever leg reaches lower toward the floor
  const maxReach = Math.max(leftReach, rightReach);
  const minReach = Math.min(leftReach, rightReach);

  // During bilateral standing (Idle / Combat stance), blend gently with the secondary leg
  // while keeping maxReach dominant so neither foot sinks into y = 0.
  const groundedBaseY =
    params.idleW > 0.5 && params.combatStanceWeight < 0.25
      ? maxReach * 0.92 + minReach * 0.08 + params.breathBob * 0.45
      : maxReach;

  // Brief double-flight phase during sprinting: peaks right after rear toe-off push on each stride
  const flightWave = Math.max(0, Math.sin(params.gaitPhase * 2 - 1.45));
  const runFlightLift =
    params.runW *
    flightWave *
    flightWave *
    0.088 *
    (1 - params.airWeight) *
    (1 - params.combatStanceWeight) *
    (params.isSliding || params.isDead ? 0 : 1);

  let targetPelvisY = groundedBaseY + runFlightLift;

  // Subtle vertical CoM rise in walk mid-stance is already produced naturally by maxReach
  // as the stance knee straightens over mid-stance and flexes at heel-strike!
  if (params.airWeight > 0.01 && !params.isPlunging) {
    targetPelvisY = THREE.MathUtils.lerp(targetPelvisY, 0.94, params.airWeight);
  }

  if (params.customPelvisYOverride !== null) {
    // Allow intentional low slides, slams, and death kneels while preventing unintended sinking
    const floorSafeY = params.isDead
      ? params.customPelvisYOverride
      : Math.max(0.46, Math.min(params.customPelvisYOverride, maxReach + 0.04));
    targetPelvisY = floorSafeY;
  }

  const extraAirLift = Math.max(0, sanitizeFinite(params.airLift ?? 0, 0));
  out.pelvisY = THREE.MathUtils.clamp(
    sanitizeFinite(targetPelvisY + params.hoverLift + extraAirLift, 0.93),
    0.44,
    1.56 + extraAirLift,
  );
  out.runFlightLift = runFlightLift;
}
