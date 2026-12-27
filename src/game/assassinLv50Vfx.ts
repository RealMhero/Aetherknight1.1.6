import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  getAssSkillRawGltfAsset,
  preloadOptionalAssSkillVfxModel,
} from './character/glbModels';
import {
  ASSASSIN_LV50_SHEET_FALLBACK_URL,
  ASSASSIN_LV50_SHEET_META,
  ASSASSIN_LV50_SHEET_URL,
  ASSASSIN_VFX_PALETTE,
  type AssassinDebrisSystem,
  type AssassinEmberPool,
  type AssassinVfxQuality,
  clampAssassinDt,
  copyVecOrPos,
  createAssassinBlackCrimsonBoltMat,
  createAssassinCrackedFissureTex,
  createAssassinDebrisSystem,
  createAssassinEclipseRuneMat,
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

export type AssassinLv50HitKind =
  | 'wolf_lunge'
  | 'aerial_claw_cage'
  | 'fissure_slam';

export interface AssassinLv50HitEvent {
  kind: AssassinLv50HitKind;
  frame80: number;
  center: THREE.Vector3;
  radius: number;
  damageMultiplier: number;
  isCritical: boolean;
  stunSec: number;
}

export interface AssassinLv50MotionState {
  phase: 'eclipse_rift' | 'wolf_lunge' | 'aerial_cage' | 'fissure_slam' | 'recover';
  progress: number;
  aimYaw: number;
  liftY: number;
  isIFrame: boolean;
}

export interface PlayAssassinLv50Options {
  caster: THREE.Vector3 | { position: THREE.Vector3 };
  targets?: Array<{ position: THREE.Vector3; state?: string }>;
  trackedTarget?: { position: THREE.Vector3; state?: string } | null;
  aimYaw?: number;
  groundY?: number;
  getGroundY?: (x: number, z: number, refY?: number) => number;
  onMotion?: (state: AssassinLv50MotionState) => void;
  onHit?: (ev: AssassinLv50HitEvent) => void;
  onHitStop?: (durationSec: number) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: 'eclipse_rift' | 'wolf_lunge' | 'aerial_cage' | 'fissure_slam' | 'recover') => void;
  onComplete?: () => void;
}

interface HitMarker50 {
  frame80: number;
  fired: boolean;
  kind: AssassinLv50HitKind;
  damageMultiplier: number;
  radius: number;
  isCritical: boolean;
  stunSec: number;
  hitstopSec: number;
  shake: number;
  audio?: 'eclipse_rift' | 'wolf_lunge' | 'aerial_cage' | 'fissure_slam';
}

const DURATION_SEC = 1.60;
const MAX_LOCK_RANGE = 10.0;
const BOLT_COUNT = 8;
const BOLT_SEGS = 14;
const WOLF_TRAIL_SEGS = 14;

