import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';
import {
  ASSASSIN_LV35_SHEET_FALLBACK_URL,
  ASSASSIN_LV35_SHEET_META,
  ASSASSIN_LV35_SHEET_URL,
  ASSASSIN_VFX_PALETTE,
  type AssassinDebrisSystem,
  type AssassinEmberPool,
  type AssassinVfxQuality,
  clampAssassinDt,
  copyVecOrPos,
  createAssassinBlackCrimsonBoltMat,
  createAssassinCrackedFissureTex,
  createAssassinDebrisSystem,
  createAssassinEmberPool,
  createAssassinShadowInkMat,
  createAssassinSheetShaderMat,
  createAssassinSlashCrescentMat,
  createAssassinSmokeRingMat,
  createAssassinSpriteQuadGeo,
  createDynamicRibbonGeo,
  createSoftRibbonMat,
  createSwordWaveCrescentGeo,
  createVolumetricBoltGeo,
  dampAngle,
  disposeAssassinDebrisSystem,
  disposeAssassinEmberPool,
  easeOutCubic,
  ensureAssassinSheetLoaded,
  faceCameraYawOnly,
  findNearestTargetInRadius,
  loadAssassinSpriteSheetTexture,
  populateVolumetricBoltGeo,
  readHandLocalSafe,
  setAssassinSheetFrame,
  smoothstep01,
  triggerAssassinDebrisBurst,
  triggerAssassinEmbers,
  updateAssassinDebrisSystem,
  updateAssassinEmbers,
  updateDynamicCurveRibbon,
} from './assassinVfxShared';

export type AssassinLv35HitKind =
  | 'blink_cut'
  | 'claw_arc_left'
  | 'claw_arc_right'
  | 'cross_slash'
  | 'lightning_snap';

export interface AssassinLv35HitEvent {
  kind: AssassinLv35HitKind;
  frame80: number;
  center: THREE.Vector3;
  radius: number;
  damageMultiplier: number;
  isCritical: boolean;
  stunSec: number;
}

export interface AssassinLv35MotionState {
  phase: 'blink_dash' | 'claw_arcs' | 'cross_slash' | 'lightning_snap' | 'recover';
  progress: number;
  aimYaw: number;
  isIFrame: boolean;
}

export interface PlayAssassinLv35Options {
  caster: THREE.Vector3 | { position: THREE.Vector3 };
  targets?: Array<{ position: THREE.Vector3; state?: string }>;
  trackedTarget?: { position: THREE.Vector3; state?: string } | null;
  aimYaw?: number;
  groundY?: number;
  getGroundY?: (x: number, z: number, refY?: number) => number;
  getLeftHandWorldPos?: (out: THREE.Vector3) => void;
  getRightHandWorldPos?: (out: THREE.Vector3) => void;
  onMotion?: (state: AssassinLv35MotionState) => void;
  onHit?: (ev: AssassinLv35HitEvent) => void;
  onHitStop?: (durationSec: number) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: 'blink_dash' | 'claw_arc' | 'cross_slash' | 'lightning_snap' | 'recover') => void;
  onComplete?: () => void;
}

interface HitMarker35 {
  frame80: number;
  fired: boolean;
  kind: AssassinLv35HitKind;
  damageMultiplier: number;
  radius: number;
  isCritical: boolean;
  stunSec: number;
  hitstopSec: number;
  shake: number;
  audio?: 'blink_dash' | 'claw_arc' | 'cross_slash' | 'lightning_snap';
}

const DURATION_SEC = 1.20;
const MAX_LOCK_RANGE = 6.2;
const RIBBON_SEGMENTS = 4;
const BOLT_COUNT = 6;
const BOLT_SEGS = 12;

const _vRoot = new THREE.Vector3();
const _vStrike = new THREE.Vector3();
const _vLeftHand = new THREE.Vector3();
const _vRightHand = new THREE.Vector3();
const _vTmp = new THREE.Vector3();
const _vBoltStart = new THREE.Vector3();
const _vBoltEnd = new THREE.Vector3();
const _vLeftFallback = new THREE.Vector3(0.45, 1.15, 0.35);
const _vRightFallback = new THREE.Vector3(-0.45, 1.15, 0.35);
const _vRibbonPtsL: THREE.Vector3[] = Array.from({ length: 5 }, () => new THREE.Vector3());
const _vRibbonPtsR: THREE.Vector3[] = Array.from({ length: 5 }, () => new THREE.Vector3());

