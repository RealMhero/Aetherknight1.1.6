import * as THREE from 'three';
import type { NetworkMonsterState } from '../shared/multiplayer';
import {
  type InstantiatedMonsterModel,
  instantiateMonsterFallbackModel,
  instantiateMonsterGlbModel,
  isMonsterGlbFailed,
  type MonsterAnimUniforms,
  type MonsterAutoRig,
  onMonsterGlbFailed,
  onMonsterGlbReady,
  preloadMonsterGlbFile,
} from './monsterGlbModels';
import {
  type AuraKnightBossGlbHandle,
  createAuraKnightBossGlbInstance,
  onCharacterGlbModelsReady,
} from './character/glbModels';
import {
  createShadowReaperBossInstance,
  isShadowReaperBossGlbsFailed,
  onShadowReaperBossFailed,
  onShadowReaperBossReady,
  preloadShadowReaperBossGlbs,
  type ShadowReaperBossHandle,
} from './shadowReaperBoss';
import { createBannerNameplateTexture } from './nameplateRenderer';
import { PHARAOH_BOSS_CONFIG } from './pharaohSpawnConfig';
import {
  getMonsterNameColorByLevelDiff,
  MONSTER_TIER_STATS,
  type MonsterKind,
  type MonsterTierStats,
} from './progression';
import { groundHeightAt, PLAYABLE_RADIUS } from './terrain';
import type { ProceduralTexturePack } from './textures';
import type { WorldCollider } from './world';
import { clampPointToDemonDungeonWalkable } from './demonDungeonConfig';
import { getPharaohFloorIndexAtY, getPharaohOutgoingStairSide } from './world/pharaohTemple';

export type { MonsterKind };
export type MonsterAIState = 'patrol' | 'chase' | 'windup' | 'attack' | 'hitstun' | 'dead';
export type MonsterAnimClipState = 'idle' | 'walk' | 'attack' | 'hit' | 'death';
export type BossSkillKind =
  | 'none'
  | 'aoe_slam'
  | 'energy_wave'
  | 'lord_hellfire_slam'
  | 'lord_crimson_wave'
  | 'lord_cataclysm_cross'
  | 'mini_quake_slam'
  | 'mini_blood_wave'
  | 'ice_spike_barrage'
  | 'ice_boulder_roll'
  | 'ice_cross_beam'
  | 'summit_jump_plunge'
  | 'summit_ice_wave_slash'
  | 'summit_divine_sword_rain';

const SUMMIT_BOSS_SKILL_CFG = {
  plunge: {
    radius: 7.2,
    colorHex: 0x38bdf8,
    coreColorHex: 0x818cf8,
    windupSec: 1.15,
    attackSec: 0.78,
    cooldownSec: 1.85,
    damageMult: 1.45,
  },
  waveSlash: {
    width: 5.8,
    range: 30,
    speed: 21.0,
    colorHex: 0x818cf8,
    coreColorHex: 0xe0f7ff,
    windupSec: 1.05,
    attackSec: 0.76,
    cooldownSec: 1.85,
    damageMult: 1.35,
  },
  swordRain: {
    circleRadius: 3.8,
    count: 7,
    colorHex: 0x60a5fa,
    coreColorHex: 0xe0f7ff,
    windupSec: 1.25,
    attackSec: 0.85,
    cooldownSec: 2.25,
    damageMult: 1.55,
  },
} as const;

const ICE_BOSS_SKILL_CFG = {
  spikes: {
    radius: 4.0,
    colorHex: 0x38bdf8,
    coreColorHex: 0xe0f7ff,
    windupSec: 0.92,
    attackSec: 0.72,
    cooldownSec: 1.5,
    damageMult: 1.55,
  },
  boulder: {
    width: 5.4,
    radius: 2.75,
    range: 36,
    speed: 16.0,
    colorHex: 0x0ea5e9,
    coreColorHex: 0xe0f7ff,
    windupSec: 1.02,
    attackSec: 0.78,
    cooldownSec: 1.6,
    damageMult: 1.85,
  },
  cross: {
    length: 34,
    width: 5.0,
    halfWidth: 2.5,
    colorHex: 0x38bdf8,
    coreColorHex: 0xe0f7ff,
    windupSec: 1.25,
    attackSec: 0.85,
    cooldownSec: 2.1,
    damageMult: 2.15,
  },
} as const;

const DUNGEON_BOSS_SKILL_CFG = {
  mini: {
    slam: {
      radius: 7.2,
      colorHex: 0xf43f5e,
      windupSec: 0.95,
      attackSec: 0.7,
      cooldownSec: 7.0,
      damageMult: 1.55,
    },
    wave: {
      width: 3.4,
      range: 17,
      colorHex: 0xff2244,
      windupSec: 0.85,
      attackSec: 0.65,
      cooldownSec: 6.0,
      damageMult: 1.45,
      speed: 17.5,
    },
  },
  lord: {
    slam: {
      radius: 10.5,
      colorHex: 0x6366f1,
      windupSec: 1.15,
      attackSec: 0.78,
      cooldownSec: 6.5,
      damageMult: 1.85,
    },
    wave: {
      width: 4.4,
      range: 24,
      colorHex: 0x60a5fa,
      windupSec: 0.95,
      attackSec: 0.68,
      cooldownSec: 5.2,
      damageMult: 1.65,
      speed: 19.0,
    },
    cross: {
      length: 22,
      width: 4.2,
      halfWidth: 2.1,
      colorHex: 0x4f46e5,
      coreColorHex: 0xe0f2fe,
      windupSec: 1.25,
      attackSec: 0.76,
      cooldownSec: 9.0,
      damageMult: 2.0,
    },
  },
} as const;

export const PORTAL_SAFE_ZONE_RADIUS = 11.0;
export const MONSTER_PORTAL_KEEP_OUT_RADIUS = 12.0;

export function isPointInsidePortalSafeZone(
  x: number,
  z: number,
  portals: ReadonlyArray<{ x: number; z: number }>,
  radius = PORTAL_SAFE_ZONE_RADIUS,
): boolean {
  const rSq = radius * radius;
  for (let i = 0; i < portals.length; i++) {
    const dx = x - portals[i].x;
    const dz = z - portals[i].z;
    if (dx * dx + dz * dz <= rSq) return true;
  }
  return false;
}

