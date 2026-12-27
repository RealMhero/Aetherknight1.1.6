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
  createSoftGlowVolumeMat,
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
  easeInOutSine,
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

export const MAGE_LV50_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEifpjgjgCJzVVWsVrCepz9nT1C0kpUqiNEfMgMyDbHV2RORXsaDkbgVH_R213b04saggYcyNHn5KKtSkkW_YRnOxzOV6o5F631wI-4RPXQYzafTLQe_2kSisFV3XtCsBi2ldb1pwV9o6WB2haVbel8Oocklu8x05uC2JMT-2aBTzi8O2XWv-ssRzRLt8p5b/s2304/6005.png';

export const MAGE_LV50_DURATION = 4.0;
const PORTAL_RADIUS = 4.2;
const PORTAL_HOP_TIMES = [0.24, 0.60, 0.96, 1.32] as const;
const PORTAL_HOP_DUR = 0.36;
const PORTAL_WARP_ORDER = [0, 2, 1, 3] as const;
const SLASH_RIBBON_SEGS = 14;
const PORTAL_BOLTS = 3;
const PORTAL_BOLT_SEGS = 10;
const METEOR_WAVE_TIMES = [2.40, 2.55, 2.70, 2.85, 3.00] as const;
const METEORS_PER_WAVE = 3;
const TOTAL_METEORS = METEOR_WAVE_TIMES.length * METEORS_PER_WAVE;
const METEOR_TRAIL_SEGS = 10;
const CRYSTAL_COUNT = 14;
const FINISHER_BOLTS = 8;
const FINISHER_BOLT_SEGS = 12;
const SKY_CIRCLE_HEIGHT = 4.15;
const MAGE_APEX_HEIGHT = 4.92;

export type MageLv50BeatKind =
  | 'portals_open'
  | 'portal_dash'
  | 'sky_circle'
  | 'meteor_wave'
  | 'frost_finisher';

export interface MageLv50HitEvent {
  kind: 'portal_slash' | 'meteor_wave' | 'frost_finisher';
  waveIndex: number;
  center: THREE.Vector3;
  radius: number;
  damageMultiplier: number;
  slowMult: number;
  slowSec: number;
  freezeChance: number;
  freezeSec: number;
  isCritical: boolean;
}

export interface MageLv50MotionState {
  phase: MageLv50BeatKind;
  worldPos: THREE.Vector3;
  aimYaw: number;
  isIFrame: boolean;
  isInvisibleWarp: boolean;
}

export interface PlayMageLv50Options {
  caster?: THREE.Vector3 | { position: THREE.Vector3 };
  origin?: THREE.Vector3 | { position: THREE.Vector3 };
  targetArea?: THREE.Vector3;
  trackedTarget?: { position: THREE.Vector3; state?: string } | null;
  aimYaw?: number;
  groundY?: number;
  getGroundY?: (x: number, z: number, refY?: number) => number;
  clampGroundPos?: (x: number, z: number) => THREE.Vector3;
  onMotion?: (state: MageLv50MotionState) => void;
  onHit?: (event: MageLv50HitEvent) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: MageLv50BeatKind, index?: number) => void;
  onComplete?: () => void;
}

interface WarpPortalNode {
  group: THREE.Group;
  localOffset: THREE.Vector3;
  voidLens: THREE.Mesh;
  voidLensMat: THREE.ShaderMaterial;
  outerTorus: THREE.Mesh;
  outerTorusMat: THREE.ShaderMaterial;
  innerTorus: THREE.Mesh;
  innerTorusMat: THREE.ShaderMaterial;
  portalSpriteMesh: THREE.Mesh;
  portalSpriteMat: THREE.ShaderMaterial;
  runeDisc: THREE.Mesh;
  mistGlow: THREE.Mesh;
  burstRing: THREE.Mesh;
  burstMat: THREE.ShaderMaterial;
  slashRibbon: THREE.Mesh;
  slashGeo: THREE.BufferGeometry;
  slashMat: THREE.ShaderMaterial;
  slashPts: THREE.Vector3[];
  bolts: THREE.Mesh[];
  boltMats: THREE.ShaderMaterial[];
}

interface AstralMeteorNode {
  waveIndex: number;
  launchTime: number;
  impactTime: number;
  baseAngle: number;
  landR: number;
  spreadX: number;
  spreadZ: number;
  heightJitter: number;
  curveArcSide: number;
  startPos: THREE.Vector3;
  ctrlPos: THREE.Vector3;
  endPos: THREE.Vector3;
  group: THREE.Group;
  rockMat: THREE.MeshStandardMaterial;
  fresnelMat: THREE.ShaderMaterial;
  coneMat: THREE.ShaderMaterial;
  trailMesh: THREE.Mesh;
  trailGeo: THREE.BufferGeometry;
  trailMat: THREE.ShaderMaterial;
  trailPts: THREE.Vector3[];
  burstRing: THREE.Mesh;
  burstMat: THREE.ShaderMaterial;
  groundSynced: boolean;
}

interface CrystalSpireNode {
  group: THREE.Group;
  outerMat: THREE.ShaderMaterial;
  innerMat: THREE.ShaderMaterial;
  pos: THREE.Vector3;
  maxScale: THREE.Vector3;
  eruptStart: number;
}

interface ActiveAstralCast {
  options: PlayMageLv50Options;
  casterStart: THREE.Vector3;
  targetCenter: THREE.Vector3;
  landingSpot: THREE.Vector3;
  groundY: number;
  aimYaw: number;
  forward: THREE.Vector3;
  elapsed: number;
  flags: {
    portalsAudio: boolean;
    dashHits: boolean[];
    skyCircleAudio: boolean;
    waveHits: boolean[];
    finisherHit: boolean;
  };
  root: THREE.Group;
  vfxRig: VolumetricSpriteRig;
  openerVoidSphere: THREE.Mesh;
  openerRing: THREE.Mesh;
  portals: WarpPortalNode[];
  skyCircleGroup: THREE.Group;
  skyCircleShadow: THREE.Mesh;
  skyCircleRuneOuter: THREE.Mesh;
  skyCircleRuneInner: THREE.Mesh;
  skyCircleTorus: THREE.Mesh;
  skySpriteEcho: THREE.Mesh;
  skySpriteMat: THREE.ShaderMaterial;
  skyFunnel: THREE.Mesh;
  meteors: AstralMeteorNode[];
  groundFrostMist: THREE.Mesh;
  groundRuneOuter: THREE.Mesh;
  groundRuneInner: THREE.Mesh;
  groundOuterTorus: THREE.Mesh;
  groundSpriteEcho: THREE.Mesh;
  groundSpriteMat: THREE.ShaderMaterial;
  finisherDome: THREE.Mesh;
  finisherShockOuter: THREE.Mesh;
  finisherShockInner: THREE.Mesh;
  finisherBolts: THREE.Mesh[];
  finisherBoltMats: THREE.ShaderMaterial[];
  crystals: CrystalSpireNode[];
  portalLight: PooledVfxLight;
  skyLight: PooledVfxLight;
  impactLight: PooledVfxLight;
  shardMesh: THREE.InstancedMesh;
  shardCount: number;
  shardSeeds: Float32Array;
  motionState: MageLv50MotionState;
}

const _camPos = new THREE.Vector3();
const _mPos = new THREE.Vector3();
const _nextPos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _pCtrl = new THREE.Vector3();
const _pPt = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _zFwd = new THREE.Vector3(0, 0, 1);

/**
 * Pure 3D Volumetric Mage Lv.50 "Astral Frost Meteor" VFX controller.
 * Features 4 sequential 3D Fresnel warp portals (opening one-by-one as the caster
 * glides/warps across them with curved 3D slash ribbons and branched lightning,
 * closing previous portals cleanly), overhead 3D sky magic circle + flared vortex funnel,
 * 5 staggered waves of curved-trajectory 3D crystalline meteors, and 14 sequentially
 * erupting multi-faceted 3D frost crystal spires harmonized in the game's
 * Deep Violet (#6b21a8 / #9333ea) + Orchid/Frost Lavender (#a855f7 / #e9d5ff) palette.
 */
