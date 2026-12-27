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
  disposeVolumetricSpriteRig,
  easeInOutSine,
  easeOutCubic,
  ensureMageSheetLoaded,
  loadMageSpriteSheetTexture,
  populateVolumetricBoltGeo,
  resolveVecOrPos,
  smoothstep01,
  updateDynamicCurveRibbon,
  updateVolumetricSpriteRig,
} from './mageVfxShared';

export const MAGE_LV35_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjRSEplIzFo82CjM2LZgyFqW5chZaqUabdO7xI4lQOKEEZJ2WxJHapCoSFEjAbY4WuefJduGV-HJ0bHO7FctJvm0mv5eJ643l63TbtPUmX7WmO3WCP2OulJAQ_mkHEYJmmaYF_m8gDE1jGlfMLgJXB5K74xlJ2buxMwEyYfql6ZpmZD6w6-1g3MS3IdXsts/s2304/6004.png';

export const MAGE_LV35_DURATION = 4.0;
const SINGULARITY_RADIUS = 6.0;
const BLACK_HOLE_PULL_RADIUS = 6.6;
const BLACK_HOLE_COUNT = 6;
const LIGHTNING_COUNT = 12;
const LIGHTNING_SEGS = 12;
const SIPHON_SEGS = 12;

export type MageLv35BeatKind =
  | 'levitate_ring'
  | 'black_holes_spawn'
  | 'singularity_fuse'
  | 'detonation'
  | 'recover';

export interface MageLv35HitEvent {
  kind: 'vortex_pull_tick' | 'abyssal_detonation';
  center: THREE.Vector3;
  radius: number;
  damageMultiplier: number;
  stunSec: number;
  softStagger: boolean;
  pullStrength: number;
  isCritical: boolean;
}

export interface MageLv35MotionState {
  phase: MageLv35BeatKind;
  levitateY: number;
  isIFrame: boolean;
}

export interface PlayMageLv35Options {
  caster?: THREE.Vector3 | { position: THREE.Vector3 };
  origin?: THREE.Vector3 | { position: THREE.Vector3 };
  aimYaw?: number;
  groundY?: number;
  getGroundY?: (x: number, z: number, refY?: number) => number;
  getOrbWorldPos?: (out: THREE.Vector3) => void;
  onMotion?: (state: MageLv35MotionState) => void;
  onPullEnemies?: (center: THREE.Vector3, radius: number, strength: number, dt: number) => void;
  onHit?: (event: MageLv35HitEvent) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: MageLv35BeatKind) => void;
  onComplete?: () => void;
}

interface BlackHoleNode {
  index: number;
  angle: number;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMat: THREE.ShaderMaterial;
  coronaMesh: THREE.Mesh;
  coronaMat: THREE.ShaderMaterial;
  accretionMesh: THREE.Mesh;
  accretionMat: THREE.ShaderMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.ShaderMaterial;
  orbitRingMesh: THREE.Mesh;
  orbitRingMat: THREE.ShaderMaterial;
  siphonMesh: THREE.Mesh;
  siphonGeo: THREE.BufferGeometry;
  siphonMat: THREE.ShaderMaterial;
  siphonPts: THREE.Vector3[];
}

interface ActiveAbyssalCast {
  options: PlayMageLv35Options;
  center: THREE.Vector3;
  groundY: number;
  aimYaw: number;
  elapsed: number;
  flags: {
    ringAudio: boolean;
    spawnAudio: boolean;
    pullTick1: boolean;
    pullTick2: boolean;
    fuseAudio: boolean;
    detonated: boolean;
    aftershock: boolean;
    recoverAudio: boolean;
  };
  root: THREE.Group;
  groundVoidGlow: THREE.Mesh;
  groundRuneOuter: THREE.Mesh;
  groundRuneInner: THREE.Mesh;
  groundOuterTorus: THREE.Mesh;
  groundShockOuter: THREE.Mesh;
  groundShockInner: THREE.Mesh;
  groundSpriteEcho: THREE.Mesh;
  groundSpriteMat: THREE.ShaderMaterial;
  perimeterVortexFunnel: THREE.Mesh;
  vfxRig: VolumetricSpriteRig;
  blackHoles: BlackHoleNode[];
  coreVoidSphere: THREE.Mesh;
  coreCoronaSphere: THREE.Mesh;
  coreGyroA: THREE.Mesh;
  coreGyroB: THREE.Mesh;
  detonationDome: THREE.Mesh;
  orbGlowMesh: THREE.Mesh;
  bolts: THREE.Mesh[];
  boltMats: THREE.ShaderMaterial[];
  coreLight: PooledVfxLight;
  groundLight: PooledVfxLight;
  particleMesh: THREE.InstancedMesh;
  particleCount: number;
  particleSeeds: Float32Array;
  motionState: MageLv35MotionState;
}

const _camPos = new THREE.Vector3();
const _orbPos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);

/**
 * Pure 3D Volumetric Mage Lv.35 "Abyssal Singularity" VFX controller.
 * Harmonized with the game's native Deep Violet (#6b21a8 / #9333ea) -> Bright Orchid (#c084fc) -> Lavender (#e9d5ff)
 * palette, Fresnel void spheres, dynamic curved siphon ribbons, and 3D cross-ribbon branched lightning.
 */