export interface MonsterAttackEvent {
  origin: THREE.Vector3;
  atk: number;
  level: number;
  attackMult: number;
  isBoss?: boolean;
  isBossSlam?: boolean;
  isBossWave?: boolean;
  waveYaw?: number;
  isBossCross?: boolean;
  crossYaw?: number;
  crossLength?: number;
  crossHalfWidth?: number;
  aoeRadius?: number;
  isRanged?: boolean;
  targetPos?: THREE.Vector3;
  vfxColorHex?: number;
  projectileSpeed?: number;
  monsterKind?: MonsterKind;
  iceSkill?: 'ice_spike_barrage' | 'ice_boulder_roll' | 'ice_cross_beam';
  summitSkill?: 'summit_jump_plunge' | 'summit_ice_wave_slash' | 'summit_divine_sword_rain';
  swordRainTargets?: THREE.Vector3[];
  boulderRadius?: number;
  boulderRange?: number;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createMonsterSoftMistTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const blobs = [
      { x: 64, y: 64, r: 58, a: 0.42 },
      { x: 48, y: 52, r: 36, a: 0.34 },
      { x: 80, y: 54, r: 36, a: 0.32 },
      { x: 54, y: 78, r: 36, a: 0.3 },
      { x: 76, y: 76, r: 34, a: 0.28 },
    ];
    for (const b of blobs) {
      const g = ctx.createRadialGradient(b.x, b.y, b.r * 0.08, b.x, b.y, b.r);
      g.addColorStop(0, `rgba(255,255,255,${b.a})`);
      g.addColorStop(0.45, `rgba(235,245,255,${b.a * 0.6})`);
      g.addColorStop(0.8, `rgba(210,225,255,${b.a * 0.2})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const _toPlayer = new THREE.Vector3();
const _toHome = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _targetWorld = new THREE.Vector3();
const _baseEmissiveScratch = new THREE.Color();

const levelLabelTexCache = new Map<string, { texture: THREE.CanvasTexture; aspectRatio: number }>();

function getSharedLevelLabelTexture(
  name: string,
  level: number,
  isBoss: boolean,
  nameColorHex = '#ffffff',
  showQuestIcon = false,
): { texture: THREE.CanvasTexture; aspectRatio: number } {
  const showScroll = Boolean(showQuestIcon);
  const key = `${isBoss ? 'boss' : 'mob'}_${level}_${name}_${nameColorHex}_${showScroll}_${isBoss && level >= 50}`;
  const cached = levelLabelTexCache.get(key);
  if (cached) return cached;

  const text = isBoss
    ? (showScroll ? `Lv.${level} BOSS ${name} 📜` : `Lv.${level} BOSS ${name}`)
    : (showScroll ? `Lv.${level} ${name} 📜` : `Lv.${level} ${name}`);
  const accentHex = isBoss ? '#fbbf24' : nameColorHex;
  const banner = createBannerNameplateTexture({
    text,
    variant: isBoss ? 'boss' : 'monster',
    isMaxLevel: isBoss && level >= 50,
    accentHex,
    textColorHex: isBoss ? undefined : nameColorHex,
  });
  const entry = {
    texture: banner.texture,
    aspectRatio: banner.worldWidth / Math.max(0.01, banner.worldHeight),
  };
  levelLabelTexCache.set(key, entry);
  return entry;
}

let sharedSoftOrbGlowTex: THREE.CanvasTexture | null = null;
function getSoftOrbGlowTexture(): THREE.CanvasTexture {
  if (sharedSoftOrbGlowTex) return sharedSoftOrbGlowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,244,215,0.82)');
    g.addColorStop(0.6, 'rgba(255,180,120,0.28)');
    g.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedSoftOrbGlowTex = tex;
  return tex;
}

function buildMonsterCrescentGeo(
  innerR: number,
  outerR: number,
  arcSpan: number,
  arcSegs = 36,
  radSegs = 5,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= arcSegs; i++) {
    const u = i / arcSegs;
    const angle = Math.PI * 0.5 - arcSpan * 0.5 + u * arcSpan;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const belly = Math.pow(Math.sin(u * Math.PI), 0.48);
    const rOut = innerR + (outerR - innerR) * (0.14 + 0.86 * belly);

    for (let j = 0; j <= radSegs; j++) {
      const v = j / radSegs;
      const r = THREE.MathUtils.lerp(innerR, rOut, v);
      const camber = Math.sin(u * Math.PI) * 0.07 * (v - 0.5);
      positions.push(cosA * r, sinA * r, camber);
      uvs.push(u, v);
    }
  }

  const stride = radSegs + 1;
  for (let i = 0; i < arcSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createMonsterSwipeShaderMaterial(
  coreHex: [number, number, number],
  edgeHex: [number, number, number],
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(coreHex[0], coreHex[1], coreHex[2]) },
      uEdgeColor: { value: new THREE.Color(edgeHex[0], edgeHex[1], edgeHex[2]) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.002) discard;

        float head = mix(-0.14, 1.38, uProgress);
        float behind = head - vUv.x;
        float leadMask = smoothstep(-0.05, 0.11, behind);
        float tailMask = 1.0 - smoothstep(0.06, 0.68, behind);
        float sweepMask = leadMask * tailMask;

        float endFade = pow(max(clamp(sin(vUv.x * 3.14159265), 0.0, 1.0), 1e-4), 0.42);
        float outerFeather = smoothstep(1.0, 0.60, vUv.y);
        float innerFeather = smoothstep(0.0, 0.52, vUv.y);
        float radialProfile = pow(max(clamp(outerFeather * innerFeather * 2.35, 0.0, 1.0), 1e-4), 1.45);

        float c1 = (vUv.y - 0.50) * 8.2;
        float c2 = (vUv.y - 0.67) * 8.6;
        float c3 = (vUv.y - 0.82) * 9.5;
        float claw1 = exp(-(c1 * c1));
        float claw2 = exp(-(c2 * c2));
        float claw3 = exp(-(c3 * c3));
        float clawBands = claw1 * 0.65 + claw2 * 0.92 + claw3 * 0.80;

        float smoke1 = 0.5 + 0.5 * sin(vUv.y * 19.0 - vUv.x * 8.0 + uTime * 15.0);
        float wisp = mix(0.65, 1.15, smoke1);

        float alpha = clamp(
          sweepMask * endFade * (radialProfile * 0.48 + radialProfile * clawBands * 0.85) * wisp * uOpacity * 1.25,
          0.0,
          1.0
        );
        vec3 col = mix(uEdgeColor, uCoreColor, clamp(clawBands * 0.72 + leadMask * (1.0 - tailMask) * 0.25, 0.0, 1.0));
        gl_FragColor = vec4(clamp(col * (0.85 + clawBands * 0.5), vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

const loggedClipMappings = new Set<string>();

function resolveMonsterClips(
  clips: THREE.AnimationClip[],
  glbFile: string,
): Partial<Record<MonsterAnimClipState, THREE.AnimationClip>> {
  const mapped: Partial<Record<MonsterAnimClipState, THREE.AnimationClip>> = {};
  if (clips.length === 0) return mapped;

  const findByPattern = (pattern: RegExp, exclude: Set<THREE.AnimationClip>): THREE.AnimationClip | undefined =>
    clips.find((c) => !exclude.has(c) && pattern.test(c.name || ''));

  const used = new Set<THREE.AnimationClip>();
  const idleMatch = findByPattern(/idle|stand|wait|breath|rest/i, used);
  if (idleMatch) {
    mapped.idle = idleMatch;
    used.add(idleMatch);
  }
  const walkMatch = findByPattern(/walk|run|move|chase|locomotion|trot/i, used);
  if (walkMatch) {
    mapped.walk = walkMatch;
    used.add(walkMatch);
  }
  const attackMatch = findByPattern(/attack|atk|strike|slash|slam|skill|cast|bite|swing/i, used);
  if (attackMatch) {
    mapped.attack = attackMatch;
    used.add(attackMatch);
  }
  const hitMatch = findByPattern(/hit|hurt|damage|stagger|recoil|impact/i, used);
  if (hitMatch) {
    mapped.hit = hitMatch;
    used.add(hitMatch);
  }
  const deathMatch = findByPattern(/death|die|dead|fall|collapse/i, used);
  if (deathMatch) {
    mapped.death = deathMatch;
    used.add(deathMatch);
  }

  // Positional fallback for unnamed/generic embedded clips
  const remaining = clips.filter((c) => !used.has(c));
  if (!mapped.idle && remaining.length > 0) mapped.idle = remaining.shift();
  if (!mapped.walk && remaining.length > 0) mapped.walk = remaining.shift();
  if (!mapped.attack && remaining.length > 0) mapped.attack = remaining.shift();
  if (!mapped.hit && remaining.length > 0) mapped.hit = remaining.shift();
  if (!mapped.death && remaining.length > 0) mapped.death = remaining.shift();

  if (!loggedClipMappings.has(glbFile)) {
    loggedClipMappings.add(glbFile);
    const summary = (Object.entries(mapped) as Array<[MonsterAnimClipState, THREE.AnimationClip | undefined]>)
      .map(([k, v]) => `${k}:${v?.name || 'clip'}`)
      .join(', ');
    console.info(`[MonsterAnim] ${glbFile} clip mapping -> ${summary || 'none'}`);
  }

  return mapped;
}

export class DemonMonster {
  public readonly kind: MonsterKind;
  public readonly stats: MonsterTierStats;
  public readonly level: number;
  public readonly name: string;
  public readonly atk: number;
  public readonly def: number;
  public readonly xpReward: number;
  public readonly isBoss: boolean;
  public readonly hitReach: number;
  public readonly isPharaohFloorBounded: boolean;

  public readonly group: THREE.Group;
  public readonly homePos: THREE.Vector3;
  public readonly position: THREE.Vector3;
  public yaw = 0;

  public networkId = '';
  public maxHp: number;
  public hp: number;
  public state: MonsterAIState = 'patrol';
  public autoRespawn = true;
  public customRespawnSec = 12.0;
  public dungeonGateIdx: number | null = null;
  public isDemonDungeonBounded = false;
  public surroundSlotAngle: number | null = null;
  public surroundRadius = 0;
  public attackTokenAllowed = true;
  public isMiniBoss = false;
  private provokedByPlayer = false;

  // Rigid stretch-free GLB animation hierarchy (no non-uniform scaling anywhere)
  private scaleRoot: THREE.Group;
  private hoverPivot: THREE.Group;
  private groundPivot: THREE.Group;
  private centerPivot: THREE.Group;
  private modelOffsetPivot: THREE.Group;
  private yawAlignGroup: THREE.Group;
  private headAnchor: THREE.Object3D;
  private muzzleAnchor: THREE.Object3D;

  private currentModelRoot: THREE.Group | null = null;
  private auraBossHandle: AuraKnightBossGlbHandle | null = null;
  private reaperBossHandle: ShadowReaperBossHandle | null = null;
  private reaperComboBeat: 0 | 1 | 2 = 0;
  private glbMeshes: THREE.Mesh[] = [];
  private glbMaterials: THREE.MeshStandardMaterial[] = [];
  private glbBaseEmissives: THREE.Color[] = [];
  private animUniforms: MonsterAnimUniforms | null = null;
  private autoRig: MonsterAutoRig | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private mixerRoot: THREE.Object3D | null = null;
  private clipActions: Partial<Record<MonsterAnimClipState, THREE.AnimationAction>> = {};
  private activeClipState: MonsterAnimClipState | null = null;
  private glbReadyUnsub: (() => void) | null = null;
  private glbFailUnsub: (() => void) | null = null;
  private centerPivotY: number;
  private inPlayerSight = true;
  private castShadowEnabled = true;

  // Attack & Telegraph VFX
  private swipeArcMesh: THREE.Mesh;
  private swipeMat: THREE.ShaderMaterial;
  private windupRingMesh: THREE.Mesh;
  private windupRingMat: THREE.ShaderMaterial;
  private attackBurstRingMesh: THREE.Mesh;
  private attackBurstRingMat: THREE.ShaderMaterial;
  private chargeOrbGroup: THREE.Group;
  private chargeOrbCore: THREE.Mesh;
  private chargeOrbHalo: THREE.Sprite;
  private chargeOrbMat: THREE.ShaderMaterial;
  private chargeHaloMat: THREE.SpriteMaterial;

  // Dedicated Boss Skill Telegraphs (Pharaoh Lv.60, Dungeon Mini-Boss Lv.65, Final Demon Lord Lv.70)
  private bossSlamTelegraphMesh: THREE.Mesh | null = null;
  private bossSlamTelegraphMat: THREE.ShaderMaterial | null = null;
  private bossSlamBorderMesh: THREE.Mesh | null = null;
  private bossSlamBorderMat: THREE.MeshBasicMaterial | null = null;
  private bossWaveTelegraphMesh: THREE.Mesh | null = null;
  private bossWaveTelegraphMat: THREE.ShaderMaterial | null = null;
  private bossCrossTelegraphGroup: THREE.Group | null = null;
  private bossCrossTelegraphMats: THREE.ShaderMaterial[] = [];
  private summitSwordRainTelegraphGroup: THREE.Group | null = null;
  private summitSwordRainMats: THREE.ShaderMaterial[] = [];
  private summitSwordRainDiscs: THREE.Mesh[] = [];
  private summitRainWorldTargets: THREE.Vector3[] = [];
  private summitVaporSprites: Array<{
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    angle: number;
    radius: number;
    height: number;
    speed: number;
    baseScale: number;
  }> = [];
  private summitAuraFloorDisc: THREE.Mesh | null = null;
  private summitAuraFloorMat: THREE.ShaderMaterial | null = null;
  private activeBossSkill: BossSkillKind = 'none';
  private bossSkill1Cd = 2.8;
  private bossSkill2Cd = 5.5;
  private bossSkill3Cd = 7.5;
  private iceBossComboStep = 0;
  private lockedSkillYaw = 0;
  private lockedIceSpikeTarget = new THREE.Vector3();
  private iceAuraGroup: THREE.Group | null = null;
  private iceAuraPoints: THREE.Points | null = null;
  private iceAuraRings: THREE.Mesh[] = [];
  private iceAuraAngles: Float32Array | null = null;
  private iceAuraRadii: Float32Array | null = null;
  private iceAuraHeights: Float32Array | null = null;
  private iceAuraSpeeds: Float32Array | null = null;

  // Target & Status UI
  private hpBarGroup: THREE.Group;
  private hpBarBg: THREE.Mesh;
  private hpBarFill: THREE.Mesh;
  private lvBadgeMesh: THREE.Mesh;
  private lvBadgeMat: THREE.MeshBasicMaterial;
  private currentNameColorHex = '#ffffff';
  private showQuestIcon = false;
  private targetLockRing: THREE.Mesh;
  private isLocked = false;

  // Animation & AI state
  private gaitPhase = Math.random() * Math.PI * 2;
  private animTime = Math.random() * 10;
  private patrolAngle = Math.random() * Math.PI * 2;
  private patrolTimer = 2.2 + Math.random() * 2.5;
  private patrolWaypoint = new THREE.Vector3();
  private hasPatrolWaypoint = false;
  private patrolPauseTimer = 0.6 + Math.random() * 1.6;
  private patrolWalkBudget = 3.8 + Math.random() * 2.8;
  private patrolBlockedTime = 0;
  private patrolMoveSpeed = 0;
  private avoidSideSign: -1 | 0 | 1 = 0;
  private avoidHoldTimer = 0;
  private clearAheadTimer = 0;
  private clipWalkActive = false;
  private holdingRange = false;
  private stateTimer = 0;
  private attackCooldown = 0;
  private attackSwingHand: 'left' | 'right' = 'right';
  private attackCount = 0;
  private attackStyleNum: 0 | 1 | 2 | 3 = 0; // 0=cleave, 1=spin_slash, 2=overhead_slam, 3=wave_cast
  private bossSlamMode = false;
  private attackHitFired = false;
  private hitFlash = 0;
  private spawnFade = 1;
  private knockbackVel = new THREE.Vector3();
  private slowTimer = 0;
  private slowFactor = 1;

  // Smooth locomotion & network dead-reckoning state (prevents 20Hz stepping jitter)
  private netInitialized = false;
  private netLastX = 0;
  private netLastZ = 0;
  private netEstVx = 0;
  private netEstVz = 0;
  private netPacketAge = 0;
  private netLastPacketMs = 0;
  private smoothedSpeed = 0;
  private walkAmp = 0;
  private windupAnim = 0;
  private strikeAnim = 0;
  private hitRecoilAnim = 0;

  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    spawnX: number,
    spawnZ: number,
    textures: ProceduralTexturePack,
    kind: MonsterKind = 'lv3_deer',
    initialGroundY?: number,
  ) {
    this.kind = kind;
    this.stats = MONSTER_TIER_STATS[kind] ?? MONSTER_TIER_STATS.lv3_deer;
    this.level = this.stats.level;
    this.name = this.stats.name;
    this.atk = this.stats.atk;
    this.def = this.stats.def;
    this.xpReward = this.stats.xpReward;
    this.maxHp = this.stats.maxHp;
    this.hp = this.stats.maxHp;
    this.isBoss = this.stats.isBoss;
    this.hitReach = this.stats.hitReach;
    this.autoRespawn = !this.isBoss;
    this.isPharaohFloorBounded =
      kind === 'lv51_pharaoh_guard' ||
      kind === 'lv54_pharaoh_warden' ||
      kind === 'lv57_pharaoh_champion' ||
      kind === 'lv60_pharaoh_boss';

    this.group = new THREE.Group();
    this.group.name = `${kind}_Lv${this.level}`;

    const gy = initialGroundY ?? groundHeightAt(spawnX, spawnZ);
    this.homePos = new THREE.Vector3(spawnX, gy, spawnZ);
    this.position = new THREE.Vector3(spawnX, gy, spawnZ);
    this.yaw = this.isBoss ? 0 : Math.random() * Math.PI * 2;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };

    // Rigid nested pivot rig around ground contact & center-of-mass
    this.centerPivotY = this.stats.targetHeight * 0.48;
    this.scaleRoot = new THREE.Group();
    this.hoverPivot = new THREE.Group();
    this.hoverPivot.position.y = this.stats.hoverHeight;
    this.groundPivot = new THREE.Group();
    this.centerPivot = new THREE.Group();
    this.centerPivot.position.y = this.centerPivotY;
    this.modelOffsetPivot = new THREE.Group();
    this.modelOffsetPivot.position.y = -this.centerPivotY;
    this.yawAlignGroup = new THREE.Group();
    this.yawAlignGroup.rotation.y = this.stats.yawOffset;

    this.group.add(this.scaleRoot);
    this.scaleRoot.add(this.hoverPivot);
    this.hoverPivot.add(this.groundPivot);
    this.groundPivot.add(this.centerPivot);
    this.centerPivot.add(this.modelOffsetPivot);
    this.modelOffsetPivot.add(this.yawAlignGroup);

    // Anchor references attached inside body hierarchy for crisp ray/target/muzzle tracking
    this.headAnchor = new THREE.Object3D();
    this.headAnchor.position.set(0, this.stats.targetHeight * 0.88, 0);
    this.modelOffsetPivot.add(this.headAnchor);

    const muzzleY =
      this.stats.archetype === 'worm_boss'
        ? this.stats.targetHeight * 0.68
        : this.stats.targetHeight * 0.56;
    const muzzleZ = Math.max(0.55, this.stats.bodyRadius * 0.92);
    this.muzzleAnchor = new THREE.Object3D();
    this.muzzleAnchor.position.set(0, muzzleY, muzzleZ);
    this.modelOffsetPivot.add(this.muzzleAnchor);

    const bindInstantiatedModel = (inst: InstantiatedMonsterModel) => {
      if (this.mixer && this.mixerRoot) {
        this.mixer.stopAllAction();
        this.mixer.uncacheRoot(this.mixerRoot);
      }
      this.mixer = null;
      this.mixerRoot = null;
      this.clipActions = {};
      this.activeClipState = null;

      if (this.currentModelRoot) {
        this.yawAlignGroup.remove(this.currentModelRoot);
      }
      this.currentModelRoot = inst.root;
      this.yawAlignGroup.add(inst.root);
      this.glbMeshes = inst.meshes;
      this.glbMaterials = inst.materials;
      this.glbBaseEmissives = inst.materials.map((m) => m.emissive.clone());
      this.animUniforms = inst.animUniforms;
      this.autoRig = inst.autoRig ?? null;
      for (let i = 0; i < this.glbMeshes.length; i++) {
        this.glbMeshes[i].castShadow = this.castShadowEnabled;
      }

      if (inst.clips.length > 0) {
        this.mixer = new THREE.AnimationMixer(inst.root);
        this.mixerRoot = inst.root;
        const resolved = resolveMonsterClips(inst.clips, this.stats.glbFile);
        for (const [stateKey, clip] of Object.entries(resolved) as Array<
          [MonsterAnimClipState, THREE.AnimationClip | undefined]
        >) {
          if (!clip) continue;
          const action = this.mixer.clipAction(clip);
          if (stateKey === 'idle' || stateKey === 'walk') {
            action.setLoop(THREE.LoopRepeat, Infinity);
          } else {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          this.clipActions[stateKey] = action;
        }
        this.crossFadeToClip('idle', 0.05);
      }
    };

    const attachModel = () => {
      if (this.kind === 'lv70_dungeon_finalboss') {
        const handle = createShadowReaperBossInstance(this.stats.targetHeight, track);
        if (!handle) return false;
        if (this.mixer && this.mixerRoot) {
          this.mixer.stopAllAction();
          this.mixer.uncacheRoot(this.mixerRoot);
        }
        this.mixer = null;
        this.mixerRoot = null;
        this.clipActions = {};
        this.activeClipState = null;
        if (this.reaperBossHandle) {
          this.yawAlignGroup.remove(this.reaperBossHandle.root);
          this.reaperBossHandle.dispose();
        } else if (this.currentModelRoot) {
          this.yawAlignGroup.remove(this.currentModelRoot);
        }
        this.reaperBossHandle = handle;
        this.currentModelRoot = handle.root;
        this.yawAlignGroup.add(handle.root);
        this.glbMeshes = handle.meshes;
        this.glbMaterials = handle.materials;
        this.glbBaseEmissives = handle.materials.map((m) => m.emissive.clone());
        this.animUniforms = null;
        this.autoRig = null;
        for (let i = 0; i < this.glbMeshes.length; i++) {
          this.glbMeshes[i].castShadow = this.castShadowEnabled;
        }
        return true;
      }
      if (this.kind === 'lv100_summit_raid_boss') {
        const handle = createAuraKnightBossGlbInstance(this.stats.targetHeight, track);
        if (!handle) return false;
        if (this.mixer && this.mixerRoot) {
          this.mixer.stopAllAction();
          this.mixer.uncacheRoot(this.mixerRoot);
        }
        this.mixer = null;
        this.mixerRoot = null;
        this.clipActions = {};
        this.activeClipState = null;
        if (this.auraBossHandle) {
          this.yawAlignGroup.remove(this.auraBossHandle.root);
          this.auraBossHandle.dispose();
        } else if (this.currentModelRoot) {
          this.yawAlignGroup.remove(this.currentModelRoot);
        }
        this.auraBossHandle = handle;
        this.currentModelRoot = handle.root;
        this.yawAlignGroup.add(handle.root);
        this.glbMeshes = handle.meshes;
        this.glbMaterials = handle.materials;
        this.glbBaseEmissives = handle.materials.map((m) => m.emissive.clone());
        this.animUniforms = null;
        this.autoRig = null;
        for (let i = 0; i < this.glbMeshes.length; i++) {
          this.glbMeshes[i].castShadow = this.castShadowEnabled;
        }
        return true;
      }
      const inst = instantiateMonsterGlbModel(this.stats, track);
      if (!inst) return false;
      bindInstantiatedModel(inst);
      return true;
    };

    const attachFallback = () => {
      if (this.currentModelRoot && !this.currentModelRoot.name.startsWith('MonsterFallback_')) {
        return;
      }
      if (!this.currentModelRoot) {
        bindInstantiatedModel(instantiateMonsterFallbackModel(this.stats, track));
      }
    };

    if (!attachModel()) {
      if (this.kind === 'lv70_dungeon_finalboss') {
        if (isShadowReaperBossGlbsFailed()) {
          attachFallback();
        } else {
          attachFallback();
          void preloadShadowReaperBossGlbs().catch(() => {
            attachFallback();
          });
          this.glbReadyUnsub = onShadowReaperBossReady(() => {
            attachModel();
          });
          this.glbFailUnsub = onShadowReaperBossFailed(() => {
            attachFallback();
          });
        }
      } else if (this.kind === 'lv100_summit_raid_boss') {
        attachFallback();
        this.glbReadyUnsub = onCharacterGlbModelsReady(() => {
          attachModel();
        });
      } else if (isMonsterGlbFailed(this.stats.glbFile)) {
        attachFallback();
      } else {
        void preloadMonsterGlbFile(this.stats.glbFile).catch(() => {
          attachFallback();
        });
        this.glbReadyUnsub = onMonsterGlbReady(this.stats.glbFile, () => {
          attachModel();
        });
        this.glbFailUnsub = onMonsterGlbFailed(this.stats.glbFile, () => {
          attachFallback();
        });
      }
    }

    // Contact shadow disc (grounded regardless of hover height)
    const shadowSize = Math.max(1.2, this.stats.bodyRadius * 2.5);
    const shadowGeo = track(new THREE.PlaneGeometry(shadowSize, shadowSize));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: this.isBoss ? 0.68 : 0.48,
      }),
    );
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.03;
    this.group.add(shadow);

    // Windup Ground Arcane Sigil Telegraph (procedural shader instead of flat geometric ring)
    const telegraphR = this.isBoss ? this.stats.bodyRadius * 1.55 : this.stats.bodyRadius * 1.35;
    const windupGeo = track(new THREE.PlaneGeometry(telegraphR * 2.2, telegraphR * 2.2));
    this.windupRingMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(this.stats.attackLightHex) },
          uOpacity: { value: 0 },
          uTime: { value: 0 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            if (uOpacity <= 0.004) discard;
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p);
            if (r > 1.0) discard;
            float ang = atan(p.y, p.x);
            float outer = smoothstep(0.68, 0.84, r) * smoothstep(0.99, 0.87, r);
            float wisp = 0.62 + 0.38 * sin(ang * 10.0 - uTime * 5.2 + sin(r * 14.0) * 1.2);
            float runes = smoothstep(0.2, 0.85, sin(ang * 12.0 + uTime * 2.8)) * smoothstep(0.48, 0.56, r) * smoothstep(0.72, 0.62, r);
            float innerGlow = smoothstep(0.78, 0.12, r) * 0.24;
            float alpha = (outer * wisp * 0.92 + runes * 0.52 + innerGlow) * uOpacity;
            vec3 col = mix(uColor, vec3(1.0, 0.94, 0.82), clamp(outer * 0.45 + runes * 0.55, 0.0, 1.0));
            gl_FragColor = vec4(col * 1.35, clamp(alpha, 0.0, 1.0));
          }
        `,
      }),
    );
    this.windupRingMesh = new THREE.Mesh(windupGeo, this.windupRingMat);
    this.windupRingMesh.rotation.x = -Math.PI * 0.5;
    this.windupRingMesh.position.set(0, 0.08, this.stats.combatStyle === 'ranged' ? 0 : 0.35);
    this.windupRingMesh.visible = false;
    this.group.add(this.windupRingMesh);

    // Attack Impact / Fracture Shockwave Shader (replaces flat ring primitive)
    const burstGeo = track(new THREE.PlaneGeometry(2.4, 2.4));
    this.attackBurstRingMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(this.stats.accentHex) },
          uOpacity: { value: 0 },
          uTime: { value: 0 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            if (uOpacity <= 0.004) discard;
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p);
            if (r > 1.0) discard;
            float ang = atan(p.y, p.x);
            float wave = smoothstep(0.45, 0.78, r) * smoothstep(0.99, 0.80, r);
            float spikes = 0.58 + 0.42 * sin(ang * 16.0 + uTime * 11.0 + r * 8.0);
            float cracks = smoothstep(0.55, 0.96, sin(ang * 11.0 - r * 14.0) * 0.5 + 0.5) * smoothstep(0.92, 0.25, r);
            float alpha = (wave * spikes * 0.95 + cracks * 0.35) * uOpacity;
            vec3 col = mix(uColor, vec3(1.0, 0.96, 0.84), clamp(wave * 0.55 + cracks * 0.45, 0.0, 1.0));
            gl_FragColor = vec4(col * 1.45, clamp(alpha, 0.0, 1.0));
          }
        `,
      }),
    );
    this.attackBurstRingMesh = new THREE.Mesh(burstGeo, this.attackBurstRingMat);
    this.attackBurstRingMesh.rotation.x = -Math.PI * 0.5;
    this.attackBurstRingMesh.position.set(0, 0.11, this.stats.combatStyle === 'ranged' ? 0.4 : 0.75);
    this.attackBurstRingMesh.visible = false;
    this.group.add(this.attackBurstRingMesh);

    // Volumetric Swipe Crescent (melee slash arc tuned to each monster's palette)
    this.swipeMat = track(
      createMonsterSwipeShaderMaterial(this.stats.vfxCoreColor, this.stats.vfxEdgeColor),
    );
    const swipeScale =
      this.kind === 'lv70_dungeon_finalboss'
        ? this.stats.targetHeight * 0.44
        : this.isBoss
          ? 1.95
          : Math.max(0.85, this.stats.targetHeight * 0.56);
    const swipeGeo = track(buildMonsterCrescentGeo(0.58 * swipeScale, 1.36 * swipeScale, Math.PI * 0.96, 36, 5));
    this.swipeArcMesh = new THREE.Mesh(swipeGeo, this.swipeMat);
    this.swipeArcMesh.position.set(
      0,
      this.stats.hoverHeight + this.stats.targetHeight * 0.52,
      Math.max(0.5, this.stats.bodyRadius * 0.75),
    );
    this.swipeArcMesh.rotation.set(Math.PI * 0.48, -0.34, 0.14);
    this.swipeArcMesh.visible = false;
    this.swipeArcMesh.frustumCulled = false;
    this.group.add(this.swipeArcMesh);

    // Ranged Attack Charge Orb (volumetric plasma shader + soft radial flare halo)
    this.chargeOrbGroup = new THREE.Group();
    this.chargeOrbGroup.visible = false;
    this.muzzleAnchor.add(this.chargeOrbGroup);

    const orbRadius = this.isBoss ? 0.42 : 0.24;
    this.chargeOrbMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(this.stats.attackLightHex) },
          uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          varying vec3 vNormalV;
          varying vec3 vViewV;
          varying vec3 vLocal;
          void main() {
            vLocal = position;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormalV = normalize(normalMatrix * normal);
            vViewV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uTime;
          varying vec3 vNormalV;
          varying vec3 vViewV;
          varying vec3 vLocal;
          void main() {
            float fres = clamp(abs(dot(normalize(vNormalV), normalize(vViewV))), 0.0, 1.0);
            float swirl = 0.72 + 0.28 * sin(vLocal.y * 18.0 - uTime * 14.0 + vLocal.x * 12.0);
            float core = pow(fres, 1.7) * swirl;
            float rim = pow(1.0 - fres, 1.5) * 0.7;
            vec3 col = mix(uColor * 1.25, vec3(1.0, 0.96, 0.85), clamp(core * 0.9, 0.0, 1.0));
            gl_FragColor = vec4(col * 1.45, clamp(core * 0.95 + rim * 0.65, 0.0, 1.0));
          }
        `,
      }),
    );
    this.chargeHaloMat = track(
      new THREE.SpriteMaterial({
        map: getSoftOrbGlowTexture(),
        color: this.stats.attackLightHex,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.chargeOrbCore = new THREE.Mesh(track(new THREE.SphereGeometry(orbRadius, 16, 12)), this.chargeOrbMat);
    this.chargeOrbHalo = new THREE.Sprite(this.chargeHaloMat);
    this.chargeOrbHalo.scale.setScalar(orbRadius * 4.4);
    this.chargeOrbGroup.add(this.chargeOrbHalo, this.chargeOrbCore);

    // Floating Overhead HP Bar + Nameplate (frameless colored text for normal mobs; ornate frame for bosses)
    this.hpBarGroup = new THREE.Group();
    this.hpBarGroup.position.set(0, this.stats.hpBarHeight, 0);
    this.hpBarGroup.visible = false;
    this.group.add(this.hpBarGroup);

    const barWidth = this.isBoss ? 2.55 : 1.08;
    const barHeight = this.isBoss ? 0.21 : 0.095;
    const barBgMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.85,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const barFillMat = track(
      new THREE.MeshBasicMaterial({
        color: this.isBoss ? 0xf97316 : 0xef4444,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const lvBanner = getSharedLevelLabelTexture(this.name, this.level, this.isBoss, this.currentNameColorHex, this.showQuestIcon);
    this.lvBadgeMat = track(
      new THREE.MeshBasicMaterial({
        map: lvBanner.texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );

    this.hpBarBg = new THREE.Mesh(track(new THREE.PlaneGeometry(barWidth, barHeight)), barBgMat);
    this.hpBarBg.renderOrder = 20;
    this.hpBarFill = new THREE.Mesh(track(new THREE.PlaneGeometry(barWidth - 0.06, barHeight * 0.66)), barFillMat);
    this.hpBarFill.position.z = 0.005;
    this.hpBarFill.renderOrder = 21;

    const lvH = this.isBoss ? 0.68 : 0.38;
    this.lvBadgeMesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(lvH * lvBanner.aspectRatio, lvH)),
      this.lvBadgeMat,
    );
    this.lvBadgeMesh.position.set(0, this.isBoss ? 0.50 : 0.28, 0.005);
    this.lvBadgeMesh.renderOrder = 22;
    this.hpBarGroup.add(this.hpBarBg, this.hpBarFill, this.lvBadgeMesh);

    // Ground Lock-On Reticle Ring
    const lockRingInner = this.stats.bodyRadius * 0.95;
    const lockRingOuter = this.stats.bodyRadius * 1.22;
    const lockRingGeo = track(new THREE.RingGeometry(lockRingInner, lockRingOuter, 28));
    const lockRingMat = track(
      new THREE.MeshBasicMaterial({
        color: this.stats.accentHex,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.targetLockRing = new THREE.Mesh(lockRingGeo, lockRingMat);
    this.targetLockRing.rotation.x = -Math.PI * 0.5;
    this.targetLockRing.position.set(0, 0.06, 0);
    this.targetLockRing.visible = false;
    this.group.add(this.targetLockRing);

    // Dedicated Boss Skill Telegraphs (Pharaoh Lv.60, Dungeon Mini-Boss Lv.65, Final Demon Lord Lv.70, Ice Spirit Lv.100, Summit Raid Lv.105)
    if (
      this.kind === 'lv60_pharaoh_boss' ||
      this.kind === 'lv65_dungeon_miniboss' ||
      this.kind === 'lv70_dungeon_finalboss' ||
      this.kind === 'lv90_ice_titan_boss' ||
      this.kind === 'lv100_summit_raid_boss'
    ) {
      const isIceBossInit = this.kind === 'lv90_ice_titan_boss';
      const isSummitBossInit = this.kind === 'lv100_summit_raid_boss';
      const isLordBossInit = this.kind === 'lv70_dungeon_finalboss';
      const slamCfg =
        isSummitBossInit
          ? SUMMIT_BOSS_SKILL_CFG.plunge
          : isIceBossInit
            ? ICE_BOSS_SKILL_CFG.spikes
            : this.kind === 'lv70_dungeon_finalboss'
              ? DUNGEON_BOSS_SKILL_CFG.lord.slam
              : this.kind === 'lv65_dungeon_miniboss'
                ? DUNGEON_BOSS_SKILL_CFG.mini.slam
                : PHARAOH_BOSS_CONFIG.skills.aoeSlam;
      const slamGeo = track(new THREE.PlaneGeometry(slamCfg.radius * 2, slamCfg.radius * 2));
      this.bossSlamTelegraphMat = track(
        new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color(slamCfg.colorHex) },
            uAccent: { value: new THREE.Color(isLordBossInit ? 0xe0f2fe : isIceBossInit || isSummitBossInit ? 0xe0f7ff : 0xfef08a) },
            uProgress: { value: 0 },
            uTime: { value: 0 },
            uOpacity: { value: 0 },
          },
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform vec3 uColor;
            uniform vec3 uAccent;
            uniform float uProgress;
            uniform float uTime;
            uniform float uOpacity;
            varying vec2 vUv;
            void main() {
              if (uOpacity <= 0.002) discard;
              vec2 p = vUv * 2.0 - 1.0;
              float r = length(p);
              if (r > 1.02) discard;
              float ang = atan(p.y, p.x);
              // Soft feathered outer boundary ring
              float outerRing = smoothstep(0.84, 0.94, r) * smoothstep(1.01, 0.95, r);
              // Rotating arcane rune ticks near rim
              float rune = step(0.15, sin(ang * 12.0 - uTime * 2.6)) * smoothstep(0.76, 0.80, r) * smoothstep(0.87, 0.83, r);
              // Inner charge-fill disk expanding smoothly toward outer rim
              float fillR = max(0.06, uProgress);
              float fillMask = smoothstep(fillR + 0.03, fillR - 0.14, r) * smoothstep(1.0, 0.92, r);
              float chargeRim = smoothstep(fillR - 0.08, fillR - 0.01, r) * smoothstep(fillR + 0.03, fillR - 0.01, r);
              float innerPulse = 0.72 + 0.28 * sin(r * 16.0 - uTime * 6.0);
              float alpha = (outerRing * 0.95 + rune * 0.55 + fillMask * 0.34 * innerPulse + chargeRim * 0.82) * uOpacity;
              vec3 col = mix(uColor, uAccent, clamp(outerRing * 0.55 + chargeRim * 0.85 + rune * 0.4, 0.0, 1.0));
              gl_FragColor = vec4(col * 1.2, clamp(alpha, 0.0, 0.92));
            }
          `,
        }),
      );
      this.bossSlamTelegraphMesh = new THREE.Mesh(slamGeo, this.bossSlamTelegraphMat);
      this.bossSlamTelegraphMesh.rotation.x = -Math.PI * 0.5;
      this.bossSlamTelegraphMesh.position.set(0, 0.09, 0);
      this.bossSlamTelegraphMesh.visible = false;
      this.group.add(this.bossSlamTelegraphMesh);

      if (
        this.kind === 'lv70_dungeon_finalboss' ||
        this.kind === 'lv65_dungeon_miniboss' ||
        this.kind === 'lv90_ice_titan_boss' ||
        this.kind === 'lv100_summit_raid_boss'
      ) {
        const borderGeo = track(new THREE.RingGeometry(slamCfg.radius * 0.96, slamCfg.radius * 1.01, 64));
        this.bossSlamBorderMat = track(
          new THREE.MeshBasicMaterial({
            color: isLordBossInit ? 0xe0f2fe : isIceBossInit || isSummitBossInit ? 0xe0f7ff : 0xfef08a,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        this.bossSlamBorderMesh = new THREE.Mesh(borderGeo, this.bossSlamBorderMat);
        this.bossSlamBorderMesh.rotation.x = -Math.PI * 0.5;
        this.bossSlamBorderMesh.position.set(0, 0.11, 0);
        this.bossSlamBorderMesh.visible = false;
        this.group.add(this.bossSlamBorderMesh);
      }

      const waveCfg =
        isSummitBossInit
          ? SUMMIT_BOSS_SKILL_CFG.waveSlash
          : this.kind === 'lv90_ice_titan_boss'
            ? ICE_BOSS_SKILL_CFG.boulder
            : this.kind === 'lv70_dungeon_finalboss'
              ? DUNGEON_BOSS_SKILL_CFG.lord.wave
              : this.kind === 'lv65_dungeon_miniboss'
                ? DUNGEON_BOSS_SKILL_CFG.mini.wave
                : PHARAOH_BOSS_CONFIG.skills.energyWave;
      const waveGeo = track(new THREE.PlaneGeometry(waveCfg.width * 1.15, waveCfg.range));
      waveGeo.rotateX(-Math.PI * 0.5);
      waveGeo.translate(0, 0, waveCfg.range * 0.5);
      this.bossWaveTelegraphMat = track(
        new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color(waveCfg.colorHex) },
            uAccent: { value: new THREE.Color(isLordBossInit ? 0xe0f2fe : isIceBossInit || isSummitBossInit ? 0xe0f7ff : 0xfef08a) },
            uProgress: { value: 0 },
            uTime: { value: 0 },
            uOpacity: { value: 0 },
          },
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform vec3 uColor;
            uniform vec3 uAccent;
            uniform float uProgress;
            uniform float uTime;
            uniform float uOpacity;
            varying vec2 vUv;
            void main() {
              if (uOpacity <= 0.002) discard;
              float x = abs(vUv.x - 0.5) * 2.0;
              float edgeSoft = smoothstep(1.0, 0.62, x);
              float sideGlow = smoothstep(0.55, 0.78, x) * smoothstep(0.98, 0.80, x);
              float endFade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
              // Scrolling directional chevron energy streams racing down the lane
              float chev = sin((vUv.y - x * 0.14) * 28.0 - uTime * 9.5);
              float chevMask = smoothstep(0.15, 0.85, chev) * smoothstep(0.85, 0.1, x);
              // Fill wave progressing along lane toward target
              float fillMask = smoothstep(uProgress + 0.08, uProgress - 0.12, vUv.y);
              float alpha = (edgeSoft * 0.28 + sideGlow * 0.68 + chevMask * 0.42 * fillMask + fillMask * edgeSoft * 0.24) * endFade * uOpacity;
              vec3 col = mix(uColor, uAccent, clamp(sideGlow * 0.55 + chevMask * 0.65, 0.0, 1.0));
              gl_FragColor = vec4(col * 1.25, clamp(alpha, 0.0, 0.92));
            }
          `,
        }),
      );
      this.bossWaveTelegraphMesh = new THREE.Mesh(waveGeo, this.bossWaveTelegraphMat);
      this.bossWaveTelegraphMesh.position.set(0, 0.1, 0);
      this.bossWaveTelegraphMesh.visible = false;
      this.group.add(this.bossWaveTelegraphMesh);

      if (this.kind === 'lv70_dungeon_finalboss' || this.kind === 'lv90_ice_titan_boss') {
        const crossCfg =
          this.kind === 'lv90_ice_titan_boss'
            ? ICE_BOSS_SKILL_CFG.cross
            : DUNGEON_BOSS_SKILL_CFG.lord.cross;
        const crossGroup = new THREE.Group();
        crossGroup.position.set(0, 0.12, 0);
        crossGroup.visible = false;

        const makeCrossArmMat = () =>
          track(
            new THREE.ShaderMaterial({
              uniforms: {
                uColor: { value: new THREE.Color(crossCfg.colorHex) },
                uCore: { value: new THREE.Color(crossCfg.coreColorHex) },
                uProgress: { value: 0 },
                uTime: { value: 0 },
                uOpacity: { value: 0 },
              },
              transparent: true,
              side: THREE.DoubleSide,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
              vertexShader: `
                varying vec2 vUv;
                void main() {
                  vUv = uv;
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
              `,
              fragmentShader: `
                uniform vec3 uColor;
                uniform vec3 uCore;
                uniform float uProgress;
                uniform float uTime;
                uniform float uOpacity;
                varying vec2 vUv;
                void main() {
                  if (uOpacity <= 0.002) discard;
                  float x = abs(vUv.x - 0.5) * 2.0;
                  float distFromCenter = abs(vUv.y - 0.5) * 2.0;
                  float tipFade = smoothstep(1.0, 0.88, distFromCenter);
                  float outerSoft = smoothstep(1.0, 0.48, x);
                  float borderGlow = smoothstep(0.56, 0.80, x) * smoothstep(0.98, 0.82, x);
                  float coreBeam = smoothstep(0.38, 0.0, x);
                  // Energy pulse traveling outward symmetrically from boss center
                  float pulse = 0.55 + 0.45 * sin(distFromCenter * 22.0 - uTime * 11.0);
                  float fillMask = smoothstep(uProgress + 0.06, uProgress - 0.16, distFromCenter);
                  float alpha = (outerSoft * 0.30 + borderGlow * 0.72 + coreBeam * 0.62 * pulse * fillMask) * tipFade * uOpacity;
                  vec3 col = mix(uColor, uCore, clamp(coreBeam * 0.85 * pulse + borderGlow * 0.45, 0.0, 1.0));
                  gl_FragColor = vec4(col * 1.28, clamp(alpha, 0.0, 0.94));
                }
              `,
            }),
          );

        const armMat = makeCrossArmMat();
        const centerSigilMat = track(
          new THREE.ShaderMaterial({
            uniforms: {
              uColor: { value: new THREE.Color(crossCfg.colorHex) },
              uCore: { value: new THREE.Color(crossCfg.coreColorHex) },
              uProgress: { value: 0 },
              uTime: { value: 0 },
              uOpacity: { value: 0 },
            },
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexShader: `
              varying vec2 vUv;
              void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform vec3 uColor;
              uniform vec3 uCore;
              uniform float uProgress;
              uniform float uTime;
              uniform float uOpacity;
              varying vec2 vUv;
              void main() {
                if (uOpacity <= 0.002) discard;
                vec2 p = vUv * 2.0 - 1.0;
                float r = length(p);
                float ang = atan(p.y, p.x);
                float ring1 = smoothstep(0.60, 0.72, r) * smoothstep(0.86, 0.74, r);
                float rune = step(0.1, sin(ang * 8.0 + uTime * 3.5)) * smoothstep(0.32, 0.40, r) * smoothstep(0.58, 0.48, r);
                float core = smoothstep(0.45, 0.0, r) * (0.45 + 0.55 * uProgress);
                float alpha = (ring1 * 0.9 + rune * 0.65 + core * 0.7) * uOpacity;
                vec3 col = mix(uColor, uCore, clamp(ring1 * 0.7 + core * 0.85, 0.0, 1.0));
                gl_FragColor = vec4(col * 1.35, clamp(alpha, 0.0, 0.95));
              }
            `,
          }),
        );
        this.bossCrossTelegraphMats = [armMat, centerSigilMat];

        const armGeo = track(new THREE.PlaneGeometry(crossCfg.width * 1.15, crossCfg.length * 2));
        armGeo.rotateX(-Math.PI * 0.5);
        for (let axis = 0; axis < 2; axis++) {
          const armPivot = new THREE.Group();
          armPivot.rotation.y = axis === 0 ? 0 : Math.PI * 0.5;
          const armMesh = new THREE.Mesh(armGeo, armMat);
          armPivot.add(armMesh);
          crossGroup.add(armPivot);
        }

        const centerGeo = track(new THREE.PlaneGeometry(crossCfg.halfWidth * 3.2, crossCfg.halfWidth * 3.2));
        centerGeo.rotateX(-Math.PI * 0.5);
        const centerSigil = new THREE.Mesh(centerGeo, centerSigilMat);
        centerSigil.position.y = 0.02;
        crossGroup.add(centerSigil);

        this.bossCrossTelegraphGroup = crossGroup;
        this.group.add(crossGroup);
      }

      // Colossal swirling glacial aura, frost vapor vortex & ice rings around Lv.100 Ice Spirit Boss
      if (this.kind === 'lv90_ice_titan_boss') {
        const auraGroup = new THREE.Group();
        auraGroup.name = 'IceSpiritBossAura';
        const frostCount = 96;
        const posArr = new Float32Array(frostCount * 3);
        const angles = new Float32Array(frostCount);
        const radii = new Float32Array(frostCount);
        const heights = new Float32Array(frostCount);
        const speeds = new Float32Array(frostCount);
        for (let i = 0; i < frostCount; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 2.4 + Math.random() * 4.2;
          const h = 0.4 + Math.random() * 13.5;
          angles[i] = a;
          radii[i] = r;
          heights[i] = h;
          speeds[i] = (0.55 + Math.random() * 0.85) * (i % 3 === 0 ? -1 : 1);
          posArr[i * 3] = Math.cos(a) * r;
          posArr[i * 3 + 1] = h;
          posArr[i * 3 + 2] = Math.sin(a) * r;
        }
        const auraGeo = track(new THREE.BufferGeometry());
        auraGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        const auraMat = track(
          new THREE.PointsMaterial({
            map: textures.sparkSprite,
            color: 0xbfefff,
            size: 1.45,
            transparent: true,
            opacity: 0.78,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        const auraPts = new THREE.Points(auraGeo, auraMat);
        auraPts.frustumCulled = false;
        auraGroup.add(auraPts);

        const ringOuter = new THREE.Mesh(
          track(new THREE.RingGeometry(3.8, 4.5, 56)),
          track(
            new THREE.MeshBasicMaterial({
              color: 0x38bdf8,
              transparent: true,
              opacity: 0.52,
              side: THREE.DoubleSide,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          ),
        );
        ringOuter.rotation.x = -Math.PI * 0.5;
        ringOuter.position.y = 0.25;
        auraGroup.add(ringOuter);

        const ringInner = new THREE.Mesh(
          track(new THREE.RingGeometry(2.2, 2.75, 48)),
          track(
            new THREE.MeshBasicMaterial({
              color: 0xe0f7ff,
              transparent: true,
              opacity: 0.58,
              side: THREE.DoubleSide,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          ),
        );
        ringInner.rotation.x = -Math.PI * 0.5;
        ringInner.position.y = 0.32;
        auraGroup.add(ringInner);

        this.iceAuraGroup = auraGroup;
        this.iceAuraPoints = auraPts;
        this.iceAuraRings = [ringOuter, ringInner];
        this.iceAuraAngles = angles;
        this.iceAuraRadii = radii;
        this.iceAuraHeights = heights;
        this.iceAuraSpeeds = speeds;
        this.group.add(auraGroup);
      }

      // Lv.105 Wingless Aura Knight God Boss — Beat 3 Divine Sword Rain Rune Circles + Pure Vapor Demon-Ice Spirit Aura
      if (this.kind === 'lv100_summit_raid_boss') {
        const rainGroup = new THREE.Group();
        rainGroup.visible = false;
        const rainCount = SUMMIT_BOSS_SKILL_CFG.swordRain.count;
        const rainR = SUMMIT_BOSS_SKILL_CFG.swordRain.circleRadius;
        const rainGeo = track(new THREE.PlaneGeometry(rainR * 2.1, rainR * 2.1));
        rainGeo.rotateX(-Math.PI * 0.5);
        for (let i = 0; i < rainCount; i++) {
          const mat = track(
            new THREE.ShaderMaterial({
              uniforms: {
                uColor: { value: new THREE.Color(SUMMIT_BOSS_SKILL_CFG.swordRain.colorHex) },
                uCore: { value: new THREE.Color(SUMMIT_BOSS_SKILL_CFG.swordRain.coreColorHex) },
                uProgress: { value: 0 },
                uTime: { value: 0 },
                uOpacity: { value: 0 },
              },
              transparent: true,
              side: THREE.DoubleSide,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
              vertexShader: `
                varying vec2 vUv;
                void main() {
                  vUv = uv;
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
              `,
              fragmentShader: `
                uniform vec3 uColor;
                uniform vec3 uCore;
                uniform float uProgress;
                uniform float uTime;
                uniform float uOpacity;
                varying vec2 vUv;
                void main() {
                  if (uOpacity <= 0.002) discard;
                  vec2 p = vUv * 2.0 - 1.0;
                  float r = length(p);
                  if (r > 1.0) discard;
                  float ang = atan(p.y, p.x);
                  float outerRing = smoothstep(0.84, 0.93, r) * smoothstep(1.0, 0.94, r);
                  float rune = step(0.2, sin(ang * 10.0 + uTime * 3.2)) * smoothstep(0.66, 0.72, r) * smoothstep(0.82, 0.76, r);
                  float innerRing = smoothstep(0.32, 0.37, r) * smoothstep(0.44, 0.39, r);
                  float fillMask = smoothstep(uProgress + 0.04, uProgress - 0.16, r) * smoothstep(0.96, 0.88, r);
                  float centerCross = smoothstep(0.10, 0.0, abs(p.x)) * smoothstep(0.65, 0.0, abs(p.y))
                                    + smoothstep(0.10, 0.0, abs(p.y)) * smoothstep(0.65, 0.0, abs(p.x));
                  float alpha = (outerRing * 0.95 + rune * 0.62 + innerRing * 0.55 + fillMask * 0.36 + centerCross * 0.38 * uProgress) * uOpacity;
                  vec3 col = mix(uColor, uCore, clamp(outerRing * 0.65 + rune * 0.5 + centerCross * 0.7, 0.0, 1.0));
                  gl_FragColor = vec4(col * 1.28, clamp(alpha, 0.0, 0.94));
                }
              `,
            }),
          );
          const disc = new THREE.Mesh(rainGeo, mat);
          rainGroup.add(disc);
          this.summitSwordRainMats.push(mat);
          this.summitSwordRainDiscs.push(disc);
        }
        this.summitSwordRainTelegraphGroup = rainGroup;
        this.group.add(rainGroup);

        const auraGroup = new THREE.Group();
        auraGroup.name = 'SummitDemonIceVaporAura';
        const vaporTex = createMonsterSoftMistTexture();
        track(vaporTex);
        for (let i = 0; i < 26; i++) {
          const isDarkDemon = i % 3 === 0;
          const vMat = track(
            new THREE.SpriteMaterial({
              map: vaporTex,
              color: isDarkDemon ? 0x312e81 : i % 2 === 0 ? 0x38bdf8 : 0x818cf8,
              transparent: true,
              opacity: isDarkDemon ? 0.54 : 0.44,
              depthWrite: false,
              blending: isDarkDemon ? THREE.NormalBlending : THREE.AdditiveBlending,
            }),
          );
          const sp = new THREE.Sprite(vMat);
          const a = (i / 26) * Math.PI * 2;
          const r = 1.85 + (i % 5) * 0.6;
          const h = 0.7 + ((i * 0.37) % 1) * 8.4;
          const baseScale = isDarkDemon ? 4.2 : 3.5;
          sp.scale.setScalar(baseScale);
          sp.position.set(Math.cos(a) * r, h, Math.sin(a) * r);
          auraGroup.add(sp);
          this.summitVaporSprites.push({
            sprite: sp,
            mat: vMat,
            angle: a,
            radius: r,
            height: h,
            speed: (0.85 + (i % 4) * 0.35) * (i % 2 === 0 ? 1 : -1),
            baseScale,
          });
        }

        const floorMat = track(
          new THREE.ShaderMaterial({
            uniforms: {
              uTime: { value: 0 },
              uOuterColor: { value: new THREE.Color(0x312e81) },
              uInnerColor: { value: new THREE.Color(0x38bdf8) },
            },
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            vertexShader: `
              varying vec2 vUv;
              void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform float uTime;
              uniform vec3 uOuterColor;
              uniform vec3 uInnerColor;
              varying vec2 vUv;
              void main() {
                vec2 p = vUv * 2.0 - 1.0;
                float r = length(p);
                if (r > 1.0) discard;
                float ang = atan(p.y, p.x);
                float swirl = 0.5 + 0.5 * sin(ang * 5.0 - uTime * 2.4 + r * 6.0);
                float swirl2 = 0.5 + 0.5 * cos(ang * 3.0 + uTime * 1.6 - r * 4.5);
                float radial = smoothstep(1.0, 0.25, r) * smoothstep(0.08, 0.42, r);
                float core = smoothstep(0.55, 0.0, r) * 0.45;
                float alpha = (radial * (0.28 + 0.38 * swirl * swirl2) + core) * 0.72;
                vec3 col = mix(uOuterColor, uInnerColor, swirl * 0.65 + (1.0 - r) * 0.35);
                gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.65));
              }
            `,
          }),
        );
        const floorDisc = new THREE.Mesh(track(new THREE.PlaneGeometry(12.2, 12.2)), floorMat);
        floorDisc.rotation.x = -Math.PI * 0.5;
        floorDisc.position.y = 0.08;
        auraGroup.add(floorDisc);
        this.summitAuraFloorDisc = floorDisc;
        this.summitAuraFloorMat = floorMat;
        this.iceAuraGroup = auraGroup;
        this.group.add(auraGroup);
      }
    }
  }

  public setLocked(locked: boolean): void {
    this.isLocked = locked && this.state !== 'dead';
    if (!this.isLocked) {
      this.hpBarGroup.visible = false;
      this.targetLockRing.visible = false;
    } else {
      this.targetLockRing.visible = true;
    }
  }

  public getHeadWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.headAnchor.getWorldPosition(out);
    return out;
  }

  public getMuzzleWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.muzzleAnchor.getWorldPosition(out);
    return out;
  }

  public forceRespawn(x: number, z: number, groundY?: number): void {
    const gy = groundY ?? groundHeightAt(x, z);
    this.homePos.set(x, gy, z);
    this.position.set(x, gy, z);
    this.hp = this.maxHp;
    this.state = 'patrol';
    this.stateTimer = 0;
    this.attackCooldown = 0.5;
    this.holdingRange = false;
    this.provokedByPlayer = false;
    this.hitFlash = 0;
    this.spawnFade = 1;
    this.knockbackVel.set(0, 0, 0);
    this.netInitialized = true;
    this.netLastX = x;
    this.netLastZ = z;
    this.netEstVx = 0;
    this.netEstVz = 0;
    this.netPacketAge = 0;
    this.smoothedSpeed = 0;
    this.patrolMoveSpeed = 0;
    this.hasPatrolWaypoint = false;
    this.patrolPauseTimer = 0.7 + Math.random() * 1.4;
    this.patrolWalkBudget = 4.0 + Math.random() * 2.6;
    this.patrolBlockedTime = 0;
    this.avoidSideSign = 0;
    this.avoidHoldTimer = 0;
    this.clearAheadTimer = 0;
    this.clipWalkActive = false;
    this.walkAmp = 0;
    this.windupAnim = 0;
    this.strikeAnim = 0;
    this.hitRecoilAnim = 0;
    this.resetHitEmissive();

    this.group.position.copy(this.position);
    this.group.rotation.set(0, this.yaw, 0);
    this.group.scale.setScalar(1);
    this.group.visible = this.inPlayerSight;

    this.scaleRoot.scale.setScalar(1);
    this.hoverPivot.position.set(0, this.stats.hoverHeight, 0);
    this.groundPivot.position.set(0, 0, 0);
    this.groundPivot.rotation.set(0, 0, 0);
    this.centerPivot.rotation.set(0, 0, 0);

    this.hideAttackVfx();
    this.activeBossSkill = 'none';
    this.bossSlamMode = false;
    this.bossSkill1Cd = 2.8;
    this.bossSkill2Cd = 5.5;
    this.crossFadeToClip('idle', 0.12);
    this.isLocked = false;
    this.hpBarGroup.visible = false;
    this.targetLockRing.visible = false;
  }

  public isVisibleInSight(): boolean {
    return this.inPlayerSight;
  }

  public setCastShadow(enabled: boolean): void {
    if (this.castShadowEnabled === enabled) return;
    this.castShadowEnabled = enabled;
    for (let i = 0; i < this.glbMeshes.length; i++) {
      this.glbMeshes[i].castShadow = enabled;
    }
  }

  public setSightVisible(visible: boolean, animateReveal = true): void {
    if (this.inPlayerSight === visible) return;
    this.inPlayerSight = visible;
    if (!visible) {
      this.group.visible = false;
      this.hpBarGroup.visible = false;
      this.targetLockRing.visible = false;
      this.hideAttackVfx();
      return;
    }
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
    if (this.state === 'dead') {
      this.group.visible = false;
      return;
    }
    this.spawnFade = animateReveal ? 0.32 : 1;
    this.group.scale.setScalar(this.spawnFade);
    this.group.visible = true;
  }

  public stepOutOfSight(
    dt: number,
    getSurfaceHeight: (x: number, z: number, currentFootY?: number) => number = (x, z) => groundHeightAt(x, z),
    net?: NetworkMonsterState,
  ): void {
    this.animTime += dt;
    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    }

    if (net) {
      this.hp = net.hp;
      this.maxHp = net.maxHp;
      this.bossSlamMode = net.bossSlamMode;
      this.state = net.state;
      this.position.set(net.x, net.y, net.z);
      this.yaw = net.yaw;
      this.netLastX = net.x;
      this.netLastZ = net.z;
      this.netEstVx = 0;
      this.netEstVz = 0;
      this.netInitialized = true;
      return;
    }

    if (this.state === 'dead') {
      this.stateTimer += dt;
      if (this.autoRespawn && this.stateTimer >= this.customRespawnSec) {
        this.forceRespawn(
          this.homePos.x,
          this.homePos.z,
          getSurfaceHeight(this.homePos.x, this.homePos.z, this.homePos.y),
        );
      }
      return;
    }

    // Gentle lightweight patrol around home anchor while outside player sight
    this.state = 'patrol';
    if (this.patrolPauseTimer > 0) {
      this.patrolPauseTimer = Math.max(0, this.patrolPauseTimer - dt);
      this.patrolMoveSpeed = 0;
      return;
    }

    if (!this.hasPatrolWaypoint) {
      this.pickNextPatrolWaypoint([], [], PLAYABLE_RADIUS);
      this.patrolWalkBudget = 3.8 + Math.random() * 2.6;
    }

    this.patrolWalkBudget -= dt;
    const wx = this.patrolWaypoint.x - this.position.x;
    const wz = this.patrolWaypoint.z - this.position.z;
    const wpDist = Math.hypot(wx, wz);
    if (wpDist < 0.6 || this.patrolWalkBudget <= 0) {
      this.hasPatrolWaypoint = false;
      this.patrolPauseTimer = 1.6 + Math.random() * 2.2;
      this.patrolMoveSpeed = 0;
      return;
    }

    const desiredYaw = Math.atan2(wx, wz);
    this.yaw += shortestAngleDiff(this.yaw, desiredYaw) * Math.min(1, dt * 4.2);
    const speed = this.isBoss ? 1.5 : 1.3;
    this.position.x += Math.sin(this.yaw) * speed * dt;
    this.position.z += Math.cos(this.yaw) * speed * dt;
    if (this.clampToPharaohFloorBounds() || this.clampToDemonDungeonBounds()) {
      this.pickNextPatrolWaypoint([], [], PLAYABLE_RADIUS, this.yaw);
    }
    this.position.y = getSurfaceHeight(this.position.x, this.position.z, this.position.y + 0.65);
  }

  private crossFadeToClip(nextState: MonsterAnimClipState, fadeSec = 0.16): void {
    if (!this.mixer || this.activeClipState === nextState) return;
    const nextAction = this.clipActions[nextState];
    const prevAction = this.activeClipState ? this.clipActions[this.activeClipState] : undefined;

    if (!nextAction) {
      if (prevAction) {
        prevAction.fadeOut(fadeSec);
      }
      this.activeClipState = null;
      return;
    }

    nextAction.enabled = true;
    nextAction.reset();
    if (nextState === 'idle' || nextState === 'walk') {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
      nextAction.setEffectiveTimeScale(1);
    } else {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
      nextAction.setEffectiveTimeScale(1);
    }
    nextAction.setEffectiveWeight(1);

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, fadeSec, false);
      nextAction.play();
    } else {
      nextAction.fadeIn(fadeSec).play();
    }
    this.activeClipState = nextState;
  }

  private isPatrolPointClear(
    x: number,
    z: number,
    colliders: ReadonlyArray<WorldCollider>,
    portals: ReadonlyArray<{ x: number; z: number }>,
    playableRadius: number,
  ): boolean {
    const mRadius = this.stats.bodyRadius;
    if (this.isPharaohFloorBounded) {
      const minZ = -35.8;
      if (x < -22.6 || x > 22.6 || z < minZ || z > 37.2) return false;
      if (z < -26.5 && Math.abs(x) < 8.4 && Math.abs(x) > 6.2) return false;
      const floorIdx = getPharaohFloorIndexAtY(this.homePos.y);
      const outgoingSide = getPharaohOutgoingStairSide(floorIdx);
      const incomingSide = floorIdx > 0 ? getPharaohOutgoingStairSide(floorIdx - 1) : null;
      for (const side of [outgoingSide, incomingSide]) {
        if (side === null) continue;
        if (z > -15.4 && z < 21.4) {
          if ((side > 0 && x > 21.2) || (side < 0 && x < -21.2)) return false;
        }
      }
    } else if (this.isDemonDungeonBounded) {
      const check = clampPointToDemonDungeonWalkable(x, z, mRadius + 0.25);
      if (check.clamped) return false;
    } else {
      const maxR = Math.max(16, playableRadius - 4.2);
      if (Math.hypot(x, z) > maxR) return false;
    }

    for (let i = 0; i < portals.length; i++) {
      const pr = portals[i];
      const kDist = Math.hypot(x - pr.x, z - pr.z);
      if (kDist < MONSTER_PORTAL_KEEP_OUT_RADIUS + mRadius + 0.65) return false;
    }

    const refY = this.homePos.y;
    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      if (col.minY !== undefined && refY < col.minY) continue;
      if (col.maxY !== undefined && refY > col.maxY) continue;
      const d = Math.hypot(x - col.x, z - col.z);
      if (d < col.radius + mRadius + 0.65) return false;
    }
    return true;
  }

  private pickNextPatrolWaypoint(
    colliders: ReadonlyArray<WorldCollider>,
    portals: ReadonlyArray<{ x: number; z: number }>,
    playableRadius: number,
    avoidYaw?: number,
  ): void {
    const minPatrolR = this.isBoss ? (this.kind === 'lv60_pharaoh_boss' ? 1.5 : 2.4) : 1.7;
    const maxPatrolR = this.isBoss ? (this.kind === 'lv60_pharaoh_boss' ? 4.8 : 7.4) : 4.6;
    const baseAngle =
      avoidYaw !== undefined
        ? avoidYaw + Math.PI + (Math.random() - 0.5) * 1.4
        : Math.random() * Math.PI * 2;

    for (let attempt = 0; attempt < 12; attempt++) {
      const ang = baseAngle + (attempt === 0 ? 0 : (attempt * 0.62 + Math.random() * 0.4) * (attempt % 2 === 0 ? 1 : -1));
      const r = minPatrolR + Math.random() * (maxPatrolR - minPatrolR);
      const cx = this.homePos.x + Math.sin(ang) * r;
      const cz = this.homePos.z + Math.cos(ang) * r;
      if (this.isPatrolPointClear(cx, cz, colliders, portals, playableRadius)) {
        this.patrolWaypoint.set(cx, this.homePos.y, cz);
        this.patrolAngle = Math.atan2(cx - this.position.x, cz - this.position.z);
        this.hasPatrolWaypoint = true;
        return;
      }
    }

    this.patrolWaypoint.copy(this.homePos);
    this.patrolAngle = Math.atan2(this.homePos.x - this.position.x, this.homePos.z - this.position.z);
    this.hasPatrolWaypoint = true;
  }

  private scoreDirectionClearance(
    yaw: number,
    colliders: ReadonlyArray<WorldCollider>,
    lookAheadDist: number,
  ): { blocked: boolean; minDist: number; perpSigned: number } {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const mRadius = this.stats.bodyRadius;
    let minDist = Infinity;
    let perpSigned = 0;
    let blocked = false;
    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      if (col.minY !== undefined && this.position.y < col.minY) continue;
      if (col.maxY !== undefined && this.position.y > col.maxY) continue;
      if (col.maxY !== undefined && col.maxY - this.position.y <= 0.85) continue;
      const toColX = col.x - this.position.x;
      const toColZ = col.z - this.position.z;
      const forwardProj = toColX * fwdX + toColZ * fwdZ;
      const clearance = col.radius + mRadius + 0.58;
      if (forwardProj <= -0.15 || forwardProj > lookAheadDist + clearance) continue;
      const perp = toColX * fwdZ - toColZ * fwdX;
      if (Math.abs(perp) < clearance && forwardProj < minDist) {
        minDist = forwardProj;
        perpSigned = perp;
        blocked = true;
      }
    }
    return { blocked, minDist, perpSigned };
  }

  private computeObstacleAvoidanceYaw(
    desiredYaw: number,
    colliders: ReadonlyArray<WorldCollider>,
    lookAheadDist: number,
    dt = 0.016,
  ): number {
    if (this.avoidHoldTimer > 0) {
      this.avoidHoldTimer = Math.max(0, this.avoidHoldTimer - dt);
    }

    const straight = this.scoreDirectionClearance(desiredYaw, colliders, lookAheadDist);
    if (!straight.blocked) {
      this.clearAheadTimer += dt;
      if (this.clearAheadTimer > 0.35 && this.avoidHoldTimer <= 0) {
        this.avoidSideSign = 0;
      }
      return desiredYaw;
    }

    this.clearAheadTimer = 0;

    // Maintain consistent side hysteresis so monsters curve smoothly around pillars instead of twitching left/right
    if (this.avoidSideSign === 0 || this.avoidHoldTimer <= 0) {
      const chosenSign: -1 | 1 = straight.perpSigned >= 0 ? -1 : 1;
      // Check if preferred side is actually clearer than opposite side
      const candPreferred = this.scoreDirectionClearance(desiredYaw + chosenSign * 0.65, colliders, lookAheadDist * 1.15);
      const candOpposite = this.scoreDirectionClearance(desiredYaw - chosenSign * 0.65, colliders, lookAheadDist * 1.15);
      if (candPreferred.blocked && !candOpposite.blocked) {
        this.avoidSideSign = (chosenSign * -1) as -1 | 1;
      } else if (candPreferred.blocked && candOpposite.blocked && candOpposite.minDist > candPreferred.minDist + 0.6) {
        this.avoidSideSign = (chosenSign * -1) as -1 | 1;
      } else {
        this.avoidSideSign = chosenSign;
      }
      this.avoidHoldTimer = 0.72;
    }

    const sign = this.avoidSideSign || 1;
    const whiskerOffsets = [0.46, 0.82, 1.18, 1.54, 1.92];
    for (let i = 0; i < whiskerOffsets.length; i++) {
      const candYaw = desiredYaw + sign * whiskerOffsets[i];
      const check = this.scoreDirectionClearance(candYaw, colliders, lookAheadDist * 0.95);
      if (!check.blocked) {
        return candYaw;
      }
    }

    // Fallback: try opposite flank gently if committed side is walled off
    for (let i = 0; i < whiskerOffsets.length; i++) {
      const candYaw = desiredYaw - sign * whiskerOffsets[i];
      const check = this.scoreDirectionClearance(candYaw, colliders, lookAheadDist * 0.95);
      if (!check.blocked) {
        this.avoidSideSign = (sign * -1) as -1 | 1;
        this.avoidHoldTimer = 0.8;
        return candYaw;
      }
    }

    return desiredYaw + sign * 1.15;
  }

  private resolveColliderCollisions(
    colliders: ReadonlyArray<WorldCollider>,
    passes = 3,
    moveDirX = 0,
    moveDirZ = 0,
    dt = 0,
  ): boolean {
    let hit = false;
    const mRadius = this.stats.bodyRadius;
    for (let pass = 0; pass < passes; pass++) {
      let movedInPass = false;
      for (let i = 0; i < colliders.length; i++) {
        const col = colliders[i];
        if (col.minY !== undefined && this.position.y < col.minY) continue;
        if (col.maxY !== undefined && this.position.y > col.maxY) continue;
        if (col.maxY !== undefined && col.maxY - this.position.y <= 0.85) continue;
        const dx = this.position.x - col.x;
        const dz = this.position.z - col.z;
        const dSq = dx * dx + dz * dz;
        const minD = col.radius + mRadius;
        if (dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          if (d > 0.0005) {
            const nx = dx / d;
            const nz = dz / d;
            const push = minD - d;
            this.position.x += nx * push;
            this.position.z += nz * push;
            // Smooth tangential slide along obstacle perimeter so movement never stutters
            if (pass === 0 && dt > 0 && (Math.abs(moveDirX) > 0.01 || Math.abs(moveDirZ) > 0.01)) {
              const dot = moveDirX * nx + moveDirZ * nz;
              if (dot < 0) {
                let tx = -nz;
                let tz = nx;
                const tDot = tx * moveDirX + tz * moveDirZ;
                if (this.avoidSideSign !== 0) {
                  const wantSign = this.avoidSideSign;
                  const cross = nx * moveDirZ - nz * moveDirX;
                  if (cross * wantSign < 0) {
                    tx = -tx;
                    tz = -tz;
                  }
                } else if (tDot < 0) {
                  tx = -tx;
                  tz = -tz;
                }
                const slideAmt = Math.min(0.45, Math.abs(dot) * dt * 0.72);
                this.position.x += tx * slideAmt;
                this.position.z += tz * slideAmt;
              }
            }
          } else {
            this.position.x += minD * 0.5;
            this.position.z += minD * 0.5;
          }
          movedInPass = true;
          hit = true;
        }
      }
      if (!movedInPass) break;
    }
    return hit;
  }

  private clampToDemonDungeonBounds(): boolean {
    if (!this.isDemonDungeonBounded) return false;
    const res = clampPointToDemonDungeonWalkable(
      this.position.x,
      this.position.z,
      Math.min(1.4, this.stats.bodyRadius * 0.72),
    );
    if (res.clamped) {
      this.position.x = res.x;
      this.position.z = res.z;
      return true;
    }
    return false;
  }

  private clampToPharaohFloorBounds(): boolean {
    if (!this.isPharaohFloorBounded) return false;
    let clamped = false;
    if (this.position.x < -23.8) {
      this.position.x = -23.8;
      clamped = true;
    } else if (this.position.x > 23.8) {
      this.position.x = 23.8;
      clamped = true;
    }
    const minZ = -37.2;
    if (this.position.z < minZ) {
      this.position.z = minZ;
      clamped = true;
    } else if (this.position.z > 38.4) {
      this.position.z = 38.4;
      clamped = true;
    }

    // Guide monsters along the dais front ledge toward the central steps (|x| <= 3.7) instead of clipping through the dais side wall
    const onHallLevel = this.position.y < this.homePos.y + 0.24;
    if (onHallLevel && this.position.z <= -28.05 && this.position.z >= -29.8 && Math.abs(this.position.x) > 3.75 && Math.abs(this.position.x) < 7.75) {
      this.position.z = -28.0;
      clamped = true;
    }

    // Keep monsters out of East/West stairwell cutouts so nobody drops between floors
    const floorIdx = getPharaohFloorIndexAtY(this.homePos.y);
    const outgoingSide = getPharaohOutgoingStairSide(floorIdx);
    const incomingSide = floorIdx > 0 ? getPharaohOutgoingStairSide(floorIdx - 1) : null;
    for (const side of [outgoingSide, incomingSide]) {
      if (side === null) continue;
      if (this.position.z > -14.8 && this.position.z < 20.8) {
        if (side > 0 && this.position.x > 22.0) {
          this.position.x = 22.0;
          clamped = true;
        } else if (side < 0 && this.position.x < -22.0) {
          this.position.x = -22.0;
          clamped = true;
        }
      }
    }
    return clamped;
  }

  private hideAttackVfx(): void {
    this.swipeMat.uniforms.uOpacity.value = 0;
    this.swipeArcMesh.visible = false;
    this.windupRingMesh.visible = false;
    this.windupRingMat.opacity = 0;
    this.attackBurstRingMesh.visible = false;
    this.attackBurstRingMat.opacity = 0;
    this.chargeOrbGroup.visible = false;
    if (this.bossSlamTelegraphMesh && this.bossSlamTelegraphMat) {
      this.bossSlamTelegraphMesh.visible = false;
      this.bossSlamTelegraphMat.uniforms.uOpacity.value = 0;
    }
    if (this.bossSlamBorderMesh && this.bossSlamBorderMat) {
      this.bossSlamBorderMesh.visible = false;
      this.bossSlamBorderMat.opacity = 0;
    }
    if (this.bossWaveTelegraphMesh && this.bossWaveTelegraphMat) {
      this.bossWaveTelegraphMesh.visible = false;
      this.bossWaveTelegraphMat.uniforms.uOpacity.value = 0;
    }
    if (this.bossCrossTelegraphGroup) {
      this.bossCrossTelegraphGroup.visible = false;
      for (let i = 0; i < this.bossCrossTelegraphMats.length; i++) {
        this.bossCrossTelegraphMats[i].uniforms.uOpacity.value = 0;
      }
    }
    if (this.summitSwordRainTelegraphGroup) {
      this.summitSwordRainTelegraphGroup.visible = false;
      for (let i = 0; i < this.summitSwordRainMats.length; i++) {
        this.summitSwordRainMats[i].uniforms.uOpacity.value = 0;
      }
    }
  }

  private resetHitEmissive(): void {
    for (let i = 0; i < this.glbMaterials.length; i++) {
      const mat = this.glbMaterials[i];
      const base = this.glbBaseEmissives[i];
      if (base) mat.emissive.copy(base);
    }
  }

  private updateHitFlash(dt: number): void {
    if (this.hitFlash <= 0) return;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
    for (let i = 0; i < this.glbMaterials.length; i++) {
      const mat = this.glbMaterials[i];
      const base = this.glbBaseEmissives[i] ?? _baseEmissiveScratch.setHex(0x000000);
      mat.emissive.setRGB(
        base.r + this.hitFlash * 0.85,
        base.g + this.hitFlash * 0.25,
        base.b + this.hitFlash * 0.08,
      );
    }
  }

  public takeDamage(amount: number, attackerPos: THREE.Vector3, suppressHitstun = false): boolean {
    if (this.state === 'dead') return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlash = 1.0;

    void attackerPos;
    this.knockbackVel.set(0, 0, 0);

    if (this.hp <= 0) {
      this.state = 'dead';
      this.stateTimer = 0;
      this.provokedByPlayer = false;
      this.activeBossSkill = 'none';
      this.bossSlamMode = false;
      this.isLocked = false;
      this.hpBarGroup.visible = false;
      this.targetLockRing.visible = false;
      this.hideAttackVfx();
      this.crossFadeToClip('death', 0.14);
      return true;
    }

    // Relentlessly pursue the attacker while remaining strictly inside current map boundaries
    this.provokedByPlayer = true;

    if (
      !suppressHitstun &&
      this.state !== 'attack' &&
      this.state !== 'windup' &&
      (!this.isBoss || Math.random() < 0.25)
    ) {
      this.state = 'hitstun';
      this.stateTimer = this.isBoss ? 0.14 : 0.24;
      this.crossFadeToClip('hit', 0.08);
    }
    return false;
  }

  public triggerLocalHitFeedback(attackerPos: THREE.Vector3): void {
    if (this.state === 'dead') return;
    this.hitFlash = 1.0;
    void attackerPos;
    this.knockbackVel.set(0, 0, 0);
  }

  public applyStagger(durationSec: number): void {
    if (this.state === 'dead' || this.isBoss) return;
    if (this.state === 'attack' || this.state === 'windup') return;
    this.state = 'hitstun';
    this.stateTimer = Math.max(this.stateTimer, durationSec);
    this.crossFadeToClip('hit', 0.08);
  }

  public applySlow(speedMult: number, durationSec: number): void {
    if (this.state === 'dead') return;
    const clampedMult = THREE.MathUtils.clamp(speedMult, this.isBoss ? 0.65 : 0.25, 1);
    if (this.slowTimer <= 0 || clampedMult < this.slowFactor) {
      this.slowFactor = clampedMult;
    }
    this.slowTimer = Math.max(this.slowTimer, durationSec);
  }

  public markDeadFromNetwork(): void {
    this.hp = 0;
    if (this.state !== 'dead') {
      this.state = 'dead';
      this.stateTimer = 0;
      this.isLocked = false;
      this.hpBarGroup.visible = false;
      this.targetLockRing.visible = false;
      this.hideAttackVfx();
    }
  }

  public syncFromNetwork(
    net: NetworkMonsterState,
    dt: number,
    playerPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    getSurfaceHeight: (x: number, z: number, currentFootY?: number) => number = (x, z) => groundHeightAt(x, z),
    hpDisplayRange = 6.0,
    colliders?: ReadonlyArray<WorldCollider>,
  ): void {
    this.animTime += dt;
    this.hp = net.hp;
    this.maxHp = net.maxHp;
    this.bossSlamMode = net.bossSlamMode;

    this.updateHitFlash(dt);

    if (net.state === 'dead') {
      if (this.state !== 'dead') {
        this.state = 'dead';
        this.stateTimer = 0;
        this.isLocked = false;
        this.hpBarGroup.visible = false;
        this.targetLockRing.visible = false;
        this.hideAttackVfx();
      }
      this.updateDeadPose(dt, getSurfaceHeight);
      return;
    }

    if (this.state === 'dead') {
      this.forceRespawn(net.x, net.z, net.y);
    }

    const prevState = this.state;
    this.state = net.state;
    if (prevState !== net.state) {
      this.stateTimer = 0;
      if (net.state === 'attack') {
        this.attackSwingHand = this.isBoss ? 'right' : this.attackSwingHand === 'right' ? 'left' : 'right';
      }
    } else {
      this.stateTimer += dt;
    }

    const prevX = this.position.x;
    const prevZ = this.position.z;
    const nowMs = performance.now();

    if (!this.netInitialized) {
      this.netInitialized = true;
      this.netLastX = net.x;
      this.netLastZ = net.z;
      this.netLastPacketMs = nowMs;
      this.position.set(net.x, net.y, net.z);
      this.yaw = net.yaw;
    } else {
      const pktDx = net.x - this.netLastX;
      const pktDz = net.z - this.netLastZ;
      if (Math.abs(pktDx) > 0.0005 || Math.abs(pktDz) > 0.0005) {
        const pktDt = THREE.MathUtils.clamp((nowMs - this.netLastPacketMs) * 0.001, 0.025, 0.25);
        const maxAllowedSpeed = this.stats.moveSpeed * 1.45;
        let vx = pktDx / pktDt;
        let vz = pktDz / pktDt;
        const vMag = Math.hypot(vx, vz);
        if (vMag > maxAllowedSpeed && vMag > 0.001) {
          vx = (vx / vMag) * maxAllowedSpeed;
          vz = (vz / vMag) * maxAllowedSpeed;
        }
        this.netEstVx = THREE.MathUtils.lerp(this.netEstVx, vx, 0.65);
        this.netEstVz = THREE.MathUtils.lerp(this.netEstVz, vz, 0.65);
        this.netLastX = net.x;
        this.netLastZ = net.z;
        this.netLastPacketMs = nowMs;
        this.netPacketAge = 0;
      } else {
        this.netPacketAge = Math.min(0.24, this.netPacketAge + dt);
        if (this.netPacketAge > 0.13) {
          const decay = Math.max(0, 1 - dt * 8);
          this.netEstVx *= decay;
          this.netEstVz *= decay;
        }
      }

      const dx = net.x - this.position.x;
      const dz = net.z - this.position.z;
      if (dx * dx + dz * dz > 64) {
        this.position.set(net.x, net.y, net.z);
        this.yaw = net.yaw;
        this.netEstVx = 0;
        this.netEstVz = 0;
      } else {
        const lookAhead = Math.min(0.055, this.netPacketAge);
        const targetX = net.x + this.netEstVx * lookAhead;
        const targetZ = net.z + this.netEstVz * lookAhead;
        this.position.x = THREE.MathUtils.damp(this.position.x, targetX, 11.5, dt);
        this.position.z = THREE.MathUtils.damp(this.position.z, targetZ, 11.5, dt);
        if (colliders && colliders.length > 0) {
          this.resolveColliderCollisions(colliders, 2);
        }
        const targetGroundY = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
        const desiredY = Math.abs(net.y - targetGroundY) <= 1.8 ? targetGroundY : net.y;
        this.position.y = THREE.MathUtils.damp(this.position.y, desiredY, 15, dt);
        const yawRate = this.state === 'patrol' ? 5.2 : 10.5;
        this.yaw += shortestAngleDiff(this.yaw, net.yaw) * Math.min(1, dt * yawRate);
      }
    }

    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    this.updateOverheadBars(playerPos, cameraPos, hpDisplayRange);

    const displacedSpeed = Math.hypot(this.position.x - prevX, this.position.z - prevZ) / Math.max(0.004, dt);
    const velEstimateSpeed = Math.hypot(this.netEstVx, this.netEstVz);
    const targetVisualSpeed =
      this.state === 'windup' || this.state === 'hitstun'
        ? 0
        : this.state === 'attack'
          ? displacedSpeed * 0.6
          : Math.min(this.stats.moveSpeed * 1.1, displacedSpeed * 0.65 + velEstimateSpeed * 0.35);
    this.smoothedSpeed = THREE.MathUtils.damp(this.smoothedSpeed, targetVisualSpeed, 6.8, dt);

    const windupDur = this.isBoss ? (this.bossSlamMode ? 0.72 : 0.55) : 0.45;
    const attackDur = this.isBoss ? 0.62 : 0.5;
    this.applyMotionAndAttackVfx(dt, this.smoothedSpeed, windupDur, attackDur);
  }

  private updateDeadPose(
    dt: number,
    getSurfaceHeight: (x: number, z: number, currentFootY?: number) => number,
  ): void {
    this.stateTimer += dt;
    const t = this.stateTimer;

    this.mixer?.update(dt);
    if (this.auraBossHandle) {
      this.auraBossHandle.updatePose({
        dt,
        animTime: this.animTime,
        gaitPhase: this.gaitPhase,
        walkAmp: 0,
        state: 'dead',
        stateTimer: t,
        windupDur: 1,
        attackDur: 1,
        activeSkill: 'none',
        swingSide: 1,
        hitRecoil: 0,
      });
    }
    if (this.reaperBossHandle) {
      this.reaperBossHandle.updatePose({
        dt,
        animTime: this.animTime,
        gaitPhase: this.gaitPhase,
        walkAmp: 0,
        state: 'dead',
        stateTimer: t,
        windupDur: 1,
        attackDur: 1,
        activeSkill: 'none',
        comboBeat: this.reaperComboBeat,
        hitRecoil: 0,
      });
    }
    this.hideAttackVfx();
    this.crossFadeToClip('death', 0.14);

    // Skip procedural tip-over collapse when embedded death clip drives the skeleton
    if (this.activeClipState === 'death') {
      const groundAt = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
      this.position.y = THREE.MathUtils.damp(this.position.y, groundAt, 16, dt);
      this.group.position.copy(this.position);
      const fadeStart = this.isBoss ? 3.5 : 2.4;
      const shrink = t > fadeStart ? Math.max(0, 1 - (t - fadeStart) * 1.35) : 1;
      this.group.scale.setScalar(shrink);
      this.group.visible = this.inPlayerSight && shrink > 0.01;
      return;
    }

    const fall = smoothstep01(0.08, 0.85, t);
    const groundAt = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
    this.position.y = THREE.MathUtils.damp(this.position.y, groundAt, 16, dt);
    this.group.position.copy(this.position);

    const arch = this.stats.archetype;
    // Tip cleanly onto ground without distorting or stretching the mesh
    const isQuadruped = arch.startsWith('quadruped');
    const isFlyer = arch === 'flyer' || arch === 'flyer_spirit';

    const targetHoverY = isFlyer ? 0.14 : 0;
    const dropOffset = isQuadruped
      ? this.stats.targetHeight * 0.26 * fall
      : arch === 'worm_boss'
        ? this.stats.targetHeight * 0.2 * fall
        : this.stats.targetHeight * 0.15 * fall;

    this.hoverPivot.position.y = THREE.MathUtils.damp(this.hoverPivot.position.y, targetHoverY + dropOffset * 0.15, 9, dt);

    if (arch === 'arachnid') {
      this.centerPivot.rotation.x = THREE.MathUtils.damp(this.centerPivot.rotation.x, 0.35 * fall, 8, dt);
      this.centerPivot.rotation.z = THREE.MathUtils.damp(this.centerPivot.rotation.z, 2.95 * fall, 8, dt);
      this.groundPivot.position.y = THREE.MathUtils.damp(
        this.groundPivot.position.y,
        this.stats.targetHeight * 0.35 * fall,
        8,
        dt,
      );
    } else if (isQuadruped) {
      this.centerPivot.rotation.z = THREE.MathUtils.damp(this.centerPivot.rotation.z, 1.42 * fall, 9, dt);
      this.centerPivot.rotation.x = THREE.MathUtils.damp(this.centerPivot.rotation.x, 0.14 * fall, 9, dt);
      this.groundPivot.position.y = THREE.MathUtils.damp(
        this.groundPivot.position.y,
        -this.stats.targetHeight * 0.22 * fall,
        9,
        dt,
      );
    } else {
      this.groundPivot.rotation.x = THREE.MathUtils.damp(this.groundPivot.rotation.x, -1.42 * fall, 9, dt);
      this.groundPivot.rotation.z = THREE.MathUtils.damp(this.groundPivot.rotation.z, 0.18 * fall, 9, dt);
      this.centerPivot.rotation.x = THREE.MathUtils.damp(this.centerPivot.rotation.x, 0, 9, dt);
    }

    const fadeStart = this.isBoss ? 3.5 : 2.4;
    const shrink = t > fadeStart ? Math.max(0, 1 - (t - fadeStart) * 1.35) : 1;
    // Strictly uniform scale fade -> zero mesh stretching
    this.group.scale.setScalar(shrink);
    this.group.visible = this.inPlayerSight && shrink > 0.01;
  }

  private refreshLvBadgeTexture(): void {
    const lvBanner = getSharedLevelLabelTexture(
      this.name,
      this.level,
      this.isBoss,
      this.currentNameColorHex,
      this.showQuestIcon,
    );
    this.lvBadgeMat.map = lvBanner.texture;
    this.lvBadgeMat.needsUpdate = true;
    const lvH = this.isBoss ? 0.68 : 0.38;
    const nextW = lvH * lvBanner.aspectRatio;
    const oldGeo = this.lvBadgeMesh.geometry as THREE.PlaneGeometry;
    if (Math.abs((oldGeo.parameters?.width ?? nextW) - nextW) > 0.02) {
      this.lvBadgeMesh.geometry = new THREE.PlaneGeometry(nextW, lvH);
      oldGeo.dispose();
    }
  }

  public setQuestIconVisible(visible: boolean): void {
    const next = Boolean(visible);
    if (this.showQuestIcon === next) return;
    this.showQuestIcon = next;
    this.refreshLvBadgeTexture();
  }

  public setPlayerLevelForNameplate(playerLevel: number): void {
    if (this.isBoss) return;
    const nextColor = getMonsterNameColorByLevelDiff(this.level, playerLevel);
    if (nextColor === this.currentNameColorHex) return;
    this.currentNameColorHex = nextColor;
    this.refreshLvBadgeTexture();
  }

  private updateOverheadBars(playerPos: THREE.Vector3, cameraPos: THREE.Vector3, hpDisplayRange: number): void {
    const distToPlayer = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
    const sameFloor = !this.isPharaohFloorBounded || Math.abs(playerPos.y - this.position.y) <= 5.8;
    const isIceBossName = this.kind === 'lv90_ice_titan_boss' || this.kind === 'lv100_summit_raid_boss';
    const nameRange = isIceBossName
      ? 68
      : this.isBoss
        ? Math.max(32, hpDisplayRange + 14)
        : Math.max(22, hpDisplayRange + 6);
    const showName = sameFloor && distToPlayer <= nameRange;
    const showHpBar =
      showName &&
      (this.isBoss || this.isLocked || this.hp < this.maxHp) &&
      (this.isBoss ? distToPlayer <= nameRange : distToPlayer <= Math.max(18, hpDisplayRange));

    this.hpBarGroup.visible = showName;
    if (showName) {
      this.hpBarBg.visible = showHpBar;
      this.hpBarFill.visible = showHpBar;
      if (showHpBar) {
        const ratio = THREE.MathUtils.clamp(this.hp / this.maxHp, 0.01, 1);
        const fillWidth = (this.isBoss ? 2.55 : 1.08) - 0.06;
        this.hpBarFill.scale.x = ratio;
        this.hpBarFill.position.x = -(1 - ratio) * (fillWidth * 0.5);
      }
      this.hpBarGroup.lookAt(cameraPos);
      const distToCam = Math.hypot(
        cameraPos.x - this.position.x,
        cameraPos.y - (this.position.y + this.stats.hpBarHeight),
        cameraPos.z - this.position.z,
      );
      const scaleMult = THREE.MathUtils.clamp(
        distToCam / 10.5,
        this.isBoss ? 0.72 : 0.72,
        this.isBoss ? 2.75 : 3.0,
      );
      this.hpBarGroup.scale.setScalar(scaleMult);
      this.hpBarGroup.position.y =
        this.stats.hpBarHeight + Math.max(0, scaleMult - 1) * (this.isBoss ? 0.52 : 0.30);
    }
    this.targetLockRing.visible = this.isLocked && sameFloor;
    if (this.targetLockRing.visible) {
      this.targetLockRing.rotation.z = this.animTime * 1.6;
      const pulse = 1 + Math.sin(this.animTime * 5.2) * 0.05;
      this.targetLockRing.scale.setScalar(pulse);
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    colliders: WorldCollider[],
    onMonsterAttackHit: (ev: MonsterAttackEvent) => void,
    getSurfaceHeight: (x: number, z: number, currentFootY?: number) => number = (x, z) => groundHeightAt(x, z),
    playerAlive = true,
    hpDisplayRange = 6.0,
    playableRadius = PLAYABLE_RADIUS,
    portals: ReadonlyArray<{ x: number; z: number }> = [],
  ): void {
    this.animTime += dt;
    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    }
    const isPharaohBoss = this.kind === 'lv60_pharaoh_boss';
    const isDungeonMiniBoss = this.kind === 'lv65_dungeon_miniboss';
    const isDungeonFinalBoss = this.kind === 'lv70_dungeon_finalboss';
    const isIceBoss = this.kind === 'lv90_ice_titan_boss';
    const isSummitBoss = this.kind === 'lv100_summit_raid_boss';
    if (isPharaohBoss || isDungeonMiniBoss || isDungeonFinalBoss || isIceBoss || isSummitBoss) {
      if (this.bossSkill1Cd > 0) this.bossSkill1Cd = Math.max(0, this.bossSkill1Cd - dt);
      if (this.bossSkill2Cd > 0) this.bossSkill2Cd = Math.max(0, this.bossSkill2Cd - dt);
      if ((isDungeonFinalBoss || isIceBoss || isSummitBoss) && this.bossSkill3Cd > 0) {
        this.bossSkill3Cd = Math.max(0, this.bossSkill3Cd - dt);
      }
    }

    this.updateHitFlash(dt);

    this.knockbackVel.set(0, 0, 0);

    if (this.state === 'dead') {
      this.updateDeadPose(dt, getSurfaceHeight);
      if (this.autoRespawn && this.stateTimer >= this.customRespawnSec) {
        this.forceRespawn(
          this.homePos.x,
          this.homePos.z,
          getSurfaceHeight(this.homePos.x, this.homePos.z, this.homePos.y),
        );
      }
      return;
    }

    _toPlayer.copy(playerPos).sub(this.position);
    const distToPlayer = Math.hypot(_toPlayer.x, _toPlayer.z);
    const sameFloor = !this.isPharaohFloorBounded || Math.abs(_toPlayer.y) <= 5.8;
    const distFromHome = Math.hypot(this.position.x - this.homePos.x, this.position.z - this.homePos.z);

    this.updateOverheadBars(playerPos, cameraPos, hpDisplayRange);

    let moveSpeed = 0;
    let desiredYaw = this.yaw;

    const playerProtected =
      !playerAlive ||
      !sameFloor ||
      isPointInsidePortalSafeZone(playerPos.x, playerPos.z, portals, PORTAL_SAFE_ZONE_RADIUS);

    const isRanged = this.stats.combatStyle === 'ranged';
    const isWaveSkillActive =
      this.activeBossSkill === 'energy_wave' ||
      this.activeBossSkill === 'mini_blood_wave' ||
      this.activeBossSkill === 'lord_crimson_wave' ||
      this.activeBossSkill === 'ice_boulder_roll' ||
      this.activeBossSkill === 'summit_ice_wave_slash';
    const isSlamSkillActive =
      this.activeBossSkill === 'aoe_slam' ||
      this.activeBossSkill === 'mini_quake_slam' ||
      this.activeBossSkill === 'lord_hellfire_slam' ||
      this.activeBossSkill === 'ice_spike_barrage' ||
      this.activeBossSkill === 'summit_jump_plunge';
    const isCrossSkillActive =
      this.activeBossSkill === 'lord_cataclysm_cross' ||
      this.activeBossSkill === 'ice_cross_beam';
    const isSummitRainActive = this.activeBossSkill === 'summit_divine_sword_rain';

    const windupDur =
      this.activeBossSkill === 'summit_jump_plunge'
        ? SUMMIT_BOSS_SKILL_CFG.plunge.windupSec
        : this.activeBossSkill === 'summit_ice_wave_slash'
          ? SUMMIT_BOSS_SKILL_CFG.waveSlash.windupSec
          : this.activeBossSkill === 'summit_divine_sword_rain'
            ? SUMMIT_BOSS_SKILL_CFG.swordRain.windupSec
            : this.activeBossSkill === 'ice_spike_barrage'
              ? ICE_BOSS_SKILL_CFG.spikes.windupSec
              : this.activeBossSkill === 'ice_boulder_roll'
                ? ICE_BOSS_SKILL_CFG.boulder.windupSec
                : this.activeBossSkill === 'ice_cross_beam'
                  ? ICE_BOSS_SKILL_CFG.cross.windupSec
                  : this.activeBossSkill === 'aoe_slam'
                    ? PHARAOH_BOSS_CONFIG.skills.aoeSlam.windupSec
                    : this.activeBossSkill === 'energy_wave'
                      ? PHARAOH_BOSS_CONFIG.skills.energyWave.windupSec
                      : this.activeBossSkill === 'mini_quake_slam'
                        ? DUNGEON_BOSS_SKILL_CFG.mini.slam.windupSec
                        : this.activeBossSkill === 'mini_blood_wave'
                          ? DUNGEON_BOSS_SKILL_CFG.mini.wave.windupSec
                          : this.activeBossSkill === 'lord_hellfire_slam'
                            ? DUNGEON_BOSS_SKILL_CFG.lord.slam.windupSec
                            : this.activeBossSkill === 'lord_crimson_wave'
                              ? DUNGEON_BOSS_SKILL_CFG.lord.wave.windupSec
                              : this.activeBossSkill === 'lord_cataclysm_cross'
                                ? DUNGEON_BOSS_SKILL_CFG.lord.cross.windupSec
                                : this.isBoss
                                  ? this.bossSlamMode
                                    ? 0.72
                                    : 0.56
                                  : 0.46;
    const attackDur =
      this.activeBossSkill === 'summit_jump_plunge'
        ? SUMMIT_BOSS_SKILL_CFG.plunge.attackSec
        : this.activeBossSkill === 'summit_ice_wave_slash'
          ? SUMMIT_BOSS_SKILL_CFG.waveSlash.attackSec
          : this.activeBossSkill === 'summit_divine_sword_rain'
            ? SUMMIT_BOSS_SKILL_CFG.swordRain.attackSec
            : this.activeBossSkill === 'ice_spike_barrage'
              ? ICE_BOSS_SKILL_CFG.spikes.attackSec
              : this.activeBossSkill === 'ice_boulder_roll'
                ? ICE_BOSS_SKILL_CFG.boulder.attackSec
                : this.activeBossSkill === 'ice_cross_beam'
                  ? ICE_BOSS_SKILL_CFG.cross.attackSec
                  : this.activeBossSkill === 'aoe_slam'
                    ? PHARAOH_BOSS_CONFIG.skills.aoeSlam.attackSec
                    : this.activeBossSkill === 'energy_wave'
                      ? PHARAOH_BOSS_CONFIG.skills.energyWave.attackSec
                      : this.activeBossSkill === 'mini_quake_slam'
                        ? DUNGEON_BOSS_SKILL_CFG.mini.slam.attackSec
                        : this.activeBossSkill === 'mini_blood_wave'
                          ? DUNGEON_BOSS_SKILL_CFG.mini.wave.attackSec
                          : this.activeBossSkill === 'lord_hellfire_slam'
                            ? DUNGEON_BOSS_SKILL_CFG.lord.slam.attackSec
                            : this.activeBossSkill === 'lord_crimson_wave'
                              ? DUNGEON_BOSS_SKILL_CFG.lord.wave.attackSec
                              : this.activeBossSkill === 'lord_cataclysm_cross'
                                ? DUNGEON_BOSS_SKILL_CFG.lord.cross.attackSec
                                : this.isBoss
                                  ? 0.64
                                  : 0.52;

    if (playerProtected && (this.state === 'chase' || this.state === 'windup' || this.state === 'attack' || this.provokedByPlayer)) {
      this.state = 'patrol';
      this.stateTimer = 0;
      this.provokedByPlayer = false;
      this.attackHitFired = true;
      this.activeBossSkill = 'none';
      this.bossSlamMode = false;
      this.hideAttackVfx();
    }

    if (this.state === 'hitstun') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state =
          !playerProtected && (this.provokedByPlayer || (distToPlayer < this.stats.aggroRange + 2 && distFromHome < this.stats.leashRange))
            ? 'chase'
            : 'patrol';
      }
    } else if (this.state === 'windup') {
      this.stateTimer += dt;
      if (isWaveSkillActive || isCrossSkillActive) {
        // Lock beam/cross direction partway through windup so player has clear dodge timing
        const lockFrac = isCrossSkillActive ? 0.35 : 0.42;
        if (this.stateTimer < windupDur * lockFrac) {
          this.lockedSkillYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
        }
        desiredYaw = this.lockedSkillYaw;
      } else {
        desiredYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      }
      if (this.stateTimer >= windupDur) {
        this.state = 'attack';
        this.stateTimer = 0;
        this.attackHitFired = false;
        this.attackCount++;
        const isBipedArmed =
          this.stats.archetype === 'biped_warrior' ||
          this.stats.archetype === 'biped_colossus' ||
          this.stats.archetype === 'biped_shaman';
        if (this.kind === 'lv70_dungeon_finalboss') {
          this.reaperComboBeat = ((this.attackCount - 1) % 3) as 0 | 1 | 2;
          const isHeavyBeat = this.reaperComboBeat === 2;
          this.attackStyleNum = isHeavyBeat ? 2 : 0;
          this.attackSwingHand = this.reaperComboBeat === 1 ? 'left' : 'right';
          this.reaperBossHandle?.triggerSlashVfx(
            this.activeBossSkill === 'lord_hellfire_slam' || this.activeBossSkill === 'lord_cataclysm_cross'
              ? 2
              : this.reaperComboBeat,
          );
        } else if (this.activeBossSkill === 'none') {
          if (isBipedArmed && this.attackCount % 3 === 2) {
            this.attackStyleNum = 1; // 360° spinning whirlwind sword slash
            this.attackSwingHand = 'right';
          } else {
            this.attackStyleNum = this.bossSlamMode ? 2 : 0;
            this.attackSwingHand = this.attackCount % 2 === 0 ? 'right' : 'left';
          }
        } else if (isWaveSkillActive) {
          this.attackStyleNum = 3;
          this.attackSwingHand = 'right';
        } else {
          this.attackStyleNum = 2;
          this.attackSwingHand = 'right';
        }
      }
    } else if (this.state === 'attack') {
      this.stateTimer += dt;
      desiredYaw =
        isWaveSkillActive || isCrossSkillActive
          ? this.lockedSkillYaw
          : Math.atan2(_toPlayer.x, _toPlayer.z);
      if (this.activeBossSkill === 'summit_jump_plunge' && this.stateTimer < 0.22) {
        // Plunge swiftly across the air right into the telegraphed impact circle
        const dx = this.lockedIceSpikeTarget.x - this.position.x;
        const dz = this.lockedIceSpikeTarget.z - this.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.35) {
          desiredYaw = Math.atan2(dx, dz);
          moveSpeed = Math.min(28, d / Math.max(0.05, 0.21 - this.stateTimer));
        }
      } else if (
        !isRanged &&
        this.activeBossSkill === 'none' &&
        this.stateTimer < 0.24 &&
        distToPlayer > this.stats.bodyRadius + 0.85
      ) {
        moveSpeed = this.isBoss ? 4.4 : 3.0;
      }
      const hitTriggerTime =
        this.activeBossSkill === 'summit_jump_plunge' ||
        this.activeBossSkill === 'summit_ice_wave_slash' ||
        this.activeBossSkill === 'summit_divine_sword_rain'
          ? 0.19
          : isWaveSkillActive || isSlamSkillActive || isCrossSkillActive || isSummitRainActive
            ? 0.08
            : Math.max(0.18, attackDur * 0.28);
      if (this.stateTimer >= hitTriggerTime && !this.attackHitFired) {
        this.attackHitFired = true;
        if (this.activeBossSkill === 'summit_jump_plunge') {
          onMonsterAttackHit({
            origin: this.position.clone(),
            targetPos: this.lockedIceSpikeTarget.clone(),
            atk: this.atk,
            level: this.level,
            attackMult: SUMMIT_BOSS_SKILL_CFG.plunge.damageMult,
            isBoss: true,
            isBossSlam: true,
            isRanged: false,
            aoeRadius: SUMMIT_BOSS_SKILL_CFG.plunge.radius,
            vfxColorHex: SUMMIT_BOSS_SKILL_CFG.plunge.colorHex,
            monsterKind: this.stats.kind,
            summitSkill: 'summit_jump_plunge',
          });
        } else if (this.activeBossSkill === 'summit_ice_wave_slash') {
          onMonsterAttackHit({
            origin: this.position.clone(),
            atk: this.atk,
            level: this.level,
            attackMult: SUMMIT_BOSS_SKILL_CFG.waveSlash.damageMult,
            isBoss: true,
            isBossSlam: false,
            isBossWave: true,
            waveYaw: this.lockedSkillYaw,
            aoeRadius: SUMMIT_BOSS_SKILL_CFG.waveSlash.width * 0.5,
            boulderRange: SUMMIT_BOSS_SKILL_CFG.waveSlash.range,
            projectileSpeed: SUMMIT_BOSS_SKILL_CFG.waveSlash.speed,
            isRanged: false,
            vfxColorHex: SUMMIT_BOSS_SKILL_CFG.waveSlash.colorHex,
            monsterKind: this.stats.kind,
            summitSkill: 'summit_ice_wave_slash',
          });
        } else if (this.activeBossSkill === 'summit_divine_sword_rain') {
          onMonsterAttackHit({
            origin: this.position.clone(),
            atk: this.atk,
            level: this.level,
            attackMult: SUMMIT_BOSS_SKILL_CFG.swordRain.damageMult,
            isBoss: true,
            isBossSlam: false,
            isRanged: false,
            aoeRadius: SUMMIT_BOSS_SKILL_CFG.swordRain.circleRadius,
            vfxColorHex: SUMMIT_BOSS_SKILL_CFG.swordRain.colorHex,
            monsterKind: this.stats.kind,
            summitSkill: 'summit_divine_sword_rain',
            swordRainTargets: this.summitRainWorldTargets.map((v) => v.clone()),
          });
        } else if (this.activeBossSkill === 'ice_spike_barrage') {
          this.muzzleAnchor.getWorldPosition(_muzzleWorld);
          onMonsterAttackHit({
            origin: this.position.clone(),
            targetPos: this.lockedIceSpikeTarget.clone(),
            atk: this.atk,
            level: this.level,
            attackMult: ICE_BOSS_SKILL_CFG.spikes.damageMult,
            isBoss: true,
            isBossSlam: false,
            isRanged: false,
            aoeRadius: ICE_BOSS_SKILL_CFG.spikes.radius,
            vfxColorHex: ICE_BOSS_SKILL_CFG.spikes.colorHex,
            monsterKind: this.stats.kind,
            iceSkill: 'ice_spike_barrage',
          });
        } else if (this.activeBossSkill === 'ice_boulder_roll') {
          onMonsterAttackHit({
            origin: this.position.clone(),
            atk: this.atk,
            level: this.level,
            attackMult: ICE_BOSS_SKILL_CFG.boulder.damageMult,
            isBoss: true,
            isBossSlam: false,
            isBossWave: true,
            waveYaw: this.lockedSkillYaw,
            boulderRadius: ICE_BOSS_SKILL_CFG.boulder.radius,
            boulderRange: ICE_BOSS_SKILL_CFG.boulder.range,
            isRanged: false,
            vfxColorHex: ICE_BOSS_SKILL_CFG.boulder.colorHex,
            projectileSpeed: ICE_BOSS_SKILL_CFG.boulder.speed,
            monsterKind: this.stats.kind,
            iceSkill: 'ice_boulder_roll',
          });
        } else if (this.activeBossSkill === 'ice_cross_beam') {
          onMonsterAttackHit({
            origin: this.position.clone(),
            atk: this.atk,
            level: this.level,
            attackMult: ICE_BOSS_SKILL_CFG.cross.damageMult,
            isBoss: true,
            isBossSlam: false,
            isBossWave: false,
            isBossCross: true,
            crossYaw: this.lockedSkillYaw,
            crossLength: ICE_BOSS_SKILL_CFG.cross.length,
            crossHalfWidth: ICE_BOSS_SKILL_CFG.cross.halfWidth,
            isRanged: false,
            vfxColorHex: ICE_BOSS_SKILL_CFG.cross.colorHex,
            monsterKind: this.stats.kind,
            iceSkill: 'ice_cross_beam',
          });
        } else if (isWaveSkillActive) {
          const waveCfg =
            this.activeBossSkill === 'lord_crimson_wave'
              ? DUNGEON_BOSS_SKILL_CFG.lord.wave
              : this.activeBossSkill === 'mini_blood_wave'
                ? DUNGEON_BOSS_SKILL_CFG.mini.wave
                : PHARAOH_BOSS_CONFIG.skills.energyWave;
          this.muzzleAnchor.getWorldPosition(_muzzleWorld);
          // Fire wave along floor/player chest height so tall bosses never shoot over the player's head
          const waveY = this.position.y + 1.25;
          _muzzleWorld.y = waveY;
          _targetWorld.set(
            _muzzleWorld.x + Math.sin(this.lockedSkillYaw) * waveCfg.range,
            waveY,
            _muzzleWorld.z + Math.cos(this.lockedSkillYaw) * waveCfg.range,
          );
          onMonsterAttackHit({
            origin: _muzzleWorld.clone(),
            targetPos: _targetWorld.clone(),
            atk: this.atk,
            level: this.level,
            attackMult: waveCfg.damageMult,
            isBoss: this.isBoss,
            isBossSlam: false,
            isBossWave: true,
            waveYaw: this.lockedSkillYaw,
            aoeRadius: waveCfg.width * 0.5,
            isRanged: true,
            vfxColorHex: waveCfg.colorHex,
            projectileSpeed: waveCfg.speed,
            monsterKind: this.stats.kind,
          });
        } else if (isSlamSkillActive) {
          const slamCfg =
            this.activeBossSkill === 'lord_hellfire_slam'
              ? DUNGEON_BOSS_SKILL_CFG.lord.slam
              : this.activeBossSkill === 'mini_quake_slam'
                ? DUNGEON_BOSS_SKILL_CFG.mini.slam
                : PHARAOH_BOSS_CONFIG.skills.aoeSlam;
          onMonsterAttackHit({
            origin: this.position.clone(),
            atk: this.atk,
            level: this.level,
            attackMult: slamCfg.damageMult,
            isBoss: this.isBoss,
            isBossSlam: true,
            isBossWave: false,
            aoeRadius: slamCfg.radius,
            isRanged: false,
            vfxColorHex: slamCfg.colorHex,
            monsterKind: this.stats.kind,
          });
        } else if (isCrossSkillActive) {
          const crossCfg = DUNGEON_BOSS_SKILL_CFG.lord.cross;
          onMonsterAttackHit({
            origin: this.position.clone(),
            atk: this.atk,
            level: this.level,
            attackMult: crossCfg.damageMult,
            isBoss: this.isBoss,
            isBossSlam: false,
            isBossWave: false,
            isBossCross: true,
            crossYaw: this.lockedSkillYaw,
            crossLength: crossCfg.length,
            crossHalfWidth: crossCfg.halfWidth,
            isRanged: false,
            vfxColorHex: crossCfg.colorHex,
            monsterKind: this.stats.kind,
          });
        } else {
          const reach = (this.bossSlamMode ? this.stats.hitReach + 1.3 : this.stats.hitReach) + (this.isBoss ? 0.6 : 0.25);
          const yTolerance = Math.max(4.0, this.stats.targetHeight * 0.55);
          if (!playerProtected && distToPlayer <= reach && Math.abs(playerPos.y - this.position.y) <= yTolerance) {
            if (isRanged) {
              this.muzzleAnchor.getWorldPosition(_muzzleWorld);
              _targetWorld.set(playerPos.x, playerPos.y + 1.2, playerPos.z);
              onMonsterAttackHit({
                origin: _muzzleWorld.clone(),
                targetPos: _targetWorld.clone(),
                atk: this.atk,
                level: this.level,
                attackMult: this.bossSlamMode ? 1.45 : 1.0,
                isBoss: this.isBoss,
                isBossSlam: this.bossSlamMode,
                isRanged: true,
                vfxColorHex: this.stats.attackLightHex,
                projectileSpeed: this.stats.projectileSpeed ?? 18,
              });
            } else {
              onMonsterAttackHit({
                origin: this.position.clone(),
                atk: this.atk,
                level: this.level,
                attackMult: this.bossSlamMode ? 1.5 : 1.0,
                isBoss: this.isBoss,
                isBossSlam: this.bossSlamMode,
                isRanged: false,
                vfxColorHex: this.stats.attackLightHex,
              });
            }
          }
        }
      }
      if (this.stateTimer >= attackDur) {
        this.activeBossSkill = 'none';
        this.bossSlamMode = false;
        this.state = !playerProtected && (this.provokedByPlayer || distFromHome < this.stats.leashRange) ? 'chase' : 'patrol';
        this.stateTimer = 0;
        this.attackCooldown = isIceBoss || isSummitBoss ? 1.45 : isDungeonFinalBoss ? 1.15 : this.isBoss ? 1.25 : 1.05;
      }
    } else if (!playerProtected && (this.provokedByPlayer || (distToPlayer < this.stats.aggroRange && distFromHome < this.stats.leashRange))) {
      this.state = 'chase';
      let chaseDx = _toPlayer.x;
      let chaseDz = _toPlayer.z;
      if (this.isPharaohFloorBounded) {
        const playerOnDais = playerPos.z < -28.0 && Math.abs(playerPos.x) < 7.6;
        const monsterOnDais = this.position.z < -28.0 && Math.abs(this.position.x) < 7.6;
        const monsterAtDaisStairsX = Math.abs(this.position.x) <= 3.55;
        if (playerOnDais && !monsterOnDais && !monsterAtDaisStairsX) {
          const stairEntryX = THREE.MathUtils.clamp(playerPos.x, -2.7, 2.7);
          chaseDx = stairEntryX - this.position.x;
          chaseDz = -26.8 - this.position.z;
        } else if (!playerOnDais && monsterOnDais && !monsterAtDaisStairsX && playerPos.z > -26.8) {
          const stairExitX = THREE.MathUtils.clamp(playerPos.x, -2.7, 2.7);
          chaseDx = stairExitX - this.position.x;
          chaseDz = -27.2 - this.position.z;
        }
      }
      if (this.surroundSlotAngle !== null && !this.isBoss && distToPlayer > this.stats.attackRange * 0.92) {
        const slotR = this.surroundRadius > 0 ? this.surroundRadius : Math.max(this.stats.attackRange * 0.85, 2.35);
        const slotX = playerPos.x + Math.sin(this.surroundSlotAngle) * slotR;
        const slotZ = playerPos.z + Math.cos(this.surroundSlotAngle) * slotR;
        chaseDx = slotX - this.position.x;
        chaseDz = slotZ - this.position.z;
      }
      const rawChaseYaw = Math.atan2(chaseDx, chaseDz);
      desiredYaw = this.computeObstacleAvoidanceYaw(rawChaseYaw, colliders, this.stats.bodyRadius + 1.9, dt);
      const stopChaseDist = isRanged
        ? this.stats.attackRange * 0.85
        : isDungeonFinalBoss || isSummitBoss
          ? 5.4
          : this.isBoss
            ? 3.3
            : 1.75;
      if (this.holdingRange && distToPlayer > stopChaseDist + 0.45) {
        this.holdingRange = false;
      } else if (!this.holdingRange && distToPlayer <= stopChaseDist) {
        this.holdingRange = true;
      }

      // Lv.105 Wingless Aura Knight God Boss — 3-beat dodgeable skill cadence:
      // Beat 1: Leap & dual-sword plunge -> Beat 2: Crescent ice-wave cleave -> Beat 3: Summon falling swordaura blades!
      if (isSummitBoss && this.attackCooldown <= 0 && distToPlayer <= this.stats.attackRange + 8.5) {
        const beat = this.iceBossComboStep % 3;
        this.iceBossComboStep = (this.iceBossComboStep + 1) % 3;
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.lockedSkillYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
        if (beat === 0) {
          this.activeBossSkill = 'summit_jump_plunge';
          this.bossSlamMode = true;
          const jumpDist = Math.min(8.5, Math.max(2.0, distToPlayer));
          const jx = this.position.x + Math.sin(this.lockedSkillYaw) * jumpDist;
          const jz = this.position.z + Math.cos(this.lockedSkillYaw) * jumpDist;
          this.lockedIceSpikeTarget.set(jx, getSurfaceHeight(jx, jz, this.position.y), jz);
        } else if (beat === 1) {
          this.activeBossSkill = 'summit_ice_wave_slash';
          this.bossSlamMode = false;
        } else {
          this.activeBossSkill = 'summit_divine_sword_rain';
          this.bossSlamMode = true;
          const targets: THREE.Vector3[] = [];
          const count = SUMMIT_BOSS_SKILL_CFG.swordRain.count;
          const basePx = playerPos.x;
          const basePz = playerPos.z;
          targets.push(new THREE.Vector3(basePx, getSurfaceHeight(basePx, basePz, this.position.y), basePz));
          for (let s = 1; s < count * 5 && targets.length < count; s++) {
            const ang = s * 2.39996 + this.lockedSkillYaw + (Math.random() - 0.5) * 0.45;
            const rad = 6.2 + (s % 3) * 3.8 + Math.random() * 2.5;
            const cx = basePx + Math.cos(ang) * rad;
            const cz = basePz + Math.sin(ang) * rad;
            if (Math.hypot(cx - this.homePos.x, cz - this.homePos.z) > 25) continue;
            const tooClose = targets.some((t) => Math.hypot(t.x - cx, t.z - cz) < 6.1);
            if (tooClose) continue;
            targets.push(new THREE.Vector3(cx, getSurfaceHeight(cx, cz, this.position.y), cz));
          }
          this.summitRainWorldTargets = targets;
        }
      } else if (isIceBoss && this.attackCooldown <= 0 && distToPlayer <= this.stats.attackRange + 6.0) {
        const beat = this.iceBossComboStep % 3;
        this.iceBossComboStep = (this.iceBossComboStep + 1) % 3;
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.lockedSkillYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
        if (beat === 0) {
          this.activeBossSkill = 'ice_spike_barrage';
          this.bossSlamMode = false;
          this.lockedIceSpikeTarget.set(playerPos.x, this.position.y, playerPos.z);
        } else if (beat === 1) {
          this.activeBossSkill = 'ice_boulder_roll';
          this.bossSlamMode = false;
        } else {
          this.activeBossSkill = 'ice_cross_beam';
          this.bossSlamMode = true;
        }
      } else if (
        isDungeonFinalBoss &&
        this.attackCooldown <= 0 &&
        this.bossSkill3Cd <= 0 &&
        distToPlayer <= DUNGEON_BOSS_SKILL_CFG.lord.cross.length * 0.85
      ) {
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.activeBossSkill = 'lord_cataclysm_cross';
        this.bossSlamMode = true;
        this.bossSkill3Cd = DUNGEON_BOSS_SKILL_CFG.lord.cross.cooldownSec;
        this.lockedSkillYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      } else if (
        isDungeonFinalBoss &&
        this.attackCooldown <= 0 &&
        this.bossSkill2Cd <= 0 &&
        distToPlayer >= 4.2 &&
        distToPlayer <= DUNGEON_BOSS_SKILL_CFG.lord.wave.range * 0.92
      ) {
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.activeBossSkill = 'lord_crimson_wave';
        this.bossSlamMode = false;
        this.bossSkill2Cd = DUNGEON_BOSS_SKILL_CFG.lord.wave.cooldownSec;
        this.lockedSkillYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      } else if (
        isDungeonFinalBoss &&
        this.attackCooldown <= 0 &&
        this.bossSkill1Cd <= 0 &&
        distToPlayer <= DUNGEON_BOSS_SKILL_CFG.lord.slam.radius * 0.94
      ) {
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.activeBossSkill = 'lord_hellfire_slam';
        this.bossSlamMode = true;
        this.bossSkill1Cd = DUNGEON_BOSS_SKILL_CFG.lord.slam.cooldownSec;
      } else if (
        isDungeonMiniBoss &&
        this.attackCooldown <= 0 &&
        this.bossSkill2Cd <= 0 &&
        distToPlayer >= 3.2 &&
        distToPlayer <= DUNGEON_BOSS_SKILL_CFG.mini.wave.range * 0.9
      ) {
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.activeBossSkill = 'mini_blood_wave';
        this.bossSlamMode = false;
        this.bossSkill2Cd = DUNGEON_BOSS_SKILL_CFG.mini.wave.cooldownSec;
        this.lockedSkillYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      } else if (
        isDungeonMiniBoss &&
        this.attackCooldown <= 0 &&
        this.bossSkill1Cd <= 0 &&
        distToPlayer <= DUNGEON_BOSS_SKILL_CFG.mini.slam.radius * 0.92
      ) {
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.activeBossSkill = 'mini_quake_slam';
        this.bossSlamMode = true;
        this.bossSkill1Cd = DUNGEON_BOSS_SKILL_CFG.mini.slam.cooldownSec;
      } else if (
        isPharaohBoss &&
        this.attackCooldown <= 0 &&
        this.bossSkill2Cd <= 0 &&
        distToPlayer >= 3.2 &&
        distToPlayer <= PHARAOH_BOSS_CONFIG.skills.energyWave.range * 0.92
      ) {
        // Lv.60 Pharaoh Boss Skill 2 (linear Energy Wave at medium-long range)
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.activeBossSkill = 'energy_wave';
        this.bossSlamMode = false;
        this.bossSkill2Cd = PHARAOH_BOSS_CONFIG.skills.energyWave.cooldownSec;
        this.lockedSkillYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      } else if (
        isPharaohBoss &&
        this.attackCooldown <= 0 &&
        this.bossSkill1Cd <= 0 &&
        distToPlayer <= PHARAOH_BOSS_CONFIG.skills.aoeSlam.radius * 0.92
      ) {
        // Lv.60 Pharaoh Boss Skill 1 (AoE Ground Slam)
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.activeBossSkill = 'aoe_slam';
        this.bossSlamMode = true;
        this.bossSkill1Cd = PHARAOH_BOSS_CONFIG.skills.aoeSlam.cooldownSec;
      } else if (distToPlayer <= this.stats.attackRange && this.attackCooldown <= 0 && (this.isBoss || this.attackTokenAllowed)) {
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.activeBossSkill = 'none';
        this.bossSlamMode = this.isBoss && this.attackCount % 3 === 2;
      } else if (!this.holdingRange) {
        moveSpeed = this.stats.moveSpeed;
      } else if (distToPlayer <= this.stats.attackRange && !this.isBoss && !this.attackTokenAllowed) {
        desiredYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      }
    } else {
      this.state = 'patrol';
      this.holdingRange = false;
      this.activeBossSkill = 'none';
      if (this.patrolPauseTimer > 0) {
        this.patrolPauseTimer = Math.max(0, this.patrolPauseTimer - dt);
        desiredYaw = this.patrolAngle;
        moveSpeed = 0;
      } else {
        if (!this.hasPatrolWaypoint) {
          this.pickNextPatrolWaypoint(colliders, portals, playableRadius);
          this.patrolWalkBudget = 4.0 + Math.random() * 2.8;
        }
        this.patrolWalkBudget -= dt;
        const wx = this.patrolWaypoint.x - this.position.x;
        const wz = this.patrolWaypoint.z - this.position.z;
        const wpDist = Math.hypot(wx, wz);
        if (wpDist < 0.58 || this.patrolWalkBudget <= 0) {
          this.hasPatrolWaypoint = false;
          this.patrolPauseTimer = 1.6 + Math.random() * 2.3;
          this.patrolAngle = this.yaw + (Math.random() - 0.5) * 0.55;
          desiredYaw = this.patrolAngle;
          moveSpeed = 0;
        } else {
          const rawYaw = Math.atan2(wx, wz);
          desiredYaw = this.computeObstacleAvoidanceYaw(rawYaw, colliders, this.stats.bodyRadius + 1.65, dt);
          const yawErr = Math.abs(shortestAngleDiff(this.yaw, desiredYaw));
          const alignScale = THREE.MathUtils.clamp(Math.cos(yawErr * 0.85), 0.16, 1.0);
          const basePatrolSpeed = this.isBoss ? 1.55 : 1.32;
          moveSpeed = basePatrolSpeed * alignScale;
        }
      }
    }

    const isPatrolling = this.state === 'patrol';
    if (isPatrolling) {
      this.patrolMoveSpeed = THREE.MathUtils.damp(this.patrolMoveSpeed, moveSpeed, 6.8, dt);
      moveSpeed = this.patrolMoveSpeed;
    } else {
      this.patrolMoveSpeed = moveSpeed;
      this.patrolBlockedTime = 0;
    }

    const prevPosX = this.position.x;
    const prevPosZ = this.position.z;
    const yawRate =
      this.activeBossSkill === 'energy_wave' ||
      this.activeBossSkill === 'mini_blood_wave' ||
      this.activeBossSkill === 'lord_crimson_wave' ||
      this.activeBossSkill === 'lord_cataclysm_cross' ||
      this.activeBossSkill === 'summit_ice_wave_slash'
        ? 11.5
        : isPatrolling
          ? 4.2
          : 8.5;
    this.yaw += shortestAngleDiff(this.yaw, desiredYaw) * Math.min(1, dt * yawRate);
    if (this.slowTimer > 0) {
      this.slowTimer = Math.max(0, this.slowTimer - dt);
      if (this.slowTimer <= 0) {
        this.slowFactor = 1;
      } else {
        moveSpeed *= this.slowFactor;
      }
    }
    const moveStepX = moveSpeed > 0.05 ? Math.sin(this.yaw) * moveSpeed : 0;
    const moveStepZ = moveSpeed > 0.05 ? Math.cos(this.yaw) * moveSpeed : 0;
    if (moveSpeed > 0.05) {
      this.position.x += moveStepX * dt;
      this.position.z += moveStepZ * dt;
    }

    let patrolDeflected = this.resolveColliderCollisions(colliders, 3, moveStepX, moveStepZ, dt);
    const mRadius = this.stats.bodyRadius;

    // Monsters hold their ground and never get pushed back by player attacks or close proximity

    // Keep monsters safely outside every warp portal perimeter
    for (let i = 0; i < portals.length; i++) {
      const pr = portals[i];
      const kx = this.position.x - pr.x;
      const kz = this.position.z - pr.z;
      const kDist = Math.hypot(kx, kz);
      const minPortalDist = MONSTER_PORTAL_KEEP_OUT_RADIUS + mRadius;
      if (kDist < minPortalDist) {
        if (kDist > 0.001) {
          this.position.x = pr.x + (kx / kDist) * minPortalDist;
          this.position.z = pr.z + (kz / kDist) * minPortalDist;
        } else {
          this.position.x = this.homePos.x;
          this.position.z = this.homePos.z;
        }
        patrolDeflected = true;
      }
    }

    if (this.isPharaohFloorBounded) {
      if (this.clampToPharaohFloorBounds()) {
        patrolDeflected = true;
      }
    } else if (this.isDemonDungeonBounded) {
      if (this.clampToDemonDungeonBounds()) {
        patrolDeflected = true;
      }
    } else {
      const rDist = Math.hypot(this.position.x, this.position.z);
      const maxR = Math.max(18, playableRadius - 3.5);
      if (rDist > maxR) {
        const s = maxR / rDist;
        this.position.x *= s;
        this.position.z *= s;
        patrolDeflected = true;
      }
    }

    if (this.resolveColliderCollisions(colliders, 2)) {
      patrolDeflected = true;
    }

    if (isPatrolling) {
      const actualMoved = Math.hypot(this.position.x - prevPosX, this.position.z - prevPosZ);
      if (moveSpeed > 0.35 && actualMoved < moveSpeed * dt * 0.25) {
        this.patrolBlockedTime += dt;
      } else {
        this.patrolBlockedTime = Math.max(0, this.patrolBlockedTime - dt * 2.5);
      }
      if (patrolDeflected || this.patrolBlockedTime > 0.36) {
        this.patrolBlockedTime = 0;
        this.patrolPauseTimer = 0.75 + Math.random() * 0.65;
        this.pickNextPatrolWaypoint(colliders, portals, playableRadius, this.yaw);
      }
    }

    const targetGroundY = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
    this.position.y = THREE.MathUtils.damp(this.position.y, targetGroundY, targetGroundY > this.position.y ? 20 : 15, dt);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    this.smoothedSpeed = THREE.MathUtils.damp(this.smoothedSpeed, moveSpeed, 7.2, dt);
    this.applyMotionAndAttackVfx(dt, this.smoothedSpeed, windupDur, attackDur);
  }

  private applyMotionAndAttackVfx(
    dt: number,
    moveSpeed: number,
    windupDur: number,
    attackDur: number,
  ): void {
    const isWindup = this.state === 'windup';
    const isAttack = this.state === 'attack';
    const isHitstun = this.state === 'hitstun';
    const isRanged = this.stats.combatStyle === 'ranged';
    const arch = this.stats.archetype;

    const targetWalkAmp =
      isWindup || isAttack || isHitstun
        ? 0
        : THREE.MathUtils.clamp(moveSpeed / Math.max(2.0, this.stats.moveSpeed), 0, 1);
    this.walkAmp = THREE.MathUtils.damp(this.walkAmp, targetWalkAmp, 7.5, dt);

    if (this.walkAmp > 0.02) {
      // Stride cadence scales proportionally with ground speed for grounded footwork
      const strideRate = (this.isBoss ? 2.1 : 2.8) + moveSpeed * (this.isBoss ? 1.15 : 1.48);
      this.gaitPhase += dt * strideRate;
    }

    // Smooth AnimationMixer crossFade transitions with walk/idle hysteresis so clips never flicker
    if (this.mixer) {
      if (this.clipWalkActive) {
        if (moveSpeed < 0.16 || isWindup || isAttack || isHitstun) {
          this.clipWalkActive = false;
        }
      } else if (!isWindup && !isAttack && !isHitstun && moveSpeed > 0.34) {
        this.clipWalkActive = true;
      }
      const desiredClip: MonsterAnimClipState = isHitstun
        ? 'hit'
        : isWindup || isAttack
          ? 'attack'
          : this.clipWalkActive
            ? 'walk'
            : 'idle';
      this.crossFadeToClip(desiredClip, isHitstun ? 0.08 : isAttack ? 0.1 : 0.22);
      this.mixer.update(dt);
    }

    const isAnimatedByClip = Boolean(this.mixer && this.activeClipState);
    const motionMult = isAnimatedByClip ? 0.22 : this.isPharaohFloorBounded ? 1.35 : 1.0;

    // Gentle body motion (leg & arm articulation runs smoothly in vertex shader or mixer + procedural supplement)
    const smoothLift = 0.5 - 0.5 * Math.cos(this.gaitPhase * 2);
    const breath = Math.sin(this.animTime * 2.1);

    let targetHoverY = this.stats.hoverHeight;
    let groundPosX = 0;
    let groundPosY = 0;
    let groundPosZ = 0;
    let groundRotX = 0;
    let groundRotY = 0;
    let groundRotZ = 0;
    let centerRotX = 0;
    let centerRotY = 0;
    let centerRotZ = 0;

    if (!isWindup && !isAttack && !isHitstun) {
      if (arch === 'flyer') {
        targetHoverY += Math.sin(this.animTime * (5.2 + this.walkAmp * 2.8)) * 0.13 * motionMult;
        centerRotX = (0.06 + this.walkAmp * 0.14) * motionMult;
        centerRotZ = Math.sin(this.animTime * 1.9) * 0.05 * motionMult;
      } else if (arch === 'flyer_spirit') {
        targetHoverY += Math.sin(this.animTime * 2.6) * 0.14 * motionMult;
        centerRotX = (0.04 + this.walkAmp * 0.11) * motionMult;
        centerRotZ = Math.cos(this.animTime * 1.4) * 0.04 * motionMult;
      } else if (arch === 'serpent' || arch === 'worm_boss') {
        targetHoverY += smoothLift * 0.02 * this.walkAmp * motionMult;
        centerRotX = (0.025 * this.walkAmp + breath * 0.018) * motionMult;
      } else if (arch === 'arachnid') {
        targetHoverY += smoothLift * 0.015 * this.walkAmp * motionMult;
        centerRotX = 0.025 * this.walkAmp * motionMult;
      } else {
        // Breathing idle & natural swaying stride so models never look stiff
        const bounceScale = arch === 'quadruped_agile' || arch === 'quadruped_boss' ? 0.036 : 0.028;
        targetHoverY += (smoothLift * bounceScale * this.walkAmp + breath * 0.016 * (1 - this.walkAmp)) * motionMult;
        centerRotX = (0.045 * this.walkAmp + breath * 0.024 * (1 - this.walkAmp)) * motionMult;
        centerRotZ = Math.sin(this.gaitPhase) * 0.045 * this.walkAmp * motionMult;
        centerRotY =
          (Math.cos(this.gaitPhase) * 0.042 * this.walkAmp + Math.sin(this.animTime * 1.15) * 0.028 * (1 - this.walkAmp)) *
          motionMult;
      }
    }

    // Combat Windup / Attack / Hitstun Poses + VFX
    let swipeOpacity = 0;
    let swipeProgress = 0;
    let windupOpacity = 0;
    let windupScale = 1;
    let burstOpacity = 0;
    let burstScale = 1;
    let chargeOrbVisible = false;
    let chargeOrbScale = 0.01;
    let targetWindupShader = 0;
    let targetStrikeShader = 0;
    let targetHitRecoilShader = 0;

    const isWaveCastActive =
      this.activeBossSkill === 'energy_wave' ||
      this.activeBossSkill === 'mini_blood_wave' ||
      this.activeBossSkill === 'lord_crimson_wave' ||
      this.activeBossSkill === 'ice_boulder_roll' ||
      this.activeBossSkill === 'summit_ice_wave_slash';
    const isSlamOrCrossActive =
      this.bossSlamMode ||
      this.activeBossSkill === 'aoe_slam' ||
      this.activeBossSkill === 'mini_quake_slam' ||
      this.activeBossSkill === 'lord_hellfire_slam' ||
      this.activeBossSkill === 'lord_cataclysm_cross' ||
      this.activeBossSkill === 'ice_cross_beam' ||
      this.activeBossSkill === 'summit_jump_plunge' ||
      this.activeBossSkill === 'summit_divine_sword_rain';
    const isSpinSlashActive =
      !isRanged &&
      this.activeBossSkill === 'none' &&
      !this.bossSlamMode &&
      this.attackStyleNum === 1;
    const shaderAttackStyle = isWaveCastActive ? 3 : isSlamOrCrossActive ? 2 : isSpinSlashActive ? 1 : 0;

    if (isWindup) {
      const k = THREE.MathUtils.clamp(this.stateTimer / windupDur, 0, 1);
      const easeWindup = smoothstep01(0, 0.9, k);
      targetWindupShader = easeWindup;

      const isRight = this.attackSwingHand === 'right';
      const slam = isSlamOrCrossActive;

      windupOpacity = (0.28 + 0.52 * k) * (0.85 + 0.15 * Math.sin(this.animTime * 14));
      windupScale = 1.08 - 0.16 * easeWindup;

      if (isRanged) {
        centerRotX = (arch === 'worm_boss' ? -0.14 : -0.12) * easeWindup;
        groundPosZ = -0.18 * easeWindup;
        if (arch === 'flyer_spirit') {
          targetHoverY += 0.2 * easeWindup;
        }
        chargeOrbVisible = true;
        chargeOrbScale = 0.25 + 0.85 * smoothstep01(0.05, 0.92, k);
      } else if (isSpinSlashActive) {
        // Coil hips & shoulders sideways with low stance before 360° whirlwind slash
        groundPosY = -this.stats.targetHeight * 0.05 * easeWindup;
        groundPosZ = -0.26 * easeWindup;
        groundRotY = (isRight ? -0.82 : 0.82) * easeWindup;
        centerRotX = 0.08 * easeWindup;
      } else if (arch === 'quadruped_heavy' || (arch === 'biped_colossus' && slam) || slam) {
        groundRotX = -0.14 * easeWindup;
        targetHoverY += (this.isBoss ? 0.28 : 0.16) * easeWindup;
        groundPosZ = -0.26 * easeWindup;
      } else if (arch === 'flyer') {
        targetHoverY += 0.36 * easeWindup;
        groundPosZ = -0.24 * easeWindup;
      } else if (arch === 'arachnid' || arch === 'serpent') {
        groundPosZ = -0.22 * easeWindup;
      } else {
        groundPosY = -this.stats.targetHeight * 0.045 * easeWindup;
        groundPosZ = -0.24 * easeWindup;
        groundRotY = (isRight ? -0.36 : 0.36) * easeWindup;
        centerRotY = (isRight ? -0.22 : 0.22) * easeWindup;
        centerRotZ = (isRight ? -0.05 : 0.05) * easeWindup;
      }
    } else if (isAttack) {
      const p = THREE.MathUtils.clamp(this.stateTimer / attackDur, 0, 1);
      // Fast snap forward into strike peak around p = 0.34, then graceful recovery ease-out
      const strike =
        p < 0.34
          ? smoothstep01(0, 0.34, p)
          : Math.pow(Math.max(0, 1 - (p - 0.34) / 0.66), 1.35);
      targetStrikeShader = strike;

      const isRight = this.attackSwingHand === 'right';
      const slam = isSlamOrCrossActive;

      if (isRanged) {
        const releasePulse = Math.sin(Math.min(p * 2.1, 1) * Math.PI);
        groundPosZ = 0.28 * releasePulse;

        if (p < 0.36) {
          chargeOrbVisible = true;
          chargeOrbScale = 1.25 * (1 - p / 0.36);
        }
        if (p > 0.18 && p < 0.72) {
          const bt = (p - 0.18) / 0.54;
          burstOpacity = (1 - bt) * 0.85;
          burstScale = 0.7 + bt * (this.isBoss ? 4.2 : 2.1);
        }
      } else if (isSpinSlashActive) {
        // Full 360-degree spinning sword cleave with step-in momentum and crisp follow-through
        const spinEase = smoothstep01(0.02, 0.82, p);
        const dirSign = isRight ? 1 : -1;
        groundPosZ = (this.isBoss ? 0.68 : 0.52) * Math.sin(Math.min(1, p * 1.15) * Math.PI);
        groundRotY = dirSign * (-0.82 + spinEase * Math.PI * 2.0);
        centerRotX = 0.14 * Math.sin(p * Math.PI);
        centerRotZ = dirSign * 0.08 * Math.sin(p * Math.PI);

        if (p < 0.86) {
          const localT = p / 0.86;
          swipeOpacity = Math.sin(localT * Math.PI) * 0.96;
          swipeProgress = localT;
          this.swipeArcMesh.scale.setScalar(1.22);
          this.swipeArcMesh.rotation.set(
            Math.PI * 0.5,
            dirSign * (-0.12 + localT * Math.PI * 1.85),
            0.14 * dirSign,
          );
        }
      } else {
        const lungeDist = this.isBoss ? (slam ? 0.8 : 0.68) : 0.52;
        groundPosZ = lungeDist * strike;
        centerRotX = (slam ? 0.2 : 0.14) * strike;
        groundRotY = (slam ? 0 : isRight ? 0.42 : -0.42) * strike;
        centerRotY = (slam ? 0 : isRight ? 0.26 : -0.26) * strike;
        centerRotZ = (slam ? 0 : isRight ? 0.06 : -0.06) * strike;

        if (arch === 'flyer') {
          targetHoverY -= 0.24 * strike;
        } else if (slam || arch === 'quadruped_heavy' || arch === 'biped_colossus') {
          groundRotX = 0.14 * strike;
          if (p > 0.22 && p < 0.8) {
            const bt = (p - 0.22) / 0.58;
            burstOpacity = (1 - bt) * (slam ? 0.94 : 0.68);
            burstScale = 0.75 + bt * (this.isBoss ? 5.6 : 2.8);
          }
        }

        if (p < 0.8) {
          const localT = p / 0.8;
          const arc = Math.sin(localT * Math.PI);
          swipeOpacity = arc * 0.95;
          swipeProgress = localT;

          this.swipeArcMesh.scale.setScalar(slam ? 1.12 : 1.04);
          if (slam) {
            this.swipeArcMesh.rotation.set(
              Math.PI * 0.46,
              isRight ? -0.34 : 0.34,
              isRight ? -1.18 : 1.18,
            );
          } else if (arch === 'quadruped_heavy' || arch === 'biped_colossus') {
            this.swipeArcMesh.rotation.set(
              Math.PI * 0.48,
              isRight ? -0.42 : 0.42,
              isRight ? -0.68 : 0.68,
            );
          } else if (arch === 'arachnid' || arch === 'serpent') {
            this.swipeArcMesh.rotation.set(
              Math.PI * 0.48,
              isRight ? -0.25 : 0.25,
              isRight ? -0.35 : 0.35,
            );
          } else {
            this.swipeArcMesh.rotation.set(
              Math.PI * 0.48,
              isRight ? -0.44 : 0.44,
              isRight ? -0.28 : 0.28,
            );
            if (!isRight) {
              this.swipeArcMesh.rotation.z += Math.PI;
            }
          }
        }
      }
    } else if (isHitstun) {
      targetHitRecoilShader = 1.0;
      groundPosZ = 0;
    }

    // Smoothly blend shader kinematics uniforms so transitions between walk -> windup -> strike -> walk never pop
    this.windupAnim = THREE.MathUtils.damp(this.windupAnim, targetWindupShader, 18, dt);
    this.strikeAnim = THREE.MathUtils.damp(this.strikeAnim, targetStrikeShader, 22, dt);
    this.hitRecoilAnim = THREE.MathUtils.damp(this.hitRecoilAnim, targetHitRecoilShader, 20, dt);

    if (this.animUniforms) {
      this.animUniforms.uAnimTime.value = this.animTime;
      this.animUniforms.uWalkCycle.value = this.gaitPhase;
      this.animUniforms.uWalkAmp.value = this.walkAmp;
      this.animUniforms.uWindupAmt.value = this.windupAnim;
      this.animUniforms.uStrikeAmt.value = this.strikeAnim;
      this.animUniforms.uSlamMode.value = isSlamOrCrossActive ? 1 : 0;
      this.animUniforms.uSwingSide.value = this.attackSwingHand === 'right' ? 1 : -1;
      this.animUniforms.uHitRecoil.value = this.hitRecoilAnim;
      this.animUniforms.uAttackStyle.value = shaderAttackStyle;
    }

    if (this.auraBossHandle) {
      this.auraBossHandle.updatePose({
        dt,
        animTime: this.animTime,
        gaitPhase: this.gaitPhase,
        walkAmp: this.walkAmp,
        state: this.state,
        stateTimer: this.stateTimer,
        windupDur,
        attackDur,
        activeSkill: this.activeBossSkill,
        swingSide: this.attackSwingHand === 'right' ? 1 : -1,
        hitRecoil: this.hitRecoilAnim,
      });
    }
    if (this.reaperBossHandle) {
      const effectiveBeat: 0 | 1 | 2 =
        this.state === 'windup'
          ? ((this.attackCount % 3) as 0 | 1 | 2)
          : this.reaperComboBeat;
      this.reaperBossHandle.updatePose({
        dt,
        animTime: this.animTime,
        gaitPhase: this.gaitPhase,
        walkAmp: this.walkAmp,
        state: this.state,
        stateTimer: this.stateTimer,
        windupDur,
        attackDur,
        activeSkill: this.activeBossSkill,
        comboBeat: effectiveBeat,
        hitRecoil: this.hitRecoilAnim,
      });
      // Suppress legacy flat swipeArcMesh so custom 3-hit dark scythe crescents render cleanly
      swipeOpacity = 0;
      groundRotY = 0;
    }

    if (!this.mixer && this.autoRig) {
      const rig = this.autoRig;
      const swingSide = this.attackSwingHand === 'right' ? 1 : -1;
      const walkSwing = Math.sin(this.gaitPhase) * 0.52 * this.walkAmp;
      const idleBreath = Math.sin(this.animTime * 2.2) * (1 - this.walkAmp * 0.65);
      const idleSway = Math.sin(this.animTime * 1.15) * (1 - this.walkAmp * 0.7);
      const applyRot = (obj: THREE.Object3D | undefined, rx: number, ry: number, rz: number) => {
        if (!obj) return;
        const base = rig.baseRot.get(obj);
        if (!base) return;
        obj.rotation.x = THREE.MathUtils.damp(obj.rotation.x, base.x + rx, 12, dt);
        obj.rotation.y = THREE.MathUtils.damp(obj.rotation.y, base.y + ry, 12, dt);
        obj.rotation.z = THREE.MathUtils.damp(obj.rotation.z, base.z + rz, 12, dt);
        // Lock bone scale to rest scale so arms, legs, and weapons never stretch during skills
        const bs = rig.baseScale.get(obj);
        if (bs) {
          obj.scale.copy(bs);
        }
      };
      const isWaveCast =
        this.activeBossSkill === 'energy_wave' ||
        this.activeBossSkill === 'mini_blood_wave' ||
        this.activeBossSkill === 'lord_crimson_wave' ||
        this.activeBossSkill === 'ice_boulder_roll' ||
        this.activeBossSkill === 'summit_ice_wave_slash';
      const isCrossOrSlam =
        this.bossSlamMode ||
        this.activeBossSkill === 'aoe_slam' ||
        this.activeBossSkill === 'mini_quake_slam' ||
        this.activeBossSkill === 'lord_hellfire_slam' ||
        this.activeBossSkill === 'lord_cataclysm_cross' ||
        this.activeBossSkill === 'ice_cross_beam' ||
        this.activeBossSkill === 'summit_jump_plunge' ||
        this.activeBossSkill === 'summit_divine_sword_rain';

      const isSpinPose = isSpinSlashActive;
      const attackPull = isCrossOrSlam
        ? this.windupAnim * -0.95 + this.strikeAnim * 1.12
        : isSpinPose
          ? this.windupAnim * -0.32 + this.strikeAnim * 0.2
          : isWaveCast
            ? this.windupAnim * -0.78 + this.strikeAnim * 1.02
            : this.windupAnim * -0.82 + this.strikeAnim * 1.05;
      const hipCrouchDrop = isCrossOrSlam
        ? this.windupAnim * -0.06 + this.strikeAnim * -0.03
        : isSpinPose
          ? this.windupAnim * -0.05 + this.strikeAnim * -0.025
          : this.windupAnim * -0.035;
      applyRot(
        rig.hips,
        0.07 * this.walkAmp +
          idleBreath * 0.02 +
          this.windupAnim * (isCrossOrSlam ? -0.18 : isSpinPose ? 0.1 : -0.12) +
          this.strikeAnim * (isCrossOrSlam ? 0.24 : isSpinPose ? 0.16 : 0.18) -
          this.hitRecoilAnim * 0.12,
        idleSway * 0.04 +
          this.windupAnim * (isCrossOrSlam ? 0 : isSpinPose ? -0.45 * swingSide : -0.22 * swingSide) +
          this.strikeAnim * (isCrossOrSlam ? 0 : isSpinPose ? 0.52 * swingSide : 0.30 * swingSide),
        Math.sin(this.gaitPhase) * 0.038 * this.walkAmp + idleSway * 0.02,
      );
      if (rig.hips) {
        const bp = rig.basePos.get(rig.hips);
        if (bp) {
          const bob =
            Math.abs(Math.sin(this.gaitPhase)) * 0.024 * this.walkAmp +
            idleBreath * 0.009 +
            hipCrouchDrop;
          rig.hips.position.y = THREE.MathUtils.damp(rig.hips.position.y, bp.y + bob, 12, dt);
        }
      }
      applyRot(
        rig.head,
        -0.03 * this.walkAmp + idleBreath * 0.02 + this.windupAnim * (isCrossOrSlam ? -0.12 : 0.04) + this.strikeAnim * 0.08,
        this.windupAnim * -0.12 * swingSide + this.strikeAnim * 0.15 * swingSide,
        0,
      );
      applyRot(rig.legL, walkSwing * 0.72 + this.windupAnim * (isCrossOrSlam ? -0.14 : -0.06) + this.strikeAnim * 0.10, 0, 0);
      applyRot(rig.legR, -walkSwing * 0.72 + this.windupAnim * (isCrossOrSlam ? 0.16 : 0.06) + this.strikeAnim * -0.12, 0, 0);
      applyRot(rig.kneeL, Math.max(0, -walkSwing) * 0.42 + this.windupAnim * 0.12, 0, 0);
      applyRot(rig.kneeR, Math.max(0, walkSwing) * 0.42 + this.windupAnim * 0.12, 0, 0);
      applyRot(
        rig.armL,
        -walkSwing * 0.54 +
          (isCrossOrSlam
            ? attackPull
            : isSpinPose
              ? this.windupAnim * -0.18 + this.strikeAnim * 0.15
              : isWaveCast
                ? this.windupAnim * -0.35 + this.strikeAnim * 0.25
                : swingSide < 0
                  ? attackPull
                  : this.windupAnim * -0.26 + this.strikeAnim * 0.18),
        isCrossOrSlam ? this.windupAnim * 0.16 - this.strikeAnim * 0.12 : 0,
        isCrossOrSlam
          ? -0.14 * this.windupAnim + 0.08 * this.strikeAnim
          : isSpinPose
            ? -0.52 * (this.windupAnim + this.strikeAnim)
            : -0.05 - idleBreath * 0.02,
      );
      applyRot(
        rig.forearmL,
        -0.18 * this.walkAmp +
          (isCrossOrSlam
            ? this.windupAnim * -0.28 + this.strikeAnim * 0.18
            : swingSide < 0
              ? this.windupAnim * -0.22 + this.strikeAnim * 0.24
              : -0.08),
        0,
        0,
      );
      applyRot(
        rig.armR,
        walkSwing * 0.54 +
          (isCrossOrSlam
            ? attackPull
            : isSpinPose
              ? this.windupAnim * -0.18 + this.strikeAnim * 0.16
              : isWaveCast
                ? this.windupAnim * -0.82 + this.strikeAnim * 1.05
                : swingSide > 0
                  ? attackPull
                  : this.windupAnim * -0.26 + this.strikeAnim * 0.18),
        isCrossOrSlam
          ? -this.windupAnim * 0.16 + this.strikeAnim * 0.12
          : isSpinPose
            ? -0.32 * this.windupAnim + 0.42 * this.strikeAnim
            : isWaveCast
              ? this.windupAnim * -0.18 + this.strikeAnim * 0.16
              : 0,
        isCrossOrSlam
          ? 0.14 * this.windupAnim - 0.08 * this.strikeAnim
          : isSpinPose
            ? 0.58 * (this.windupAnim + this.strikeAnim)
            : 0.05 + idleBreath * 0.02,
      );
      applyRot(
        rig.forearmR,
        -0.18 * this.walkAmp +
          (isCrossOrSlam
            ? this.windupAnim * -0.34 + this.strikeAnim * 0.22
            : isWaveCast
              ? this.windupAnim * -0.26 + this.strikeAnim * 0.34
              : swingSide > 0
                ? this.windupAnim * -0.28 + this.strikeAnim * 0.28
                : -0.08),
        isSpinPose ? this.strikeAnim * 0.16 * swingSide : 0,
        0,
      );
      // Keep weapon aligned firmly with the hand/forearm — heavy natural arc for Lv.70 Dungeon Boss without stretching
      const isFinalBoss = this.kind === 'lv70_dungeon_finalboss';
      applyRot(
        rig.weapon,
        isCrossOrSlam
          ? this.windupAnim * (isFinalBoss ? -0.44 : -0.32) + this.strikeAnim * (isFinalBoss ? 0.58 : 0.48)
          : isSpinPose
            ? this.windupAnim * -0.10 + this.strikeAnim * 0.08
            : isWaveCast
              ? this.windupAnim * -0.28 + this.strikeAnim * 0.36
              : this.windupAnim * (isFinalBoss ? -0.34 : -0.24) + this.strikeAnim * (isFinalBoss ? 0.52 : 0.42),
        isSpinPose ? this.strikeAnim * 0.25 * swingSide : this.strikeAnim * (isFinalBoss ? 0.16 : 0.10) * swingSide,
        this.windupAnim * -0.08 * swingSide + this.strikeAnim * 0.08 * swingSide,
      );
      applyRot(rig.wings, 0.06 * this.walkAmp + this.windupAnim * -0.14, Math.sin(this.animTime * (4.4 + this.walkAmp * 2.2)) * 0.28, 0);
      applyRot(rig.tail, 0.03, Math.sin(this.animTime * 2.6 + this.gaitPhase * 0.5) * 0.22, 0);
    }

    // Smoothly wrap spin-slash yaw back into [-PI, PI] when returning to idle/chase so bosses never unwind backwards
    if (!isAttack && !isWindup && Math.abs(this.groundPivot.rotation.y) > Math.PI) {
      let wrapped = (this.groundPivot.rotation.y + Math.PI) % (Math.PI * 2);
      if (wrapped < 0) wrapped += Math.PI * 2;
      this.groundPivot.rotation.y = wrapped - Math.PI;
    }

    // Apply smooth damped rigid transforms across pivots
    this.hoverPivot.position.y = THREE.MathUtils.damp(this.hoverPivot.position.y, targetHoverY, 12, dt);
    this.groundPivot.position.x = THREE.MathUtils.damp(this.groundPivot.position.x, groundPosX, 13, dt);
    this.groundPivot.position.y = THREE.MathUtils.damp(this.groundPivot.position.y, groundPosY, 13, dt);
    this.groundPivot.position.z = THREE.MathUtils.damp(this.groundPivot.position.z, groundPosZ, 15, dt);
    this.groundPivot.rotation.x = THREE.MathUtils.damp(this.groundPivot.rotation.x, groundRotX, 13, dt);
    this.groundPivot.rotation.y = THREE.MathUtils.damp(this.groundPivot.rotation.y, groundRotY, isSpinSlashActive && isAttack ? 22 : 13, dt);
    this.groundPivot.rotation.z = THREE.MathUtils.damp(this.groundPivot.rotation.z, groundRotZ, 13, dt);

    this.centerPivot.rotation.x = THREE.MathUtils.damp(this.centerPivot.rotation.x, centerRotX, 14, dt);
    this.centerPivot.rotation.y = THREE.MathUtils.damp(this.centerPivot.rotation.y, centerRotY, 13, dt);
    this.centerPivot.rotation.z = THREE.MathUtils.damp(this.centerPivot.rotation.z, centerRotZ, 13, dt);

    // Ensure group scale stays 1.0 uniformly when alive
    if (this.spawnFade < 1) {
      this.spawnFade = Math.min(1, this.spawnFade + dt * 3);
      this.group.scale.setScalar(this.spawnFade);
    }

    // Update Melee Swipe Crescent
    this.swipeMat.uniforms.uOpacity.value = swipeOpacity;
    this.swipeMat.uniforms.uProgress.value = swipeProgress;
    this.swipeMat.uniforms.uTime.value = this.animTime;
    this.swipeArcMesh.visible = swipeOpacity > 0.005;

    // Update Windup Arcane Sigil Shader
    const nextWindupOp = THREE.MathUtils.damp(this.windupRingMat.uniforms.uOpacity.value, windupOpacity, 16, dt);
    this.windupRingMat.uniforms.uOpacity.value = nextWindupOp;
    this.windupRingMat.uniforms.uTime.value = this.animTime;
    this.windupRingMesh.visible = nextWindupOp > 0.01;
    if (this.windupRingMesh.visible) {
      this.windupRingMesh.scale.setScalar(windupScale);
      this.windupRingMesh.rotation.z = this.animTime * 1.4;
    }

    // Update Attack Impact Fracture Shockwave Shader
    this.attackBurstRingMat.uniforms.uOpacity.value = burstOpacity;
    this.attackBurstRingMat.uniforms.uTime.value = this.animTime;
    this.attackBurstRingMesh.visible = burstOpacity > 0.01;
    if (this.attackBurstRingMesh.visible) {
      this.attackBurstRingMesh.scale.setScalar(burstScale);
    }

    // Update Ranged Charge Orb (volumetric plasma + soft flare sprite)
    const isAnyWaveSkill =
      this.activeBossSkill === 'energy_wave' ||
      this.activeBossSkill === 'mini_blood_wave' ||
      this.activeBossSkill === 'lord_crimson_wave' ||
      this.activeBossSkill === 'ice_boulder_roll' ||
      this.activeBossSkill === 'summit_ice_wave_slash';
    const isAnySlamSkill =
      this.activeBossSkill === 'aoe_slam' ||
      this.activeBossSkill === 'mini_quake_slam' ||
      this.activeBossSkill === 'lord_hellfire_slam' ||
      this.activeBossSkill === 'ice_spike_barrage' ||
      this.activeBossSkill === 'summit_jump_plunge';
    const isAnyCrossSkill =
      this.activeBossSkill === 'lord_cataclysm_cross' ||
      this.activeBossSkill === 'ice_cross_beam';
    const isAnySwordRainSkill = this.activeBossSkill === 'summit_divine_sword_rain';

    this.chargeOrbGroup.visible =
      chargeOrbVisible || (isAnyWaveSkill && this.activeBossSkill !== 'summit_ice_wave_slash');
    if (this.chargeOrbGroup.visible) {
      const s =
        isAnyWaveSkill
          ? isWindup
            ? 0.45 + 1.25 * smoothstep01(0, windupDur, this.stateTimer)
            : 1.55 * Math.max(0, 1 - this.stateTimer / Math.max(0.2, attackDur * 0.45))
          : chargeOrbScale;
      this.chargeOrbGroup.scale.setScalar(Math.max(0.01, s));
      this.chargeOrbMat.uniforms.uTime.value = this.animTime;
      const pulse = 0.85 + 0.2 * Math.sin(this.animTime * 22);
      this.chargeHaloMat.opacity = 0.72 * pulse;
    }

    // Update Boss Skill Floor Telegraphs (Slam Ring + Wave Lane + Cross + Summit Beat 3 Sword Rain)
    if (this.bossSlamTelegraphMesh && this.bossSlamTelegraphMat) {
      if (isWindup && isAnySlamSkill) {
        const k = THREE.MathUtils.clamp(this.stateTimer / Math.max(0.1, windupDur), 0, 1);
        this.bossSlamTelegraphMesh.visible = true;
        if (
          this.activeBossSkill === 'ice_spike_barrage' ||
          this.activeBossSkill === 'summit_jump_plunge'
        ) {
          const dx = this.lockedIceSpikeTarget.x - this.position.x;
          const dz = this.lockedIceSpikeTarget.z - this.position.z;
          const cosY = Math.cos(this.yaw);
          const sinY = Math.sin(this.yaw);
          const lx = dx * cosY - dz * sinY;
          const lz = dx * sinY + dz * cosY;
          this.bossSlamTelegraphMesh.position.set(lx, 0.14, lz);
          if (this.bossSlamBorderMesh) this.bossSlamBorderMesh.position.set(lx, 0.16, lz);
        } else {
          this.bossSlamTelegraphMesh.position.set(0, 0.09, 0);
          if (this.bossSlamBorderMesh) this.bossSlamBorderMesh.position.set(0, 0.11, 0);
        }
        this.bossSlamTelegraphMesh.scale.setScalar(1.0);
        this.bossSlamTelegraphMat.uniforms.uProgress.value = smoothstep01(0, 0.96, k);
        this.bossSlamTelegraphMat.uniforms.uTime.value = this.animTime;
        this.bossSlamTelegraphMat.uniforms.uOpacity.value = 0.72 + 0.24 * Math.sin(this.animTime * 9);
        if (this.bossSlamBorderMesh && this.bossSlamBorderMat) {
          this.bossSlamBorderMesh.visible = true;
          this.bossSlamBorderMat.opacity = 0.42 + 0.36 * k + 0.16 * Math.sin(this.animTime * 11);
        }
      } else {
        this.bossSlamTelegraphMesh.visible = false;
        this.bossSlamTelegraphMat.uniforms.uOpacity.value = 0;
        if (this.bossSlamBorderMesh && this.bossSlamBorderMat) {
          this.bossSlamBorderMesh.visible = false;
          this.bossSlamBorderMat.opacity = 0;
        }
      }
    }

    if (this.bossWaveTelegraphMesh && this.bossWaveTelegraphMat) {
      if (isWindup && isAnyWaveSkill) {
        const k = THREE.MathUtils.clamp(this.stateTimer / Math.max(0.1, windupDur), 0, 1);
        this.bossWaveTelegraphMesh.visible = true;
        this.bossWaveTelegraphMesh.rotation.y = this.lockedSkillYaw - this.yaw;
        this.bossWaveTelegraphMesh.scale.set(1.0, 1, 1.0);
        this.bossWaveTelegraphMat.uniforms.uProgress.value = smoothstep01(0, 0.92, k);
        this.bossWaveTelegraphMat.uniforms.uTime.value = this.animTime;
        this.bossWaveTelegraphMat.uniforms.uOpacity.value = 0.68 + 0.25 * Math.sin(this.animTime * 10);
      } else {
        this.bossWaveTelegraphMesh.visible = false;
        this.bossWaveTelegraphMat.uniforms.uOpacity.value = 0;
      }
    }

    if (this.bossCrossTelegraphGroup) {
      if (isWindup && isAnyCrossSkill) {
        const k = THREE.MathUtils.clamp(this.stateTimer / Math.max(0.1, windupDur), 0, 1);
        this.bossCrossTelegraphGroup.visible = true;
        this.bossCrossTelegraphGroup.rotation.y = this.lockedSkillYaw - this.yaw;
        this.bossCrossTelegraphGroup.scale.set(1.0, 1, 1.0);
        const prog = smoothstep01(0, 0.94, k);
        const op = 0.7 + 0.26 * Math.sin(this.animTime * (8 + k * 6));
        for (let i = 0; i < this.bossCrossTelegraphMats.length; i++) {
          const m = this.bossCrossTelegraphMats[i];
          m.uniforms.uProgress.value = prog;
          m.uniforms.uTime.value = this.animTime;
          m.uniforms.uOpacity.value = op;
        }
      } else {
        this.bossCrossTelegraphGroup.visible = false;
        for (let i = 0; i < this.bossCrossTelegraphMats.length; i++) {
          this.bossCrossTelegraphMats[i].uniforms.uOpacity.value = 0;
        }
      }
    }

    if (this.summitSwordRainTelegraphGroup) {
      if (isWindup && isAnySwordRainSkill) {
        const k = THREE.MathUtils.clamp(this.stateTimer / Math.max(0.1, windupDur), 0, 1);
        this.summitSwordRainTelegraphGroup.visible = true;
        this.summitSwordRainTelegraphGroup.rotation.y = -this.yaw;
        const prog = smoothstep01(0, 0.95, k);
        const op = 0.75 + 0.22 * Math.sin(this.animTime * 11);
        for (let i = 0; i < this.summitSwordRainDiscs.length; i++) {
          const disc = this.summitSwordRainDiscs[i];
          const mat = this.summitSwordRainMats[i];
          const tgt = this.summitRainWorldTargets[i];
          if (tgt) {
            disc.visible = true;
            disc.position.set(tgt.x - this.position.x, tgt.y - this.position.y + 0.14, tgt.z - this.position.z);
            mat.uniforms.uProgress.value = prog;
            mat.uniforms.uTime.value = this.animTime;
            mat.uniforms.uOpacity.value = op;
          } else {
            disc.visible = false;
            mat.uniforms.uOpacity.value = 0;
          }
        }
      } else {
        this.summitSwordRainTelegraphGroup.visible = false;
        for (let i = 0; i < this.summitSwordRainMats.length; i++) {
          this.summitSwordRainMats[i].uniforms.uOpacity.value = 0;
        }
      }
    }

    // Animate swirling demon-ice vapor aura around Lv.105 Summit Knight God Boss
    if (this.summitVaporSprites.length > 0) {
      const boost = isWindup ? 1.85 : isAttack ? 2.5 : 1.0;
      const hoverBoost = this.auraBossHandle ? this.auraBossHandle.hoverOffsetY * 0.55 : 0;
      for (let i = 0; i < this.summitVaporSprites.length; i++) {
        const v = this.summitVaporSprites[i];
        v.angle += v.speed * boost * dt;
        v.height += dt * (2.2 + (i % 4) * 0.45) * boost;
        if (v.height > 8.6) v.height = 0.5;
        const rPulse = v.radius * (0.92 + 0.14 * Math.sin(this.animTime * 2.5 + i));
        v.sprite.position.set(Math.cos(v.angle) * rPulse, v.height + hoverBoost, Math.sin(v.angle) * rPulse);
        const hNorm = THREE.MathUtils.clamp((v.height - 0.5) / 8.1, 0, 1);
        const alphaCurve = Math.sin(hNorm * Math.PI);
        v.sprite.scale.setScalar(v.baseScale * (0.8 + 0.5 * hNorm) * (isAttack ? 1.25 : 1.0));
        v.mat.opacity = (i % 3 === 0 ? 0.52 : 0.42) * alphaCurve * (isWindup || isAttack ? 1.2 : 1.0);
      }
      if (this.summitAuraFloorMat) {
        this.summitAuraFloorMat.uniforms.uTime.value = this.animTime * (isAttack ? 1.8 : 1.0);
      }
    }

    // Animate swirling glacial aura & halo rings around Lv.100 Ice Spirit Boss
    if (
      this.iceAuraGroup &&
      this.iceAuraPoints &&
      this.iceAuraAngles &&
      this.iceAuraRadii &&
      this.iceAuraHeights &&
      this.iceAuraSpeeds
    ) {
      const posAttr = this.iceAuraPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const count = this.iceAuraAngles.length;
      const boost = isWindup ? 1.85 : isAttack ? 2.4 : 1.0;
      for (let i = 0; i < count; i++) {
        this.iceAuraAngles[i] += this.iceAuraSpeeds[i] * boost * dt;
        this.iceAuraHeights[i] += dt * (1.8 + (i % 5) * 0.35) * boost;
        if (this.iceAuraHeights[i] > 14.5) {
          this.iceAuraHeights[i] = 0.4;
        }
        const a = this.iceAuraAngles[i];
        const r = this.iceAuraRadii[i] * (0.94 + 0.08 * Math.sin(this.animTime * 2.2 + i));
        arr[i * 3] = Math.cos(a) * r;
        arr[i * 3 + 1] = this.iceAuraHeights[i];
        arr[i * 3 + 2] = Math.sin(a) * r;
      }
      posAttr.needsUpdate = true;
      if (this.iceAuraRings.length >= 2) {
        this.iceAuraRings[0].rotation.z = this.animTime * 0.45;
        this.iceAuraRings[1].rotation.z = -this.animTime * 0.85;
        const pulse = 1.0 + 0.06 * Math.sin(this.animTime * 3.4);
        this.iceAuraRings[0].scale.setScalar(pulse);
      }
    }
  }

  public dispose(): void {
    if (this.mixer && this.mixerRoot) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.mixerRoot);
    }
    this.mixer = null;
    this.mixerRoot = null;
    this.autoRig = null;
    this.clipActions = {};
    if (this.glbReadyUnsub) {
      this.glbReadyUnsub();
      this.glbReadyUnsub = null;
    }
    if (this.glbFailUnsub) {
      this.glbFailUnsub();
      this.glbFailUnsub = null;
    }
    if (this.auraBossHandle) {
      this.auraBossHandle.dispose();
      this.auraBossHandle = null;
    }
    if (this.reaperBossHandle) {
      this.reaperBossHandle.dispose();
      this.reaperBossHandle = null;
    }
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
  }
}
