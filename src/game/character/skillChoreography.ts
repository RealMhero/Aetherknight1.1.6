import * as THREE from 'three';
import type { SkillKitId, SkillSlot } from '../skills';
import {
  _tmpDir,
  _tmpVec,
  type CharacterRig,
  type SkillEvent,
  smoothEnvelope,
} from './types';

export interface SkillPoseState {
  skillKit: SkillKitId;
  skillSlot: SkillSlot;
  skillId?: string | null;
  skillSlotIndex?: number;
  posePreset?: string | null;
  vfxPreset?: string | null;
  skillElapsed: number;
  skillDuration: number;
  skillBeatsFired: number;
  shieldHiddenForThrow: boolean;
  bowAimPitch: number;
  bowDrawAmount: number;
  bowIkTarget: number;
  bowRecoilFollow: number;
  bowHeadYawOverride: number | null;
  bowHeadPitchOverride: number | null;
  targetCombatForwardSpeed: number;
  targetSlashLight: number;
  pelvisYaw: number;
  pelvisPitchFlip: number;
  spinYawAdditive: number;
  spineLeanX: number;
  spineTwistY: number;
  leftHipX: number;
  rightHipX: number;
  leftKneeSwing: number;
  rightKneeSwing: number;
  leftShoulderX: number;
  leftShoulderY: number;
  leftShoulderZ: number;
  leftElbowX: number;
  leftWristX: number;
  leftWristY: number;
  rightShoulderX: number;
  rightShoulderY: number;
  rightShoulderZ: number;
  rightElbowX: number;
  rightWristX: number;
  rightWristY: number;
  slashOpacity: number;
  slashScale: number;
  slashProgress: number;
  leftSlashOpacity: number;
  leftSlashScale: number;
  leftSlashProgress: number;
  bashOpacity: number;
  bashScale: number;
  bashProgress: number;
  wingBurstSpread: number;
  transformAuraBoost: number;
  customPelvisYOverride: number | null;
  pendingSkillJumpVel: number | null;
  refreshVisibilityNeeded: boolean;
  skillFinished: boolean;
}

