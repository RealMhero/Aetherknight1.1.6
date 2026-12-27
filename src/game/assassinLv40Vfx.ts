import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';
import {
  ASSASSIN_LV40_SHEET_FALLBACK_URL,
  ASSASSIN_LV40_SHEET_META,
  ASSASSIN_LV40_SHEET_URL,
  ASSASSIN_VFX_PALETTE,
  type AssassinDebrisSystem,
  type AssassinEmberPool,
  type AssassinVfxQuality,
  clampAssassinDt,
  copyVecOrPos,
  createAssassinBlackCrimsonBoltMat,
  createAssassinCrackedFissureTex,
  createAssassinDaggerGeo,
  createAssassinDarkVortexRingMat,
  createAssassinDebrisSystem,
  createAssassinEmberPool,
  createAssassinShadowInkMat,
  createAssassinSheetShaderMat,
  createAssassinSlashCrescentMat,
  createAssassinSmokeRingMat,
  createAssassinSpriteQuadGeo,
  createDynamicRibbonGeo,
  createSwordWaveCrescentGeo,
  createVolumetricBoltGeo,
  dampAngle,
  disposeAssassinDebrisSystem,
  disposeAssassinEmberPool,
  easeInOutSine,
  easeOutCubic,
  ensureAssassinSheetLoaded,
  faceCameraYawOnly,
  findNearestTargetInRadius,
  loadAssassinSpriteSheetTexture,
  populateVolumetricBoltGeo,
  setAssassinSheetFrame,
  smoothstep01,
  triggerAssassinDebrisBurst,
  triggerAssassinEmbers,
  updateAssassinDebrisSystem,
  updateAssassinEmbers,
  updateDynamicCurveRibbon,
} from './assassinVfxShared';

export type AssassinLv40HitKind =
  | 'vortex_pull'
  | 'dagger_converge'
  | 'implosion_burst';

export interface AssassinLv40HitEvent {
  kind: AssassinLv40HitKind;
  frame80: number;
  center: THREE.Vector3;
  radius: number;
  damageMultiplier: number;
  isCritical: boolean;
  stunSec: number;
}

export interface AssassinLv40MotionState {
  phase: 'shadow_split' | 'vortex_pull' | 'dagger_converge' | 'implosion_burst' | 'recover';
  progress: number;
  aimYaw: number;
  isIFrame: boolean;
}

export interface PlayAssassinLv40Options {
  caster: THREE.Vector3 | { position: THREE.Vector3 };
  target?: { position: THREE.Vector3; state?: string } | null;
  targets?: Array<{ position: THREE.Vector3; state?: string }>;
  aimYaw?: number;
  groundY?: number;
  getGroundY?: (x: number, z: number, refY?: number) => number;
  onMotion?: (state: AssassinLv40MotionState) => void;
  onPull?: (center: THREE.Vector3, radius: number, strength: number, dt: number) => void;
  onHit?: (ev: AssassinLv40HitEvent) => void;
  onHitStop?: (durationSec: number) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: 'shadow_split' | 'vortex_pull' | 'dagger_converge' | 'implosion_burst' | 'recover') => void;
  onComplete?: () => void;
}

interface HitMarker40 {
  frame80: number;
  fired: boolean;
  kind: AssassinLv40HitKind;
  damageMultiplier: number;
  radius: number;
  isCritical: boolean;
  stunSec: number;
  hitstopSec: number;
  shake: number;
  audio?: 'shadow_split' | 'vortex_pull' | 'dagger_converge' | 'implosion_burst';
}

const DURATION_SEC = 1.35;
const MAX_LOCK_RANGE = 9.5;
const DAGGER_COUNT = 10;
const DAGGER_TRAIL_SEGS = 12;
const BOLT_COUNT = 8;
const BOLT_SEGS = 12;

const _vRoot = new THREE.Vector3();
const _vCenter = new THREE.Vector3();
const _vDaggerPos = new THREE.Vector3();
const _vDaggerTarget = new THREE.Vector3();
const _vBoltStart = new THREE.Vector3();
const _vBoltEnd = new THREE.Vector3();

function createDetailedFangBladeGeo(): THREE.BufferGeometry {
  // Sleek serrated demon-fang spectral sword matching Lv.40 painted artwork (tip along +Z)
  const s = new THREE.Shape();
  s.moveTo(0, 1.05);          // Razor needle tip
  s.lineTo(0.085, 0.56);
  s.lineTo(0.13, 0.16);       // Mid-blade swell
  s.lineTo(0.075, -0.04);     // Inner fuller notch
  s.lineTo(0.24, -0.10);      // Swept upper wing guard
  s.lineTo(0.28, -0.22);
  s.lineTo(0.11, -0.17);
  s.lineTo(0.065, -0.22);
  s.lineTo(0.048, -0.58);     // Sculpted grip
  s.lineTo(0.095, -0.68);     // Fang pommel spike
  s.lineTo(0, -0.82);
  s.lineTo(-0.095, -0.68);
  s.lineTo(-0.048, -0.58);
  s.lineTo(-0.065, -0.22);
  s.lineTo(-0.11, -0.17);
  s.lineTo(-0.28, -0.22);
  s.lineTo(-0.24, -0.10);
  s.lineTo(-0.075, -0.04);
  s.lineTo(-0.13, 0.16);
  s.lineTo(-0.085, 0.56);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.012,
    bevelSegments: 2,
    steps: 1,
  });
  geo.rotateX(Math.PI * 0.5);
  geo.translate(0, 0, 0.04);
  return geo;
}

function createShadowBladeShaderMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInk: { value: new THREE.Color(0x090205) },
      uMid: { value: new THREE.Color(0x9e0b1c) },
      uEdge: { value: new THREE.Color(0xff3848) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uInk;
      uniform vec3 uMid;
      uniform vec3 uEdge;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      void main() {
        if (uOpacity <= 0.004) discard;
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 1.6);

        // Animated crimson energy pulse sweeping from hilt (-Z) to razor tip (+Z)
        float along = smoothstep(-0.6, 1.05, vLocalPos.z);
        float pulse = 0.55 + 0.45 * sin(vLocalPos.z * 7.5 - uTime * 11.0);
        float rimGlow = clamp(fresnel * 1.15 + along * 0.45 * pulse, 0.0, 1.0);

        vec3 col = mix(uInk, uMid, smoothstep(0.18, 0.68, rimGlow));
        col = mix(col, uEdge, smoothstep(0.65, 1.0, rimGlow) * 0.95);
        gl_FragColor = vec4(col, clamp(uOpacity * 0.98, 0.0, 0.98));
      }
    `,
  });
}

export class AssassinLv40VfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: AssassinVfxQuality;
  private readonly root = new THREE.Group();
  private readonly sheetTex: THREE.Texture;
  private active = false;
  private elapsed = 0;
  private aimYaw = 0;
  private groundY = 0;
  private casterRef: THREE.Vector3 | { position: THREE.Vector3 } | null = null;
  private targetRef: { position: THREE.Vector3; state?: string } | null = null;
  private targetsRef: Array<{ position: THREE.Vector3; state?: string }> = [];
  private opts: PlayAssassinLv40Options | null = null;
  private lastAudioPhase = '';
  private boltRefreshAccum = 0;
  private emberCursor = 0;
  private debrisCursor = 0;
  private pointLightDecay = 0;

  // Sprite sheet layers (8x10 = 80 frames, NormalBlending preserving dark ink + blood crimson)
  private readonly cardGeo: THREE.PlaneGeometry;
  private readonly energyMat: THREE.ShaderMaterial;
  private readonly energyCard: THREE.Mesh;
  private readonly echoMat: THREE.ShaderMaterial;
  private readonly echoes: THREE.Mesh[] = [];

  // Sweeping crossed horizontal & diagonal spin slashes (Row 1) + triple obsidian-crimson 3D vortex rings (Rows 2-3)
  private readonly spinSlashGeo: THREE.BufferGeometry;
  private readonly spinSlashMat: THREE.ShaderMaterial;
  private readonly spinSlashMesh: THREE.Mesh;
  private readonly spinSlashMesh2: THREE.Mesh;
  private readonly discGeo: THREE.PlaneGeometry;
  private readonly vortexRingLowMat: THREE.ShaderMaterial;
  private readonly vortexRingMidMat: THREE.ShaderMaterial;
  private readonly vortexRingHighMat: THREE.ShaderMaterial;
  private readonly vortexRingLowMesh: THREE.Mesh;
  private readonly vortexRingMidMesh: THREE.Mesh;
  private readonly vortexRingHighMesh: THREE.Mesh;
  private readonly shadowInkMat: THREE.ShaderMaterial;
  private readonly shadowInkMesh: THREE.Mesh;

  // 10 sculpted 3D obsidian-and-crimson demon-fang swords with Fresnel shadow shader & wide slash wake ribbons
  private readonly daggerGeo: THREE.BufferGeometry;
  private readonly daggerFallbackGeo: THREE.BufferGeometry;
  private readonly daggerMat: THREE.ShaderMaterial;
  private readonly daggerEdgeMat: THREE.MeshBasicMaterial;
  private readonly daggerAuraMat: THREE.MeshBasicMaterial;
  private readonly daggers: THREE.Group[] = [];
  private readonly daggerTrails: Array<{
    geo: THREE.BufferGeometry;
    mat: THREE.ShaderMaterial;
    mesh: THREE.Mesh;
    pts: THREE.Vector3[];
  }> = [];

  // Ground implosion burst fissure, billowing dark smoke/ash ring & radiating red-black lightning (Rows 7-9)
  private readonly fissureTex: THREE.CanvasTexture;
  private readonly fissureMat: THREE.MeshBasicMaterial;
  private readonly fissureMesh: THREE.Mesh;
  private readonly smokeRingMat: THREE.ShaderMaterial;
  private readonly smokeRingMesh: THREE.Mesh;
  private readonly bolts: Array<{ geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial; mesh: THREE.Mesh }> = [];
  private readonly embers: AssassinEmberPool;
  private readonly debris: AssassinDebrisSystem;
  private readonly debrisGeo: THREE.DodecahedronGeometry;
  private readonly impactLight: PooledVfxLight;

  private readonly hitMarkers: HitMarker40[] = [
    {
      frame80: 24,
      fired: false,
      kind: 'vortex_pull',
      damageMultiplier: 0.45,
      radius: 7.6,
      isCritical: false,
      stunSec: 0.35,
      hitstopSec: 0,
      shake: 0.12,
      audio: 'vortex_pull',
    },
    {
      frame80: 38,
      fired: false,
      kind: 'dagger_converge',
      damageMultiplier: 0.62,
      radius: 7.2,
      isCritical: false,
      stunSec: 0.35,
      hitstopSec: 0,
      shake: 0.16,
      audio: 'dagger_converge',
    },
    {
      frame80: 46,
      fired: false,
      kind: 'dagger_converge',
      damageMultiplier: 0.68,
      radius: 7.2,
      isCritical: true,
      stunSec: 0.45,
      hitstopSec: 0.032,
      shake: 0.2,
    },
    {
      frame80: 58,
      fired: false,
      kind: 'implosion_burst',
      damageMultiplier: 1.48,
      radius: 8.4,
      isCritical: true,
      stunSec: 1.0,
      hitstopSec: 0.058,
      shake: 0.34,
      audio: 'implosion_burst',
    },
  ];

  constructor(scene: THREE.Scene, quality: AssassinVfxQuality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.root.visible = false;
    this.scene.add(this.root);

    this.sheetTex = loadAssassinSpriteSheetTexture(
      ASSASSIN_LV40_SHEET_URL,
      ASSASSIN_LV40_SHEET_FALLBACK_URL,
    );

    const cardH = 2.75;
    const cardW = cardH * ASSASSIN_LV40_SHEET_META.aspect;
    this.cardGeo = createAssassinSpriteQuadGeo(cardW, cardH, true);

    // NormalBlending card keeps vivid obsidian-crimson vortex arcs, daggers, lightning & dust crisp
    this.energyMat = createAssassinSheetShaderMat(this.sheetTex, ASSASSIN_LV40_SHEET_META, {
      additive: false,
      extractEnergy: 0.88,
      preserveInk: 0.94,
      maskCenter: [0.5, 0.46],
      maskRadii: [0.13, 0.28],
      maskStrength: 0.86,
      edgeFeather: 0.06,
      bottomFeather: 0.02,
      tintHex: 0xffffff,
      brightness: 1.15,
      contrast: 1.25,
      satBoost: 1.45,
    });
    this.energyCard = new THREE.Mesh(this.cardGeo, this.energyMat);
    this.energyCard.renderOrder = 18;
    this.root.add(this.energyCard);

    // Crisp dark shadow-split clones (Row 0)
    this.echoMat = createAssassinSheetShaderMat(this.sheetTex, ASSASSIN_LV40_SHEET_META, {
      additive: false,
      extractEnergy: 0,
      shadowMode: 0.94,
      edgeFeather: 0.08,
      bottomFeather: 0.04,
      tintHex: 0xffffff,
      brightness: 0.86,
    });
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(this.cardGeo, this.echoMat);
      m.renderOrder = 12 - i;
      this.echoes.push(m);
      this.root.add(m);
    }

    // Row 1 wide crossed 3D crescent slashes
    this.spinSlashGeo = createSwordWaveCrescentGeo(1.65, 4.25, Math.PI * 1.52, 36, 0.28);
    this.spinSlashMat = createAssassinSlashCrescentMat(
      ASSASSIN_VFX_PALETTE.voidBlack,
      ASSASSIN_VFX_PALETTE.crimsonBright,
      ASSASSIN_VFX_PALETTE.crimsonCore,
    );
    this.spinSlashMesh = new THREE.Mesh(this.spinSlashGeo, this.spinSlashMat);
    this.spinSlashMesh.visible = false;
    this.spinSlashMesh.renderOrder = 17;
    this.spinSlashMesh2 = new THREE.Mesh(this.spinSlashGeo, this.spinSlashMat);
    this.spinSlashMesh2.visible = false;
    this.spinSlashMesh2.renderOrder = 17;
    this.root.add(this.spinSlashMesh, this.spinSlashMesh2);

    // Rows 2-3 triple 3D obsidian-crimson orbiting vortex rings (low, steeply tilted mid-air cyclone, upper halo)
    this.discGeo = new THREE.PlaneGeometry(1, 1);
    this.discGeo.rotateX(-Math.PI * 0.5);

    this.shadowInkMat = createAssassinShadowInkMat(
      ASSASSIN_VFX_PALETTE.voidBlack,
      ASSASSIN_VFX_PALETTE.crimsonDeep,
    );
    this.shadowInkMesh = new THREE.Mesh(this.discGeo, this.shadowInkMat);
    this.shadowInkMesh.renderOrder = 5;
    this.root.add(this.shadowInkMesh);

    this.vortexRingLowMat = createAssassinDarkVortexRingMat(
      ASSASSIN_VFX_PALETTE.voidBlack,
      ASSASSIN_VFX_PALETTE.crimsonBright,
      ASSASSIN_VFX_PALETTE.crimsonCore,
    );
    this.vortexRingMidMat = createAssassinDarkVortexRingMat(
      ASSASSIN_VFX_PALETTE.voidBlack,
      ASSASSIN_VFX_PALETTE.crimsonMid,
      ASSASSIN_VFX_PALETTE.crimsonBright,
    );
    this.vortexRingHighMat = createAssassinDarkVortexRingMat(
      ASSASSIN_VFX_PALETTE.inkShadow,
      ASSASSIN_VFX_PALETTE.crimsonBright,
      ASSASSIN_VFX_PALETTE.crimsonEdge,
    );
    this.vortexRingLowMesh = new THREE.Mesh(this.discGeo, this.vortexRingLowMat);
    this.vortexRingMidMesh = new THREE.Mesh(this.discGeo, this.vortexRingMidMat);
    this.vortexRingHighMesh = new THREE.Mesh(this.discGeo, this.vortexRingHighMat);
    this.vortexRingLowMesh.renderOrder = 14;
    this.vortexRingMidMesh.renderOrder = 15;
    this.vortexRingHighMesh.renderOrder = 16;
    this.root.add(this.vortexRingLowMesh, this.vortexRingMidMesh, this.vortexRingHighMesh);

    // 10 sculpted dimensional obsidian-and-crimson demon-fang swords + wide dark-crimson slash wake ribbons
    this.daggerGeo = createDetailedFangBladeGeo();
    this.daggerFallbackGeo = createAssassinDaggerGeo();
    this.daggerMat = createShadowBladeShaderMat();
    this.daggerEdgeMat = new THREE.MeshBasicMaterial({
      color: ASSASSIN_VFX_PALETTE.crimsonCore,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.daggerAuraMat = new THREE.MeshBasicMaterial({
      color: ASSASSIN_VFX_PALETTE.crimsonBright,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < DAGGER_COUNT; i++) {
      const grp = new THREE.Group();
      const core = new THREE.Mesh(this.daggerGeo, this.daggerMat);
      const innerEdge = new THREE.Mesh(this.daggerGeo, this.daggerEdgeMat);
      innerEdge.scale.set(0.72, 1.38, 1.04);
      const aura = new THREE.Mesh(this.daggerGeo, this.daggerAuraMat);
      aura.scale.set(1.38, 1.62, 1.12);
      core.renderOrder = 20;
      innerEdge.renderOrder = 21;
      aura.renderOrder = 19;
      grp.add(aura, core, innerEdge);
      grp.visible = false;
      this.daggers.push(grp);
      this.root.add(grp);

      const tGeo = createDynamicRibbonGeo(DAGGER_TRAIL_SEGS);
      const tMat = createAssassinSlashCrescentMat(
        ASSASSIN_VFX_PALETTE.voidBlack,
        ASSASSIN_VFX_PALETTE.crimsonBright,
        ASSASSIN_VFX_PALETTE.crimsonCore,
      );
      const tMesh = new THREE.Mesh(tGeo, tMat);
      tMesh.frustumCulled = false;
      tMesh.visible = false;
      tMesh.renderOrder = 18;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= DAGGER_TRAIL_SEGS; s++) pts.push(new THREE.Vector3());
      this.daggerTrails.push({ geo: tGeo, mat: tMat, mesh: tMesh, pts });
      this.root.add(tMesh);
    }

    // Ground fissure crater + dark ash/smoke shockwave ring (Rows 7-9)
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
      0x5c5355,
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

    this.embers = createAssassinEmberPool(84, 0.25, ASSASSIN_VFX_PALETTE.crimsonBright);
    this.scene.add(this.embers.points);

    this.debrisGeo = new THREE.DodecahedronGeometry(0.15, 0);
    this.debris = createAssassinDebrisSystem(this.debrisGeo, 32, ASSASSIN_VFX_PALETTE.rockDark);
    this.scene.add(this.debris.mesh);

    this.impactLight = new PooledVfxLight(0xdc2626, 0, 14, 2);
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

  public playAssassinSkill40(options: PlayAssassinLv40Options): void {
    this.cancelAll();
    ensureAssassinSheetLoaded(this.sheetTex);
    this.opts = options;
    this.casterRef = options.caster;
    this.targetRef = options.target ?? null;
    this.targetsRef = options.targets ?? (options.target ? [options.target] : []);
    this.elapsed = 0;
    this.lastAudioPhase = '';
    this.boltRefreshAccum = 0;
    this.pointLightDecay = 0;
    for (let i = 0; i < this.hitMarkers.length; i++) {
      this.hitMarkers[i].fired = false;
    }

    copyVecOrPos(this.casterRef, _vRoot);
    this.groundY = options.groundY ?? options.getGroundY?.(_vRoot.x, _vRoot.z, _vRoot.y + 1.5) ?? _vRoot.y;

    const nearest = findNearestTargetInRadius(_vRoot, MAX_LOCK_RANGE, this.targetRef, this.targetsRef);
    this.aimYaw = nearest
      ? Math.atan2(nearest.position.x - _vRoot.x, nearest.position.z - _vRoot.z)
      : (options.aimYaw ?? 0);

    this.active = true;
    this.root.visible = true;
    this.energyCard.visible = true;
    for (let i = 0; i < this.echoes.length; i++) {
      this.echoes[i].visible = this.quality === 'high' ? true : this.quality === 'medium' ? i < 2 : i === 0;
    }
    this.opts.onAudioBeat?.('shadow_split');
  }

  public update(dt: number, camera: THREE.Camera | null): void {
    const safeDt = clampAssassinDt(dt);
    const now = performance.now() * 0.001;
    updateAssassinEmbers(this.embers, now, safeDt);
    updateAssassinDebrisSystem(this.debris, now, 17.5);

    if (this.pointLightDecay > 0) {
      this.pointLightDecay = Math.max(0, this.pointLightDecay - safeDt * 3.8);
      this.impactLight.intensity = this.pointLightDecay * 7.2;
      if (this.pointLightDecay <= 0.005) {
        this.impactLight.visible = false;
        this.impactLight.intensity = 0;
      }
    }

    if (!this.active || !this.casterRef || !this.opts) return;

    this.elapsed += safeDt;
    const p = Math.min(1, this.elapsed / DURATION_SEC);
    const frame80 = p * 80;

    copyVecOrPos(this.casterRef, _vRoot);
    this.groundY = this.opts.getGroundY
      ? this.opts.getGroundY(_vRoot.x, _vRoot.z, _vRoot.y + 1.5)
      : this.groundY;

    const nearest = findNearestTargetInRadius(_vRoot, MAX_LOCK_RANGE, this.targetRef, this.targetsRef);
    if (nearest && p < 0.72) {
      const targetYaw = Math.atan2(nearest.position.x - _vRoot.x, nearest.position.z - _vRoot.z);
      this.aimYaw = dampAngle(this.aimYaw, targetYaw, 8, safeDt);
    }

    _vCenter.set(_vRoot.x, this.groundY, _vRoot.z);

    let phase: AssassinLv40MotionState['phase'] = 'shadow_split';
    if (p >= 0.9) phase = 'recover';
    else if (p >= 0.68) phase = 'implosion_burst';
    else if (p >= 0.4) phase = 'dagger_converge';
    else if (p >= 0.16) phase = 'vortex_pull';

    if (phase !== this.lastAudioPhase) {
      this.lastAudioPhase = phase;
      if (phase === 'recover') this.opts.onAudioBeat?.('recover');
    }

    this.opts.onMotion?.({
      phase,
      progress: p,
      aimYaw: this.aimYaw,
      isIFrame: p < 0.86,
    });

    this.root.position.set(_vRoot.x, this.groundY, _vRoot.z);
    this.root.updateMatrixWorld();

    // 1. Dual-frame crossfaded 8x10 sprite energy card (NormalBlending, dark ink preserved!)
    setAssassinSheetFrame(this.energyMat, frame80, 0, ASSASSIN_LV40_SHEET_META.totalFrames - 1);
    const cardFade = smoothstep01(0.0, 0.06, p) * (1 - smoothstep01(0.86, 1.0, p));
    this.energyMat.uniforms.uOpacity.value = cardFade * (phase === 'implosion_burst' ? 0.96 : 0.86);
    this.energyCard.position.set(0, 0.04, 0);
    this.energyCard.scale.setScalar(1.32 + smoothstep01(0.65, 0.86, p) * 0.36);
    faceCameraYawOnly(this.energyCard, camera);

    // 2. Crisp dark shadow-split echoes fanning around Assassin (Row 0: p 0.0 -> 0.22)
    const splitEnv = smoothstep01(0.0, 0.06, p) * (1 - smoothstep01(0.16, 0.26, p));
    this.echoMat.uniforms.uOpacity.value = splitEnv * (this.quality === 'low' ? 0.48 : 0.72);
    setAssassinSheetFrame(this.echoMat, Math.min(7, frame80 * 0.8), 0, 7);
    const splitRad = easeOutCubic(smoothstep01(0.0, 0.14, p)) * 2.85;
    for (let i = 0; i < this.echoes.length; i++) {
      const e = this.echoes[i];
      if (!e.visible) continue;
      const ang = this.aimYaw + (i / this.echoes.length) * Math.PI * 2 + p * 3.8;
      e.position.set(Math.sin(ang) * splitRad, 0.02, Math.cos(ang) * splitRad);
      e.scale.setScalar(1.05);
      faceCameraYawOnly(e, camera);
    }

    // 3. Row 1 wide crossed 3D crescent slashes (p 0.09 -> 0.28)
    const spinEnv = smoothstep01(0.09, 0.14, p) * (1 - smoothstep01(0.21, 0.28, p));
    this.spinSlashMesh.visible = spinEnv > 0.01;
    this.spinSlashMesh2.visible = spinEnv > 0.01 && this.quality !== 'low';
    if (spinEnv > 0.01) {
      this.spinSlashMesh.position.set(0, 1.15, 0);
      this.spinSlashMesh.rotation.set(0.24, this.aimYaw + this.elapsed * 12.2, 0.22);
      this.spinSlashMesh2.position.set(0, 1.65, 0);
      this.spinSlashMesh2.rotation.set(-0.34, this.aimYaw - this.elapsed * 10.6 + Math.PI, -0.28);
      this.spinSlashMat.uniforms.uTime.value = this.elapsed;
      this.spinSlashMat.uniforms.uOpacity.value = spinEnv * 0.96;
    }

    // 4. Rows 2-3 triple 3D obsidian-crimson vortex rings forming a deep dimensional cyclone
    const vortexEnv = smoothstep01(0.16, 0.23, p) * (1 - smoothstep01(0.46, 0.56, p));
    this.shadowInkMesh.position.set(0, 0.03, 0);
    this.shadowInkMesh.scale.setScalar(6.8 + smoothstep01(0.16, 0.72, p) * 2.8);
    this.shadowInkMat.uniforms.uTime.value = this.elapsed;
    this.shadowInkMat.uniforms.uOpacity.value =
      smoothstep01(0.1, 0.22, p) * (1 - smoothstep01(0.84, 1.0, p)) * 0.82;

    this.vortexRingLowMesh.visible = vortexEnv > 0.01;
    this.vortexRingMidMesh.visible = vortexEnv > 0.01 && this.quality !== 'low';
    this.vortexRingHighMesh.visible = vortexEnv > 0.01;
    if (vortexEnv > 0.01) {
      const ringScale = 7.8 - smoothstep01(0.32, 0.52, p) * 2.4;
      this.vortexRingLowMesh.position.set(0, 0.28, 0);
      this.vortexRingLowMesh.rotation.set(0.18, this.elapsed * 4.8, -0.14);
      this.vortexRingLowMesh.scale.setScalar(ringScale);
      this.vortexRingLowMat.uniforms.uTime.value = this.elapsed;
      this.vortexRingLowMat.uniforms.uOpacity.value = vortexEnv * 0.96;

      this.vortexRingMidMesh.position.set(0, 1.35, 0);
      this.vortexRingMidMesh.rotation.set(0.56, this.elapsed * 5.4, 0.34);
      this.vortexRingMidMesh.scale.setScalar(ringScale * 0.78);
      this.vortexRingMidMat.uniforms.uTime.value = this.elapsed * 1.15;
      this.vortexRingMidMat.uniforms.uOpacity.value = vortexEnv * 0.84;

      this.vortexRingHighMesh.position.set(0, 1.95, 0);
      this.vortexRingHighMesh.rotation.set(-0.28, -this.elapsed * 6.0, 0.22);
      this.vortexRingHighMesh.scale.setScalar(ringScale * 0.88);
      this.vortexRingHighMat.uniforms.uTime.value = this.elapsed * 1.25;
      this.vortexRingHighMat.uniforms.uOpacity.value = vortexEnv * 0.92;
    }

    if (p >= 0.18 && p <= 0.56 && this.opts.onPull) {
      this.opts.onPull(_vCenter, 8.2, 6.2, safeDt);
    }

    // 5. Rows 4-5: 10 sculpted 3D demon-fang swords in wide tilted dual-tier 3D orbital planes + slash wakes
    const daggerEnv = smoothstep01(0.26, 0.34, p) * (1 - smoothstep01(0.64, 0.70, p));
    const showDaggers = daggerEnv > 0.01;
    const activeDaggers = this.quality === 'high' ? DAGGER_COUNT : this.quality === 'medium' ? 8 : 5;
    this.daggerMat.uniforms.uOpacity.value = daggerEnv * 0.98;
    this.daggerMat.uniforms.uTime.value = this.elapsed;
    this.daggerEdgeMat.opacity = daggerEnv * 0.88;
    this.daggerAuraMat.opacity = daggerEnv * 0.48;
    _vDaggerTarget.set(_vRoot.x, this.groundY + 1.25, _vRoot.z);

    for (let i = 0; i < DAGGER_COUNT; i++) {
      const dm = this.daggers[i];
      const tr = this.daggerTrails[i];
      if (!showDaggers || i >= activeDaggers) {
        dm.visible = false;
        tr.mesh.visible = false;
        continue;
      }
      dm.visible = true;
      const tier = i % 2;
      const baseAngle = (i / activeDaggers) * Math.PI * 2 + this.aimYaw;
      const spinSpeed = tier === 0 ? 3.5 : -2.85;
      const ang = baseAngle + this.elapsed * spinSpeed;
      const expand = easeOutCubic(smoothstep01(0.26, 0.45, p));
      const converge = easeInOutSine(smoothstep01(0.52, 0.66, p));
      const orbitR = tier === 0 ? 4.65 : 3.25;
      const r = THREE.MathUtils.lerp(orbitR * expand, 0.25, converge);
      const baseH = tier === 0 ? 2.45 : 1.38;
      // Steeper tilted orbital planes give strong 3D depth from isometric mobile camera!
      const planeTilt = (tier === 0 ? Math.sin(ang) * 0.82 : -Math.cos(ang) * 0.64) * (1 - converge);
      const liftY = THREE.MathUtils.lerp(
        baseH + planeTilt + Math.sin(i * 1.4 + this.elapsed * 5.2) * 0.26,
        1.1,
        converge,
      );

      _vDaggerPos.set(Math.cos(ang) * r, liftY, Math.sin(ang) * r);
      dm.position.copy(_vDaggerPos);

      // Dramatic fan posture: hover tilted outward/downward like an eclipse sword cathedral -> whip tips inward
      if (converge < 0.14) {
        _vBoltEnd.set(
          _vRoot.x + Math.cos(ang) * 9.5,
          this.groundY + liftY - 0.72 + tier * 0.48,
          _vRoot.z + Math.sin(ang) * 9.5,
        );
        dm.lookAt(_vBoltEnd);
      } else {
        dm.lookAt(_vDaggerTarget);
      }
      dm.rotateZ((tier === 0 ? 0.38 : -0.38) + this.elapsed * 2.4 * (1 - converge));
      dm.scale.setScalar(1.32 + expand * 0.4 - converge * 0.16);

      // Wide curved 3D obsidian-crimson slash wake ribbon behind every orbiting sword
      tr.mesh.visible = this.quality !== 'low' && daggerEnv > 0.06;
      if (tr.mesh.visible) {
        for (let s = 0; s <= DAGGER_TRAIL_SEGS; s++) {
          const back = s / DAGGER_TRAIL_SEGS;
          const tAng = ang - back * (0.68 + converge * 0.32) * (tier === 0 ? 1 : -1);
          const tR = THREE.MathUtils.lerp(r, r + converge * 2.55, back);
          const tTilt = (tier === 0 ? Math.sin(tAng) * 0.82 : -Math.cos(tAng) * 0.64) * (1 - converge);
          const tY = THREE.MathUtils.lerp(
            baseH + tTilt + Math.sin(i * 1.4 + (this.elapsed - back * 0.12) * 5.2) * 0.26,
            1.1,
            converge,
          );
          tr.pts[s].set(Math.cos(tAng) * tR, tY, Math.sin(tAng) * tR);
        }
        updateDynamicCurveRibbon(tr.geo, tr.pts, 0.38, 0.03);
        tr.mat.uniforms.uOpacity.value = daggerEnv * (0.76 + converge * 0.22);
        tr.mat.uniforms.uTime.value = this.elapsed;
      }
    }

    // 6. Rows 7-9: Wide Ground Implosion Burst (cracked crimson fissure + billowing dark ash/smoke ring + red-black lightning)
    const burstEnv = smoothstep01(0.68, 0.73, p) * (1 - smoothstep01(0.86, 1.0, p));
    this.fissureMesh.position.set(0, 0.05, 0);
    this.fissureMesh.scale.setScalar(6.2 + easeOutCubic(smoothstep01(0.68, 0.92, p)) * 3.2);
    this.fissureMat.opacity = burstEnv * 0.96;

    this.smokeRingMesh.position.set(0, 0.07, 0);
    this.smokeRingMesh.scale.setScalar(2.8 + easeOutCubic(smoothstep01(0.68, 0.96, p)) * 7.8);
    this.smokeRingMat.uniforms.uTime.value = this.elapsed;
    this.smokeRingMat.uniforms.uOpacity.value = burstEnv * 0.92;

    const boltEnv = Math.max(vortexEnv * 0.6, burstEnv);
    const activeBolts = this.quality === 'high' ? BOLT_COUNT : this.quality === 'medium' ? 5 : 2;
    this.boltRefreshAccum += safeDt;
    const refresh = this.boltRefreshAccum >= 0.055;
    if (refresh) this.boltRefreshAccum = 0;

    for (let i = 0; i < BOLT_COUNT; i++) {
      const b = this.bolts[i];
      if (boltEnv <= 0.05 || i >= activeBolts) {
        b.mesh.visible = false;
        continue;
      }
      b.mesh.visible = true;
      b.mat.uniforms.uOpacity.value = boltEnv * 0.96;
      if (refresh || b.mesh.userData.needsInit !== false) {
        b.mesh.userData.needsInit = false;
        if (burstEnv > 0.1) {
          const ang = (i / activeBolts) * Math.PI * 2 + this.elapsed * 2.5;
          const reach = 3.2 + Math.random() * 2.2;
          _vBoltStart.set(0, 0.14, 0);
          _vBoltEnd.set(Math.cos(ang) * reach, 3.0 + Math.random() * 1.8, Math.sin(ang) * reach);
        } else {
          // Wide crackling lightning arcs bridging the outer sword ring and tilted cyclone
          const a0 = (i / activeBolts) * Math.PI * 2 + this.elapsed * 4.2;
          const a1 = a0 + 1.15;
          const rv = 3.3 + Math.random() * 1.0;
          _vBoltStart.set(Math.cos(a0) * rv, 0.45 + (i % 2) * 1.15, Math.sin(a0) * rv);
          _vBoltEnd.set(Math.cos(a1) * rv, 0.95 + ((i + 1) % 2) * 1.25, Math.sin(a1) * rv);
        }
        populateVolumetricBoltGeo(b.geo, _vBoltStart, _vBoltEnd, BOLT_SEGS, 0.48, 0.08, 2, now + i * 2.1);
      }
    }

    // 7. Hit events synced to frames 24..58
    for (let i = 0; i < this.hitMarkers.length; i++) {
      const hm = this.hitMarkers[i];
      if (!hm.fired && frame80 >= hm.frame80) {
        hm.fired = true;
        if (hm.audio) this.opts.onAudioBeat?.(hm.audio);
        if (hm.shake > 0) this.opts.onCameraShake?.(hm.shake);
        if (hm.hitstopSec > 0) this.opts.onHitStop?.(hm.hitstopSec);

        const emberBurst =
          this.quality === 'high' ? 24 : this.quality === 'medium' ? 14 : 6;
        triggerAssassinEmbers(
          this.embers,
          _vCenter.x,
          this.groundY + 0.95,
          _vCenter.z,
          now,
          this.emberCursor,
          emberBurst,
          hm.kind === 'implosion_burst' ? 2.4 : 1.6,
          3.4,
          8.6,
          2.8,
          7.2,
          0.66,
        );
        this.emberCursor = (this.emberCursor + emberBurst) % this.embers.count;

        if (hm.kind === 'implosion_burst' && this.quality !== 'low') {
          this.impactLight.position.set(_vCenter.x, this.groundY + 1.45, _vCenter.z);
          this.impactLight.color.setHex(0xdc2626);
          this.impactLight.visible = true;
          this.pointLightDecay = 1.0;

          const rockCount = this.quality === 'high' ? 20 : 10;
          triggerAssassinDebrisBurst(
            this.debris,
            _vCenter.x,
            this.groundY,
            _vCenter.z,
            now,
            this.debrisCursor,
            rockCount,
            3.2,
            7.2,
            5.0,
            9.4,
            1.1,
            1.0,
          );
          this.debrisCursor = (this.debrisCursor + rockCount) % this.debris.count;
        }

        this.opts.onHit?.({
          kind: hm.kind,
          frame80: hm.frame80,
          center: _vCenter.clone(),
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
    this.targetRef = null;
    this.targetsRef = [];
    this.pointLightDecay = 0;
    this.impactLight.visible = false;
    this.impactLight.intensity = 0;
    this.energyMat.uniforms.uOpacity.value = 0;
    this.echoMat.uniforms.uOpacity.value = 0;
    this.spinSlashMesh.visible = false;
    this.spinSlashMesh2.visible = false;
    this.vortexRingLowMesh.visible = false;
    this.vortexRingMidMesh.visible = false;
    this.vortexRingHighMesh.visible = false;
    this.shadowInkMat.uniforms.uOpacity.value = 0;
    this.fissureMat.opacity = 0;
    this.smokeRingMat.uniforms.uOpacity.value = 0;
    this.daggerMat.uniforms.uOpacity.value = 0;
    this.daggerEdgeMat.opacity = 0;
    this.daggerAuraMat.opacity = 0;
    for (const d of this.daggers) d.visible = false;
    for (const tr of this.daggerTrails) tr.mesh.visible = false;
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
    this.cardGeo.dispose();
    this.energyMat.dispose();
    this.echoMat.dispose();
    this.spinSlashGeo.dispose();
    this.spinSlashMat.dispose();
    this.discGeo.dispose();
    this.vortexRingLowMat.dispose();
    this.vortexRingMidMat.dispose();
    this.vortexRingHighMat.dispose();
    this.shadowInkMat.dispose();
    this.daggerGeo.dispose();
    this.daggerFallbackGeo.dispose();
    this.daggerMat.dispose();
    this.daggerEdgeMat.dispose();
    this.daggerAuraMat.dispose();
    for (const tr of this.daggerTrails) {
      tr.geo.dispose();
      tr.mat.dispose();
    }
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
