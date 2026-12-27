import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';
import {
  MAGE_CELL_ASPECT,
  type MageVfxQuality,
  type VolumetricSpriteRig,
  createCurvedVolumetricShellGeo,
  createDynamicRibbonGeo,
  createFresnelVoidShellMat,
  createMageSpriteSheetMat,
  createSoftArcaneCircleTexture,
  createSoftGaussianHaloTexture,
  createSoftMistCylMat,
  createSoftMistCylinderTex,
  createSoftRibbonMat,
  createSoftShockwaveMat,
  createSoftTorusEnergyMat,
  createVolumetricBoltGeo,
  createVolumetricBoltMat,
  createVolumetricSpriteRig,
  dampAngle,
  disposeVolumetricSpriteRig,
  easeOutCubic,
  ensureMageSheetLoaded,
  evalQuadraticBezier,
  loadMageSpriteSheetTexture,
  populateVolumetricBoltGeo,
  resolveVecOrPos,
  smoothstep01,
  updateDynamicCurveRibbon,
  updateVolumetricSpriteRig,
} from './mageVfxShared';

export const MAGE_LV40_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEg8FwIHk-5-G0BYOUMAS_V76OTVnsmH3skJY6T4RwufF9rvC1p3mtWCGX_VvIP92QLzqzj13FSlsT8CI6GC2OaEBWp9vuAHyfAwdbF_XUYqHSvVBigAqwLbSiIYDRY9zVNYIQEk_QtAcPzhoGrbwF_dcJ8T4yxMTia6iNnGlGIUCzEbboTtGZP6W0cIQFic/s2304/6003.png';

export const MAGE_LV40_DURATION = 4.0;
const BOLT_COUNT = 10;
const BOLT_SEGS = 12;
const WAKE_RIBBON_SEGS = 14;

export type MageLv40BeatKind =
  | 'summon_seal'
  | 'spear_manifest'
  | 'spear_throw'
  | 'impact_burst'
  | 'embers_fade';

export interface MageLv40HitEvent {
  kind: 'line_pierce' | 'spear_impact_burst';
  origin: THREE.Vector3;
  center: THREE.Vector3;
  direction: THREE.Vector3;
  radius: number;
  damageMultiplier: number;
  knockdown: boolean;
  burnSec: number;
  isCritical: boolean;
}

export interface MageLv40MotionState {
  phase: MageLv40BeatKind;
  levitateY: number;
  aimYaw: number;
  isIFrame: boolean;
}

export interface PlayMageLv40Options {
  caster?: THREE.Vector3 | { position: THREE.Vector3 };
  origin?: THREE.Vector3 | { position: THREE.Vector3 };
  targetArea?: THREE.Vector3;
  trackedTarget?: { position: THREE.Vector3; state?: string } | null;
  aimYaw?: number;
  groundY?: number;
  getGroundY?: (x: number, z: number, refY?: number) => number;
  getOrbWorldPos?: (out: THREE.Vector3) => void;
  onMotion?: (state: MageLv40MotionState) => void;
  onHit?: (event: MageLv40HitEvent) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: MageLv40BeatKind) => void;
  onComplete?: () => void;
}

interface ActiveSpearCast {
  options: PlayMageLv40Options;
  casterOrigin: THREE.Vector3;
  impactPos: THREE.Vector3;
  smoothedTarget: THREE.Vector3;
  launchStart: THREE.Vector3;
  launchCtrl: THREE.Vector3;
  launchEnd: THREE.Vector3;
  launchLocked: boolean;
  groundY: number;
  aimYaw: number;
  forward: THREE.Vector3;
  elapsed: number;
  flags: {
    sealAudio: boolean;
    manifestAudio: boolean;
    throwAudio: boolean;
    pierceHit: boolean;
    impactHit: boolean;
    emberAudio: boolean;
  };
  root: THREE.Group;
  sealGroup: THREE.Group;
  sealCoreDisc: THREE.Mesh;
  sealRuneOuter: THREE.Mesh;
  sealRuneInner: THREE.Mesh;
  sealTorusRim: THREE.Mesh;
  sealSpriteRig: VolumetricSpriteRig;
  spearGroup: THREE.Group;
  spearShaderMats: THREE.ShaderMaterial[];
  spearStdMats: THREE.MeshStandardMaterial[];
  spearHaloRings: THREE.Mesh[];
  spearAuraFinMat: THREE.ShaderMaterial;
  wakeRibbonMesh: THREE.Mesh;
  wakeRibbonGeo: THREE.BufferGeometry;
  wakeRibbonMat: THREE.ShaderMaterial;
  wakeHistory: THREE.Vector3[];
  casterOrbAura: THREE.Mesh;
  impactRoot: THREE.Group;
  craterFloorGlow: THREE.Mesh;
  craterRuneFissure: THREE.Mesh;
  craterSpriteEcho: THREE.Mesh;
  craterSpriteMat: THREE.ShaderMaterial;
  impactSpriteRig: VolumetricSpriteRig;
  impactDome: THREE.Mesh;
  firePillarOuter: THREE.Mesh;
  firePillarInner: THREE.Mesh;
  impactShockOuter: THREE.Mesh;
  impactShockInner: THREE.Mesh;
  bolts: THREE.Mesh[];
  boltMats: THREE.ShaderMaterial[];
  spearLight: PooledVfxLight;
  impactLight: PooledVfxLight;
  emberMesh: THREE.InstancedMesh;
  emberCount: number;
  emberSeeds: Float32Array;
  motionState: MageLv40MotionState;
}

const _camPos = new THREE.Vector3();
const _spearPos = new THREE.Vector3();
const _nextPos = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _chestTarget = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _zFwd = new THREE.Vector3(0, 0, 1);

/**
 * Pure 3D Volumetric Mage Lv.40 "Spear of Satan" VFX controller.
 * Sculpted composite 3D spear (fluted LatheGeometry blade, beveled ExtrudeGeometry wing fins,
 * obsidian-violet metallic haft, counter-rotating rune halo rings, swirling energy sheath,
 * and curved 3D trajectory wake ribbon) tracking smoothly toward the target and harmonized
 * in the game's Deep Violet + Royal Magenta-Crimson palette.
 */
