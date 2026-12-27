import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';
import {
  KNIGHT_LV40_SHEET_META,
  KNIGHT_VFX_PALETTE,
  type KnightDebrisSystem,
  type KnightVfxQuality,
  type VolumetricArtCross,
  alignObjectToYaw,
  createDynamicRibbonGeo,
  createKnightCraterDecalTexture,
  createKnightDebrisSystem,
  createKnightLightPillarMat,
  createKnightSheetShaderMat,
  createKnightSoftGlowPoolMat,
  createKnightSpriteQuadGeo,
  createSoftRibbonMat,
  createSoftTorusEnergyMat,
  createVolumetricArtCross,
  createVolumetricBoltGeo,
  createVolumetricBoltMat,
  dampAngle,
  disposeKnightDebrisSystem,
  easeOutCubic,
  ensureKnightSheetLoaded,
  findNearestTargetInRadius,
  loadKnightSpriteSheetTexture,
  populateVolumetricBoltGeo,
  readHandLocalSafe,
  resolveVecOrPos,
  setKnightSheetFrame,
  smoothstep01,
  triggerKnightDebrisBurst,
  updateDynamicCurveRibbon,
  updateKnightDebrisSystem,
} from './knightVfxShared';

export const KNIGHT_LV40_SHEET_URL = '/assets/aistudio/1798027549141_d6b04254.webp';

export const KNIGHT_LV40_DURATION = 2.85;
const CLASH_SEGS = 12;
const SKY_BOLTS = 4;
const RADIAL_BOLTS = 8;
const BOLT_SEGS = 12;
const SPARK_COUNT = 56;
const MAX_DEBRIS = 44;
const LV40_MAX_TARGET_RADIUS = 5.0;

export type KnightLv40BeatKind =
  | 'throw_blade'
  | 'clash_launch'
  | 'thunder_strike'
  | 'giant_embed'
  | 'recover';

export interface KnightLv40HitEvent {
  kind: 'thrown_blade_hit' | 'left_clash_launch' | 'thunder_strike' | 'giant_sword_embed';
  center: THREE.Vector3;
  direction: THREE.Vector3;
  radius: number;
  damageMultiplier: number;
  knockdown: boolean;
  stunSec: number;
  isCritical: boolean;
}

export interface KnightLv40MotionState {
  phase: KnightLv40BeatKind;
  liftY: number;
  aimYaw: number;
  isIFrame: boolean;
}

export interface PlayKnightLv40Options {
  caster: THREE.Vector3 | { position: THREE.Vector3 };
  target?: THREE.Vector3 | { position: THREE.Vector3; state?: string } | null;
  targetArea?: THREE.Vector3;
  trackedTarget?: { position: THREE.Vector3; state?: string } | null;
  aimYaw?: number;
  groundY?: number;
  getGroundY?: (x: number, z: number, refY?: number) => number;
  getLeftHandWorldPos?: (out: THREE.Vector3) => void;
  getRightHandWorldPos?: (out: THREE.Vector3) => void;
  onRightSwordHidden?: (hidden: boolean) => void;
  onMotion?: (state: KnightLv40MotionState) => void;
  onHit?: (event: KnightLv40HitEvent) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: KnightLv40BeatKind) => void;
  onComplete?: () => void;
}

interface ActiveLv40Cast {
  options: PlayKnightLv40Options;
  casterOrigin: THREE.Vector3;
  targetGround: THREE.Vector3;
  groundY: number;
  targetGroundY: number;
  aimYaw: number;
  forward: THREE.Vector3;
  clashYaw: number;
  clashForward: THREE.Vector3;
  elapsed: number;
  swordHidden: boolean;
  flags: {
    throwAudio: boolean;
    throwHit: boolean;
    clashAudio: boolean;
    clashLock: boolean;
    clashHit: boolean;
    thunderAudio: boolean;
    thunderHit: boolean;
    embedHit: boolean;
    recoverAudio: boolean;
  };
  root: THREE.Group;
  // 3D volumetric crossed-plane artwork strictly aligned to Knight yaw & target direction
  heroFxArt: VolumetricArtCross;
  heroFxMat: THREE.ShaderMaterial;
  stormCloudArt: VolumetricArtCross;
  stormCloudMat: THREE.ShaderMaterial;
  embedArt: VolumetricArtCross;
  embedMat: THREE.ShaderMaterial;
  runeFlatCard: THREE.Mesh;
  runeFlatMat: THREE.ShaderMaterial;
  // True 3D hand-anchored rings, clash arc, sky pillar, jagged lightning bolts, crater & rocks
  chargeRingA: THREE.Mesh;
  chargeRingAMat: THREE.ShaderMaterial;
  chargeRingB: THREE.Mesh;
  chargeRingBMat: THREE.ShaderMaterial;
  clashRibbon: THREE.Mesh;
  clashRibbonGeo: THREE.BufferGeometry;
  clashRibbonMat: THREE.ShaderMaterial;
  clashPts: THREE.Vector3[];
  skyPillar: THREE.Mesh;
  skyPillarMat: THREE.ShaderMaterial;
  skyBolts: THREE.Mesh[];
  skyBoltGeos: THREE.BufferGeometry[];
  skyBoltMats: THREE.ShaderMaterial[];
  radialBolts: THREE.Mesh[];
  radialBoltGeos: THREE.BufferGeometry[];
  radialBoltMats: THREE.ShaderMaterial[];
  craterDecal: THREE.Mesh;
  craterDecalMat: THREE.MeshBasicMaterial;
  debris: KnightDebrisSystem;
  groundGlow: THREE.Mesh;
  groundGlowMat: THREE.ShaderMaterial;
  targetGlow: THREE.Mesh;
  targetGlowMat: THREE.ShaderMaterial;
  sparks: THREE.Points;
  sparkGeo: THREE.BufferGeometry;
  sparkMat: THREE.PointsMaterial;
  sparkBasePos: Float32Array;
  sparkPhase: Float32Array;
  pointLight: PooledVfxLight;
  motionState: KnightLv40MotionState;
}