export class AssassinLv35VfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: AssassinVfxQuality;
  private readonly root = new THREE.Group();
  private readonly sheetTex: THREE.Texture;
  private active = false;
  private elapsed = 0;
  private aimYaw = 0;
  private groundY = 0;
  private casterRef: THREE.Vector3 | { position: THREE.Vector3 } | null = null;
  private targetsRef: Array<{ position: THREE.Vector3; state?: string }> = [];
  private trackedRef: { position: THREE.Vector3; state?: string } | null = null;
  private opts: PlayAssassinLv35Options | null = null;
  private lastAudioPhase = '';
  private boltRefreshAccum = 0;
  private emberCursor = 0;
  private debrisCursor = 0;
  private pointLightDecay = 0;

  // Sprite-sheet layers (8x8 = 64 frames, NormalBlending preserving dark ink + blood crimson)
  private readonly energyCardGeo: THREE.PlaneGeometry;
  private readonly energyCardMat: THREE.ShaderMaterial;
  private readonly energyCard: THREE.Mesh;
  private readonly ghostCardMat: THREE.ShaderMaterial;
  private readonly ghostCards: THREE.Mesh[] = [];
  private readonly ghostOffsets: Array<{ back: number; side: number }> = [
    { back: 0.72, side: -0.32 },
    { back: 1.48, side: 0.32 },
    { back: 2.25, side: -0.15 },
  ];

  // Razor-sharp NormalBlending obsidian-black & blood-crimson claw arcs & X cross-slash
  private readonly crescentGeo: THREE.BufferGeometry;
  private readonly crossBladeGeo: THREE.BufferGeometry;
  private readonly clawLeftMat: THREE.ShaderMaterial;
  private readonly clawRightMat: THREE.ShaderMaterial;
  private readonly clawLeftMesh: THREE.Mesh;
  private readonly clawRightMesh: THREE.Mesh;
  private readonly crossGroup = new THREE.Group();
  private readonly crossBladeAMat: THREE.ShaderMaterial;
  private readonly crossBladeBMat: THREE.ShaderMaterial;
  private readonly crossBladeA: THREE.Mesh;
  private readonly crossBladeB: THREE.Mesh;

  // Dynamic claw streak ribbons anchored to left/right hand sockets
  private readonly ribbonLGeo: THREE.BufferGeometry;
  private readonly ribbonRGeo: THREE.BufferGeometry;
  private readonly ribbonLMat: THREE.ShaderMaterial;
  private readonly ribbonRMat: THREE.ShaderMaterial;
  private readonly ribbonLMesh: THREE.Mesh;
  private readonly ribbonRMesh: THREE.Mesh;

  // Ground-locked dark shadow ink, scorched crimson fissure & dark smoke shockwave ring
  private readonly discGeo: THREE.PlaneGeometry;
  private readonly shadowInkMat: THREE.ShaderMaterial;
  private readonly shadowInkMesh: THREE.Mesh;
  private readonly fissureTex: THREE.CanvasTexture;
  private readonly fissureMat: THREE.MeshBasicMaterial;
  private readonly fissureMesh: THREE.Mesh;
  private readonly smokeRingMat: THREE.ShaderMaterial;
  private readonly smokeRingMesh: THREE.Mesh;

  // Crisp crimson-and-black lightning snap forks (NormalBlending)
  private readonly bolts: Array<{ geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial; mesh: THREE.Mesh }> = [];
  private readonly embers: AssassinEmberPool;
  private readonly debris: AssassinDebrisSystem;
  private readonly debrisGeo: THREE.DodecahedronGeometry;
  private readonly impactLight: PooledVfxLight;

  private readonly hitMarkers: HitMarker35[] = [
    {
      frame80: 19,
      fired: false,
      kind: 'blink_cut',
      damageMultiplier: 0.42,
      radius: 3.4,
      isCritical: false,
      stunSec: 0,
      hitstopSec: 0,
      shake: 0.08,
      audio: 'blink_dash',
    },
    {
      frame80: 27,
      fired: false,
      kind: 'claw_arc_left',
      damageMultiplier: 0.56,
      radius: 4.1,
      isCritical: false,
      stunSec: 0.25,
      hitstopSec: 0,
      shake: 0.12,
      audio: 'claw_arc',
    },
    {
      frame80: 35,
      fired: false,
      kind: 'claw_arc_right',
      damageMultiplier: 0.58,
      radius: 4.2,
      isCritical: false,
      stunSec: 0.25,
      hitstopSec: 0,
      shake: 0.14,
    },
    {
      frame80: 44,
      fired: false,
      kind: 'cross_slash',
      damageMultiplier: 0.92,
      radius: 4.6,
      isCritical: true,
      stunSec: 0.5,
      hitstopSec: 0.042,
      shake: 0.24,
      audio: 'cross_slash',
    },
    {
      frame80: 56,
      fired: false,
      kind: 'lightning_snap',
      damageMultiplier: 0.96,
      radius: 4.9,
      isCritical: true,
      stunSec: 0.7,
      hitstopSec: 0.052,
      shake: 0.29,
      audio: 'lightning_snap',
    },
  ];

  constructor(scene: THREE.Scene, quality: AssassinVfxQuality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.root.visible = false;
    this.root.renderOrder = 14;
    this.scene.add(this.root);

    this.sheetTex = loadAssassinSpriteSheetTexture(
      ASSASSIN_LV35_SHEET_URL,
      ASSASSIN_LV35_SHEET_FALLBACK_URL,
    );

    const cardH = 2.65;
    const cardW = cardH * ASSASSIN_LV35_SHEET_META.aspect;
    this.energyCardGeo = createAssassinSpriteQuadGeo(cardW, cardH, true);

    // NormalBlending card keeps vivid black-crimson slashes, smoke wisps & red lightning crisp over grass
    this.energyCardMat = createAssassinSheetShaderMat(this.sheetTex, ASSASSIN_LV35_SHEET_META, {
      additive: false,
      extractEnergy: 0.88,
      preserveInk: 0.92,
      maskCenter: [0.5, 0.46],
      maskRadii: [0.13, 0.29],
      maskStrength: 0.88,
      edgeFeather: 0.06,
      bottomFeather: 0.02,
      tintHex: 0xffffff,
      brightness: 1.15,
      contrast: 1.24,
      satBoost: 1.42,
    });
    this.energyCard = new THREE.Mesh(this.energyCardGeo, this.energyCardMat);
    this.energyCard.renderOrder = 18;
    this.root.add(this.energyCard);

    // Crisp dark shadow-ink afterimages behind the dashing Assassin (Rows 0-1)
    this.ghostCardMat = createAssassinSheetShaderMat(this.sheetTex, ASSASSIN_LV35_SHEET_META, {
      additive: false,
      extractEnergy: 0.0,
      shadowMode: 0.92,
      edgeFeather: 0.08,
      bottomFeather: 0.04,
      tintHex: 0xffffff,
      brightness: 0.88,
      contrast: 1.2,
    });
    for (let i = 0; i < this.ghostOffsets.length; i++) {
      const m = new THREE.Mesh(this.energyCardGeo, this.ghostCardMat);
      m.renderOrder = 12 - i;
      m.visible = false;
      this.ghostCards.push(m);
      this.root.add(m);
    }

    // Paired obsidian-black + blood-crimson 3D twin-claw arcs
    this.crescentGeo = createSwordWaveCrescentGeo(0.95, 2.28, Math.PI * 1.15, 28, 0.16);
    this.clawLeftMat = createAssassinSlashCrescentMat(
      ASSASSIN_VFX_PALETTE.voidBlack,
      ASSASSIN_VFX_PALETTE.crimsonBright,
      ASSASSIN_VFX_PALETTE.crimsonCore,
    );
    this.clawRightMat = createAssassinSlashCrescentMat(
      ASSASSIN_VFX_PALETTE.inkShadow,
      ASSASSIN_VFX_PALETTE.crimsonMid,
      ASSASSIN_VFX_PALETTE.crimsonCore,
    );
    this.clawLeftMesh = new THREE.Mesh(this.crescentGeo, this.clawLeftMat);
    this.clawRightMesh = new THREE.Mesh(this.crescentGeo, this.clawRightMat);
    this.clawLeftMesh.renderOrder = 17;
    this.clawRightMesh.renderOrder = 17;
    this.root.add(this.clawLeftMesh, this.clawRightMesh);

    // Bold camera-readable X cross-slash (flat wide X blades facing toward camera)
    this.crossBladeGeo = createSwordWaveCrescentGeo(0.18, 1.95, Math.PI * 0.92, 24, 0.12);
    this.crossBladeAMat = createAssassinSlashCrescentMat(
      ASSASSIN_VFX_PALETTE.voidBlack,
      ASSASSIN_VFX_PALETTE.crimsonBright,
      ASSASSIN_VFX_PALETTE.crimsonEdge,
    );
    this.crossBladeBMat = createAssassinSlashCrescentMat(
      ASSASSIN_VFX_PALETTE.voidBlack,
      ASSASSIN_VFX_PALETTE.crimsonBright,
      ASSASSIN_VFX_PALETTE.crimsonEdge,
    );
    this.crossBladeA = new THREE.Mesh(this.crossBladeGeo, this.crossBladeAMat);
    this.crossBladeB = new THREE.Mesh(this.crossBladeGeo, this.crossBladeBMat);
    this.crossBladeA.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.25);
    this.crossBladeB.rotation.set(Math.PI * 0.5, 0, -Math.PI * 0.25);
    this.crossBladeA.renderOrder = 20;
    this.crossBladeB.renderOrder = 20;
    this.crossGroup.add(this.crossBladeA, this.crossBladeB);
    this.crossGroup.visible = false;
    this.root.add(this.crossGroup);

    // Dynamic hand-socket claw ribbons
    this.ribbonLGeo = createDynamicRibbonGeo(RIBBON_SEGMENTS);
    this.ribbonRGeo = createDynamicRibbonGeo(RIBBON_SEGMENTS);
    this.ribbonLMat = createSoftRibbonMat(
      ASSASSIN_VFX_PALETTE.bloodDark,
      ASSASSIN_VFX_PALETTE.crimsonMid,
      ASSASSIN_VFX_PALETTE.crimsonBright,
    );
    this.ribbonRMat = createSoftRibbonMat(
      ASSASSIN_VFX_PALETTE.voidBlack,
      ASSASSIN_VFX_PALETTE.crimsonMid,
      ASSASSIN_VFX_PALETTE.crimsonBright,
    );
    this.ribbonLMat.blending = THREE.NormalBlending;
    this.ribbonRMat.blending = THREE.NormalBlending;
    this.ribbonLMesh = new THREE.Mesh(this.ribbonLGeo, this.ribbonLMat);
    this.ribbonRMesh = new THREE.Mesh(this.ribbonRGeo, this.ribbonRMat);
    this.ribbonLMesh.frustumCulled = false;
    this.ribbonRMesh.frustumCulled = false;
    this.ribbonLMesh.renderOrder = 16;
    this.ribbonRMesh.renderOrder = 16;
    this.root.add(this.ribbonLMesh, this.ribbonRMesh);

    // Ground decals locked strictly to groundY
    this.discGeo = new THREE.PlaneGeometry(1, 1);
    this.discGeo.rotateX(-Math.PI * 0.5);

    this.shadowInkMat = createAssassinShadowInkMat(
      ASSASSIN_VFX_PALETTE.voidBlack,
      ASSASSIN_VFX_PALETTE.crimsonDeep,
    );
    this.shadowInkMesh = new THREE.Mesh(this.discGeo, this.shadowInkMat);
    this.shadowInkMesh.renderOrder = 5;
    this.root.add(this.shadowInkMesh);

    this.fissureTex = createAssassinCrackedFissureTex();
    this.fissureMat = new THREE.MeshBasicMaterial({
      map: this.fissureTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.fissureMesh = new THREE.Mesh(this.discGeo, this.fissureMat);
    this.fissureMesh.renderOrder = 7;
    this.root.add(this.fissureMesh);

    this.smokeRingMat = createAssassinSmokeRingMat(
      ASSASSIN_VFX_PALETTE.smokeDark,
      0x4e4648,
      ASSASSIN_VFX_PALETTE.crimsonMid,
    );
    this.smokeRingMesh = new THREE.Mesh(this.discGeo, this.smokeRingMat);
    this.smokeRingMesh.renderOrder = 8;
    this.root.add(this.smokeRingMesh);

    // Sharp crimson-and-black lightning forks (NormalBlending)
    for (let i = 0; i < BOLT_COUNT; i++) {
      const geo = createVolumetricBoltGeo();
      const mat = createAssassinBlackCrimsonBoltMat(
        ASSASSIN_VFX_PALETTE.voidBlack,
        ASSASSIN_VFX_PALETTE.crimsonCore,
      );
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 21;
      this.bolts.push({ geo, mat, mesh });
      this.root.add(mesh);
    }

    this.embers = createAssassinEmberPool(72, 0.24, ASSASSIN_VFX_PALETTE.crimsonBright);
    this.scene.add(this.embers.points);

    this.debrisGeo = new THREE.DodecahedronGeometry(0.14, 0);
    this.debris = createAssassinDebrisSystem(this.debrisGeo, 28, ASSASSIN_VFX_PALETTE.rockDark);
    this.scene.add(this.debris.mesh);

    this.impactLight = new PooledVfxLight(0xdc2626, 0, 12, 2);
    this.impactLight.visible = false;
    this.scene.add(this.impactLight);
  }

  public setQuality(quality: AssassinVfxQuality): void {
    this.quality = quality;
    if (quality === 'low') {
      this.impactLight.visible = false;
      this.impactLight.intensity = 0;
    }
  }

  public hasActiveVfx(): boolean {
    return this.active;
  }

  public playAssassinSkill35(options: PlayAssassinLv35Options): void {
    this.cancelAll();
    ensureAssassinSheetLoaded(this.sheetTex);
    this.opts = options;
    this.casterRef = options.caster;
    this.targetsRef = options.targets ?? [];
    this.trackedRef = options.trackedTarget ?? null;
    this.elapsed = 0;
    this.lastAudioPhase = '';
    this.boltRefreshAccum = 0;
    this.pointLightDecay = 0;
    for (let i = 0; i < this.hitMarkers.length; i++) {
      this.hitMarkers[i].fired = false;
    }

    copyVecOrPos(this.casterRef, _vRoot);
    this.groundY = options.groundY ?? options.getGroundY?.(_vRoot.x, _vRoot.z, _vRoot.y + 1.5) ?? _vRoot.y;

    const nearest = findNearestTargetInRadius(_vRoot, MAX_LOCK_RANGE, this.trackedRef, this.targetsRef);
    this.aimYaw = nearest
      ? Math.atan2(nearest.position.x - _vRoot.x, nearest.position.z - _vRoot.z)
      : (options.aimYaw ?? 0);

    this.active = true;
    this.root.visible = true;
    this.energyCard.visible = true;
    this.crossGroup.visible = false;
    this.fissureMat.opacity = 0;
    this.smokeRingMat.uniforms.uOpacity.value = 0;
    this.shadowInkMat.uniforms.uOpacity.value = 0;
    for (const b of this.bolts) b.mesh.visible = false;
    for (let i = 0; i < this.ghostCards.length; i++) {
      this.ghostCards[i].visible = this.quality === 'high' ? true : this.quality === 'medium' ? i < 2 : false;
    }
    this.opts.onAudioBeat?.('blink_dash');
  }

  public update(dt: number, camera: THREE.Camera | null): void {
    const safeDt = clampAssassinDt(dt);
    const now = performance.now() * 0.001;
    updateAssassinEmbers(this.embers, now, safeDt);
    updateAssassinDebrisSystem(this.debris, now, 17.5);

    if (this.pointLightDecay > 0) {
      this.pointLightDecay = Math.max(0, this.pointLightDecay - safeDt * 4.2);
      this.impactLight.intensity = this.pointLightDecay * 6.5;
      if (this.pointLightDecay <= 0.005) {
        this.impactLight.visible = false;
        this.impactLight.intensity = 0;
      }
    }

    if (!this.active || !this.casterRef || !this.opts) return;

    this.elapsed += safeDt;
    const p = Math.min(1, this.elapsed / DURATION_SEC);
    const frame80 = p * 80;
    const sheetFrame = p * (ASSASSIN_LV35_SHEET_META.totalFrames - 1);

    copyVecOrPos(this.casterRef, _vRoot);
    this.groundY = this.opts.getGroundY
      ? this.opts.getGroundY(_vRoot.x, _vRoot.z, _vRoot.y + 1.5)
      : this.groundY;

    const nearest = findNearestTargetInRadius(_vRoot, MAX_LOCK_RANGE, this.trackedRef, this.targetsRef);
    if (nearest && p < 0.72) {
      const targetYaw = Math.atan2(nearest.position.x - _vRoot.x, nearest.position.z - _vRoot.z);
      this.aimYaw = dampAngle(this.aimYaw, targetYaw, 10, safeDt);
    }
    const sinY = Math.sin(this.aimYaw);
    const cosY = Math.cos(this.aimYaw);
    const rightX = cosY;
    const rightZ = -sinY;

    const forwardDist = nearest
      ? THREE.MathUtils.clamp(
          Math.hypot(nearest.position.x - _vRoot.x, nearest.position.z - _vRoot.z) * 0.48,
          0.72,
          1.25,
        )
      : 0.92;
    _vStrike.set(_vRoot.x + sinY * forwardDist, this.groundY, _vRoot.z + cosY * forwardDist);

    let phase: AssassinLv35MotionState['phase'] = 'blink_dash';
    if (p >= 0.86) phase = 'recover';
    else if (p >= 0.62) phase = 'lightning_snap';
    else if (p >= 0.49) phase = 'cross_slash';
    else if (p >= 0.24) phase = 'claw_arcs';

    if (phase !== this.lastAudioPhase) {
      this.lastAudioPhase = phase;
      if (phase === 'claw_arcs') this.opts.onAudioBeat?.('claw_arc');
      else if (phase === 'recover') this.opts.onAudioBeat?.('recover');
    }

    this.opts.onMotion?.({
      phase,
      progress: p,
      aimYaw: this.aimYaw,
      isIFrame: p < 0.82,
    });

    this.root.position.set(_vRoot.x, this.groundY, _vRoot.z);
    this.root.updateMatrixWorld();

    // 1. Sprite-sheet NormalBlending energy card anchored tightly to Assassin (torso masked)
    setAssassinSheetFrame(this.energyCardMat, sheetFrame, 0, ASSASSIN_LV35_SHEET_META.totalFrames - 1);
    const cardFade = smoothstep01(0.0, 0.06, p) * (1 - smoothstep01(0.84, 1.0, p));
    this.energyCardMat.uniforms.uOpacity.value = cardFade * (phase === 'cross_slash' || phase === 'lightning_snap' ? 0.96 : 0.82);
    this.energyCard.position.set(0, 0.04, 0);
    this.energyCard.scale.setScalar(1.0 + smoothstep01(0.48, 0.72, p) * 0.22);
    faceCameraYawOnly(this.energyCard, camera);

    // 2. Crisp dark obsidian afterimages trailing behind during Blink Dash -> Twin Claw Arcs
    const ghostEnv = smoothstep01(0.0, 0.1, p) * (1 - smoothstep01(0.32, 0.5, p));
    this.ghostCardMat.uniforms.uOpacity.value = ghostEnv * (this.quality === 'low' ? 0.45 : 0.68);
    setAssassinSheetFrame(
      this.ghostCardMat,
      Math.max(0, sheetFrame - 4),
      0,
      ASSASSIN_LV35_SHEET_META.totalFrames - 1,
    );
    for (let i = 0; i < this.ghostCards.length; i++) {
      const g = this.ghostCards[i];
      if (!g.visible) continue;
      const off = this.ghostOffsets[i];
      const d = off.back * (1 - smoothstep01(0.28, 0.48, p) * 0.65);
      g.position.set(-sinY * d + rightX * off.side, 0.02, -cosY * d + rightZ * off.side);
      g.scale.setScalar(0.94 - i * 0.06);
      faceCameraYawOnly(g, camera);
    }

    // 3. Hand-socket twin claw streak ribbons
    readHandLocalSafe(
      this.opts.getLeftHandWorldPos,
      this.root.position,
      this.aimYaw,
      _vLeftFallback,
      _vLeftHand,
      _vTmp,
    );
    readHandLocalSafe(
      this.opts.getRightHandWorldPos,
      this.root.position,
      this.aimYaw,
      _vRightFallback,
      _vRightHand,
      _vTmp,
    );

    const ribbonEnv = smoothstep01(0.06, 0.18, p) * (1 - smoothstep01(0.62, 0.78, p));
    const ribbonT = this.elapsed * 10.5;
    this.ribbonLMat.uniforms.uOpacity.value = ribbonEnv * 0.9;
    this.ribbonLMat.uniforms.uTime.value = this.elapsed;
    this.ribbonRMat.uniforms.uOpacity.value = ribbonEnv * 0.9;
    this.ribbonRMat.uniforms.uTime.value = this.elapsed;
    this.ribbonLMesh.visible = ribbonEnv > 0.02;
    this.ribbonRMesh.visible = ribbonEnv > 0.02;

    if (ribbonEnv > 0.02) {
      for (let i = 0; i < 5; i++) {
        const u = i / 4;
        const arc = Math.sin(u * Math.PI);
        _vRibbonPtsL[i].set(
          _vLeftHand.x + sinY * u * 1.15 + rightX * Math.cos(ribbonT + u * 2.1) * 0.38 * arc,
          _vLeftHand.y + Math.sin(ribbonT * 0.8 + u * 2.8) * 0.32 * arc,
          _vLeftHand.z + cosY * u * 1.15 + rightZ * Math.cos(ribbonT + u * 2.1) * 0.38 * arc,
        );
        _vRibbonPtsR[i].set(
          _vRightHand.x + sinY * u * 1.15 - rightX * Math.cos(ribbonT + u * 2.1) * 0.38 * arc,
          _vRightHand.y - Math.sin(ribbonT * 0.8 + u * 2.8) * 0.32 * arc,
          _vRightHand.z + cosY * u * 1.15 - rightZ * Math.cos(ribbonT + u * 2.1) * 0.38 * arc,
        );
      }
      updateDynamicCurveRibbon(this.ribbonLGeo, _vRibbonPtsL, 0.22, 0.025);
      updateDynamicCurveRibbon(this.ribbonRGeo, _vRibbonPtsR, 0.22, 0.025);
    }

    // 4. Twin-Claw sweeping obsidian-crimson arcs (Rows 2-3: p 0.24 -> 0.50)
    const clawEnv = smoothstep01(0.24, 0.30, p) * (1 - smoothstep01(0.45, 0.53, p));
    this.clawLeftMesh.visible = clawEnv > 0.01;
    this.clawRightMesh.visible = clawEnv > 0.01;
    if (clawEnv > 0.01) {
      const spin = (p - 0.24) * 11.0;
      this.clawLeftMat.uniforms.uOpacity.value = clawEnv * 0.96;
      this.clawLeftMat.uniforms.uTime.value = this.elapsed;
      this.clawRightMat.uniforms.uOpacity.value = clawEnv * 0.96;
      this.clawRightMat.uniforms.uTime.value = this.elapsed;
      this.clawLeftMesh.position.set(sinY * 0.72, 1.25, cosY * 0.72);
      this.clawLeftMesh.rotation.set(0.32, this.aimYaw + spin, 0.5);
      this.clawRightMesh.position.set(sinY * 0.72, 1.12, cosY * 0.72);
      this.clawRightMesh.rotation.set(-0.32, this.aimYaw - spin, -0.5);
      const cs = 0.85 + easeOutCubic(smoothstep01(0.24, 0.44, p)) * 0.52;
      this.clawLeftMesh.scale.setScalar(cs);
      this.clawRightMesh.scale.setScalar(cs * 1.04);
    }

    // 5. Bold camera-facing Crimson-Black X Cross-Slash (Row 4: p 0.48 -> 0.65)
    const crossEnv = smoothstep01(0.48, 0.53, p) * (1 - smoothstep01(0.6, 0.71, p));
    this.crossGroup.visible = crossEnv > 0.01;
    if (crossEnv > 0.01) {
      this.crossGroup.position.set(sinY * 0.85, 1.18, cosY * 0.85);
      faceCameraYawOnly(this.crossGroup, camera);
      const xs = 0.78 + easeOutCubic(smoothstep01(0.48, 0.6, p)) * 0.68;
      this.crossGroup.scale.setScalar(xs);
      this.crossBladeAMat.uniforms.uOpacity.value = crossEnv * 0.98;
      this.crossBladeBMat.uniforms.uOpacity.value = crossEnv * 0.98;
      this.crossBladeAMat.uniforms.uTime.value = this.elapsed;
      this.crossBladeBMat.uniforms.uTime.value = this.elapsed;
    }

    // 6. Ground-locked dark shadow ink + cracked red-black fissure + dark smoke ring
    const lx = _vStrike.x - this.root.position.x;
    const lz = _vStrike.z - this.root.position.z;
    this.shadowInkMesh.position.set(lx * 0.35, 0.025, lz * 0.35);
    this.shadowInkMesh.scale.setScalar(3.4 + smoothstep01(0.48, 0.8, p) * 2.2);
    this.shadowInkMat.uniforms.uTime.value = this.elapsed;
    this.shadowInkMat.uniforms.uOpacity.value =
      smoothstep01(0.04, 0.2, p) * (1 - smoothstep01(0.84, 1.0, p)) * 0.82;

    const snapEnv = smoothstep01(0.62, 0.69, p) * (1 - smoothstep01(0.86, 1.0, p));
    this.fissureMesh.position.set(lx * 0.55, 0.045, lz * 0.55);
    this.fissureMesh.scale.setScalar(3.4 + easeOutCubic(smoothstep01(0.62, 0.88, p)) * 1.9);
    this.fissureMat.opacity = snapEnv * 0.95;

    this.smokeRingMesh.position.set(lx * 0.55, 0.06, lz * 0.55);
    this.smokeRingMesh.scale.setScalar(1.6 + easeOutCubic(smoothstep01(0.62, 0.95, p)) * 5.8);
    this.smokeRingMat.uniforms.uTime.value = this.elapsed;
    this.smokeRingMat.uniforms.uOpacity.value = snapEnv * 0.88;

    // 7. Sharp black-and-crimson lightning forks radiating from ground slam (Rows 5-6)
    const activeBoltCount = this.quality === 'high' ? BOLT_COUNT : this.quality === 'medium' ? 4 : 2;
    this.boltRefreshAccum += safeDt;
    const refreshBolts = this.boltRefreshAccum >= 0.055;
    if (refreshBolts) this.boltRefreshAccum = 0;

    for (let i = 0; i < BOLT_COUNT; i++) {
      const b = this.bolts[i];
      if (snapEnv <= 0.05 || i >= activeBoltCount) {
        b.mesh.visible = false;
        continue;
      }
      b.mesh.visible = true;
      b.mat.uniforms.uOpacity.value = snapEnv * 0.96;
      if (refreshBolts || b.mesh.userData.needsInit !== false) {
        b.mesh.userData.needsInit = false;
        const ang = (i / activeBoltCount) * Math.PI * 2 + this.elapsed * 2.8;
        const reach = 1.55 + Math.random() * 1.35;
        _vBoltStart.set(lx * 0.55, 0.12, lz * 0.55);
        _vBoltEnd.set(
          lx * 0.55 + Math.cos(ang) * reach,
          2.0 + Math.random() * 1.45,
          lz * 0.55 + Math.sin(ang) * reach,
        );
        populateVolumetricBoltGeo(b.geo, _vBoltStart, _vBoltEnd, BOLT_SEGS, 0.36, 0.065, 2, now + i * 1.7);
      }
    }

    // 8. Hit events synced to poses
    for (let i = 0; i < this.hitMarkers.length; i++) {
      const hm = this.hitMarkers[i];
      if (!hm.fired && frame80 >= hm.frame80) {
        hm.fired = true;
        if (hm.audio) this.opts.onAudioBeat?.(hm.audio);
        if (hm.shake > 0) this.opts.onCameraShake?.(hm.shake);
        if (hm.hitstopSec > 0) this.opts.onHitStop?.(hm.hitstopSec);

        const emberBurst =
          this.quality === 'high' ? 18 : this.quality === 'medium' ? 10 : 5;
        triggerAssassinEmbers(
          this.embers,
          _vStrike.x,
          this.groundY + 0.85,
          _vStrike.z,
          now,
          this.emberCursor,
          emberBurst,
          0.9,
          2.4,
          6.8,
          2.2,
          5.6,
          0.55,
        );
        this.emberCursor = (this.emberCursor + emberBurst) % this.embers.count;

        if (hm.kind === 'cross_slash' || hm.kind === 'lightning_snap') {
          if (this.quality !== 'low') {
            this.impactLight.position.set(_vStrike.x, this.groundY + 1.35, _vStrike.z);
            this.impactLight.color.setHex(0xe61c2e);
            this.impactLight.visible = true;
            this.pointLightDecay = hm.kind === 'lightning_snap' ? 1.0 : 0.78;
          }
          if (hm.kind === 'lightning_snap' && this.quality !== 'low') {
            const rockCount = this.quality === 'high' ? 16 : 8;
            triggerAssassinDebrisBurst(
              this.debris,
              _vStrike.x,
              this.groundY,
              _vStrike.z,
              now,
              this.debrisCursor,
              rockCount,
              2.8,
              6.2,
              4.6,
              8.6,
              0.8,
              0.92,
            );
            this.debrisCursor = (this.debrisCursor + rockCount) % this.debris.count;
          }
        }

        this.opts.onHit?.({
          kind: hm.kind,
          frame80: hm.frame80,
          center: _vStrike.clone(),
          radius: hm.radius,
          damageMultiplier: hm.damageMultiplier,
          isCritical: hm.isCritical,
          stunSec: hm.stunSec,
        });
      }
    }

    if (this.elapsed >= DURATION_SEC) {
      const doneCb = this.opts.onComplete;
      this.cancelAll();
      doneCb?.();
    }
  }

  public cancelAll(): void {
    this.active = false;
    this.root.visible = false;
    this.opts = null;
    this.casterRef = null;
    this.trackedRef = null;
    this.targetsRef = [];
    this.pointLightDecay = 0;
    this.impactLight.visible = false;
    this.impactLight.intensity = 0;
    this.energyCardMat.uniforms.uOpacity.value = 0;
    this.ghostCardMat.uniforms.uOpacity.value = 0;
    this.fissureMat.opacity = 0;
    this.smokeRingMat.uniforms.uOpacity.value = 0;
    this.shadowInkMat.uniforms.uOpacity.value = 0;
    this.crossGroup.visible = false;
    for (const b of this.bolts) {
      b.mesh.visible = false;
      b.mesh.userData.needsInit = true;
    }
  }

  public dispose(): void {
    this.cancelAll();
    this.scene.remove(this.root);
    this.scene.remove(this.embers.points);
    this.scene.remove(this.debris.mesh);
    this.scene.remove(this.impactLight);
    this.impactLight.dispose();
    this.energyCardGeo.dispose();
    this.energyCardMat.dispose();
    this.ghostCardMat.dispose();
    this.crescentGeo.dispose();
    this.crossBladeGeo.dispose();
    this.clawLeftMat.dispose();
    this.clawRightMat.dispose();
    this.crossBladeAMat.dispose();
    this.crossBladeBMat.dispose();
    this.ribbonLGeo.dispose();
    this.ribbonRGeo.dispose();
    this.ribbonLMat.dispose();
    this.ribbonRMat.dispose();
    this.discGeo.dispose();
    this.shadowInkMat.dispose();
    this.fissureTex.dispose();
    this.fissureMat.dispose();
    this.smokeRingMat.dispose();
    for (const b of this.bolts) {
      b.geo.dispose();
      b.mat.dispose();
    }
    disposeAssassinEmberPool(this.embers);
    disposeAssassinDebrisSystem(this.debris);
    this.debrisGeo.dispose();
  }
}