export function evaluateSkillChoreography(
  state: SkillPoseState,
  group: THREE.Group,
  rig: CharacterRig,
  slashCrescentGeo: THREE.BufferGeometry,
  getLeftHandWorldPos: (out: THREE.Vector3) => THREE.Vector3,
  onSkillEvent?: (ev: SkillEvent) => void,
): void {
  const p = Math.min(1, state.skillElapsed / state.skillDuration);

  const emitBeat = (beat: string, beatIndex = 0, customOrigin?: THREE.Vector3, customDir?: THREE.Vector3) => {
    if (!onSkillEvent) return;
    group.updateMatrixWorld(true);
    _tmpDir.set(0, 0, 1).applyQuaternion(group.quaternion).normalize();
    if (customDir) _tmpDir.copy(customDir).normalize();
    if (customOrigin) {
      _tmpVec.copy(customOrigin);
    } else {
      _tmpVec.copy(group.position).addScaledVector(_tmpDir, 1.5);
      _tmpVec.y += 1.25;
    }
    onSkillEvent({
      kit: state.skillKit,
      slot: state.skillSlot,
      beat,
      worldOrigin: _tmpVec.clone(),
      forwardDir: _tmpDir.clone(),
      beatIndex,
      skillId: state.skillId ?? undefined,
      skillSlotIndex: state.skillSlotIndex,
      vfxPreset: state.vfxPreset ?? undefined,
    });
  };

  if (state.posePreset === 'buff' || (state.skillId && state.skillId.includes('_buff_'))) {
    const gather = p < 0.34 ? smoothEnvelope(p / 0.34) : 1 - smoothEnvelope(Math.max(0, (p - 0.34) / 0.16));
    const release = p >= 0.28 && p < 0.88 ? Math.sin(Math.min(1, (p - 0.28) / 0.60) * Math.PI) : 0;
    const isLv45 = Boolean(state.skillId && state.skillId.endsWith('_45'));
    const powerScale = isLv45 ? 1.12 : 1.0;

    state.targetCombatForwardSpeed = 0;
    state.bowIkTarget = 0;
    state.bowDrawAmount = 0;

    if (state.skillKit === 'normal_bow' || state.skillKit === 'seraph_bow') {
      // Archer: Wind Blessing Prayer -> Sweeps arms gracefully upward & outward
      state.leftHipX = -0.16 * release;
      state.rightHipX = 0.14 * release;
      state.leftKneeSwing = 0.28 * Math.max(gather, release);
      state.rightKneeSwing = 0.24 * Math.max(gather, release);
      state.spineLeanX = 0.10 * gather - 0.18 * release * powerScale;
      state.spineTwistY = 0.16 * gather - 0.12 * release;
      state.leftShoulderX = -0.82 * gather - 1.98 * release * powerScale;
      state.leftShoulderZ = -0.26 * gather - 0.84 * release;
      state.leftElbowX = -1.05 * gather - 0.22 * release;
      state.leftWristX = -0.22 * release;
      state.rightShoulderX = -1.24 * gather - 2.08 * release * powerScale;
      state.rightShoulderZ = 0.18 * gather + 0.88 * release;
      state.rightElbowX = -1.32 * gather - 0.22 * release;
      state.rightWristX = -0.22 * release;
      state.wingBurstSpread = release * 0.78;
      state.transformAuraBoost = (gather * 0.35 + release * 0.95) * powerScale;
      state.targetSlashLight = release * 3.4 * powerScale;
      rig.slashLight.color.setHex(0x34d399);
    } else if (state.skillKit === 'normal_orb' || state.skillKit === 'seraph_orb') {
      // Mage: Arcane Mandala -> Draws hands at chest, gently levitates, opens wide lifting orb skyward
      state.customPelvisYOverride = 0.92 + release * (isLv45 ? 0.13 : 0.08);
      state.leftHipX = -0.18 * release;
      state.rightHipX = 0.12 * release;
      state.leftKneeSwing = 0.34 * release;
      state.rightKneeSwing = 0.22 * release;
      state.spineLeanX = 0.12 * gather - 0.16 * release;
      state.leftShoulderX = -1.14 * gather - 1.48 * release * powerScale;
      state.leftShoulderZ = 0.26 * gather - 0.94 * release;
      state.leftElbowX = -1.24 * gather - 0.26 * release;
      state.rightShoulderX = -1.18 * gather - 2.24 * release * powerScale;
      state.rightShoulderZ = -0.22 * gather + 0.62 * release;
      state.rightElbowX = -1.24 * gather - 0.18 * release;
      state.rightWristX = 0.38 * release;
      state.wingBurstSpread = release * 0.82;
      state.transformAuraBoost = (gather * 0.4 + release * 1.05) * powerScale;
      state.targetSlashLight = release * 3.8 * powerScale;
      rig.slashLight.color.setHex(0xc084fc);
    } else if (state.skillKit === 'seraph_dagger') {
      // Assassin Wolf Form: Alpha Howl -> Coils low then throws torso & claws wide upward
      state.customPelvisYOverride = 0.92 - 0.14 * gather + 0.04 * release;
      state.leftHipX = -0.34 * gather;
      state.rightHipX = 0.20 * gather;
      state.leftKneeSwing = 0.62 * gather;
      state.rightKneeSwing = 0.48 * gather;
      state.spineLeanX = 0.26 * gather - 0.28 * release * powerScale;
      state.leftShoulderX = 0.24 * gather - 0.96 * release;
      state.leftShoulderZ = -0.22 * gather - 1.08 * release;
      state.leftElbowX = -0.42;
      state.rightShoulderX = 0.24 * gather - 0.96 * release;
      state.rightShoulderZ = 0.22 * gather + 1.08 * release;
      state.rightElbowX = -0.42;
      state.transformAuraBoost = (gather * 0.4 + release * 1.15) * powerScale;
      state.targetSlashLight = release * 3.8 * powerScale;
      rig.slashLight.color.setHex(0xfb7185);
    } else if (state.skillKit === 'normal_dagger') {
      // Assassin: Shadow Seal -> Coils low crossing twin daggers at chest, then snaps blades wide
      state.customPelvisYOverride = 0.92 - 0.10 * gather;
      state.leftHipX = -0.34 * gather - 0.16 * release;
      state.rightHipX = 0.24 * Math.max(gather, release);
      state.leftKneeSwing = 0.64 * gather + 0.32 * release;
      state.rightKneeSwing = 0.46 * gather + 0.22 * release;
      state.spineLeanX = 0.20 * gather - 0.12 * release;
      state.spineTwistY = -0.18 * gather + 0.10 * release;
      state.leftShoulderX = -1.28 * gather - 0.64 * release;
      state.leftShoulderZ = 0.34 * gather - 1.24 * release * powerScale;
      state.leftElbowX = -1.36 * gather - 0.22 * release;
      state.leftWristX = 0.28 * release;
      state.rightShoulderX = -1.28 * gather - 0.64 * release;
      state.rightShoulderZ = -0.34 * gather + 1.24 * release * powerScale;
      state.rightElbowX = -1.36 * gather - 0.22 * release;
      state.rightWristX = 0.28 * release;
      state.transformAuraBoost = (gather * 0.35 + release * 1.0) * powerScale;
      state.targetSlashLight = release * 3.5 * powerScale;
      rig.slashLight.color.setHex(0xfb7185);
    } else {
      // Knight (normal_sword / seraph_sword): Battle Oath -> Crosses blades at chest then thrusts right sword skyward
      state.leftHipX = -0.24 * release;
      state.rightHipX = 0.18 * release;
      state.leftKneeSwing = 0.44 * Math.max(gather, release);
      state.rightKneeSwing = 0.34 * Math.max(gather, release);
      state.spineLeanX = 0.08 * gather - 0.18 * release * powerScale;
      state.spineTwistY = -0.22 * gather + 0.22 * release;
      state.leftShoulderX = -1.04 * gather - 1.16 * release;
      state.leftShoulderZ = 0.22 * gather - 0.62 * release;
      state.leftElbowX = -1.18 * gather - 0.36 * release;
      state.rightShoulderX = -1.12 * gather - 2.42 * release * powerScale;
      state.rightShoulderZ = -0.18 * gather + 0.38 * release;
      state.rightElbowX = -1.18 * gather - 0.16 * release;
      state.rightWristX = -0.18 * release;
      state.wingBurstSpread = release * 0.85;
      state.transformAuraBoost = (gather * 0.35 + release * 0.98) * powerScale;
      state.targetSlashLight = release * 3.6 * powerScale;
      rig.slashLight.color.setHex(0xfacc15);
    }

    if (state.skillBeatsFired === 0 && p >= 0.32) {
      state.skillBeatsFired = 1;
      emitBeat('buff_cast', 0);
    }
    if (p >= 1) {
      state.skillFinished = true;
      state.shieldHiddenForThrow = false;
      state.refreshVisibilityNeeded = true;
    }
    return;
  }

  const evaluateDualSwordPreset = (preset: string): boolean => {
    if (preset === 'ds_cross_cleave') {
      const coil = p < 0.24 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope(Math.max(0, (p - 0.24) / 0.14));
      const cleave = p >= 0.24 ? Math.sin(Math.min(1, (p - 0.24) / 0.56) * Math.PI) : 0;
      state.targetCombatForwardSpeed = 0;
      state.leftHipX = -0.42 * cleave;
      state.rightHipX = 0.28 * cleave;
      state.leftKneeSwing = 0.72 * cleave;
      state.rightKneeSwing = 0.48 * cleave;
      state.spineLeanX = -0.18 * coil + 0.36 * cleave;
      state.spineTwistY = -0.28 * coil + 0.22 * cleave;
      state.leftShoulderX = -1.95 * coil - 0.35 * cleave;
      state.leftShoulderZ = -0.82 * coil + 0.45 * cleave;
      state.leftElbowX = -0.85 * coil - 0.18 * cleave;
      state.leftWristX = -0.22 * cleave;
      state.rightShoulderX = -1.95 * coil - 0.35 * cleave;
      state.rightShoulderZ = 0.82 * coil - 0.45 * cleave;
      state.rightElbowX = -0.85 * coil - 0.18 * cleave;
      state.rightWristX = -0.22 * cleave;
      if (p > 0.22 && p < 0.82) {
        const w = Math.sin(((p - 0.22) / 0.60) * Math.PI);
        state.slashOpacity = w * 0.62;
        state.slashScale = 1.24 + w * 0.22;
        state.slashProgress = smoothEnvelope((p - 0.22) / 0.60);
        state.leftSlashOpacity = w * 0.58;
        state.leftSlashScale = 1.24 + w * 0.22;
        state.leftSlashProgress = state.slashProgress;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0.08, 1.26, 0.46);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.34, -0.68, 0.44);
        rig.leftSlashTrailMesh.position.set(-0.08, 1.26, 0.46);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.34, 0.68, -0.44);
        state.targetSlashLight = w * 2.6;
        rig.slashLight.color.setHex(0x0284c7);
      }
      if (state.skillBeatsFired === 0 && p >= 0.34) {
        state.skillBeatsFired = 1;
        emitBeat('ds_impact', 0);
      }
      return true;
    }

    if (preset === 'ds_cyclone_spin') {
      const spinEase = smoothEnvelope(THREE.MathUtils.clamp((p - 0.08) / 0.82, 0, 1));
      const active = p > 0.08 && p < 0.88 ? Math.sin(((p - 0.08) / 0.80) * Math.PI) : 0;
      state.spinYawAdditive = -Math.PI * 4 * spinEase;
      state.targetCombatForwardSpeed = 0;
      state.leftHipX = -0.35 * active;
      state.rightHipX = 0.25 * active;
      state.leftKneeSwing = 0.58;
      state.rightKneeSwing = 0.52;
      state.spineLeanX = 0.24 * active;
      state.leftShoulderX = -1.36 * active;
      state.leftShoulderZ = -1.12 * active;
      state.leftElbowX = -0.22;
      state.rightShoulderX = -1.36 * active;
      state.rightShoulderZ = 1.12 * active;
      state.rightElbowX = -0.22;
      if (p > 0.10 && p < 0.88) {
        state.slashOpacity = active * 0.64;
        state.slashScale = 1.38 + active * 0.25;
        state.slashProgress = (p - 0.10) / 0.78;
        state.leftSlashOpacity = active * 0.6;
        state.leftSlashScale = 1.38 + active * 0.25;
        state.leftSlashProgress = state.slashProgress;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0, 1.18, 0.22);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.5, 0, -spinEase * Math.PI * 2);
        rig.leftSlashTrailMesh.position.set(0, 1.34, 0.22);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.5, 0, -spinEase * Math.PI * 2 + Math.PI);
        state.targetSlashLight = active * 3.0;
        rig.slashLight.color.setHex(0xd97706);
      }
      if (state.skillBeatsFired === 0 && p >= 0.24) {
        state.skillBeatsFired = 1;
        emitBeat('ds_spin', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.58) {
        state.skillBeatsFired = 2;
        emitBeat('ds_impact', 1);
      }
      return true;
    }

    if (preset === 'ds_twin_lunge') {
      const lunge = p > 0.14 && p < 0.52 ? Math.sin(((p - 0.14) / 0.38) * Math.PI) : 0;
      const fin = p >= 0.54 && p < 0.90 ? Math.sin(((p - 0.54) / 0.36) * Math.PI) : 0;
      state.targetCombatForwardSpeed = 0;
      state.leftHipX = -0.62 * lunge - 0.36 * fin;
      state.rightHipX = 0.42 * lunge - 0.28 * fin;
      state.leftKneeSwing = 0.88 * lunge + 0.54 * fin;
      state.rightKneeSwing = 0.36;
      state.spineLeanX = 0.44 * lunge + 0.2 * fin;
      state.spineTwistY = -0.32 * lunge + 0.42 * fin;
      state.leftShoulderX = -1.56 * lunge - 1.48 * fin;
      state.leftShoulderZ = -0.14 - 0.52 * fin;
      state.leftElbowX = -0.08 * lunge - 0.28 * fin;
      state.rightShoulderX = -1.56 * lunge - 1.48 * fin;
      state.rightShoulderZ = 0.14 + 0.52 * fin;
      state.rightElbowX = -0.08 * lunge - 0.28 * fin;
      if (lunge > 0.08) {
        state.bashOpacity = lunge * 0.66;
        state.bashScale = 1.06 + lunge * 0.3;
        state.bashProgress = (p - 0.14) / 0.38;
        rig.bashTrailMesh.position.set(0, 1.24, 1.38);
        state.targetSlashLight = lunge * 2.8;
        rig.slashLight.color.setHex(0xd97706);
      } else if (fin > 0.08) {
        state.slashOpacity = fin * 0.62;
        state.slashScale = 1.32;
        state.slashProgress = (p - 0.54) / 0.36;
        state.leftSlashOpacity = fin * 0.62;
        state.leftSlashScale = 1.32;
        state.leftSlashProgress = state.slashProgress;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0.14, 1.3, 0.45);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.44, -0.5, 0.28);
        rig.leftSlashTrailMesh.position.set(-0.14, 1.3, 0.45);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.44, 0.5, -0.28);
        state.targetSlashLight = fin * 2.8;
        rig.slashLight.color.setHex(0x0284c7);
      }
      if (state.skillBeatsFired === 0 && p >= 0.26) {
        state.skillBeatsFired = 1;
        emitBeat('ds_lunge', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.66) {
        state.skillBeatsFired = 2;
        emitBeat('ds_impact', 1);
      }
      return true;
    }

    if (preset === 'ds_blossom_flurry') {
      const sub = Math.min(3.99, p * 4);
      const idx = Math.floor(sub);
      const lt = sub - idx;
      const wave = Math.sin(lt * Math.PI);
      const isLeft = idx % 2 === 1;
      state.targetCombatForwardSpeed = 0;
      state.spineTwistY = (isLeft ? -0.78 : 0.78) * wave;
      state.spineLeanX = 0.28 * wave;
      state.leftHipX = -0.38 * wave;
      state.rightHipX = 0.26 * wave;
      state.leftShoulderX = isLeft ? -1.48 * wave - 0.25 : -0.45;
      state.leftShoulderZ = isLeft ? -0.92 + 1.32 * wave : -0.2;
      state.rightShoulderX = !isLeft ? -1.48 * wave - 0.25 : -0.45;
      state.rightShoulderZ = !isLeft ? 0.92 - 1.32 * wave : 0.2;
      state.leftElbowX = -0.2;
      state.rightElbowX = -0.2;
      if (isLeft) {
        state.leftSlashOpacity = wave * 0.62;
        state.leftSlashScale = 1.34;
        state.leftSlashProgress = lt;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.leftSlashTrailMesh.position.set(0, 1.28, 0.4);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.42, 0.55, -0.32);
      } else {
        state.slashOpacity = wave * 0.62;
        state.slashScale = 1.34;
        state.slashProgress = lt;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0, 1.28, 0.4);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.42, -0.55, 0.32);
      }
      state.targetSlashLight = wave * 2.8;
      rig.slashLight.color.setHex(idx === 3 ? 0xbe123c : 0xd97706);
      const beatTimes = [0.12, 0.36, 0.60, 0.84];
      while (state.skillBeatsFired < beatTimes.length && p >= beatTimes[state.skillBeatsFired]) {
        const bIdx = state.skillBeatsFired;
        state.skillBeatsFired++;
        emitBeat(bIdx === 3 ? 'ds_impact' : 'ds_flurry', bIdx);
      }
      return true;
    }

    if (preset === 'ds_crimson_x_slam') {
      if (state.skillBeatsFired === 0 && p >= 0.06) {
        state.skillBeatsFired = 1;
        state.pendingSkillJumpVel = 7.4;
        emitBeat('ds_charge', 0);
      }
      const raiseW = p < 0.44 ? smoothEnvelope(p / 0.26) : 1 - smoothEnvelope(Math.max(0, (p - 0.44) / 0.14));
      const slamW = p >= 0.44 ? smoothEnvelope((p - 0.44) / 0.16) * (1 - smoothEnvelope(Math.max(0, (p - 0.80) / 0.20))) : 0;
      state.targetCombatForwardSpeed = 0;
      state.leftHipX = -0.45 * raiseW - 0.74 * slamW;
      state.rightHipX = -0.35 * raiseW + 0.34 * slamW;
      state.leftKneeSwing = 0.65 * raiseW + 1.38 * slamW;
      state.rightKneeSwing = 0.55 * raiseW + 1.42 * slamW;
      state.spineLeanX = -0.26 * raiseW + 0.48 * slamW;
      state.leftShoulderX = -2.48 * raiseW - 0.88 * slamW;
      state.leftShoulderZ = -0.44 * raiseW + 0.36 * slamW;
      state.leftElbowX = -0.42 * raiseW - 0.16 * slamW;
      state.rightShoulderX = -2.48 * raiseW - 0.88 * slamW;
      state.rightShoulderZ = 0.44 * raiseW - 0.36 * slamW;
      state.rightElbowX = -0.42 * raiseW - 0.16 * slamW;
      if (slamW > 0.15) {
        state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.56, slamW);
        state.slashOpacity = slamW * 0.68;
        state.slashScale = 1.46;
        state.slashProgress = smoothEnvelope((p - 0.44) / 0.42);
        state.leftSlashOpacity = slamW * 0.68;
        state.leftSlashScale = 1.46;
        state.leftSlashProgress = state.slashProgress;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0.08, 0.92, 0.62);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.26, -0.78, 0.52);
        rig.leftSlashTrailMesh.position.set(-0.08, 0.92, 0.62);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.26, 0.78, -0.52);
      }
      state.targetSlashLight = Math.max(raiseW * 1.8, slamW * 3.6);
      rig.slashLight.color.setHex(0xbe123c);
      if (state.skillBeatsFired === 1 && p >= 0.48) {
        state.skillBeatsFired = 2;
        emitBeat('ds_slam', 1);
      }
      return true;
    }

    if (preset === 'ds_tempest_vortex') {
      const spinT = smoothEnvelope(THREE.MathUtils.clamp((p - 0.06) / 0.84, 0, 1));
      const active = p > 0.06 && p < 0.92 ? Math.sin(((p - 0.06) / 0.86) * Math.PI) : 0;
      state.spinYawAdditive = -Math.PI * 6 * spinT;
      state.targetCombatForwardSpeed = 0;
      state.spineLeanX = 0.26 * active;
      state.leftHipX = -0.32 * active;
      state.rightHipX = 0.24 * active;
      state.leftShoulderX = -1.42 * active;
      state.leftShoulderZ = -1.25 * active;
      state.rightShoulderX = -1.42 * active;
      state.rightShoulderZ = 1.25 * active;
      state.slashOpacity = active * 0.7;
      state.slashScale = 1.54 + active * 0.28;
      state.slashProgress = (p * 2.4) % 1;
      state.leftSlashOpacity = active * 0.68;
      state.leftSlashScale = 1.54 + active * 0.28;
      state.leftSlashProgress = (p * 2.4 + 0.5) % 1;
      if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
      if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
      rig.slashTrailMesh.position.set(0, 1.16, 0.24);
      rig.slashTrailMesh.rotation.set(Math.PI * 0.5, 0.16, -spinT * Math.PI * 3);
      rig.leftSlashTrailMesh.position.set(0, 1.38, 0.24);
      rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.5, -0.16, -spinT * Math.PI * 3 + Math.PI);
      state.targetSlashLight = active * 3.4;
      rig.slashLight.color.setHex(0xb45309);
      const marks = [0.2, 0.5, 0.78];
      while (state.skillBeatsFired < marks.length && p >= marks[state.skillBeatsFired]) {
        const idx = state.skillBeatsFired;
        state.skillBeatsFired++;
        emitBeat(idx === 2 ? 'ds_impact' : 'ds_vortex', idx);
      }
      return true;
    }

    if (preset === 'ds_ascension_upper') {
      // Knight Lv.35 Cross-Slash & Triple Wave (2.65s) matching reference sheet 8x10:
      // Wide stance (0..0.05) -> X-cross charge (0.05..0.211) -> Spread burst (0.211..0.321)
      // -> Right slam (0.321..0.460) -> Left cross slam (0.460..0.611) -> Tornado & 3 waves (0.611..0.898) -> Crater crouch recover
      state.targetCombatForwardSpeed = 0;
      if (p < 0.211) {
        const wideW = p < 0.05 ? 1 - smoothEnvelope(p / 0.05) : 0;
        const cW = p >= 0.05 ? smoothEnvelope((p - 0.05) / 0.1) : 0;
        state.spineLeanX = 0.22 * cW + 0.08 * wideW;
        state.spineTwistY = 0;
        state.leftHipX = -0.34 * cW - 0.16 * wideW;
        state.rightHipX = 0.18 * cW + 0.14 * wideW;
        state.leftKneeSwing = 0.62 * cW + 0.28 * wideW;
        state.rightKneeSwing = 0.46 * cW + 0.26 * wideW;
        state.customPelvisYOverride = THREE.MathUtils.lerp(0.9, 0.76, cW);
        // Wide stance arms transitioning into tight chest X-cross (left +Z inward, right -Z inward)
        state.leftShoulderX = THREE.MathUtils.lerp(-1.12, -1.48, cW);
        state.leftShoulderZ = THREE.MathUtils.lerp(-1.18, 0.82, cW);
        state.leftElbowX = THREE.MathUtils.lerp(-0.18, -0.92, cW);
        state.leftWristY = -0.4 * cW;
        state.rightShoulderX = THREE.MathUtils.lerp(-1.12, -1.48, cW);
        state.rightShoulderZ = THREE.MathUtils.lerp(1.18, -0.82, cW);
        state.rightElbowX = THREE.MathUtils.lerp(-0.18, -0.92, cW);
        state.rightWristY = 0.4 * cW;
        state.targetSlashLight = 1.4 + 2.1 * cW;
        rig.slashLight.color.setHex(0x6ee7b7);
        if (state.skillBeatsFired === 0 && p >= 0.08) {
          state.skillBeatsFired = 1;
          emitBeat('ds_charge', 0);
        }
      } else if (p < 0.321) {
        const sp = smoothEnvelope((p - 0.211) / 0.1);
        state.spineLeanX = THREE.MathUtils.lerp(0.22, -0.24, sp);
        state.leftHipX = THREE.MathUtils.lerp(-0.34, -0.18, sp);
        state.rightHipX = THREE.MathUtils.lerp(0.18, 0.24, sp);
        state.leftKneeSwing = THREE.MathUtils.lerp(0.62, 0.36, sp);
        state.rightKneeSwing = THREE.MathUtils.lerp(0.46, 0.3, sp);
        state.customPelvisYOverride = THREE.MathUtils.lerp(0.76, 0.9, sp);
        // Spread both arms wide outward with chest starburst (left -Z outward, right +Z outward)
        state.leftShoulderX = THREE.MathUtils.lerp(-1.48, -1.42, sp);
        state.leftShoulderZ = THREE.MathUtils.lerp(0.82, -1.34, sp);
        state.leftElbowX = THREE.MathUtils.lerp(-0.92, -0.14, sp);
        state.rightShoulderX = THREE.MathUtils.lerp(-1.48, -1.42, sp);
        state.rightShoulderZ = THREE.MathUtils.lerp(-0.82, 1.34, sp);
        state.rightElbowX = THREE.MathUtils.lerp(-0.92, -0.14, sp);
        state.targetSlashLight = 3.8;
        rig.slashLight.color.setHex(0xfbbf24);
      } else if (p < 0.46) {
        const rawS1 = (p - 0.321) / 0.139;
        // Fast downswing hitting impact at p ≈ 0.362 (t = 0.96s), followed by weighted crater hold
        const s1 = smoothEnvelope(Math.min(1, rawS1 * 1.95));
        const wind = rawS1 < 0.24 ? Math.sin((rawS1 / 0.24) * Math.PI) : 0;
        state.spineLeanX = THREE.MathUtils.lerp(-0.24, 0.5, s1);
        state.spineTwistY = -0.34 * wind + 0.52 * s1;
        state.leftHipX = THREE.MathUtils.lerp(-0.18, -0.6, s1);
        state.rightHipX = THREE.MathUtils.lerp(0.24, 0.32, s1);
        state.leftKneeSwing = THREE.MathUtils.lerp(0.36, 1.12, s1);
        state.rightKneeSwing = THREE.MathUtils.lerp(0.3, 0.98, s1);
        // Right greatsword overhead slam down-forward
        state.rightShoulderX = THREE.MathUtils.lerp(-2.66, -0.7, s1);
        state.rightShoulderZ = THREE.MathUtils.lerp(0.86, -0.22, s1);
        state.rightElbowX = THREE.MathUtils.lerp(-0.5, -0.12, s1);
        state.rightWristX = 0.62 * s1;
        state.leftShoulderX = THREE.MathUtils.lerp(-1.42, -1.96, s1);
        state.leftShoulderZ = THREE.MathUtils.lerp(-1.34, -0.72, s1);
        state.leftElbowX = THREE.MathUtils.lerp(-0.14, -0.38, s1);
        state.customPelvisYOverride = THREE.MathUtils.lerp(0.9, 0.58, s1);
        state.targetSlashLight = 4.4;
        rig.slashLight.color.setHex(0xfbbf24);
        if (state.skillBeatsFired === 1 && p >= 0.362) {
          state.skillBeatsFired = 2;
          emitBeat('ds_slam', 1);
        }
      } else if (p < 0.611) {
        const rawS2 = (p - 0.46) / 0.151;
        // Heavy crossed follow-up hitting at p ≈ 0.509 (t = 1.35s)
        const s2 = smoothEnvelope(Math.min(1, rawS2 * 1.9));
        state.spineLeanX = THREE.MathUtils.lerp(0.5, 0.52, s2);
        state.spineTwistY = THREE.MathUtils.lerp(0.52, -0.56, s2);
        state.leftHipX = THREE.MathUtils.lerp(-0.6, -0.64, s2);
        state.rightHipX = THREE.MathUtils.lerp(0.32, 0.36, s2);
        state.leftKneeSwing = THREE.MathUtils.lerp(1.12, 1.18, s2);
        state.rightKneeSwing = THREE.MathUtils.lerp(0.98, 1.02, s2);
        // Left crossed sword heavy follow-up slam down-across
        state.leftShoulderX = THREE.MathUtils.lerp(-2.62, -0.66, s2);
        state.leftShoulderZ = THREE.MathUtils.lerp(-0.76, 0.26, s2);
        state.leftElbowX = THREE.MathUtils.lerp(-0.46, -0.12, s2);
        state.leftWristX = 0.62 * s2;
        state.rightShoulderX = THREE.MathUtils.lerp(-0.7, -1.08, s2);
        state.rightShoulderZ = THREE.MathUtils.lerp(-0.22, 0.7, s2);
        state.rightElbowX = THREE.MathUtils.lerp(-0.12, -0.32, s2);
        state.customPelvisYOverride = THREE.MathUtils.lerp(0.58, 0.56, s2);
        state.targetSlashLight = 4.8;
        rig.slashLight.color.setHex(0x99f6e4);
        if (state.skillBeatsFired === 2 && p >= 0.509) {
          state.skillBeatsFired = 3;
          emitBeat('ds_impact', 2);
        }
      } else if (p < 0.898) {
        const wavePhase = THREE.MathUtils.clamp((p - 0.611) / 0.287, 0, 1);
        const sub = Math.min(2.99, wavePhase * 3);
        const wIdx = Math.floor(sub);
        const lt = sub - wIdx;
        const swing = Math.sin(lt * Math.PI);
        state.spinYawAdditive = -Math.PI * 2 * smoothEnvelope(wavePhase);
        state.spineLeanX = 0.32 * swing;
        state.spineTwistY = (wIdx === 1 ? -0.78 : 0.78) * swing;
        state.leftKneeSwing = 0.48;
        state.rightKneeSwing = 0.42;
        state.customPelvisYOverride = 0.74;
        state.leftShoulderX = -1.48 * swing - 0.26;
        state.leftShoulderZ = -1.1 * swing - 0.2;
        state.leftElbowX = -0.14 - 0.18 * (1 - swing);
        state.rightShoulderX = -1.48 * swing - 0.26;
        state.rightShoulderZ = 1.1 * swing + 0.2;
        state.rightElbowX = -0.14 - 0.18 * (1 - swing);
        state.targetSlashLight = 4.0;
        rig.slashLight.color.setHex(wIdx === 2 ? 0xfbbf24 : 0x99f6e4);
        if (state.skillBeatsFired < 4 + wIdx && lt >= 0.28) {
          state.skillBeatsFired = 4 + wIdx;
          emitBeat('ds_wave', wIdx);
        }
      } else {
        // Dramatic low crater landing crouch (2.38..2.65s) rising smoothly to ready stance
        const recP = (p - 0.898) / 0.102;
        const crouchW = recP < 0.48 ? 1 : 1 - smoothEnvelope((recP - 0.48) / 0.52);
        state.spineLeanX = 0.56 * crouchW;
        state.spineTwistY = 0;
        state.leftHipX = -0.74 * crouchW;
        state.rightHipX = -0.28 * crouchW;
        state.leftKneeSwing = 1.28 * crouchW;
        state.rightKneeSwing = 1.18 * crouchW;
        state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.62, crouchW);
        state.leftShoulderX = THREE.MathUtils.lerp(-0.24, -0.82, crouchW);
        state.leftShoulderZ = THREE.MathUtils.lerp(-0.18, -0.58, crouchW);
        state.leftElbowX = THREE.MathUtils.lerp(-0.24, -0.52, crouchW);
        state.rightShoulderX = THREE.MathUtils.lerp(-0.24, -0.82, crouchW);
        state.rightShoulderZ = THREE.MathUtils.lerp(0.18, 0.58, crouchW);
        state.rightElbowX = THREE.MathUtils.lerp(-0.24, -0.52, crouchW);
        state.targetSlashLight = 2.6 * crouchW;
        rig.slashLight.color.setHex(0xfbbf24);
      }
      return true;
    }

    if (preset === 'ds_phantom_barrage') {
      // Knight Lv.40 Giant Solar-Gold Greatsword & Thunder Slam (2.85s) matching reference sheet 10x8:
      // Solar-gold charge (0..0.253) -> Cyan left blade clash & upward pull (0.253..0.484)
      // -> Vertical command arm holding greatsword into storm vortex (0.484..0.649)
      // -> Heavy thunder embed slam at p ≈ 0.667 (1.90s) -> Golden rune ring recovery (0.870..1.0)
      state.targetCombatForwardSpeed = 0;
      if (p < 0.253) {
        const chP = p / 0.253;
        const charge = smoothEnvelope(Math.min(1, chP * 1.4));
        state.spineLeanX = 0.22 * charge;
        state.spineTwistY = -0.58 * charge;
        state.leftHipX = -0.34 * charge;
        state.rightHipX = 0.22 * charge;
        state.leftKneeSwing = 0.58 * charge;
        state.rightKneeSwing = 0.44 * charge;
        state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.78, charge);
        // Right arm coiled powerfully outward-downward charging colossal solar-gold greatsword
        state.rightShoulderX = THREE.MathUtils.lerp(-0.4, -1.68, charge);
        state.rightShoulderZ = THREE.MathUtils.lerp(0.24, 0.88, charge);
        state.rightElbowX = THREE.MathUtils.lerp(-0.32, -0.22, charge);
        state.rightWristX = 0.36 * charge;
        // Left arm low-back bracing stance
        state.leftShoulderX = -0.56 * charge;
        state.leftShoulderZ = -0.68 * charge;
        state.leftElbowX = -0.44;
        state.targetSlashLight = 2.6 + 1.4 * charge;
        rig.slashLight.color.setHex(0xfbbf24);
        if (state.skillBeatsFired === 0 && p >= 0.063) {
          state.skillBeatsFired = 1;
          emitBeat('ds_flurry', 0);
        }
      } else if (p < 0.484) {
        const clP = (p - 0.253) / 0.231;
        const clash = clP < 0.52 ? smoothEnvelope(clP / 0.52) : 1 - smoothEnvelope((clP - 0.52) / 0.48);
        const rise = smoothEnvelope(Math.max(0, (clP - 0.35) / 0.65));
        state.spineLeanX = THREE.MathUtils.lerp(0.22, -0.24, rise);
        state.spineTwistY = -0.58 * (1 - clash) + 0.62 * clash;
        state.leftHipX = -0.46 * (clash + rise * 0.5);
        state.rightHipX = 0.26 * (clash + rise * 0.4);
        state.leftKneeSwing = 0.82;
        state.rightKneeSwing = 0.68;
        state.customPelvisYOverride = THREE.MathUtils.lerp(0.78, 0.94, rise);
        // Cyan left blade swings across chest into golden greatsword, then sweeps upward
        state.leftShoulderX = THREE.MathUtils.lerp(-0.56, -2.18, smoothEnvelope(clP));
        state.leftShoulderZ = THREE.MathUtils.lerp(-0.68, 0.72 * clash - 0.36 * rise, smoothEnvelope(clP));
        state.leftElbowX = THREE.MathUtils.lerp(-0.44, -0.18, clP);
        state.leftWristX = -0.3 * rise;
        // Right arm sweeps skyward summoning storm vortex
        state.rightShoulderX = THREE.MathUtils.lerp(-1.68, -2.72, rise);
        state.rightShoulderZ = THREE.MathUtils.lerp(0.88, 0.24, rise);
        state.rightElbowX = -0.14;
        state.targetSlashLight = 3.8 + 1.1 * clash;
        rig.slashLight.color.setHex(clash > 0.55 ? 0x7dd3fc : 0xfde68a);
        if (state.skillBeatsFired === 1 && p >= 0.33) {
          state.skillBeatsFired = 2;
          emitBeat('ds_upper', 1);
        }
      } else if (p < 0.649) {
        const hold = smoothEnvelope((p - 0.484) / 0.12);
        state.spineLeanX = -0.18 * hold;
        state.spineTwistY = 0;
        state.leftHipX = -0.36 * hold;
        state.rightHipX = 0.24 * hold;
        state.leftKneeSwing = 0.72 * hold;
        state.rightKneeSwing = 0.6 * hold;
        state.customPelvisYOverride = 0.92;
        // Right command arm straight skyward holding colossal greatsword up into storm clouds
        state.rightShoulderX = THREE.MathUtils.lerp(-2.72, -2.92, hold);
        state.rightShoulderZ = THREE.MathUtils.lerp(0.24, 0.16, hold);
        state.rightElbowX = -0.08;
        state.leftShoulderX = THREE.MathUtils.lerp(-2.18, -1.62, hold);
        state.leftShoulderZ = THREE.MathUtils.lerp(-0.36, -0.92, hold);
        state.leftElbowX = -0.26;
        state.targetSlashLight = 5.0 * hold;
        rig.slashLight.color.setHex(0xfef08a);
        if (state.skillBeatsFired === 2 && p >= 0.54) {
          state.skillBeatsFired = 3;
          emitBeat('ds_charge', 2);
        }
      } else if (p < 0.87) {
        const rawSl = (p - 0.649) / 0.221;
        const slamW = smoothEnvelope(Math.min(1, rawSl * 4.2));
        state.spineLeanX = THREE.MathUtils.lerp(-0.18, 0.54, slamW);
        state.spineTwistY = 0.18 * slamW;
        state.leftHipX = -0.78 * slamW;
        state.rightHipX = 0.34 * slamW;
        state.leftKneeSwing = 1.32 * slamW;
        state.rightKneeSwing = 1.36 * slamW;
        // Slam straight down into shattered thunder crater & hold weighted embed pose
        state.rightShoulderX = THREE.MathUtils.lerp(-2.92, -0.82, slamW);
        state.rightShoulderZ = THREE.MathUtils.lerp(0.16, -0.14, slamW);
        state.rightElbowX = -0.12;
        state.leftShoulderX = THREE.MathUtils.lerp(-1.62, -0.92, slamW);
        state.leftShoulderZ = THREE.MathUtils.lerp(-0.92, 0.18, slamW);
        state.leftElbowX = -0.18;
        state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.56, slamW);
        state.targetSlashLight = 5.2;
        rig.slashLight.color.setHex(0xfbbf24);
        if (state.skillBeatsFired === 3 && p >= 0.667) {
          state.skillBeatsFired = 4;
          emitBeat('ds_slam', 3);
        }
      } else {
        // Rise cleanly into dual-sword ready stance inside golden circular rune ring (2.48..2.85s)
        const recFade = 1 - smoothEnvelope((p - 0.87) / 0.13);
        state.spineLeanX = 0.54 * recFade;
        state.leftHipX = -0.78 * recFade;
        state.rightHipX = 0.34 * recFade;
        state.leftKneeSwing = 1.32 * recFade;
        state.rightKneeSwing = 1.36 * recFade;
        state.leftShoulderX = -0.92 * recFade - 0.24 * (1 - recFade);
        state.leftShoulderZ = 0.18 * recFade - 0.24 * (1 - recFade);
        state.leftElbowX = -0.22;
        state.rightShoulderX = -0.82 * recFade - 0.24 * (1 - recFade);
        state.rightShoulderZ = -0.14 * recFade + 0.24 * (1 - recFade);
        state.rightElbowX = -0.22;
        state.customPelvisYOverride = recFade > 0.04 ? THREE.MathUtils.lerp(0.92, 0.56, recFade) : null;
        state.targetSlashLight = 3.2 * recFade;
        rig.slashLight.color.setHex(0xfbbf24);
      }
      return true;
    }

    if (preset === 'ds_valkyrie_judgement') {
      // Knight Lv.50 Lightning Dance, V-Leap Pillars, Wide Crescents, X-Slam & Superhero Landing (3.20s)
      // matching reference sheet 8x10:
      // 6 rapid crossed-X slashes (0..0.244) -> Vertical leap BOTH swords overhead in V (0.244..0.431)
      // -> Wide L/R crescent waves (0.431..0.694) -> Heavy X-beam slam & 3 diagonal beams (0.694..0.894)
      // -> Superhero one-knee rune ring landing (0.894..1.0)
      state.targetCombatForwardSpeed = 0;
      if (p < 0.244) {
        const danceP = p / 0.244;
        const sub = Math.min(5.99, danceP * 6);
        const idx = Math.floor(sub);
        const lt = sub - idx;
        const wave = Math.sin(lt * Math.PI);
        const isLeft = idx % 2 === 1;
        state.transformAuraBoost = 1.35;
        state.spineLeanX = 0.28 + 0.1 * wave;
        state.spineTwistY = (isLeft ? -0.68 : 0.68) * wave;
        state.leftHipX = -0.34;
        state.rightHipX = 0.24;
        state.leftKneeSwing = 0.66;
        state.rightKneeSwing = 0.54;
        state.customPelvisYOverride = 0.76;
        // Sharp crossed-X slashes right in front of Knight (no disorienting full spins)
        state.leftShoulderX = isLeft ? -1.56 * wave - 0.52 : -0.92;
        state.leftShoulderZ = isLeft ? THREE.MathUtils.lerp(-1.08, 0.72, wave) : 0.42;
        state.leftElbowX = isLeft ? -0.18 : -0.44;
        state.rightShoulderX = !isLeft ? -1.56 * wave - 0.52 : -0.92;
        state.rightShoulderZ = !isLeft ? THREE.MathUtils.lerp(1.08, -0.72, wave) : -0.42;
        state.rightElbowX = !isLeft ? -0.18 : -0.44;
        state.targetSlashLight = 4.2;
        rig.slashLight.color.setHex(isLeft ? 0x38bdf8 : 0xf0f9ff);
        if (state.skillBeatsFired <= idx && lt >= 0.42) {
          state.skillBeatsFired = idx + 1;
          emitBeat('ds_judgement_flurry', idx);
        }
      } else if (p < 0.431) {
        const leapW = smoothEnvelope((p - 0.244) / 0.12);
        state.transformAuraBoost = 1.65;
        state.spineLeanX = -0.22 * leapW;
        state.spineTwistY = 0;
        state.leftHipX = -0.18 * leapW;
        state.rightHipX = 0.22 * leapW;
        state.leftKneeSwing = 0.44 * leapW;
        state.rightKneeSwing = 0.58 * leapW;
        state.customPelvisYOverride = 0.94;
        // Iconic V-pose overhead: BOTH swords raised high and angled outward (left -Z, right +Z)
        state.leftShoulderX = THREE.MathUtils.lerp(-0.92, -2.85, leapW);
        state.leftShoulderZ = THREE.MathUtils.lerp(0.42, -0.34, leapW);
        state.leftElbowX = -0.12 * leapW;
        state.rightShoulderX = THREE.MathUtils.lerp(-0.92, -2.85, leapW);
        state.rightShoulderZ = THREE.MathUtils.lerp(-0.42, 0.34, leapW);
        state.rightElbowX = -0.12 * leapW;
        state.targetSlashLight = 5.0 * leapW;
        rig.slashLight.color.setHex(0x7dd3fc);
        if (state.skillBeatsFired < 7 && p >= 0.31) {
          state.skillBeatsFired = 7;
          emitBeat('ds_judgement_cast', 6);
        }
      } else if (p < 0.694) {
        // Wide sweeping left crescent (0.431..0.5625) then right crescent (0.5625..0.694)
        const isRight = p >= 0.5625;
        const lt = isRight ? (p - 0.5625) / 0.1315 : (p - 0.431) / 0.1315;
        const swing = Math.sin(Math.min(1, lt) * Math.PI);
        state.transformAuraBoost = 1.35;
        state.spineLeanX = 0.34 * swing + 0.12;
        state.spineTwistY = (isRight ? 0.88 : -0.88) * swing;
        state.leftHipX = -0.44;
        state.rightHipX = 0.28;
        state.leftKneeSwing = 0.72;
        state.rightKneeSwing = 0.62;
        state.customPelvisYOverride = 0.72;
        state.leftShoulderX = !isRight ? -1.48 * swing - 0.36 : -0.56;
        state.leftShoulderZ = !isRight ? THREE.MathUtils.lerp(-1.26, 0.66, lt) : -0.44;
        state.leftElbowX = !isRight ? -0.14 : -0.34;
        state.rightShoulderX = isRight ? -1.48 * swing - 0.36 : -0.56;
        state.rightShoulderZ = isRight ? THREE.MathUtils.lerp(1.26, -0.66, lt) : 0.44;
        state.rightElbowX = isRight ? -0.14 : -0.34;
        state.targetSlashLight = 4.6;
        rig.slashLight.color.setHex(isRight ? 0x7dd3fc : 0x38bdf8);
        const targetBeat = isRight ? 9 : 8;
        if (state.skillBeatsFired < targetBeat && lt >= 0.26) {
          state.skillBeatsFired = targetBeat;
          emitBeat('ds_wave', isRight ? 1 : 0);
        }
      } else if (p < 0.894) {
        // Heavy crossed X-beam slam down at p ≈ 0.719 (2.30s) + braced beam hold
        const rawSl = (p - 0.694) / 0.2;
        const slamW = smoothEnvelope(Math.min(1, rawSl * 4.5));
        state.transformAuraBoost = 1.45;
        state.spineLeanX = THREE.MathUtils.lerp(0.18, 0.56, slamW);
        state.spineTwistY = 0;
        state.leftHipX = -0.68 * slamW;
        state.rightHipX = 0.32 * slamW;
        state.leftKneeSwing = 1.24 * slamW;
        state.rightKneeSwing = 1.16 * slamW;
        state.customPelvisYOverride = THREE.MathUtils.lerp(0.76, 0.6, slamW);
        // Crossed twin blades slammed downward into earth
        state.leftShoulderX = THREE.MathUtils.lerp(-2.2, -0.78, slamW);
        state.leftShoulderZ = THREE.MathUtils.lerp(-0.82, 0.54, slamW);
        state.leftElbowX = -0.14;
        state.rightShoulderX = THREE.MathUtils.lerp(-2.2, -0.78, slamW);
        state.rightShoulderZ = THREE.MathUtils.lerp(0.82, -0.54, slamW);
        state.rightElbowX = -0.14;
        state.targetSlashLight = 5.2;
        rig.slashLight.color.setHex(0xf0f9ff);
        if (state.skillBeatsFired < 10 && p >= 0.719) {
          state.skillBeatsFired = 10;
          emitBeat('ds_judgement_finish', 2);
        }
      } else {
        // Iconic superhero one-knee landing inside glowing blue rune ring (2.86..3.20s)
        const landP = (p - 0.894) / 0.106;
        const kneeW = landP < 0.68 ? 1 : 1 - smoothEnvelope((landP - 0.68) / 0.32);
        state.transformAuraBoost = 1.05 * kneeW;
        state.spineLeanX = 0.62 * kneeW;
        state.spineTwistY = -0.24 * kneeW;
        state.leftHipX = -0.96 * kneeW;
        state.rightHipX = 0.14 * kneeW;
        state.leftKneeSwing = 1.48 * kneeW;
        state.rightKneeSwing = 1.56 * kneeW;
        state.customPelvisYOverride = kneeW > 0.04 ? THREE.MathUtils.lerp(0.92, 0.58, kneeW) : null;
        // Left arm bracing earth, right sword swept cleanly back-outward
        state.leftShoulderX = THREE.MathUtils.lerp(-0.24, -1.04, kneeW);
        state.leftShoulderZ = THREE.MathUtils.lerp(-0.22, -0.14, kneeW);
        state.leftElbowX = THREE.MathUtils.lerp(-0.22, -0.16, kneeW);
        state.rightShoulderX = THREE.MathUtils.lerp(-0.24, -0.44, kneeW);
        state.rightShoulderZ = THREE.MathUtils.lerp(0.22, 0.96, kneeW);
        state.rightElbowX = THREE.MathUtils.lerp(-0.22, -0.28, kneeW);
        state.targetSlashLight = 3.2 * kneeW;
        rig.slashLight.color.setHex(0x38bdf8);
      }
      return true;
    }

    return false;
  };

  if (state.skillKit === 'normal_sword') {
    if (state.posePreset && evaluateDualSwordPreset(state.posePreset)) {
      if (p >= 1) {
        state.skillFinished = true;
        state.shieldHiddenForThrow = false;
        state.refreshVisibilityNeeded = true;
      }
      return;
    }
    if (state.skillSlot === 1) {
      const thrustPhase =
        p < 0.44
          ? smoothEnvelope(Math.max(0, (p - 0.12) / 0.24)) *
            (1 - smoothEnvelope(Math.max(0, (p - 0.36) / 0.12)))
          : 0;
      const liftPhase =
        p >= 0.40
          ? smoothEnvelope((p - 0.40) / 0.24) * (1 - smoothEnvelope(Math.max(0, (p - 0.72) / 0.28)))
          : 0;
      const lungePulse = p > 0.16 && p < 0.40 ? Math.sin(((p - 0.16) / 0.24) * Math.PI) : 0;
      void lungePulse;
      state.targetCombatForwardSpeed = 0;

      state.leftHipX = -0.45 * (thrustPhase + liftPhase * 0.7);
      state.rightHipX = 0.25 * thrustPhase - 0.35 * liftPhase;
      state.leftKneeSwing = 0.72 * (thrustPhase + liftPhase * 0.6);
      state.rightKneeSwing = 0.42;
      state.spineLeanX = 0.34 * thrustPhase - 0.18 * liftPhase;
      state.spineTwistY = -0.42 * thrustPhase + 0.56 * liftPhase;

      state.rightShoulderX = -1.52 * thrustPhase - 2.35 * liftPhase;
      state.rightShoulderZ = 0.12 + 0.38 * liftPhase;
      state.rightShoulderY = 0.15 * thrustPhase - 0.42 * liftPhase;
      state.rightElbowX = -0.14 * thrustPhase - 0.28 * liftPhase;
      state.rightWristX = -0.15 * thrustPhase - 0.55 * liftPhase;

      // Off-hand second sword lunges and uppercuts in crossed dual-blade sequence
      state.leftShoulderX = -1.48 * thrustPhase - 2.28 * liftPhase;
      state.leftShoulderZ = -0.14 - 0.38 * liftPhase;
      state.leftShoulderY = -0.12 * thrustPhase + 0.42 * liftPhase;
      state.leftElbowX = -0.16 * thrustPhase - 0.28 * liftPhase;
      state.leftWristX = -0.15 * thrustPhase - 0.52 * liftPhase;

      if (p >= 0.22 && p <= 0.48) {
        const w = Math.sin(((p - 0.22) / 0.26) * Math.PI);
        state.bashOpacity = w * 0.56;
        state.bashScale = 0.88 + w * 0.24;
        state.bashProgress = (p - 0.22) / 0.26;
        state.targetSlashLight = w * 2.4;
        rig.bashTrailMesh.position.set(0.0, 1.24, 1.25);
        rig.slashLight.color.setHex(0x0284c7);
      } else if (p > 0.48 && p < 0.88) {
        const w = Math.sin(((p - 0.48) / 0.40) * Math.PI);
        state.slashOpacity = w * 0.58;
        state.slashScale = 1.12 + w * 0.2;
        state.slashProgress = smoothEnvelope((p - 0.48) / 0.40);
        state.leftSlashOpacity = w * 0.54;
        state.leftSlashScale = 1.08 + w * 0.18;
        state.leftSlashProgress = state.slashProgress;
        state.targetSlashLight = w * 2.8;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) {
          rig.slashTrailMesh.geometry = slashCrescentGeo;
        }
        rig.slashTrailMesh.position.set(0.16, 1.36, 0.48);
        rig.slashTrailMesh.rotation.set(0, Math.PI * 0.5, -0.32);
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) {
          rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        }
        rig.leftSlashTrailMesh.position.set(-0.16, 1.36, 0.48);
        rig.leftSlashTrailMesh.rotation.set(0, Math.PI * 0.5, 0.32);
        rig.slashLight.color.setHex(0x0369a1);
      }

      if (state.skillBeatsFired === 0 && p >= 0.26) {
        state.skillBeatsFired = 1;
        emitBeat('thrust');
      }
      if (state.skillBeatsFired === 1 && p >= 0.52) {
        state.skillBeatsFired = 2;
        emitBeat('uppercut');
      }
    } else if (state.skillSlot === 2) {
      // Hurl spinning lightning phantom blade while keeping physical dual swords drawn
      const throwEase = p < 0.28 ? smoothEnvelope(p / 0.28) : 1 - smoothEnvelope(Math.max(0, (p - 0.28) / 0.18));
      const holdReach =
        p >= 0.22 && p < 0.84
          ? smoothEnvelope((p - 0.22) / 0.14) * (1 - smoothEnvelope(Math.max(0, (p - 0.72) / 0.14)))
          : 0;
      const yankPull = p >= 0.62 && p < 0.88 ? Math.sin(((p - 0.62) / 0.26) * Math.PI) : 0;

      state.pelvisYaw = -0.35 * throwEase + 0.22 * holdReach;
      state.spineTwistY = -0.48 * throwEase + 0.36 * holdReach - 0.26 * yankPull;
      state.spineLeanX = 0.14 * holdReach - 0.18 * yankPull;

      state.leftHipX = -0.36;
      state.leftKneeSwing = 0.62;
      state.rightHipX = 0.22;
      state.rightKneeSwing = 0.38;

      state.leftShoulderX = -1.42 * (throwEase + holdReach) + 0.32 * yankPull;
      state.leftShoulderZ = -0.78 * (1 - holdReach) - 0.12 * holdReach;
      state.leftShoulderY = 0.52 * throwEase + 0.12 * holdReach;
      state.leftElbowX = -0.18 * holdReach - 0.65 * yankPull;
      state.leftWristX = -0.22 * holdReach;

      state.rightShoulderX = -0.32;
      state.rightShoulderZ = 0.18;
      state.rightElbowX = -0.78;
      state.targetSlashLight = holdReach * 2.2;
      rig.slashLight.color.setHex(0x0284c7);

      if (state.skillBeatsFired === 0 && p >= 0.22) {
        state.skillBeatsFired = 1;
        getLeftHandWorldPos(_tmpVec);
        emitBeat('shield_throw', 0, _tmpVec);
      }
    } else if (state.skillSlot === 3) {
      // Raise both swords skyward then slam dual shockwave into the earth
      const raiseW = p < 0.45 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope(Math.max(0, (p - 0.45) / 0.14));
      const slamW =
        p >= 0.44
          ? smoothEnvelope((p - 0.44) / 0.16) * (1 - smoothEnvelope(Math.max(0, (p - 0.78) / 0.22)))
          : 0;

      state.leftHipX = -0.36 * (raiseW + slamW * 1.4);
      state.rightHipX = 0.22 * slamW;
      state.leftKneeSwing = 0.46 + 0.56 * slamW;
      state.rightKneeSwing = 0.38 + 0.38 * slamW;
      state.spineLeanX = -0.22 * raiseW + 0.38 * slamW;
      state.spineTwistY = 0.22 * raiseW - 0.28 * slamW;

      state.leftShoulderX = -2.42 * raiseW - 0.42 * slamW;
      state.leftShoulderZ = -0.35 * raiseW - 0.18 * slamW;
      state.leftShoulderY = 0.25 * raiseW;
      state.leftElbowX = -0.32 * raiseW - 0.82 * slamW;

      state.rightShoulderX = -2.42 * raiseW - 0.42 * slamW;
      state.rightShoulderZ = 0.35 * raiseW + 0.18 * slamW;
      state.rightShoulderY = -0.25 * raiseW;
      state.rightElbowX = -0.32 * raiseW - 0.82 * slamW;

      state.targetSlashLight = Math.max(raiseW * 1.6, slamW * 3.0);
      rig.slashLight.color.setHex(0x0369a1);

      if (state.skillBeatsFired === 0 && p >= 0.08) {
        state.skillBeatsFired = 1;
        getLeftHandWorldPos(_tmpVec);
        emitBeat('shield_raise', 0, _tmpVec);
      }
      if (state.skillBeatsFired === 1 && p >= 0.48) {
        state.skillBeatsFired = 2;
        emitBeat('shield_slam');
      }
    } else {
      const s1 = p < 0.32 ? Math.sin((p / 0.32) * Math.PI) : 0;
      const s2 = p >= 0.30 && p < 0.62 ? Math.sin(((p - 0.30) / 0.32) * Math.PI) : 0;
      const thrustW =
        p >= 0.60
          ? smoothEnvelope((p - 0.60) / 0.16) * (1 - smoothEnvelope(Math.max(0, (p - 0.84) / 0.16)))
          : 0;
      state.targetCombatForwardSpeed = 0;

      state.leftHipX = -0.45 * (s1 + s2 + thrustW);
      state.rightHipX = 0.28 * (s1 + s2 + thrustW);
      state.leftKneeSwing = 0.72;
      state.rightKneeSwing = 0.42;
      state.spineTwistY = 0.65 * s1 - 0.68 * s2 - 0.28 * thrustW;
      state.spineLeanX = 0.22 * (s1 + s2) + 0.36 * thrustW;

      if (p < 0.32) {
        state.rightShoulderX = -1.35 * s1 - 0.45;
        state.rightShoulderZ = 0.88 * (1 - s1) - 0.35 * s1;
        state.rightShoulderY = -0.68 + 1.32 * s1;
        state.rightElbowX = -0.32;
        state.leftShoulderX = -0.48;
        state.leftShoulderZ = -0.22;
        state.leftElbowX = -0.88;
      } else if (p < 0.62) {
        state.leftShoulderX = -1.35 * s2 - 0.45;
        state.leftShoulderZ = -0.88 * (1 - s2) + 0.35 * s2;
        state.leftShoulderY = 0.68 - 1.32 * s2;
        state.leftElbowX = -0.32;
        state.rightShoulderX = -0.48;
        state.rightShoulderZ = 0.22;
        state.rightElbowX = -0.88;
      } else {
        state.rightShoulderX = -1.52 * thrustW;
        state.rightShoulderZ = 0.12;
        state.rightElbowX = -0.08;
        state.rightWristX = -0.22 * thrustW;
        state.leftShoulderX = -1.50 * thrustW;
        state.leftShoulderZ = -0.12;
        state.leftElbowX = -0.08;
        state.leftWristX = -0.22 * thrustW;
      }

      if (p > 0.08 && p < 0.58) {
        const wave = s1 > 0 ? s1 : s2;
        if (s1 > 0) {
          state.slashOpacity = wave * 0.58;
          state.slashScale = 1.38 + wave * 0.28;
          state.slashProgress = p / 0.32;
          if (rig.slashTrailMesh.geometry !== slashCrescentGeo) {
            rig.slashTrailMesh.geometry = slashCrescentGeo;
          }
          rig.slashTrailMesh.position.set(0, 1.28, 0.42);
          rig.slashTrailMesh.rotation.set(Math.PI * 0.46, -0.45, 0.2);
        } else {
          state.leftSlashOpacity = wave * 0.58;
          state.leftSlashScale = 1.38 + wave * 0.28;
          state.leftSlashProgress = (p - 0.30) / 0.32;
          if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) {
            rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
          }
          rig.leftSlashTrailMesh.position.set(0, 1.28, 0.42);
          rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.46, 0.45, -0.2);
        }
        state.targetSlashLight = wave * 2.8;
        rig.slashLight.color.setHex(0x0369a1);
      } else if (p >= 0.62 && p <= 0.94) {
        const bw = Math.sin(((p - 0.62) / 0.32) * Math.PI);
        state.bashOpacity = bw * 0.58;
        state.bashScale = 1.02 + bw * 0.28;
        state.bashProgress = (p - 0.62) / 0.32;
        state.targetSlashLight = bw * 3.0;
        rig.bashTrailMesh.position.set(0.0, 1.24, 1.28);
        rig.slashLight.color.setHex(0x0284c7);
      }

      if (state.skillBeatsFired === 0 && p >= 0.16) {
        state.skillBeatsFired = 1;
        emitBeat('slash1', 1);
      }
      if (state.skillBeatsFired === 1 && p >= 0.44) {
        state.skillBeatsFired = 2;
        emitBeat('slash2', 2);
      }
      if (state.skillBeatsFired === 2 && p >= 0.72) {
        state.skillBeatsFired = 3;
        emitBeat('thrust_wave', 3);
      }
    }
  } else if (state.skillKit === 'normal_bow') {
    const evaluateBowPreset = (preset: string): boolean => {
      const nockWorldOrigin = (out: THREE.Vector3) => {
        group.updateMatrixWorld(true);
        rig.nockedArrow.updateMatrixWorld(true);
        out.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
        return out;
      };

      if (preset === 'bow_emerald_quick') {
        const holdAim = p < 0.72 ? smoothEnvelope(p / 0.16) : 1 - smoothEnvelope((p - 0.72) / 0.28);
        const hop = p >= 0.38 && p < 0.78 ? Math.sin(((p - 0.38) / 0.40) * Math.PI) : 0;
        state.bowDrawAmount = p < 0.38 ? smoothEnvelope(p / 0.32) : Math.max(0, 1 - (p - 0.38) / 0.10);
        state.bowIkTarget = holdAim;
        state.bowRecoilFollow = hop;
        state.targetCombatForwardSpeed = 0;
        state.leftHipX = -0.32 * holdAim;
        state.rightHipX = 0.22 * holdAim;
        state.leftKneeSwing = 0.54 * holdAim;
        state.rightKneeSwing = 0.42 * holdAim;
        state.pelvisYaw = 0.24 * holdAim;
        state.spineTwistY = 0.38 * holdAim;
        state.spineLeanX = -0.14 * hop;
        state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
        state.leftShoulderX = -1.48 * holdAim - state.bowAimPitch * holdAim;
        state.leftShoulderZ = -0.94 * holdAim;
        state.leftShoulderY = 0.14 * holdAim;
        state.leftElbowX = -0.14 * holdAim;
        state.leftWristX = -0.04 * holdAim;
        state.leftWristY = 0;
        state.targetSlashLight = holdAim * 4.4;
        rig.slashLight.color.setHex(0x059669);
        if (state.skillBeatsFired === 0 && p >= 0.38) {
          state.skillBeatsFired = 1;
          emitBeat('bow_quick', 0, nockWorldOrigin(_tmpVec));
        }
        return true;
      }

      if (preset === 'bow_wind_volley') {
        const holdAim = p < 0.86 ? smoothEnvelope(p / 0.14) : 1 - smoothEnvelope((p - 0.86) / 0.14);
        const localCycle = (p * 3) % 1;
        state.bowDrawAmount =
          p < 0.80
            ? localCycle < 0.56
              ? smoothEnvelope(localCycle / 0.56)
              : Math.max(0, 1 - (localCycle - 0.56) / 0.18)
            : 0;
        state.bowIkTarget = holdAim;
        state.bowRecoilFollow = p < 0.82 && localCycle >= 0.56 ? Math.sin(((localCycle - 0.56) / 0.44) * Math.PI) * 0.6 : 0;
        state.leftHipX = -0.46 * holdAim;
        state.rightHipX = 0.28 * holdAim;
        state.leftKneeSwing = 0.68 * holdAim;
        state.rightKneeSwing = 0.44 * holdAim;
        state.pelvisYaw = 0.26 * holdAim;
        state.spineTwistY = 0.40 * holdAim;
        state.spineLeanX = 0.08 * holdAim;
        state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
        state.leftShoulderX = -1.52 * holdAim - state.bowAimPitch * holdAim;
        state.leftShoulderZ = -0.92 * holdAim;
        state.leftShoulderY = 0.16 * holdAim;
        state.leftElbowX = -0.14 * holdAim;
        state.leftWristX = -0.04 * holdAim;
        state.leftWristY = 0;
        state.targetSlashLight = holdAim * 4.8;
        rig.slashLight.color.setHex(0x0284c7);
        const marks = [0.22, 0.48, 0.74];
        if (state.skillBeatsFired < marks.length && p >= marks[state.skillBeatsFired]) {
          const idx = state.skillBeatsFired++;
          emitBeat('bow_volley', idx, nockWorldOrigin(_tmpVec));
        }
        return true;
      }

      if (preset === 'bow_twin_pierce') {
        const coil = p < 0.36 ? smoothEnvelope(p / 0.30) : 1 - smoothEnvelope(Math.max(0, (p - 0.36) / 0.18));
        const holdAim = p < 0.80 ? smoothEnvelope(p / 0.18) : 1 - smoothEnvelope((p - 0.80) / 0.20);
        const snap = p >= 0.42 && p < 0.78 ? Math.sin(((p - 0.42) / 0.36) * Math.PI) : 0;
        state.bowDrawAmount = p < 0.44 ? smoothEnvelope(p / 0.38) : Math.max(0, 1 - (p - 0.44) / 0.10);
        state.bowIkTarget = holdAim;
        state.bowRecoilFollow = snap * 0.9;
        state.pelvisYaw = 0.26 * holdAim + 0.10 * coil;
        state.spineTwistY = 0.40 * holdAim + 0.08 * coil;
        state.spineLeanX = 0.10 * coil - 0.14 * snap;
        state.leftHipX = -0.44 * holdAim;
        state.rightHipX = 0.28 * holdAim;
        state.leftKneeSwing = 0.72 * holdAim;
        state.rightKneeSwing = 0.46 * holdAim;
        state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
        state.leftShoulderX = -1.50 * holdAim - state.bowAimPitch * holdAim;
        state.leftShoulderZ = -0.96 * holdAim;
        state.leftShoulderY = 0.16 * holdAim;
        state.leftElbowX = -0.14 * holdAim;
        state.leftWristX = -0.04 * holdAim;
        state.leftWristY = 0;
        state.targetSlashLight = holdAim * 5.2;
        rig.slashLight.color.setHex(0x0369a1);
        if (state.skillBeatsFired === 0 && p >= 0.44) {
          state.skillBeatsFired = 1;
          emitBeat('bow_pierce', 0, nockWorldOrigin(_tmpVec));
        }
        return true;
      }

      if (preset === 'bow_gale_tornado') {
        const spinT = p < 0.44 ? smoothEnvelope(p / 0.44) : 1;
        state.spinYawAdditive = -Math.PI * 2 * spinT;
        const holdAim = p < 0.84 ? smoothEnvelope(p / 0.16) : 1 - smoothEnvelope((p - 0.84) / 0.16);
        const leanBack = p >= 0.34 && p < 0.56 ? smoothEnvelope((p - 0.34) / 0.20) : p >= 0.56 ? Math.max(0, 1 - (p - 0.56) / 0.18) : 0;
        state.bowDrawAmount = p < 0.48 ? smoothEnvelope(p / 0.42) : Math.max(0, 1 - (p - 0.48) / 0.10);
        state.bowIkTarget = holdAim;
        state.bowRecoilFollow = p >= 0.48 && p < 0.82 ? Math.sin(((p - 0.48) / 0.34) * Math.PI) : 0;
        state.pelvisYaw = 0.24 * holdAim;
        state.spineTwistY = 0.38 * holdAim;
        state.spineLeanX = -0.22 * leanBack;
        state.leftHipX = -0.38 * holdAim;
        state.rightHipX = 0.24 * holdAim;
        state.leftKneeSwing = 0.62 * holdAim;
        state.rightKneeSwing = 0.48 * holdAim;
        state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
        state.leftShoulderX = -1.52 * holdAim - state.bowAimPitch * holdAim;
        state.leftShoulderZ = -0.95 * holdAim;
        state.leftShoulderY = 0.14 * holdAim;
        state.leftElbowX = -0.14 * holdAim;
        state.leftWristX = -0.04 * holdAim;
        state.leftWristY = 0;
        state.targetSlashLight = holdAim * 5.6;
        rig.slashLight.color.setHex(0x0f766e);
        if (state.skillBeatsFired === 0 && p >= 0.48) {
          state.skillBeatsFired = 1;
          emitBeat('bow_tornado', 0, nockWorldOrigin(_tmpVec));
        }
        return true;
      }

      if (preset === 'bow_multi_rain') {
        const holdAim = p < 0.86 ? smoothEnvelope(p / 0.16) : 1 - smoothEnvelope((p - 0.86) / 0.14);
        const localCycle = (p * 3) % 1;
        state.bowDrawAmount =
          p < 0.78
            ? localCycle < 0.58
              ? smoothEnvelope(localCycle / 0.58)
              : Math.max(0, 1 - (localCycle - 0.58) / 0.18)
            : 0;
        state.bowIkTarget = holdAim;
        state.pelvisYaw = 0.24 * holdAim;
        state.spineTwistY = 0.38 * holdAim;
        state.spineLeanX = -0.26 * holdAim;
        state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
        state.bowHeadPitchOverride = -0.76 * holdAim;
        state.leftShoulderX = -2.30 * holdAim;
        state.leftShoulderZ = -0.82 * holdAim;
        state.leftShoulderY = 0.14 * holdAim;
        state.leftElbowX = -0.14 * holdAim;
        state.leftWristX = -0.04 * holdAim;
        state.leftWristY = 0;
        state.targetSlashLight = holdAim * 5.4;
        rig.slashLight.color.setHex(0x0284c7);
        const shotMarks = [0.22, 0.48, 0.74];
        if (state.skillBeatsFired < shotMarks.length && p >= shotMarks[state.skillBeatsFired]) {
          const idx = state.skillBeatsFired++;
          emitBeat('bow_rain', idx, nockWorldOrigin(_tmpVec), new THREE.Vector3(0, 1, 0.16));
        }
        return true;
      }

      if (preset === 'bow_golden_lightning') {
        const holdAim = p < 0.84 ? smoothEnvelope(p / 0.18) : 1 - smoothEnvelope((p - 0.84) / 0.16);
        const charge = p < 0.52 ? smoothEnvelope(p / 0.46) : Math.max(0, 1 - (p - 0.52) / 0.14);
        const snap = p >= 0.52 && p < 0.84 ? Math.sin(((p - 0.52) / 0.32) * Math.PI) : 0;
        state.bowDrawAmount = p < 0.52 ? smoothEnvelope(p / 0.44) : Math.max(0, 1 - (p - 0.52) / 0.10);
        state.bowIkTarget = holdAim;
        state.bowRecoilFollow = snap * 1.1;
        state.transformAuraBoost = 0.55 * charge + 0.9 * snap;
        state.leftHipX = -0.50 * holdAim;
        state.rightHipX = 0.34 * holdAim;
        state.leftKneeSwing = 0.78 * holdAim;
        state.rightKneeSwing = 0.58 * holdAim;
        state.pelvisYaw = 0.24 * holdAim;
        state.spineTwistY = 0.40 * holdAim;
        state.spineLeanX = 0.12 * charge - 0.18 * snap;
        state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
        state.leftShoulderX = -1.52 * holdAim - state.bowAimPitch * holdAim;
        state.leftShoulderZ = -0.96 * holdAim;
        state.leftShoulderY = 0.16 * holdAim;
        state.leftElbowX = -0.14 * holdAim;
        state.leftWristX = -0.04 * holdAim;
        state.leftWristY = 0;
        state.targetSlashLight = holdAim * 6.0;
        rig.slashLight.color.setHex(0xd97706);
        if (state.skillBeatsFired === 0 && p >= 0.16) {
          state.skillBeatsFired = 1;
          emitBeat('bow_lightning_charge', 0, nockWorldOrigin(_tmpVec));
        }
        if (state.skillBeatsFired === 1 && p >= 0.52) {
          state.skillBeatsFired = 2;
          emitBeat('bow_lightning', 1, nockWorldOrigin(_tmpVec));
        }
        return true;
      }

      if (preset === 'bow_starlight_burst') {
        const holdAim = p < 0.84 ? smoothEnvelope(p / 0.18) : 1 - smoothEnvelope((p - 0.84) / 0.16);
        const snap = p >= 0.48 && p < 0.84 ? Math.sin(((p - 0.48) / 0.36) * Math.PI) : 0;
        state.bowDrawAmount = p < 0.48 ? smoothEnvelope(p / 0.40) : Math.max(0, 1 - (p - 0.48) / 0.10);
        state.bowIkTarget = holdAim;
        state.bowRecoilFollow = snap;
        state.transformAuraBoost = 0.7 * holdAim;
        state.wingBurstSpread = 0.45 * snap;
        state.leftHipX = -0.30 * holdAim;
        state.rightHipX = 0.24 * holdAim;
        state.leftKneeSwing = 0.50 * holdAim;
        state.rightKneeSwing = 0.40 * holdAim;
        state.pelvisYaw = 0.24 * holdAim;
        state.spineTwistY = 0.38 * holdAim;
        state.spineLeanX = -0.10 * holdAim;
        state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
        state.leftShoulderX = -1.60 * holdAim - state.bowAimPitch * holdAim;
        state.leftShoulderZ = -0.94 * holdAim;
        state.leftShoulderY = 0.14 * holdAim;
        state.leftElbowX = -0.14 * holdAim;
        state.leftWristX = -0.04 * holdAim;
        state.leftWristY = 0;
        state.targetSlashLight = holdAim * 6.2;
        rig.slashLight.color.setHex(0x0284c7);
        if (state.skillBeatsFired === 0 && p >= 0.48) {
          state.skillBeatsFired = 1;
          emitBeat('bow_starlight', 0, nockWorldOrigin(_tmpVec));
        }
        return true;
      }

      if (preset === 'bow_phoenix_strike') {
        const flipT = Math.min(1, p / 0.40);
        const holdAim =
          p >= 0.28 && p < 0.88
            ? smoothEnvelope((p - 0.28) / 0.16) * (1 - smoothEnvelope(Math.max(0, (p - 0.74) / 0.14)))
            : 0;
        const recoil = p >= 0.50 && p < 0.78 ? Math.sin(((p - 0.50) / 0.28) * Math.PI) : 0;
        state.pelvisPitchFlip = Math.PI * 2 * smoothEnvelope(flipT);
        state.bowDrawAmount = p >= 0.26 && p < 0.52 ? smoothEnvelope((p - 0.26) / 0.22) : Math.max(0, 1 - (p - 0.52) / 0.08);
        state.bowIkTarget = holdAim;
        state.bowRecoilFollow = recoil;
        state.wingBurstSpread = p >= 0.26 ? Math.sin(Math.min(1, (p - 0.26) / 0.64) * Math.PI) * 1.05 : 0;
        state.transformAuraBoost = 0.85 * holdAim;
        const airEase = smoothEnvelope(Math.min(1, p / 0.20));
        state.leftHipX = THREE.MathUtils.lerp(-0.76, -0.58 - recoil * 0.1, airEase * (1 - flipT * 0.25));
        state.rightHipX = THREE.MathUtils.lerp(-0.56, 0.24 + recoil * 0.14, smoothEnvelope(Math.max(0, (p - 0.34) / 0.24)));
        state.leftKneeSwing = THREE.MathUtils.lerp(1.34, 1.12, smoothEnvelope(Math.max(0, (p - 0.34) / 0.24)));
        state.rightKneeSwing = THREE.MathUtils.lerp(1.16, 0.58, smoothEnvelope(Math.max(0, (p - 0.34) / 0.24)));
        state.pelvisYaw = 0.14 * holdAim;
        state.spineTwistY = 0.68 * holdAim;
        state.spineLeanX = 0.14 * holdAim - 0.06 * recoil;
        state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
        state.bowHeadPitchOverride = 0.26 * holdAim;
        state.leftShoulderX = -1.24 * holdAim - 0.52 * (1 - holdAim);
        state.leftShoulderZ = -0.94 * holdAim;
        state.leftShoulderY = 0.14 * holdAim;
        state.leftElbowX = -0.16;
        state.leftWristX = 0.126 * holdAim;
        state.leftWristY = -0.162 * holdAim;
        state.targetSlashLight = 5.4;
        rig.slashLight.color.setHex(0xb45309);
        if (state.skillBeatsFired === 0 && p >= 0.50) {
          state.skillBeatsFired = 1;
          emitBeat('bow_phoenix', 0, nockWorldOrigin(_tmpVec));
        }
        return true;
      }

      if (preset === 'bow_apocalypse_storm') {
        const hoverW = p < 0.16 ? smoothEnvelope(p / 0.16) : p > 0.86 ? 1 - smoothEnvelope((p - 0.86) / 0.14) : 1;
        const spinT = smoothEnvelope(THREE.MathUtils.clamp((p - 0.10) / 0.78, 0, 1));
        state.spinYawAdditive = -Math.PI * 4 * spinT;
        state.wingBurstSpread = hoverW * 1.38;
        state.transformAuraBoost = hoverW * 1.55;
        state.customPelvisYOverride = 0.96 + hoverW * 0.46;
        const localCycle = (p * 3) % 1;
        state.bowDrawAmount = p < 0.84 ? Math.max(0.4, smoothEnvelope(localCycle / 0.65)) : 0;
        state.bowIkTarget = hoverW;
        state.leftHipX = -0.24 * hoverW;
        state.rightHipX = 0.18 * hoverW;
        state.leftKneeSwing = 0.38 * hoverW;
        state.rightKneeSwing = 0.32 * hoverW;
        state.pelvisYaw = 0.14 * hoverW;
        state.spineTwistY = 0.68 * hoverW;
        state.spineLeanX = -0.14 * hoverW;
        state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
        state.leftShoulderX = -1.72 * hoverW - state.bowAimPitch * 0.5 * hoverW;
        state.leftShoulderZ = -0.94 * hoverW;
        state.leftElbowX = -0.16 * hoverW;
        state.leftWristX = 0.126 * hoverW;
        state.leftWristY = -0.162 * hoverW;
        state.targetSlashLight = hoverW * 6.8;
        rig.slashLight.color.setHex(0xb45309);
        const marks = [0.28, 0.54, 0.78];
        if (state.skillBeatsFired < marks.length && p >= marks[state.skillBeatsFired]) {
          const idx = state.skillBeatsFired++;
          emitBeat('bow_apocalypse', idx, nockWorldOrigin(_tmpVec));
        }
        return true;
      }

      if (preset === 'bow_lv35_phoenix_rain') {
        // Exact 10-row pose timeline matching 6000.png (2.25s graceful rhythmic 10-arrow Phoenix Rain)
        rig.slashLight.color.setHex(0x00ff88);
        state.bowHeadYawOverride = null;
        state.bowHeadPitchOverride = null;
        state.pelvisPitchFlip = 0;

        if (p < 0.08) {
          // 0.00-0.18s (Row 1): Wide grounded crouch draw collecting wind vortex
          const w = smoothEnvelope(p / 0.08);
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.90, 0.56, w);
          state.pelvisYaw = 0.24 * w;
          state.spineTwistY = 0.36 * w;
          state.spineLeanX = 0.12 * w;
          state.leftHipX = -0.78 * w;
          state.rightHipX = 0.44 * w;
          state.leftKneeSwing = 1.32 * w;
          state.rightKneeSwing = 1.12 * w;
          state.bowIkTarget = w;
          state.bowDrawAmount = w * 0.72;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.leftShoulderX = -1.48 * w;
          state.leftShoulderZ = -0.90 * w;
          state.leftElbowX = -0.14 * w;
          state.transformAuraBoost = 0.65 * w;
          state.targetSlashLight = 2.8 + w * 2.2;
        } else if (p < 0.16) {
          // 0.18-0.36s (Row 2): Peak draw aimed upward 45-60 deg with emerald bow fire
          const dp = (p - 0.08) / 0.08;
          const ease = smoothEnvelope(dp);
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.56, 0.72, ease);
          state.pelvisYaw = 0.28;
          state.spineTwistY = 0.42;
          state.spineLeanX = THREE.MathUtils.lerp(0.12, -0.28, ease);
          state.leftHipX = -0.72;
          state.rightHipX = 0.46;
          state.leftKneeSwing = 1.18;
          state.rightKneeSwing = 0.72;
          state.bowIkTarget = 1.0;
          state.bowDrawAmount = 0.72 + ease * 0.28;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.bowHeadPitchOverride = -0.38 * ease;
          state.leftShoulderX = THREE.MathUtils.lerp(-1.48, -2.18, ease);
          state.leftShoulderZ = -0.94;
          state.leftShoulderY = 0.14;
          state.leftElbowX = -0.12;
          state.transformAuraBoost = 0.85 + ease * 0.45;
          state.targetSlashLight = 5.4 + ease * 2.6;
        } else if (p < 0.52) {
          // 0.36-1.17s (Rows 3-6 early): Rhythmic 10-shot upward-forward releases (0.09s cadence per arrow!)
          const rp = (p - 0.16) / 0.36;
          const shotIdx = Math.min(9, Math.floor(rp * 10));
          const shotLocal = (rp * 10) - shotIdx;
          const drawPulse = shotLocal < 0.35
            ? smoothEnvelope(shotLocal / 0.35)
            : Math.max(0.12, 1 - (shotLocal - 0.35) / 0.45);
          const recoil = shotLocal >= 0.28
            ? Math.sin(Math.min(1, (shotLocal - 0.28) / 0.72) * Math.PI)
            : 0;
          const sway = Math.sin(rp * Math.PI * 5) * 0.08;
          const rise = smoothEnvelope(Math.min(1, rp * 2.4));
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.72, 0.86, rise);
          state.pelvisYaw = 0.24 + sway * 0.5;
          state.spineTwistY = 0.38 + sway * 0.6;
          state.spineLeanX = THREE.MathUtils.lerp(-0.28, 0.06, rp) - recoil * 0.08;
          state.leftHipX = THREE.MathUtils.lerp(-0.68, -0.52, rp);
          state.rightHipX = 0.42;
          state.leftKneeSwing = THREE.MathUtils.lerp(1.06, 0.78, rp);
          state.rightKneeSwing = 0.54;
          state.bowIkTarget = 1.0;
          state.bowDrawAmount = 0.28 + drawPulse * 0.70;
          state.bowRecoilFollow = recoil * 0.92;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.bowHeadPitchOverride = THREE.MathUtils.lerp(-0.34, -0.06, rp);
          state.leftShoulderX = THREE.MathUtils.lerp(-2.22, -1.72, rp) - recoil * 0.12;
          state.leftShoulderZ = -0.92;
          state.leftShoulderY = 0.14 + sway * 0.4;
          state.leftElbowX = -0.12;
          state.wingBurstSpread = 0.35 * recoil;
          state.transformAuraBoost = 0.90 + recoil * 0.30;
          state.targetSlashLight = 6.2 + recoil * 1.8;
        } else if (p < 0.86) {
          // 1.17-1.94s (Rows 6-8): Braced forward channeling stance watching emerald arrows rain onto target
          const ip = (p - 0.52) / 0.34;
          const ease = smoothEnvelope(Math.min(1, ip * 2.5));
          const pulse = Math.abs(Math.sin(ip * Math.PI * 8));
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.86, 0.76, ease) + pulse * 0.02;
          state.pelvisYaw = 0.20;
          state.spineTwistY = 0.34;
          state.spineLeanX = THREE.MathUtils.lerp(0.06, 0.18, ease) - pulse * 0.04;
          state.leftHipX = -0.60;
          state.rightHipX = 0.46;
          state.leftKneeSwing = 0.94;
          state.rightKneeSwing = 0.56;
          state.bowIkTarget = 0.86;
          state.bowDrawAmount = 0;
          state.bowRecoilFollow = pulse * 0.35;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.bowHeadPitchOverride = 0.14;
          state.leftShoulderX = THREE.MathUtils.lerp(-1.72, -1.42, ease) - pulse * 0.08;
          state.leftShoulderZ = -0.86;
          state.leftElbowX = -0.16;
          state.transformAuraBoost = 0.88 + pulse * 0.28;
          state.targetSlashLight = 6.4 + pulse * 2.0;
        } else if (p < 0.94) {
          // 1.94-2.12s (Row 9): Lower bow smoothly & recovery step from cumulative ground blast
          const rp = (p - 0.86) / 0.08;
          const ease = smoothEnvelope(rp);
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.76, 0.86, ease);
          state.pelvisYaw = 0.20 * (1 - ease * 0.6);
          state.spineTwistY = 0.34 * (1 - ease * 0.65);
          state.spineLeanX = THREE.MathUtils.lerp(0.18, 0.08, ease);
          state.leftHipX = THREE.MathUtils.lerp(-0.60, -0.32, ease);
          state.rightHipX = THREE.MathUtils.lerp(0.46, 0.24, ease);
          state.leftKneeSwing = THREE.MathUtils.lerp(0.94, 0.48, ease);
          state.rightKneeSwing = THREE.MathUtils.lerp(0.56, 0.34, ease);
          state.bowIkTarget = 0.86 * (1 - ease);
          state.bowDrawAmount = 0;
          state.leftShoulderX = THREE.MathUtils.lerp(-1.42, -0.58, ease);
          state.leftShoulderZ = THREE.MathUtils.lerp(-0.86, -0.36, ease);
          state.leftElbowX = -0.18;
          state.transformAuraBoost = 0.60 * (1 - ease);
          state.targetSlashLight = 5.2 * (1 - ease * 0.6);
        } else {
          // 2.12-2.25s (Row 10): Follow-through & agile combat-ready idle reset
          const ip = (p - 0.94) / 0.06;
          const w = 1 - smoothEnvelope(ip);
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.86, 0.90, 1 - w);
          state.pelvisYaw = 0.08 * w;
          state.spineTwistY = 0.12 * w;
          state.spineLeanX = 0.08 * w;
          state.leftHipX = -0.32 * w;
          state.rightHipX = 0.24 * w;
          state.leftKneeSwing = 0.48 * w;
          state.rightKneeSwing = 0.34 * w;
          state.bowIkTarget = 0;
          state.bowDrawAmount = 0;
          state.leftShoulderX = -0.58 * w;
          state.leftShoulderZ = -0.36 * w;
          state.leftElbowX = -0.18 * w;
          state.targetSlashLight = 2.0 * w;
        }
        return true;
      }

      if (preset === 'bow_lv40_phoenix_rain') {
        // Exact row-by-row pose match to 1797972078870_cefc4cb0.png & 5994.png (2.6s tempo)
        rig.slashLight.color.setHex(0x10b981);
        state.bowHeadYawOverride = null;
        state.bowHeadPitchOverride = null;
        state.pelvisPitchFlip = 0;

        if (p < 0.085) {
          // Row 0 Cols 0-1: Deep heroic knee-down crouch anticipation
          const cp = smoothEnvelope(p / 0.085);
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.90, 0.48, cp);
          state.pelvisYaw = -0.14 * cp;
          state.spineTwistY = 0.20 * cp;
          state.spineLeanX = 0.50 * cp;
          state.leftHipX = -0.92 * cp;
          state.rightHipX = 0.52 * cp;
          state.leftKneeSwing = 1.48 * cp;
          state.rightKneeSwing = 1.32 * cp;
          state.leftShoulderX = -0.68 * cp;
          state.leftShoulderZ = -0.40 * cp;
          state.leftElbowX = -0.34 * cp;
          state.rightShoulderX = -0.78 * cp;
          state.rightShoulderZ = 0.26 * cp;
          state.rightElbowX = -0.22 * cp;
          state.bowIkTarget = 0;
          state.bowDrawAmount = 0;
          state.bowHeadPitchOverride = 0.22 * cp;
          state.targetSlashLight = 2.6 + cp * 1.4;
        } else if (p < 0.20) {
          // Row 0 Cols 2-7 + Row 1: Leaning sprint-draw dash (front knee driving forward, trailing back leg straight)
          const lp = (p - 0.085) / 0.115;
          const ease = smoothEnvelope(lp);
          const arc = Math.sin(lp * Math.PI);
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.56, 0.84, ease) + arc * 0.14;
          state.pelvisYaw = THREE.MathUtils.lerp(0.06, 0.30, ease);
          state.spineTwistY = THREE.MathUtils.lerp(0.24, 0.46, ease);
          state.spineLeanX = THREE.MathUtils.lerp(0.42, 0.12, ease);
          state.leftHipX = -0.84 - arc * 0.12;
          state.rightHipX = 0.68 + arc * 0.12;
          state.leftKneeSwing = 1.24 + arc * 0.16;
          state.rightKneeSwing = 0.28 + lp * 0.18;
          state.leftShoulderX = THREE.MathUtils.lerp(-1.12, -1.52, ease);
          state.leftShoulderZ = THREE.MathUtils.lerp(-0.56, -0.94, ease);
          state.leftElbowX = -0.14;
          state.bowIkTarget = smoothEnvelope(Math.max(0, (lp - 0.20) / 0.80));
          state.bowDrawAmount = smoothEnvelope(Math.max(0, (lp - 0.30) / 0.70)) * 0.94;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.targetSlashLight = 3.8 + arc * 1.6;
        } else if (p < 0.40) {
          // Rows 2-3 + Row 4 Col 0: Back-leaning power draw -> crisp phoenix release recoil -> wide heroic stance
          const vp = (p - 0.20) / 0.20;
          const isWide = vp >= 0.52;
          if (!isWide) {
            const sub = vp / 0.52;
            const recoil = sub >= 0.52 ? Math.sin(Math.min(1, (sub - 0.52) / 0.48) * Math.PI) : 0;
            state.customPelvisYOverride = 0.82;
            state.pelvisYaw = 0.32;
            state.spineTwistY = 0.44;
            state.spineLeanX = -0.16 - recoil * 0.14;
            state.leftHipX = -0.58;
            state.rightHipX = 0.44;
            state.leftKneeSwing = 0.92;
            state.rightKneeSwing = 0.34;
            state.bowIkTarget = 1.0;
            state.bowDrawAmount = sub < 0.52 ? smoothEnvelope(sub / 0.52) : Math.max(0, 1 - (sub - 0.52) / 0.24);
            state.bowRecoilFollow = recoil * 1.18;
            state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
            state.leftShoulderX = -1.56 - state.bowAimPitch * 0.85;
            state.leftShoulderZ = -0.94;
            state.leftShoulderY = 0.14;
            state.leftElbowX = -0.12;
            state.transformAuraBoost = 0.55 + recoil * 0.55;
            state.targetSlashLight = 5.4 + recoil * 2.6;
          } else {
            const sub = (vp - 0.52) / 0.48;
            const ease = smoothEnvelope(sub);
            state.customPelvisYOverride = THREE.MathUtils.lerp(0.82, 0.78, ease);
            state.pelvisYaw = 0.24;
            state.spineTwistY = 0.40;
            state.spineLeanX = THREE.MathUtils.lerp(-0.14, 0.02, ease);
            state.leftHipX = -0.44;
            state.rightHipX = 0.38;
            state.leftKneeSwing = 0.64;
            state.rightKneeSwing = 0.56;
            state.bowIkTarget = 1.0;
            state.bowDrawAmount = 0.35 + (1 - sub) * 0.42;
            state.bowRecoilFollow = Math.sin(sub * Math.PI) * 0.65;
            state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
            state.leftShoulderX = -1.54;
            state.leftShoulderZ = -0.94;
            state.leftElbowX = -0.14;
            state.targetSlashLight = 4.6 + (1 - sub) * 1.6;
          }
        } else if (p < 0.60) {
          // Row 4 Cols 1-7 + Row 5 Cols 0-1: Tight 360° BACKFLIP -> upright rise with front knee lifted HIGH
          const bp = (p - 0.40) / 0.20;
          if (bp < 0.64) {
            const flipP = bp / 0.64;
            const tuck = Math.sin(flipP * Math.PI);
            state.pelvisPitchFlip = -Math.PI * 2 * smoothEnvelope(flipP);
            state.customPelvisYOverride = 0.92;
            state.spineLeanX = -0.46 * tuck;
            state.leftHipX = -1.06 * tuck;
            state.rightHipX = -0.88 * tuck;
            state.leftKneeSwing = 1.56 * tuck;
            state.rightKneeSwing = 1.44 * tuck;
            state.leftShoulderX = -1.16 * tuck;
            state.leftShoulderZ = -0.54 * tuck;
            state.leftElbowX = -0.60 * tuck;
            state.rightShoulderX = -1.08 * tuck;
            state.rightElbowX = -0.58 * tuck;
            state.bowIkTarget = 0;
            state.bowDrawAmount = 0;
            state.targetSlashLight = 4.4 + tuck * 2.4;
          } else {
            const riseP = (bp - 0.64) / 0.36;
            const ease = smoothEnvelope(riseP);
            state.pelvisPitchFlip = 0;
            state.customPelvisYOverride = 0.96;
            state.pelvisYaw = 0.20 * ease;
            state.spineTwistY = 0.42 * ease;
            state.spineLeanX = 0.06 * ease;
            // Iconic lifted front knee & trailing straight lower leg from Row 4 Col 6-7
            state.leftHipX = THREE.MathUtils.lerp(-0.56, -0.92, ease);
            state.rightHipX = THREE.MathUtils.lerp(-0.08, 0.20, ease);
            state.leftKneeSwing = THREE.MathUtils.lerp(0.95, 1.42, ease);
            state.rightKneeSwing = THREE.MathUtils.lerp(0.38, 0.24, ease);
            state.bowIkTarget = ease;
            state.bowDrawAmount = ease * 0.80;
            state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
            state.bowHeadPitchOverride = 0.16 * ease;
            state.leftShoulderX = -1.46;
            state.leftShoulderZ = -0.92;
            state.leftElbowX = -0.14;
            state.targetSlashLight = 4.8 + ease * 1.8;
          }
        } else if (p < 0.80) {
          // Rows 5-7: Beats 1-2 wide horizontal hover draw, Beats 3-5 elevated diagonal ~40° downward volley!
          const rp = (p - 0.60) / 0.20;
          const volleyIdx = Math.floor(rp * 5);
          const volleyPhase = (rp * 5) % 1;
          const drawPulse = volleyPhase < 0.42 ? smoothEnvelope(volleyPhase / 0.42) : Math.max(0, 1 - (volleyPhase - 0.42) / 0.24);
          const recoilPulse = volleyPhase >= 0.42 ? Math.sin(Math.min(1, (volleyPhase - 0.42) / 0.58) * Math.PI) : 0;
          const isDownward = volleyIdx >= 2;
          state.customPelvisYOverride = 0.94;
          state.pelvisYaw = 0.20;
          state.spineTwistY = 0.44;
          state.spineLeanX = (isDownward ? 0.26 : 0.08) - recoilPulse * 0.09;
          state.leftHipX = isDownward ? -0.96 : -0.58;
          state.rightHipX = isDownward ? 0.16 : 0.30;
          state.leftKneeSwing = isDownward ? 1.46 : 1.02;
          state.rightKneeSwing = isDownward ? 0.22 : 0.42;
          state.bowIkTarget = 1.0;
          state.bowDrawAmount = 0.45 + drawPulse * 0.52;
          state.bowRecoilFollow = recoilPulse * 0.92;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.bowHeadPitchOverride = isDownward ? 0.42 : 0.18;
          state.leftShoulderX = (isDownward ? -0.94 : -1.42) - recoilPulse * 0.14;
          state.leftShoulderZ = -0.90;
          state.leftElbowX = -0.14;
          state.transformAuraBoost = 0.65 + recoilPulse * 0.42;
          state.targetSlashLight = 5.6 + recoilPulse * 2.2;
        } else {
          // Rows 8-9: Steep aerial dive -> heroic three-point superhero landing & smooth recovery
          const sp = (p - 0.80) / 0.20;
          if (sp < 0.24) {
            const dp = sp / 0.24;
            const ease = smoothEnvelope(dp);
            state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.46, ease);
            state.pelvisYaw = 0.16;
            state.spineTwistY = -0.18 * ease;
            state.spineLeanX = THREE.MathUtils.lerp(0.32, 0.62, ease);
            state.leftHipX = THREE.MathUtils.lerp(-0.66, -0.92, ease);
            state.rightHipX = THREE.MathUtils.lerp(0.28, 0.52, ease);
            state.leftKneeSwing = THREE.MathUtils.lerp(1.16, 1.50, ease);
            state.rightKneeSwing = THREE.MathUtils.lerp(0.46, 1.28, ease);
            state.leftShoulderX = -0.46;
            state.leftShoulderZ = -0.78;
            state.leftElbowX = -0.22;
            state.rightShoulderX = -0.98 * ease;
            state.rightShoulderZ = 0.28 * ease;
            state.rightElbowX = -0.14 * ease;
            state.bowIkTarget = 0;
            state.bowDrawAmount = 0;
            state.bowHeadPitchOverride = 0.28 * ease;
            state.targetSlashLight = 7.4 + ease * 2.4;
          } else {
            const recP = (sp - 0.24) / 0.76;
            const settle = recP > 0.52 ? smoothEnvelope((recP - 0.52) / 0.48) : 0;
            const crouchW = 1 - settle;
            state.customPelvisYOverride = THREE.MathUtils.lerp(0.46, 0.92, settle);
            state.pelvisYaw = 0.14 * crouchW;
            state.spineTwistY = -0.18 * crouchW;
            state.spineLeanX = 0.60 * crouchW;
            state.leftHipX = -0.92 * crouchW;
            state.rightHipX = 0.52 * crouchW;
            state.leftKneeSwing = 1.50 * crouchW;
            state.rightKneeSwing = 1.28 * crouchW;
            state.leftShoulderX = -0.38 * crouchW;
            state.leftShoulderZ = -0.68 * crouchW;
            state.leftElbowX = -0.28 * crouchW;
            state.rightShoulderX = -0.98 * crouchW;
            state.rightShoulderZ = 0.28 * crouchW;
            state.rightElbowX = -0.14 * crouchW;
            state.bowIkTarget = 0;
            state.bowDrawAmount = 0;
            state.bowHeadPitchOverride = 0.24 * crouchW;
            state.targetSlashLight = recP < 0.35 ? 9.0 * (1 - recP / 0.35) : 2.2 * crouchW;
          }
        }
        return true;
      }

      if (preset === 'bow_storm_phoenix') {
        // Exact pose choreography matched to the attached 8x10 Storm Phoenix Arrow sheet (balanced 2.8s tempo)
        rig.slashLight.color.setHex(0x10b981);
        state.bowHeadYawOverride = null;
        state.bowHeadPitchOverride = null;

        if (p < 0.065) {
          // Rows 1 Cols 1-2: Low heroic crouch anticipation before leaping left
          const w = smoothEnvelope(p / 0.065);
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.52, w);
          state.spineLeanX = 0.44 * w;
          state.spineTwistY = 0.12 * w;
          state.leftHipX = -0.78 * w;
          state.rightHipX = 0.42 * w;
          state.leftKneeSwing = 1.38 * w;
          state.rightKneeSwing = 1.24 * w;
          state.leftShoulderX = -0.72 * w;
          state.leftShoulderZ = -0.32 * w;
          state.leftElbowX = -0.38 * w;
          state.rightShoulderX = -0.58 * w;
          state.rightShoulderZ = 0.24 * w;
          state.rightElbowX = -0.45 * w;
          state.bowIkTarget = 0;
          state.bowDrawAmount = 0;
          state.targetSlashLight = 2.4 * w;
        } else if (p < 0.20) {
          // Rows 1 Cols 3-8 + Row 2: Explosive forward-left sprint/leap with trailing right leg & wind arcs
          const lp = (p - 0.065) / 0.135;
          const arc = Math.sin(lp * Math.PI);
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.56, 0.88, smoothEnvelope(lp));
          state.spineLeanX = THREE.MathUtils.lerp(0.46, 0.26, lp);
          state.spineTwistY = THREE.MathUtils.lerp(0.18, 0.42, lp);
          state.pelvisYaw = 0.16 * lp;
          state.leftHipX = -0.76 - arc * 0.16;
          state.rightHipX = 0.64 + arc * 0.12;
          state.leftKneeSwing = 1.22 + arc * 0.2;
          state.rightKneeSwing = 0.36 + lp * 0.22;
          state.leftShoulderX = THREE.MathUtils.lerp(-0.98, -1.52, lp);
          state.leftShoulderZ = THREE.MathUtils.lerp(-0.48, -0.92, lp);
          state.leftElbowX = -0.18;
          state.bowIkTarget = smoothEnvelope(Math.max(0, (lp - 0.42) / 0.58));
          state.bowDrawAmount = smoothEnvelope(Math.max(0, (lp - 0.48) / 0.52)) * 0.88;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.targetSlashLight = 3.2 + arc * 1.4;
        } else if (p < 0.314) {
          // Row 3 + Row 4 Col 1: Wide braced archer stance facing target, crisp 3-arrow left volley recoil
          const vp = (p - 0.20) / 0.114;
          const recoil = vp >= 0.28 ? Math.sin(Math.min(1, (vp - 0.28) / 0.72) * Math.PI) : 0;
          state.customPelvisYOverride = 0.78;
          state.pelvisYaw = 0.28;
          state.spineTwistY = 0.42;
          state.spineLeanX = -0.06 - recoil * 0.14;
          state.leftHipX = -0.52;
          state.rightHipX = 0.36;
          state.leftKneeSwing = 0.82;
          state.rightKneeSwing = 0.52;
          state.bowIkTarget = 1.0;
          state.bowDrawAmount = vp < 0.28 ? smoothEnvelope(vp / 0.28) : Math.max(0, 1 - (vp - 0.28) / 0.25);
          state.bowRecoilFollow = recoil * 0.95;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.leftShoulderX = -1.54 - state.bowAimPitch * 0.85;
          state.leftShoulderZ = -0.94;
          state.leftShoulderY = 0.14;
          state.leftElbowX = -0.14;
          state.targetSlashLight = 4.6 + recoil * 1.6;
        } else if (p < 0.443) {
          // Rows 4-5: Vanish inside emerald vortex portal -> materialize tall & poised facing right
          const wp = (p - 0.314) / 0.129;
          const rise = smoothEnvelope(Math.max(0, (wp - 0.35) / 0.65));
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.84, 0.88, rise);
          state.pelvisYaw = 0.24 * rise;
          state.spineTwistY = 0.38 * rise;
          state.spineLeanX = 0.02;
          state.leftHipX = -0.44 * rise;
          state.rightHipX = 0.30 * rise;
          state.leftKneeSwing = 0.62 * rise;
          state.rightKneeSwing = 0.42 * rise;
          state.bowIkTarget = rise;
          state.bowDrawAmount = rise * 0.55;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.leftShoulderX = -1.52 * rise;
          state.leftShoulderZ = -0.92 * rise;
          state.leftElbowX = -0.14;
          state.transformAuraBoost = Math.sin(wp * Math.PI) * 1.15;
          state.targetSlashLight = 5.4 * Math.sin(wp * Math.PI) + 1.8;
        } else if (p < 0.557) {
          // Row 6 + Row 7 Col 1: Wide braced archer stance facing target, right 3-arrow fanned volley
          const vp = (p - 0.443) / 0.114;
          const recoil = vp >= 0.28 ? Math.sin(Math.min(1, (vp - 0.28) / 0.72) * Math.PI) : 0;
          state.customPelvisYOverride = 0.78;
          state.pelvisYaw = 0.28;
          state.spineTwistY = 0.42;
          state.spineLeanX = -0.06 - recoil * 0.14;
          state.leftHipX = -0.52;
          state.rightHipX = 0.36;
          state.leftKneeSwing = 0.82;
          state.rightKneeSwing = 0.52;
          state.bowIkTarget = 1.0;
          state.bowDrawAmount = vp < 0.28 ? smoothEnvelope(vp / 0.28) : Math.max(0, 1 - (vp - 0.28) / 0.25);
          state.bowRecoilFollow = recoil * 0.95;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.leftShoulderX = -1.54 - state.bowAimPitch * 0.85;
          state.leftShoulderZ = -0.94;
          state.leftShoulderY = 0.14;
          state.leftElbowX = -0.14;
          state.targetSlashLight = 4.6 + recoil * 1.6;
        } else if (p < 0.743) {
          // Row 7 Cols 2-8 + Row 8: Tight tucked 360° aerial somersault -> calm poised mid-air hover aim
          const sp = (p - 0.557) / 0.186;
          if (sp < 0.52) {
            const flipP = sp / 0.52;
            const tuck = Math.sin(flipP * Math.PI);
            state.pelvisPitchFlip = Math.PI * 2 * smoothEnvelope(flipP);
            state.customPelvisYOverride = 0.92;
            state.spineLeanX = 0.52 * tuck;
            state.leftHipX = -0.98 * tuck;
            state.rightHipX = -0.82 * tuck;
            state.leftKneeSwing = 1.48 * tuck;
            state.rightKneeSwing = 1.38 * tuck;
            state.leftShoulderX = -1.15 * tuck;
            state.leftShoulderZ = -0.52 * tuck;
            state.leftElbowX = -0.62 * tuck;
            state.rightShoulderX = -1.05 * tuck;
            state.rightElbowX = -0.58 * tuck;
            state.bowIkTarget = 0;
            state.bowDrawAmount = 0;
            state.targetSlashLight = 3.8 + tuck * 2.2;
          } else {
            const hoverP = (sp - 0.52) / 0.48;
            const ease = smoothEnvelope(hoverP);
            state.pelvisPitchFlip = 0;
            state.customPelvisYOverride = 0.94;
            state.pelvisYaw = 0.18 * ease;
            state.spineTwistY = 0.44 * ease;
            state.spineLeanX = 0.12 * ease;
            state.leftHipX = THREE.MathUtils.lerp(-0.48, -0.56, ease);
            state.rightHipX = THREE.MathUtils.lerp(-0.12, 0.22, ease);
            state.leftKneeSwing = THREE.MathUtils.lerp(0.95, 1.08, ease);
            state.rightKneeSwing = THREE.MathUtils.lerp(0.42, 0.34, ease);
            state.bowIkTarget = ease;
            state.bowDrawAmount = ease * 0.72;
            state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
            state.bowHeadPitchOverride = 0.22 * ease;
            state.leftShoulderX = -1.32;
            state.leftShoulderZ = -0.92;
            state.leftElbowX = -0.16;
            state.targetSlashLight = 4.2 + ease * 1.4;
          }
        } else if (p < 0.843) {
          // Row 9: Airborne dive angle sweeping bow diagonally straight down at the ground target
          const dp = (p - 0.743) / 0.10;
          const ease = smoothEnvelope(dp);
          state.customPelvisYOverride = 0.90;
          state.pelvisYaw = 0.18;
          state.spineTwistY = 0.46;
          state.spineLeanX = THREE.MathUtils.lerp(0.14, 0.36, ease);
          state.leftHipX = -0.62;
          state.rightHipX = 0.30;
          state.leftKneeSwing = 1.14;
          state.rightKneeSwing = 0.48;
          state.bowIkTarget = 1.0;
          state.bowDrawAmount = dp < 0.5 ? smoothEnvelope(dp / 0.5) : Math.max(0, 1 - (dp - 0.5) / 0.3);
          state.bowRecoilFollow = dp >= 0.5 ? Math.sin(((dp - 0.5) / 0.5) * Math.PI) * 1.15 : 0;
          state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
          state.bowHeadPitchOverride = 0.48;
          state.leftShoulderX = THREE.MathUtils.lerp(-1.24, -0.78, ease);
          state.leftShoulderZ = -0.88;
          state.leftElbowX = -0.14;
          state.transformAuraBoost = 0.85 * ease;
          state.targetSlashLight = 5.2 + ease * 2.4;
        } else {
          // Row 10: Three-point superhero crouch landing with one hand braced on the floor & emerald burst
          const sp = (p - 0.843) / 0.157;
          const settle = sp > 0.65 ? smoothEnvelope((sp - 0.65) / 0.35) : 0;
          const crouchW = 1 - settle;
          state.customPelvisYOverride = THREE.MathUtils.lerp(0.48, 0.92, settle);
          state.pelvisYaw = 0.14 * crouchW;
          state.spineTwistY = -0.16 * crouchW;
          state.spineLeanX = 0.58 * crouchW;
          state.leftHipX = -0.88 * crouchW;
          state.rightHipX = 0.48 * crouchW;
          state.leftKneeSwing = 1.48 * crouchW;
          state.rightKneeSwing = 1.24 * crouchW;
          state.leftShoulderX = -0.42 * crouchW;
          state.leftShoulderZ = -0.62 * crouchW;
          state.leftElbowX = -0.28 * crouchW;
          // Braced right hand reaching straight down toward impact ground
          state.rightShoulderX = -0.92 * crouchW;
          state.rightShoulderZ = 0.28 * crouchW;
          state.rightElbowX = -0.18 * crouchW;
          state.bowIkTarget = 0;
          state.bowDrawAmount = 0;
          state.bowHeadPitchOverride = 0.24 * crouchW;
          state.targetSlashLight = sp < 0.4 ? 8.5 * (1 - sp / 0.4) : 2.2 * crouchW;
        }
        return true;
      }

      return false;
    };

    if (state.posePreset && evaluateBowPreset(state.posePreset)) {
      if (p >= 1) {
        state.skillFinished = true;
        state.shieldHiddenForThrow = false;
        state.refreshVisibilityNeeded = true;
      }
      return;
    }

    if (state.skillSlot === 1) {
      const holdAim = p < 0.76 ? smoothEnvelope(p / 0.2) : 1 - smoothEnvelope((p - 0.76) / 0.24);
      state.bowDrawAmount = p < 0.44 ? smoothEnvelope(p / 0.38) : Math.max(0, 1 - (p - 0.44) / 0.12);
      state.bowIkTarget = holdAim;
      state.bowRecoilFollow = p >= 0.44 && p < 0.74 ? Math.sin(((p - 0.44) / 0.3) * Math.PI) : 0;

      state.leftHipX = -0.34 * holdAim;
      state.rightHipX = 0.2 * holdAim;
      state.leftKneeSwing = 0.56 * holdAim;
      state.rightKneeSwing = 0.44 * holdAim;
      state.pelvisYaw = 0.14 * holdAim;
      state.spineTwistY = 0.68 * holdAim;
      state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
      state.leftShoulderX = -1.58 * holdAim - state.bowAimPitch * holdAim;
      state.leftShoulderZ = -0.95 * holdAim;
      state.leftShoulderY = 0.14 * holdAim;
      state.leftElbowX = -0.16 * holdAim;
      state.leftWristX = 0.126 * holdAim;
      state.leftWristY = -0.162 * holdAim;
      state.targetSlashLight = holdAim * 4.8;
      rig.slashLight.color.setHex(0x0284c7);

      if (state.skillBeatsFired === 0 && p >= 0.44) {
        state.skillBeatsFired = 1;
        group.updateMatrixWorld(true);
        rig.nockedArrow.updateMatrixWorld(true);
        _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
        emitBeat('triple_shot', 0, _tmpVec);
      }
    } else if (state.skillSlot === 2) {
      const holdAim = p < 0.86 ? smoothEnvelope(p / 0.16) : 1 - smoothEnvelope((p - 0.86) / 0.14);
      const localCycle = (p * 3) % 1;
      state.bowDrawAmount =
        p < 0.78
          ? localCycle < 0.58
            ? smoothEnvelope(localCycle / 0.58)
            : Math.max(0, 1 - (localCycle - 0.58) / 0.18)
          : 0;
      state.bowIkTarget = holdAim;
      state.pelvisYaw = 0.14 * holdAim;
      state.spineTwistY = 0.68 * holdAim;
      state.spineLeanX = -0.22 * holdAim;
      state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
      state.bowHeadPitchOverride = -0.75 * holdAim;
      state.leftShoulderX = -2.32 * holdAim;
      state.leftShoulderZ = -0.82 * holdAim;
      state.leftShoulderY = 0.14 * holdAim;
      state.leftElbowX = -0.16 * holdAim;
      state.leftWristX = 0.126 * holdAim;
      state.leftWristY = -0.162 * holdAim;
      state.targetSlashLight = holdAim * 5.0;
      rig.slashLight.color.setHex(0x0369a1);

      const shotMarks = [0.22, 0.48, 0.74];
      if (state.skillBeatsFired < shotMarks.length && p >= shotMarks[state.skillBeatsFired]) {
        const idx = state.skillBeatsFired;
        state.skillBeatsFired++;
        group.updateMatrixWorld(true);
        rig.nockedArrow.updateMatrixWorld(true);
        _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
        emitBeat('sky_shot', idx, _tmpVec, new THREE.Vector3(0, 1, 0.15));
      }
    } else if (state.skillSlot === 3) {
      const flipT = Math.min(1, p / 0.44);
      const flipEase = smoothEnvelope(flipT);
      state.pelvisPitchFlip = Math.PI * 2 * flipEase;
      const aimDown =
        p >= 0.30 && p < 0.86
          ? smoothEnvelope((p - 0.30) / 0.16) * (1 - smoothEnvelope(Math.max(0, (p - 0.72) / 0.14)))
          : 0;
      const recoil = p >= 0.50 && p < 0.76 ? Math.sin(((p - 0.50) / 0.26) * Math.PI) : 0;
      state.bowDrawAmount = p >= 0.28 && p < 0.52 ? smoothEnvelope((p - 0.28) / 0.20) : Math.max(0, 1 - (p - 0.52) / 0.08);
      state.bowIkTarget = aimDown;
      state.bowRecoilFollow = recoil;

      const openT = smoothEnvelope(Math.max(0, (p - 0.34) / 0.24));
      state.leftHipX = THREE.MathUtils.lerp(-0.78, -0.56, openT);
      state.rightHipX = THREE.MathUtils.lerp(-0.56, 0.22 + recoil * 0.14, openT);
      state.leftKneeSwing = THREE.MathUtils.lerp(1.36, 1.10, openT);
      state.rightKneeSwing = THREE.MathUtils.lerp(1.18, 0.56, openT);
      state.pelvisYaw = 0.14 * aimDown;
      state.spineTwistY = 0.68 * aimDown;
      state.spineLeanX = 0.14 * aimDown - 0.06 * recoil;
      state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
      state.bowHeadPitchOverride = 0.28 * aimDown;
      state.leftShoulderX = -1.14 * aimDown - 0.65 * (1 - aimDown);
      state.leftShoulderZ = -0.92 * aimDown;
      state.leftShoulderY = 0.14 * aimDown;
      state.leftElbowX = -0.16;
      state.leftWristX = 0.126 * aimDown;
      state.leftWristY = -0.162 * aimDown;
      state.targetSlashLight = 4.6;
      rig.slashLight.color.setHex(0x0284c7);

      if (state.skillBeatsFired === 0 && p >= 0.50) {
        state.skillBeatsFired = 1;
        emitBeat('somersault_ground_shot');
      }
    } else {
      const spinT = smoothEnvelope(THREE.MathUtils.clamp((p - 0.08) / 0.78, 0, 1));
      state.spinYawAdditive = -Math.PI * 4 * spinT;
      const holdAim = p < 0.86 ? smoothEnvelope(p / 0.14) : 1 - smoothEnvelope((p - 0.86) / 0.14);
      state.bowDrawAmount = 0.72 * holdAim;
      state.bowIkTarget = holdAim;

      state.leftHipX = -0.28 * holdAim;
      state.rightHipX = 0.22 * holdAim;
      state.leftKneeSwing = 0.52 * holdAim;
      state.rightKneeSwing = 0.48 * holdAim;
      state.pelvisYaw = 0.14 * holdAim;
      state.spineTwistY = 0.68 * holdAim;
      state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
      state.leftShoulderX = -1.58 * holdAim;
      state.leftShoulderZ = -0.95 * holdAim;
      state.leftElbowX = -0.16 * holdAim;
      state.leftWristX = 0.126 * holdAim;
      state.leftWristY = -0.162 * holdAim;
      state.targetSlashLight = holdAim * 5.8;
      rig.slashLight.color.setHex(0x0284c7);

      if (state.skillBeatsFired === 0 && p >= 0.28) {
        state.skillBeatsFired = 1;
        emitBeat('spin_radial', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.62) {
        state.skillBeatsFired = 2;
        emitBeat('spin_radial', 1);
      }
    }
  } else if (state.skillKit === 'seraph_sword') {
    if (state.skillSlot === 1) {
      const gatherW = p < 0.48 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope(Math.max(0, (p - 0.48) / 0.16));
      const spreadW =
        p >= 0.46
          ? smoothEnvelope((p - 0.46) / 0.18) * (1 - smoothEnvelope(Math.max(0, (p - 0.82) / 0.18)))
          : 0;
      state.wingBurstSpread = spreadW * 1.25;
      state.transformAuraBoost = 0.85 * gatherW + 1.35 * spreadW;

      state.leftHipX = -0.42 * gatherW - 0.62 * spreadW;
      state.rightHipX = -0.32 * gatherW + 0.26 * spreadW;
      state.leftKneeSwing = 0.78 * gatherW + 1.18 * spreadW;
      state.rightKneeSwing = 0.68 * gatherW + 0.34 * spreadW;
      state.spineLeanX = 0.18 * gatherW - 0.26 * spreadW;

      const twirlAng = p * Math.PI * 6;
      state.leftShoulderX = -2.25 * gatherW - 0.25 * spreadW;
      state.leftShoulderZ = -0.22 * gatherW - 1.42 * spreadW;
      state.leftShoulderY = 0.2 * gatherW - 0.35 * spreadW;
      state.leftElbowX = -0.35 * gatherW - 0.14 * spreadW;
      state.leftWristY = gatherW > 0.1 ? twirlAng : 0;

      state.rightShoulderX = -2.25 * gatherW - 0.25 * spreadW;
      state.rightShoulderZ = 0.22 * gatherW + 1.42 * spreadW;
      state.rightShoulderY = -0.2 * gatherW + 0.35 * spreadW;
      state.rightElbowX = -0.35 * gatherW - 0.14 * spreadW;
      state.rightWristY = gatherW > 0.1 ? -twirlAng : 0;

      state.targetSlashLight = gatherW * 1.8 + spreadW * 3.4;
      rig.slashLight.color.setHex(0x0284c7);

      if (state.skillBeatsFired === 0 && p >= 0.14) {
        state.skillBeatsFired = 1;
        getLeftHandWorldPos(_tmpVec);
        emitBeat('twirl_charge', 0, _tmpVec);
      }
      if (state.skillBeatsFired === 1 && p >= 0.52) {
        state.skillBeatsFired = 2;
        emitBeat('spread_burst');
      }
    } else if (state.skillSlot === 2) {
      const ls = p < 0.46 ? Math.sin((p / 0.46) * Math.PI) : 0;
      const rs = p >= 0.44 ? Math.sin(((p - 0.44) / 0.56) * Math.PI) : 0;
      state.targetCombatForwardSpeed = 0;

      state.leftHipX = -0.45 * (ls + rs);
      state.rightHipX = 0.3 * (ls + rs);
      state.leftKneeSwing = 0.72;
      state.rightKneeSwing = 0.45;
      state.spineTwistY = -0.72 * ls + 0.74 * rs;
      state.spineLeanX = 0.28 * (ls + rs);

      state.leftShoulderX = -1.38 * ls - 0.32;
      state.leftShoulderZ = -0.95 * (1 - ls) + 0.42 * ls;
      state.leftShoulderY = -0.65 + 1.45 * ls;
      state.leftElbowX = -0.25;

      state.rightShoulderX = -1.42 * rs - 0.32;
      state.rightShoulderZ = 0.95 * (1 - rs) - 0.42 * rs;
      state.rightShoulderY = 0.65 - 1.45 * rs;
      state.rightElbowX = -0.25;

      if (ls > 0.08) {
        state.leftSlashOpacity = ls * 0.62;
        state.leftSlashScale = 1.32 + ls * 0.24;
        state.leftSlashProgress = p / 0.46;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) {
          rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        }
        rig.leftSlashTrailMesh.position.set(0, 1.28, 0.40);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.46, 0.48, -0.22);
      }
      if (rs > 0.08) {
        state.slashOpacity = rs * 0.62;
        state.slashScale = 1.36 + rs * 0.26;
        state.slashProgress = (p - 0.44) / 0.56;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) {
          rig.slashTrailMesh.geometry = slashCrescentGeo;
        }
        rig.slashTrailMesh.position.set(0, 1.28, 0.40);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.46, -0.48, 0.22);
      }
      state.targetSlashLight = Math.max(ls, rs) * 3.0;
      rig.slashLight.color.setHex(0x0369a1);

      if (state.skillBeatsFired === 0 && p >= 0.22) {
        state.skillBeatsFired = 1;
        emitBeat('left_slash');
      }
      if (state.skillBeatsFired === 1 && p >= 0.66) {
        state.skillBeatsFired = 2;
        emitBeat('right_slash');
      }
    } else if (state.skillSlot === 3) {
      if (p < 0.28) {
        const ls = Math.sin((p / 0.28) * Math.PI);
        state.targetCombatForwardSpeed = 0;
        state.spineTwistY = -0.68 * ls;
        state.leftShoulderX = -1.38 * ls;
        state.leftShoulderZ = -0.78 + 1.15 * ls;
        state.leftElbowX = -0.25;
        state.leftSlashOpacity = ls * 0.58;
        state.leftSlashScale = 1.28;
        state.leftSlashProgress = p / 0.28;
        if (state.skillBeatsFired === 0 && p >= 0.14) {
          state.skillBeatsFired = 1;
          emitBeat('left_cleave');
        }
      } else {
        if (state.skillBeatsFired === 1) {
          state.skillBeatsFired = 2;
          state.pendingSkillJumpVel = 11.2;
          emitBeat('dual_plunge_jump');
        }
        const airT = THREE.MathUtils.clamp((p - 0.28) / 0.46, 0, 1);
        const flipEase = smoothEnvelope(airT);
        const diveEase = smoothEnvelope(THREE.MathUtils.clamp((p - 0.56) / 0.22, 0, 1));
        state.pelvisPitchFlip = Math.PI * 2 * flipEase;
        state.targetCombatForwardSpeed = 0;

        state.leftHipX = THREE.MathUtils.lerp(-1.2, -0.78, diveEase);
        state.rightHipX = THREE.MathUtils.lerp(-1.1, 0.32, diveEase);
        state.leftKneeSwing = THREE.MathUtils.lerp(1.88, 1.45, diveEase);
        state.rightKneeSwing = THREE.MathUtils.lerp(1.82, 1.45, diveEase);
        state.spineLeanX = 0.45;

        state.leftShoulderX = THREE.MathUtils.lerp(-1.85, -1.04, diveEase);
        state.leftShoulderZ = -0.14;
        state.leftElbowX = THREE.MathUtils.lerp(-1.2, -0.12, diveEase);
        state.leftWristX = THREE.MathUtils.lerp(-0.32, 0.72, diveEase);

        state.rightShoulderX = THREE.MathUtils.lerp(-1.85, -1.04, diveEase);
        state.rightShoulderZ = 0.14;
        state.rightElbowX = THREE.MathUtils.lerp(-1.2, -0.12, diveEase);
        state.rightWristX = THREE.MathUtils.lerp(-0.32, 0.72, diveEase);
        if (p >= 0.78) {
          state.customPelvisYOverride = 0.56;
        }
        state.targetSlashLight = 3.0;
        rig.slashLight.color.setHex(0x0284c7);

        if (state.skillBeatsFired === 2 && p >= 0.80) {
          state.skillBeatsFired = 3;
          emitBeat('dual_plunge_slam');
        }
      }
    } else {
      if (p < 0.66) {
        const sub = (p / 0.66) * 5;
        const idx = Math.min(4, Math.floor(sub));
        const lt = sub - idx;
        const wave = Math.sin(lt * Math.PI);
        const isLeft = idx % 2 === 1;
        state.targetCombatForwardSpeed = 0;
        state.spineTwistY = (isLeft ? -0.78 : 0.78) * wave;
        state.spineLeanX = 0.34 * wave;
        state.leftShoulderX = isLeft ? -1.45 * wave - 0.3 : -0.45;
        state.leftShoulderZ = isLeft ? -0.9 + 1.35 * wave : -0.18;
        state.rightShoulderX = !isLeft ? -1.45 * wave - 0.3 : -0.45;
        state.rightShoulderZ = !isLeft ? 0.9 - 1.35 * wave : 0.18;
        state.leftElbowX = -0.22;
        state.rightElbowX = -0.22;

        if (isLeft) {
          state.leftSlashOpacity = wave * 0.60;
          state.leftSlashScale = 1.28;
          state.leftSlashProgress = lt;
          if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) {
            rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
          }
          rig.leftSlashTrailMesh.position.set(0, 1.28, 0.38);
          rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.45, 0.52, -0.24);
        } else {
          state.slashOpacity = wave * 0.60;
          state.slashScale = 1.28;
          state.slashProgress = lt;
          if (rig.slashTrailMesh.geometry !== slashCrescentGeo) {
            rig.slashTrailMesh.geometry = slashCrescentGeo;
          }
          rig.slashTrailMesh.position.set(0, 1.28, 0.38);
          rig.slashTrailMesh.rotation.set(Math.PI * 0.45, -0.52, 0.24);
        }
        state.targetSlashLight = wave * 2.9;
        rig.slashLight.color.setHex(0x0369a1);

        const beatTimes = [0.08, 0.21, 0.34, 0.47, 0.60];
        while (state.skillBeatsFired < beatTimes.length && p >= beatTimes[state.skillBeatsFired]) {
          const bIdx = state.skillBeatsFired;
          state.skillBeatsFired++;
          emitBeat(bIdx === 4 ? 'god_sword' : 'light_slash', bIdx);
        }
      } else {
        const finW = smoothEnvelope((p - 0.66) / 0.16) * (1 - smoothEnvelope(Math.max(0, (p - 0.88) / 0.12)));
        state.wingBurstSpread = finW * 1.15;
        state.transformAuraBoost = finW * 1.4;
        state.leftShoulderX = -1.65 * finW;
        state.leftShoulderZ = -0.82 * finW;
        state.rightShoulderX = -1.65 * finW;
        state.rightShoulderZ = 0.82 * finW;
        state.spineLeanX = -0.18 * finW;
        state.targetSlashLight = finW * 3.8;
      }
    }
  } else if (state.skillKit === 'seraph_bow') {
    // seraph_bow
    if (state.skillSlot === 1) {
      const holdAim = p < 0.78 ? smoothEnvelope(p / 0.22) : 1 - smoothEnvelope((p - 0.78) / 0.22);
      state.bowDrawAmount = p < 0.46 ? smoothEnvelope(p / 0.40) : Math.max(0, 1 - (p - 0.46) / 0.1);
      state.bowIkTarget = holdAim;
      state.wingBurstSpread = p >= 0.42 ? Math.sin(((p - 0.42) / 0.58) * Math.PI) * 1.35 : 0;
      state.bowRecoilFollow = p >= 0.46 && p < 0.76 ? Math.sin(((p - 0.46) / 0.3) * Math.PI) : 0;

      state.pelvisYaw = 0.14 * holdAim;
      state.spineTwistY = 0.68 * holdAim;
      state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
      state.leftShoulderX = -1.58 * holdAim - state.bowAimPitch * holdAim;
      state.leftShoulderZ = -0.95 * holdAim;
      state.leftElbowX = -0.16 * holdAim;
      state.leftWristX = 0.126 * holdAim;
      state.leftWristY = -0.162 * holdAim;
      state.targetSlashLight = holdAim * 5.6;
      rig.slashLight.color.setHex(0x0284c7);

      if (state.skillBeatsFired === 0 && p >= 0.46) {
        state.skillBeatsFired = 1;
        group.updateMatrixWorld(true);
        rig.nockedArrow.updateMatrixWorld(true);
        _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
        emitBeat('wing_shot', 0, _tmpVec);
      }
    } else if (state.skillSlot === 2) {
      const holdAim = p < 0.74 ? smoothEnvelope(p / 0.18) : 1 - smoothEnvelope((p - 0.74) / 0.26);
      state.bowDrawAmount = p < 0.34 ? smoothEnvelope(p / 0.28) : 0;
      state.bowIkTarget = p < 0.56 ? holdAim : 0;
      state.pelvisYaw = 0.14 * holdAim;
      state.spineTwistY = 0.68 * holdAim;
      state.spineLeanX = -0.24 * holdAim;
      state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
      state.bowHeadPitchOverride = -0.78 * holdAim;
      state.leftShoulderX = -2.38 * holdAim;
      state.leftShoulderZ = -0.82 * holdAim;
      state.leftElbowX = -0.16 * holdAim;
      state.leftWristX = 0.126 * holdAim;
      state.leftWristY = -0.162 * holdAim;
      state.targetSlashLight = holdAim * 5.4;
      rig.slashLight.color.setHex(0x0369a1);

      if (state.skillBeatsFired === 0 && p >= 0.34) {
        state.skillBeatsFired = 1;
        group.updateMatrixWorld(true);
        rig.nockedArrow.updateMatrixWorld(true);
        _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
        emitBeat('sky_giant_shot', 0, _tmpVec, new THREE.Vector3(0, 1, 0.12));
      }
    } else if (state.skillSlot === 3) {
      state.bowIkTarget = 1.0;
      state.pelvisYaw = 0.14;
      state.spineTwistY = 0.68;
      state.bowHeadYawOverride = -(state.pelvisYaw + state.spineTwistY);
      state.leftShoulderX = -1.58 - state.bowAimPitch;
      state.leftShoulderZ = -0.95;
      state.leftElbowX = -0.16;
      state.leftWristX = 0.126;
      state.leftWristY = -0.162;
      state.targetSlashLight = 5.4;
      rig.slashLight.color.setHex(0x0284c7);

      if (p < 0.30) {
        state.bowDrawAmount = p < 0.18 ? smoothEnvelope(p / 0.18) : 0;
        if (state.skillBeatsFired === 0 && p >= 0.18) {
          state.skillBeatsFired = 1;
          group.updateMatrixWorld(true);
          rig.nockedArrow.updateMatrixWorld(true);
          _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
          emitBeat('step_shot', 1, _tmpVec);
        }
      } else if (p < 0.64) {
        const st = (p - 0.30) / 0.34;
        state.spinYawAdditive = -Math.PI * 2 * smoothEnvelope(st);
        state.bowDrawAmount = st < 0.58 ? smoothEnvelope(st / 0.58) : 0;
        if (state.skillBeatsFired === 1 && st >= 0.58) {
          state.skillBeatsFired = 2;
          group.updateMatrixWorld(true);
          rig.nockedArrow.updateMatrixWorld(true);
          _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
          emitBeat('step_shot', 2, _tmpVec);
        }
      } else {
        const bt = (p - 0.64) / 0.36;
        const hop = Math.sin(bt * Math.PI);
        state.targetCombatForwardSpeed = 0;
        state.spineLeanX = -0.22 * hop;
        state.leftHipX = -0.58 * hop;
        state.leftKneeSwing = 1.05 * hop;
        state.bowDrawAmount = bt < 0.55 ? smoothEnvelope(bt / 0.55) : 0;
        if (state.skillBeatsFired === 2 && bt >= 0.55) {
          state.skillBeatsFired = 3;
          group.updateMatrixWorld(true);
          rig.nockedArrow.updateMatrixWorld(true);
          _tmpVec.set(0, 0, 0.38).applyMatrix4(rig.nockedArrow.matrixWorld);
          emitBeat('step_shot', 3, _tmpVec);
        }
      }
    } else {
      const raiseW =
        p < 0.14 ? smoothEnvelope(p / 0.14) : p > 0.88 ? 1 - smoothEnvelope((p - 0.88) / 0.12) : 1;
      state.bowIkTarget = 0;
      state.bowDrawAmount = 0;
      state.wingBurstSpread = raiseW * 0.95;
      state.transformAuraBoost = raiseW * 1.45;
      state.targetSlashLight = raiseW * 6.8;
      rig.slashLight.color.setHex(0x0369a1);

      state.leftHipX = -0.18 * raiseW;
      state.rightHipX = 0.12 * raiseW;
      state.leftKneeSwing = 0.28 * raiseW;
      state.rightKneeSwing = 0.24 * raiseW;
      state.spineLeanX = -0.16 * raiseW;
      state.bowHeadPitchOverride = -0.35 * raiseW;

      state.leftShoulderX = -2.68 * raiseW;
      state.leftShoulderZ = -0.34 * raiseW;
      state.leftElbowX = -0.18 * raiseW;
      state.rightShoulderX = -2.58 * raiseW;
      state.rightShoulderZ = 0.36 * raiseW;
      state.rightElbowX = -0.24 * raiseW;

      if (state.skillBeatsFired === 0 && p >= 0.06) {
        state.skillBeatsFired = 1;
        emitBeat('cage_cast');
      }
    }
  } else if (state.skillKit === 'normal_orb') {
    const rightOrbWorldOrigin = (out: THREE.Vector3) => {
      group.updateMatrixWorld(true);
      rig.orbGroup.updateMatrixWorld(true);
      out.set(0, 0.84, 0.02).applyMatrix4(rig.orbGroup.matrixWorld);
      return out;
    };
    const preset = state.posePreset ?? `mage_slot_${state.skillSlot}`;
    state.targetCombatForwardSpeed = 0;

    if (preset === 'mage_arcane_bolt' || preset === 'mage_slot_1') {
      const wind = p < 0.28 ? smoothEnvelope(p / 0.28) : 1 - smoothEnvelope((p - 0.28) / 0.16);
      const cast = p >= 0.24 ? Math.sin(Math.min(1, (p - 0.24) / 0.60) * Math.PI) : 0;
      state.leftHipX = -0.26 * cast;
      state.rightHipX = 0.22 * cast;
      state.leftKneeSwing = 0.44 * cast;
      state.rightKneeSwing = 0.36 * cast;
      state.pelvisYaw = -0.22 * wind + 0.34 * cast;
      state.spineTwistY = -0.35 * wind + 0.56 * cast;
      state.spineLeanX = -0.10 * wind + 0.22 * cast;
      state.rightShoulderX = -0.68 * wind - 1.24 * cast;
      state.rightShoulderZ = 0.36 * wind + 0.18 * cast;
      state.rightShoulderY = -0.24 * wind + 0.20 * cast;
      state.rightElbowX = -1.04 * wind - 0.22 * cast;
      state.rightWristX = 0.78 * cast;
      state.leftShoulderX = -0.52;
      state.leftShoulderZ = -0.24;
      state.leftElbowX = -0.75;
      state.targetSlashLight = (wind * 0.4 + cast) * 3.4;
      rig.slashLight.color.setHex(0x6d28d9);
      rig.slashLight.position.set(0.22, 1.55, 0.82);
      if (state.skillBeatsFired === 0 && p >= 0.40) {
        state.skillBeatsFired = 1;
        emitBeat('mage_bolt', 0, rightOrbWorldOrigin(_tmpVec));
      }
    } else if (preset === 'mage_chain_spark' || preset === 'mage_slot_2') {
      const hold = p < 0.84 ? smoothEnvelope(p / 0.18) : 1 - smoothEnvelope((p - 0.84) / 0.16);
      const snap = p >= 0.26 ? Math.sin(Math.min(1, (p - 0.26) / 0.48) * Math.PI) : 0;
      state.pelvisYaw = 0.28 * hold;
      state.spineTwistY = 0.52 * hold;
      state.spineLeanX = 0.14 * snap;
      state.rightShoulderX = -1.18 * hold;
      state.rightShoulderZ = 0.42 * hold;
      state.rightElbowX = -0.22 * snap - 0.55 * (1 - snap);
      state.rightWristX = 0.68 * snap;
      state.leftShoulderX = -1.24 * hold;
      state.leftShoulderZ = -0.56 * hold;
      state.leftElbowX = -0.45 * hold;
      state.targetSlashLight = hold * 3.8;
      rig.slashLight.color.setHex(0x7e22ce);
      if (state.skillBeatsFired === 0 && p >= 0.38) {
        state.skillBeatsFired = 1;
        emitBeat('mage_chain', 0, rightOrbWorldOrigin(_tmpVec));
      }
    } else if (preset === 'mage_abyssal_lance' || preset === 'mage_slot_3') {
      const charge = p < 0.34 ? smoothEnvelope(p / 0.34) : 1 - smoothEnvelope((p - 0.34) / 0.18);
      const thrust = p >= 0.32 ? Math.sin(Math.min(1, (p - 0.32) / 0.56) * Math.PI) : 0;
      state.leftHipX = -0.42 * thrust;
      state.rightHipX = 0.28 * thrust;
      state.leftKneeSwing = 0.72 * thrust;
      state.rightKneeSwing = 0.42 * thrust;
      state.spineLeanX = -0.14 * charge + 0.28 * thrust;
      state.spineTwistY = 0.46 * thrust - 0.30 * charge;
      state.rightShoulderX = -0.96 * charge - 1.32 * thrust;
      state.rightShoulderZ = 0.26;
      state.rightElbowX = -1.18 * charge - 0.16 * thrust;
      state.rightWristX = 0.82 * thrust;
      state.leftShoulderX = -1.15 * thrust - 0.50 * charge;
      state.leftShoulderZ = -0.34;
      state.leftElbowX = -0.35;
      state.targetSlashLight = (charge * 0.5 + thrust) * 4.2;
      rig.slashLight.color.setHex(0x581c87);
      if (state.skillBeatsFired === 0 && p >= 0.42) {
        state.skillBeatsFired = 1;
        emitBeat('mage_lance', 0, rightOrbWorldOrigin(_tmpVec));
      }
    } else if (preset === 'mage_tempest_ring' || preset === 'mage_slot_4') {
      const spinEase = smoothEnvelope(THREE.MathUtils.clamp((p - 0.12) / 0.72, 0, 1));
      const active = p > 0.10 && p < 0.88 ? Math.sin(((p - 0.10) / 0.78) * Math.PI) : 0;
      state.spinYawAdditive = -Math.PI * 2 * spinEase;
      state.spineLeanX = -0.12 * active;
      state.rightShoulderX = -1.42 * active;
      state.rightShoulderZ = 0.96 * active;
      state.rightElbowX = -0.22;
      state.rightWristX = 0.42 * active;
      state.leftShoulderX = -1.48 * active;
      state.leftShoulderZ = -0.92 * active;
      state.leftElbowX = -0.24;
      state.targetSlashLight = active * 4.4;
      rig.slashLight.color.setHex(0x6d28d9);
      if (state.skillBeatsFired === 0 && p >= 0.36) {
        state.skillBeatsFired = 1;
        emitBeat('mage_tempest', 0);
      }
    } else if (preset === 'mage_violet_nova') {
      const gather = p < 0.38 ? smoothEnvelope(p / 0.38) : 1 - smoothEnvelope((p - 0.38) / 0.14);
      const burst = p >= 0.36 ? Math.sin(Math.min(1, (p - 0.36) / 0.58) * Math.PI) : 0;
      state.spineLeanX = 0.24 * gather - 0.26 * burst;
      state.leftHipX = -0.36 * gather;
      state.rightHipX = -0.30 * gather;
      state.leftKneeSwing = 0.68 * gather;
      state.rightKneeSwing = 0.60 * gather;
      state.leftShoulderX = -1.12 * gather - 0.45 * burst;
      state.leftShoulderZ = 0.28 * gather - 1.28 * burst;
      state.leftElbowX = -1.40 * gather - 0.16 * burst;
      state.rightShoulderX = -1.04 * gather - 0.45 * burst;
      state.rightShoulderZ = -0.22 * gather + 1.18 * burst;
      state.rightElbowX = -1.16 * gather - 0.18 * burst;
      state.rightWristX = 0.36 * burst;
      state.transformAuraBoost = gather * 0.45 + burst * 0.95;
      state.targetSlashLight = (gather * 0.5 + burst * 1.4) * 3.8;
      rig.slashLight.color.setHex(0x86198f);
      if (state.skillBeatsFired === 0 && p >= 0.42) {
        state.skillBeatsFired = 1;
        emitBeat('mage_nova', 0);
      }
    } else if (preset === 'mage_storm_vortex') {
      const channel = p < 0.18 ? smoothEnvelope(p / 0.18) : p > 0.84 ? 1 - smoothEnvelope((p - 0.84) / 0.16) : 1;
      const swirl = Math.sin(p * Math.PI * 6) * 0.16 * channel;
      state.spineLeanX = -0.14 * channel;
      state.rightShoulderX = -2.06 * channel;
      state.rightShoulderZ = 0.34 * channel + swirl;
      state.rightElbowX = -0.22 * channel;
      state.rightWristX = 0.45 * channel;
      state.leftShoulderX = -1.42 * channel;
      state.leftShoulderZ = -0.46 * channel;
      state.leftElbowX = -0.45 * channel;
      state.targetSlashLight = channel * 4.8;
      rig.slashLight.color.setHex(0x3730a3);
      if (state.skillBeatsFired === 0 && p >= 0.32) {
        state.skillBeatsFired = 1;
        emitBeat('mage_vortex', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.68) {
        state.skillBeatsFired = 2;
        emitBeat('mage_vortex_pulse', 1);
      }
    } else if (preset === 'mage_thunder_cataclysm') {
      // Mage Lv.35 Abyssal Singularity (4.0s): Levitate & spread arms -> Hold vortex -> Draw arms inward to fuse -> Radial detonation -> Gentle land
      const lev = p < 0.20 ? smoothEnvelope(p / 0.20) : p > 0.80 ? 1 - smoothEnvelope((p - 0.80) / 0.20) : 1;
      const drawIn = p >= 0.38 && p < 0.62 ? smoothEnvelope(Math.min(1, (p - 0.38) / 0.20)) : 0;
      const burstOut = p >= 0.58 && p < 0.86 ? Math.sin(Math.min(1, (p - 0.58) / 0.26) * Math.PI) : 0;
      state.customPelvisYOverride = 0.94 + lev * 0.12;
      state.leftHipX = THREE.MathUtils.lerp(state.leftHipX, -0.18, lev);
      state.rightHipX = THREE.MathUtils.lerp(state.rightHipX, 0.10, lev);
      state.leftKneeSwing = THREE.MathUtils.lerp(state.leftKneeSwing, 0.34, lev);
      state.rightKneeSwing = THREE.MathUtils.lerp(state.rightKneeSwing, 0.20, lev);
      state.spineLeanX = -0.16 * lev + 0.34 * drawIn - 0.38 * burstOut;
      state.leftShoulderX = THREE.MathUtils.lerp(-1.42 * lev, -1.18, drawIn) - 0.55 * burstOut;
      state.leftShoulderZ = THREE.MathUtils.lerp(-1.12 * lev, 0.42, drawIn) - 0.28 * burstOut;
      state.leftElbowX = THREE.MathUtils.lerp(-0.26 * lev, -1.25, drawIn);
      state.rightShoulderX = THREE.MathUtils.lerp(-1.42 * lev, -1.18, drawIn) - 0.55 * burstOut;
      state.rightShoulderZ = THREE.MathUtils.lerp(1.12 * lev, -0.42, drawIn) + 0.28 * burstOut;
      state.rightElbowX = THREE.MathUtils.lerp(-0.26 * lev, -1.25, drawIn);
      state.rightWristX = 0.52 * burstOut;
      state.transformAuraBoost = lev * 0.95 + drawIn * 0.45 + burstOut * 0.65;
      state.targetSlashLight = (lev * 0.7 + drawIn * 0.8 + burstOut * 1.4) * 4.4;
      rig.slashLight.color.setHex(0x7e22ce);
    } else if (preset === 'mage_sovereign_aegis') {
      // Mage Lv.40 Spear of Satan (4.0s): Levitate raising casting arm -> Aim spear overhead -> Strong torso twist hurl -> Follow-through & descend
      const lev = p < 0.20 ? smoothEnvelope(p / 0.20) : p > 0.80 ? 1 - smoothEnvelope((p - 0.80) / 0.20) : 1;
      const chargeAim = p >= 0.16 && p < 0.42 ? smoothEnvelope(Math.min(1, (p - 0.16) / 0.18)) : 0;
      const hurl = p >= 0.40 && p < 0.64 ? Math.sin(Math.min(1, (p - 0.40) / 0.22) * Math.PI) : 0;
      const follow = p >= 0.48 && p < 0.84 ? 1 - smoothEnvelope((p - 0.48) / 0.36) : 0;
      state.customPelvisYOverride = 0.94 + lev * 0.12;
      state.leftHipX = THREE.MathUtils.lerp(state.leftHipX, -0.18, lev);
      state.rightHipX = THREE.MathUtils.lerp(state.rightHipX, 0.12, lev);
      state.leftKneeSwing = THREE.MathUtils.lerp(state.leftKneeSwing, 0.34, lev);
      state.rightKneeSwing = THREE.MathUtils.lerp(state.rightKneeSwing, 0.22, lev);
      state.spineLeanX = -0.18 * lev - 0.12 * chargeAim + 0.42 * hurl;
      state.spineTwistY = -0.46 * chargeAim + 0.78 * hurl + 0.24 * follow;
      state.leftShoulderX = -1.35 * chargeAim - 0.45 * lev;
      state.leftShoulderZ = -0.32 * lev;
      state.leftElbowX = -0.28 * lev;
      state.rightShoulderX = THREE.MathUtils.lerp(-2.65 * lev, -0.58, hurl);
      state.rightShoulderZ = 0.34 * lev;
      state.rightElbowX = THREE.MathUtils.lerp(-0.22 * lev, -0.08, hurl);
      state.rightWristX = 0.64 * hurl;
      state.transformAuraBoost = lev * 1.1 + hurl * 0.6;
      state.targetSlashLight = (lev * 0.8 + chargeAim * 0.7 + hurl * 1.3) * 4.8;
      rig.slashLight.color.setHex(0xdc2626);
    } else {
      // Mage Lv.50 Astral Frost Meteor (4.0s): Open 4 portals -> Smooth portal glide -> Hover top-center pointing down -> 5 meteor waves -> Shatter & land
      const hover = p < 0.18 ? smoothEnvelope(p / 0.18) : p > 0.84 ? 1 - smoothEnvelope((p - 0.84) / 0.16) : 1;
      const dashPhase = p >= 0.20 && p < 0.40 ? smoothEnvelope(Math.min(1, (p - 0.20) / 0.05)) * (1 - smoothEnvelope(Math.max(0, (p - 0.35) / 0.05))) : 0;
      const dashSwing = dashPhase * Math.sin(((p - 0.20) / 0.20) * Math.PI * 2);
      const skyPoint = p >= 0.40 && p < 0.82 ? smoothEnvelope(Math.min(1, (p - 0.40) / 0.12)) * (1 - smoothEnvelope(Math.max(0, (p - 0.76) / 0.08))) : 0;
      const wavePulse = p >= 0.60 && p < 0.80 ? Math.sin(((p - 0.60) / 0.20) * Math.PI * 4) * 0.05 : 0;
      const shatter = p >= 0.80 && p < 0.92 ? Math.sin(((p - 0.80) / 0.12) * Math.PI) : 0;

      state.customPelvisYOverride = 0.94 + hover * 0.12;
      state.leftHipX = THREE.MathUtils.lerp(state.leftHipX, -0.20, hover);
      state.rightHipX = THREE.MathUtils.lerp(state.rightHipX, 0.12, hover);
      state.leftKneeSwing = THREE.MathUtils.lerp(state.leftKneeSwing, 0.38, hover);
      state.rightKneeSwing = THREE.MathUtils.lerp(state.rightKneeSwing, 0.22, hover);
      state.spineLeanX = 0.24 * dashPhase + 0.28 * skyPoint - 0.18 * shatter;
      state.spineTwistY = 0.22 * dashSwing;
      state.leftShoulderX = -1.55 * hover - 0.38 * skyPoint - 0.55 * shatter;
      state.leftShoulderZ = -0.52 * hover - 0.42 * shatter;
      state.leftElbowX = -0.24 * hover;
      state.rightShoulderX = THREE.MathUtils.lerp(-1.55 * hover, -0.46 + wavePulse, skyPoint) - 0.48 * dashPhase - 0.48 * shatter;
      state.rightShoulderZ = 0.42 * hover + 0.42 * shatter;
      state.rightElbowX = THREE.MathUtils.lerp(-0.24 * hover, -0.06, skyPoint);
      state.rightWristX = 0.42 * skyPoint + wavePulse;
      state.transformAuraBoost = hover * 1.25 + shatter * 0.65;
      state.targetSlashLight = (hover * 0.9 + skyPoint * 0.8 + shatter * 1.2) * 5.2;
      rig.slashLight.color.setHex(0x7c3aed);
    }
  } else if (state.skillKit === 'seraph_orb') {
    state.targetCombatForwardSpeed = 0;
    const rightOrbWorldOrigin = (out: THREE.Vector3) => {
      group.updateMatrixWorld(true);
      rig.orbGroup.updateMatrixWorld(true);
      out.set(0, 0, 0).applyMatrix4(rig.orbGroup.matrixWorld);
      return out;
    };
    if (state.skillSlot === 1) {
      const lWave = p < 0.46 ? Math.sin((p / 0.46) * Math.PI) : 0;
      const rWave = p >= 0.42 ? Math.sin(((p - 0.42) / 0.58) * Math.PI) : 0;
      state.wingBurstSpread = 0;
      state.transformAuraBoost = Math.max(lWave, rWave) * 0.9;
      state.spineTwistY = -0.58 * lWave + 0.58 * rWave;
      state.leftShoulderX = -1.48 * lWave - 0.35;
      state.leftShoulderZ = -0.35;
      state.leftElbowX = -0.18;
      state.rightShoulderX = -1.48 * rWave - 0.35;
      state.rightShoulderZ = 0.35;
      state.rightElbowX = -0.18;
      state.targetSlashLight = Math.max(lWave, rWave) * 5.6;
      rig.slashLight.color.setHex(0x6d28d9);
      if (state.skillBeatsFired === 0 && p >= 0.22) {
        state.skillBeatsFired = 1;
        getLeftHandWorldPos(_tmpVec);
        emitBeat('seraph_orb_barrage', 0, _tmpVec);
      }
      if (state.skillBeatsFired === 1 && p >= 0.58) {
        state.skillBeatsFired = 2;
        emitBeat('seraph_orb_barrage', 1, rightOrbWorldOrigin(_tmpVec));
      }
    } else if (state.skillSlot === 2) {
      const spinEase = smoothEnvelope(THREE.MathUtils.clamp((p - 0.08) / 0.82, 0, 1));
      const active = p > 0.08 && p < 0.88 ? Math.sin(((p - 0.08) / 0.80) * Math.PI) : 0;
      state.spinYawAdditive = -Math.PI * 2 * spinEase;
      state.wingBurstSpread = 0;
      state.transformAuraBoost = active * 1.15;
      state.leftShoulderX = -1.42 * active;
      state.leftShoulderZ = -1.16 * active;
      state.rightShoulderX = -1.42 * active;
      state.rightShoulderZ = 1.16 * active;
      state.targetSlashLight = active * 6.0;
      rig.slashLight.color.setHex(0x86198f);
      if (state.skillBeatsFired === 0 && p >= 0.28) {
        state.skillBeatsFired = 1;
        emitBeat('seraph_orb_maelstrom', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.64) {
        state.skillBeatsFired = 2;
        emitBeat('seraph_orb_maelstrom', 1);
      }
    } else if (state.skillSlot === 3) {
      const hold = p < 0.18 ? smoothEnvelope(p / 0.18) : p > 0.86 ? 1 - smoothEnvelope((p - 0.86) / 0.14) : 1;
      state.customPelvisYOverride = 0.95 + hold * 0.18;
      state.wingBurstSpread = 0;
      state.transformAuraBoost = hold * 1.3;
      state.spineLeanX = -0.16 * hold;
      state.leftHipX = THREE.MathUtils.lerp(state.leftHipX, -0.20, hold);
      state.rightHipX = THREE.MathUtils.lerp(state.rightHipX, 0.12, hold);
      state.leftKneeSwing = THREE.MathUtils.lerp(state.leftKneeSwing, 0.40, hold);
      state.rightKneeSwing = THREE.MathUtils.lerp(state.rightKneeSwing, 0.24, hold);
      state.leftShoulderX = -2.35 * hold;
      state.leftShoulderZ = -0.52 * hold;
      state.rightShoulderX = -2.35 * hold;
      state.rightShoulderZ = 0.52 * hold;
      state.targetSlashLight = hold * 6.4;
      rig.slashLight.color.setHex(0x3730a3);
      if (state.skillBeatsFired === 0 && p >= 0.26) {
        state.skillBeatsFired = 1;
        emitBeat('seraph_orb_singularity', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.64) {
        state.skillBeatsFired = 2;
        emitBeat('seraph_orb_singularity_pop', 1);
      }
    } else {
      const raiseW = p < 0.16 ? smoothEnvelope(p / 0.16) : p > 0.86 ? 1 - smoothEnvelope((p - 0.86) / 0.14) : 1;
      state.customPelvisYOverride = 0.96 + raiseW * 0.22;
      state.wingBurstSpread = 0;
      state.transformAuraBoost = raiseW * 1.65;
      state.spineLeanX = -0.18 * raiseW;
      state.leftHipX = THREE.MathUtils.lerp(state.leftHipX, -0.24, raiseW);
      state.rightHipX = THREE.MathUtils.lerp(state.rightHipX, 0.12, raiseW);
      state.leftKneeSwing = THREE.MathUtils.lerp(state.leftKneeSwing, 0.44, raiseW);
      state.rightKneeSwing = THREE.MathUtils.lerp(state.rightKneeSwing, 0.24, raiseW);
      state.leftShoulderX = -2.66 * raiseW;
      state.leftShoulderZ = -0.36 * raiseW;
      state.rightShoulderX = -2.66 * raiseW;
      state.rightShoulderZ = 0.36 * raiseW;
      state.targetSlashLight = raiseW * 7.2;
      rig.slashLight.color.setHex(0x5b21b6);
      if (state.skillBeatsFired === 0 && p >= 0.18) {
        state.skillBeatsFired = 1;
        emitBeat('seraph_orb_judgement', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.52) {
        state.skillBeatsFired = 2;
        emitBeat('seraph_orb_judgement', 1);
      }
      if (state.skillBeatsFired === 2 && p >= 0.78) {
        state.skillBeatsFired = 3;
        emitBeat('seraph_orb_judgement_end', 2);
      }
    }
  } else if (state.skillKit === 'normal_dagger') {
    state.targetCombatForwardSpeed = 0;
    const preset = state.posePreset ?? `ass_slot_${state.skillSlot}`;
    const coilIn = (endT: number) =>
      p < endT ? smoothEnvelope(p / endT) : 1 - smoothEnvelope(Math.max(0, (p - endT) / 0.14));

    if (preset === 'ass_shadow_jab' || preset === 'ass_slot_1') {
      const coil = coilIn(0.24);
      const thrust = p >= 0.20 ? Math.sin(Math.min(1, (p - 0.20) / 0.42) * Math.PI) : 0;
      const follow = p >= 0.56 ? Math.sin(Math.min(1, (p - 0.56) / 0.32) * Math.PI) : 0;
      state.pelvisYaw = -0.34 * coil + 0.48 * thrust;
      state.spineTwistY = -0.56 * coil + 0.78 * thrust;
      state.spineLeanX = -0.10 * coil + 0.34 * thrust;
      state.leftHipX = -0.52 * thrust;
      state.rightHipX = 0.32 * thrust;
      state.leftKneeSwing = 0.86 * thrust;
      state.rightKneeSwing = 0.42 * thrust;
      state.rightShoulderX = -0.45 * coil - 1.54 * thrust;
      state.rightShoulderZ = 0.26 * coil + 0.12 * thrust;
      state.rightShoulderY = -0.28 * coil + 0.24 * thrust;
      state.rightElbowX = -1.32 * coil - 0.14 * thrust;
      state.rightWristX = -0.22 * thrust;
      state.leftShoulderX = -0.48 - 0.64 * follow;
      state.leftShoulderZ = -0.26 - 0.24 * follow;
      state.leftElbowX = -1.04 + 0.42 * follow;
      if (p > 0.22 && p < 0.64) {
        const w = Math.sin(((p - 0.22) / 0.42) * Math.PI);
        state.bashOpacity = w * 0.58;
        state.bashScale = 0.88 + w * 0.26;
        state.bashProgress = (p - 0.22) / 0.42;
        rig.bashTrailMesh.position.set(0.06, 1.18, 1.24);
        rig.slashLight.color.setHex(0xe11d48);
        state.targetSlashLight = w * 2.8;
      }
      if (state.skillBeatsFired === 0 && p >= 0.34) {
        state.skillBeatsFired = 1;
        emitBeat('ass_shadow_jab', 0);
      }
    } else if (preset === 'ass_crimson_step' || preset === 'ass_slot_2') {
      const crouch = coilIn(0.24);
      const cutR = p >= 0.20 && p < 0.58 ? Math.sin(((p - 0.20) / 0.38) * Math.PI) : 0;
      const cutL = p >= 0.48 ? Math.sin(Math.min(1, (p - 0.48) / 0.42) * Math.PI) : 0;
      state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.72, Math.max(crouch, cutR * 0.75));
      state.pelvisYaw = -0.28 * crouch + 0.42 * cutR - 0.44 * cutL;
      state.spineTwistY = -0.46 * crouch + 0.72 * cutR - 0.78 * cutL;
      state.spineLeanX = 0.26 * (cutR + cutL);
      state.rightShoulderX = -1.78 * crouch + 0.08 * cutR;
      state.rightShoulderZ = 0.68 * crouch - 0.38 * cutR;
      state.rightElbowX = -1.24 * crouch - 0.20 * cutR;
      state.leftShoulderX = -0.62 - 1.56 * cutL;
      state.leftShoulderZ = -0.58 + 0.44 * cutL;
      state.leftElbowX = -0.96 * (1 - cutL * 0.65);
      if (p > 0.22 && p < 0.86) {
        const w = Math.max(cutR, cutL);
        state.slashOpacity = cutR * 0.62;
        state.slashScale = 1.18;
        state.slashProgress = smoothEnvelope(Math.min(1, (p - 0.22) / 0.34));
        state.leftSlashOpacity = cutL * 0.62;
        state.leftSlashScale = 1.22;
        state.leftSlashProgress = smoothEnvelope(Math.max(0, Math.min(1, (p - 0.48) / 0.38)));
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0.08, 1.18, 0.46);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.44, -0.65, 0.34);
        rig.leftSlashTrailMesh.position.set(-0.08, 1.24, 0.48);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.44, 0.65, -0.34);
        rig.slashLight.color.setHex(0xdc2626);
        state.targetSlashLight = w * 3.4;
      }
      if (state.skillBeatsFired === 0 && p >= 0.28) {
        state.skillBeatsFired = 1;
        emitBeat('ass_crimson_step', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.56) {
        state.skillBeatsFired = 2;
        emitBeat('ass_crimson_cut', 1);
      }
    } else if (preset === 'ass_fang_cross' || preset === 'ass_slot_3') {
      const coil = coilIn(0.28);
      const cross = p >= 0.26 ? Math.sin(Math.min(1, (p - 0.26) / 0.50) * Math.PI) : 0;
      state.spineLeanX = -0.18 * coil + 0.38 * cross;
      state.leftHipX = -0.56 * cross;
      state.rightHipX = 0.34 * cross;
      state.leftKneeSwing = 0.94 * cross;
      state.rightKneeSwing = 0.42 * cross;
      state.rightShoulderX = -1.98 * coil + 0.14 * cross;
      state.rightShoulderZ = 0.88 * coil - 0.62 * cross;
      state.rightShoulderY = -0.52 * coil + 0.82 * cross;
      state.rightElbowX = -1.26 * coil - 0.18 * cross;
      state.leftShoulderX = -1.94 * coil + 0.14 * cross;
      state.leftShoulderZ = -0.88 * coil + 0.62 * cross;
      state.leftShoulderY = 0.52 * coil - 0.82 * cross;
      state.leftElbowX = -1.26 * coil - 0.18 * cross;
      if (p > 0.26 && p < 0.78) {
        const w = cross;
        state.slashOpacity = w * 0.68;
        state.leftSlashOpacity = w * 0.68;
        state.slashScale = 1.24;
        state.leftSlashScale = 1.24;
        state.slashProgress = smoothEnvelope((p - 0.26) / 0.52);
        state.leftSlashProgress = state.slashProgress;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0.06, 1.22, 0.52);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.34, -0.78, 0.52);
        rig.leftSlashTrailMesh.position.set(-0.06, 1.22, 0.52);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.34, 0.78, -0.52);
        rig.slashLight.color.setHex(0xe11d48);
        state.targetSlashLight = w * 3.8;
      }
      if (state.skillBeatsFired === 0 && p >= 0.36) {
        state.skillBeatsFired = 1;
        emitBeat('ass_fang_cross', 0);
      }
    } else if (preset === 'ass_phantom_feint' || preset === 'ass_slot_4') {
      const spinT = THREE.MathUtils.clamp((p - 0.16) / 0.58, 0, 1);
      const spinActive = p > 0.16 && p < 0.80 ? Math.sin(((p - 0.16) / 0.64) * Math.PI) : 0;
      state.spinYawAdditive = -Math.PI * 2 * smoothEnvelope(spinT);
      state.spineLeanX = 0.28 * spinActive;
      state.rightShoulderX = -1.36 * spinActive;
      state.rightShoulderZ = 1.04 * spinActive;
      state.rightElbowX = -0.28;
      state.leftShoulderX = -1.28 * spinActive;
      state.leftShoulderZ = -1.04 * spinActive;
      state.leftElbowX = -0.28;
      if (spinActive > 0.02) {
        state.slashOpacity = spinActive * 0.66;
        state.leftSlashOpacity = spinActive * 0.64;
        state.slashScale = 1.38;
        state.leftSlashScale = 1.34;
        state.slashProgress = spinT;
        state.leftSlashProgress = (spinT + 0.5) % 1;
        rig.slashTrailMesh.position.set(0, 1.18, 0.22);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.5, 0.16, -spinT * Math.PI * 2);
        rig.leftSlashTrailMesh.position.set(0, 1.34, 0.22);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.5, -0.16, -spinT * Math.PI * 2 + Math.PI);
        rig.slashLight.color.setHex(0xbe123c);
        state.targetSlashLight = spinActive * 4.0;
      }
      if (state.skillBeatsFired === 0 && p >= 0.24) {
        state.skillBeatsFired = 1;
        emitBeat('ass_phantom_feint_1', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.58) {
        state.skillBeatsFired = 2;
        emitBeat('ass_phantom_feint_2', 1);
      }
    } else if (preset === 'ass_blood_crescent') {
      const coil = coilIn(0.28);
      const sweep = p >= 0.26 ? Math.sin(Math.min(1, (p - 0.26) / 0.54) * Math.PI) : 0;
      state.pelvisYaw = -0.40 * coil + 0.58 * sweep;
      state.spineTwistY = -0.68 * coil + 0.94 * sweep;
      state.spineLeanX = -0.14 * coil + 0.34 * sweep;
      state.rightShoulderX = -1.68 * coil - 0.12 * sweep;
      state.rightShoulderZ = 1.06 * coil - 0.62 * sweep;
      state.rightShoulderY = -0.78 * coil + 1.02 * sweep;
      state.rightElbowX = -1.16 * coil - 0.14 * sweep;
      state.leftShoulderX = -0.64 * coil - 1.36 * sweep;
      state.leftShoulderZ = -0.76 * coil + 0.34 * sweep;
      state.leftElbowX = -0.88 * coil - 0.22 * sweep;
      if (sweep > 0.02) {
        state.slashOpacity = sweep * 0.78;
        state.leftSlashOpacity = sweep * 0.68;
        state.slashScale = 1.48;
        state.leftSlashScale = 1.38;
        state.slashProgress = smoothEnvelope((p - 0.26) / 0.54);
        state.leftSlashProgress = state.slashProgress;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0.0, 1.24, 0.52);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.46, -0.34, 0.28);
        rig.leftSlashTrailMesh.position.set(0.0, 1.32, 0.48);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.46, 0.34, -0.28);
        rig.slashLight.color.setHex(0xe11d48);
        state.targetSlashLight = sweep * 4.6;
      }
      if (state.skillBeatsFired === 0 && p >= 0.38) {
        state.skillBeatsFired = 1;
        emitBeat('ass_blood_crescent', 0);
      }
    } else if (preset === 'ass_wolf_blink') {
      const crouch = p < 0.24 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope((p - 0.24) / 0.14);
      const lunge = p >= 0.22 && p < 0.56 ? Math.sin(((p - 0.22) / 0.34) * Math.PI) : 0;
      const cross = p >= 0.50 ? Math.sin(Math.min(1, (p - 0.50) / 0.42) * Math.PI) : 0;
      state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.60, crouch);
      state.spineLeanX = 0.42 * crouch + 0.34 * cross;
      state.leftHipX = -0.74 * Math.max(lunge, cross);
      state.rightHipX = 0.48 * Math.max(lunge, cross);
      state.leftKneeSwing = 1.08 * Math.max(crouch, lunge);
      state.rightKneeSwing = 0.96 * crouch + 0.38 * cross;
      state.rightShoulderX = 0.62 * crouch - 1.74 * cross;
      state.rightShoulderZ = 0.36 * crouch + 0.56 * cross;
      state.leftShoulderX = 0.62 * crouch - 1.74 * cross;
      state.leftShoulderZ = -0.36 * crouch - 0.56 * cross;
      state.rightElbowX = -0.46 * crouch - 0.18 * cross;
      state.leftElbowX = -0.46 * crouch - 0.18 * cross;
      state.transformAuraBoost = Math.max(lunge, cross) * 0.95;
      state.targetSlashLight = Math.max(lunge, cross) * 4.8;
      rig.slashLight.color.setHex(0xdc2626);
      if (state.skillBeatsFired === 0 && p >= 0.26) {
        state.skillBeatsFired = 1;
        emitBeat('ass_wolf_blink_dash', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.56) {
        state.skillBeatsFired = 2;
        emitBeat('ass_wolf_blink_strike', 1);
      }
    } else if (preset === 'ass_umbral_flurry') {
      // Lv.35 Crimson Blink Cross (2.4s):
      // 0.00-0.24 blink dash crouch -> 0.24-0.49 leaping twin-claw arcs -> 0.49-0.62 X cross-slash -> 0.62-0.86 ground claw lightning slam -> 0.86-1.00 recover
      const env = (a: number, b: number, c: number, d: number) =>
        p < a || p > d ? 0 : p < b ? smoothEnvelope((p - a) / (b - a)) : p > c ? 1 - smoothEnvelope((p - c) / (d - c)) : 1;
      const dash = env(0.0, 0.06, 0.2, 0.26);
      const arcs = env(0.22, 0.27, 0.45, 0.5);
      const cross = env(0.47, 0.52, 0.6, 0.65);
      const slam = env(0.62, 0.67, 0.82, 0.92);
      const alt = arcs > 0 ? Math.sin(((p - 0.24) / 0.25) * Math.PI * 2) : 0;

      state.customPelvisYOverride = 0.92 - 0.26 * dash + 0.24 * arcs - 0.14 * cross - 0.34 * slam;
      state.pelvisYaw = 0.22 * dash + alt * 0.42 * arcs;
      state.pelvisPitchFlip = 0.16 * dash - 0.1 * arcs + 0.2 * slam;
      state.spineLeanX = 0.52 * dash + 0.12 * arcs + 0.34 * cross + 0.56 * slam;
      state.spineTwistY = alt * 0.68 * arcs;

      // Deep crouched sprint knees -> airborne tuck -> wide cross lunge -> grounded claw slam crouch
      state.leftHipX = -0.68 * dash - 0.55 * arcs - 0.38 * cross - 0.72 * slam;
      state.rightHipX = 0.45 * dash + 0.22 * arcs + 0.35 * cross + 0.36 * slam;
      state.leftKneeSwing = 1.05 * dash + 0.92 * arcs + 0.58 * cross + 1.18 * slam;
      state.rightKneeSwing = 0.62 * dash + 0.84 * arcs + 0.48 * cross + 0.92 * slam;

      // Arms: swept back on dash -> wide sweeping arcs -> X-crossed in front of chest -> thrust straight down to earth
      state.rightShoulderX = 0.78 * dash + (-1.35 + alt * 0.62) * arcs - 1.62 * cross - 0.72 * slam;
      state.rightShoulderZ = 0.42 * dash + (0.95 - Math.abs(alt) * 0.35) * arcs - 0.42 * cross + 0.18 * slam;
      state.rightElbowX = -0.35 * dash - 0.4 * arcs - 0.45 * cross - 0.22 * slam;
      state.leftShoulderX = 0.78 * dash + (-1.35 - alt * 0.62) * arcs - 1.62 * cross - 0.72 * slam;
      state.leftShoulderZ = -0.42 * dash + (-0.95 + Math.abs(alt) * 0.35) * arcs + 0.42 * cross - 0.18 * slam;
      state.leftElbowX = -0.35 * dash - 0.4 * arcs - 0.45 * cross - 0.22 * slam;

      state.transformAuraBoost = 0;
      state.targetSlashLight = Math.max(arcs * 0.8, cross * 1.3, slam * 1.2) * 3.8;
      rig.slashLight.color.setHex(0xdc2626);

      if (arcs > 0.05 || cross > 0.05) {
        const w = Math.max(arcs * 0.75, cross);
        state.slashOpacity = w * 0.68;
        state.leftSlashOpacity = w * 0.68;
        state.slashScale = cross > 0.1 ? 1.48 : 1.24;
        state.leftSlashScale = state.slashScale;
        state.slashProgress = cross > 0.1 ? smoothEnvelope((p - 0.47) / 0.18) : (p * 4) % 1;
        state.leftSlashProgress = cross > 0.1 ? state.slashProgress : (p * 4 + 0.5) % 1;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0.1, 1.2, 0.52);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.42, -0.68, cross > 0.1 ? 0.65 : alt * 0.55);
        rig.leftSlashTrailMesh.position.set(-0.1, 1.2, 0.52);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.42, 0.68, cross > 0.1 ? -0.65 : -alt * 0.55);
      }
      const marks = [0.24, 0.34, 0.44, 0.55, 0.7];
      while (state.skillBeatsFired < marks.length && p >= marks[state.skillBeatsFired]) {
        const bIdx = state.skillBeatsFired++;
        emitBeat('ass_umbral_hit', bIdx);
      }
    } else if (preset === 'ass_eclipse_exec') {
      // Lv.40 Sable Fang Vortex (2.8s):
      // 0.00-0.12 shadow split -> 0.10-0.22 spin slash -> 0.18-0.42 deep squat vortex gather -> 0.39-0.58 wide dagger cast -> 0.58-0.69 leap -> 0.68-0.90 ground slam -> 0.90-1.00 recover
      const env = (a: number, b: number, c: number, d: number) =>
        p < a || p > d ? 0 : p < b ? smoothEnvelope((p - a) / (b - a)) : p > c ? 1 - smoothEnvelope((p - c) / (d - c)) : 1;
      const split = env(0.0, 0.05, 0.1, 0.14);
      const spin = env(0.1, 0.13, 0.2, 0.24);
      const gather = env(0.18, 0.24, 0.37, 0.42);
      const cast = env(0.39, 0.44, 0.55, 0.6);
      const leap = env(0.58, 0.62, 0.66, 0.71);
      const slam = env(0.68, 0.72, 0.84, 0.94);

      state.customPelvisYOverride =
        0.92 - 0.16 * split - 0.14 * spin - 0.34 * gather + 0.04 * cast + 0.56 * leap - 0.36 * slam;
      state.spinYawAdditive = spin > 0 ? Math.PI * 2 * smoothEnvelope((p - 0.1) / 0.14) : 0;
      state.pelvisPitchFlip = 0.14 * split + 0.18 * gather - 0.2 * leap + 0.26 * slam;
      state.spineLeanX = 0.36 * split + 0.22 * spin + 0.42 * gather - 0.16 * cast - 0.12 * leap + 0.58 * slam;
      state.spineTwistY = 0.48 * split - 0.2 * cast * Math.sin((p - 0.39) * 8);

      // Legs: deep squat on vortex gather & ground slam, tucked jump on leap
      state.leftHipX = -0.52 * split - 0.86 * gather - 0.18 * cast - 0.76 * leap - 0.74 * slam;
      state.rightHipX = 0.28 * split - 0.86 * gather + 0.12 * cast - 0.68 * leap + 0.32 * slam;
      state.leftKneeSwing = 0.78 * split + 1.48 * gather + 0.24 * cast + 1.24 * leap + 1.2 * slam;
      state.rightKneeSwing = 0.42 * split + 1.48 * gather + 0.22 * cast + 1.16 * leap + 0.96 * slam;

      // Arms: spin sweep -> crossed tight over chest on vortex -> flung WIDE open summoning 8 daggers -> raised overhead on leap -> slammed into earth
      state.rightShoulderX =
        -0.45 * split - 1.1 * spin - 1.05 * gather - 1.55 * cast - 2.38 * leap - 0.68 * slam;
      state.rightShoulderZ =
        0.58 * split + 0.85 * spin - 0.62 * gather + 1.38 * cast + 0.45 * leap + 0.22 * slam;
      state.rightElbowX = -0.55 * split - 0.25 * spin - 1.28 * gather - 0.18 * cast - 0.55 * leap - 0.2 * slam;
      state.leftShoulderX =
        -0.45 * split - 1.1 * spin - 1.05 * gather - 1.55 * cast - 2.38 * leap - 0.68 * slam;
      state.leftShoulderZ =
        -0.58 * split - 0.85 * spin + 0.62 * gather - 1.38 * cast - 0.45 * leap - 0.22 * slam;
      state.leftElbowX = -0.55 * split - 0.25 * spin - 1.28 * gather - 0.18 * cast - 0.55 * leap - 0.2 * slam;

      state.transformAuraBoost = 0;
      state.targetSlashLight = Math.max(spin * 0.8, gather, cast * 1.1, slam * 1.4) * 3.8;
      rig.slashLight.color.setHex(0xdc2626);
      if (spin > 0.04 || cast > 0.18) {
        state.slashOpacity = Math.max(spin, cast * 0.7) * 0.65;
        state.leftSlashOpacity = state.slashOpacity;
        state.slashScale = spin > 0.1 ? 1.42 : 1.32;
        state.leftSlashScale = state.slashScale;
        state.slashProgress = spin > 0.1 ? smoothEnvelope((p - 0.1) / 0.14) : smoothEnvelope((p - 0.39) / 0.21);
        state.leftSlashProgress = state.slashProgress;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0.08, 1.16, 0.48);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.46, -0.78, 0.42);
        rig.leftSlashTrailMesh.position.set(-0.08, 1.16, 0.48);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.46, 0.78, -0.42);
      }
      if (state.skillBeatsFired === 0 && p >= 0.3) {
        state.skillBeatsFired = 1;
        emitBeat('ass_eclipse_mark', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.72) {
        state.skillBeatsFired = 2;
        emitBeat('ass_eclipse_cleave', 1);
      }
    } else {
      // Lv.50 Eclipse Maw (3.2s):
      // 0.00-0.20 kneeling eclipse summon (arms raised skyward) -> 0.20-0.42 forward lunge guiding dire wolf
      // -> 0.42-0.63 aerial 360° spinning claw flip -> 0.63-0.70 overhead cross-claw raise -> 0.70-0.90 ground fissure slam -> 0.90-1.00 recover
      const env = (a: number, b: number, c: number, d: number) =>
        p < a || p > d ? 0 : p < b ? smoothEnvelope((p - a) / (b - a)) : p > c ? 1 - smoothEnvelope((p - c) / (d - c)) : 1;
      const kneel = env(0.0, 0.06, 0.16, 0.22);
      const lunge = env(0.19, 0.25, 0.38, 0.44);
      const flip = env(0.42, 0.46, 0.59, 0.64);
      const raise = env(0.61, 0.65, 0.68, 0.72);
      const slam = env(0.7, 0.74, 0.85, 0.94);

      state.customPelvisYOverride =
        0.92 - 0.38 * kneel - 0.18 * lunge + 0.08 * raise - 0.38 * slam;
      const flipT = p >= 0.42 && p <= 0.63 ? smoothEnvelope((p - 0.42) / 0.21) : 0;
      state.pelvisPitchFlip = (flipT > 0 ? Math.PI * 2 * flipT : 0) + 0.22 * lunge + 0.28 * slam;
      state.spinYawAdditive = flipT > 0 ? Math.PI * 2 * flipT : 0;
      state.spineLeanX = -0.14 * kneel + 0.48 * lunge + 0.52 * flip - 0.18 * raise + 0.62 * slam;
      state.spineTwistY = -0.36 * lunge;

      // Legs: kneeling -> deep forward lunge -> tucked somersault -> heavy impact crouch
      state.leftHipX = -1.08 * kneel - 0.68 * lunge - 0.98 * flip - 0.32 * raise - 0.78 * slam;
      state.rightHipX = -0.92 * kneel + 0.42 * lunge - 0.92 * flip + 0.14 * raise + 0.34 * slam;
      state.leftKneeSwing = 1.65 * kneel + 1.05 * lunge + 1.52 * flip + 0.48 * raise + 1.24 * slam;
      state.rightKneeSwing = 1.48 * kneel + 0.58 * lunge + 1.48 * flip + 0.28 * raise + 0.96 * slam;

      // Arms: raised skyward wide -> right claw thrust forward guiding dire wolf -> tucked flip slash -> overhead cross -> smashed into ground!
      state.rightShoulderX =
        -2.32 * kneel - 1.58 * lunge - 1.45 * flip - 2.66 * raise - 0.68 * slam;
      state.rightShoulderZ =
        0.92 * kneel + 0.22 * lunge + 0.78 * flip + 0.32 * raise + 0.18 * slam;
      state.rightElbowX = -0.58 * kneel - 0.14 * lunge - 0.85 * flip - 0.35 * raise - 0.18 * slam;
      state.leftShoulderX =
        -2.32 * kneel + 0.65 * lunge - 1.45 * flip - 2.66 * raise - 0.68 * slam;
      state.leftShoulderZ =
        -0.92 * kneel - 0.48 * lunge - 0.78 * flip - 0.32 * raise - 0.18 * slam;
      state.leftElbowX = -0.58 * kneel - 0.35 * lunge - 0.85 * flip - 0.35 * raise - 0.18 * slam;

      state.transformAuraBoost = 0;
      state.targetSlashLight = Math.max(kneel * 0.6, lunge * 0.9, flip * 1.2, slam * 1.5) * 4.0;
      rig.slashLight.color.setHex(0xdc2626);
      if (flip > 0.05) {
        state.slashOpacity = flip * 0.72;
        state.leftSlashOpacity = flip * 0.72;
        state.slashScale = 1.45;
        state.leftSlashScale = 1.45;
        state.slashProgress = flipT;
        state.leftSlashProgress = (flipT + 0.5) % 1;
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0.08, 1.15, 0.42);
        rig.slashTrailMesh.rotation.set(0.25, 0, -flipT * Math.PI * 2);
        rig.leftSlashTrailMesh.position.set(-0.08, 1.15, 0.42);
        rig.leftSlashTrailMesh.rotation.set(-0.25, 0, flipT * Math.PI * 2);
      }
      if (state.skillBeatsFired === 0 && p >= 0.16) {
        state.skillBeatsFired = 1;
        emitBeat('ass_sovereign_domain', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.3) {
        state.skillBeatsFired = 2;
        emitBeat('ass_sovereign_rift', 1);
      }
      if (state.skillBeatsFired === 2 && p >= 0.52) {
        state.skillBeatsFired = 3;
        emitBeat('ass_sovereign_rift', 2);
      }
      if (state.skillBeatsFired === 3 && p >= 0.74) {
        state.skillBeatsFired = 4;
        emitBeat('ass_sovereign_finisher', 3);
      }
    }
  } else if (state.skillKit === 'seraph_dagger') {
    state.targetCombatForwardSpeed = 0;
    const preset = state.posePreset ?? `wolf_slot_${state.skillSlot}`;
    state.wingBurstSpread = 0;

    if (preset === 'wolf_savage_rend' || preset === 'wolf_slot_1') {
      const rSwipe = p < 0.48 ? Math.sin((p / 0.48) * Math.PI) : 0;
      const lSwipe = p >= 0.40 ? Math.sin(Math.min(1, (p - 0.40) / 0.54) * Math.PI) : 0;
      state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.70, Math.max(rSwipe, lSwipe) * 0.85);
      state.pelvisYaw = 0.46 * rSwipe - 0.52 * lSwipe;
      state.spineTwistY = 0.76 * rSwipe - 0.84 * lSwipe;
      state.spineLeanX = 0.36 * Math.max(rSwipe, lSwipe);
      state.rightShoulderX = -1.64 * rSwipe - 0.25;
      state.rightShoulderZ = 0.92 * rSwipe - 0.45 * lSwipe;
      state.rightElbowX = -0.34;
      state.leftShoulderX = -0.32 - 1.64 * lSwipe;
      state.leftShoulderZ = -0.92 * lSwipe + 0.36 * rSwipe;
      state.leftElbowX = -0.34;
      state.transformAuraBoost = Math.max(rSwipe, lSwipe) * 1.1;
      state.targetSlashLight = Math.max(rSwipe, lSwipe) * 4.8;
      rig.slashLight.color.setHex(0xdc2626);
      if (rSwipe > 0.02) {
        state.slashOpacity = rSwipe * 0.74;
        state.slashScale = 1.38;
        state.slashProgress = smoothEnvelope(p / 0.48);
        if (rig.slashTrailMesh.geometry !== slashCrescentGeo) rig.slashTrailMesh.geometry = slashCrescentGeo;
        rig.slashTrailMesh.position.set(0.06, 1.16, 0.52);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.40, -0.78, 0.42);
      }
      if (lSwipe > 0.02) {
        state.leftSlashOpacity = lSwipe * 0.74;
        state.leftSlashScale = 1.38;
        state.leftSlashProgress = smoothEnvelope((p - 0.40) / 0.54);
        if (rig.leftSlashTrailMesh.geometry !== slashCrescentGeo) rig.leftSlashTrailMesh.geometry = slashCrescentGeo;
        rig.leftSlashTrailMesh.position.set(-0.06, 1.20, 0.52);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.40, 0.78, -0.42);
      }
      if (state.skillBeatsFired === 0 && p >= 0.24) {
        state.skillBeatsFired = 1;
        emitBeat('wolf_rend_r', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.54) {
        state.skillBeatsFired = 2;
        emitBeat('wolf_rend_l', 1);
      }
    } else if (preset === 'wolf_dire_pounce' || preset === 'wolf_slot_2') {
      const crouch = p < 0.22 ? smoothEnvelope(p / 0.22) : 1 - smoothEnvelope((p - 0.22) / 0.14);
      const leap = p >= 0.18 && p < 0.56 ? Math.sin(((p - 0.18) / 0.38) * Math.PI) : 0;
      const slam = p >= 0.46 ? Math.sin(Math.min(1, (p - 0.46) / 0.44) * Math.PI) : 0;
      state.customPelvisYOverride = 0.92 - 0.30 * crouch + 0.52 * leap - 0.34 * slam;
      state.spineLeanX = 0.44 * crouch - 0.14 * leap + 0.54 * slam;
      state.leftHipX = -0.82 * Math.max(crouch, slam);
      state.rightHipX = 0.44 * slam - 0.56 * crouch;
      state.leftKneeSwing = 1.28 * Math.max(crouch, slam);
      state.rightKneeSwing = 1.22 * crouch + 0.48 * slam;
      state.rightShoulderX = -2.26 * leap + 0.22 * slam;
      state.rightShoulderZ = 0.76 * leap - 0.48 * slam;
      state.leftShoulderX = -2.26 * leap + 0.22 * slam;
      state.leftShoulderZ = -0.76 * leap + 0.48 * slam;
      state.transformAuraBoost = Math.max(leap, slam) * 1.25;
      state.targetSlashLight = Math.max(leap, slam) * 5.2;
      rig.slashLight.color.setHex(0xe11d48);
      if (state.skillBeatsFired === 0 && p >= 0.20) {
        state.skillBeatsFired = 1;
        emitBeat('wolf_pounce_leap', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.52) {
        state.skillBeatsFired = 2;
        emitBeat('wolf_pounce_slam', 1);
      }
    } else if (preset === 'wolf_claw_vortex' || preset === 'wolf_slot_3') {
      const spinT = THREE.MathUtils.clamp((p - 0.10) / 0.72, 0, 1);
      const active = p > 0.10 && p < 0.86 ? Math.sin(((p - 0.10) / 0.76) * Math.PI) : 0;
      const fin = p >= 0.76 ? Math.sin(Math.min(1, (p - 0.76) / 0.24) * Math.PI) : 0;
      state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.72, active * 0.85);
      state.spinYawAdditive = -Math.PI * 4 * smoothEnvelope(spinT);
      state.spineLeanX = 0.34 * active;
      state.rightShoulderX = -1.36 * active;
      state.rightShoulderZ = 1.18 * active;
      state.leftShoulderX = -1.36 * active;
      state.leftShoulderZ = -1.18 * active;
      state.transformAuraBoost = Math.max(active, fin) * 1.4;
      state.targetSlashLight = Math.max(active, fin) * 5.8;
      rig.slashLight.color.setHex(0xbe123c);
      if (active > 0.02) {
        state.slashOpacity = active * 0.78;
        state.leftSlashOpacity = active * 0.78;
        state.slashScale = 1.62;
        state.leftSlashScale = 1.62;
        state.slashProgress = (spinT * 2) % 1;
        state.leftSlashProgress = (spinT * 2 + 0.5) % 1;
        rig.slashTrailMesh.position.set(0, 1.12, 0.24);
        rig.slashTrailMesh.rotation.set(Math.PI * 0.5, 0.22, -spinT * Math.PI * 4);
        rig.leftSlashTrailMesh.position.set(0, 1.28, 0.24);
        rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.5, -0.22, -spinT * Math.PI * 4 + Math.PI);
      }
      const pullMarks = [0.24, 0.44, 0.64];
      while (state.skillBeatsFired < pullMarks.length && p >= pullMarks[state.skillBeatsFired]) {
        const bIdx = state.skillBeatsFired++;
        emitBeat('wolf_vortex_pull', bIdx);
      }
      if (state.skillBeatsFired === 3 && p >= 0.80) {
        state.skillBeatsFired = 4;
        emitBeat('wolf_vortex_hit', 3);
      }
    } else {
      // wolf_fenrir_roar (slot 4)
      const crouch = p < 0.28 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope((p - 0.28) / 0.14);
      const howl = p >= 0.26 && p < 0.84 ? Math.sin(((p - 0.26) / 0.58) * Math.PI) : 0;
      state.customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.66, crouch * 0.9);
      state.spineLeanX = 0.34 * crouch - 0.32 * howl;
      state.rightShoulderX = 0.42 * crouch - 0.88 * howl;
      state.rightShoulderZ = 1.24 * howl + 0.26 * crouch;
      state.leftShoulderX = 0.42 * crouch - 0.88 * howl;
      state.leftShoulderZ = -1.24 * howl - 0.26 * crouch;
      state.rightElbowX = -0.36;
      state.leftElbowX = -0.36;
      state.transformAuraBoost = Math.max(crouch * 0.6, howl * 1.75);
      state.targetSlashLight = Math.max(crouch * 0.7, howl * 1.6) * 5.2;
      rig.slashLight.color.setHex(0xe11d48);
      if (state.skillBeatsFired === 0 && p >= 0.22) {
        state.skillBeatsFired = 1;
        emitBeat('wolf_roar_moon', 0);
      }
      if (state.skillBeatsFired === 1 && p >= 0.48) {
        state.skillBeatsFired = 2;
        emitBeat('wolf_roar_burst', 1);
      }
      if (state.skillBeatsFired === 2 && p >= 0.76) {
        state.skillBeatsFired = 3;
        emitBeat('wolf_roar_aftershock', 2);
      }
    }
  }

  if (p >= 1) {
    state.skillFinished = true;
    state.shieldHiddenForThrow = false;
    state.refreshVisibilityNeeded = true;
  }
}
