import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';
import {
  KNIGHT_LV50_SHEET_META,
  KNIGHT_VFX_PALETTE,
  type KnightDebrisSystem,
  type KnightVfxQuality,
  type VolumetricArtCross,
  alignObjectToYaw,
  createCrescentEnergyShaderMat,
  createDynamicRibbonGeo,
  createKnightCraterDecalTexture,
  createKnightDebrisSystem,
  createKnightLightPillarMat,
  createKnightSheetShaderMat,
  createKnightSoftGlowPoolMat,
  createKnightSpriteQuadGeo,
  createSoftRibbonMat,
  createSoftTorusEnergyMat,
  createSwordWaveCrescentGeo,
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

export const KNIGHT_LV50_SHEET_URL = '/assets/aistudio/1798027473096_472fa5cd.webp';

export const KNIGHT_LV50_DURATION = 3.2;
// 6 rapid crossed-X ice-blue slashes matching Rows 0-1 (0..0.78s) + 1 final X-slam at 2.30s = 7 hits
const DANCE_HIT_TIMES = [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 2.3] as const;
const WAVE_LAUNCH_TIMES = [1.46, 1.86, 2.32, 2.54] as const;
const SLASH_SEGS = 12;
const SPARK_COUNT = 60;
const MAX_DEBRIS = 40;
const LV50_MAX_TARGET_RADIUS = 7.5;

export type KnightLv50BeatKind =
  | 'lightning_dance'
  | 'thunder_leap'
  | 'alternating_wave_left'
  | 'alternating_wave_right'
  | 'recover';

export interface KnightLv50HitEvent {
  kind: 'lightning_dance_hit' | 'alternating_lightning_wave';
  hitIndex: number;
  side?: 'left' | 'right';
  center: THREE.Vector3;
  direction: THREE.Vector3;
  radius: number;
  damageMultiplier: number;
  stunSec: number;
  isCritical: boolean;
}

export interface KnightLv50MotionState {
  phase: KnightLv50BeatKind;
  worldPos: THREE.Vector3;
  aimYaw: number;
  isIFrame: boolean;
}

export interface PlayKnightLv50Options {
  caster: THREE.Vector3 | { position: THREE.Vector3 };
  targets?: Array<{ position: THREE.Vector3; state?: string }>;
  trackedTarget?: { position: THREE.Vector3; state?: string } | null;
  aimYaw?: number;
  groundY?: number;
  getGroundY?: (x: number, z: number, refY?: number) => number;
  getLeftHandWorldPos?: (out: THREE.Vector3) => void;
  getRightHandWorldPos?: (out: THREE.Vector3) => void;
  clampGroundPos?: (x: number, z: number) => THREE.Vector3;
  onMotion?: (state: KnightLv50MotionState) => void;
  onHit?: (event: KnightLv50HitEvent) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: KnightLv50BeatKind, idx?: number) => void;
  onComplete?: () => void;
}

interface Wave3DNode {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  yaw: number;
  side: 'left' | 'right';
  launched: boolean;
}

interface ActiveLv50Cast {
  options: PlayKnightLv50Options;
  castOrigin: THREE.Vector3;
  groundY: number;
  aimYaw: number;
  forward: THREE.Vector3;
  elapsed: number;
  flags: {
    danceAudio: boolean;
    leapAudio: boolean;
    recoverAudio: boolean;
    danceHits: boolean[];
    waveHits: boolean[];
  };
  root: THREE.Group;
  // 3D volumetric crossed-plane artwork strictly locked to Knight facing yaw & hand positions
  danceArt: VolumetricArtCross;
  danceMat: THREE.ShaderMaterial;
  burstArt: VolumetricArtCross;
  burstMat: THREE.ShaderMaterial;
  leapArt: VolumetricArtCross;
  leapMat: THREE.ShaderMaterial;
  waveArt: VolumetricArtCross;
  waveMat: THREE.ShaderMaterial;
  groundWaveArt: VolumetricArtCross;
  groundWaveMat: THREE.ShaderMaterial;
  xSlamArt: VolumetricArtCross;
  xSlamMat: THREE.ShaderMaterial;
  diagBeamsArt: VolumetricArtCross;
  diagBeamsMat: THREE.ShaderMaterial;
  runeFlatCard: THREE.Mesh;
  runeFlatMat: THREE.ShaderMaterial;
  // True 3D directional geometry anchored to live Knight pose
  slashRibbonL: THREE.Mesh;
  slashRibbonLGeo: THREE.BufferGeometry;
  slashRibbonLMat: THREE.ShaderMaterial;
  slashPtsL: THREE.Vector3[];
  slashRibbonR: THREE.Mesh;
  slashRibbonRGeo: THREE.BufferGeometry;
  slashRibbonRMat: THREE.ShaderMaterial;
  slashPtsR: THREE.Vector3[];
  leapPillars: THREE.Mesh[];
  leapPillarMats: THREE.ShaderMaterial[];
  waistRing: THREE.Mesh;
  waistRingMat: THREE.ShaderMaterial;
  waveShells: Wave3DNode[];
  diagBeams3D: THREE.Mesh[];
  diagBeam3DMats: THREE.ShaderMaterial[];
  handBolts: THREE.Mesh[];
  handBoltGeos: THREE.BufferGeometry[];
  handBoltMats: THREE.ShaderMaterial[];
  craterDecal: THREE.Mesh;
  craterDecalMat: THREE.MeshBasicMaterial;
  debris: KnightDebrisSystem;
  groundGlow: THREE.Mesh;
  groundGlowMat: THREE.ShaderMaterial;
  sparks: THREE.Points;
  sparkGeo: THREE.BufferGeometry;
  sparkMat: THREE.PointsMaterial;
  sparkBasePos: Float32Array;
  sparkPhase: Float32Array;
  pointLight: PooledVfxLight;
  motionState: KnightLv50MotionState;
}