const _tmpVec = new THREE.Vector3();
const _tmpWorld = new THREE.Vector3();
const _handL = new THREE.Vector3();
const _handR = new THREE.Vector3();
const _handMid = new THREE.Vector3();
const _fallbackL = new THREE.Vector3(0.45, 1.32, 0.55);
const _fallbackR = new THREE.Vector3(-0.48, 1.35, 0.65);
const _boltStart = new THREE.Vector3();
const _boltEnd = new THREE.Vector3();

/**
 * Knight Lv.40 Thrown Blade & Thunder Slam — TRUE 3D Directional Artwork Hybrid:
 * - Mounted on intersecting 3D planes locked strictly to the Knight's actual facing & target vector.
 * - Concentric golden halos spin RIGHT around the Knight's live RIGHT HAND during charge.
 * - Cyan left-blade clash arc launches right through the midpoint between live LEFT & RIGHT hands.
 * - Feathered painted storm cloud dome floats overhead at the target crater with 3D sky pillar & jagged bolts.
 * - Colossal embedded painted golden greatsword (f57..f64) plunges straight into scorched crater with 3D rocks!
 */
export class KnightLv40ThrownSwordVfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: KnightVfxQuality;
  private readonly casts: ActiveLv40Cast[] = [];
  private readonly sheetTex: THREE.Texture;
  private readonly craterTex: THREE.CanvasTexture;

  private readonly sharedFloorGeo: THREE.PlaneGeometry;
  private readonly sharedHeroFxGeo: THREE.PlaneGeometry;
  private readonly sharedCloudGeo: THREE.PlaneGeometry;
  private readonly sharedEmbedGeo: THREE.PlaneGeometry;
  private readonly sharedFlatRuneGeo: THREE.PlaneGeometry;
  private readonly sharedRingGeo: THREE.TorusGeometry;
  private readonly sharedSkyPillarGeo: THREE.CylinderGeometry;
  private readonly sharedRockGeo: THREE.DodecahedronGeometry;

  constructor(scene: THREE.Scene, quality: KnightVfxQuality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.sheetTex = loadKnightSpriteSheetTexture(KNIGHT_LV40_SHEET_URL);
    this.craterTex = createKnightCraterDecalTexture('rgba(251, 191, 36, 0.92)');

    const asp = KNIGHT_LV40_SHEET_META.aspect;
    this.sharedFloorGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedFloorGeo.rotateX(-Math.PI / 2);

    this.sharedHeroFxGeo = createKnightSpriteQuadGeo(5.2 * asp, 5.2, true);
    this.sharedCloudGeo = createKnightSpriteQuadGeo(7.6, 2.4, false);
    this.sharedEmbedGeo = createKnightSpriteQuadGeo(5.6 * asp, 5.6, true);
    this.sharedFlatRuneGeo = new THREE.PlaneGeometry(6.0, 6.0);
    this.sharedFlatRuneGeo.rotateX(-Math.PI / 2);

    this.sharedRingGeo = new THREE.TorusGeometry(0.95, 0.075, 10, 44);
    this.sharedSkyPillarGeo = new THREE.CylinderGeometry(0.45, 1.0, 6.8, 20, 1, true);
    this.sharedRockGeo = new THREE.DodecahedronGeometry(0.2, 0);
  }

  public setQuality(q: KnightVfxQuality): void {
    this.quality = q;
  }

  public hasActiveVfx(): boolean {
    return this.casts.length > 0;
  }

  public playKnightSkill40(options: PlayKnightLv40Options): void {
    ensureKnightSheetLoaded(this.sheetTex);
    const casterOrigin = resolveVecOrPos(options.caster, new THREE.Vector3());
    const groundY = options.getGroundY
      ? options.getGroundY(casterOrigin.x, casterOrigin.z, casterOrigin.y)
      : options.groundY ?? casterOrigin.y;

    let aimYaw = options.aimYaw ?? 0;
    let targetGround = options.targetArea ? options.targetArea.clone() : null;
    if (!targetGround) {
      const explicitTarget =
        options.target && 'position' in options.target
          ? findNearestTargetInRadius(casterOrigin, LV40_MAX_TARGET_RADIUS, options.target)
          : options.trackedTarget
            ? findNearestTargetInRadius(casterOrigin, LV40_MAX_TARGET_RADIUS, options.trackedTarget)
            : null;
      if (explicitTarget) {
        targetGround = explicitTarget.position.clone();
      } else if (options.target && !('position' in options.target)) {
        targetGround = options.target.clone();
      } else {
        targetGround = casterOrigin
          .clone()
          .add(new THREE.Vector3(Math.sin(aimYaw) * 2.2, 0, Math.cos(aimYaw) * 2.2));
      }
    }

    const dx = targetGround.x - casterOrigin.x;
    const dz = targetGround.z - casterOrigin.z;
    const rawDist = Math.hypot(dx, dz);
    if (rawDist > LV40_MAX_TARGET_RADIUS) {
      const k = LV40_MAX_TARGET_RADIUS / rawDist;
      targetGround.x = casterOrigin.x + dx * k;
      targetGround.z = casterOrigin.z + dz * k;
    } else if (rawDist < 1.2) {
      targetGround.x = casterOrigin.x + Math.sin(aimYaw) * 2.1;
      targetGround.z = casterOrigin.z + Math.cos(aimYaw) * 2.1;
    }
    const targetGroundY = options.getGroundY
      ? options.getGroundY(targetGround.x, targetGround.z, groundY)
      : groundY;
    targetGround.y = targetGroundY;

    if (Math.hypot(targetGround.x - casterOrigin.x, targetGround.z - casterOrigin.z) > 0.08) {
      aimYaw = Math.atan2(targetGround.x - casterOrigin.x, targetGround.z - casterOrigin.z);
    }
    const forward = new THREE.Vector3(Math.sin(aimYaw), 0, Math.cos(aimYaw));

    const root = new THREE.Group();
    root.position.set(casterOrigin.x, groundY, casterOrigin.z);
    this.scene.add(root);

    // 1. Directional 3D crossed-plane hero artwork (f1..f9 gold charge, f11..f19 cyan clash, f27..f44 sky sword)
    const heroFxMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV40_SHEET_META, {
      additive: true,
      stripKnight: 1.0,
      maskCenter: [0.36, 0.36],
      maskRadii: [0.15, 0.28],
      maskStrength: 0.78,
      edgeFeather: 0.09,
      bottomFeather: 0.04,
      brightness: 1.18,
      contrast: 1.06,
    });
    const heroFxArt = createVolumetricArtCross(this.sharedHeroFxGeo, heroFxMat, [0, 0.62, -0.62], 14);
    heroFxArt.group.visible = false;
    root.add(heroFxArt.group);

    // 2. Feathered painted storm cloud dome overhead (oval top crop of f28..f42, 3D crossed planes)
    const stormCloudMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV40_SHEET_META, {
      additive: false,
      stripKnight: 0.0,
      cropUv: [0.02, 0.74, 0.98, 0.99],
      ovalFeather: 0.44,
      edgeFeather: 0.14,
      bottomFeather: 0.28,
      brightness: 1.04,
      contrast: 1.08,
    });
    const stormCloudArt = createVolumetricArtCross(this.sharedCloudGeo, stormCloudMat, [0, 0.8, -0.8], 12);
    stormCloudArt.group.visible = false;
    root.add(stormCloudArt.group);

    // 3. Pure painted colossal embedded golden greatsword + crater (f57..f64) in 3D crossed planes
    const embedMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV40_SHEET_META, {
      additive: false,
      stripKnight: 0.0,
      edgeFeather: 0.09,
      bottomFeather: 0.05,
      brightness: 1.12,
      contrast: 1.06,
    });
    const embedArt = createVolumetricArtCross(this.sharedEmbedGeo, embedMat, [0, 0.58, -0.58], 16);
    embedArt.group.visible = false;
    root.add(embedArt.group);

    // 4. Flat golden circular magic rune ring recovery (f65..f67)
    const runeFlatMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV40_SHEET_META, {
      additive: true,
      stripKnight: 0.45,
      cropUv: [0.06, 0.04, 0.94, 0.56],
      ovalFeather: 0.26,
      edgeFeather: 0.06,
      bottomFeather: 0.04,
      brightness: 1.24,
    });
    const runeFlatCard = new THREE.Mesh(this.sharedFlatRuneGeo, runeFlatMat);
    runeFlatCard.position.y = 0.06;
    runeFlatCard.visible = false;
    runeFlatCard.renderOrder = 5;
    root.add(runeFlatCard);

    // 5. Concentric 3D golden spinning halos anchored right on Knight's live RIGHT hand
    const chargeRingAMat = createSoftTorusEnergyMat(
      KNIGHT_VFX_PALETTE.goldBright,
      KNIGHT_VFX_PALETTE.goldCore,
      true,
    );
    const chargeRingA = new THREE.Mesh(this.sharedRingGeo, chargeRingAMat);
    chargeRingA.visible = false;
    chargeRingA.renderOrder = 15;
    root.add(chargeRingA);

    const chargeRingBMat = createSoftTorusEnergyMat(
      KNIGHT_VFX_PALETTE.goldMid,
      KNIGHT_VFX_PALETTE.amberWarm,
      true,
    );
    const chargeRingB = new THREE.Mesh(this.sharedRingGeo, chargeRingBMat);
    chargeRingB.visible = false;
    chargeRingB.renderOrder = 15;
    root.add(chargeRingB);

    // 6. Live cyan left-blade clash ribbon sweeping across midpoint of Knight's hands
    const clashRibbonGeo = createDynamicRibbonGeo(CLASH_SEGS);
    const clashRibbonMat = createSoftRibbonMat(
      KNIGHT_VFX_PALETTE.cyanDeep,
      KNIGHT_VFX_PALETTE.cyanBright,
      KNIGHT_VFX_PALETTE.iceWhite,
    );
    const clashRibbon = new THREE.Mesh(clashRibbonGeo, clashRibbonMat);
    clashRibbon.frustumCulled = false;
    clashRibbon.visible = false;
    clashRibbon.renderOrder = 17;
    root.add(clashRibbon);

    // 7. Volumetric 3D golden sky pillar + jagged sky & radial ground bolts
    const skyPillarMat = createKnightLightPillarMat(
      KNIGHT_VFX_PALETTE.goldBright,
      KNIGHT_VFX_PALETTE.goldCore,
    );
    const skyPillar = new THREE.Mesh(this.sharedSkyPillarGeo, skyPillarMat);
    skyPillar.visible = false;
    skyPillar.renderOrder = 14;
    root.add(skyPillar);

    const skyBolts: THREE.Mesh[] = [];
    const skyBoltGeos: THREE.BufferGeometry[] = [];
    const skyBoltMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < SKY_BOLTS; i++) {
      const bGeo = createVolumetricBoltGeo();
      const bMat = createVolumetricBoltMat(KNIGHT_VFX_PALETTE.goldBright, KNIGHT_VFX_PALETTE.iceWhite);
      const bMesh = new THREE.Mesh(bGeo, bMat);
      bMesh.frustumCulled = false;
      bMesh.visible = false;
      bMesh.renderOrder = 18;
      root.add(bMesh);
      skyBolts.push(bMesh);
      skyBoltGeos.push(bGeo);
      skyBoltMats.push(bMat);
    }

    const radialBolts: THREE.Mesh[] = [];
    const radialBoltGeos: THREE.BufferGeometry[] = [];
    const radialBoltMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < RADIAL_BOLTS; i++) {
      const bGeo = createVolumetricBoltGeo();
      const bMat = createVolumetricBoltMat(KNIGHT_VFX_PALETTE.goldMid, KNIGHT_VFX_PALETTE.goldCore);
      const bMesh = new THREE.Mesh(bGeo, bMat);
      bMesh.frustumCulled = false;
      bMesh.visible = false;
      bMesh.renderOrder = 16;
      root.add(bMesh);
      radialBolts.push(bMesh);
      radialBoltGeos.push(bGeo);
      radialBoltMats.push(bMat);
    }

    // 8. Dark scorched crater decal + tumbling physical 3D basalt rocks
    const craterDecalMat = new THREE.MeshBasicMaterial({
      map: this.craterTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const craterDecal = new THREE.Mesh(this.sharedFlatRuneGeo, craterDecalMat);
    craterDecal.position.y = 0.04;
    craterDecal.visible = false;
    craterDecal.renderOrder = 3;
    root.add(craterDecal);

    const debris = createKnightDebrisSystem(this.sharedRockGeo, MAX_DEBRIS, KNIGHT_VFX_PALETTE.rockDark);
    root.add(debris.mesh);

    // 9. Ground bounce glow pools + sparks + dynamic PointLight
    const groundGlowMat = createKnightSoftGlowPoolMat(
      KNIGHT_VFX_PALETTE.goldBright,
      KNIGHT_VFX_PALETTE.goldCore,
    );
    const groundGlow = new THREE.Mesh(this.sharedFloorGeo, groundGlowMat);
    groundGlow.position.y = 0.04;
    groundGlow.renderOrder = 3;
    root.add(groundGlow);

    const targetGlowMat = createKnightSoftGlowPoolMat(
      KNIGHT_VFX_PALETTE.goldMid,
      KNIGHT_VFX_PALETTE.goldCore,
    );
    const targetGlow = new THREE.Mesh(this.sharedFloorGeo, targetGlowMat);
    targetGlow.visible = false;
    targetGlow.renderOrder = 4;
    root.add(targetGlow);

    const sparkPos = new Float32Array(SPARK_COUNT * 3);
    const sparkBasePos = new Float32Array(SPARK_COUNT * 3);
    const sparkPhase = new Float32Array(SPARK_COUNT);
    for (let i = 0; i < SPARK_COUNT; i++) {
      const ang = (i / SPARK_COUNT) * Math.PI * 2 + Math.random() * 0.4;
      const rad = 0.8 + Math.random() * 2.8;
      const h = 0.25 + Math.random() * 3.6;
      sparkBasePos[i * 3 + 0] = Math.cos(ang) * rad;
      sparkBasePos[i * 3 + 1] = h;
      sparkBasePos[i * 3 + 2] = Math.sin(ang) * rad;
      sparkPos[i * 3 + 0] = sparkBasePos[i * 3 + 0];
      sparkPos[i * 3 + 1] = sparkBasePos[i * 3 + 1];
      sparkPos[i * 3 + 2] = sparkBasePos[i * 3 + 2];
      sparkPhase[i] = Math.random() * Math.PI * 2;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: KNIGHT_VFX_PALETTE.goldCore,
      size: 0.14,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    sparks.frustumCulled = false;
    root.add(sparks);

    const pointLight = new PooledVfxLight(KNIGHT_VFX_PALETTE.goldBright, 0, 15, 1.5);
    pointLight.position.set(0, 2.2, 0);
    root.add(pointLight);

    this.casts.push({
      options,
      casterOrigin: casterOrigin.clone(),
      targetGround,
      groundY,
      targetGroundY,
      aimYaw,
      forward,
      clashYaw: aimYaw,
      clashForward: forward.clone(),
      elapsed: 0,
      swordHidden: false,
      flags: {
        throwAudio: false,
        throwHit: false,
        clashAudio: false,
        clashLock: false,
        clashHit: false,
        thunderAudio: false,
        thunderHit: false,
        embedHit: false,
        recoverAudio: false,
      },
      root,
      heroFxArt,
      heroFxMat,
      stormCloudArt,
      stormCloudMat,
      embedArt,
      embedMat,
      runeFlatCard,
      runeFlatMat,
      chargeRingA,
      chargeRingAMat,
      chargeRingB,
      chargeRingBMat,
      clashRibbon,
      clashRibbonGeo,
      clashRibbonMat,
      clashPts: Array.from({ length: CLASH_SEGS }, () => new THREE.Vector3()),
      skyPillar,
      skyPillarMat,
      skyBolts,
      skyBoltGeos,
      skyBoltMats,
      radialBolts,
      radialBoltGeos,
      radialBoltMats,
      craterDecal,
      craterDecalMat,
      debris,
      groundGlow,
      groundGlowMat,
      targetGlow,
      targetGlowMat,
      sparks,
      sparkGeo,
      sparkMat,
      sparkBasePos,
      sparkPhase,
      pointLight,
      motionState: {
        phase: 'throw_blade',
        liftY: 0,
        aimYaw,
        isIFrame: false,
      },
    });
  }

  public update(rawDt: number, _camera?: THREE.Camera): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    const isLow = this.quality === 'low';
    const isHigh = this.quality === 'high';

    for (let c = this.casts.length - 1; c >= 0; c--) {
      const cast = this.casts[c];
      cast.elapsed += dt;
      const t = cast.elapsed;

      cast.casterOrigin.copy(resolveVecOrPos(cast.options.caster, cast.casterOrigin));
      cast.groundY = cast.options.getGroundY
        ? cast.options.getGroundY(cast.casterOrigin.x, cast.casterOrigin.z, cast.casterOrigin.y)
        : cast.options.groundY ?? cast.casterOrigin.y;
      cast.root.position.set(cast.casterOrigin.x, cast.groundY, cast.casterOrigin.z);

      if (t < 1.28) {
        const tracked =
          cast.options.trackedTarget && cast.options.trackedTarget.state !== 'dead'
            ? cast.options.trackedTarget
            : cast.options.target && 'position' in cast.options.target && cast.options.target.state !== 'dead'
              ? cast.options.target
              : null;
        if (tracked) {
          const dx = tracked.position.x - cast.casterOrigin.x;
          const dz = tracked.position.z - cast.casterOrigin.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.4 && dist <= LV40_MAX_TARGET_RADIUS) {
            cast.aimYaw = dampAngle(cast.aimYaw, Math.atan2(dx, dz), 9, dt);
            cast.forward.set(Math.sin(cast.aimYaw), 0, Math.cos(cast.aimYaw));
            const clamped = THREE.MathUtils.clamp(dist, 1.4, 4.0);
            cast.targetGround.set(
              cast.casterOrigin.x + cast.forward.x * clamped,
              cast.groundY,
              cast.casterOrigin.z + cast.forward.z * clamped,
            );
            cast.targetGroundY = cast.options.getGroundY
              ? cast.options.getGroundY(cast.targetGround.x, cast.targetGround.z, cast.groundY)
              : cast.groundY;
            cast.targetGround.y = cast.targetGroundY;
          }
        }
      }

      const relTX = cast.targetGround.x - cast.casterOrigin.x;
      const relTY = cast.targetGroundY - cast.groundY;
      const relTZ = cast.targetGround.z - cast.casterOrigin.z;

      if (!cast.flags.clashLock && t >= 0.72) {
        cast.flags.clashLock = true;
        cast.clashYaw = cast.aimYaw;
        cast.clashForward.copy(cast.forward);
      }

      const phase: KnightLv40BeatKind =
        t < 0.72
          ? 'throw_blade'
          : t < 1.38
            ? 'clash_launch'
            : t < 1.85
              ? 'thunder_strike'
              : t < 2.55
                ? 'giant_embed'
                : 'recover';

      cast.motionState.phase = phase;
      cast.motionState.liftY = 0;
      cast.motionState.aimYaw = phase === 'clash_launch' ? cast.clashYaw : cast.aimYaw;
      cast.motionState.isIFrame = t >= 0.7 && t <= 2.25;
      cast.options.onMotion?.(cast.motionState);

      // Live character hand sockets in root-local space
      readHandLocalSafe(
        cast.options.getLeftHandWorldPos,
        cast.root.position,
        cast.motionState.aimYaw,
        _fallbackL,
        _handL,
        _tmpWorld,
      );
      readHandLocalSafe(
        cast.options.getRightHandWorldPos,
        cast.root.position,
        cast.motionState.aimYaw,
        _fallbackR,
        _handR,
        _tmpWorld,
      );
      _handMid.addVectors(_handL, _handR).multiplyScalar(0.5);

      const shouldHideRight = t >= 0.18 && t < 2.62;
      if (shouldHideRight !== cast.swordHidden) {
        cast.swordHidden = shouldHideRight;
        cast.options.onRightSwordHidden?.(shouldHideRight);
      }

      // Audio & exact damage sync beats
      if (!cast.flags.throwAudio && t >= 0.18) {
        cast.flags.throwAudio = true;
        cast.options.onAudioBeat?.('throw_blade');
      }
      if (!cast.flags.throwHit && t >= 0.42) {
        cast.flags.throwHit = true;
        cast.options.onCameraShake?.(0.18);
        cast.options.onHit?.({
          kind: 'thrown_blade_hit',
          center: cast.targetGround.clone(),
          direction: cast.forward.clone(),
          radius: 2.0,
          damageMultiplier: 0.9,
          knockdown: false,
          stunSec: 0.25,
          isCritical: false,
        });
      }
      if (!cast.flags.clashAudio && t >= 0.74) {
        cast.flags.clashAudio = true;
        cast.options.onAudioBeat?.('clash_launch');
      }
      if (!cast.flags.clashHit && t >= 0.94) {
        cast.flags.clashHit = true;
        cast.options.onCameraShake?.(0.28);
        const cPos = cast.casterOrigin.clone().addScaledVector(cast.clashForward, 1.45);
        cPos.y = cast.groundY;
        cast.options.onHit?.({
          kind: 'left_clash_launch',
          center: cPos,
          direction: cast.clashForward.clone(),
          radius: 2.25,
          damageMultiplier: 1.05,
          knockdown: false,
          stunSec: 0.4,
          isCritical: false,
        });
      }
      if (!cast.flags.thunderAudio && t >= 1.46) {
        cast.flags.thunderAudio = true;
        cast.options.onAudioBeat?.('thunder_strike');
      }
      if (!cast.flags.thunderHit && t >= 1.54) {
        cast.flags.thunderHit = true;
        cast.options.onCameraShake?.(0.34);
        cast.options.onHit?.({
          kind: 'thunder_strike',
          center: cast.targetGround.clone(),
          direction: cast.forward.clone(),
          radius: 2.5,
          damageMultiplier: 1.25,
          knockdown: false,
          stunSec: 0.45,
          isCritical: true,
        });
      }
      if (!cast.flags.embedHit && t >= 1.9) {
        cast.flags.embedHit = true;
        cast.options.onAudioBeat?.('giant_embed');
        cast.options.onCameraShake?.(0.5);
        triggerKnightDebrisBurst(cast.debris, relTX, relTY, relTZ, t, 0, 36, 2.5, 5.8, 4.0, 8.0, 0.85, 1.1);
        cast.options.onHit?.({
          kind: 'giant_sword_embed',
          center: cast.targetGround.clone(),
          direction: cast.forward.clone(),
          radius: 2.8,
          damageMultiplier: 1.65,
          knockdown: true,
          stunSec: 0.85,
          isCritical: true,
        });
      }
      if (!cast.flags.recoverAudio && t >= 2.52) {
        cast.flags.recoverAudio = true;
        cast.options.onAudioBeat?.('recover');
      }

      // 1. Directional 3D crossed-plane hero artwork locked to Knight facing yaw & hand positions
      if (t >= 0.04 && t <= 1.94) {
        let fFloat = 1;
        let fMin = 1;
        let fMax = 9;
        let op = 0;
        let px = 0;
        let py = -0.3;
        let pz = 0;
        let sc = 1.0;

        if (t < 0.72) {
          const u = (t - 0.04) / 0.68;
          fMin = 1;
          fMax = 9;
          fFloat = 1 + u * 8;
          op = smoothstep01(0, 0.14, u) * 0.94;
          px = _handR.x * 0.35;
          pz = _handR.z * 0.35;
          cast.heroFxMat.uniforms.uMaskCenter.value.set(0.45, 0.44);
          cast.heroFxMat.uniforms.uMaskRadii.value.set(0.14, 0.3);
        } else if (t < 1.28) {
          const u = (t - 0.72) / 0.56;
          fMin = 11;
          fMax = 19;
          fFloat = 11 + u * 8;
          op = 0.96 * (1 - smoothstep01(0.84, 1.0, u) * 0.25);
          px = _handMid.x * 0.55;
          pz = _handMid.z * 0.55;
          sc = 1.06 + Math.sin(u * Math.PI) * 0.14;
          cast.heroFxMat.uniforms.uMaskCenter.value.set(0.36, 0.42);
          cast.heroFxMat.uniforms.uMaskRadii.value.set(0.14, 0.3);
        } else {
          const u = (t - 1.28) / 0.66;
          fMin = 27;
          fMax = 44;
          fFloat = 27 + u * 17;
          op = (1 - smoothstep01(0.82, 1.0, u)) * 0.96;
          const k = smoothstep01(0.25, 0.85, u);
          px = relTX * k * 0.72;
          pz = relTZ * k * 0.72;
          py = -0.25;
          sc = 1.15 + u * 0.1;
          cast.heroFxMat.uniforms.uMaskCenter.value.set(0.3, 0.32);
          cast.heroFxMat.uniforms.uMaskRadii.value.set(0.15, 0.28);
        }

        cast.heroFxArt.group.visible = op > 0.01;
        cast.heroFxArt.group.position.set(px, py, pz);
        cast.heroFxArt.group.scale.setScalar(sc);
        alignObjectToYaw(cast.heroFxArt.group, cast.motionState.aimYaw);
        setKnightSheetFrame(cast.heroFxMat, fFloat, fMin, fMax);
        cast.heroFxMat.uniforms.uOpacity.value = op;
      } else {
        cast.heroFxArt.group.visible = false;
      }

      // 2. Spinning 3D golden charge halos locked directly onto Knight's live RIGHT hand!
      const ringOp = t >= 0.08 && t <= 0.78 ? smoothstep01(0.08, 0.22, t) * (1 - smoothstep01(0.62, 0.78, t)) : 0;
      cast.chargeRingA.visible = ringOp > 0.02;
      cast.chargeRingB.visible = ringOp > 0.02;
      if (ringOp > 0.02) {
        cast.chargeRingA.position.copy(_handR);
        cast.chargeRingA.rotation.set(0.38, cast.aimYaw + t * 5.2, 0.45);
        cast.chargeRingA.scale.setScalar(0.65 + ringOp * 0.45);
        cast.chargeRingAMat.uniforms.uOpacity.value = ringOp * 0.86;

        cast.chargeRingB.position.copy(_handR);
        cast.chargeRingB.rotation.set(-0.42, cast.aimYaw - t * 6.0, -0.35);
        cast.chargeRingB.scale.setScalar(0.48 + ringOp * 0.38);
        cast.chargeRingBMat.uniforms.uOpacity.value = ringOp * 0.8;
      }

      // 3. Cyan left-blade clash ribbon sweeping across live hand midpoint
      if (t >= 0.72 && t <= 1.16) {
        const cEnv = Math.sin(((t - 0.72) / 0.44) * Math.PI);
        cast.clashRibbon.visible = cEnv > 0.02;
        for (let i = 0; i < CLASH_SEGS; i++) {
          const u = i / (CLASH_SEGS - 1);
          cast.clashPts[i].set(
            THREE.MathUtils.lerp(_handL.x, _handMid.x + cast.clashForward.x * 1.35, u),
            THREE.MathUtils.lerp(_handL.y - 0.2, _handMid.y + 0.85, u) + Math.sin(u * Math.PI) * 0.45,
            THREE.MathUtils.lerp(_handL.z, _handMid.z + cast.clashForward.z * 1.35, u),
          );
        }
        updateDynamicCurveRibbon(cast.clashRibbonGeo, cast.clashPts, 0.56 * cEnv + 0.14, 0.08);
        cast.clashRibbonMat.uniforms.uOpacity.value = cEnv * 0.92;
      } else {
        cast.clashRibbon.visible = false;
      }

      // 4. Feathered 3D storm cloud vortex dome overhead at target crater
      const cloudOp =
        t >= 1.16 && t <= 2.66
          ? smoothstep01(1.16, 1.44, t) * (1 - smoothstep01(2.26, 2.66, t))
          : 0;
      cast.stormCloudArt.group.visible = cloudOp > 0.01;
      if (cast.stormCloudArt.group.visible) {
        cast.stormCloudArt.group.position.set(relTX * 0.82, 5.15, relTZ * 0.82);
        const cSc = 0.82 + smoothstep01(1.16, 1.65, t) * 0.28;
        cast.stormCloudArt.group.scale.set(cSc * 1.1, cSc, cSc * 1.1);
        cast.stormCloudArt.group.rotation.y = cast.aimYaw + t * 0.45;
        setKnightSheetFrame(cast.stormCloudMat, 28 + (((t - 1.16) * 6) % 14), 28, 42);
        cast.stormCloudMat.uniforms.uOpacity.value = cloudOp * 0.92;
      }

      // 5. Pure painted colossal embedded golden greatsword + crater (f57..f64) in 3D crossed planes
      if (t >= 1.82 && t <= 2.62) {
        const u = (t - 1.82) / 0.8;
        const dropOffset = t < 1.9 ? (1 - easeOutCubic((t - 1.82) / 0.08)) * 2.1 : 0;
        const embOp = smoothstep01(0, 0.08, u) * (1 - smoothstep01(0.76, 1.0, u));
        cast.embedArt.group.visible = embOp > 0.01;
        cast.embedArt.group.position.set(relTX, relTY - 0.34 + dropOffset, relTZ);
        const eSc = 0.95 + easeOutCubic(Math.min(1, u * 1.6)) * 0.16;
        cast.embedArt.group.scale.setScalar(eSc);
        alignObjectToYaw(cast.embedArt.group, cast.aimYaw);
        setKnightSheetFrame(cast.embedMat, 57 + u * 7, 57, 64);
        cast.embedMat.uniforms.uOpacity.value = embOp * 0.98;
      } else {
        cast.embedArt.group.visible = false;
      }

      // 6. Volumetric 3D golden sky thunder pillar & jagged sky/radial lightning bolts
      const pillarOp =
        t >= 1.44 && t <= 2.22
          ? smoothstep01(1.44, 1.56, t) * (1 - smoothstep01(1.94, 2.22, t))
          : 0;
      cast.skyPillar.visible = pillarOp > 0.02;
      if (cast.skyPillar.visible) {
        cast.skyPillar.position.set(relTX, relTY + 3.4, relTZ);
        const ps = 0.68 + pillarOp * 0.6;
        cast.skyPillar.scale.set(ps, 0.92 + pillarOp * 0.25, ps);
        cast.skyPillarMat.uniforms.uOpacity.value = pillarOp * 0.64;
        cast.skyPillarMat.uniforms.uTime.value = t;
      }

      const skyBoltsOn = t >= 1.44 && t <= 2.08;
      for (let i = 0; i < SKY_BOLTS; i++) {
        const active = !isLow && skyBoltsOn;
        cast.skyBolts[i].visible = active;
        if (!active) continue;
        const a = (i / SKY_BOLTS) * Math.PI * 2 + t * 5;
        _boltStart.set(relTX + Math.cos(a) * 0.65, relTY + 5.2, relTZ + Math.sin(a) * 0.65);
        _boltEnd.set(relTX + Math.cos(a) * 0.2, relTY + 0.12, relTZ + Math.sin(a) * 0.2);
        populateVolumetricBoltGeo(
          cast.skyBoltGeos[i],
          _boltStart,
          _boltEnd,
          BOLT_SEGS,
          0.42,
          i === 0 ? 0.08 : 0.045,
          2,
          i * 2.7 + Math.floor(t * 26),
        );
        cast.skyBoltMats[i].uniforms.uOpacity.value = isHigh ? 0.92 : 0.7;
      }

      const radBoltsOn = t >= 1.88 && t <= 2.48;
      for (let i = 0; i < RADIAL_BOLTS; i++) {
        const active = !isLow && radBoltsOn;
        cast.radialBolts[i].visible = active;
        if (!active) continue;
        const a = (i / RADIAL_BOLTS) * Math.PI * 2;
        const u = (t - 1.88) / 0.6;
        _boltStart.set(relTX, relTY + 0.18, relTZ);
        _boltEnd.set(relTX + Math.cos(a) * (2.6 + u * 1.4), relTY + 0.12, relTZ + Math.sin(a) * (2.6 + u * 1.4));
        populateVolumetricBoltGeo(
          cast.radialBoltGeos[i],
          _boltStart,
          _boltEnd,
          8,
          0.26,
          0.038,
          1,
          i * 1.9 + Math.floor(t * 24),
        );
        cast.radialBoltMats[i].uniforms.uOpacity.value = (1 - smoothstep01(0.45, 1.0, u)) * 0.85;
      }

      // 7. Flat crater decal + tumbling 3D basalt rocks
      const craterOp =
        t >= 1.86 && t <= 2.68
          ? smoothstep01(1.86, 1.96, t) * (1 - smoothstep01(2.35, 2.68, t))
          : 0;
      cast.craterDecal.visible = craterOp > 0.01;
      if (cast.craterDecal.visible) {
        cast.craterDecal.position.set(relTX, relTY + 0.04, relTZ);
        cast.craterDecal.scale.setScalar(0.88 + smoothstep01(1.86, 2.15, t) * 0.28);
        cast.craterDecal.rotation.y = cast.aimYaw;
        cast.craterDecalMat.opacity = craterOp * 0.86;
      }
      updateKnightDebrisSystem(cast.debris, t);

      // 8. Pure painted golden circular rune ring recovery (f65..f67)
      const runeOp =
        t >= 2.4 && t <= KNIGHT_LV40_DURATION
          ? smoothstep01(2.4, 2.52, t) * (1 - smoothstep01(2.68, KNIGHT_LV40_DURATION, t))
          : 0;
      cast.runeFlatCard.visible = runeOp > 0.01;
      if (cast.runeFlatCard.visible) {
        cast.runeFlatCard.position.set(relTX * 0.45, 0.06, relTZ * 0.45);
        cast.runeFlatCard.rotation.y = t * 0.45;
        cast.runeFlatCard.scale.setScalar(0.86 + smoothstep01(2.4, 2.75, t) * 0.22);
        setKnightSheetFrame(cast.runeFlatMat, 65 + ((t - 2.4) / 0.45) * 2, 65, 67);
        cast.runeFlatMat.uniforms.uOpacity.value = runeOp * 0.92;
      }

      // 9. Ground bounce glow pools + sparks + PointLight
      const chargeEnv = t <= 1.25 ? smoothstep01(0.06, 0.3, t) * (1 - smoothstep01(1.05, 1.25, t)) : 0;
      const slamEnv = t >= 1.48 && t <= 2.55 ? smoothstep01(1.48, 1.66, t) * (1 - smoothstep01(2.15, 2.55, t)) : 0;
      cast.groundGlow.visible = chargeEnv > 0.01;
      if (cast.groundGlow.visible) {
        cast.groundGlow.scale.setScalar(4.4 + chargeEnv * 1.4);
        cast.groundGlowMat.uniforms.uOpacity.value = chargeEnv * 0.58;
        cast.groundGlowMat.uniforms.uTime.value = t;
      }
      cast.targetGlow.visible = slamEnv > 0.01;
      if (cast.targetGlow.visible) {
        cast.targetGlow.position.set(relTX, relTY + 0.05, relTZ);
        cast.targetGlow.scale.setScalar(5.4 + slamEnv * 2.4);
        cast.targetGlowMat.uniforms.uOpacity.value = slamEnv * 0.68;
        cast.targetGlowMat.uniforms.uTime.value = t;
      }

      const spEnv = smoothstep01(0.18, 0.42, t) * (1 - smoothstep01(2.45, KNIGHT_LV40_DURATION, t));
      cast.sparks.visible = !isLow && spEnv > 0.01;
      if (cast.sparks.visible) {
        const posAttr = cast.sparkGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < SPARK_COUNT; i++) {
          const bx = cast.sparkBasePos[i * 3 + 0];
          const by = cast.sparkBasePos[i * 3 + 1];
          const bz = cast.sparkBasePos[i * 3 + 2];
          const ph = cast.sparkPhase[i];
          const drift = t * 1.05;
          posAttr.setXYZ(
            i,
            bx * Math.cos(drift) - bz * Math.sin(drift) + relTX * 0.5,
            (by + t * 0.8 + Math.sin(t * 5.0 + ph) * 0.25) % 4.6,
            bx * Math.sin(drift) + bz * Math.cos(drift) + relTZ * 0.5,
          );
        }
        posAttr.needsUpdate = true;
        cast.sparkMat.opacity = spEnv * (isHigh ? 0.72 : 0.46);
      }

      const clashPeak = t >= 0.76 && t <= 1.18 ? Math.sin(((t - 0.76) / 0.42) * Math.PI) : 0;
      const lightStrength = chargeEnv * 4.0 + clashPeak * 6.4 + slamEnv * 8.4;
      cast.pointLight.intensity = isLow ? lightStrength * 0.45 : lightStrength;
      cast.pointLight.position.set(relTX * 0.5, 2.2, relTZ * 0.5);

      if (t >= KNIGHT_LV40_DURATION) {
        if (cast.swordHidden) {
          cast.swordHidden = false;
          cast.options.onRightSwordHidden?.(false);
        }
        cast.options.onComplete?.();
        this.disposeCast(cast);
        this.casts.splice(c, 1);
      }
    }
  }

  public cancelAll(): void {
    for (let i = this.casts.length - 1; i >= 0; i--) {
      this.disposeCast(this.casts[i]);
    }
    this.casts.length = 0;
  }

  private disposeCast(cast: ActiveLv40Cast): void {
    if (cast.swordHidden) {
      cast.swordHidden = false;
      cast.options.onRightSwordHidden?.(false);
    }
    this.scene.remove(cast.root);
    cast.pointLight.dispose();
    cast.heroFxMat.dispose();
    cast.stormCloudMat.dispose();
    cast.embedMat.dispose();
    cast.runeFlatMat.dispose();
    cast.chargeRingAMat.dispose();
    cast.chargeRingBMat.dispose();
    cast.clashRibbonGeo.dispose();
    cast.clashRibbonMat.dispose();
    cast.skyPillarMat.dispose();
    for (let i = 0; i < cast.skyBoltGeos.length; i++) {
      cast.skyBoltGeos[i].dispose();
      cast.skyBoltMats[i].dispose();
    }
    for (let i = 0; i < cast.radialBoltGeos.length; i++) {
      cast.radialBoltGeos[i].dispose();
      cast.radialBoltMats[i].dispose();
    }
    cast.craterDecalMat.dispose();
    disposeKnightDebrisSystem(cast.debris);
    cast.groundGlowMat.dispose();
    cast.targetGlowMat.dispose();
    cast.sparkGeo.dispose();
    cast.sparkMat.dispose();
  }

  public dispose(): void {
    this.cancelAll();
    this.craterTex.dispose();
    this.sharedFloorGeo.dispose();
    this.sharedHeroFxGeo.dispose();
    this.sharedCloudGeo.dispose();
    this.sharedEmbedGeo.dispose();
    this.sharedFlatRuneGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sharedSkyPillarGeo.dispose();
    this.sharedRockGeo.dispose();
  }
}