export class MageLv40SpearVfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: MageVfxQuality;
  private readonly sheetTex: THREE.Texture;
  private readonly softShadowTex: THREE.CanvasTexture;
  private readonly violetCrimsonGlowTex: THREE.CanvasTexture;
  private readonly demonicSealTex: THREE.CanvasTexture;
  private readonly pentagramSealTex: THREE.CanvasTexture;
  private readonly craterFissureTex: THREE.CanvasTexture;
  private readonly darkFlameTex: THREE.CanvasTexture;
  private readonly sharedQuadGeo: THREE.PlaneGeometry;
  private readonly sharedShellGeo: THREE.PlaneGeometry;
  private readonly sharedGroundShellGeo: THREE.PlaneGeometry;
  private readonly sharedGroundGeo: THREE.PlaneGeometry;
  private readonly sharedRingGeo: THREE.RingGeometry;
  private readonly sharedSphereGeo: THREE.SphereGeometry;
  private readonly sharedPillarGeo: THREE.LatheGeometry;
  private readonly sharedEmberGeo: THREE.PlaneGeometry;
  // Composite 3D Spear geometries (strictly +Z forward axis)
  private readonly spearHeadGeo: THREE.LatheGeometry;
  private readonly spearBladeCrossGeo: THREE.ExtrudeGeometry;
  private readonly spearWingFinGeo: THREE.ExtrudeGeometry;
  private readonly spearShaftGeo: THREE.CylinderGeometry;
  private readonly spearGuardTorusGeo: THREE.TorusGeometry;
  private readonly spearPommelGeo: THREE.LatheGeometry;
  private readonly spearSheathGeo: THREE.LatheGeometry;
  private readonly spearHaloTorusGeo: THREE.TorusGeometry;
  private readonly activeCasts: ActiveSpearCast[] = [];

  constructor(scene: THREE.Scene, quality: MageVfxQuality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.sheetTex = loadMageSpriteSheetTexture(MAGE_LV40_SHEET_URL);

    this.softShadowTex = createSoftGaussianHaloTexture(
      [14, 4, 28],
      [62, 12, 88],
      [108, 22, 148],
      0.56,
    );
    this.violetCrimsonGlowTex = createSoftGaussianHaloTexture(
      [250, 210, 255],
      [192, 38, 211],
      [107, 33, 168],
      0.88,
    );
    this.demonicSealTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(30, 6, 56, 0.20)',
      midColor: 'rgba(134, 25, 143, 0.36)',
      outerColor: 'rgba(192, 38, 211, 0.56)',
      runeColor: 'rgba(245, 208, 254, 0.90)',
      spokes: 10,
      pentagram: false,
    });
    this.pentagramSealTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(22, 4, 40, 0.16)',
      midColor: 'rgba(157, 23, 77, 0.36)',
      outerColor: 'rgba(217, 70, 239, 0.54)',
      runeColor: 'rgba(252, 231, 243, 0.90)',
      spokes: 5,
      pentagram: true,
    });
    this.craterFissureTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(245, 208, 254, 0.62)',
      midColor: 'rgba(162, 28, 175, 0.48)',
      outerColor: 'rgba(107, 33, 168, 0.24)',
      runeColor: 'rgba(232, 121, 249, 0.84)',
      spokes: 14,
    });
    this.darkFlameTex = createSoftMistCylinderTex(
      'rgba(88, 28, 135, 0.22)',
      'rgba(162, 28, 175, 0.42)',
      'rgba(245, 208, 254, 0.58)',
    );

    this.sharedQuadGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedShellGeo = createCurvedVolumetricShellGeo(14, 14, 0.28);
    this.sharedGroundShellGeo = createCurvedVolumetricShellGeo(14, 14, 0.16);
    this.sharedGroundShellGeo.rotateX(-Math.PI * 0.5);
    this.sharedGroundGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedGroundGeo.rotateX(-Math.PI * 0.5);
    this.sharedRingGeo = new THREE.RingGeometry(0.64, 1.0, 64, 1);
    this.sharedRingGeo.rotateX(-Math.PI * 0.5);
    this.sharedSphereGeo = new THREE.SphereGeometry(1, 24, 18);
    this.sharedEmberGeo = new THREE.PlaneGeometry(0.22, 0.22);

    // Flared volcanic 3D pillar profile
    this.sharedPillarGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(1.42, 0.0),
        new THREE.Vector2(1.06, 0.28),
        new THREE.Vector2(0.84, 0.62),
        new THREE.Vector2(1.18, 1.0),
      ],
      36,
    );

    // 1. Sculpted Fluted Spearhead (+Z tip, LatheGeometry rotated +90 deg X so +Y becomes +Z)
    this.spearHeadGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, -0.18),
        new THREE.Vector2(0.18, 0.05),
        new THREE.Vector2(0.25, 0.32),
        new THREE.Vector2(0.19, 0.88),
        new THREE.Vector2(0.10, 1.48),
        new THREE.Vector2(0.0, 2.02),
      ],
      16,
    );
    this.spearHeadGeo.rotateX(Math.PI * 0.5);

    // 2. Sculpted Diamond-Profile Blade Cross (ExtrudeGeometry along Z -> aligned with spearhead)
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 2.15);
    bladeShape.lineTo(0.42, 0.36);
    bladeShape.lineTo(0.22, -0.05);
    bladeShape.lineTo(0, 0.14);
    bladeShape.lineTo(-0.22, -0.05);
    bladeShape.lineTo(-0.42, 0.36);
    bladeShape.closePath();
    this.spearBladeCrossGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    this.spearBladeCrossGeo.translate(0, 0, -0.02);
    this.spearBladeCrossGeo.rotateX(Math.PI * 0.5);

    // 3. Swept Demonic Wing Barbs (ExtrudeGeometry curved crescent fin)
    const finShape = new THREE.Shape();
    finShape.moveTo(0.08, 0.18);
    finShape.quadraticCurveTo(0.56, 0.02, 0.72, -0.68);
    finShape.quadraticCurveTo(0.36, -0.30, 0.06, -0.22);
    finShape.closePath();
    this.spearWingFinGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    this.spearWingFinGeo.translate(0, 0, -0.022);
    this.spearWingFinGeo.rotateX(Math.PI * 0.5);

    // 4. Tapered Obsidian Haft along Z
    this.spearShaftGeo = new THREE.CylinderGeometry(0.092, 0.052, 3.6, 14);
    this.spearShaftGeo.rotateX(Math.PI * 0.5);

    this.spearGuardTorusGeo = new THREE.TorusGeometry(0.34, 0.058, 12, 28, Math.PI * 1.45);
    this.spearPommelGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.68),
        new THREE.Vector2(0.14, -0.20),
        new THREE.Vector2(0.20, 0.02),
        new THREE.Vector2(0.07, 0.24),
      ],
      12,
    );
    this.spearPommelGeo.rotateX(Math.PI * 0.5);

    // 5. Scrolling Energy Vortex Sheath enveloping the spear
    this.spearSheathGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.12, -2.5),
        new THREE.Vector2(0.34, -0.8),
        new THREE.Vector2(0.46, 0.75),
        new THREE.Vector2(0.28, 1.95),
        new THREE.Vector2(0.02, 2.95),
      ],
      28,
    );
    this.spearSheathGeo.rotateX(Math.PI * 0.5);

    this.spearHaloTorusGeo = new THREE.TorusGeometry(0.56, 0.045, 10, 32);
  }

  public hasActiveVfx(): boolean {
    return this.activeCasts.length > 0;
  }

  public setQuality(quality: MageVfxQuality): void {
    this.quality = quality;
  }

  public playMageLv40Skill(options: PlayMageLv40Options = {}): void {
    ensureMageSheetLoaded(this.sheetTex);
    for (let i = this.activeCasts.length - 1; i >= 0; i--) {
      this.cleanupCast(this.activeCasts[i]);
      this.activeCasts.splice(i, 1);
    }

    const origin = resolveVecOrPos(options.caster ?? options.origin, new THREE.Vector3());
    const groundY = options.groundY ?? options.getGroundY?.(origin.x, origin.z, origin.y + 1.5) ?? origin.y;
    const casterOrigin = new THREE.Vector3(origin.x, groundY, origin.z);

    let aimYaw = options.aimYaw ?? 0;
    const forward = new THREE.Vector3(Math.sin(aimYaw), 0, Math.cos(aimYaw)).normalize();
    const impactPos = options.targetArea
      ? options.targetArea.clone()
      : casterOrigin.clone().addScaledVector(forward, 8.5);
    impactPos.y = options.getGroundY?.(impactPos.x, impactPos.z, impactPos.y + 1.5) ?? impactPos.y ?? groundY;

    const dx0 = impactPos.x - casterOrigin.x;
    const dz0 = impactPos.z - casterOrigin.z;
    if (dx0 * dx0 + dz0 * dz0 > 0.25) {
      aimYaw = Math.atan2(dx0, dz0);
      forward.set(Math.sin(aimYaw), 0, Math.cos(aimYaw)).normalize();
    }

    const root = new THREE.Group();
    this.scene.add(root);

    // 1. Floating 3D Demonic Summoning Seal (3 layered rings behind the spear tail, facing target)
    const sealGroup = new THREE.Group();
    sealGroup.position.set(casterOrigin.x, groundY + 3.2, casterOrigin.z);
    root.add(sealGroup);

    const sealCoreDisc = new THREE.Mesh(
      this.sharedQuadGeo,
      new THREE.MeshBasicMaterial({
        map: this.softShadowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    sealCoreDisc.scale.setScalar(4.0);
    sealCoreDisc.renderOrder = 11;

    const sealRuneOuter = new THREE.Mesh(
      this.sharedQuadGeo,
      new THREE.MeshBasicMaterial({
        map: this.demonicSealTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    sealRuneOuter.scale.setScalar(3.6);
    sealRuneOuter.position.z = 0.04;
    sealRuneOuter.renderOrder = 13;

    const sealRuneInner = new THREE.Mesh(
      this.sharedQuadGeo,
      new THREE.MeshBasicMaterial({
        map: this.pentagramSealTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    sealRuneInner.scale.setScalar(2.65);
    sealRuneInner.position.z = 0.12;
    sealRuneInner.renderOrder = 14;

    const sealTorusRim = new THREE.Mesh(
      this.spearHaloTorusGeo,
      createSoftTorusEnergyMat(0x9333ea, 0xf5d0fe, true),
    );
    sealTorusRim.scale.setScalar(2.9);
    sealTorusRim.position.z = 0.08;
    sealTorusRim.renderOrder = 14;

    sealGroup.add(sealCoreDisc, sealRuneOuter, sealRuneInner, sealTorusRim);

    // Multi-layered curved 3D volumetric rig projecting 6003.png summoning & manifest energy (Frames 0..31)
    const sealSpriteH = 4.6;
    const sealSpriteRig = createVolumetricSpriteRig(
      this.sharedShellGeo,
      this.sheetTex,
      sealSpriteH * MAGE_CELL_ASPECT,
      sealSpriteH,
      {
        darkHex: 0x260432,
        midHex: 0xc026d3,
        coreHex: 0xfce7f3,
        preserveDarkCores: true,
      },
    );
    sealSpriteRig.group.position.copy(sealGroup.position);
    root.add(sealSpriteRig.group);

    // 2. SINGLE High-Craft 3D Spear of Satan (PBR Obsidian Metal + Fresnel Crimson-Violet Core + Halo Rings)
    const spearGroup = new THREE.Group();
    spearGroup.visible = false;
    root.add(spearGroup);

    const spearObsidianMat = new THREE.MeshStandardMaterial({
      color: 0x1a0728,
      metalness: 0.78,
      roughness: 0.24,
      emissive: 0x6b21a8,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0,
    });
    const spearBladeGlowMat = new THREE.MeshStandardMaterial({
      color: 0x4a044e,
      metalness: 0.65,
      roughness: 0.18,
      emissive: 0xc026d3,
      emissiveIntensity: 0.92,
      transparent: true,
      opacity: 0,
    });
    const spearFresnelMat = createFresnelVoidShellMat(0x2e0644, 0xc026d3, 0xf5d0fe, {
      power: 1.75,
      rimBoost: 0.95,
      additive: true,
    });
    const spearSheathMat = createSoftMistCylMat(this.darkFlameTex, 0xa21caf, true);
    const spearHaloRingMat = createSoftTorusEnergyMat(0xa855f7, 0xf5d0fe, true);

    // Tip core + crossed sculpted blades
    const spearTipMesh = new THREE.Mesh(this.spearHeadGeo, spearObsidianMat);
    spearTipMesh.position.z = 0.95;
    spearTipMesh.renderOrder = 16;

    const spearBladeH = new THREE.Mesh(this.spearBladeCrossGeo, spearBladeGlowMat);
    spearBladeH.position.z = 0.88;
    spearBladeH.renderOrder = 17;

    const spearBladeV = new THREE.Mesh(this.spearBladeCrossGeo, spearBladeGlowMat);
    spearBladeV.position.z = 0.88;
    spearBladeV.rotation.z = Math.PI * 0.5;
    spearBladeV.renderOrder = 17;

    // Swept demonic crescent wings flanking collar (paired left/right + vertical dorsal)
    const wingL = new THREE.Mesh(this.spearWingFinGeo, spearBladeGlowMat);
    wingL.position.set(0.06, 0, 0.92);
    wingL.renderOrder = 17;

    const wingR = new THREE.Mesh(this.spearWingFinGeo, spearBladeGlowMat);
    wingR.position.set(-0.06, 0, 0.92);
    wingR.rotation.z = Math.PI;
    wingR.renderOrder = 17;

    const wingTop = new THREE.Mesh(this.spearWingFinGeo, spearObsidianMat);
    wingTop.position.set(0, 0.06, 0.82);
    wingTop.rotation.z = Math.PI * 0.5;
    wingTop.scale.setScalar(0.82);
    wingTop.renderOrder = 16;

    const wingBot = new THREE.Mesh(this.spearWingFinGeo, spearObsidianMat);
    wingBot.position.set(0, -0.06, 0.82);
    wingBot.rotation.z = -Math.PI * 0.5;
    wingBot.scale.setScalar(0.82);
    wingBot.renderOrder = 16;

    // Collar guard, obsidian haft, tail pommel
    const guardMesh = new THREE.Mesh(this.spearGuardTorusGeo, spearBladeGlowMat);
    guardMesh.position.z = 0.86;
    guardMesh.rotation.z = -Math.PI * 0.22;
    guardMesh.renderOrder = 17;

    const shaftMesh = new THREE.Mesh(this.spearShaftGeo, spearObsidianMat);
    shaftMesh.position.z = -0.95;
    shaftMesh.renderOrder = 16;

    const pommelMesh = new THREE.Mesh(this.spearPommelGeo, spearBladeGlowMat);
    pommelMesh.position.z = -2.65;
    pommelMesh.renderOrder = 16;

    // Volumetric glowing plasma sheath around blade & shaft
    const sheathMesh = new THREE.Mesh(this.spearSheathGeo, spearFresnelMat);
    sheathMesh.position.z = 0.25;
    sheathMesh.renderOrder = 17;

    const swirlAuraMesh = new THREE.Mesh(this.spearSheathGeo, spearSheathMat);
    swirlAuraMesh.position.z = 0.22;
    swirlAuraMesh.scale.setScalar(1.22);
    swirlAuraMesh.renderOrder = 17;

    // 3 orbiting arcane halo rings along the spear axis
    const spearHaloRings: THREE.Mesh[] = [];
    const ringZ = [0.68, -0.35, -1.45];
    const ringScale = [1.05, 0.84, 0.66];
    for (let r = 0; r < 3; r++) {
      const hr = new THREE.Mesh(this.spearHaloTorusGeo, spearHaloRingMat);
      hr.position.z = ringZ[r];
      hr.scale.setScalar(ringScale[r]);
      hr.renderOrder = 17;
      spearGroup.add(hr);
      spearHaloRings.push(hr);
    }

    spearGroup.add(
      spearTipMesh,
      spearBladeH,
      spearBladeV,
      wingL,
      wingR,
      wingTop,
      wingBot,
      guardMesh,
      shaftMesh,
      pommelMesh,
      sheathMesh,
      swirlAuraMesh,
    );

    // Crossed 3D volumetric aura fins wrapping the sculpted spear with 6003.png crimson-black flames
    const spearAuraFinMat = createMageSpriteSheetMat(this.sheetTex, {
      additive: true,
      darkHex: 0x4a044e,
      midHex: 0xc026d3,
      coreHex: 0xfce7f3,
      preserveDarkCores: false,
      coreBoost: 0.72,
      saturationBoost: 1.32,
      haloStrength: 0.22,
      warpAmp: 0.005,
      edgePadX: 0.08,
      edgePadY: 0.08,
      maxRgb: 0.92,
      disableGrazingFade: false,
    });
    const spearAuraFinA = new THREE.Mesh(this.sharedQuadGeo, spearAuraFinMat);
    spearAuraFinA.scale.set(5.4, 2.5, 1.0);
    spearAuraFinA.rotation.y = Math.PI * 0.5;
    spearAuraFinA.position.z = -0.15;
    spearAuraFinA.renderOrder = 18;

    const spearAuraFinB = new THREE.Mesh(this.sharedQuadGeo, spearAuraFinMat);
    spearAuraFinB.scale.set(5.4, 2.5, 1.0);
    spearAuraFinB.rotation.y = Math.PI * 0.5;
    spearAuraFinB.rotation.z = Math.PI * 0.5;
    spearAuraFinB.position.z = -0.15;
    spearAuraFinB.renderOrder = 18;
    spearGroup.add(spearAuraFinA, spearAuraFinB);

    // Curved 3D trajectory wake ribbon trailing seamlessly behind the flying spear
    const wakeRibbonGeo = createDynamicRibbonGeo(WAKE_RIBBON_SEGS);
    const wakeRibbonMat = createSoftRibbonMat(0x4c1d95, 0xc026d3, 0xf5d0fe);
    const wakeRibbonMesh = new THREE.Mesh(wakeRibbonGeo, wakeRibbonMat);
    wakeRibbonMesh.frustumCulled = false;
    wakeRibbonMesh.visible = false;
    wakeRibbonMesh.renderOrder = 16;
    root.add(wakeRibbonMesh);

    const wakeHistory: THREE.Vector3[] = [];
    for (let w = 0; w <= WAKE_RIBBON_SEGS; w++) {
      wakeHistory.push(new THREE.Vector3(casterOrigin.x, groundY + 3.2, casterOrigin.z));
    }

    const spearShaderMats = [
      spearFresnelMat,
      spearSheathMat,
      spearHaloRingMat,
      sealTorusRim.material as THREE.ShaderMaterial,
    ];
    const spearStdMats = [spearObsidianMat, spearBladeGlowMat];

    // 3. Caster Right-Hand Orb Aura (no blocky background sticker behind character)
    const casterOrbAura = new THREE.Mesh(
      this.sharedQuadGeo,
      new THREE.MeshBasicMaterial({
        map: this.violetCrimsonGlowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    casterOrbAura.scale.setScalar(1.35);
    casterOrbAura.renderOrder = 17;
    root.add(casterOrbAura);

    // 4. 3D Impact Crater, Volcanic Pillar & Fresnel Blast Dome
    const impactRoot = new THREE.Group();
    impactRoot.position.copy(impactPos);
    root.add(impactRoot);

    const craterFloorGlow = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.softShadowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    craterFloorGlow.position.y = 0.03;
    craterFloorGlow.renderOrder = 5;

    const craterRuneFissure = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.craterFissureTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    craterRuneFissure.position.y = 0.05;
    craterRuneFissure.renderOrder = 7;

    const impactDome = new THREE.Mesh(
      this.sharedSphereGeo,
      createFresnelVoidShellMat(0x2e0644, 0xc026d3, 0xf5d0fe, {
        power: 2.3,
        rimBoost: 0.94,
        additive: true,
      }),
    );
    impactDome.position.y = 0.4;
    impactDome.renderOrder = 14;

    const firePillarOuter = new THREE.Mesh(
      this.sharedPillarGeo,
      createSoftMistCylMat(this.darkFlameTex, 0x6b21a8, true),
    );
    firePillarOuter.position.y = 0.05;
    firePillarOuter.scale.set(2.3, 6.2, 2.3);
    firePillarOuter.renderOrder = 13;

    const firePillarInner = new THREE.Mesh(
      this.sharedPillarGeo,
      createSoftMistCylMat(this.darkFlameTex, 0xc026d3, true),
    );
    firePillarInner.position.y = 0.05;
    firePillarInner.scale.set(1.3, 7.2, 1.3);
    firePillarInner.renderOrder = 15;

    const impactShockOuter = new THREE.Mesh(
      this.sharedRingGeo,
      createSoftShockwaveMat(0x9333ea, 0xf5d0fe, true),
    );
    impactShockOuter.position.y = 0.09;
    impactShockOuter.renderOrder = 12;

    const impactShockInner = new THREE.Mesh(
      this.sharedRingGeo,
      createSoftShockwaveMat(0xc026d3, 0xfce7f3, true),
    );
    impactShockInner.position.y = 0.11;
    impactShockInner.renderOrder = 13;

    // Ground crater 6003.png detonation echo + 3D multi-depth volumetric explosion rig (Frames 48..79)
    const craterSpriteMat = createMageSpriteSheetMat(this.sheetTex, {
      additive: true,
      darkHex: 0x4a044e,
      midHex: 0xc026d3,
      coreHex: 0xfce7f3,
      preserveDarkCores: false,
      coreBoost: 0.74,
      saturationBoost: 1.32,
      haloStrength: 0.22,
      warpAmp: 0.005,
      edgePadX: 0.075,
      edgePadY: 0.075,
      maxRgb: 0.90,
      disableGrazingFade: true,
    });
    const craterSpriteEcho = new THREE.Mesh(this.sharedGroundShellGeo, craterSpriteMat);
    craterSpriteEcho.position.y = 0.12;
    craterSpriteEcho.renderOrder = 14;

    const impSpriteH = 6.2;
    const impactSpriteRig = createVolumetricSpriteRig(
      this.sharedShellGeo,
      this.sheetTex,
      impSpriteH * MAGE_CELL_ASPECT,
      impSpriteH,
      {
        darkHex: 0x260432,
        midHex: 0xc026d3,
        coreHex: 0xfce7f3,
        preserveDarkCores: true,
      },
    );
    impactSpriteRig.group.position.y = 2.65;

    impactRoot.add(
      craterFloorGlow,
      craterRuneFissure,
      craterSpriteEcho,
      impactDome,
      firePillarOuter,
      firePillarInner,
      impactShockOuter,
      impactShockInner,
      impactSpriteRig.group,
    );

    // 5. 10 Volumetric 3D Cross-Ribbon Branched Lightning Bolts
    const bolts: THREE.Mesh[] = [];
    const boltMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < BOLT_COUNT; i++) {
      const geo = createVolumetricBoltGeo();
      const mat = createVolumetricBoltMat(i % 2 === 0 ? 0xd946ef : 0x9333ea, 0xfce7f3);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 19;
      root.add(mesh);
      bolts.push(mesh);
      boltMats.push(mat);
    }

    // 6. Scene-Harmonized Pooled Lights (zero shader recompiles!)
    const spearLight = new PooledVfxLight(0xc026d3, 0, this.quality !== 'low' ? 12 : 0, 1.9);
    const impactLight = new PooledVfxLight(0xa855f7, 0, this.quality === 'high' ? 14 : 0, 1.9);
    impactLight.position.copy(impactPos).add(new THREE.Vector3(0, 1.6, 0));
    root.add(spearLight, impactLight);

    // 7. Rising Embers & Obsidian Sparks
    const emberCount = this.quality === 'high' ? 96 : this.quality === 'medium' ? 56 : 26;
    const emberMat = new THREE.MeshBasicMaterial({
      map: this.violetCrimsonGlowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const emberMesh = new THREE.InstancedMesh(this.sharedEmberGeo, emberMat, emberCount);
    emberMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    emberMesh.frustumCulled = false;
    emberMesh.renderOrder = 18;
    root.add(emberMesh);

    const emberSeeds = new Float32Array(emberCount * 4);
    for (let i = 0; i < emberCount; i++) {
      emberSeeds[i * 4 + 0] = Math.random() * Math.PI * 2;
      emberSeeds[i * 4 + 1] = 0.4 + Math.random() * 4.8;
      emberSeeds[i * 4 + 2] = 0.8 + Math.random() * 1.1;
      emberSeeds[i * 4 + 3] = Math.random();
    }

    const cast: ActiveSpearCast = {
      options,
      casterOrigin,
      impactPos,
      smoothedTarget: impactPos.clone(),
      launchStart: new THREE.Vector3(casterOrigin.x, groundY + 3.15, casterOrigin.z),
      launchCtrl: casterOrigin.clone().lerp(impactPos, 0.5).add(new THREE.Vector3(0, 3.6, 0)),
      launchEnd: impactPos.clone().add(new THREE.Vector3(0, 0.35, 0)),
      launchLocked: false,
      groundY,
      aimYaw,
      forward,
      elapsed: 0,
      flags: {
        sealAudio: false,
        manifestAudio: false,
        throwAudio: false,
        pierceHit: false,
        impactHit: false,
        emberAudio: false,
      },
      root,
      sealGroup,
      sealCoreDisc,
      sealRuneOuter,
      sealRuneInner,
      sealTorusRim,
      sealSpriteRig,
      spearGroup,
      spearShaderMats,
      spearStdMats,
      spearHaloRings,
      spearAuraFinMat,
      wakeRibbonMesh,
      wakeRibbonGeo,
      wakeRibbonMat,
      wakeHistory,
      casterOrbAura,
      impactRoot,
      craterFloorGlow,
      craterRuneFissure,
      craterSpriteEcho,
      craterSpriteMat,
      impactSpriteRig,
      impactDome,
      firePillarOuter,
      firePillarInner,
      impactShockOuter,
      impactShockInner,
      bolts,
      boltMats,
      spearLight,
      impactLight,
      emberMesh,
      emberCount,
      emberSeeds,
      motionState: {
        phase: 'summon_seal',
        levitateY: 0,
        aimYaw,
        isIFrame: true,
      },
    };

    this.activeCasts.push(cast);
  }

  public update(rawDt: number, camera?: THREE.Camera): void {
    if (this.activeCasts.length === 0) return;
    const dt = Math.min(0.05, Math.max(0, rawDt));
    if (camera) camera.getWorldPosition(_camPos);

    for (let i = this.activeCasts.length - 1; i >= 0; i--) {
      const cast = this.activeCasts[i];
      cast.elapsed += dt;
      const t = cast.elapsed;

      if (t >= MAGE_LV40_DURATION) {
        cast.motionState.phase = 'embers_fade';
        cast.motionState.levitateY = 0;
        cast.motionState.isIFrame = false;
        cast.options.onMotion?.(cast.motionState);
        cast.options.onComplete?.();
        this.cleanupCast(cast);
        this.activeCasts.splice(i, 1);
        continue;
      }

      if (cast.options.caster) {
        const live = resolveVecOrPos(cast.options.caster, cast.casterOrigin);
        if (cast.options.getGroundY) {
          cast.groundY = cast.options.getGroundY(live.x, live.z, cast.groundY + 1.5);
        }
        cast.casterOrigin.set(live.x, cast.groundY, live.z);
      }

      // Smooth damped tracking toward live target before launch lock at t = 1.60s
      if (!cast.launchLocked && t < 1.60 && cast.options.trackedTarget && cast.options.trackedTarget.state !== 'dead') {
        const tx = cast.options.trackedTarget.position.x;
        const tz = cast.options.trackedTarget.position.z;
        const tGroundY = cast.options.getGroundY
          ? cast.options.getGroundY(tx, tz, cast.options.trackedTarget.position.y + 1.5)
          : cast.impactPos.y;
        cast.impactPos.set(tx, tGroundY, tz);
      }
      if (!cast.launchLocked) {
        const followRate = 1 - Math.exp(-10.5 * dt);
        cast.smoothedTarget.lerp(cast.impactPos, followRate);
        cast.impactRoot.position.copy(cast.smoothedTarget);
        cast.impactLight.position.copy(cast.smoothedTarget).add(new THREE.Vector3(0, 1.6, 0));

        const dx = cast.smoothedTarget.x - cast.casterOrigin.x;
        const dz = cast.smoothedTarget.z - cast.casterOrigin.z;
        if (dx * dx + dz * dz > 0.16) {
          const desiredYaw = Math.atan2(dx, dz);
          cast.aimYaw = dampAngle(cast.aimYaw, desiredYaw, 11.0, dt);
          cast.forward.set(Math.sin(cast.aimYaw), 0, Math.cos(cast.aimYaw)).normalize();
        }
      }

      const riseW = smoothstep01(0.05, 0.72, t);
      const landW = 1 - smoothstep01(3.12, 3.92, t);
      const levY = riseW * landW * 1.18 + (t > 0.7 && t < 3.2 ? Math.sin(t * 1.8) * 0.015 : 0);

      let phase: MageLv40BeatKind = 'summon_seal';
      if (t >= 3.20) phase = 'embers_fade';
      else if (t >= 2.40) phase = 'impact_burst';
      else if (t >= 1.60) phase = 'spear_throw';
      else if (t >= 0.80) phase = 'spear_manifest';

      cast.motionState.phase = phase;
      cast.motionState.levitateY = Math.max(0, levY);
      cast.motionState.aimYaw = cast.aimYaw;
      cast.motionState.isIFrame = t >= 0.15 && t <= 2.95;
      cast.options.onMotion?.(cast.motionState);

      const overheadPos = _pos.set(
        cast.casterOrigin.x - cast.forward.x * 0.25,
        cast.groundY + levY + 3.15,
        cast.casterOrigin.z - cast.forward.z * 0.25,
      );
      _chestTarget.set(cast.smoothedTarget.x, cast.smoothedTarget.y + 0.85, cast.smoothedTarget.z);
      _dir.subVectors(_chestTarget, overheadPos);
      if (_dir.lengthSq() < 0.001) _dir.copy(cast.forward);
      _dir.normalize();

      // Lock curved Bezier flight path cleanly at t = 1.60s
      if (!cast.launchLocked && t >= 1.60) {
        cast.launchLocked = true;
        cast.impactPos.copy(cast.smoothedTarget);
        cast.launchStart.copy(overheadPos);
        cast.launchEnd.set(cast.impactPos.x, cast.impactPos.y + 0.24, cast.impactPos.z);
        cast.launchCtrl
          .copy(cast.launchStart)
          .lerp(cast.launchEnd, 0.44);
        cast.launchCtrl.y += 1.45; // Graceful shallow dive arc into target
        for (let w = 0; w <= WAKE_RIBBON_SEGS; w++) {
          cast.wakeHistory[w].copy(cast.launchStart);
        }
      }

      if (!cast.flags.sealAudio && t >= 0.05) {
        cast.flags.sealAudio = true;
        cast.options.onAudioBeat?.('summon_seal');
      }
      if (!cast.flags.manifestAudio && t >= 0.82) {
        cast.flags.manifestAudio = true;
        cast.options.onAudioBeat?.('spear_manifest');
      }
      if (!cast.flags.throwAudio && t >= 1.60) {
        cast.flags.throwAudio = true;
        cast.options.onAudioBeat?.('spear_throw');
        cast.options.onCameraShake?.(0.08);
      }
      if (!cast.flags.pierceHit && t >= 1.98) {
        cast.flags.pierceHit = true;
        const midLine = cast.launchStart.clone().lerp(cast.launchEnd, 0.52);
        midLine.y = cast.options.getGroundY ? cast.options.getGroundY(midLine.x, midLine.z, midLine.y) : cast.impactPos.y;
        cast.options.onHit?.({
          kind: 'line_pierce',
          origin: cast.casterOrigin.clone(),
          center: midLine,
          direction: cast.forward.clone(),
          radius: 2.8,
          damageMultiplier: 1.8,
          knockdown: false,
          burnSec: 0,
          isCritical: false,
        });
      }
      if (!cast.flags.impactHit && t >= 2.40) {
        cast.flags.impactHit = true;
        cast.options.onAudioBeat?.('impact_burst');
        cast.options.onCameraShake?.(0.16);
        cast.options.onHit?.({
          kind: 'spear_impact_burst',
          origin: cast.casterOrigin.clone(),
          center: cast.impactPos.clone(),
          direction: cast.forward.clone(),
          radius: 6.4,
          damageMultiplier: 4.2,
          knockdown: true,
          burnSec: 3.0,
          isCritical: true,
        });
      }
      if (!cast.flags.emberAudio && t >= 3.22) {
        cast.flags.emberAudio = true;
        cast.options.onAudioBeat?.('embers_fade');
      }

      // 1. 3D Layered Summoning Seal behind spear tail, counter-rotating & contracting after launch
      const sealIn = smoothstep01(0.02, 0.44, t);
      const sealCloseU = t >= 1.60 ? THREE.MathUtils.clamp((t - 1.60) / 0.36, 0, 1) : 0;
      const sealOut = 1 - sealCloseU * sealCloseU;
      const sealOp = sealIn * sealOut;
      cast.sealGroup.visible = sealOp > 0.005;
      if (cast.sealGroup.visible) {
        const sealAnchor = cast.launchLocked ? cast.launchStart : overheadPos;
        const sealBack = _from.copy(sealAnchor).addScaledVector(_dir, -2.1);
        cast.sealGroup.position.copy(sealBack);
        cast.sealGroup.lookAt(_chestTarget);
        cast.sealRuneOuter.rotation.z = t * (1.35 + sealCloseU * 3.0);
        cast.sealRuneInner.rotation.z = -t * (1.95 + sealCloseU * 4.0);
        const sealScale =
          (0.42 + easeOutCubic(THREE.MathUtils.clamp(t / 0.72, 0, 1)) * 0.74) *
          (1 - sealCloseU * 0.68) *
          (1 + 0.03 * Math.sin(t * 9.5));
        cast.sealGroup.scale.setScalar(sealScale);
        (cast.sealCoreDisc.material as THREE.MeshBasicMaterial).opacity = sealOp * 0.56;
        (cast.sealRuneOuter.material as THREE.MeshBasicMaterial).opacity = sealOp * (0.64 + 0.14 * Math.sin(t * 10.0));
        (cast.sealRuneInner.material as THREE.MeshBasicMaterial).opacity = sealOp * (0.68 + 0.14 * Math.cos(t * 11.0));
        (cast.sealTorusRim.material as THREE.ShaderMaterial).uniforms.uOpacity.value = sealOp * 0.70;
        (cast.sealTorusRim.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

        // Project 6003.png Summon & Spear Manifest volumetric 3D layers (Frames 0..31)
        const sealFrame = t < 0.80 ? (t / 0.80) * 15.0 : 16.0 + THREE.MathUtils.clamp((t - 0.80) / 0.80, 0, 1) * 15.0;
        cast.sealSpriteRig.group.position.copy(sealAnchor);
        updateVolumetricSpriteRig(
          cast.sealSpriteRig,
          sealFrame,
          0,
          31,
          sealOp * 0.76,
          0.74 + easeOutCubic(THREE.MathUtils.clamp(t / 0.80, 0, 1)) * 0.24,
          t,
          camera,
          camera ? _camPos : undefined,
        );
      } else {
        cast.sealSpriteRig.group.visible = false;
      }

      // 2. SINGLE Composite 3D Spear of Satan + Smooth Curved Flight & Slerp Aiming
      const spearIn = smoothstep01(0.76, 1.18, t);
      const spearFlightU = t >= 1.60 ? THREE.MathUtils.clamp((t - 1.60) / 0.78, 0, 1) : 0;
      const spearOut = 1 - smoothstep01(2.36, 2.48, t);
      const spearOp = spearIn * spearOut;
      cast.spearGroup.visible = spearOp > 0.005;

      if (cast.spearGroup.visible) {
        if (cast.launchLocked) {
          const flyEase = spearFlightU * spearFlightU * (0.34 + 0.66 * spearFlightU);
          evalQuadraticBezier(cast.launchStart, cast.launchCtrl, cast.launchEnd, flyEase, _spearPos);
          const nextEase = Math.min(1, flyEase + 0.035);
          evalQuadraticBezier(cast.launchStart, cast.launchCtrl, cast.launchEnd, nextEase, _nextPos);
          _tangent.subVectors(_nextPos, _spearPos);
          if (_tangent.lengthSq() < 1e-5) _tangent.subVectors(cast.launchEnd, cast.launchStart);
          _tangent.normalize();
          _dir.copy(_tangent);
        } else {
          // Smooth emerge from seal + coiled pullback anticipation right before throw
          const emergeOffset = -1.25 * (1 - easeOutCubic(THREE.MathUtils.clamp((t - 0.76) / 0.56, 0, 1)));
          const pullback =
            t >= 1.44 && t < 1.60 ? Math.sin(((t - 1.44) / 0.16) * Math.PI * 0.5) * -0.58 : 0;
          _spearPos.copy(overheadPos).addScaledVector(_dir, emergeOffset + pullback);
        }

        cast.spearGroup.position.copy(_spearPos);
        _targetQuat.setFromUnitVectors(_zFwd, _dir);
        if (cast.launchLocked) {
          cast.spearGroup.quaternion.slerp(_targetQuat, 1 - Math.exp(-26 * dt));
        } else {
          cast.spearGroup.quaternion.slerp(_targetQuat, 1 - Math.exp(-12 * dt));
        }
        // Helical barrel spin around the spear's longitudinal axis
        cast.spearGroup.rotateZ(t * (cast.launchLocked ? 8.5 : 1.8));

        const spearScale =
          (0.84 + 0.28 * easeOutCubic(spearIn)) *
          (1 + spearFlightU * 0.10) *
          (1 + 0.025 * Math.sin(t * 12.0));
        cast.spearGroup.scale.setScalar(spearScale);

        for (let r = 0; r < cast.spearHaloRings.length; r++) {
          cast.spearHaloRings[r].rotation.z = t * (r % 2 === 0 ? 4.2 : -4.2);
          cast.spearHaloRings[r].rotation.x = Math.sin(t * 3.5 + r) * 0.25;
        }

        for (const m of cast.spearShaderMats) {
          if (m.uniforms.uOpacity) m.uniforms.uOpacity.value = spearOp * 0.84;
          if (m.uniforms.uTime) m.uniforms.uTime.value = t;
          if (m.uniforms.uScrollY) m.uniforms.uScrollY.value = -t * 2.8;
        }
        for (const sm of cast.spearStdMats) {
          sm.opacity = spearOp * 0.96;
        }

        // Crossed 3D flame fins wrapping the sculpted spear with 6003.png Frames 16..46
        const spearArtFrame =
          t < 1.60
            ? 16.0 + THREE.MathUtils.clamp((t - 0.76) / 0.84, 0, 1) * 15.0
            : 32.0 + spearFlightU * 14.0;
        const sfA = Math.min(46, Math.floor(spearArtFrame));
        const sfB = Math.min(46, sfA + 1);
        cast.spearAuraFinMat.uniforms.uFrameA.value = sfA;
        cast.spearAuraFinMat.uniforms.uFrameB.value = sfB;
        cast.spearAuraFinMat.uniforms.uBlend.value = spearArtFrame - Math.floor(spearArtFrame);
        cast.spearAuraFinMat.uniforms.uOpacity.value = spearOp * 0.68;
        cast.spearAuraFinMat.uniforms.uTime.value = t;
      }

      // Curved 3D Flight Wake Ribbon trailing behind the thrown spear
      const wakeOp = spearFlightU > 0.01 ? Math.sin(Math.min(1, spearFlightU) * Math.PI) * spearOut : 0;
      cast.wakeRibbonMesh.visible = wakeOp > 0.008;
      if (cast.wakeRibbonMesh.visible) {
        const tailPos = _from.copy(_spearPos).addScaledVector(_dir, -1.8);
        for (let w = 0; w < WAKE_RIBBON_SEGS; w++) {
          cast.wakeHistory[w].copy(cast.wakeHistory[w + 1]);
        }
        cast.wakeHistory[WAKE_RIBBON_SEGS].copy(tailPos);
        updateDynamicCurveRibbon(cast.wakeRibbonGeo, cast.wakeHistory, 0.56, 0.08);
        cast.wakeRibbonMat.uniforms.uOpacity.value = wakeOp * 0.72;
        cast.wakeRibbonMat.uniforms.uTime.value = t;
      }

      // 3. Caster Orb World Glow
      const haloOp = smoothstep01(0.05, 0.45, t) * (1 - smoothstep01(3.10, 3.88, t));
      if (cast.options.getOrbWorldPos) {
        cast.options.getOrbWorldPos(_pos);
        cast.casterOrbAura.position.copy(_pos);
      } else {
        cast.casterOrbAura.position.set(cast.casterOrigin.x, cast.groundY + levY + 1.25, cast.casterOrigin.z);
      }
      if (camera) cast.casterOrbAura.lookAt(_camPos);
      cast.casterOrbAura.scale.setScalar(1.25 + Math.sin(t * 10.0) * 0.14);
      (cast.casterOrbAura.material as THREE.MeshBasicMaterial).opacity = haloOp * 0.56;

      // 4. 3D Impact Detonation, Volcanic Pillar & Crater
      const impProg = t >= 2.38 ? THREE.MathUtils.clamp((t - 2.38) / 1.58, 0, 1) : 0;
      const impIn = smoothstep01(2.38, 2.48, t);
      const impFade = 1 - smoothstep01(3.15, 3.96, t);
      const impOp = impIn * impFade;
      cast.impactRoot.visible = impOp > 0.005;
      if (cast.impactRoot.visible) {
        const craterScale = (4.8 + easeOutCubic(Math.min(1, impProg * 2.2)) * 4.4) * (1 + 0.03 * Math.sin(t * 8.0));
        cast.craterFloorGlow.scale.setScalar(craterScale * 1.15);
        cast.craterRuneFissure.scale.setScalar(craterScale);
        (cast.craterFloorGlow.material as THREE.MeshBasicMaterial).opacity = impOp * 0.62;
        (cast.craterRuneFissure.material as THREE.MeshBasicMaterial).opacity = impOp * 0.68;

        const domeFade = 1 - smoothstep01(2.58, 3.28, t);
        cast.impactDome.visible = domeFade > 0.006;
        if (cast.impactDome.visible) {
          cast.impactDome.scale.setScalar(0.6 + easeOutCubic(Math.min(1, impProg * 2.6)) * 4.8);
          (cast.impactDome.material as THREE.ShaderMaterial).uniforms.uOpacity.value = impIn * domeFade * 0.72;
          (cast.impactDome.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
        }

        const pillarFade = 1 - smoothstep01(2.75, 3.60, t);
        const pillarH = (5.0 + easeOutCubic(Math.min(1, impProg * 3.0)) * 3.5) * (1 + 0.06 * Math.sin(t * 14.0));
        cast.firePillarOuter.scale.set(2.2, pillarH, 2.2);
        cast.firePillarOuter.rotation.y = t * 2.2;
        (cast.firePillarOuter.material as THREE.ShaderMaterial).uniforms.uOpacity.value = impIn * pillarFade * 0.56;
        (cast.firePillarOuter.material as THREE.ShaderMaterial).uniforms.uScrollY.value = -t * 1.85;

        cast.firePillarInner.scale.set(1.3, pillarH * 1.12, 1.3);
        cast.firePillarInner.rotation.y = -t * 3.1;
        (cast.firePillarInner.material as THREE.ShaderMaterial).uniforms.uOpacity.value = impIn * pillarFade * 0.68;
        (cast.firePillarInner.material as THREE.ShaderMaterial).uniforms.uScrollY.value = -t * 2.65;

        const sw1 = easeOutCubic(THREE.MathUtils.clamp((t - 2.38) / 0.95, 0, 1));
        cast.impactShockOuter.scale.setScalar(0.8 + sw1 * 6.8);
        (cast.impactShockOuter.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
          impIn * (1 - smoothstep01(2.65, 3.45, t)) * 0.76;
        (cast.impactShockOuter.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

        const sw2 = easeOutCubic(THREE.MathUtils.clamp((t - 2.52) / 0.95, 0, 1));
        cast.impactShockInner.scale.setScalar(0.6 + sw2 * 5.4);
        (cast.impactShockInner.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
          smoothstep01(2.52, 2.62, t) * (1 - smoothstep01(2.85, 3.65, t)) * 0.64;
        (cast.impactShockInner.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

        // Impact 6003.png multi-depth 3D burst shell + ground crater resonance (Frames 48..79)
        const impFrame = 48.0 + THREE.MathUtils.clamp((t - 2.38) / 1.60, 0, 1) * 31.0;
        const impSpriteOp = impOp * 0.86;
        updateVolumetricSpriteRig(
          cast.impactSpriteRig,
          impFrame,
          48,
          79,
          impSpriteOp,
          0.90 + easeOutCubic(Math.min(1, impProg * 2.2)) * 0.26,
          t,
          camera,
          camera ? _camPos : undefined,
        );
        const cfA = Math.min(79, Math.floor(impFrame));
        const cfB = Math.min(79, cfA + 1);
        cast.craterSpriteEcho.scale.set(craterScale * 0.92 * MAGE_CELL_ASPECT * 0.68, 1.0, craterScale * 0.92 * 0.68);
        cast.craterSpriteEcho.rotation.y = t * 0.55;
        cast.craterSpriteMat.uniforms.uFrameA.value = cfA;
        cast.craterSpriteMat.uniforms.uFrameB.value = cfB;
        cast.craterSpriteMat.uniforms.uBlend.value = impFrame - Math.floor(impFrame);
        cast.craterSpriteMat.uniforms.uOpacity.value = impOp * 0.54;
        cast.craterSpriteMat.uniforms.uTime.value = t;
      } else {
        cast.impactSpriteRig.group.visible = false;
      }

      // 5. 10 Volumetric 3D Cross-Ribbon Branched Lightning Bolts
      const chargeBoltAlpha =
        t >= 0.84 && t <= 1.88 ? smoothstep01(0.84, 1.06, t) * (1 - smoothstep01(1.68, 1.88, t)) * 0.66 : 0;
      const impBoltAlpha =
        t >= 2.38 && t <= 3.38 ? smoothstep01(2.38, 2.46, t) * (1 - smoothstep01(2.82, 3.38, t)) * 0.80 : 0;
      const boltAlpha = Math.max(chargeBoltAlpha, impBoltAlpha);
      const boltStep = Math.floor(t * 24);

      for (let b = 0; b < cast.bolts.length; b++) {
        const mesh = cast.bolts[b];
        mesh.visible = boltAlpha > 0.01;
        if (!mesh.visible) continue;

        const ang = (b / cast.bolts.length) * Math.PI * 2 + (boltStep % 5) * 0.22;
        if (t < 2.2) {
          _from.copy(_spearPos).addScaledVector(_dir, -1.8 + (b % 3) * 0.5);
          _to.copy(_spearPos).addScaledVector(_dir, 2.15 - (b % 2) * 0.45);
          _to.x += Math.cos(ang) * 0.55;
          _to.y += Math.sin(ang) * 0.55;
          _to.z += Math.sin(ang + 1.2) * 0.4;
        } else {
          const r = 3.2 + ((b * 5 + boltStep) % 4) * 0.72;
          _from.set(cast.impactPos.x, cast.impactPos.y + 0.4, cast.impactPos.z);
          _to.set(
            cast.impactPos.x + Math.cos(ang) * r,
            cast.impactPos.y + 0.6 + ((b + boltStep) % 4) * 1.15,
            cast.impactPos.z + Math.sin(ang) * r,
          );
        }
        populateVolumetricBoltGeo(
          mesh.geometry,
          _from,
          _to,
          BOLT_SEGS,
          0.34,
          0.062,
          2,
          boltStep * 0.41 + b * 1.3,
        );
        cast.boltMats[b].uniforms.uOpacity.value = boltAlpha * (0.70 + 0.22 * Math.sin(t * 28.0 + b));
      }

      // 6. Scene Lighting
      if (this.quality !== 'low') {
        cast.spearLight.position.copy(cast.spearGroup.visible ? _spearPos : overheadPos);
        cast.spearLight.intensity = spearOp * 1.9 + haloOp * 0.8;
        cast.impactLight.intensity = impOp * 2.4;
      } else {
        cast.spearLight.intensity = 0;
        cast.impactLight.intensity = 0;
      }

      // 7. Rising Crater Embers
      const emberAlpha = smoothstep01(0.20, 0.60, t) * (1 - smoothstep01(3.40, 3.96, t));
      (cast.emberMesh.material as THREE.MeshBasicMaterial).opacity = emberAlpha * 0.68;
      for (let e = 0; e < cast.emberCount; e++) {
        const a0 = cast.emberSeeds[e * 4 + 0];
        const r0 = cast.emberSeeds[e * 4 + 1];
        const spd = cast.emberSeeds[e * 4 + 2];
        const ph = cast.emberSeeds[e * 4 + 3];

        const baseAnchor = t >= 2.38 ? cast.impactPos : cast.casterOrigin;
        const baseFloorY = t >= 2.38 ? cast.impactPos.y : cast.groundY;
        const localT = t >= 2.38 ? t - 2.38 : t;
        const ang = a0 + localT * 1.25 * spd;
        const er = t >= 2.38 ? r0 * (0.5 + 0.6 * easeOutCubic(Math.min(1, localT * 1.1))) : 0.8 + r0 * 0.42;
        const ey = baseFloorY + 0.15 + ((ph + localT * 0.65 * spd) % 1) * (t >= 2.38 ? 5.2 : 3.2);

        _pos.set(baseAnchor.x + Math.cos(ang) * er, ey, baseAnchor.z + Math.sin(ang) * er);
        if (camera) {
          _dir.copy(_camPos).sub(_pos).normalize();
          _quat.setFromUnitVectors(_zFwd, _dir);
        } else {
          _quat.identity();
        }
        const sc = 0.50 + 0.58 * ph;
        _scale.set(sc, sc, sc);
        _mat4.compose(_pos, _quat, _scale);
        cast.emberMesh.setMatrixAt(e, _mat4);
      }
      cast.emberMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private cleanupCast(cast: ActiveSpearCast): void {
    this.scene.remove(cast.root);
    cast.spearLight.dispose();
    cast.impactLight.dispose();
    (cast.sealCoreDisc.material as THREE.Material).dispose();
    (cast.sealRuneOuter.material as THREE.Material).dispose();
    (cast.sealRuneInner.material as THREE.Material).dispose();
    disposeVolumetricSpriteRig(cast.sealSpriteRig);
    for (const m of cast.spearShaderMats) m.dispose();
    for (const sm of cast.spearStdMats) sm.dispose();
    cast.spearAuraFinMat.dispose();
    cast.wakeRibbonGeo.dispose();
    cast.wakeRibbonMat.dispose();
    (cast.casterOrbAura.material as THREE.Material).dispose();
    (cast.craterFloorGlow.material as THREE.Material).dispose();
    (cast.craterRuneFissure.material as THREE.Material).dispose();
    cast.craterSpriteMat.dispose();
    disposeVolumetricSpriteRig(cast.impactSpriteRig);
    (cast.impactDome.material as THREE.Material).dispose();
    (cast.firePillarOuter.material as THREE.Material).dispose();
    (cast.firePillarInner.material as THREE.Material).dispose();
    (cast.impactShockOuter.material as THREE.Material).dispose();
    (cast.impactShockInner.material as THREE.Material).dispose();
    for (let i = 0; i < cast.bolts.length; i++) {
      cast.bolts[i].geometry.dispose();
      cast.boltMats[i].dispose();
    }
    (cast.emberMesh.material as THREE.Material).dispose();
    cast.emberMesh.dispose();
  }

  public dispose(): void {
    for (const c of this.activeCasts) this.cleanupCast(c);
    this.activeCasts.length = 0;
    this.softShadowTex.dispose();
    this.violetCrimsonGlowTex.dispose();
    this.demonicSealTex.dispose();
    this.pentagramSealTex.dispose();
    this.craterFissureTex.dispose();
    this.darkFlameTex.dispose();
    this.sharedQuadGeo.dispose();
    this.sharedShellGeo.dispose();
    this.sharedGroundShellGeo.dispose();
    this.sharedGroundGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sharedSphereGeo.dispose();
    this.sharedPillarGeo.dispose();
    this.sharedEmberGeo.dispose();
    this.spearHeadGeo.dispose();
    this.spearBladeCrossGeo.dispose();
    this.spearWingFinGeo.dispose();
    this.spearShaftGeo.dispose();
    this.spearGuardTorusGeo.dispose();
    this.spearPommelGeo.dispose();
    this.spearSheathGeo.dispose();
    this.spearHaloTorusGeo.dispose();
  }
}