function createShadowWolfShaderMat(opts: {
  inkHex: number;
  midHex: number;
  rimHex: number;
  rimPower: number;
  noiseScale: number;
  flowSpeed: number;
  baseAlpha: number;
  edgeDissolve: number;
  additive?: boolean;
  backSide?: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInk: { value: new THREE.Color(opts.inkHex) },
      uMid: { value: new THREE.Color(opts.midHex) },
      uRim: { value: new THREE.Color(opts.rimHex) },
      uRimPower: { value: opts.rimPower },
      uNoiseScale: { value: opts.noiseScale },
      uFlowSpeed: { value: opts.flowSpeed },
      uBaseAlpha: { value: opts.baseAlpha },
      uEdgeDissolve: { value: opts.edgeDissolve },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: opts.backSide ? THREE.BackSide : THREE.DoubleSide,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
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
      uniform vec3 uRim;
      uniform float uRimPower;
      uniform float uNoiseScale;
      uniform float uFlowSpeed;
      uniform float uBaseAlpha;
      uniform float uEdgeDissolve;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float vnoise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(
            mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
            mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x),
            f.y
          ),
          mix(
            mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
            mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x),
            f.y
          ),
          f.z
        );
      }

      void main() {
        if (uOpacity <= 0.004) discard;
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float ndotv = abs(dot(N, V));
        float fresnel = pow(clamp(1.0 - ndotv, 0.0, 1.0), uRimPower);

        // Shadow-smoke flowing backward from snout (+Z) toward tail (-Z)
        vec3 np = vLocalPos * uNoiseScale + vec3(0.0, -uTime * uFlowSpeed * 0.45, uTime * uFlowSpeed);
        float n = vnoise3(np) * 0.65 + vnoise3(np * 2.15 + vec3(3.1, 1.7, uTime * uFlowSpeed * 0.7)) * 0.35;

        // Wispy rear silhouette fade so the wolf looks carved from living dark shadow & blood smoke
        float backFactor = smoothstep(0.6, -1.05, vLocalPos.z);
        float wisp = smoothstep(uEdgeDissolve * (0.28 + backFactor * 0.72), 0.78, n + fresnel * 0.42);
        float a = uOpacity * uBaseAlpha * mix(1.0, wisp, clamp(uEdgeDissolve * 1.15, 0.0, 1.0));
        if (a <= 0.008) discard;

        // Pitch-black obsidian ink interior -> dark blood-crimson tendrils -> sharp scarlet rim edge
        float ember = smoothstep(0.45, 0.92, n * 0.55 + fresnel * 0.85);
        vec3 col = mix(uInk, uMid, smoothstep(0.28, 0.78, fresnel * 0.92 + n * 0.35));
        col = mix(col, uRim, ember * smoothstep(0.22, 0.95, fresnel) * 1.15);
        gl_FragColor = vec4(col, clamp(a, 0.0, 0.98));
      }
    `,
  });
}

function createShadowPortalDiscMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        if (uOpacity <= 0.004) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float ang = atan(p.y, p.x);
        float swirl = ang + r * 5.2 - uTime * 4.8;
        float n = vnoise(vec2(cos(swirl), sin(swirl)) * r * 4.2 + uTime * 0.6) * 0.65
                + vnoise(vec2(ang * 4.5 - uTime * 2.2, r * 6.5 - uTime * 2.8)) * 0.35;

        // Abyssal ink center + swirling blood-eclipse corona rim
        float voidMask = smoothstep(0.95, 0.32, r);
        float rimOuter = exp(-pow((r - 0.80 + (n - 0.5) * 0.09) * 14.0, 2.0));
        float rimInner = exp(-pow((r - 0.62 - (n - 0.5) * 0.08) * 11.0, 2.0)) * (0.4 + 0.6 * n);
        float rays = pow(max(0.0, sin(ang * 8.0 - uTime * 5.0 + n * 3.0)), 4.0) * smoothstep(0.35, 0.85, r) * smoothstep(1.0, 0.72, r);
        float a = clamp(max(voidMask * 0.92, (rimOuter * 1.1 + rimInner * 0.75 + rays * 0.55)) * uOpacity, 0.0, 0.96);
        if (a <= 0.006) discard;

        vec3 ink = vec3(0.025, 0.006, 0.014);
        vec3 deepRed = vec3(0.48, 0.03, 0.08);
        vec3 brightRed = vec3(0.96, 0.14, 0.22);
        vec3 col = mix(ink, deepRed, clamp(rimInner * 0.9 + rays * 0.5, 0.0, 1.0));
        col = mix(col, brightRed, clamp(rimOuter * 1.15, 0.0, 1.0));
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

const _vRoot = new THREE.Vector3();
const _vCenter = new THREE.Vector3();
const _vBoltStart = new THREE.Vector3();
const _vBoltEnd = new THREE.Vector3();

export class AssassinLv50VfxPlayer {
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
  private opts: PlayAssassinLv50Options | null = null;
  private lastAudioPhase = '';
  private boltRefreshAccum = 0;
  private emberCursor = 0;
  private debrisCursor = 0;
  private pointLightDecay = 0;

  // Sprite sheet layer (8x10 = 80 frames, NormalBlending preserving rich black-and-crimson art)
  private readonly cardGeo: THREE.PlaneGeometry;
  private readonly energyMat: THREE.ShaderMaterial;
  private readonly energyCard: THREE.Mesh;

  // TRUE 3D articulated dark shadow-ink Dire Wolf + wispy aura shell + eclipse takeoff portal + dark wake ribbons
  private readonly wolfGroup = new THREE.Group();
  private readonly wolfBodyMat: THREE.ShaderMaterial;
  private readonly wolfManeMat: THREE.ShaderMaterial;
  private readonly wolfAuraMat: THREE.ShaderMaterial;
  private readonly wolfGlowMat: THREE.MeshBasicMaterial;
  private readonly wolfPortalGroup = new THREE.Group();
  private readonly wolfPortalDiscMat: THREE.ShaderMaterial;
  private readonly wolfPortalRingMat: THREE.MeshBasicMaterial;
  private readonly wolfPortalInnerRingMat: THREE.MeshBasicMaterial;
  private readonly wolfGeos: THREE.BufferGeometry[] = [];
  private readonly wolfHeadPivot = new THREE.Group();
  private readonly wolfProceduralHead = new THREE.Group();
  private readonly wolfGlbHeadAnchor = new THREE.Group();
  private readonly wolfLowerJawPivot = new THREE.Group();
  private wolfGlbMounted = false;
  private wolfGlbJawPivot: THREE.Object3D | null = null;
  private wolfGlbMats: THREE.ShaderMaterial[] = [];
  private readonly wolfLegPivots: THREE.Group[] = [];
  private readonly wolfTailSegs: THREE.Group[] = [];
  private readonly wolfTrails: Array<{
    geo: THREE.BufferGeometry;
    mat: THREE.ShaderMaterial;
    mesh: THREE.Mesh;
    pts: THREE.Vector3[];
    side: number;
    yOffset: number;
    headW: number;
  }> = [];

  // Ground-locked eclipse rune circle, billowing dark ink & flame aura (NO pink tube!)
  private readonly discGeo: THREE.PlaneGeometry;
  private readonly runeMat: THREE.ShaderMaterial;
  private readonly runeMesh: THREE.Mesh;
  private readonly shadowInkMat: THREE.ShaderMaterial;
  private readonly shadowInkMesh: THREE.Mesh;

  // 3D Aerial Claw Cage around leaping Assassin (NormalBlending obsidian-crimson crescents!)
  private readonly cageGroup = new THREE.Group();
  private readonly cageGeo: THREE.BufferGeometry;
  private readonly cageMats: THREE.ShaderMaterial[] = [];

  // Ground fissure slam crater, billowing dark smoke ring & sharp black-crimson lightning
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

  private readonly hitMarkers: HitMarker50[] = [
    {
      frame80: 21,
      fired: false,
      kind: 'wolf_lunge',
      damageMultiplier: 0.56,
      radius: 4.8,
      isCritical: false,
      stunSec: 0.35,
      hitstopSec: 0,
      shake: 0.14,
      audio: 'wolf_lunge',
    },
    {
      frame80: 30,
      fired: false,
      kind: 'wolf_lunge',
      damageMultiplier: 0.62,
      radius: 5.2,
      isCritical: false,
      stunSec: 0.4,
      hitstopSec: 0,
      shake: 0.16,
    },
    {
      frame80: 41,
      fired: false,
      kind: 'aerial_claw_cage',
      damageMultiplier: 0.72,
      radius: 5.8,
      isCritical: true,
      stunSec: 0.55,
      hitstopSec: 0.036,
      shake: 0.2,
      audio: 'aerial_cage',
    },
    {
      frame80: 49,
      fired: false,
      kind: 'aerial_claw_cage',
      damageMultiplier: 0.78,
      radius: 6.0,
      isCritical: true,
      stunSec: 0.6,
      hitstopSec: 0.04,
      shake: 0.22,
    },
    {
      frame80: 60,
      fired: false,
      kind: 'fissure_slam',
      damageMultiplier: 1.65,
      radius: 7.4,
      isCritical: true,
      stunSec: 1.25,
      hitstopSec: 0.068,
      shake: 0.38,
      audio: 'fissure_slam',
    },
  ];

  constructor(scene: THREE.Scene, quality: AssassinVfxQuality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.root.visible = false;
    this.scene.add(this.root);

    this.sheetTex = loadAssassinSpriteSheetTexture(
      ASSASSIN_LV50_SHEET_URL,
      ASSASSIN_LV50_SHEET_FALLBACK_URL,
    );

    const cardH = 3.6;
    const cardW = cardH * ASSASSIN_LV50_SHEET_META.aspect;
    this.cardGeo = createAssassinSpriteQuadGeo(cardW, cardH, true);

    // NormalBlending card keeps dark eclipse flames, red rune circle, wolf streaks, flying rocks & dark smoke razor-sharp!
    this.energyMat = createAssassinSheetShaderMat(this.sheetTex, ASSASSIN_LV50_SHEET_META, {
      additive: false,
      extractEnergy: 0.86,
      preserveInk: 0.94,
      maskCenter: [0.44, 0.48],
      maskRadii: [0.14, 0.28],
      maskStrength: 0.82,
      edgeFeather: 0.03,
      bottomFeather: 0.01,
      tintHex: 0xffffff,
      brightness: 1.18,
      contrast: 1.24,
      satBoost: 1.48,
    });
    this.energyCard = new THREE.Mesh(this.cardGeo, this.energyMat);
    this.energyCard.renderOrder = 18;
    this.root.add(this.energyCard);

    // TRUE 3D Dark Shadow-Ink Dire Wolf (pitch-black void core + crimson Fresnel rim + wispy smoke dissolution)
    this.wolfBodyMat = createShadowWolfShaderMat({
      inkHex: 0x050103,
      midHex: 0x5c0512,
      rimHex: 0xf51c2e,
      rimPower: 1.85,
      noiseScale: 2.35,
      flowSpeed: 4.8,
      baseAlpha: 0.96,
      edgeDissolve: 0.34,
    });
    this.wolfManeMat = createShadowWolfShaderMat({
      inkHex: 0x0a0205,
      midHex: 0x990b1d,
      rimHex: 0xff3b4d,
      rimPower: 1.35,
      noiseScale: 3.1,
      flowSpeed: 6.4,
      baseAlpha: 0.92,
      edgeDissolve: 0.56,
    });
    this.wolfAuraMat = createShadowWolfShaderMat({
      inkHex: 0x040103,
      midHex: 0x3b030c,
      rimHex: 0xe61c2e,
      rimPower: 1.2,
      noiseScale: 2.8,
      flowSpeed: 5.5,
      baseAlpha: 0.56,
      edgeDissolve: 0.72,
      backSide: true,
    });
    this.wolfGlowMat = new THREE.MeshBasicMaterial({
      color: 0xff2b3d,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.wolfGeos.push(g);
      return g;
    };

    // Muscular bounding 3D torso (chest -> lean waist -> powerful haunches -> arched neck) + shadow aura shells
    const chestGeo = trackGeo(new THREE.SphereGeometry(0.48, 16, 12));
    const chest = new THREE.Mesh(chestGeo, this.wolfBodyMat);
    chest.scale.set(0.86, 0.96, 1.42);
    chest.position.set(0, 0.08, 0.38);
    chest.renderOrder = 20;
    this.wolfGroup.add(chest);
    const chestAura = new THREE.Mesh(chestGeo, this.wolfAuraMat);
    chestAura.scale.set(1.06, 1.18, 1.72);
    chestAura.position.set(0, 0.1, 0.3);
    chestAura.renderOrder = 19;
    this.wolfGroup.add(chestAura);

    const waistGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.39, 0.98, 12));
    waistGeo.rotateX(Math.PI * 0.5);
    const waist = new THREE.Mesh(waistGeo, this.wolfBodyMat);
    waist.scale.set(0.88, 0.88, 1.0);
    waist.position.set(0, 0.04, -0.22);
    waist.renderOrder = 20;
    this.wolfGroup.add(waist);
    const waistAura = new THREE.Mesh(waistGeo, this.wolfAuraMat);
    waistAura.scale.set(1.12, 1.16, 1.18);
    waistAura.position.set(0, 0.06, -0.28);
    waistAura.renderOrder = 19;
    this.wolfGroup.add(waistAura);

    const haunchGeo = trackGeo(new THREE.SphereGeometry(0.37, 12, 10));
    const haunch = new THREE.Mesh(haunchGeo, this.wolfBodyMat);
    haunch.scale.set(0.9, 0.94, 1.16);
    haunch.position.set(0, 0.06, -0.74);
    haunch.renderOrder = 20;
    this.wolfGroup.add(haunch);
    const haunchAura = new THREE.Mesh(haunchGeo, this.wolfAuraMat);
    haunchAura.scale.set(1.14, 1.18, 1.48);
    haunchAura.position.set(0, 0.08, -0.86);
    haunchAura.renderOrder = 19;
    this.wolfGroup.add(haunchAura);

    const neckGeo = trackGeo(new THREE.CylinderGeometry(0.29, 0.44, 0.7, 12));
    const neck = new THREE.Mesh(neckGeo, this.wolfBodyMat);
    neck.rotation.x = Math.PI * 0.34;
    neck.position.set(0, 0.35, 0.82);
    neck.renderOrder = 20;
    this.wolfGroup.add(neck);

    // Jagged swept-back dark shadow flame mane & dorsal spine fins (matching skill artwork silhouette!)
    const spikeGeo = trackGeo(new THREE.ConeGeometry(0.135, 0.72, 6));
    spikeGeo.rotateX(-Math.PI * 0.42);
    const manePositions: Array<[number, number, number, number, number]> = [
      [0, 0.68, 0.72, 1.28, 0],
      [-0.24, 0.56, 0.74, 1.1, 0.38],
      [0.24, 0.56, 0.74, 1.1, -0.38],
      [-0.4, 0.36, 0.62, 1.02, 0.72],
      [0.4, 0.36, 0.62, 1.02, -0.72],
      [-0.26, 0.52, 0.36, 0.96, 0.42],
      [0.26, 0.52, 0.36, 0.96, -0.42],
      [0, 0.6, 0.3, 1.22, 0],
      [0, 0.48, -0.1, 0.98, 0],
      [0, 0.4, -0.5, 0.84, 0],
      [0, 0.34, -0.84, 0.76, 0],
    ];
    for (const [mx, my, mz, ms, rz] of manePositions) {
      const sp = new THREE.Mesh(spikeGeo, this.wolfManeMat);
      sp.position.set(mx, my, mz);
      sp.rotation.z = rz;
      sp.scale.setScalar(ms);
      sp.renderOrder = 20;
      this.wolfGroup.add(sp);
    }

    // Head Pivot (hosts GLB skillass-v2.glb head when cached, otherwise procedural roaring 3D shadow wolf head)
    this.wolfHeadPivot.position.set(0, 0.48, 1.08);
    this.wolfGroup.add(this.wolfHeadPivot);
    this.wolfHeadPivot.add(this.wolfGlbHeadAnchor);
    this.wolfHeadPivot.add(this.wolfProceduralHead);

    const skullGeo = trackGeo(new THREE.SphereGeometry(0.34, 14, 10));
    const skull = new THREE.Mesh(skullGeo, this.wolfBodyMat);
    skull.scale.set(0.94, 0.84, 1.18);
    skull.renderOrder = 20;
    this.wolfProceduralHead.add(skull);
    const skullAura = new THREE.Mesh(skullGeo, this.wolfAuraMat);
    skullAura.scale.set(1.12, 1.04, 1.38);
    skullAura.position.z = -0.06;
    skullAura.renderOrder = 19;
    this.wolfProceduralHead.add(skullAura);

    const muzzleGeo = trackGeo(new THREE.ConeGeometry(0.2, 0.72, 8));
    muzzleGeo.rotateX(Math.PI * 0.5);
    const muzzle = new THREE.Mesh(muzzleGeo, this.wolfBodyMat);
    muzzle.scale.set(0.98, 0.62, 1.0);
    muzzle.position.set(0, 0.01, 0.44);
    muzzle.renderOrder = 20;
    this.wolfProceduralHead.add(muzzle);

    // Swept pointed shadow-flame ears
    const earGeo = trackGeo(new THREE.ConeGeometry(0.095, 0.46, 5));
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, this.wolfManeMat);
      ear.position.set(side * 0.21, 0.34, -0.06);
      ear.rotation.set(-0.4, 0, -side * 0.26);
      ear.renderOrder = 20;
      this.wolfProceduralHead.add(ear);
    }

    // Piercing glowing scarlet eyes
    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.062, 8, 8));
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, this.wolfGlowMat);
      eye.scale.set(1.45, 0.62, 1.05);
      eye.position.set(side * 0.165, 0.11, 0.26);
      eye.renderOrder = 22;
      this.wolfProceduralHead.add(eye);
    }

    // Articulated roaring lower jaw + glowing fangs
    this.wolfLowerJawPivot.position.set(0, -0.1, 0.04);
    const jawGeo = trackGeo(new THREE.ConeGeometry(0.155, 0.58, 7));
    jawGeo.rotateX(Math.PI * 0.5);
    const jaw = new THREE.Mesh(jawGeo, this.wolfBodyMat);
    jaw.scale.set(0.9, 0.42, 1.0);
    jaw.position.set(0, -0.02, 0.29);
    jaw.renderOrder = 20;
    this.wolfLowerJawPivot.add(jaw);

    const fangGeo = trackGeo(new THREE.ConeGeometry(0.036, 0.19, 5));
    for (const side of [-1, 1]) {
      const uf = new THREE.Mesh(fangGeo, this.wolfGlowMat);
      uf.rotation.x = Math.PI;
      uf.position.set(side * 0.09, -0.06, 0.55);
      uf.renderOrder = 22;
      this.wolfProceduralHead.add(uf);

      const lf = new THREE.Mesh(fangGeo, this.wolfGlowMat);
      lf.position.set(side * 0.075, 0.055, 0.45);
      lf.renderOrder = 22;
      this.wolfLowerJawPivot.add(lf);
    }
    this.wolfProceduralHead.add(this.wolfLowerJawPivot);

    // 4 articulated leaping shadow legs with oversized crimson claws
    const upperLegGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.1, 0.7, 8));
    const lowerLegGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.068, 0.68, 8));
    const clawGeo = trackGeo(new THREE.ConeGeometry(0.038, 0.3, 5));
    clawGeo.rotateX(Math.PI * 0.42);
    const legSpecs: Array<[number, number, number]> = [
      [-0.32, -0.08, 0.56],  // front-left
      [0.32, -0.08, 0.56],   // front-right
      [-0.3, -0.06, -0.78],  // back-left
      [0.3, -0.06, -0.78],   // back-right
    ];
    for (const [lx, ly, lz] of legSpecs) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, ly, lz);
      const upper = new THREE.Mesh(upperLegGeo, this.wolfBodyMat);
      upper.position.y = -0.3;
      upper.renderOrder = 20;
      const lower = new THREE.Mesh(lowerLegGeo, this.wolfBodyMat);
      lower.position.set(0, -0.78, 0.14);
      lower.rotation.x = -0.34;
      lower.renderOrder = 20;
      for (let c = -1; c <= 1; c++) {
        const cl = new THREE.Mesh(clawGeo, this.wolfManeMat);
        cl.position.set(c * 0.06, -1.08, 0.36);
        cl.renderOrder = 21;
        pivot.add(cl);
      }
      pivot.add(upper, lower);
      this.wolfLegPivots.push(pivot);
      this.wolfGroup.add(pivot);
    }

    // 4-segment whipping smoky spectral shadow tail
    const tailSegGeo = trackGeo(new THREE.ConeGeometry(0.17, 0.66, 7));
    tailSegGeo.rotateX(-Math.PI * 0.5);
    let tailParent: THREE.Object3D = this.wolfGroup;
    for (let tIdx = 0; tIdx < 4; tIdx++) {
      const tp = new THREE.Group();
      tp.position.set(0, tIdx === 0 ? 0.1 : 0.02, tIdx === 0 ? -1.02 : -0.4);
      const tm = new THREE.Mesh(tailSegGeo, tIdx === 0 ? this.wolfBodyMat : this.wolfManeMat);
      const sc = 1.06 - tIdx * 0.16;
      tm.scale.set(sc, sc * 1.15, 1.06);
      tm.position.z = -0.24;
      tm.renderOrder = 20;
      tp.add(tm);
      tailParent.add(tp);
      this.wolfTailSegs.push(tp);
      tailParent = tp;
    }

    this.wolfGroup.visible = false;
    this.root.add(this.wolfGroup);

    // 3D Swirling Dark Eclipse Portal framing the takeoff point where the shadow wolf bursts out
    this.wolfPortalDiscMat = createShadowPortalDiscMat();
    this.wolfPortalRingMat = new THREE.MeshBasicMaterial({
      color: ASSASSIN_VFX_PALETTE.crimsonBright,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.wolfPortalInnerRingMat = new THREE.MeshBasicMaterial({
      color: ASSASSIN_VFX_PALETTE.crimsonCore,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const portalDisc = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.78, 36)), this.wolfPortalDiscMat);
    portalDisc.renderOrder = 15;
    const portalOuter = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.62, 0.09, 10, 36)), this.wolfPortalRingMat);
    portalOuter.renderOrder = 16;
    const portalInner = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.24, 0.055, 8, 32)), this.wolfPortalInnerRingMat);
    portalInner.renderOrder = 16;
    this.wolfPortalGroup.add(portalDisc, portalOuter, portalInner);
    this.wolfPortalGroup.visible = false;
    this.root.add(this.wolfPortalGroup);

    // 4 swirling dark shadow-ink & crimson wake ribbons (2 flank + 1 dorsal spine + 1 low under-shadow)
    const trailSpecs: Array<[number, number, number]> = [
      [-1, 0.1, 0.42],
      [1, 0.1, 0.42],
      [0, 0.62, 0.56],
      [0, -0.35, 0.46],
    ];
    for (const [side, yOffset, headW] of trailSpecs) {
      const geo = createDynamicRibbonGeo(WOLF_TRAIL_SEGS);
      const mat = createAssassinSlashCrescentMat(
        ASSASSIN_VFX_PALETTE.voidBlack,
        side === 0 ? ASSASSIN_VFX_PALETTE.crimsonDeep : ASSASSIN_VFX_PALETTE.crimsonBright,
        side === 0 ? ASSASSIN_VFX_PALETTE.crimsonBright : ASSASSIN_VFX_PALETTE.crimsonCore,
      );
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = side === 0 ? 18 : 19;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= WOLF_TRAIL_SEGS; s++) pts.push(new THREE.Vector3());
      this.wolfTrails.push({ geo, mat, mesh, pts, side, yOffset, headW });
      this.root.add(mesh);
    }

    // Ground eclipse rune disc & billowing shadow ink
    this.discGeo = new THREE.PlaneGeometry(1, 1);
    this.discGeo.rotateX(-Math.PI * 0.5);

    this.shadowInkMat = createAssassinShadowInkMat(
      ASSASSIN_VFX_PALETTE.voidBlack,
      ASSASSIN_VFX_PALETTE.crimsonDeep,
    );
    this.shadowInkMesh = new THREE.Mesh(this.discGeo, this.shadowInkMat);
    this.shadowInkMesh.renderOrder = 5;
    this.root.add(this.shadowInkMesh);

    this.runeMat = createAssassinEclipseRuneMat(
      ASSASSIN_VFX_PALETTE.inkShadow,
      ASSASSIN_VFX_PALETTE.crimsonBright,
      ASSASSIN_VFX_PALETTE.crimsonDeep,
    );
    this.runeMesh = new THREE.Mesh(this.discGeo, this.runeMat);
    this.runeMesh.renderOrder = 7;
    this.root.add(this.runeMesh);

    // 3D Aerial Claw Cage (4 intersecting obsidian-black + blood-crimson crescent blades!)
    this.cageGeo = createSwordWaveCrescentGeo(1.45, 2.55, Math.PI * 1.48, 32, 0.18);
    const angles: Array<[number, number, number]> = [
      [0.42, 0, 0.52],
      [-0.42, Math.PI * 0.5, -0.52],
      [0.62, Math.PI, 0.85],
      [-0.58, Math.PI * 1.5, -0.85],
    ];
    for (let i = 0; i < angles.length; i++) {
      const mat = createAssassinSlashCrescentMat(
        ASSASSIN_VFX_PALETTE.voidBlack,
        i % 2 === 0 ? ASSASSIN_VFX_PALETTE.crimsonBright : ASSASSIN_VFX_PALETTE.crimsonMid,
        ASSASSIN_VFX_PALETTE.crimsonCore,
      );
      const m = new THREE.Mesh(this.cageGeo, mat);
      m.rotation.set(angles[i][0], angles[i][1], angles[i][2]);
      m.renderOrder = 19;
      this.cageMats.push(mat);
      this.cageGroup.add(m);
    }
    this.cageGroup.visible = false;
    this.root.add(this.cageGroup);

    // Ground fissure slam crater + billowing charcoal-obsidian smoke ring (Rows 7-9)
    this.fissureTex = createAssassinCrackedFissureTex();
    this.fissureMat = new THREE.MeshBasicMaterial({
      map: this.fissureTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.fissureMesh = new THREE.Mesh(this.discGeo, this.fissureMat);
    this.fissureMesh.renderOrder = 8;
    this.root.add(this.fissureMesh);

    this.smokeRingMat = createAssassinSmokeRingMat(
      ASSASSIN_VFX_PALETTE.smokeDark,
      0x585052,
      ASSASSIN_VFX_PALETTE.crimsonMid,
    );
    this.smokeRingMesh = new THREE.Mesh(this.discGeo, this.smokeRingMat);
    this.smokeRingMesh.renderOrder = 9;
    this.root.add(this.smokeRingMesh);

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

    this.embers = createAssassinEmberPool(108, 0.27, ASSASSIN_VFX_PALETTE.crimsonBright);
    this.scene.add(this.embers.points);

    this.debrisGeo = new THREE.DodecahedronGeometry(0.18, 0);
    this.debris = createAssassinDebrisSystem(this.debrisGeo, 42, ASSASSIN_VFX_PALETTE.rockDark);
    this.scene.add(this.debris.mesh);

    this.impactLight = new PooledVfxLight(0xdc2626, 0, 16, 2);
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

  public playAssassinSkill50(options: PlayAssassinLv50Options): void {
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
    this.tryAttachGlbWolfHead();
    this.opts.onAudioBeat?.('eclipse_rift');
  }

  private tryAttachGlbWolfHead(): void {
    if (this.wolfGlbMounted) return;
    const rawAsset = getAssSkillRawGltfAsset();
    if (!rawAsset) {
      void preloadOptionalAssSkillVfxModel();
      return;
    }
    try {
      const makeHeadMat = () =>
        createShadowWolfShaderMat({
          inkHex: 0x050103,
          midHex: 0x6b0614,
          rimHex: 0xff2b3d,
          rimPower: 1.65,
          noiseScale: 2.5,
          flowSpeed: 5.2,
          baseAlpha: 0.96,
          edgeDissolve: 0.36,
        });
      if (rawAsset.upperJawGeo && rawAsset.lowerJawGeo) {
        const upMat = makeHeadMat();
        const loMat = makeHeadMat();
        const upperMesh = new THREE.Mesh(rawAsset.upperJawGeo, upMat);
        upperMesh.renderOrder = 21;
        const lowerPivot = new THREE.Group();
        lowerPivot.position.copy(rawAsset.jawPivotOffset);
        const lowerMesh = new THREE.Mesh(rawAsset.lowerJawGeo, loMat);
        lowerMesh.renderOrder = 21;
        lowerPivot.add(lowerMesh);
        this.wolfGlbHeadAnchor.add(upperMesh, lowerPivot);
        this.wolfGlbHeadAnchor.scale.setScalar(1.0);
        this.wolfGlbJawPivot = lowerPivot;
        this.wolfGlbMats.push(upMat, loMat);
      } else {
        const cloned = SkeletonUtils.clone(rawAsset.scene);
        cloned.traverse((node) => {
          if (node instanceof THREE.Mesh) {
            const m = makeHeadMat();
            node.material = m;
            node.renderOrder = 21;
            this.wolfGlbMats.push(m);
          }
        });
        cloned.scale.setScalar(1.0);
        this.wolfGlbHeadAnchor.add(cloned);
      }
      this.wolfGlbMounted = true;
      this.wolfProceduralHead.visible = false;
    } catch {
      this.wolfProceduralHead.visible = true;
    }
  }

  public update(dt: number, camera: THREE.Camera | null): void {
    const safeDt = clampAssassinDt(dt);
    const now = performance.now() * 0.001;
    updateAssassinEmbers(this.embers, now, safeDt);
    updateAssassinDebrisSystem(this.debris, now, 18.0);

    if (this.pointLightDecay > 0) {
      this.pointLightDecay = Math.max(0, this.pointLightDecay - safeDt * 3.2);
      this.impactLight.intensity = this.pointLightDecay * 8.5;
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

    const nearest = findNearestTargetInRadius(_vRoot, MAX_LOCK_RANGE, this.trackedRef, this.targetsRef);
    const distToNearest = nearest
      ? Math.hypot(nearest.position.x - _vRoot.x, nearest.position.z - _vRoot.z)
      : 0;
    if (nearest && p < 0.72) {
      const targetYaw = Math.atan2(nearest.position.x - _vRoot.x, nearest.position.z - _vRoot.z);
      this.aimYaw = dampAngle(this.aimYaw, targetYaw, 14, safeDt);
    }
    const sinY = Math.sin(this.aimYaw);
    const cosY = Math.cos(this.aimYaw);

    const forwardDist = nearest
      ? THREE.MathUtils.clamp(distToNearest * 0.6, 0.6, 3.2)
      : 1.25;
    _vCenter.set(_vRoot.x + sinY * forwardDist, this.groundY, _vRoot.z + cosY * forwardDist);

    let phase: AssassinLv50MotionState['phase'] = 'eclipse_rift';
    let liftY = 0;
    if (p >= 0.88) {
      phase = 'recover';
    } else if (p >= 0.7) {
      phase = 'fissure_slam';
      liftY = Math.max(0, (1 - smoothstep01(0.7, 0.74, p)) * 1.15);
    } else if (p >= 0.42) {
      phase = 'aerial_cage';
      liftY = Math.sin(smoothstep01(0.42, 0.7, p) * Math.PI) * 1.48;
    } else if (p >= 0.2) {
      phase = 'wolf_lunge';
    }

    if (phase !== this.lastAudioPhase) {
      this.lastAudioPhase = phase;
      if (phase === 'recover') this.opts.onAudioBeat?.('recover');
    }

    this.opts.onMotion?.({
      phase,
      progress: p,
      aimYaw: this.aimYaw,
      liftY,
      isIFrame: p < 0.88,
    });

    this.root.position.set(_vRoot.x, this.groundY, _vRoot.z);
    this.root.updateMatrixWorld();
    const lx = sinY * forwardDist * 0.55;
    const lz = cosY * forwardDist * 0.55;

    // 1. Main dual-frame crossfaded 8x10 sprite energy card (NormalBlending, dark ink + blood crimson!)
    setAssassinSheetFrame(this.energyMat, frame80, 0, ASSASSIN_LV50_SHEET_META.totalFrames - 1);
    const mainFade = smoothstep01(0.0, 0.06, p) * (1 - smoothstep01(0.86, 1.0, p));
    const wolfOverlaySuppress = 1 - smoothstep01(0.14, 0.19, p) * (1 - smoothstep01(0.43, 0.49, p)) * 0.62;
    this.energyMat.uniforms.uOpacity.value =
      mainFade * wolfOverlaySuppress * (phase === 'fissure_slam' ? 0.98 : 0.88);
    this.energyCard.position.set(0, 0.04 + liftY * 0.5, 0);
    this.energyCard.scale.setScalar(1.08 + smoothstep01(0.68, 0.9, p) * 0.34);
    faceCameraYawOnly(this.energyCard, camera);

    // 2. Rows 0-1: Crisp ground-locked Eclipse Rune Circle + billowing dark ink
    const riftEnv = smoothstep01(0.0, 0.08, p) * (1 - smoothstep01(0.84, 1.0, p));
    this.runeMesh.position.set(lx * 0.2, 0.045, lz * 0.2);
    this.runeMesh.scale.setScalar(5.2 + smoothstep01(0.0, 0.2, p) * 2.4 + smoothstep01(0.7, 0.9, p) * 2.2);
    this.runeMat.uniforms.uTime.value = this.elapsed;
    this.runeMat.uniforms.uOpacity.value = riftEnv * 0.98;

    this.shadowInkMesh.position.set(lx * 0.35, 0.025, lz * 0.35);
    this.shadowInkMesh.scale.setScalar(6.2 + smoothstep01(0.7, 0.95, p) * 3.8);
    this.shadowInkMat.uniforms.uTime.value = this.elapsed;
    this.shadowInkMat.uniforms.uOpacity.value = riftEnv * 0.88;

    // 3. Rows 2-3: TRUE 3D articulated Dire Wolf leaping out of 3D crimson eclipse portal straight onto target!
    const wolfEnv = smoothstep01(0.14, 0.19, p) * (1 - smoothstep01(0.43, 0.5, p));
    this.wolfGroup.visible = wolfEnv > 0.01;
    this.wolfPortalGroup.visible = wolfEnv > 0.01;
    if (wolfEnv > 0.01) {
      this.tryAttachGlbWolfHead();
      const surge = easeInOutSine(smoothstep01(0.14, 0.46, p));
      const jumpDist = nearest ? THREE.MathUtils.clamp(distToNearest, 1.8, 6.8) : 4.4;
      const wolfDist = 0.55 + surge * (jumpDist - 0.55);
      const jumpArcY = 1.48 + Math.sin(surge * Math.PI) * 1.24;
      const leapPitchX = -Math.cos(surge * Math.PI) * 0.3;

      this.wolfBodyMat.uniforms.uOpacity.value = wolfEnv * 0.98;
      this.wolfBodyMat.uniforms.uTime.value = this.elapsed;
      this.wolfManeMat.uniforms.uOpacity.value = wolfEnv * 0.96;
      this.wolfManeMat.uniforms.uTime.value = this.elapsed;
      this.wolfAuraMat.uniforms.uOpacity.value = wolfEnv * 0.88;
      this.wolfAuraMat.uniforms.uTime.value = this.elapsed;
      this.wolfGlowMat.opacity = wolfEnv * 0.98;
      for (const m of this.wolfGlbMats) {
        m.uniforms.uOpacity.value = wolfEnv * 0.98;
        m.uniforms.uTime.value = this.elapsed;
      }

      // 3D swirling eclipse takeoff portal directly behind caster pointing along aimYaw
      this.wolfPortalGroup.position.set(sinY * 0.25, 1.55, cosY * 0.25);
      this.wolfPortalGroup.rotation.set(0, this.aimYaw, this.elapsed * 3.8);
      this.wolfPortalGroup.scale.setScalar((0.35 + easeOutCubic(Math.min(1, surge * 3.0)) * 0.92) * (0.4 + 0.6 * wolfEnv));
      this.wolfPortalDiscMat.uniforms.uOpacity.value = wolfEnv * 0.95;
      this.wolfPortalDiscMat.uniforms.uTime.value = this.elapsed;
      this.wolfPortalRingMat.opacity = wolfEnv * 0.92;
      this.wolfPortalInnerRingMat.opacity = wolfEnv * 0.82;

      // Local +Z of the 3D wolf rig is the snout; rotation.y = aimYaw maps +Z straight at the target!
      this.wolfGroup.position.set(sinY * wolfDist, jumpArcY, cosY * wolfDist);
      this.wolfGroup.rotation.set(leapPitchX, this.aimYaw, 0, 'YXZ');
      const wolfScale = 1.32 + easeOutCubic(smoothstep01(0.14, 0.32, p)) * 0.32;
      this.wolfGroup.scale.setScalar(wolfScale);

      // Animate roaring jaws opening wide on takeoff and snapping shut on target strike!
      const jawOpen = Math.sin(Math.min(1, surge * 1.15) * Math.PI) * 0.68;
      this.wolfLowerJawPivot.rotation.x = jawOpen;
      if (this.wolfGlbJawPivot) this.wolfGlbJawPivot.rotation.x = jawOpen;

      // Articulated bounding legs: front reach forward & rake down; rear push off backward
      const frontSwing = -0.82 - surge * 0.42 + Math.sin(surge * Math.PI * 2) * 0.14;
      const backSwing = 0.76 + surge * 0.34 - Math.sin(surge * Math.PI * 2) * 0.14;
      this.wolfLegPivots[0].rotation.x = frontSwing;
      this.wolfLegPivots[1].rotation.x = frontSwing + 0.08;
      this.wolfLegPivots[2].rotation.x = backSwing;
      this.wolfLegPivots[3].rotation.x = backSwing - 0.08;

      // Whipping S-curve spectral tail
      for (let tIdx = 0; tIdx < this.wolfTailSegs.length; tIdx++) {
        this.wolfTailSegs[tIdx].rotation.y = Math.sin(this.elapsed * 14 - tIdx * 0.9) * (0.22 + tIdx * 0.08);
        this.wolfTailSegs[tIdx].rotation.x = 0.08 + Math.cos(this.elapsed * 10 - tIdx * 0.7) * 0.08;
      }

      // 4 dark shadow-ink & crimson wake ribbons streaming back into the eclipse portal
      for (const tr of this.wolfTrails) {
        tr.mesh.visible = this.quality !== 'low' && (this.quality === 'high' || tr.side !== 0);
        if (!tr.mesh.visible) continue;
        const sideX = cosY * 0.62 * tr.side;
        const sideZ = -sinY * 0.62 * tr.side;
        for (let s = 0; s <= WOLF_TRAIL_SEGS; s++) {
          const back = s / WOLF_TRAIL_SEGS;
          const distBack = THREE.MathUtils.lerp(wolfDist + 0.42, 0.22, back);
          const arcBack = Math.sin(THREE.MathUtils.lerp(surge, 0, back) * Math.PI) * 1.18;
          tr.pts[s].set(
            sinY * distBack + sideX * (1 - back * 0.42),
            1.42 + tr.yOffset * (1 - back * 0.35) + arcBack + Math.sin(this.elapsed * 13 + back * 5.5 + tr.side) * 0.14,
            cosY * distBack + sideZ * (1 - back * 0.42),
          );
        }
        updateDynamicCurveRibbon(tr.geo, tr.pts, tr.headW, 0.06);
        tr.mat.uniforms.uOpacity.value = wolfEnv * (tr.side === 0 ? 0.76 : 0.88);
        tr.mat.uniforms.uTime.value = this.elapsed;
      }
    } else {
      for (const tr of this.wolfTrails) tr.mesh.visible = false;
    }

    // 4. Rows 4-5: 3D Spinning Aerial Claw Cage (obsidian-black + blood-crimson crescents)
    const cageEnv = smoothstep01(0.42, 0.47, p) * (1 - smoothstep01(0.62, 0.69, p));
    this.cageGroup.visible = cageEnv > 0.01;
    if (cageEnv > 0.01) {
      this.cageGroup.position.set(0, 1.28 + liftY * 0.82, 0);
      this.cageGroup.rotation.y += safeDt * 8.6;
      this.cageGroup.rotation.z = Math.sin(this.elapsed * 7.2) * 0.28;
      const cs = 0.94 + easeOutCubic(smoothstep01(0.42, 0.62, p)) * 0.68;
      this.cageGroup.scale.setScalar(cs);
      for (let i = 0; i < this.cageMats.length; i++) {
        this.cageMats[i].uniforms.uOpacity.value = cageEnv * 0.98;
        this.cageMats[i].uniforms.uTime.value = this.elapsed;
      }
    }

    // 5. Rows 7-9: Massive Ground Fissure Slam + dark billowing smoke ring + sharp red-black lightning
    const slamEnv = smoothstep01(0.7, 0.75, p) * (1 - smoothstep01(0.87, 1.0, p));
    this.fissureMesh.position.set(lx, 0.055, lz);
    this.fissureMesh.scale.setScalar(6.2 + easeOutCubic(smoothstep01(0.7, 0.96, p)) * 3.4);
    this.fissureMat.opacity = slamEnv * 0.98;

    this.smokeRingMesh.position.set(lx, 0.08, lz);
    this.smokeRingMesh.scale.setScalar(2.6 + easeOutCubic(smoothstep01(0.7, 0.96, p)) * 9.2);
    this.smokeRingMat.uniforms.uTime.value = this.elapsed;
    this.smokeRingMat.uniforms.uOpacity.value = slamEnv * 0.95;

    const activeBolts = this.quality === 'high' ? BOLT_COUNT : this.quality === 'medium' ? 5 : 2;
    this.boltRefreshAccum += safeDt;
    const refresh = this.boltRefreshAccum >= 0.055;
    if (refresh) this.boltRefreshAccum = 0;

    for (let i = 0; i < BOLT_COUNT; i++) {
      const b = this.bolts[i];
      if (slamEnv <= 0.05 || i >= activeBolts) {
        b.mesh.visible = false;
        continue;
      }
      b.mesh.visible = true;
      b.mat.uniforms.uOpacity.value = slamEnv * 0.96;
      if (refresh || b.mesh.userData.needsInit !== false) {
        b.mesh.userData.needsInit = false;
        const ang = (i / activeBolts) * Math.PI * 2 + this.elapsed * 2.5;
        const reach = 2.1 + Math.random() * 2.1;
        _vBoltStart.set(lx, 0.14, lz);
        _vBoltEnd.set(
          lx + Math.cos(ang) * reach,
          2.6 + Math.random() * 2.0,
          lz + Math.sin(ang) * reach,
        );
        populateVolumetricBoltGeo(b.geo, _vBoltStart, _vBoltEnd, BOLT_SEGS, 0.42, 0.08, 2, now + i * 1.9);
      }
    }

    // 6. Hit events synced to frames 21..60
    for (let i = 0; i < this.hitMarkers.length; i++) {
      const hm = this.hitMarkers[i];
      if (!hm.fired && frame80 >= hm.frame80) {
        hm.fired = true;
        if (hm.audio) this.opts.onAudioBeat?.(hm.audio);
        if (hm.shake > 0) this.opts.onCameraShake?.(hm.shake);
        if (hm.hitstopSec > 0) this.opts.onHitStop?.(hm.hitstopSec);

        const emberBurst =
          this.quality === 'high' ? 26 : this.quality === 'medium' ? 14 : 6;
        triggerAssassinEmbers(
          this.embers,
          _vCenter.x,
          this.groundY + (hm.kind === 'aerial_claw_cage' ? 1.5 : 0.8),
          _vCenter.z,
          now,
          this.emberCursor,
          emberBurst,
          hm.kind === 'fissure_slam' ? 1.8 : 1.1,
          3.2,
          8.0,
          2.6,
          7.2,
          0.68,
        );
        this.emberCursor = (this.emberCursor + emberBurst) % this.embers.count;

        if (hm.kind === 'fissure_slam' && this.quality !== 'low') {
          this.impactLight.position.set(_vCenter.x, this.groundY + 1.65, _vCenter.z);
          this.impactLight.color.setHex(0xdc2626);
          this.impactLight.visible = true;
          this.pointLightDecay = 1.0;

          const rockCount = this.quality === 'high' ? 24 : 12;
          triggerAssassinDebrisBurst(
            this.debris,
            _vCenter.x,
            this.groundY,
            _vCenter.z,
            now,
            this.debrisCursor,
            rockCount,
            3.6,
            8.2,
            5.8,
            10.8,
            1.4,
            1.08,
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
    this.trackedRef = null;
    this.targetsRef = [];
    this.pointLightDecay = 0;
    this.impactLight.visible = false;
    this.impactLight.intensity = 0;
    this.energyMat.uniforms.uOpacity.value = 0;
    this.wolfGroup.visible = false;
    this.wolfPortalGroup.visible = false;
    this.wolfBodyMat.uniforms.uOpacity.value = 0;
    this.wolfManeMat.uniforms.uOpacity.value = 0;
    this.wolfAuraMat.uniforms.uOpacity.value = 0;
    this.wolfGlowMat.opacity = 0;
    this.wolfPortalDiscMat.uniforms.uOpacity.value = 0;
    this.wolfPortalRingMat.opacity = 0;
    this.wolfPortalInnerRingMat.opacity = 0;
    for (const m of this.wolfGlbMats) m.uniforms.uOpacity.value = 0;
    for (const tr of this.wolfTrails) tr.mesh.visible = false;
    this.cageGroup.visible = false;
    this.runeMat.uniforms.uOpacity.value = 0;
    this.shadowInkMat.uniforms.uOpacity.value = 0;
    this.fissureMat.opacity = 0;
    this.smokeRingMat.uniforms.uOpacity.value = 0;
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
    for (const g of this.wolfGeos) g.dispose();
    this.wolfBodyMat.dispose();
    this.wolfManeMat.dispose();
    this.wolfAuraMat.dispose();
    this.wolfGlowMat.dispose();
    this.wolfPortalDiscMat.dispose();
    this.wolfPortalRingMat.dispose();
    this.wolfPortalInnerRingMat.dispose();
    for (const m of this.wolfGlbMats) m.dispose();
    for (const tr of this.wolfTrails) {
      tr.geo.dispose();
      tr.mat.dispose();
    }
    this.discGeo.dispose();
    this.runeMat.dispose();
    this.shadowInkMat.dispose();
    this.fissureTex.dispose();
    this.fissureMat.dispose();
    this.smokeRingMat.dispose();
    this.cageGeo.dispose();
    for (const m of this.cageMats) m.dispose();
    for (const b of this.bolts) {
      b.geo.dispose();
      b.mat.dispose();
    }
    disposeAssassinEmberPool(this.embers);
    disposeAssassinDebrisSystem(this.debris);
    this.debrisGeo.dispose();
  }
}