export class MageLv35AbyssalVfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: MageVfxQuality;
  private readonly sheetTex: THREE.Texture;
  private readonly softFloorShadowTex: THREE.CanvasTexture;
  private readonly violetGlowTex: THREE.CanvasTexture;
  private readonly arcaneCircleOuterTex: THREE.CanvasTexture;
  private readonly arcaneCircleInnerTex: THREE.CanvasTexture;
  private readonly swirlMistTex: THREE.CanvasTexture;
  private readonly sharedQuadGeo: THREE.PlaneGeometry;
  private readonly sharedShellGeo: THREE.PlaneGeometry;
  private readonly sharedGroundShellGeo: THREE.PlaneGeometry;
  private readonly sharedGroundGeo: THREE.PlaneGeometry;
  private readonly sharedRingGeo: THREE.RingGeometry;
  private readonly sharedAccretionGeo: THREE.RingGeometry;
  private readonly sharedSphereGeo: THREE.SphereGeometry;
  private readonly sharedTorusGeo: THREE.TorusGeometry;
  private readonly sharedFunnelGeo: THREE.LatheGeometry;
  private readonly sharedParticleGeo: THREE.PlaneGeometry;
  private readonly activeCasts: ActiveAbyssalCast[] = [];

  constructor(scene: THREE.Scene, quality: MageVfxQuality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.sheetTex = loadMageSpriteSheetTexture(MAGE_LV35_SHEET_URL);

    // Gentle translucent abyssal floor tint (blends smoothly with terrain, never a hard black sticker)
    this.softFloorShadowTex = createSoftGaussianHaloTexture(
      [14, 5, 34],
      [48, 16, 98],
      [92, 24, 152],
      0.56,
    );
    this.violetGlowTex = createSoftGaussianHaloTexture(
      [233, 213, 255],
      [168, 85, 247],
      [107, 33, 168],
      0.86,
    );
    this.arcaneCircleOuterTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(30, 8, 62, 0.18)',
      midColor: 'rgba(107, 33, 168, 0.34)',
      outerColor: 'rgba(168, 85, 247, 0.56)',
      runeColor: 'rgba(216, 180, 254, 0.88)',
      spokes: 12,
    });
    this.arcaneCircleInnerTex = createSoftArcaneCircleTexture({
      innerColor: 'rgba(20, 6, 44, 0.14)',
      midColor: 'rgba(126, 34, 206, 0.32)',
      outerColor: 'rgba(192, 132, 252, 0.48)',
      runeColor: 'rgba(233, 213, 255, 0.85)',
      spokes: 6,
      pentagram: true,
    });
    this.swirlMistTex = createSoftMistCylinderTex(
      'rgba(88, 28, 135, 0.18)',
      'rgba(147, 51, 234, 0.36)',
      'rgba(233, 213, 255, 0.52)',
    );

    this.sharedQuadGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedShellGeo = createCurvedVolumetricShellGeo(14, 14, 0.28);
    this.sharedGroundShellGeo = createCurvedVolumetricShellGeo(14, 14, 0.16);
    this.sharedGroundShellGeo.rotateX(-Math.PI * 0.5);
    this.sharedGroundGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedGroundGeo.rotateX(-Math.PI * 0.5);
    this.sharedRingGeo = new THREE.RingGeometry(0.66, 1.0, 64, 1);
    this.sharedRingGeo.rotateX(-Math.PI * 0.5);
    this.sharedAccretionGeo = new THREE.RingGeometry(0.46, 1.0, 48, 1);
    this.sharedAccretionGeo.rotateX(-Math.PI * 0.5);
    this.sharedSphereGeo = new THREE.SphereGeometry(1, 26, 20);
    this.sharedTorusGeo = new THREE.TorusGeometry(1, 0.085, 14, 48);

    // Flared curved 3D cyclone funnel (LatheGeometry) for organic depth
    const funnelPts = [
      new THREE.Vector2(0.76, 0.0),
      new THREE.Vector2(0.84, 0.28),
      new THREE.Vector2(0.98, 0.62),
      new THREE.Vector2(1.16, 1.0),
    ];
    this.sharedFunnelGeo = new THREE.LatheGeometry(funnelPts, 40);
    this.sharedParticleGeo = new THREE.PlaneGeometry(0.18, 0.18);
  }

  public hasActiveVfx(): boolean {
    return this.activeCasts.length > 0;
  }

  public setQuality(quality: MageVfxQuality): void {
    this.quality = quality;
  }

  public playMageLv35Skill(options: PlayMageLv35Options = {}): void {
    ensureMageSheetLoaded(this.sheetTex);
    for (let i = this.activeCasts.length - 1; i >= 0; i--) {
      this.cleanupCast(this.activeCasts[i]);
      this.activeCasts.splice(i, 1);
    }

    const origin = resolveVecOrPos(options.caster ?? options.origin, new THREE.Vector3());
    const groundY = options.groundY ?? options.getGroundY?.(origin.x, origin.z, origin.y + 1.5) ?? origin.y;
    const center = new THREE.Vector3(origin.x, groundY, origin.z);
    const aimYaw = options.aimYaw ?? 0;

    const root = new THREE.Group();
    root.position.set(center.x, groundY, center.z);
    this.scene.add(root);

    // 1. 3D Layered Arcane Ground Seal + Flared Vortex Funnel
    const groundVoidGlow = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.softFloorShadowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    groundVoidGlow.position.y = 0.025;
    groundVoidGlow.renderOrder = 5;
    root.add(groundVoidGlow);

    const groundRuneOuter = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.arcaneCircleOuterTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    groundRuneOuter.position.y = 0.045;
    groundRuneOuter.renderOrder = 7;
    root.add(groundRuneOuter);

    const groundRuneInner = new THREE.Mesh(
      this.sharedGroundGeo,
      new THREE.MeshBasicMaterial({
        map: this.arcaneCircleInnerTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    groundRuneInner.position.y = 0.065;
    groundRuneInner.renderOrder = 8;
    root.add(groundRuneInner);

    const groundOuterTorus = new THREE.Mesh(
      this.sharedTorusGeo,
      createSoftTorusEnergyMat(0x7e22ce, 0xd8b4fe, true),
    );
    groundOuterTorus.rotation.x = Math.PI * 0.5;
    groundOuterTorus.position.y = 0.14;
    groundOuterTorus.scale.set(1, 1, 0.35);
    groundOuterTorus.renderOrder = 11;
    root.add(groundOuterTorus);

    const groundShockOuter = new THREE.Mesh(
      this.sharedRingGeo,
      createSoftShockwaveMat(0x7e22ce, 0xe9d5ff, true),
    );
    groundShockOuter.position.y = 0.09;
    groundShockOuter.renderOrder = 12;
    root.add(groundShockOuter);

    const groundShockInner = new THREE.Mesh(
      this.sharedRingGeo,
      createSoftShockwaveMat(0xa855f7, 0xf5d0fe, true),
    );
    groundShockInner.position.y = 0.11;
    groundShockInner.renderOrder = 13;
    root.add(groundShockInner);

    const perimeterVortexFunnel = new THREE.Mesh(
      this.sharedFunnelGeo,
      createSoftMistCylMat(this.swirlMistTex, 0x7e22ce, true),
    );
    perimeterVortexFunnel.position.y = 0.06;
    perimeterVortexFunnel.scale.set(4.5, 2.4, 4.5);
    perimeterVortexFunnel.renderOrder = 11;
    root.add(perimeterVortexFunnel);

    // Curved 3D ground sprite energy echo (adds 6004.png lightning resonance onto floor seal)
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
    groundSpriteEcho.renderOrder = 13;
    root.add(groundSpriteEcho);

    // Multi-layered 3D Curved Volumetric Sprite-Sheet Envelope (6004.png with depth parallax & side wings)
    const spriteH = 5.4;
    const spriteW = spriteH * MAGE_CELL_ASPECT;
    const vfxRig = createVolumetricSpriteRig(this.sharedShellGeo, this.sheetTex, spriteW, spriteH, {
      darkHex: 0x160530,
      midHex: 0x7e22ce,
      coreHex: 0xf3e8ff,
      preserveDarkCores: true,
    });
    vfxRig.group.position.set(0, 1.5, 0);
    root.add(vfxRig.group);

    // 2. 6 Sequentially Spawned 3D Swirling Black Holes + Curved 3D Siphon Ribbons
    const blackHoles: BlackHoleNode[] = [];
    for (let i = 0; i < BLACK_HOLE_COUNT; i++) {
      const g = new THREE.Group();

      const coreMat = createFresnelVoidShellMat(0x060212, 0x7e22ce, 0xd8b4fe, {
        power: 2.1,
        innerAlpha: 0.92,
        rimBoost: 0.95,
        additive: false,
      });
      const coreMesh = new THREE.Mesh(this.sharedSphereGeo, coreMat);
      coreMesh.scale.setScalar(0.36);
      coreMesh.renderOrder = 14;

      const coronaMat = createFresnelVoidShellMat(0x2e1065, 0xa855f7, 0xf3e8ff, {
        power: 1.7,
        rimBoost: 0.95,
        additive: true,
      });
      const coronaMesh = new THREE.Mesh(this.sharedSphereGeo, coronaMat);
      coronaMesh.scale.setScalar(0.62);
      coronaMesh.renderOrder = 15;

      const accretionMat = createSoftShockwaveMat(0x7e22ce, 0xe9d5ff, true);
      const accretionMesh = new THREE.Mesh(this.sharedAccretionGeo, accretionMat);
      accretionMesh.scale.setScalar(1.05);
      accretionMesh.rotation.x = 0.28;
      accretionMesh.renderOrder = 15;

      const ringMat = createSoftTorusEnergyMat(0x9333ea, 0xe9d5ff, true);
      const ringMesh = new THREE.Mesh(this.sharedTorusGeo, ringMat);
      ringMesh.scale.setScalar(0.64);
      ringMesh.rotation.x = Math.PI * 0.36;
      ringMesh.renderOrder = 15;

      const orbitRingMat = createSoftTorusEnergyMat(0x6b21a8, 0xc084fc, true);
      const orbitRingMesh = new THREE.Mesh(this.sharedTorusGeo, orbitRingMat);
      orbitRingMesh.scale.setScalar(0.84);
      orbitRingMesh.rotation.y = Math.PI * 0.42;
      orbitRingMesh.renderOrder = 15;

      g.add(coronaMesh, coreMesh, accretionMesh, ringMesh, orbitRingMesh);
      g.visible = false;
      root.add(g);

      const siphonGeo = createDynamicRibbonGeo(SIPHON_SEGS);
      const siphonMat = createSoftRibbonMat(0x4c1d95, 0x9333ea, 0xe9d5ff);
      const siphonMesh = new THREE.Mesh(siphonGeo, siphonMat);
      siphonMesh.frustumCulled = false;
      siphonMesh.visible = false;
      siphonMesh.renderOrder = 14;
      root.add(siphonMesh);

      const siphonPts: THREE.Vector3[] = [];
      for (let s = 0; s <= SIPHON_SEGS; s++) siphonPts.push(new THREE.Vector3());

      blackHoles.push({
        index: i,
        angle: (i / BLACK_HOLE_COUNT) * Math.PI * 2,
        group: g,
        coreMesh,
        coreMat,
        coronaMesh,
        coronaMat,
        accretionMesh,
        accretionMat,
        ringMesh,
        ringMat,
        orbitRingMesh,
        orbitRingMat,
        siphonMesh,
        siphonGeo,
        siphonMat,
        siphonPts,
      });
    }

    // 3. Caster Core 3D Singularity & Plasma Detonation Dome
    const coreVoidSphere = new THREE.Mesh(
      this.sharedSphereGeo,
      createFresnelVoidShellMat(0x060212, 0x7e22ce, 0xd8b4fe, {
        power: 2.2,
        innerAlpha: 0.90,
        rimBoost: 0.96,
        additive: false,
      }),
    );
    coreVoidSphere.scale.setScalar(0.42);
    coreVoidSphere.renderOrder = 15;

    const coreCoronaSphere = new THREE.Mesh(
      this.sharedSphereGeo,
      createFresnelVoidShellMat(0x4c1d95, 0xa855f7, 0xf3e8ff, {
        power: 1.65,
        rimBoost: 0.98,
        additive: true,
      }),
    );
    coreCoronaSphere.scale.setScalar(0.76);
    coreCoronaSphere.renderOrder = 16;

    const coreGyroA = new THREE.Mesh(
      this.sharedTorusGeo,
      createSoftTorusEnergyMat(0x9333ea, 0xe9d5ff, true),
    );
    coreGyroA.scale.setScalar(1.02);
    coreGyroA.renderOrder = 16;

    const coreGyroB = new THREE.Mesh(
      this.sharedTorusGeo,
      createSoftTorusEnergyMat(0x7e22ce, 0xd8b4fe, true),
    );
    coreGyroB.scale.setScalar(1.24);
    coreGyroB.renderOrder = 16;

    const detonationDome = new THREE.Mesh(
      this.sharedSphereGeo,
      createFresnelVoidShellMat(0x4c1d95, 0xa855f7, 0xf3e8ff, {
        power: 2.4,
        rimBoost: 0.92,
        additive: true,
      }),
    );
    detonationDome.visible = false;
    detonationDome.renderOrder = 14;

    const orbGlowMesh = new THREE.Mesh(
      this.sharedQuadGeo,
      new THREE.MeshBasicMaterial({
        map: this.violetGlowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    orbGlowMesh.scale.setScalar(1.1);
    orbGlowMesh.renderOrder = 18;
    root.add(coreVoidSphere, coreCoronaSphere, coreGyroA, coreGyroB, detonationDome, orbGlowMesh);

    // 4. 12 Volumetric 3D Cross-Ribbon Branched Lightning Bolts
    const bolts: THREE.Mesh[] = [];
    const boltMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < LIGHTNING_COUNT; i++) {
      const geo = createVolumetricBoltGeo();
      const mat = createVolumetricBoltMat(i % 2 === 0 ? 0xa855f7 : 0x7e22ce, 0xf3e8ff);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 18;
      root.add(mesh);
      bolts.push(mesh);
      boltMats.push(mat);
    }

    // 5. Scene-Integrated Pooled Lights (zero shader recompiles!)
    const lightAllowed = this.quality !== 'low';
    const coreLight = new PooledVfxLight(0xa855f7, 0, lightAllowed ? 12 : 0, 1.9);
    coreLight.position.set(0, 1.5, 0);
    const groundLight = new PooledVfxLight(0x7e22ce, 0, this.quality === 'high' ? 14 : 0, 1.9);
    groundLight.position.set(0, 0.7, 0);
    root.add(coreLight, groundLight);

    // 6. Instanced Abyssal Motes & Sparks
    const particleCount = this.quality === 'high' ? 110 : this.quality === 'medium' ? 64 : 30;
    const pMat = new THREE.MeshBasicMaterial({
      map: this.violetGlowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const particleMesh = new THREE.InstancedMesh(this.sharedParticleGeo, pMat, particleCount);
    particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    particleMesh.frustumCulled = false;
    particleMesh.renderOrder = 18;
    root.add(particleMesh);

    const particleSeeds = new Float32Array(particleCount * 4);
    for (let i = 0; i < particleCount; i++) {
      particleSeeds[i * 4 + 0] = Math.random() * Math.PI * 2;
      particleSeeds[i * 4 + 1] = 1.4 + Math.random() * 3.8;
      particleSeeds[i * 4 + 2] = 0.7 + Math.random() * 0.9;
      particleSeeds[i * 4 + 3] = Math.random();
    }

    const cast: ActiveAbyssalCast = {
      options,
      center,
      groundY,
      aimYaw,
      elapsed: 0,
      flags: {
        ringAudio: false,
        spawnAudio: false,
        pullTick1: false,
        pullTick2: false,
        fuseAudio: false,
        detonated: false,
        aftershock: false,
        recoverAudio: false,
      },
      root,
      groundVoidGlow,
      groundRuneOuter,
      groundRuneInner,
      groundOuterTorus,
      groundShockOuter,
      groundShockInner,
      groundSpriteEcho,
      groundSpriteMat,
      perimeterVortexFunnel,
      vfxRig,
      blackHoles,
      coreVoidSphere,
      coreCoronaSphere,
      coreGyroA,
      coreGyroB,
      detonationDome,
      orbGlowMesh,
      bolts,
      boltMats,
      coreLight,
      groundLight,
      particleMesh,
      particleCount,
      particleSeeds,
      motionState: {
        phase: 'levitate_ring',
        levitateY: 0,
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

      if (t >= MAGE_LV35_DURATION) {
        cast.motionState.phase = 'recover';
        cast.motionState.levitateY = 0;
        cast.motionState.isIFrame = false;
        cast.options.onMotion?.(cast.motionState);
        cast.options.onComplete?.();
        this.cleanupCast(cast);
        this.activeCasts.splice(i, 1);
        continue;
      }

      if (cast.options.caster) {
        const live = resolveVecOrPos(cast.options.caster, cast.center);
        if (cast.options.getGroundY) {
          cast.groundY = cast.options.getGroundY(live.x, live.z, cast.groundY + 1.5);
        }
        cast.center.set(live.x, cast.groundY, live.z);
        cast.root.position.set(live.x, cast.groundY, live.z);
      }

      const riseW = smoothstep01(0.04, 0.78, t);
      const landW = 1 - smoothstep01(3.05, 3.88, t);
      const levY = riseW * landW * 1.12 + (t > 0.8 && t < 3.1 ? Math.sin(t * 1.8) * 0.015 : 0);

      let phase: MageLv35BeatKind = 'levitate_ring';
      if (t >= 3.20) phase = 'recover';
      else if (t >= 2.40) phase = 'detonation';
      else if (t >= 1.60) phase = 'singularity_fuse';
      else if (t >= 0.72) phase = 'black_holes_spawn';

      cast.motionState.phase = phase;
      cast.motionState.levitateY = Math.max(0, levY);
      cast.motionState.isIFrame = t >= 0.15 && t <= 3.15;
      cast.options.onMotion?.(cast.motionState);

      if (!cast.flags.ringAudio && t >= 0.04) {
        cast.flags.ringAudio = true;
        cast.options.onAudioBeat?.('levitate_ring');
      }
      if (!cast.flags.spawnAudio && t >= 0.76) {
        cast.flags.spawnAudio = true;
        cast.options.onAudioBeat?.('black_holes_spawn');
      }
      if (t >= 0.25 && t <= 2.42) {
        const pullProg = THREE.MathUtils.clamp((t - 0.25) / 2.17, 0, 1);
        const gentlePullStrength = 1.65 + easeInOutSine(pullProg) * 3.85;
        cast.options.onPullEnemies?.(cast.center, BLACK_HOLE_PULL_RADIUS, gentlePullStrength, dt);
      }
      if (!cast.flags.pullTick1 && t >= 1.05) {
        cast.flags.pullTick1 = true;
        cast.options.onHit?.({
          kind: 'vortex_pull_tick',
          center: cast.center.clone(),
          radius: BLACK_HOLE_PULL_RADIUS,
          damageMultiplier: 0.35,
          stunSec: 0,
          softStagger: true,
          pullStrength: 3.4,
          isCritical: false,
        });
      }
      if (!cast.flags.pullTick2 && t >= 1.55) {
        cast.flags.pullTick2 = true;
        cast.options.onHit?.({
          kind: 'vortex_pull_tick',
          center: cast.center.clone(),
          radius: BLACK_HOLE_PULL_RADIUS,
          damageMultiplier: 0.4,
          stunSec: 0,
          softStagger: true,
          pullStrength: 4.8,
          isCritical: false,
        });
      }
      if (!cast.flags.fuseAudio && t >= 1.60) {
        cast.flags.fuseAudio = true;
        cast.options.onAudioBeat?.('singularity_fuse');
      }
      if (!cast.flags.detonated && t >= 2.44) {
        cast.flags.detonated = true;
        cast.options.onAudioBeat?.('detonation');
        cast.options.onCameraShake?.(0.14);
        cast.options.onHit?.({
          kind: 'abyssal_detonation',
          center: cast.center.clone(),
          radius: BLACK_HOLE_PULL_RADIUS,
          damageMultiplier: 3.2,
          stunSec: 1.5,
          softStagger: true,
          pullStrength: 0,
          isCritical: true,
        });
      }
      if (!cast.flags.aftershock && t >= 2.78) {
        cast.flags.aftershock = true;
        cast.options.onCameraShake?.(0.06);
      }
      if (!cast.flags.recoverAudio && t >= 3.25) {
        cast.flags.recoverAudio = true;
        cast.options.onAudioBeat?.('recover');
      }

      // 1. 3D Layered Abyssal Ground Ring & Flared Funnel
      const ringGrow = easeOutCubic(THREE.MathUtils.clamp(t / 0.72, 0, 1));
      const ringDiam = 0.8 + ringGrow * (SINGULARITY_RADIUS * 2.0 - 0.8);
      const ringFadeOut = 1 - smoothstep01(3.05, 3.85, t);
      const ringIn = smoothstep01(0.0, 0.22, t);
      const ringOp = ringIn * ringFadeOut;

      cast.groundVoidGlow.scale.setScalar(ringDiam * 1.04);
      (cast.groundVoidGlow.material as THREE.MeshBasicMaterial).opacity = ringOp * 0.62;
      cast.groundRuneOuter.scale.setScalar(ringDiam);
      cast.groundRuneOuter.rotation.z = t * 0.45;
      (cast.groundRuneOuter.material as THREE.MeshBasicMaterial).opacity = ringOp * (0.64 + 0.14 * Math.sin(t * 7.5));
      cast.groundRuneInner.scale.setScalar(ringDiam * 0.66);
      cast.groundRuneInner.rotation.z = -t * 0.72;
      (cast.groundRuneInner.material as THREE.MeshBasicMaterial).opacity = ringOp * (0.58 + 0.14 * Math.cos(t * 8.5));

      cast.groundOuterTorus.scale.set(ringDiam * 0.48, ringDiam * 0.48, 0.35);
      (cast.groundOuterTorus.material as THREE.ShaderMaterial).uniforms.uOpacity.value = ringOp * 0.64;
      (cast.groundOuterTorus.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

      const cylIn = smoothstep01(0.20, 0.80, t);
      const cylOut = 1 - smoothstep01(2.35, 3.10, t);
      const cylScaleR = ringDiam * 0.46 * (t > 1.56 ? THREE.MathUtils.lerp(1, 0.26, easeInOutSine((t - 1.56) / 0.86)) : 1);
      cast.perimeterVortexFunnel.scale.set(cylScaleR, 2.0 + levY * 0.7, cylScaleR);
      cast.perimeterVortexFunnel.rotation.y = t * 1.8;
      const cylMat = cast.perimeterVortexFunnel.material as THREE.ShaderMaterial;
      cylMat.uniforms.uOpacity.value = cylIn * cylOut * 0.42;
      cylMat.uniforms.uScrollY.value = t * 0.75;

      // Multi-depth 3D Curved 6004.png Volumetric Envelope synced to all 5 beats
      let exactFrame = 0;
      let frameMin = 0;
      let frameMax = 15;
      let rigScale = 0.88;
      if (t < 0.80) {
        const u = THREE.MathUtils.clamp(t / 0.80, 0, 1);
        exactFrame = u * 15.0;
        frameMin = 0;
        frameMax = 15;
        rigScale = 0.76 + easeOutCubic(u) * 0.18;
      } else if (t < 1.60) {
        const u = THREE.MathUtils.clamp((t - 0.80) / 0.80, 0, 1);
        exactFrame = 16 + u * 15.0;
        frameMin = 16;
        frameMax = 31;
        rigScale = 0.94 + u * 0.08;
      } else if (t < 2.40) {
        const u = THREE.MathUtils.clamp((t - 1.60) / 0.80, 0, 1);
        exactFrame = 32 + u * 15.0;
        frameMin = 32;
        frameMax = 47;
        rigScale = 1.02 - easeInOutSine(u) * 0.16;
      } else if (t < 3.20) {
        const u = THREE.MathUtils.clamp((t - 2.40) / 0.80, 0, 1);
        exactFrame = 48 + u * 15.0;
        frameMin = 48;
        frameMax = 63;
        rigScale = 0.92 + easeOutCubic(Math.min(1, u * 1.8)) * 0.34;
      } else {
        const u = THREE.MathUtils.clamp((t - 3.20) / 0.80, 0, 1);
        exactFrame = 64 + u * 15.0;
        frameMin = 64;
        frameMax = 79;
        rigScale = 1.24 - u * 0.14;
      }
      const torsoLocalY = 1.26 + levY;
      const rigOp = smoothstep01(0.03, 0.24, t) * (1 - smoothstep01(3.48, 3.98, t)) * 0.86;
      cast.vfxRig.group.position.set(0, torsoLocalY + 0.32, 0);
      updateVolumetricSpriteRig(
        cast.vfxRig,
        exactFrame,
        frameMin,
        frameMax,
        rigOp,
        rigScale * (1 + 0.025 * Math.sin(t * 10.0)),
        t,
        camera,
        camera ? _camPos : undefined,
      );

      // Ground-projected 6004.png lightning resonance inside the 3D floor seal
      const groundEchoOp =
        (smoothstep01(0.45, 1.15, t) * 0.22 + smoothstep01(2.38, 2.52, t) * 0.44) *
        (1 - smoothstep01(3.38, 3.95, t));
      cast.groundSpriteEcho.visible = groundEchoOp > 0.006;
      if (cast.groundSpriteEcho.visible) {
        const gScale = ringDiam * (t >= 2.40 ? 1.06 : 0.92);
        cast.groundSpriteEcho.scale.set(gScale * MAGE_CELL_ASPECT * 0.72, 1.0, gScale * 0.72);
        cast.groundSpriteEcho.rotation.y = -t * 0.65;
        const fA = Math.min(frameMax, Math.floor(exactFrame));
        const fB = Math.min(frameMax, fA + 1);
        cast.groundSpriteMat.uniforms.uFrameA.value = fA;
        cast.groundSpriteMat.uniforms.uFrameB.value = fB;
        cast.groundSpriteMat.uniforms.uBlend.value = exactFrame - Math.floor(exactFrame);
        cast.groundSpriteMat.uniforms.uOpacity.value = groundEchoOp;
        cast.groundSpriteMat.uniforms.uTime.value = t;
      }

      // 2. 6 Sequentially Spawned 3D Black Holes + Curved 3D Siphon Ribbons
      let coreMergePulse = 0;
      let globalFuseAvg = 0;

      for (let k = 0; k < cast.blackHoles.length; k++) {
        const bh = cast.blackHoles[k];
        const spawnStart = 0.70 + k * 0.088;
        const bhSpawnIn = smoothstep01(spawnStart, spawnStart + 0.24, t);
        const fuseStart = 1.56 + k * 0.045;
        const fuseU = THREE.MathUtils.clamp((t - fuseStart) / 0.70, 0, 1);
        const fuseT = easeInOutSine(fuseU);
        globalFuseAvg += fuseT;

        if (fuseU >= 0.84 && fuseU <= 1.0) {
          coreMergePulse = Math.max(coreMergePulse, Math.sin(((fuseU - 0.84) / 0.16) * Math.PI));
        }

        const bhFadeOut = 1 - smoothstep01(fuseStart + 0.62, fuseStart + 0.72, t);
        const alpha = bhSpawnIn * bhFadeOut;
        bh.group.visible = alpha > 0.006;
        bh.siphonMesh.visible = alpha > 0.02 && fuseU < 0.96;

        if (!bh.group.visible) continue;

        const baseAngle = bh.angle + t * (0.78 + fuseT * 2.9);
        const radiusR = THREE.MathUtils.lerp(4.45, 0.08, fuseT);
        const worldX = cast.center.x + Math.cos(baseAngle) * radiusR;
        const worldZ = cast.center.z + Math.sin(baseAngle) * radiusR;
        const slopeDy = cast.options.getGroundY
          ? cast.options.getGroundY(worldX, worldZ, cast.groundY + 1.5) - cast.groundY
          : 0;
        const heightY =
          THREE.MathUtils.lerp(1.18 + slopeDy, torsoLocalY, fuseT) + Math.sin(t * 5.0 + k) * 0.14 * (1 - fuseT);
        const lx = worldX - cast.center.x;
        const lz = worldZ - cast.center.z;
        bh.group.position.set(lx, heightY, lz);

        const bhWarp = 1 + 0.07 * Math.sin(t * 13.0 + k * 1.4);
        const popScale = 0.25 + 0.86 * easeOutCubic(bhSpawnIn);
        const s = popScale * (1 - fuseT * 0.40) * bhWarp;
        bh.group.scale.setScalar(s);
        bh.accretionMesh.rotation.y = t * 4.4 + k;
        bh.ringMesh.rotation.z = t * 5.2 + k;
        bh.orbitRingMesh.rotation.x = t * 4.0 + k * 0.9;

        bh.coreMat.uniforms.uOpacity.value = alpha * 0.96;
        bh.coreMat.uniforms.uTime.value = t;
        bh.coronaMat.uniforms.uOpacity.value = alpha * 0.72;
        bh.coronaMat.uniforms.uTime.value = t;
        bh.accretionMat.uniforms.uOpacity.value = alpha * 0.68;
        bh.accretionMat.uniforms.uTime.value = t;
        bh.ringMat.uniforms.uOpacity.value = alpha * 0.74;
        bh.ringMat.uniforms.uTime.value = t;
        bh.orbitRingMat.uniforms.uOpacity.value = alpha * 0.58;
        bh.orbitRingMat.uniforms.uTime.value = t;

        // Curved 3D spiral siphon stream pulling energy smoothly from black hole to caster core
        if (bh.siphonMesh.visible) {
          for (let sp = 0; sp <= SIPHON_SEGS; sp++) {
            const su = sp / SIPHON_SEGS;
            const angSp = baseAngle + su * 1.35 * (1 - fuseT * 0.5);
            const rSp = THREE.MathUtils.lerp(radiusR, 0.15, Math.pow(su, 0.82));
            const ySp = THREE.MathUtils.lerp(heightY, torsoLocalY, su) + Math.sin(su * Math.PI) * 0.34 * (1 - fuseT);
            bh.siphonPts[sp].set(Math.cos(angSp) * rSp, ySp, Math.sin(angSp) * rSp);
          }
          updateDynamicCurveRibbon(bh.siphonGeo, bh.siphonPts, 0.24 * (1 - fuseT * 0.35), 0.04);
          bh.siphonMat.uniforms.uOpacity.value = alpha * (0.42 + fuseT * 0.32);
          bh.siphonMat.uniforms.uTime.value = t + k * 0.4;
        }
      }
      globalFuseAvg /= cast.blackHoles.length;

      // 3. Caster Core 3D Singularity Convergence & Implosion Squeeze
      const coreBuildup = smoothstep01(1.45, 2.38, t) * (1 - smoothstep01(2.44, 2.95, t));
      const casterGlow = smoothstep01(0.05, 0.50, t) * (1 - smoothstep01(3.25, 3.92, t));
      const squeeze = t >= 2.34 && t < 2.44 ? -Math.sin(((t - 2.34) / 0.10) * Math.PI) * 0.24 : 0;
      const corePulse = Math.max(0.45, 1 + 0.06 * Math.sin(t * 12.0) + coreMergePulse * 0.26 + squeeze);

      cast.coreVoidSphere.position.set(0, torsoLocalY, 0);
      cast.coreCoronaSphere.position.set(0, torsoLocalY, 0);
      cast.coreGyroA.position.set(0, torsoLocalY, 0);
      cast.coreGyroB.position.set(0, torsoLocalY, 0);

      cast.coreVoidSphere.scale.setScalar((0.28 + coreBuildup * 0.46) * corePulse);
      (cast.coreVoidSphere.material as THREE.ShaderMaterial).uniforms.uOpacity.value = coreBuildup * 0.94;
      (cast.coreVoidSphere.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

      cast.coreCoronaSphere.scale.setScalar((0.56 + coreBuildup * 0.72) * corePulse);
      (cast.coreCoronaSphere.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
        Math.min(0.95, (casterGlow * 0.26 + coreBuildup * 0.72 + coreMergePulse * 0.24));
      (cast.coreCoronaSphere.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

      const gyroOp = (casterGlow * 0.35 + coreBuildup * 0.65) * (1 - smoothstep01(2.44, 2.75, t));
      cast.coreGyroA.rotation.set(t * 4.2, t * 2.6, 0.4);
      cast.coreGyroB.rotation.set(-t * 3.1, t * 4.8, -0.6);
      cast.coreGyroA.scale.setScalar((0.85 + coreBuildup * 0.55) * corePulse);
      cast.coreGyroB.scale.setScalar((1.05 + coreBuildup * 0.65) * corePulse);
      (cast.coreGyroA.material as THREE.ShaderMaterial).uniforms.uOpacity.value = gyroOp;
      (cast.coreGyroA.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      (cast.coreGyroB.material as THREE.ShaderMaterial).uniforms.uOpacity.value = gyroOp * 0.82;
      (cast.coreGyroB.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

      if (cast.options.getOrbWorldPos) {
        cast.options.getOrbWorldPos(_orbPos);
        cast.orbGlowMesh.position.copy(_orbPos).sub(cast.root.position);
        if (camera) cast.orbGlowMesh.lookAt(_camPos);
        cast.orbGlowMesh.visible = true;
        cast.orbGlowMesh.scale.setScalar(1.0 + Math.sin(t * 12.0) * 0.12 + coreBuildup * 0.5 + coreMergePulse * 0.3);
        (cast.orbGlowMesh.material as THREE.MeshBasicMaterial).opacity = casterGlow * 0.56;
      } else {
        cast.orbGlowMesh.visible = false;
      }

      // 4. Radial 3D Fresnel Plasma Detonation Dome + Shockwaves + Volumetric Branched Lightning
      const detProg = t >= 2.44 ? THREE.MathUtils.clamp((t - 2.44) / 0.85, 0, 1) : 0;
      const domeFade = t >= 2.44 ? 1 - smoothstep01(2.58, 3.22, t) : 0;
      cast.detonationDome.visible = domeFade > 0.008;
      if (cast.detonationDome.visible) {
        cast.detonationDome.position.set(0, torsoLocalY * 0.75, 0);
        cast.detonationDome.scale.setScalar(0.5 + easeOutCubic(detProg) * SINGULARITY_RADIUS * 0.96);
        (cast.detonationDome.material as THREE.ShaderMaterial).uniforms.uOpacity.value = domeFade * 0.68;
        (cast.detonationDome.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      }

      const shockOutFade = t >= 2.44 ? 1 - smoothstep01(2.78, 3.58, t) : 0;
      const shockR = 0.6 + easeOutCubic(THREE.MathUtils.clamp((t - 2.44) / 0.95, 0, 1)) * (SINGULARITY_RADIUS * 1.18);
      cast.groundShockOuter.scale.setScalar(shockR);
      (cast.groundShockOuter.material as THREE.ShaderMaterial).uniforms.uOpacity.value = shockOutFade * 0.78;
      (cast.groundShockOuter.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

      const det2Prog = t >= 2.58 ? THREE.MathUtils.clamp((t - 2.58) / 0.85, 0, 1) : 0;
      const shock2Fade = t >= 2.58 ? 1 - smoothstep01(2.92, 3.72, t) : 0;
      cast.groundShockInner.scale.setScalar(0.5 + easeOutCubic(det2Prog) * SINGULARITY_RADIUS * 0.98);
      (cast.groundShockInner.material as THREE.ShaderMaterial).uniforms.uOpacity.value = shock2Fade * 0.64;
      (cast.groundShockInner.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

      const boltAlpha =
        t >= 2.40 && t <= 3.74
          ? smoothstep01(2.40, 2.48, t) * (1 - smoothstep01(2.95, 3.74, t))
          : 0;
      const boltStep = Math.floor(t * 24);
      for (let b = 0; b < cast.bolts.length; b++) {
        const mesh = cast.bolts[b];
        mesh.visible = boltAlpha > 0.01;
        if (!mesh.visible) continue;

        const ang = (b / cast.bolts.length) * Math.PI * 2 + (boltStep % 5) * 0.14;
        const reach = 3.8 + ((b * 7 + boltStep) % 5) * 0.36;
        const endX = cast.center.x + Math.cos(ang) * reach;
        const endZ = cast.center.z + Math.sin(ang) * reach;
        const slopeDy = cast.options.getGroundY
          ? cast.options.getGroundY(endX, endZ, cast.groundY + 1.5) - cast.groundY
          : 0;
        _from.set(0, torsoLocalY, 0);
        _to.set(Math.cos(ang) * reach, slopeDy + 0.28 + ((b + boltStep) % 4) * 0.65, Math.sin(ang) * reach);
        populateVolumetricBoltGeo(
          mesh.geometry,
          _from,
          _to,
          LIGHTNING_SEGS,
          0.38,
          0.068,
          2,
          boltStep * 0.43 + b * 1.15,
        );
        cast.boltMats[b].uniforms.uOpacity.value = boltAlpha * (0.72 + 0.22 * Math.sin(t * 26.0 + b));
      }

      // 5. Scene Lighting
      if (this.quality !== 'low') {
        const detBoost = t >= 2.40 && t <= 3.25 ? Math.sin(Math.min(1, (t - 2.40) / 0.85) * Math.PI) * 2.2 : 0;
        cast.coreLight.position.y = torsoLocalY + 0.3;
        cast.coreLight.intensity = casterGlow * (0.9 + coreBuildup * 1.2 + coreMergePulse * 0.7) + detBoost;
        cast.groundLight.intensity = ringOp * 0.9 + detBoost * 0.55;
      } else {
        cast.coreLight.intensity = 0;
        cast.groundLight.intensity = 0;
      }

      // 6. Swirling & Bursting Violet Particles
      const pAlpha = smoothstep01(0.05, 0.35, t) * (1 - smoothstep01(3.15, 3.92, t));
      (cast.particleMesh.material as THREE.MeshBasicMaterial).opacity = pAlpha * 0.68;
      for (let p = 0; p < cast.particleCount; p++) {
        const a0 = cast.particleSeeds[p * 4 + 0];
        const r0 = cast.particleSeeds[p * 4 + 1];
        const spd = cast.particleSeeds[p * 4 + 2];
        const phase0 = cast.particleSeeds[p * 4 + 3];

        let pr = r0;
        let py = 0.2 + ((phase0 + t * 0.35) % 1) * 2.8;
        if (t >= 1.56 && t < 2.44) {
          const pull = easeInOutSine((t - 1.56) / 0.88);
          pr = THREE.MathUtils.lerp(r0, 0.22, pull);
          py = THREE.MathUtils.lerp(py, torsoLocalY, pull * 0.85);
        } else if (t >= 2.44) {
          const burst = easeOutCubic(THREE.MathUtils.clamp((t - 2.44) / 1.25, 0, 1));
          pr = 0.22 + burst * (3.4 + r0 * 0.65);
          py = torsoLocalY + (phase0 - 0.35) * burst * 2.6;
        }
        const ang = a0 + t * (1.8 * spd + globalFuseAvg * 2.4);
        _pos.set(Math.cos(ang) * pr, Math.max(0.08, py), Math.sin(ang) * pr);
        if (camera) {
          _dir.copy(_camPos).sub(cast.root.position).sub(_pos).normalize();
          _quat.setFromUnitVectors(_zAxis, _dir);
        } else {
          _quat.identity();
        }
        const ps = (0.48 + 0.56 * phase0) * (1 - globalFuseAvg * 0.28);
        _scale.set(ps, ps, ps);
        _mat4.compose(_pos, _quat, _scale);
        cast.particleMesh.setMatrixAt(p, _mat4);
      }
      cast.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private cleanupCast(cast: ActiveAbyssalCast): void {
    this.scene.remove(cast.root);
    cast.coreLight.dispose();
    cast.groundLight.dispose();
    (cast.groundVoidGlow.material as THREE.Material).dispose();
    (cast.groundRuneOuter.material as THREE.Material).dispose();
    (cast.groundRuneInner.material as THREE.Material).dispose();
    (cast.groundOuterTorus.material as THREE.Material).dispose();
    (cast.groundShockOuter.material as THREE.Material).dispose();
    (cast.groundShockInner.material as THREE.Material).dispose();
    cast.groundSpriteMat.dispose();
    (cast.perimeterVortexFunnel.material as THREE.Material).dispose();
    disposeVolumetricSpriteRig(cast.vfxRig);
    for (const bh of cast.blackHoles) {
      bh.coreMat.dispose();
      bh.coronaMat.dispose();
      bh.accretionMat.dispose();
      bh.ringMat.dispose();
      bh.orbitRingMat.dispose();
      bh.siphonGeo.dispose();
      bh.siphonMat.dispose();
    }
    (cast.coreVoidSphere.material as THREE.Material).dispose();
    (cast.coreCoronaSphere.material as THREE.Material).dispose();
    (cast.coreGyroA.material as THREE.Material).dispose();
    (cast.coreGyroB.material as THREE.Material).dispose();
    (cast.detonationDome.material as THREE.Material).dispose();
    (cast.orbGlowMesh.material as THREE.Material).dispose();
    for (let i = 0; i < cast.bolts.length; i++) {
      cast.bolts[i].geometry.dispose();
      cast.boltMats[i].dispose();
    }
    (cast.particleMesh.material as THREE.Material).dispose();
    cast.particleMesh.dispose();
  }

  public dispose(): void {
    for (const c of this.activeCasts) this.cleanupCast(c);
    this.activeCasts.length = 0;
    this.softFloorShadowTex.dispose();
    this.violetGlowTex.dispose();
    this.arcaneCircleOuterTex.dispose();
    this.arcaneCircleInnerTex.dispose();
    this.swirlMistTex.dispose();
    this.sharedQuadGeo.dispose();
    this.sharedShellGeo.dispose();
    this.sharedGroundShellGeo.dispose();
    this.sharedGroundGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sharedAccretionGeo.dispose();
    this.sharedSphereGeo.dispose();
    this.sharedTorusGeo.dispose();
    this.sharedFunnelGeo.dispose();
    this.sharedParticleGeo.dispose();
  }
}