export class MageLv50AstralVfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: MageVfxQuality;
  private readonly sheetTex: THREE.Texture;
  private readonly voidMistTex: THREE.CanvasTexture;
  private readonly astralGlowTex: THREE.CanvasTexture;
  private readonly portalRuneTex: THREE.CanvasTexture;
  private readonly skyOuterTex: THREE.CanvasTexture;
  private readonly skyInnerTex: THREE.CanvasTexture;
  private readonly frostMistCylTex: THREE.CanvasTexture;
  private readonly sharedQuadGeo: THREE.PlaneGeometry;
  private readonly sharedShellGeo: THREE.PlaneGeometry;
  private readonly sharedGroundShellGeo: THREE.PlaneGeometry;
  private readonly sharedGroundGeo: THREE.PlaneGeometry;
  private readonly sharedRingGeo: THREE.RingGeometry;
  private readonly sharedSphereGeo: THREE.SphereGeometry;
  private readonly sharedPortalTorusOuterGeo: THREE.TorusGeometry;
  private readonly sharedPortalTorusInnerGeo: THREE.TorusGeometry;
  private readonly sharedSkyTorusGeo: THREE.TorusGeometry;
  private readonly sharedGroundTorusGeo: THREE.TorusGeometry;
  private readonly sharedSkyFunnelGeo: THREE.LatheGeometry;
  private readonly meteorRockGeo: THREE.DodecahedronGeometry;
  private readonly meteorCarapaceGeo: THREE.OctahedronGeometry;
  private readonly meteorShellGeo: THREE.ConeGeometry;
  private readonly crystalOuterGeo: THREE.ConeGeometry;
  private readonly crystalInnerGeo: THREE.ConeGeometry;
  private readonly sharedShardGeo: THREE.OctahedronGeometry;
  private readonly activeCasts: ActiveAstralCast[] = [];

  constructor(scene: THREE.Scene, quality: MageVfxQuality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.sheetTex = loadMageSpriteSheetTexture(MAGE_LV50_SHEET_URL);

    this.voidMistTex = createSoftGaussianHaloTexture(
      [14, 5, 34],
      [54, 16, 108],
      [107, 33, 168],
      0.56,
    );
    this.astralGlowTex = createSoftGaussianHaloTexture(
      [233, 213, 255],
      [168, 85, 247],
      [107, 33, 168],
      0.86,
    );
    this.portalRuneTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(22, 6, 48, 0.16)',
      midColor: 'rgba(126, 34, 206, 0.32)',
      outerColor: 'rgba(168, 85, 247, 0.54)',
      runeColor: 'rgba(233, 213, 255, 0.88)',
      spokes: 8,
      pentagram: true,
    });
    this.skyOuterTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(30, 8, 68, 0.14)',
      midColor: 'rgba(107, 33, 168, 0.34)',
      outerColor: 'rgba(168, 85, 247, 0.54)',
      runeColor: 'rgba(233, 213, 255, 0.90)',
      spokes: 16,
    });
    this.skyInnerTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(46, 16, 101, 0.12)',
      midColor: 'rgba(147, 51, 234, 0.32)',
      outerColor: 'rgba(192, 132, 252, 0.48)',
      runeColor: 'rgba(243, 232, 255, 0.90)',
      spokes: 5,
      pentagram: true,
    });
    this.frostMistCylTex = createSoftMistCylinderTex(
      'rgba(88, 28, 135, 0.20)',
      'rgba(147, 51, 234, 0.38)',
      'rgba(233, 213, 255, 0.54)',
    );

    this.sharedQuadGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedShellGeo = createCurvedVolumetricShellGeo(14, 14, 0.28);
    this.sharedGroundShellGeo = createCurvedVolumetricShellGeo(14, 14, 0.16);
    this.sharedGroundShellGeo.rotateX(-Math.PI * 0.5);
    this.sharedGroundGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedGroundGeo.rotateX(-Math.PI * 0.5);
    this.sharedRingGeo = new THREE.RingGeometry(0.66, 1.0, 56, 1);
    this.sharedRingGeo.rotateX(-Math.PI * 0.5);
    this.sharedSphereGeo = new THREE.SphereGeometry(1, 24, 18);

    this.sharedPortalTorusOuterGeo = new THREE.TorusGeometry(1.32, 0.055, 12, 48);
    this.sharedPortalTorusInnerGeo = new THREE.TorusGeometry(0.96, 0.04, 10, 40);
    this.sharedSkyTorusGeo = new THREE.TorusGeometry(5.15, 0.11, 14, 64);
    this.sharedSkyTorusGeo.rotateX(Math.PI * 0.5);
    this.sharedGroundTorusGeo = new THREE.TorusGeometry(5.4, 0.11, 12, 64);
    this.sharedGroundTorusGeo.rotateX(Math.PI * 0.5);

    this.sharedSkyFunnelGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(3.6, 0.0),
        new THREE.Vector2(3.1, 0.30),
        new THREE.Vector2(3.45, 0.68),
        new THREE.Vector2(4.45, 1.0),
      ],
      40,
    );

    this.meteorRockGeo = new THREE.DodecahedronGeometry(0.36, 0);
    this.meteorCarapaceGeo = new THREE.OctahedronGeometry(0.46, 1);
    this.meteorShellGeo = new THREE.ConeGeometry(0.52, 1.48, 14);
    this.meteorShellGeo.rotateX(Math.PI * 0.5);

    this.crystalOuterGeo = new THREE.ConeGeometry(0.38, 2.05, 6);
    this.crystalOuterGeo.translate(0, 1.025, 0);
    this.crystalInnerGeo = new THREE.ConeGeometry(0.19, 1.72, 6);
    this.crystalInnerGeo.translate(0, 0.86, 0);

    // True 3D diamond crystal shard particle instead of flat billboard square
    this.sharedShardGeo = new THREE.OctahedronGeometry(0.12, 0);
  }

  public hasActiveVfx(): boolean {
    return this.activeCasts.length > 0;
  }

  public setQuality(quality: MageVfxQuality): void {
    this.quality = quality;
  }

  private computeSafeStandoffSpot(
    casterStart: THREE.Vector3,
    targetCenter: THREE.Vector3,
    forward: THREE.Vector3,
    options: PlayMageLv50Options,
  ): THREE.Vector3 {
    const rawX = targetCenter.x - forward.x * 2.35;
    const rawZ = targetCenter.z - forward.z * 2.35;
    const clamped = options.clampGroundPos
      ? options.clampGroundPos(rawX, rawZ)
      : new THREE.Vector3(rawX, targetCenter.y, rawZ);
    const floorY = options.getGroundY
      ? options.getGroundY(clamped.x, clamped.z, targetCenter.y + 1.5)
      : casterStart.y;
    clamped.y = floorY;
    return clamped;
  }

  public playMageLv50Skill(options: PlayMageLv50Options = {}): void {
    ensureMageSheetLoaded(this.sheetTex);
    for (let i = this.activeCasts.length - 1; i >= 0; i--) {
      this.cleanupCast(this.activeCasts[i]);
      this.activeCasts.splice(i, 1);
    }

    const casterStart = resolveVecOrPos(options.caster ?? options.origin, new THREE.Vector3());
    const casterGy = options.groundY ?? options.getGroundY?.(casterStart.x, casterStart.z, casterStart.y + 1.5) ?? casterStart.y;
    casterStart.y = casterGy;

    let aimYaw = options.aimYaw ?? 0;
    const forward = new THREE.Vector3(Math.sin(aimYaw), 0, Math.cos(aimYaw)).normalize();
    const targetCenter = options.targetArea
      ? options.targetArea.clone()
      : casterStart.clone().addScaledVector(forward, 6.0);
    const groundY = options.getGroundY?.(targetCenter.x, targetCenter.z, targetCenter.y + 1.5) ?? targetCenter.y ?? casterGy;
    targetCenter.y = groundY;

    const dx0 = targetCenter.x - casterStart.x;
    const dz0 = targetCenter.z - casterStart.z;
    if (dx0 * dx0 + dz0 * dz0 > 0.25) {
      aimYaw = Math.atan2(dx0, dz0);
      forward.set(Math.sin(aimYaw), 0, Math.cos(aimYaw)).normalize();
    }
    const landingSpot = this.computeSafeStandoffSpot(casterStart, targetCenter, forward, options);

    const root = new THREE.Group();
    root.position.set(targetCenter.x, groundY, targetCenter.z);
    this.scene.add(root);

    // Curved 5-layer 3D Volumetric Sprite-Sheet Envelope (6005.png with spherical depth & side parallax wings)
    const spriteH = 5.8;
    const vfxRig = createVolumetricSpriteRig(
      this.sharedShellGeo,
      this.sheetTex,
      spriteH * MAGE_CELL_ASPECT,
      spriteH,
      {
        darkHex: 0x140536,
        midHex: 0x7e22ce,
        coreHex: 0xf3e8ff,
        preserveDarkCores: true,
      },
    );
    vfxRig.group.position.set(0, 2.2, 0);
    root.add(vfxRig.group);

    // 1. Initial Dimensional Rift Opener at Caster Start (pure 3D Fresnel sphere + shockwave ring)
    const openerVoidSphere = new THREE.Mesh(
      this.sharedSphereGeo,
      createFresnelVoidShellMat(0x090218, 0x9333ea, 0xe9d5ff, {
        power: 2.0,
        innerAlpha: 0.72,
        rimBoost: 0.94,
      }),
    );
    openerVoidSphere.position.set(
      casterStart.x - targetCenter.x,
      1.15,
      casterStart.z - targetCenter.z,
    );
    openerVoidSphere.renderOrder = 14;
    root.add(openerVoidSphere);

    const openerRing = new THREE.Mesh(
      this.sharedRingGeo,
      createSoftShockwaveMat(0x9333ea, 0xf3e8ff, true),
    );
    openerRing.position.set(casterStart.x - targetCenter.x, 0.08, casterStart.z - targetCenter.z);
    openerRing.renderOrder = 13;
    root.add(openerRing);

    // 2. 4 Sequential 3D Dimensional Warp Portals (opened & closed ONE-BY-ONE)
    const right = new THREE.Vector3(forward.z, 0, -forward.x).normalize();
    const portalCoords: THREE.Vector3[] = [
      forward.clone().multiplyScalar(PORTAL_RADIUS).setY(1.38),
      right.clone().multiplyScalar(PORTAL_RADIUS).setY(1.38),
      forward.clone().multiplyScalar(-PORTAL_RADIUS).setY(1.38),
      right.clone().multiplyScalar(-PORTAL_RADIUS).setY(1.38),
    ];

    const portals: WarpPortalNode[] = [];
    for (let i = 0; i < 4; i++) {
      const pg = new THREE.Group();
      pg.position.copy(portalCoords[i]);
      pg.lookAt(new THREE.Vector3(0, 1.38, 0));
      pg.visible = false;

      const voidLensMat = createFresnelVoidShellMat(0x080216, 0x7e22ce, 0xe9d5ff, {
        power: 2.15,
        innerAlpha: 0.80,
        rimBoost: 0.96,
      });
      const voidLens = new THREE.Mesh(this.sharedSphereGeo, voidLensMat);
      voidLens.scale.set(1.18, 1.62, 0.26);
      voidLens.renderOrder = 11;

      const outerTorusMat = createSoftTorusEnergyMat(0x9333ea, 0xf3e8ff, true);
      const outerTorus = new THREE.Mesh(this.sharedPortalTorusOuterGeo, outerTorusMat);
      outerTorus.scale.set(1.0, 1.34, 1.0);
      outerTorus.renderOrder = 14;

      const innerTorusMat = createSoftTorusEnergyMat(0xa855f7, 0xfaf5ff, true);
      const innerTorus = new THREE.Mesh(this.sharedPortalTorusInnerGeo, innerTorusMat);
      innerTorus.scale.set(1.0, 1.34, 1.0);
      innerTorus.renderOrder = 14;

      const mistGlow = new THREE.Mesh(
        this.sharedQuadGeo,
        new THREE.MeshBasicMaterial({
          map: this.astralGlowTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }),
      );
      mistGlow.scale.set(3.8, 4.4, 1);
      mistGlow.position.z = -0.06;
      mistGlow.renderOrder = 12;

      const runeDisc = new THREE.Mesh(
        this.sharedQuadGeo,
        new THREE.MeshBasicMaterial({
          map: this.portalRuneTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }),
      );
      runeDisc.scale.set(2.55, 3.25, 1);
      runeDisc.position.z = 0.08;
      runeDisc.renderOrder = 13;

      const portalSpriteMat = createMageSpriteSheetMat(this.sheetTex, {
        additive: true,
        darkHex: 0x2e1065,
        midHex: 0x9333ea,
        coreHex: 0xf3e8ff,
        preserveDarkCores: false,
        coreBoost: 0.70,
        saturationBoost: 1.32,
        haloStrength: 0.24,
        warpAmp: 0.005,
        edgePadX: 0.08,
        edgePadY: 0.08,
        maxRgb: 0.90,
        disableGrazingFade: true,
      });
      const portalSpriteMesh = new THREE.Mesh(this.sharedShellGeo, portalSpriteMat);
      portalSpriteMesh.scale.set(2.8, 3.1, 1.0);
      portalSpriteMesh.position.z = 0.12;
      portalSpriteMesh.renderOrder = 15;

      pg.add(voidLens, mistGlow, runeDisc, portalSpriteMesh, outerTorus, innerTorus);
      root.add(pg);

      const burstMat = createSoftShockwaveMat(0x9333ea, 0xf3e8ff, true);
      const burstRing = new THREE.Mesh(this.sharedRingGeo, burstMat);
      burstRing.position.set(portalCoords[i].x, 0.08, portalCoords[i].z);
      burstRing.visible = false;
      burstRing.renderOrder = 13;
      root.add(burstRing);

      // Curved 3D crossed-ribbon void slash arc
      const slashGeo = createDynamicRibbonGeo(SLASH_RIBBON_SEGS);
      const slashMat = createSoftRibbonMat(0x3b0764, 0xa855f7, 0xf3e8ff);
      const slashRibbon = new THREE.Mesh(slashGeo, slashMat);
      slashRibbon.frustumCulled = false;
      slashRibbon.visible = false;
      slashRibbon.renderOrder = 16;
      root.add(slashRibbon);

      const slashPts: THREE.Vector3[] = [];
      for (let s = 0; s <= SLASH_RIBBON_SEGS; s++) slashPts.push(new THREE.Vector3());

      // 3D volumetric branched portal lightning bolts
      const bolts: THREE.Mesh[] = [];
      const boltMats: THREE.ShaderMaterial[] = [];
      for (let b = 0; b < PORTAL_BOLTS; b++) {
        const bMat = createVolumetricBoltMat(b % 2 === 0 ? 0xa855f7 : 0x7e22ce, 0xf3e8ff);
        const bMesh = new THREE.Mesh(createVolumetricBoltGeo(), bMat);
        bMesh.frustumCulled = false;
        bMesh.visible = false;
        bMesh.renderOrder = 17;
        root.add(bMesh);
        bolts.push(bMesh);
        boltMats.push(bMat);
      }

      portals.push({
        group: pg,
        localOffset: portalCoords[i],
        voidLens,
        voidLensMat,
        outerTorus,
        outerTorusMat,
        innerTorus,
        innerTorusMat,
        portalSpriteMesh,
        portalSpriteMat,
        runeDisc,
        mistGlow,
        burstRing,
        burstMat,
        slashRibbon,
        slashGeo,
        slashMat,
        slashPts,
        bolts,
        boltMats,
      });
    }

    // 3. Giant Overhead 3D Sky Magic Circle (below Mage Apex at y = 4.15m)
    const skyCircleGroup = new THREE.Group();
    skyCircleGroup.position.set(0, SKY_CIRCLE_HEIGHT, 0);
    skyCircleGroup.rotation.order = 'YXZ';
    skyCircleGroup.rotation.y = aimYaw;
    skyCircleGroup.rotation.x = 0.06;
    skyCircleGroup.visible = false;
    root.add(skyCircleGroup);

    const skyCircleShadow = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.voidMistTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    skyCircleShadow.scale.setScalar(11.8);
    skyCircleShadow.renderOrder = 10;

    const skyCircleRuneOuter = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.skyOuterTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    skyCircleRuneOuter.position.y = 0.04;
    skyCircleRuneOuter.scale.setScalar(11.4);
    skyCircleRuneOuter.renderOrder = 12;

    const skyCircleRuneInner = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.skyInnerTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    skyCircleRuneInner.position.y = 0.08;
    skyCircleRuneInner.scale.setScalar(7.6);
    skyCircleRuneInner.renderOrder = 13;

    const skyCircleTorus = new THREE.Mesh(
      this.sharedSkyTorusGeo,
      createSoftTorusEnergyMat(0x9333ea, 0xf3e8ff, true),
    );
    skyCircleTorus.position.y = 0.06;
    skyCircleTorus.renderOrder = 14;

    const skyFunnel = new THREE.Mesh(
      this.sharedSkyFunnelGeo,
      createSoftMistCylMat(this.frostMistCylTex, 0x7e22ce, true),
    );
    skyFunnel.position.y = -4.0;
    skyFunnel.scale.set(1.0, 4.05, 1.0);
    skyFunnel.renderOrder = 11;

    const skySpriteMat = createMageSpriteSheetMat(this.sheetTex, {
      additive: true,
      darkHex: 0x3b0764,
      midHex: 0xa855f7,
      coreHex: 0xf3e8ff,
      preserveDarkCores: false,
      coreBoost: 0.72,
      saturationBoost: 1.32,
      haloStrength: 0.22,
      warpAmp: 0.005,
      edgePadX: 0.075,
      edgePadY: 0.075,
      maxRgb: 0.88,
      disableGrazingFade: true,
    });
    const skySpriteEcho = new THREE.Mesh(this.sharedGroundShellGeo, skySpriteMat);
    skySpriteEcho.position.y = -0.08;
    skySpriteEcho.scale.set(9.6 * MAGE_CELL_ASPECT * 0.55, 1.0, 9.6 * 0.55);
    skySpriteEcho.renderOrder = 13;

    skyCircleGroup.add(
      skyCircleShadow,
      skyCircleRuneOuter,
      skyCircleRuneInner,
      skyCircleTorus,
      skySpriteEcho,
      skyFunnel,
    );

    // 4. 5 Staggered Waves of 3D Crystalline Frost Meteors with Curved Descent Ribbons
    const meteors: AstralMeteorNode[] = [];
    for (let w = 0; w < METEOR_WAVE_TIMES.length; w++) {
      const launchBase = METEOR_WAVE_TIMES[w];
      for (let m = 0; m < METEORS_PER_WAVE; m++) {
        const idx = w * METEORS_PER_WAVE + m;
        const baseAngle = (idx / TOTAL_METEORS) * Math.PI * 2 + w * 0.65;
        const landR = m === 0 ? 0.55 + w * 0.24 : 1.9 + ((idx * 17) % 10) * 0.30;
        const spreadX = (((idx * 37) % 11) / 10 - 0.5) * 1.4;
        const spreadZ = (((idx * 53) % 11) / 10 - 0.5) * 1.4;
        const heightJitter = (m % 2) * 0.35;
        const curveArcSide = idx % 2 === 0 ? 1 : -1;

        const endPos = new THREE.Vector3(Math.cos(baseAngle) * landR, 0.12, Math.sin(baseAngle) * landR);
        const startPos = new THREE.Vector3(
          endPos.x - forward.x * 2.25 + spreadX,
          SKY_CIRCLE_HEIGHT + 0.15 + heightJitter,
          endPos.z - forward.z * 2.25 + spreadZ,
        );
        const ctrlPos = new THREE.Vector3()
          .addVectors(startPos, endPos)
          .multiplyScalar(0.5)
          .addScaledVector(right, curveArcSide * 0.68);
        ctrlPos.y += 0.45;

        const mg = new THREE.Group();
        mg.visible = false;
        root.add(mg);

        const rockMat = new THREE.MeshStandardMaterial({
          color: 0x240b4c,
          emissive: 0x6b21a8,
          emissiveIntensity: 0.72,
          roughness: 0.26,
          metalness: 0.62,
          transparent: true,
          opacity: 1,
        });
        const rockMesh = new THREE.Mesh(this.meteorRockGeo, rockMat);
        rockMesh.scale.set(0.88, 0.88, 1.35);

        const fresnelMat = createFresnelVoidShellMat(0x4c1d95, 0xa855f7, 0xf3e8ff, {
          power: 1.9,
          rimBoost: 0.94,
          additive: true,
        });
        const carapaceMesh = new THREE.Mesh(this.meteorCarapaceGeo, fresnelMat);
        carapaceMesh.scale.set(0.95, 0.95, 1.45);

        const coneMat = createSoftGlowVolumeMat(0x9333ea, 0xe9d5ff, true);
        const shellMesh = new THREE.Mesh(this.meteorShellGeo, coneMat);
        shellMesh.position.z = 0.24;

        mg.add(rockMesh, carapaceMesh, shellMesh);

        const trailGeo = createDynamicRibbonGeo(METEOR_TRAIL_SEGS);
        const trailMat = createSoftRibbonMat(0x4c1d95, 0xa855f7, 0xf3e8ff);
        const trailMesh = new THREE.Mesh(trailGeo, trailMat);
        trailMesh.frustumCulled = false;
        trailMesh.visible = false;
        trailMesh.renderOrder = 16;
        root.add(trailMesh);

        const trailPts: THREE.Vector3[] = [];
        for (let k = 0; k <= METEOR_TRAIL_SEGS; k++) trailPts.push(new THREE.Vector3());

        const burstMat = createSoftShockwaveMat(0x9333ea, 0xf3e8ff, true);
        const burstRing = new THREE.Mesh(this.sharedRingGeo, burstMat);
        burstRing.position.set(endPos.x, 0.08, endPos.z);
        burstRing.visible = false;
        burstRing.renderOrder = 13;
        root.add(burstRing);

        const launchTime = launchBase + m * 0.035;
        const impactTime = launchTime + 0.30;
        meteors.push({
          waveIndex: w,
          launchTime,
          impactTime,
          baseAngle,
          landR,
          spreadX,
          spreadZ,
          heightJitter,
          curveArcSide,
          startPos,
          ctrlPos,
          endPos,
          group: mg,
          rockMat,
          fresnelMat,
          coneMat,
          trailMesh,
          trailGeo,
          trailMat,
          trailPts,
          burstRing,
          burstMat,
          groundSynced: false,
        });
      }
    }

    // 5. Ground Frost Mist, Dual Counter-Rotating Rune Seals, Torus Rim, Finisher Dome, Bolts & 14 Multi-Layered 3D Crystal Spires
    const groundFrostMist = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.voidMistTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    groundFrostMist.position.y = 0.03;
    groundFrostMist.renderOrder = 5;

    const groundRuneOuter = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.skyOuterTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    groundRuneOuter.position.y = 0.05;
    groundRuneOuter.renderOrder = 7;

    const groundRuneInner = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.skyInnerTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    groundRuneInner.position.y = 0.06;
    groundRuneInner.renderOrder = 8;

    const groundOuterTorus = new THREE.Mesh(
      this.sharedGroundTorusGeo,
      createSoftTorusEnergyMat(0x7e22ce, 0xe9d5ff, true),
    );
    groundOuterTorus.position.y = 0.09;
    groundOuterTorus.renderOrder = 10;

    const groundSpriteMat = createMageSpriteSheetMat(this.sheetTex, {
      additive: true,
      darkHex: 0x3b0764,
      midHex: 0x9333ea,
      coreHex: 0xf3e8ff,
      preserveDarkCores: false,
      coreBoost: 0.72,
      saturationBoost: 1.32,
      haloStrength: 0.22,
      warpAmp: 0.005,
      edgePadX: 0.075,
      edgePadY: 0.075,
      maxRgb: 0.88,
      disableGrazingFade: true,
    });
    const groundSpriteEcho = new THREE.Mesh(this.sharedGroundShellGeo, groundSpriteMat);
    groundSpriteEcho.position.y = 0.12;
    groundSpriteEcho.renderOrder = 14;

    const finisherDome = new THREE.Mesh(
      this.sharedSphereGeo,
      createFresnelVoidShellMat(0x3b0764, 0xa855f7, 0xf3e8ff, {
        power: 1.95,
        rimBoost: 0.96,
        additive: true,
      }),
    );
    finisherDome.position.y = 0.4;
    finisherDome.visible = false;
    finisherDome.renderOrder = 15;

    const finisherShockOuter = new THREE.Mesh(
      this.sharedRingGeo,
      createSoftShockwaveMat(0x7e22ce, 0xf3e8ff, true),
    );
    finisherShockOuter.position.y = 0.09;
    finisherShockOuter.renderOrder = 12;

    const finisherShockInner = new THREE.Mesh(
      this.sharedRingGeo,
      createSoftShockwaveMat(0xa855f7, 0xfaf5ff, true),
    );
    finisherShockInner.position.y = 0.11;
    finisherShockInner.renderOrder = 13;

    root.add(
      groundFrostMist,
      groundRuneOuter,
      groundRuneInner,
      groundOuterTorus,
      groundSpriteEcho,
      finisherDome,
      finisherShockOuter,
      finisherShockInner,
    );

    const finisherBolts: THREE.Mesh[] = [];
    const finisherBoltMats: THREE.ShaderMaterial[] = [];
    for (let b = 0; b < FINISHER_BOLTS; b++) {
      const bMat = createVolumetricBoltMat(b % 2 === 0 ? 0xa855f7 : 0x7e22ce, 0xf3e8ff);
      const bMesh = new THREE.Mesh(createVolumetricBoltGeo(), bMat);
      bMesh.frustumCulled = false;
      bMesh.visible = false;
      bMesh.renderOrder = 17;
      root.add(bMesh);
      finisherBolts.push(bMesh);
      finisherBoltMats.push(bMat);
    }

    const crystals: CrystalSpireNode[] = [];
    for (let c = 0; c < CRYSTAL_COUNT; c++) {
      const ang = (c / CRYSTAL_COUNT) * Math.PI * 2 + (c % 2) * 0.18;
      const isInner = c < 5;
      const dist = isInner ? 1.45 + (c % 2) * 0.8 : 3.25 + (c % 3) * 1.1;

      const cg = new THREE.Group();
      const pos = new THREE.Vector3(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
      cg.position.copy(pos);
      cg.rotation.set(
        Math.sin(ang) * (0.18 + (c % 3) * 0.11),
        ang,
        -Math.cos(ang) * (0.18 + (c % 3) * 0.11),
      );
      cg.visible = false;

      const outerMat = createFresnelVoidShellMat(0x2e1065, c % 2 === 0 ? 0x7e22ce : 0xa855f7, 0xf3e8ff, {
        power: 1.75,
        innerAlpha: 0.78,
        rimBoost: 0.94,
      });
      const outerMesh = new THREE.Mesh(this.crystalOuterGeo, outerMat);
      outerMesh.renderOrder = 15;

      const innerMat = createSoftGlowVolumeMat(0xa855f7, 0xfaf5ff, true);
      const innerMesh = new THREE.Mesh(this.crystalInnerGeo, innerMat);
      innerMesh.renderOrder = 16;

      cg.add(outerMesh, innerMesh);
      root.add(cg);

      const hScale = isInner ? 1.42 : 0.98 + (c % 3) * 0.26;
      const wScale = 0.88 + (c % 2) * 0.34;
      const eruptStart = isInner ? 3.18 + c * 0.024 : 3.30 + (c - 5) * 0.025;
      crystals.push({
        group: cg,
        outerMat,
        innerMat,
        pos,
        maxScale: new THREE.Vector3(wScale, hScale, wScale),
        eruptStart,
      });
    }

    // 6. Scene-Matched Pooled Lights (zero shader recompiles!)
    const portalLight = new PooledVfxLight(0x9333ea, 0, this.quality !== 'low' ? 10 : 0, 2.0);
    const skyLight = new PooledVfxLight(0xa855f7, 0, this.quality !== 'low' ? 12 : 0, 1.9);
    skyLight.position.set(0, SKY_CIRCLE_HEIGHT + 0.4, 0);
    const impactLight = new PooledVfxLight(0xc084fc, 0, this.quality === 'high' ? 13 : 0, 2.0);
    impactLight.position.set(0, 1.2, 0);
    root.add(portalLight, skyLight, impactLight);

    // 7. True 3D Faceted Frost Crystal Shards (InstancedMesh)
    const shardCount = this.quality === 'high' ? 96 : this.quality === 'medium' ? 56 : 28;
    const shardMat = new THREE.MeshBasicMaterial({
      color: 0xd8b4fe,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const shardMesh = new THREE.InstancedMesh(this.sharedShardGeo, shardMat, shardCount);
    shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    shardMesh.frustumCulled = false;
    shardMesh.renderOrder = 18;
    root.add(shardMesh);

    const shardSeeds = new Float32Array(shardCount * 4);
    for (let i = 0; i < shardCount; i++) {
      shardSeeds[i * 4 + 0] = Math.random() * Math.PI * 2;
      shardSeeds[i * 4 + 1] = 0.8 + Math.random() * 5.8;
      shardSeeds[i * 4 + 2] = 0.7 + Math.random() * 1.1;
      shardSeeds[i * 4 + 3] = Math.random();
    }

    const cast: ActiveAstralCast = {
      options,
      casterStart,
      targetCenter,
      landingSpot,
      groundY,
      aimYaw,
      forward,
      elapsed: 0,
      flags: {
        portalsAudio: false,
        dashHits: [false, false, false, false],
        skyCircleAudio: false,
        waveHits: [false, false, false, false, false],
        finisherHit: false,
      },
      root,
      vfxRig,
      openerVoidSphere,
      openerRing,
      portals,
      skyCircleGroup,
      skyCircleShadow,
      skyCircleRuneOuter,
      skyCircleRuneInner,
      skyCircleTorus,
      skySpriteEcho,
      skySpriteMat,
      skyFunnel,
      meteors,
      groundFrostMist,
      groundRuneOuter,
      groundRuneInner,
      groundOuterTorus,
      groundSpriteEcho,
      groundSpriteMat,
      finisherDome,
      finisherShockOuter,
      finisherShockInner,
      finisherBolts,
      finisherBoltMats,
      crystals,
      portalLight,
      skyLight,
      impactLight,
      shardMesh,
      shardCount,
      shardSeeds,
      motionState: {
        phase: 'portals_open',
        worldPos: casterStart.clone(),
        aimYaw,
        isIFrame: true,
        isInvisibleWarp: false,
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

      if (t >= MAGE_LV50_DURATION) {
        cast.motionState.phase = 'frost_finisher';
        cast.motionState.worldPos.copy(cast.landingSpot);
        cast.motionState.aimYaw = cast.aimYaw;
        cast.motionState.isIFrame = false;
        cast.motionState.isInvisibleWarp = false;
        cast.options.onMotion?.(cast.motionState);
        cast.options.onComplete?.();
        this.cleanupCast(cast);
        this.activeCasts.splice(i, 1);
        continue;
      }

      // Fluid target tracking up until portal choreography concludes at 1.68s
      if (t < 1.68 && cast.options.trackedTarget && cast.options.trackedTarget.state !== 'dead') {
        const tx = cast.options.trackedTarget.position.x;
        const tz = cast.options.trackedTarget.position.z;
        const tGroundY = cast.options.getGroundY
          ? cast.options.getGroundY(tx, tz, cast.options.trackedTarget.position.y + 1.5)
          : cast.groundY;
        const lerpAlpha = 1 - Math.exp(-9.0 * dt);
        cast.targetCenter.x = THREE.MathUtils.lerp(cast.targetCenter.x, tx, lerpAlpha);
        cast.targetCenter.z = THREE.MathUtils.lerp(cast.targetCenter.z, tz, lerpAlpha);
        cast.targetCenter.y = THREE.MathUtils.lerp(cast.targetCenter.y, tGroundY, lerpAlpha);
        cast.groundY = cast.targetCenter.y;
        cast.root.position.copy(cast.targetCenter);

        const dx = cast.targetCenter.x - cast.casterStart.x;
        const dz = cast.targetCenter.z - cast.casterStart.z;
        if (dx * dx + dz * dz > 0.25) {
          const desiredYaw = Math.atan2(dx, dz);
          cast.aimYaw = dampAngle(cast.aimYaw, desiredYaw, 10.0, dt);
          cast.forward.set(Math.sin(cast.aimYaw), 0, Math.cos(cast.aimYaw)).normalize();
          cast.skyCircleGroup.rotation.y = cast.aimYaw;
        }
        cast.landingSpot.copy(
          this.computeSafeStandoffSpot(cast.casterStart, cast.targetCenter, cast.forward, cast.options),
        );
      }

      // Compute Smooth Caster Motion synced to the 4 sequential portals + smooth ascent to sky apex
      let phase: MageLv50BeatKind = 'portals_open';
      let isInvisibleWarp = false;
      const worldPos = cast.motionState.worldPos;
      let motionYaw = cast.aimYaw;
      const apexHoverX = cast.targetCenter.x - cast.forward.x * 0.65;
      const apexHoverZ = cast.targetCenter.z - cast.forward.z * 0.65;

      let activeHopIdx = 0;
      let activePortalIdx: number = PORTAL_WARP_ORDER[0];
      if (t < PORTAL_HOP_TIMES[0]) {
        phase = 'portals_open';
        const firstPortal = cast.portals[PORTAL_WARP_ORDER[0]].localOffset;
        const glideU = easeInOutSine(THREE.MathUtils.clamp(t / PORTAL_HOP_TIMES[0], 0, 1));
        worldPos.set(
          THREE.MathUtils.lerp(cast.casterStart.x, cast.targetCenter.x + firstPortal.x * 0.88, glideU),
          THREE.MathUtils.lerp(cast.casterStart.y, cast.groundY + 0.54 + Math.sin(glideU * Math.PI) * 0.2, glideU),
          THREE.MathUtils.lerp(cast.casterStart.z, cast.targetCenter.z + firstPortal.z * 0.88, glideU),
        );
        // Dive briefly into the opening rift right before the first dimensional jump
        isInvisibleWarp = t >= PORTAL_HOP_TIMES[0] - 0.05;
        motionYaw = Math.atan2(cast.targetCenter.x - worldPos.x, cast.targetCenter.z - worldPos.z);
      } else if (t < PORTAL_HOP_TIMES[3] + PORTAL_HOP_DUR) {
        phase = 'portal_dash';
        activeHopIdx = Math.min(3, Math.floor((t - PORTAL_HOP_TIMES[0]) / PORTAL_HOP_DUR));
        const hopLocal = t - PORTAL_HOP_TIMES[activeHopIdx];
        const hopU = THREE.MathUtils.clamp(hopLocal / PORTAL_HOP_DUR, 0, 1);
        const fromIdx = PORTAL_WARP_ORDER[activeHopIdx];
        const toIdx = PORTAL_WARP_ORDER[(activeHopIdx + 1) % 4];
        activePortalIdx = toIdx;
        const pFrom = cast.portals[fromIdx].localOffset;
        const pTo = cast.portals[toIdx].localOffset;

        if (hopU < 0.32) {
          // Step sharply INTO the current dimensional rift
          const inU = easeInOutSine(hopU / 0.32);
          worldPos.set(
            cast.targetCenter.x + pFrom.x * THREE.MathUtils.lerp(0.68, 0.96, inU),
            cast.groundY + 0.56 + Math.sin(inU * Math.PI * 0.5) * 0.26,
            cast.targetCenter.z + pFrom.z * THREE.MathUtils.lerp(0.68, 0.96, inU),
          );
          motionYaw = Math.atan2(pFrom.x, pFrom.z);
          isInvisibleWarp = hopU > 0.20;
        } else if (hopU < 0.60) {
          // Inside dimension: invisible transit across the arena while astral ribbon & bolts bridge pFrom -> pTo
          const midU = (hopU - 0.32) / 0.28;
          worldPos.set(
            cast.targetCenter.x + THREE.MathUtils.lerp(pFrom.x * 0.96, pTo.x * 0.94, midU),
            cast.groundY + 0.78 + Math.sin(midU * Math.PI) * 0.42,
            cast.targetCenter.z + THREE.MathUtils.lerp(pFrom.z * 0.96, pTo.z * 0.94, midU),
          );
          motionYaw = Math.atan2(cast.targetCenter.x - worldPos.x, cast.targetCenter.z - worldPos.z);
          isInvisibleWarp = true;
        } else {
          // Burst OUT of the opposite dimensional portal facing straight at the target!
          const outU = easeOutCubic((hopU - 0.60) / 0.40);
          worldPos.set(
            cast.targetCenter.x + pTo.x * THREE.MathUtils.lerp(0.94, 0.66, outU),
            cast.groundY + 0.68 - outU * 0.14 + Math.sin(outU * Math.PI) * 0.16,
            cast.targetCenter.z + pTo.z * THREE.MathUtils.lerp(0.94, 0.66, outU),
          );
          motionYaw = Math.atan2(cast.targetCenter.x - worldPos.x, cast.targetCenter.z - worldPos.z);
          isInvisibleWarp = false;
        }
      } else if (t < 3.30) {
        phase = t < 2.40 ? 'sky_circle' : 'meteor_wave';
        const lastPortal = cast.portals[PORTAL_WARP_ORDER[0]].localOffset;
        const ascendU = easeInOutSine(THREE.MathUtils.clamp((t - 1.68) / 0.38, 0, 1));
        isInvisibleWarp = t >= 1.68 && t < 1.74;
        const startAscX = cast.targetCenter.x + lastPortal.x * 0.66;
        const startAscZ = cast.targetCenter.z + lastPortal.z * 0.66;
        const targetApexY = cast.groundY + MAGE_APEX_HEIGHT + Math.sin(t * 1.6) * 0.02;
        worldPos.set(
          THREE.MathUtils.lerp(startAscX, apexHoverX, ascendU),
          THREE.MathUtils.lerp(cast.groundY + 0.56, targetApexY, ascendU),
          THREE.MathUtils.lerp(startAscZ, apexHoverZ, ascendU),
        );
        motionYaw = cast.aimYaw;
      } else {
        phase = 'frost_finisher';
        const landU = easeInOutSine(THREE.MathUtils.clamp((t - 3.30) / 0.62, 0, 1));
        worldPos.set(
          THREE.MathUtils.lerp(apexHoverX, cast.landingSpot.x, landU),
          THREE.MathUtils.lerp(cast.groundY + MAGE_APEX_HEIGHT, cast.landingSpot.y, landU),
          THREE.MathUtils.lerp(apexHoverZ, cast.landingSpot.z, landU),
        );
        motionYaw = cast.aimYaw;
      }

      cast.motionState.phase = phase;
      cast.motionState.aimYaw = dampAngle(cast.motionState.aimYaw, motionYaw, 11.5, dt);
      cast.motionState.isIFrame = t >= 0.18 && t <= 3.38;
      cast.motionState.isInvisibleWarp = isInvisibleWarp;
      cast.options.onMotion?.(cast.motionState);

      if (!cast.flags.portalsAudio && t >= 0.04) {
        cast.flags.portalsAudio = true;
        cast.options.onAudioBeat?.('portals_open', 0);
      }
      for (let h = 0; h < PORTAL_HOP_TIMES.length; h++) {
        if (!cast.flags.dashHits[h] && t >= PORTAL_HOP_TIMES[h] + 0.06) {
          cast.flags.dashHits[h] = true;
          cast.options.onAudioBeat?.('portal_dash', h);
          cast.options.onCameraShake?.(0.05);
          cast.options.onHit?.({
            kind: 'portal_slash',
            waveIndex: h,
            center: cast.targetCenter.clone(),
            radius: 5.2,
            damageMultiplier: 0.6,
            slowMult: 0.75,
            slowSec: 1.5,
            freezeChance: 0,
            freezeSec: 0,
            isCritical: false,
          });
        }
      }
      if (!cast.flags.skyCircleAudio && t >= 1.72) {
        cast.flags.skyCircleAudio = true;
        cast.options.onAudioBeat?.('sky_circle', 0);
      }
      for (let w = 0; w < METEOR_WAVE_TIMES.length; w++) {
        if (!cast.flags.waveHits[w] && t >= METEOR_WAVE_TIMES[w] + 0.24) {
          cast.flags.waveHits[w] = true;
          cast.options.onAudioBeat?.('meteor_wave', w);
          cast.options.onCameraShake?.(0.07);
          cast.options.onHit?.({
            kind: 'meteor_wave',
            waveIndex: w,
            center: cast.targetCenter.clone(),
            radius: 6.8,
            damageMultiplier: 1.1,
            slowMult: 0.45,
            slowSec: 2.5,
            freezeChance: 0.35,
            freezeSec: 1.2,
            isCritical: false,
          });
        }
      }
      if (!cast.flags.finisherHit && t >= 3.24) {
        cast.flags.finisherHit = true;
        cast.options.onAudioBeat?.('frost_finisher', 0);
        cast.options.onCameraShake?.(0.16);
        cast.options.onHit?.({
          kind: 'frost_finisher',
          waveIndex: 0,
          center: cast.targetCenter.clone(),
          radius: 7.5,
          damageMultiplier: 2.0,
          slowMult: 0.35,
          slowSec: 3.0,
          freezeChance: 0.65,
          freezeSec: 1.5,
          isCritical: true,
        });
      }

      // Initial Caster Rift Opener (0.00 - 0.30s)
      const openerIn = smoothstep01(0.01, 0.14, t);
      const openerOut = 1 - smoothstep01(0.20, 0.32, t);
      const openerOp = openerIn * openerOut;
      cast.openerVoidSphere.visible = openerOp > 0.005;
      cast.openerRing.visible = openerOp > 0.005;
      if (cast.openerVoidSphere.visible) {
        cast.openerVoidSphere.scale.setScalar(0.35 + easeOutCubic(openerIn) * 0.72);
        const oMat = cast.openerVoidSphere.material as THREE.ShaderMaterial;
        oMat.uniforms.uOpacity.value = openerOp * 0.78;
        oMat.uniforms.uTime.value = t;

        cast.openerRing.scale.setScalar(0.5 + easeOutCubic(Math.min(1, t / 0.30)) * 2.4);
        const rMat = cast.openerRing.material as THREE.ShaderMaterial;
        rMat.uniforms.uOpacity.value = openerOp * 0.62;
        rMat.uniforms.uTime.value = t;
      }

      // SEQUENTIAL 3D DIMENSIONAL PORTAL OPEN -> CROSS-RIFT WARP STREAK -> EMERGE FLARE -> CLOSE
      let maxPortalOp = 0;
      for (let step = 0; step < PORTAL_WARP_ORDER.length; step++) {
        const pIdx = PORTAL_WARP_ORDER[step];
        const nextIdx = PORTAL_WARP_ORDER[(step + 1) % 4];
        const pn = cast.portals[pIdx];
        const pNext = cast.portals[nextIdx];
        const t0 = PORTAL_HOP_TIMES[step];
        // Keep entry & exit portals overlapping slightly so the warp dimension feels continuous & 3D
        const openIn = smoothstep01(t0 - 0.18, t0 + 0.03, t);
        const closeOut = 1 - smoothstep01(t0 + 0.28, t0 + 0.48, t);
        const portalOp = openIn * closeOut;
        if (portalOp > maxPortalOp) maxPortalOp = portalOp;

        pn.group.visible = portalOp > 0.006;
        if (pn.group.visible) {
          const openEase = easeOutCubic(openIn);
          const shrinkEase = 0.22 + 0.78 * closeOut;
          const pWarp = 1 + 0.055 * Math.sin(t * 11.5 + step * 1.4);
          pn.group.scale.setScalar((0.28 + openEase * 0.94) * shrinkEase * pWarp);

          pn.runeDisc.rotation.z = t * (step % 2 === 0 ? 2.8 : -2.8);
          pn.outerTorus.rotation.z = t * 2.5;
          pn.innerTorus.rotation.z = -t * 3.4;
          pn.innerTorus.rotation.x = Math.sin(t * 5.2 + step) * 0.22;

          // Double pulse: bright flash on dive-in AND bright flash on emergence
          const inFlash =
            t >= t0 + 0.02 && t < t0 + 0.16 ? Math.sin(((t - (t0 + 0.02)) / 0.14) * Math.PI) * 0.34 : 0;
          const outFlash =
            t >= t0 + 0.18 && t < t0 + 0.36 ? Math.sin(((t - (t0 + 0.18)) / 0.18) * Math.PI) * 0.28 : 0;
          const arrivalFlash = inFlash + outFlash;

          pn.voidLensMat.uniforms.uOpacity.value = portalOp * (0.86 + arrivalFlash * 0.45);
          pn.voidLensMat.uniforms.uTime.value = t;
          pn.outerTorusMat.uniforms.uOpacity.value = portalOp * (0.84 + arrivalFlash);
          pn.outerTorusMat.uniforms.uTime.value = t;
          pn.innerTorusMat.uniforms.uOpacity.value = portalOp * (0.78 + arrivalFlash);
          pn.innerTorusMat.uniforms.uTime.value = t;
          (pn.runeDisc.material as THREE.MeshBasicMaterial).opacity = portalOp * (0.72 + arrivalFlash);
          (pn.mistGlow.material as THREE.MeshBasicMaterial).opacity = portalOp * (0.56 + arrivalFlash);

          const pHopU = THREE.MathUtils.clamp((t - (t0 - 0.10)) / (PORTAL_HOP_DUR + 0.12), 0, 1);
          const pFrame = 3.0 + pHopU * 4.0;
          pn.portalSpriteMat.uniforms.uFrameA.value = Math.min(7, Math.floor(pFrame));
          pn.portalSpriteMat.uniforms.uFrameB.value = Math.min(7, Math.floor(pFrame) + 1);
          pn.portalSpriteMat.uniforms.uBlend.value = pFrame - Math.floor(pFrame);
          pn.portalSpriteMat.uniforms.uOpacity.value = portalOp * (0.78 + arrivalFlash);
          pn.portalSpriteMat.uniforms.uTime.value = t;
        }

        // Ground arrival shockwave burst at entry/exit portal
        const burstT = t - (t0 + 0.08);
        if (burstT >= 0 && burstT <= 0.38) {
          const bu = burstT / 0.38;
          pn.burstRing.visible = true;
          pn.burstRing.scale.setScalar(0.5 + easeOutCubic(bu) * 3.15);
          pn.burstMat.uniforms.uOpacity.value = (1 - smoothstep01(0.22, 1.0, bu)) * 0.78;
          pn.burstMat.uniforms.uTime.value = t;
        } else {
          pn.burstRing.visible = false;
        }

        // Luminous Curved 3D Dimensional Warp Streak connecting entry portal -> target -> opposite exit portal!
        const slashLocal = t - (t0 + 0.04);
        const slashOp = slashLocal >= 0 && slashLocal < 0.32 ? Math.sin((slashLocal / 0.32) * Math.PI) : 0;
        pn.slashRibbon.visible = slashOp > 0.01;
        if (pn.slashRibbon.visible) {
          const sweepSide = step % 2 === 0 ? 1 : -1;
          _pA.set(pn.localOffset.x * 0.94, 1.28, pn.localOffset.z * 0.94);
          _pB.set(pNext.localOffset.x * 0.94, 1.24, pNext.localOffset.z * 0.94);
          // Graceful sweeping 3D arc soaring through/over the arena center
          _pCtrl.set(
            (pn.localOffset.x + pNext.localOffset.x) * 0.12 - (pNext.localOffset.z - pn.localOffset.z) * 0.24 * sweepSide,
            1.78 + (step % 2) * 0.48,
            (pn.localOffset.z + pNext.localOffset.z) * 0.12 + (pNext.localOffset.x - pn.localOffset.x) * 0.24 * sweepSide,
          );
          const su = THREE.MathUtils.clamp(slashLocal / 0.26, 0, 1);
          const tailU = Math.max(0, su - 0.68);
          for (let s = 0; s <= SLASH_RIBBON_SEGS; s++) {
            const uu = THREE.MathUtils.lerp(tailU, su, s / SLASH_RIBBON_SEGS);
            evalQuadraticBezier(_pA, _pCtrl, _pB, uu, pn.slashPts[s]);
          }
          updateDynamicCurveRibbon(pn.slashGeo, pn.slashPts, 0.58, 0.06);
          pn.slashMat.uniforms.uOpacity.value = slashOp * 0.92;
          pn.slashMat.uniforms.uTime.value = t;
        }

        const boltOp = slashLocal >= 0 && slashLocal < 0.28 ? (1 - slashLocal / 0.28) : 0;
        for (let b = 0; b < pn.bolts.length; b++) {
          const bm = pn.bolts[b];
          const bMat = pn.boltMats[b];
          bm.visible = boltOp > 0.02;
          if (!bm.visible) continue;
          const bSpread = (b - 1) * 0.42;
          _pA.set(pn.localOffset.x * 0.9, 1.25 + (b - 1) * 0.22, pn.localOffset.z * 0.9);
          _pB.set(pNext.localOffset.x * 0.86 + bSpread * 0.5, 1.05 + (b % 2) * 0.4, pNext.localOffset.z * 0.86 - bSpread * 0.5);
          populateVolumetricBoltGeo(
            bm.geometry,
            _pA,
            _pB,
            PORTAL_BOLT_SEGS,
            0.38,
            0.095,
            1,
            step * 9.3 + b * 3.1 + Math.floor(t * 22),
          );
          bMat.uniforms.uOpacity.value = boltOp * 0.88;
        }
      }

      // Sequential 3D Sky Circle Opening: soft shadow -> outer rune + 3D torus -> inner pentagram -> flared vortex funnel
      const skyVoidIn = smoothstep01(1.68, 1.92, t);
      const skyRuneIn = smoothstep01(1.78, 2.08, t);
      const skyFunnelIn = smoothstep01(1.94, 2.28, t);
      const skyOut = 1 - smoothstep01(3.15, 3.60, t);
      const skyOp = skyVoidIn * skyOut;
      cast.skyCircleGroup.visible = skyOp > 0.005;
      if (cast.skyCircleGroup.visible) {
        const s =
          (0.45 + easeOutCubic(THREE.MathUtils.clamp((t - 1.68) / 0.56, 0, 1)) * 0.65) *
          (1 + 0.025 * Math.sin(t * 7.5));
        cast.skyCircleGroup.scale.setScalar(s);
        cast.skyCircleRuneOuter.rotation.z = -t * 0.72;
        cast.skyCircleRuneInner.rotation.z = t * 1.15;
        cast.skyCircleTorus.rotation.y = t * 0.9;
        cast.skyFunnel.rotation.y = t * 1.45;
        (cast.skyCircleShadow.material as THREE.MeshBasicMaterial).opacity = skyVoidIn * skyOut * 0.62;
        (cast.skyCircleRuneOuter.material as THREE.MeshBasicMaterial).opacity = skyRuneIn * skyOut * 0.72;
        (cast.skyCircleRuneInner.material as THREE.MeshBasicMaterial).opacity = skyRuneIn * skyOut * 0.68;
        const skyTorusMat = cast.skyCircleTorus.material as THREE.ShaderMaterial;
        skyTorusMat.uniforms.uOpacity.value = skyRuneIn * skyOut * 0.74;
        skyTorusMat.uniforms.uTime.value = t;
        const funnelMat = cast.skyFunnel.material as THREE.ShaderMaterial;
        funnelMat.uniforms.uOpacity.value = skyFunnelIn * skyOut * 0.36;
        funnelMat.uniforms.uScrollY.value = -t * 1.75;

        const skyArtFrame = 32.0 + THREE.MathUtils.clamp((t - 1.68) / 1.52, 0, 1) * 15.0;
        const skA = Math.min(47, Math.floor(skyArtFrame));
        const skB = Math.min(47, skA + 1);
        cast.skySpriteEcho.rotation.y = t * 0.85;
        cast.skySpriteMat.uniforms.uFrameA.value = skA;
        cast.skySpriteMat.uniforms.uFrameB.value = skB;
        cast.skySpriteMat.uniforms.uBlend.value = skyArtFrame - Math.floor(skyArtFrame);
        cast.skySpriteMat.uniforms.uOpacity.value = skyRuneIn * skyOut * 0.58;
        cast.skySpriteMat.uniforms.uTime.value = t;
      }

      // Multi-depth 3D Curved 6005.png Volumetric Rig synced strictly to active Lv.50 phase
      let exactFrame = 0;
      let frameMin = 0;
      let frameMax = 79;
      let rigOp = 0;
      let rigScale = 1.0;
      if (t < PORTAL_HOP_TIMES[0]) {
        const u0 = THREE.MathUtils.clamp(t / PORTAL_HOP_TIMES[0], 0, 1);
        exactFrame = u0 * 5.0;
        frameMin = 0;
        frameMax = 5;
        rigOp = smoothstep01(0.02, 0.14, t) * (1 - smoothstep01(0.19, 0.24, t)) * 0.86;
        rigScale = 0.62;
        cast.vfxRig.group.position.set(
          cast.casterStart.x - cast.targetCenter.x,
          1.45,
          cast.casterStart.z - cast.targetCenter.z,
        );
      } else if (t < PORTAL_HOP_TIMES[3] + PORTAL_HOP_DUR) {
        // Strictly localized AT the currently active exit portal
        const hopLocal = THREE.MathUtils.clamp((t - PORTAL_HOP_TIMES[activeHopIdx]) / PORTAL_HOP_DUR, 0, 1);
        const fBase = 6 + activeHopIdx * 6;
        exactFrame = fBase + hopLocal * 5.0;
        frameMin = fBase;
        frameMax = fBase + 5;
        rigOp = Math.sin(hopLocal * Math.PI) * 0.78;
        rigScale = 0.60 + 0.22 * easeOutCubic(hopLocal);
        const pLocal = cast.portals[activePortalIdx].localOffset;
        cast.vfxRig.group.position.set(pLocal.x * 0.72, 1.42, pLocal.z * 0.72);
      } else if (t < 2.40) {
        const su = THREE.MathUtils.clamp((t - 1.68) / 0.72, 0, 1);
        exactFrame = 32 + su * 7.8;
        frameMin = 32;
        frameMax = 39;
        rigOp = smoothstep01(1.68, 1.88, t) * 0.82;
        rigScale = 0.90 + easeOutCubic(su) * 0.14;
        cast.vfxRig.group.position.set(0, 2.75, 0);
      } else if (t < 3.20) {
        const mu = THREE.MathUtils.clamp((t - 2.40) / 0.80, 0, 1);
        exactFrame = 40 + mu * 15.8;
        frameMin = 40;
        frameMax = 55;
        rigOp = 0.84;
        rigScale = 1.04;
        cast.vfxRig.group.position.set(0, 2.70, 0);
      } else {
        const fu = THREE.MathUtils.clamp((t - 3.20) / 0.80, 0, 1);
        exactFrame = 56 + fu * 23.0;
        frameMin = 56;
        frameMax = 79;
        rigOp = (1 - smoothstep01(3.52, 3.98, t)) * 0.90;
        rigScale = 1.06 + easeOutCubic(Math.min(1, fu * 2.2)) * 0.16;
        cast.vfxRig.group.position.set(0, 2.45, 0);
      }
      updateVolumetricSpriteRig(
        cast.vfxRig,
        exactFrame,
        frameMin,
        frameMax,
        rigOp,
        rigScale * (1 + 0.025 * Math.sin(t * 9.5)),
        t,
        camera,
        camera ? _camPos : undefined,
      );

      // 5 Staggered Waves of 3D Crystalline Frost Meteors with Curved Bezier Descent & Trailing 3D Ribbons
      for (let m = 0; m < cast.meteors.length; m++) {
        const met = cast.meteors[m];
        const flt = t - met.launchTime;
        const dur = met.impactTime - met.launchTime;

        if (!met.groundSynced && flt >= -0.05) {
          met.groundSynced = true;
          const landX = cast.targetCenter.x + Math.cos(met.baseAngle) * met.landR;
          const landZ = cast.targetCenter.z + Math.sin(met.baseAngle) * met.landR;
          const slopeDy = cast.options.getGroundY
            ? cast.options.getGroundY(landX, landZ, cast.groundY + 1.5) - cast.groundY
            : 0;
          met.endPos.set(Math.cos(met.baseAngle) * met.landR, slopeDy + 0.12, Math.sin(met.baseAngle) * met.landR);
          met.startPos.set(
            met.endPos.x - cast.forward.x * 2.25 + met.spreadX,
            SKY_CIRCLE_HEIGHT + 0.15 + met.heightJitter,
            met.endPos.z - cast.forward.z * 2.25 + met.spreadZ,
          );
          const rightX = cast.forward.z;
          const rightZ = -cast.forward.x;
          met.ctrlPos.set(
            (met.startPos.x + met.endPos.x) * 0.5 + rightX * met.curveArcSide * 0.68,
            (met.startPos.y + met.endPos.y) * 0.5 + 0.45,
            (met.startPos.z + met.endPos.z) * 0.5 + rightZ * met.curveArcSide * 0.68,
          );
          met.burstRing.position.set(met.endPos.x, slopeDy + 0.08, met.endPos.z);
        }

        if (flt >= 0 && flt <= dur + 0.06) {
          const uMet = THREE.MathUtils.clamp(flt / dur, 0, 1);
          const accel = uMet * uMet * (0.3 + 0.7 * uMet);
          evalQuadraticBezier(met.startPos, met.ctrlPos, met.endPos, accel, _mPos);
          const nextA = Math.min(1, uMet + 0.04);
          const nextAccel = nextA * nextA * (0.3 + 0.7 * nextA);
          evalQuadraticBezier(met.startPos, met.ctrlPos, met.endPos, nextAccel, _nextPos);
          _dir.subVectors(_nextPos, _mPos).normalize();

          met.group.visible = true;
          met.group.position.copy(_mPos);
          met.group.quaternion.setFromUnitVectors(_zFwd, _dir);
          met.group.rotateZ(t * 9.5 + m);

          const alpha = smoothstep01(0.0, 0.14, uMet) * (1 - smoothstep01(0.88, 1.0, uMet));
          met.rockMat.opacity = alpha * 0.94;
          met.fresnelMat.uniforms.uOpacity.value = alpha * 0.80;
          met.fresnelMat.uniforms.uTime.value = t;
          met.coneMat.uniforms.uOpacity.value = alpha * 0.68;
          met.coneMat.uniforms.uTime.value = t;

          // Curved trailing 3D ribbon following the meteor's exact flight path
          met.trailMesh.visible = alpha > 0.01;
          if (met.trailMesh.visible) {
            const tailAccel = Math.max(0, accel - 0.58);
            for (let k = 0; k <= METEOR_TRAIL_SEGS; k++) {
              const ku = THREE.MathUtils.lerp(tailAccel, accel, k / METEOR_TRAIL_SEGS);
              evalQuadraticBezier(met.startPos, met.ctrlPos, met.endPos, ku, _pPt);
              met.trailPts[k].copy(_pPt);
            }
            updateDynamicCurveRibbon(met.trailGeo, met.trailPts, 0.34, 0.03);
            met.trailMat.uniforms.uOpacity.value = alpha * 0.72;
            met.trailMat.uniforms.uTime.value = t;
          }
        } else {
          met.group.visible = false;
          met.trailMesh.visible = false;
        }

        if (t >= met.impactTime) {
          const bt = t - met.impactTime;
          if (bt <= 0.45) {
            const bu = bt / 0.45;
            met.burstRing.visible = true;
            met.burstRing.scale.setScalar(0.5 + easeOutCubic(bu) * 2.5);
            met.burstMat.uniforms.uOpacity.value = (1 - smoothstep01(0.25, 1.0, bu)) * 0.66;
            met.burstMat.uniforms.uTime.value = t;
          } else {
            met.burstRing.visible = false;
          }
        }
      }

      // Ground Frost Mist, Counter-Rotating Seals, Finisher Dome, Bolts & Sequential 3D Crystal Spires
      const frostIn = smoothstep01(2.35, 2.75, t);
      const frostOut = 1 - smoothstep01(3.45, 3.98, t);
      const frostOp = frostIn * frostOut;
      const frostScale =
        (8.0 + easeOutCubic(THREE.MathUtils.clamp((t - 2.35) / 1.1, 0, 1)) * 5.2) *
        (1 + 0.025 * Math.sin(t * 8.0));
      cast.groundFrostMist.scale.setScalar(frostScale);
      cast.groundRuneOuter.scale.setScalar(frostScale * 0.94);
      cast.groundRuneOuter.rotation.z = t * 0.36;
      cast.groundRuneInner.scale.setScalar(frostScale * 0.64);
      cast.groundRuneInner.rotation.z = -t * 0.58;
      (cast.groundFrostMist.material as THREE.MeshBasicMaterial).opacity = frostOp * 0.58;
      (cast.groundRuneOuter.material as THREE.MeshBasicMaterial).opacity = frostOp * 0.62;
      (cast.groundRuneInner.material as THREE.MeshBasicMaterial).opacity = frostOp * 0.56;

      const torusScale = frostScale * 0.088;
      cast.groundOuterTorus.scale.set(torusScale, 1, torusScale);
      const gTorusMat = cast.groundOuterTorus.material as THREE.ShaderMaterial;
      gTorusMat.uniforms.uOpacity.value = frostOp * 0.66;
      gTorusMat.uniforms.uTime.value = t;

      const gEchoOp =
        (smoothstep01(2.38, 2.72, t) * 0.25 + smoothstep01(3.18, 3.30, t) * 0.42) *
        (1 - smoothstep01(3.54, 3.98, t));
      cast.groundSpriteEcho.visible = gEchoOp > 0.006;
      if (cast.groundSpriteEcho.visible) {
        const gf = 56.0 + THREE.MathUtils.clamp((t - 2.38) / 1.60, 0, 1) * 23.0;
        const gfA = Math.min(79, Math.floor(gf));
        const gfB = Math.min(79, gfA + 1);
        cast.groundSpriteEcho.scale.set(frostScale * 0.88 * MAGE_CELL_ASPECT * 0.62, 1.0, frostScale * 0.88 * 0.62);
        cast.groundSpriteEcho.rotation.y = -t * 0.45;
        cast.groundSpriteMat.uniforms.uFrameA.value = gfA;
        cast.groundSpriteMat.uniforms.uFrameB.value = gfB;
        cast.groundSpriteMat.uniforms.uBlend.value = gf - Math.floor(gf);
        cast.groundSpriteMat.uniforms.uOpacity.value = gEchoOp;
        cast.groundSpriteMat.uniforms.uTime.value = t;
      }

      const finIn = smoothstep01(3.20, 3.30, t);
      const finOut = 1 - smoothstep01(3.55, 3.98, t);
      const finOp = finIn * finOut;
      cast.finisherDome.visible = t >= 3.20 && finOp > 0.006;
      if (t >= 3.20) {
        const sw = easeOutCubic(THREE.MathUtils.clamp((t - 3.20) / 0.72, 0, 1));
        cast.finisherDome.scale.setScalar(1.2 + sw * 5.6);
        const domeMat = cast.finisherDome.material as THREE.ShaderMaterial;
        domeMat.uniforms.uOpacity.value = (1 - smoothstep01(3.30, 3.76, t)) * 0.58;
        domeMat.uniforms.uTime.value = t;

        cast.finisherShockOuter.scale.setScalar(0.9 + sw * 7.4);
        (cast.finisherShockOuter.material as THREE.ShaderMaterial).uniforms.uOpacity.value = finOp * 0.70;
        (cast.finisherShockOuter.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

        cast.finisherShockInner.scale.setScalar(0.6 + sw * 5.5);
        (cast.finisherShockInner.material as THREE.ShaderMaterial).uniforms.uOpacity.value = finOp * 0.58;
        (cast.finisherShockInner.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      }

      // Finisher radial 3D volumetric lightning across crystal spires
      const fBoltWindow = smoothstep01(3.20, 3.24, t) * (1 - smoothstep01(3.48, 3.72, t));
      for (let b = 0; b < cast.finisherBolts.length; b++) {
        const bm = cast.finisherBolts[b];
        const bMat = cast.finisherBoltMats[b];
        bm.visible = fBoltWindow > 0.02;
        if (!bm.visible) continue;
        const ang = (b / FINISHER_BOLTS) * Math.PI * 2 + t * 0.9;
        _pA.set(Math.cos(ang) * 0.4, 0.35, Math.sin(ang) * 0.4);
        _pB.set(Math.cos(ang) * 5.2, 1.3 + (b % 3) * 0.75, Math.sin(ang) * 5.2);
        populateVolumetricBoltGeo(
          bm.geometry,
          _pA,
          _pB,
          FINISHER_BOLT_SEGS,
          0.42,
          0.10,
          1,
          b * 7.7 + Math.floor(t * 20),
        );
        bMat.uniforms.uOpacity.value = fBoltWindow * 0.78;
      }

      const crysOut = 1 - smoothstep01(3.60, 3.98, t);
      for (let c = 0; c < cast.crystals.length; c++) {
        const cr = cast.crystals[c];
        const localC = t - cr.eruptStart;
        const cIn = smoothstep01(0.0, 0.16, localC);
        const cOp = cIn * crysOut;
        cr.group.visible = cOp > 0.005;
        if (!cr.group.visible) continue;
        const slopeDy = cast.options.getGroundY
          ? cast.options.getGroundY(cast.targetCenter.x + cr.pos.x, cast.targetCenter.z + cr.pos.z, cast.groundY + 1.5) - cast.groundY
          : 0;
        cr.group.position.y = slopeDy;
        const cGrow = easeOutCubic(cIn);
        const crPulse = 1 + 0.04 * Math.sin(t * 10.0 + c);
        cr.group.scale.set(
          cr.maxScale.x * (0.4 + 0.6 * cGrow) * crPulse,
          cr.maxScale.y * Math.max(0.05, cGrow) * crPulse,
          cr.maxScale.z * (0.4 + 0.6 * cGrow) * crPulse,
        );
        cr.outerMat.uniforms.uOpacity.value = cOp * 0.84;
        cr.outerMat.uniforms.uTime.value = t;
        cr.innerMat.uniforms.uOpacity.value = cOp * 0.70;
        cr.innerMat.uniforms.uTime.value = t;
      }

      // Scene-Matched Dynamic Lights
      if (this.quality !== 'low') {
        cast.portalLight.position.set(
          cast.motionState.worldPos.x - cast.targetCenter.x,
          1.4,
          cast.motionState.worldPos.z - cast.targetCenter.z,
        );
        cast.portalLight.intensity = maxPortalOp * 1.45;
        cast.skyLight.intensity = skyOp * 1.70;
        cast.impactLight.intensity = frostOp * 1.20 + finOp * 1.85;
      } else {
        cast.portalLight.intensity = 0;
        cast.skyLight.intensity = 0;
        cast.impactLight.intensity = 0;
      }

      // 3D Diamond Frost Shards
      const shOp = smoothstep01(0.05, 0.35, t) * (1 - smoothstep01(3.38, 3.96, t));
      (cast.shardMesh.material as THREE.MeshBasicMaterial).opacity = shOp * 0.72;
      for (let s = 0; s < cast.shardCount; s++) {
        const a0 = cast.shardSeeds[s * 4 + 0];
        const r0 = cast.shardSeeds[s * 4 + 1];
        const spd = cast.shardSeeds[s * 4 + 2];
        const ph = cast.shardSeeds[s * 4 + 3];

        const burst = t >= 3.20 ? easeOutCubic(THREE.MathUtils.clamp((t - 3.20) / 0.72, 0, 1)) * 2.4 : 0;
        const ang = a0 + t * (1.5 * spd);
        const rr = r0 + burst;
        const sy =
          t >= 3.20
            ? 0.25 + ph * (1.55 + burst * 1.35)
            : 0.3 + ((ph + t * 0.4 * spd) % 1) * 4.8;

        _pos.set(Math.cos(ang) * rr, sy, Math.sin(ang) * rr);
        _euler.set(t * 2.5 + s, t * 3.1 * spd, s * 0.7);
        _quat.setFromEuler(_euler);
        const sc = 0.55 + 0.65 * ph;
        _scale.set(sc, sc * 1.5, sc);
        _mat4.compose(_pos, _quat, _scale);
        cast.shardMesh.setMatrixAt(s, _mat4);
      }
      cast.shardMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private cleanupCast(cast: ActiveAstralCast): void {
    this.scene.remove(cast.root);
    cast.portalLight.dispose();
    cast.skyLight.dispose();
    cast.impactLight.dispose();
    disposeVolumetricSpriteRig(cast.vfxRig);
    (cast.openerVoidSphere.material as THREE.Material).dispose();
    (cast.openerRing.material as THREE.Material).dispose();
    for (const p of cast.portals) {
      p.voidLensMat.dispose();
      p.outerTorusMat.dispose();
      p.innerTorusMat.dispose();
      p.portalSpriteMat.dispose();
      (p.runeDisc.material as THREE.Material).dispose();
      (p.mistGlow.material as THREE.Material).dispose();
      p.burstMat.dispose();
      p.slashGeo.dispose();
      p.slashMat.dispose();
      for (const bm of p.bolts) bm.geometry.dispose();
      for (const mat of p.boltMats) mat.dispose();
    }
    (cast.skyCircleShadow.material as THREE.Material).dispose();
    (cast.skyCircleRuneOuter.material as THREE.Material).dispose();
    (cast.skyCircleRuneInner.material as THREE.Material).dispose();
    (cast.skyCircleTorus.material as THREE.Material).dispose();
    cast.skySpriteMat.dispose();
    (cast.skyFunnel.material as THREE.Material).dispose();
    for (const met of cast.meteors) {
      met.rockMat.dispose();
      met.fresnelMat.dispose();
      met.coneMat.dispose();
      met.trailGeo.dispose();
      met.trailMat.dispose();
      met.burstMat.dispose();
    }
    (cast.groundFrostMist.material as THREE.Material).dispose();
    (cast.groundRuneOuter.material as THREE.Material).dispose();
    (cast.groundRuneInner.material as THREE.Material).dispose();
    (cast.groundOuterTorus.material as THREE.Material).dispose();
    cast.groundSpriteMat.dispose();
    (cast.finisherDome.material as THREE.Material).dispose();
    (cast.finisherShockOuter.material as THREE.Material).dispose();
    (cast.finisherShockInner.material as THREE.Material).dispose();
    for (const bm of cast.finisherBolts) bm.geometry.dispose();
    for (const mat of cast.finisherBoltMats) mat.dispose();
    for (const c of cast.crystals) {
      c.outerMat.dispose();
      c.innerMat.dispose();
    }
    (cast.shardMesh.material as THREE.Material).dispose();
    cast.shardMesh.dispose();
  }

  public dispose(): void {
    for (const c of this.activeCasts) this.cleanupCast(c);
    this.activeCasts.length = 0;
    this.voidMistTex.dispose();
    this.astralGlowTex.dispose();
    this.portalRuneTex.dispose();
    this.skyOuterTex.dispose();
    this.skyInnerTex.dispose();
    this.frostMistCylTex.dispose();
    this.sharedQuadGeo.dispose();
    this.sharedShellGeo.dispose();
    this.sharedGroundShellGeo.dispose();
    this.sharedGroundGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sharedSphereGeo.dispose();
    this.sharedPortalTorusOuterGeo.dispose();
    this.sharedPortalTorusInnerGeo.dispose();
    this.sharedSkyTorusGeo.dispose();
    this.sharedGroundTorusGeo.dispose();
    this.sharedSkyFunnelGeo.dispose();
    this.meteorRockGeo.dispose();
    this.meteorCarapaceGeo.dispose();
    this.meteorShellGeo.dispose();
    this.crystalOuterGeo.dispose();
    this.crystalInnerGeo.dispose();
    this.sharedShardGeo.dispose();
  }
}