const _tmpVec = new THREE.Vector3();
const _tmpWorld = new THREE.Vector3();
const _handL = new THREE.Vector3();
const _handR = new THREE.Vector3();
const _handMid = new THREE.Vector3();
const _fallbackL = new THREE.Vector3(0.45, 1.32, 0.55);
const _fallbackR = new THREE.Vector3(-0.45, 1.32, 0.55);
const _boltStart = new THREE.Vector3();
const _boltEnd = new THREE.Vector3();

/**
 * Knight Lv.50 Lightning Dance & Dual Wave — TRUE 3D Directional Artwork Hybrid:
 * - Mounted on intersecting 3D planes locked strictly to the Knight's actual facing yaw (never sideways flat!).
 * - Rapid crossed-X slashes & live 3D ribbons literally originate at the Knight's live left/right hands.
 * - Vertical V-leap lifts 3 real 3D sky-blue pillars + horizontal cyan waist ring directly with the Knight!
 * - Sweeping left/right crescent waves pair painted artwork with forward-pointing 3D crescent shells.
 * - X-beam ground slam & 3 diagonal sky-blue lightning beams plunge physically into a basalt crater!
 */
export class KnightLv50LightningDanceVfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: KnightVfxQuality;
  private readonly casts: ActiveLv50Cast[] = [];
  private readonly sheetTex: THREE.Texture;
  private readonly craterTex: THREE.CanvasTexture;

  private readonly sharedFloorGeo: THREE.PlaneGeometry;
  private readonly sharedDanceGeo: THREE.PlaneGeometry;
  private readonly sharedBurstGeo: THREE.PlaneGeometry;
  private readonly sharedLeapGeo: THREE.PlaneGeometry;
  private readonly sharedWaveGeo: THREE.PlaneGeometry;
  private readonly sharedImpactGeo: THREE.PlaneGeometry;
  private readonly sharedFlatRuneGeo: THREE.PlaneGeometry;
  private readonly sharedPillarGeo: THREE.CylinderGeometry;
  private readonly sharedRingGeo: THREE.TorusGeometry;
  private readonly sharedCrescentGeo: THREE.BufferGeometry;
  private readonly sharedRockGeo: THREE.DodecahedronGeometry;

  constructor(scene: THREE.Scene, quality: KnightVfxQuality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.sheetTex = loadKnightSpriteSheetTexture(KNIGHT_LV50_SHEET_URL);
    this.craterTex = createKnightCraterDecalTexture('rgba(56, 189, 248, 0.9)');

    const asp = KNIGHT_LV50_SHEET_META.aspect;
    this.sharedFloorGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedFloorGeo.rotateX(-Math.PI / 2);

    this.sharedDanceGeo = createKnightSpriteQuadGeo(4.6 * asp, 4.6, true);
    this.sharedBurstGeo = createKnightSpriteQuadGeo(4.2 * asp, 4.2, false);
    this.sharedLeapGeo = createKnightSpriteQuadGeo(5.2 * asp, 5.2, true);
    this.sharedWaveGeo = createKnightSpriteQuadGeo(5.4 * asp, 5.4, true);
    this.sharedImpactGeo = createKnightSpriteQuadGeo(5.8 * asp, 5.8, true);
    this.sharedFlatRuneGeo = new THREE.PlaneGeometry(6.0, 6.0);
    this.sharedFlatRuneGeo.rotateX(-Math.PI / 2);

    this.sharedPillarGeo = new THREE.CylinderGeometry(0.32, 0.65, 6.8, 16, 1, true);
    this.sharedRingGeo = new THREE.TorusGeometry(1.45, 0.09, 10, 48);
    this.sharedCrescentGeo = createSwordWaveCrescentGeo(0.75, 2.05, Math.PI * 0.95, 28, 0.22);
    this.sharedRockGeo = new THREE.DodecahedronGeometry(0.19, 0);
  }

  public setQuality(q: KnightVfxQuality): void {
    this.quality = q;
  }

  public hasActiveVfx(): boolean {
    return this.casts.length > 0;
  }

  public playKnightSkill50(options: PlayKnightLv50Options): void {
    ensureKnightSheetLoaded(this.sheetTex);
    const castOrigin = resolveVecOrPos(options.caster, new THREE.Vector3());
    const groundY = options.getGroundY
      ? options.getGroundY(castOrigin.x, castOrigin.z, castOrigin.y)
      : options.groundY ?? castOrigin.y;

    let aimYaw = options.aimYaw ?? 0;
    const initTarget = findNearestTargetInRadius(
      castOrigin,
      LV50_MAX_TARGET_RADIUS,
      options.trackedTarget,
      options.targets,
    );
    if (initTarget) {
      const dx = initTarget.position.x - castOrigin.x;
      const dz = initTarget.position.z - castOrigin.z;
      if (dx * dx + dz * dz > 0.04) aimYaw = Math.atan2(dx, dz);
    }
    const forward = new THREE.Vector3(Math.sin(aimYaw), 0, Math.cos(aimYaw));

    const root = new THREE.Group();
    root.position.set(castOrigin.x, groundY, castOrigin.z);
    this.scene.add(root);

    // 1. Directional 3D crossed-plane painted artwork layers
    const danceMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV50_SHEET_META, {
      additive: true,
      stripKnight: 1.0,
      maskCenter: [0.36, 0.44],
      maskRadii: [0.14, 0.3],
      maskStrength: 0.78,
      edgeFeather: 0.08,
      bottomFeather: 0.04,
      brightness: 1.2,
    });
    const danceArt = createVolumetricArtCross(this.sharedDanceGeo, danceMat, [0, 0.62, -0.62], 14);
    danceArt.group.visible = false;
    root.add(danceArt.group);

    const burstMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV50_SHEET_META, {
      additive: true,
      stripKnight: 0.0,
      edgeFeather: 0.1,
      bottomFeather: 0.06,
      brightness: 1.22,
    });
    const burstArt = createVolumetricArtCross(this.sharedBurstGeo, burstMat, [0, 0.68, -0.68], 16);
    burstArt.group.visible = false;
    root.add(burstArt.group);

    const leapMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV50_SHEET_META, {
      additive: true,
      stripKnight: 1.0,
      maskCenter: [0.5, 0.38],
      maskRadii: [0.12, 0.28],
      maskStrength: 0.85,
      edgeFeather: 0.08,
      bottomFeather: 0.04,
      brightness: 1.2,
    });
    const leapArt = createVolumetricArtCross(this.sharedLeapGeo, leapMat, [0, 0.65, -0.65], 14);
    leapArt.group.visible = false;
    root.add(leapArt.group);

    const waveMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV50_SHEET_META, {
      additive: true,
      stripKnight: 1.0,
      maskCenter: [0.54, 0.42],
      maskRadii: [0.13, 0.3],
      maskStrength: 0.78,
      edgeFeather: 0.08,
      bottomFeather: 0.04,
      brightness: 1.2,
    });
    const waveArt = createVolumetricArtCross(this.sharedWaveGeo, waveMat, [0, 0.58, -0.58], 14);
    waveArt.group.visible = false;
    root.add(waveArt.group);

    const groundWaveMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV50_SHEET_META, {
      additive: false,
      stripKnight: 0.0,
      edgeFeather: 0.09,
      bottomFeather: 0.05,
      brightness: 1.15,
    });
    const groundWaveArt = createVolumetricArtCross(this.sharedImpactGeo, groundWaveMat, [0, 0.6, -0.6], 14);
    groundWaveArt.group.visible = false;
    root.add(groundWaveArt.group);

    const xSlamMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV50_SHEET_META, {
      additive: false,
      stripKnight: 0.0,
      edgeFeather: 0.09,
      bottomFeather: 0.05,
      brightness: 1.14,
      contrast: 1.05,
    });
    const xSlamArt = createVolumetricArtCross(this.sharedImpactGeo, xSlamMat, [0, 0.6, -0.6], 16);
    xSlamArt.group.visible = false;
    root.add(xSlamArt.group);

    const diagBeamsMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV50_SHEET_META, {
      additive: false,
      stripKnight: 0.0,
      edgeFeather: 0.09,
      bottomFeather: 0.05,
      brightness: 1.16,
    });
    const diagBeamsArt = createVolumetricArtCross(this.sharedImpactGeo, diagBeamsMat, [0, 0.58, -0.58], 17);
    diagBeamsArt.group.visible = false;
    root.add(diagBeamsArt.group);

    const runeFlatMat = createKnightSheetShaderMat(this.sheetTex, KNIGHT_LV50_SHEET_META, {
      additive: true,
      stripKnight: 0.6,
      cropUv: [0.06, 0.02, 0.94, 0.44],
      ovalFeather: 0.28,
      edgeFeather: 0.08,
      bottomFeather: 0.05,
      brightness: 1.28,
    });
    const runeFlatCard = new THREE.Mesh(this.sharedFlatRuneGeo, runeFlatMat);
    runeFlatCard.position.y = 0.06;
    runeFlatCard.visible = false;
    runeFlatCard.renderOrder = 5;
    root.add(runeFlatCard);

    // 2. Live hand-tracked 3D slash ribbons
    const slashRibbonLGeo = createDynamicRibbonGeo(SLASH_SEGS);
    const slashRibbonLMat = createSoftRibbonMat(
      KNIGHT_VFX_PALETTE.cyanDeep,
      KNIGHT_VFX_PALETTE.cyanBright,
      KNIGHT_VFX_PALETTE.iceWhite,
    );
    const slashRibbonL = new THREE.Mesh(slashRibbonLGeo, slashRibbonLMat);
    slashRibbonL.frustumCulled = false;
    slashRibbonL.visible = false;
    slashRibbonL.renderOrder = 17;
    root.add(slashRibbonL);

    const slashRibbonRGeo = createDynamicRibbonGeo(SLASH_SEGS);
    const slashRibbonRMat = createSoftRibbonMat(
      KNIGHT_VFX_PALETTE.cyanMid,
      KNIGHT_VFX_PALETTE.cyanCore,
      KNIGHT_VFX_PALETTE.iceWhite,
    );
    const slashRibbonR = new THREE.Mesh(slashRibbonRGeo, slashRibbonRMat);
    slashRibbonR.frustumCulled = false;
    slashRibbonR.visible = false;
    slashRibbonR.renderOrder = 17;
    root.add(slashRibbonR);

    // 3. Three true 3D vertical sky-blue pillars + horizontal cyan waist ring during V-leap
    const leapPillars: THREE.Mesh[] = [];
    const leapPillarMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < 3; i++) {
      const pMat = createKnightLightPillarMat(
        KNIGHT_VFX_PALETTE.cyanBright,
        KNIGHT_VFX_PALETTE.iceWhite,
      );
      const pMesh = new THREE.Mesh(this.sharedPillarGeo, pMat);
      pMesh.visible = false;
      pMesh.renderOrder = 15;
      root.add(pMesh);
      leapPillars.push(pMesh);
      leapPillarMats.push(pMat);
    }

    const waistRingMat = createSoftTorusEnergyMat(
      KNIGHT_VFX_PALETTE.cyanBright,
      KNIGHT_VFX_PALETTE.iceWhite,
      true,
    );
    const waistRing = new THREE.Mesh(this.sharedRingGeo, waistRingMat);
    waistRing.visible = false;
    waistRing.renderOrder = 16;
    root.add(waistRing);

    // 4. Forward-aligned 3D crescent wave shells launched strictly along aimYaw
    const waveShells: Wave3DNode[] = [];
    for (let i = 0; i < WAVE_LAUNCH_TIMES.length; i++) {
      const side: 'left' | 'right' = i % 2 === 0 ? 'left' : 'right';
      const wMat = createCrescentEnergyShaderMat(
        side === 'left' ? KNIGHT_VFX_PALETTE.cyanBright : KNIGHT_VFX_PALETTE.cyanCore,
        KNIGHT_VFX_PALETTE.iceWhite,
        true,
      );
      const wMesh = new THREE.Mesh(this.sharedCrescentGeo, wMat);
      wMesh.rotation.order = 'YXZ';
      wMesh.visible = false;
      wMesh.renderOrder = 16;
      root.add(wMesh);
      waveShells.push({
        mesh: wMesh,
        mat: wMat,
        origin: new THREE.Vector3(),
        dir: forward.clone(),
        yaw: aimYaw,
        side,
        launched: false,
      });
    }

    // 5. Three true 3D tilted diagonal sky-blue lightning beams plunging into crater
    const diagBeams3D: THREE.Mesh[] = [];
    const diagBeam3DMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < 3; i++) {
      const m = createKnightLightPillarMat(
        KNIGHT_VFX_PALETTE.cyanBright,
        KNIGHT_VFX_PALETTE.iceWhite,
      );
      const mesh = new THREE.Mesh(this.sharedPillarGeo, m);
      mesh.rotation.order = 'YXZ';
      mesh.visible = false;
      mesh.renderOrder = 16;
      root.add(mesh);
      diagBeams3D.push(mesh);
      diagBeam3DMats.push(m);
    }

    // 6. Volumetric hand lightning bolts connecting raised hands & energy arcs
    const handBolts: THREE.Mesh[] = [];
    const handBoltGeos: THREE.BufferGeometry[] = [];
    const handBoltMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < 4; i++) {
      const bGeo = createVolumetricBoltGeo();
      const bMat = createVolumetricBoltMat(
        i % 2 === 0 ? KNIGHT_VFX_PALETTE.cyanBright : KNIGHT_VFX_PALETTE.goldCore,
        KNIGHT_VFX_PALETTE.iceWhite,
      );
      const bMesh = new THREE.Mesh(bGeo, bMat);
      bMesh.frustumCulled = false;
      bMesh.visible = false;
      bMesh.renderOrder = 18;
      root.add(bMesh);
      handBolts.push(bMesh);
      handBoltGeos.push(bGeo);
      handBoltMats.push(bMat);
    }

    // 7. Dark scorched crater decal + tumbling physical 3D basalt debris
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

    // 8. Ground bounce glow pool + sparks + dynamic PointLight
    const groundGlowMat = createKnightSoftGlowPoolMat(
      KNIGHT_VFX_PALETTE.cyanBright,
      KNIGHT_VFX_PALETTE.iceWhite,
    );
    const groundGlow = new THREE.Mesh(this.sharedFloorGeo, groundGlowMat);
    groundGlow.position.y = 0.04;
    groundGlow.renderOrder = 3;
    root.add(groundGlow);

    const sparkPos = new Float32Array(SPARK_COUNT * 3);
    const sparkBasePos = new Float32Array(SPARK_COUNT * 3);
    const sparkPhase = new Float32Array(SPARK_COUNT);
    for (let i = 0; i < SPARK_COUNT; i++) {
      const ang = (i / SPARK_COUNT) * Math.PI * 2 + Math.random() * 0.4;
      const rad = 0.8 + Math.random() * 3.1;
      const h = 0.2 + Math.random() * 3.8;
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
      color: KNIGHT_VFX_PALETTE.cyanCore,
      size: 0.14,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    sparks.frustumCulled = false;
    root.add(sparks);

    const pointLight = new PooledVfxLight(KNIGHT_VFX_PALETTE.cyanBright, 0, 16, 1.5);
    pointLight.position.set(0, 2.2, 0);
    root.add(pointLight);

    this.casts.push({
      options,
      castOrigin: castOrigin.clone(),
      groundY,
      aimYaw,
      forward,
      elapsed: 0,
      flags: {
        danceAudio: false,
        leapAudio: false,
        recoverAudio: false,
        danceHits: DANCE_HIT_TIMES.map(() => false),
        waveHits: WAVE_LAUNCH_TIMES.map(() => false),
      },
      root,
      danceArt,
      danceMat,
      burstArt,
      burstMat,
      leapArt,
      leapMat,
      waveArt,
      waveMat,
      groundWaveArt,
      groundWaveMat,
      xSlamArt,
      xSlamMat,
      diagBeamsArt,
      diagBeamsMat,
      runeFlatCard,
      runeFlatMat,
      slashRibbonL,
      slashRibbonLGeo,
      slashRibbonLMat,
      slashPtsL: Array.from({ length: SLASH_SEGS }, () => new THREE.Vector3()),
      slashRibbonR,
      slashRibbonRGeo,
      slashRibbonRMat,
      slashPtsR: Array.from({ length: SLASH_SEGS }, () => new THREE.Vector3()),
      leapPillars,
      leapPillarMats,
      waistRing,
      waistRingMat,
      waveShells,
      diagBeams3D,
      diagBeam3DMats,
      handBolts,
      handBoltGeos,
      handBoltMats,
      craterDecal,
      craterDecalMat,
      debris,
      groundGlow,
      groundGlowMat,
      sparks,
      sparkGeo,
      sparkMat,
      sparkBasePos,
      sparkPhase,
      pointLight,
      motionState: {
        phase: 'lightning_dance',
        worldPos: castOrigin.clone(),
        aimYaw,
        isIFrame: true,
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

      const livePos = resolveVecOrPos(cast.options.caster, cast.castOrigin);
      cast.groundY = cast.options.getGroundY
        ? cast.options.getGroundY(cast.castOrigin.x, cast.castOrigin.z, livePos.y)
        : cast.options.groundY ?? livePos.y;
      cast.root.position.set(cast.castOrigin.x, cast.groundY, cast.castOrigin.z);

      if (t < 2.25) {
        const liveTarget = findNearestTargetInRadius(
          cast.castOrigin,
          LV50_MAX_TARGET_RADIUS,
          cast.options.trackedTarget,
          cast.options.targets,
        );
        if (liveTarget) {
          const dx = liveTarget.position.x - cast.castOrigin.x;
          const dz = liveTarget.position.z - cast.castOrigin.z;
          if (dx * dx + dz * dz > 0.08) {
            cast.aimYaw = dampAngle(cast.aimYaw, Math.atan2(dx, dz), 10, dt);
            cast.forward.set(Math.sin(cast.aimYaw), 0, Math.cos(cast.aimYaw));
          }
        }
      }

      // Compute exact in-place vertical leap liftY matching ds_valkyrie_judgement (0.78..1.38s)
      let liftY = 0;
      let phase: KnightLv50BeatKind;
      if (t < 0.78) {
        phase = 'lightning_dance';
      } else if (t < 1.38) {
        phase = 'thunder_leap';
        liftY = Math.sin(((t - 0.78) / 0.6) * Math.PI) * 2.35;
      } else if (t < 2.22) {
        phase = t < 1.8 ? 'alternating_wave_left' : 'alternating_wave_right';
      } else if (t < 2.86) {
        phase = Math.floor((t - 2.22) / 0.22) % 2 === 0 ? 'alternating_wave_left' : 'alternating_wave_right';
      } else {
        phase = 'recover';
      }

      cast.motionState.worldPos.set(cast.castOrigin.x, cast.groundY + liftY, cast.castOrigin.z);
      cast.motionState.phase = phase;
      cast.motionState.aimYaw = cast.aimYaw;
      cast.motionState.isIFrame = t <= 2.75;
      cast.options.onMotion?.(cast.motionState);

      // Live character hand sockets in root-local space (100% pose-accurate!)
      readHandLocalSafe(
        cast.options.getLeftHandWorldPos,
        cast.root.position,
        cast.aimYaw,
        _fallbackL,
        _handL,
        _tmpWorld,
      );
      readHandLocalSafe(
        cast.options.getRightHandWorldPos,
        cast.root.position,
        cast.aimYaw,
        _fallbackR,
        _handR,
        _tmpWorld,
      );
      _handMid.addVectors(_handL, _handR).multiplyScalar(0.5);

      const leftX = Math.cos(cast.aimYaw);
      const leftZ = -Math.sin(cast.aimYaw);

      // Audio & exact 7-hit + 4-wave damage sync
      if (!cast.flags.danceAudio && t >= 0.03) {
        cast.flags.danceAudio = true;
        cast.options.onAudioBeat?.('lightning_dance', 0);
      }
      if (!cast.flags.leapAudio && t >= 0.78) {
        cast.flags.leapAudio = true;
        cast.options.onAudioBeat?.('thunder_leap', 0);
      }
      if (!cast.flags.recoverAudio && t >= 2.86) {
        cast.flags.recoverAudio = true;
        cast.options.onAudioBeat?.('recover', 0);
      }

      for (let i = 0; i < DANCE_HIT_TIMES.length; i++) {
        if (!cast.flags.danceHits[i] && t >= DANCE_HIT_TIMES[i]) {
          cast.flags.danceHits[i] = true;
          cast.options.onCameraShake?.(i === 6 ? 0.42 : 0.16);
          if (i === 6) {
            triggerKnightDebrisBurst(
              cast.debris,
              cast.forward.x * 1.65,
              0,
              cast.forward.z * 1.65,
              t,
              0,
              32,
              2.6,
              6.4,
              4.2,
              8.0,
              0.9,
              1.05,
            );
          }
          const hitCenter = cast.castOrigin
            .clone()
            .addScaledVector(cast.forward, i === 6 ? 2.1 : 1.7);
          hitCenter.y = cast.options.getGroundY
            ? cast.options.getGroundY(hitCenter.x, hitCenter.z, cast.groundY)
            : cast.groundY;
          cast.options.onHit?.({
            kind: 'lightning_dance_hit',
            hitIndex: i,
            center: hitCenter,
            direction: cast.forward.clone(),
            radius: i === 6 ? 3.8 : 2.9,
            damageMultiplier: i === 6 ? 1.38 : 0.64,
            stunSec: i === 6 ? 0.62 : 0.16,
            isCritical: i === 6 || i === 5,
          });
        }
      }

      for (let i = 0; i < WAVE_LAUNCH_TIMES.length; i++) {
        if (!cast.flags.waveHits[i] && t >= WAVE_LAUNCH_TIMES[i]) {
          cast.flags.waveHits[i] = true;
          const sh = cast.waveShells[i];
          sh.launched = true;
          sh.yaw = cast.aimYaw;
          sh.dir.copy(cast.forward);
          const handRef = sh.side === 'left' ? _handL : _handR;
          sh.origin.set(handRef.x * 0.55, 0.72, handRef.z * 0.55);
          cast.options.onAudioBeat?.(
            sh.side === 'left' ? 'alternating_wave_left' : 'alternating_wave_right',
            i,
          );
          cast.options.onCameraShake?.(0.24);
          const center = cast.castOrigin.clone().addScaledVector(cast.forward, 2.4 + i * 0.65);
          center.y = cast.options.getGroundY
            ? cast.options.getGroundY(center.x, center.z, cast.groundY)
            : cast.groundY;
          cast.options.onHit?.({
            kind: 'alternating_lightning_wave',
            hitIndex: i,
            side: sh.side,
            center,
            direction: cast.forward.clone(),
            radius: 3.1,
            damageMultiplier: i === 3 ? 1.25 : 0.92,
            stunSec: i === 3 ? 0.45 : 0.22,
            isCritical: i === 3,
          });
        }
      }

      // 1. Rapid crossed-X sky-blue slashes (f1..f13) + live hand-tracked 3D slash ribbons
      if (t >= 0.03 && t <= 0.8) {
        const u = (t - 0.03) / 0.77;
        const op = smoothstep01(0, 0.1, u) * (1 - smoothstep01(0.84, 1.0, u));
        cast.danceArt.group.visible = op > 0.01;
        cast.danceArt.group.position.set(_handMid.x * 0.5, -0.25, _handMid.z * 0.5);
        cast.danceArt.group.scale.setScalar(0.95 + Math.sin(u * Math.PI) * 0.14);
        alignObjectToYaw(cast.danceArt.group, cast.aimYaw);
        setKnightSheetFrame(cast.danceMat, 1 + u * 12, 1, 13);
        cast.danceMat.uniforms.uOpacity.value = op * 0.96;

        // Twin crossed 3D slash ribbons strictly forward out of left & right hands
        const pulse = Math.abs(Math.sin(u * Math.PI * 6));
        cast.slashRibbonL.visible = op > 0.02;
        cast.slashRibbonR.visible = op > 0.02;
        for (let i = 0; i < SLASH_SEGS; i++) {
          const s = i / (SLASH_SEGS - 1);
          const fwd = 0.25 + s * 2.3;
          const diag = (s - 0.5) * 2.1;
          cast.slashPtsL[i].set(
            _handL.x * (1 - s * 0.5) + cast.forward.x * fwd + leftX * diag * 0.42,
            _handL.y + diag * 0.35 + Math.sin(t * 28 + s * 3) * 0.15,
            _handL.z * (1 - s * 0.5) + cast.forward.z * fwd + leftZ * diag * 0.42,
          );
          cast.slashPtsR[i].set(
            _handR.x * (1 - s * 0.5) + cast.forward.x * fwd - leftX * diag * 0.42,
            _handR.y - diag * 0.35 + Math.cos(t * 28 + s * 3) * 0.15,
            _handR.z * (1 - s * 0.5) + cast.forward.z * fwd - leftZ * diag * 0.42,
          );
        }
        updateDynamicCurveRibbon(cast.slashRibbonLGeo, cast.slashPtsL, 0.32 + pulse * 0.22, 0.04);
        updateDynamicCurveRibbon(cast.slashRibbonRGeo, cast.slashPtsR, 0.32 + pulse * 0.22, 0.04);
        cast.slashRibbonLMat.uniforms.uOpacity.value = op * 0.85;
        cast.slashRibbonRMat.uniforms.uOpacity.value = op * 0.85;
      } else {
        cast.danceArt.group.visible = false;
        cast.slashRibbonL.visible = false;
        cast.slashRibbonR.visible = false;
      }

      // 2. Pure X-slash starburst detonation (f14..f19) locked strictly to hand midpoint & aimYaw
      const flareEnv = t >= 0.56 && t <= 0.9 ? Math.sin(((t - 0.56) / 0.34) * Math.PI) : 0;
      cast.burstArt.group.visible = flareEnv > 0.02;
      if (cast.burstArt.group.visible) {
        const u = (t - 0.56) / 0.34;
        cast.burstArt.group.position.set(
          _handMid.x * 0.7 + cast.forward.x * 0.7,
          Math.max(1.2, _handMid.y),
          _handMid.z * 0.7 + cast.forward.z * 0.7,
        );
        cast.burstArt.group.scale.setScalar(0.82 + easeOutCubic(u) * 0.5);
        alignObjectToYaw(cast.burstArt.group, cast.aimYaw);
        setKnightSheetFrame(cast.burstMat, 14 + u * 5, 14, 19);
        cast.burstMat.uniforms.uOpacity.value = flareEnv * 0.96;
      }

      // 3. Vertical V-leap: 3 true 3D sky-blue pillars + horizontal cyan waist ring + painted f20..f30
      if (t >= 0.78 && t <= 1.44) {
        const u = (t - 0.78) / 0.66;
        const op = smoothstep01(0, 0.14, u) * (1 - smoothstep01(0.82, 1.0, u));
        cast.leapArt.group.visible = op > 0.01;
        cast.leapArt.group.position.set(0, liftY * 0.52 - 0.2, 0);
        cast.leapArt.group.scale.setScalar(0.95 + Math.sin(u * Math.PI) * 0.18);
        alignObjectToYaw(cast.leapArt.group, cast.aimYaw);
        setKnightSheetFrame(cast.leapMat, 20 + u * 10, 20, 30);
        cast.leapMat.uniforms.uOpacity.value = op * 0.94;

        // 3 parallel 3D vertical sky pillars aligned laterally relative to the Knight's shoulders!
        for (let i = 0; i < 3; i++) {
          const lat = (i - 1) * 1.45;
          cast.leapPillars[i].visible = op > 0.02;
          cast.leapPillars[i].position.set(leftX * lat, 3.3 + liftY * 0.2, leftZ * lat);
          const sc = 0.58 + op * 0.42;
          cast.leapPillars[i].scale.set(sc, 0.95 + op * 0.2, sc);
          cast.leapPillarMats[i].uniforms.uOpacity.value = op * 0.58;
          cast.leapPillarMats[i].uniforms.uTime.value = t;
        }

        // Spinning 3D cyan waist ring rising with the leaping Knight
        cast.waistRing.visible = op > 0.02;
        cast.waistRing.position.set(0, liftY + 1.15, 0);
        cast.waistRing.rotation.set(Math.PI * 0.5, 0, t * 8.5);
        cast.waistRing.scale.setScalar(0.95 + Math.sin(u * Math.PI) * 0.48);
        cast.waistRingMat.uniforms.uOpacity.value = op * 0.88;
      } else {
        cast.leapArt.group.visible = false;
        cast.waistRing.visible = false;
        for (let i = 0; i < 3; i++) cast.leapPillars[i].visible = false;
      }

      // 4. Sweeping left/right crescent waves (f31..f42, f48..f58) locked to Knight yaw & hands
      if (t >= 1.38 && t <= 2.24) {
        const isRight = t >= 1.8;
        const u = isRight ? (t - 1.8) / 0.44 : (t - 1.38) / 0.42;
        const op = smoothstep01(0, 0.12, u) * (1 - smoothstep01(0.78, 1.0, u));
        const handRef = isRight ? _handR : _handL;
        cast.waveArt.group.visible = op > 0.01;
        cast.waveArt.group.position.set(
          handRef.x * 0.45 + cast.forward.x * 0.65,
          -0.32,
          handRef.z * 0.45 + cast.forward.z * 0.65,
        );
        cast.waveArt.group.scale.setScalar(1.0 + Math.sin(u * Math.PI) * 0.14);
        alignObjectToYaw(cast.waveArt.group, cast.aimYaw);
        if (isRight) {
          cast.waveMat.uniforms.uMaskCenter.value.set(0.42, 0.42);
          setKnightSheetFrame(cast.waveMat, 48 + u * 10, 48, 58);
        } else {
          cast.waveMat.uniforms.uMaskCenter.value.set(0.58, 0.42);
          setKnightSheetFrame(cast.waveMat, 31 + u * 11, 31, 42);
        }
        cast.waveMat.uniforms.uOpacity.value = op * 0.96;
      } else {
        cast.waveArt.group.visible = false;
      }

      // 4 forward-pointing 3D crescent wave shells slicing straight out along Knight's facing direction!
      for (let i = 0; i < cast.waveShells.length; i++) {
        const sh = cast.waveShells[i];
        if (sh.launched) {
          const wt = t - WAVE_LAUNCH_TIMES[i];
          if (wt >= 0 && wt <= 0.65) {
            const wu = wt / 0.65;
            const d = easeOutCubic(wu) * 5.2;
            const op = smoothstep01(0, 0.14, wu) * (1 - smoothstep01(0.6, 1.0, wu));
            const latSign = sh.side === 'left' ? 1 : -1;
            sh.mesh.visible = op > 0.01;
            sh.mesh.position.set(
              sh.origin.x + sh.dir.x * d + leftX * latSign * (0.35 + wu * 0.25),
              0.68 + wu * 0.15,
              sh.origin.z + sh.dir.z * d + leftZ * latSign * (0.35 + wu * 0.25),
            );
            sh.mesh.rotation.set(0.14, sh.yaw, latSign * 0.35 + Math.PI * 0.5);
            const sc = 0.78 + wu * 0.72;
            sh.mesh.scale.set(sc, sc, sc * 1.15);
            sh.mat.uniforms.uOpacity.value = op * 0.88;
            sh.mat.uniforms.uTime.value = t;
          } else {
            sh.mesh.visible = false;
          }
        } else {
          sh.mesh.visible = false;
        }
      }

      // 5. Pure ground crack & wide crescent lightning (f43..f46)
      if (t >= 1.66 && t <= 2.02) {
        const u = (t - 1.66) / 0.36;
        const op = smoothstep01(0, 0.14, u) * (1 - smoothstep01(0.72, 1.0, u));
        cast.groundWaveArt.group.visible = op > 0.01;
        cast.groundWaveArt.group.position.set(cast.forward.x * 1.45, -0.35, cast.forward.z * 1.45);
        cast.groundWaveArt.group.scale.setScalar(0.95 + easeOutCubic(u) * 0.22);
        alignObjectToYaw(cast.groundWaveArt.group, cast.aimYaw);
        setKnightSheetFrame(cast.groundWaveMat, 43 + u * 3, 43, 46);
        cast.groundWaveMat.uniforms.uOpacity.value = op * 0.94;
      } else {
        cast.groundWaveArt.group.visible = false;
      }

      // 6. Pure crossed X-beam crater explosion (f60..f62) + tumbling 3D basalt rocks
      if (t >= 2.22 && t <= 2.58) {
        const u = (t - 2.22) / 0.36;
        const op = smoothstep01(0, 0.14, u) * (1 - smoothstep01(0.72, 1.0, u));
        cast.xSlamArt.group.visible = op > 0.01;
        cast.xSlamArt.group.position.set(cast.forward.x * 1.65, -0.36, cast.forward.z * 1.65);
        cast.xSlamArt.group.scale.setScalar(0.92 + easeOutCubic(u) * 0.26);
        alignObjectToYaw(cast.xSlamArt.group, cast.aimYaw);
        setKnightSheetFrame(cast.xSlamMat, 60 + u * 2, 60, 62);
        cast.xSlamMat.uniforms.uOpacity.value = op * 0.96;
      } else {
        cast.xSlamArt.group.visible = false;
      }

      // 7. Pure 3 diagonal beams (f63..f68) + 3 real 3D tilted sky-blue lightning beam cylinders!
      if (t >= 2.4 && t <= 2.96) {
        const u = (t - 2.4) / 0.56;
        const op = smoothstep01(0, 0.14, u) * (1 - smoothstep01(0.74, 1.0, u));
        cast.diagBeamsArt.group.visible = op > 0.01;
        cast.diagBeamsArt.group.position.set(cast.forward.x * 1.65, -0.36, cast.forward.z * 1.65);
        cast.diagBeamsArt.group.scale.setScalar(0.98 + easeOutCubic(u) * 0.16);
        alignObjectToYaw(cast.diagBeamsArt.group, cast.aimYaw);
        setKnightSheetFrame(cast.diagBeamsMat, 63 + u * 5, 63, 68);
        cast.diagBeamsMat.uniforms.uOpacity.value = op * 0.96;

        for (let i = 0; i < 3; i++) {
          const lat = (i - 1) * 1.35;
          cast.diagBeams3D[i].visible = op > 0.02;
          cast.diagBeams3D[i].position.set(
            cast.forward.x * 1.65 + leftX * lat,
            3.1,
            cast.forward.z * 1.65 + leftZ * lat,
          );
          cast.diagBeams3D[i].rotation.set(0, cast.aimYaw, 0.24);
          const sc = 0.52 + op * 0.44;
          cast.diagBeams3D[i].scale.set(sc, 1.0, sc);
          cast.diagBeam3DMats[i].uniforms.uOpacity.value = op * 0.56;
          cast.diagBeam3DMats[i].uniforms.uTime.value = t;
        }
      } else {
        cast.diagBeamsArt.group.visible = false;
        for (let i = 0; i < 3; i++) cast.diagBeams3D[i].visible = false;
      }

      // 8. Live 3D hand lightning arcs during dance & V-leap
      const boltsOn = t >= 0.08 && t <= 1.42;
      for (let i = 0; i < cast.handBolts.length; i++) {
        const active = !isLow && boltsOn;
        cast.handBolts[i].visible = active;
        if (!active) continue;
        _boltStart.copy(i % 2 === 0 ? _handL : _handR);
        if (t >= 0.78) {
          _boltEnd.set(_boltStart.x + leftX * (i % 2 === 0 ? 0.5 : -0.5), _boltStart.y + 3.2, _boltStart.z + leftZ * (i % 2 === 0 ? 0.5 : -0.5));
        } else {
          const ang = i * 1.57 + t * 12;
          _boltEnd.set(_handMid.x + Math.cos(ang) * 1.25, _handMid.y + Math.sin(ang) * 0.65, _handMid.z + Math.sin(ang) * 1.25);
        }
        populateVolumetricBoltGeo(
          cast.handBoltGeos[i],
          _boltStart,
          _boltEnd,
          10,
          0.22,
          0.036,
          1,
          i * 2.9 + Math.floor(t * 28),
        );
        cast.handBoltMats[i].uniforms.uOpacity.value = isHigh ? 0.85 : 0.62;
      }

      // 9. Scorched crater decal + tumbling 3D basalt rocks
      const craterOp =
        t >= 2.24 && t <= 3.05
          ? smoothstep01(2.24, 2.34, t) * (1 - smoothstep01(2.74, 3.05, t))
          : 0;
      cast.craterDecal.visible = craterOp > 0.01;
      if (cast.craterDecal.visible) {
        cast.craterDecal.position.set(cast.forward.x * 1.65, 0.04, cast.forward.z * 1.65);
        cast.craterDecal.scale.setScalar(0.86 + smoothstep01(2.24, 2.55, t) * 0.25);
        cast.craterDecal.rotation.y = cast.aimYaw;
        cast.craterDecalMat.opacity = craterOp * 0.84;
      }
      updateKnightDebrisSystem(cast.debris, t);

      // 10. Flat electric-blue rune ring under superhero one-knee landing (f69..f76 lower crop)
      const runeOp =
        t >= 2.66 && t <= KNIGHT_LV50_DURATION
          ? smoothstep01(2.66, 2.8, t) * (1 - smoothstep01(2.96, KNIGHT_LV50_DURATION, t))
          : 0;
      cast.runeFlatCard.visible = runeOp > 0.01;
      if (cast.runeFlatCard.visible) {
        cast.runeFlatCard.position.set(0, 0.06, 0);
        cast.runeFlatCard.scale.setScalar(0.92 + smoothstep01(2.66, 3.05, t) * 0.18);
        setKnightSheetFrame(cast.runeFlatMat, 69 + ((t - 2.66) / 0.54) * 7, 69, 76);
        cast.runeFlatMat.uniforms.uOpacity.value = runeOp * 0.94;
      }

      // 11. Ground bounce glow pool + sparks + PointLight
      const leapEnv = t >= 0.78 && t <= 1.44 ? Math.sin(((t - 0.78) / 0.66) * Math.PI) : 0;
      const beamEnv = t >= 2.22 && t <= 2.96 ? Math.sin(((t - 2.22) / 0.74) * Math.PI) : 0;
      const glowStrength = Math.max(t < 0.78 ? 0.55 : 0, leapEnv, beamEnv, runeOp * 0.65);
      cast.groundGlow.visible = glowStrength > 0.01;
      if (cast.groundGlow.visible) {
        cast.groundGlow.scale.setScalar(4.8 + glowStrength * 2.8);
        cast.groundGlowMat.uniforms.uOpacity.value = glowStrength * 0.64;
        cast.groundGlowMat.uniforms.uTime.value = t;
      }

      const spEnv = smoothstep01(0.05, 0.2, t) * (1 - smoothstep01(2.85, KNIGHT_LV50_DURATION, t));
      cast.sparks.visible = !isLow && spEnv > 0.01;
      if (cast.sparks.visible) {
        const posAttr = cast.sparkGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < SPARK_COUNT; i++) {
          const bx = cast.sparkBasePos[i * 3 + 0];
          const by = cast.sparkBasePos[i * 3 + 1];
          const bz = cast.sparkBasePos[i * 3 + 2];
          const ph = cast.sparkPhase[i];
          const spin = t * 1.9;
          posAttr.setXYZ(
            i,
            bx * Math.cos(spin) - bz * Math.sin(spin),
            (by + t * 0.9 + Math.sin(t * 6.0 + ph) * 0.25) % 4.4,
            bx * Math.sin(spin) + bz * Math.cos(spin),
          );
        }
        posAttr.needsUpdate = true;
        cast.sparkMat.opacity = spEnv * (isHigh ? 0.74 : 0.48);
      }

      const lightStrength =
        (t < 0.78 ? 4.8 : 0) +
        flareEnv * 6.2 +
        leapEnv * 8.4 +
        beamEnv * 8.6 +
        (t >= 1.38 && t <= 2.24 ? 5.0 : 0);
      cast.pointLight.intensity = isLow ? lightStrength * 0.45 : lightStrength;
      cast.pointLight.position.set(0, 1.9 + liftY * 0.5, 0);

      if (t >= KNIGHT_LV50_DURATION) {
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

  private disposeCast(cast: ActiveLv50Cast): void {
    this.scene.remove(cast.root);
    cast.pointLight.dispose();
    cast.danceMat.dispose();
    cast.burstMat.dispose();
    cast.leapMat.dispose();
    cast.waveMat.dispose();
    cast.groundWaveMat.dispose();
    cast.xSlamMat.dispose();
    cast.diagBeamsMat.dispose();
    cast.runeFlatMat.dispose();
    cast.slashRibbonLGeo.dispose();
    cast.slashRibbonLMat.dispose();
    cast.slashRibbonRGeo.dispose();
    cast.slashRibbonRMat.dispose();
    for (const m of cast.leapPillarMats) m.dispose();
    cast.waistRingMat.dispose();
    for (const sh of cast.waveShells) sh.mat.dispose();
    for (const m of cast.diagBeam3DMats) m.dispose();
    for (let i = 0; i < cast.handBoltGeos.length; i++) {
      cast.handBoltGeos[i].dispose();
      cast.handBoltMats[i].dispose();
    }
    cast.craterDecalMat.dispose();
    disposeKnightDebrisSystem(cast.debris);
    cast.groundGlowMat.dispose();
    cast.sparkGeo.dispose();
    cast.sparkMat.dispose();
  }

  public dispose(): void {
    this.cancelAll();
    this.craterTex.dispose();
    this.sharedFloorGeo.dispose();
    this.sharedDanceGeo.dispose();
    this.sharedBurstGeo.dispose();
    this.sharedLeapGeo.dispose();
    this.sharedWaveGeo.dispose();
    this.sharedImpactGeo.dispose();
    this.sharedFlatRuneGeo.dispose();
    this.sharedPillarGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sharedCrescentGeo.dispose();
    this.sharedRockGeo.dispose();
  }
}
