import * as THREE from 'three';
import { PooledVfxLight } from './vfxLightPool';

/**
 * Verbatim 8x10 VFX Sprite Sheet (2304 x 1728 RGBA, 8 cols x 10 rows, 80 frames).
 * Cell size: 288 x 172.8 px (exact aspect ratio 5:3 = 1.6667).
 */
export const STORM_PHOENIX_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgmokfB0-kZXRcBZcnxbPTr2pDTbACjc5wf00dUJ10Ftbk3Ssr41OLeBmPdxDPJ9ef9Li5KX1ZGk6L7zhs-Kfa5tOPPdSy-PRFduykShZhr4sSIHClcqoidyLjTrPfQcMR2J1XB04B3W1r8_3iMOE9-GoP7DdHWN1JZAcbZeCBwB-PiKHFARtDG79-cOiUk/s2304/5988.png';

/**
 * Verbatim square skill icon (1:1).
 */
export const STORM_PHOENIX_ICON_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiQMkgbv0kuZFa28YeAudM0npgmRiXVwT4nWBUgTLPSXHcGVHahuel3OKU9uT-Jn0D8IMhFynrAq06RttMJAPlZ9LAOUJH7izCQMviXVakKGdGsw6qQewMkdigLSUNvmmMEVsjXqPxEOEQBpAfFNzirkyhw9_awRczhde65YOXhT9LwHVjxe6itc2iVHFAb/s2048/5989.jpg';

/**
 * Balanced 2.8s total duration for agile Level 50 Elf Archer combat tempo
 * smoothly playing every frame across all 80 frames (8x10 sprite sheet).
 */
export const STORM_PHOENIX_DURATION = 2.8;
export const STORM_PHOENIX_COLS = 8;
export const STORM_PHOENIX_ROWS = 10;
export const STORM_PHOENIX_TOTAL_FRAMES = 80;
export const STORM_PHOENIX_FPS = STORM_PHOENIX_TOTAL_FRAMES / STORM_PHOENIX_DURATION;
/** Native single-frame cell aspect ratio (288 / 172.8). */
const CELL_ASPECT = 288 / 172.8;
/** Measured native dive-phoenix orientation in Row 8 (tail->beak angle = -117.3 deg in local XY). */
const DIVE_PHOENIX_ALIGN_Z = 2.048;

export type StormPhoenixQuality = 'low' | 'medium' | 'high';

export type StormPhoenixHitKind =
  | 'left_volley'
  | 'right_volley'
  | 'wind_ring'
  | 'critical_slam'
  | 'residual_shockwave';

export interface StormPhoenixHitEvent {
  kind: StormPhoenixHitKind;
  hitIndex: number;
  damageMultiplier: number;
  center: THREE.Vector3;
  radius: number;
  direction: THREE.Vector3;
  pierce: boolean;
  stagger: boolean;
  knockback: boolean;
  knockdown: boolean;
  windBleedSec: number;
  isCritical: boolean;
  targets?: ReadonlyArray<{ position: THREE.Vector3 }>;
}

export interface StormPhoenixMotionState {
  offset: THREE.Vector3;
  isIFrame: boolean;
  isInvisibleWarp: boolean;
  spinRadians: number;
  phase:
    | 'leap_left'
    | 'volley_left'
    | 'warp_right'
    | 'volley_right'
    | 'somersault_up'
    | 'phoenix_dive'
    | 'slam_recovery';
}

export interface PlayStormPhoenixOptions {
  origin: THREE.Vector3;
  aimYaw?: number;
  groundY?: number;
  impactTarget?: THREE.Vector3;
  targets?: ReadonlyArray<{ position: THREE.Vector3 }>;
  onHit?: (event: StormPhoenixHitEvent) => void;
  onMotion?: (state: StormPhoenixMotionState) => void;
  onCameraShake?: (amount: number) => void;
  onAudioBeat?: (beat: StormPhoenixHitKind | 'leap' | 'warp' | 'launch') => void;
  onComplete?: () => void;
}

interface ActiveStormPhoenix {
  options: PlayStormPhoenixOptions;
  origin: THREE.Vector3;
  aimYaw: number;
  groundY: number;
  forward: THREE.Vector3;
  right: THREE.Vector3;
  impactTarget: THREE.Vector3;
  elapsed: number;
  firedFlags: {
    leapAudio: boolean;
    leftSpawn: boolean;
    leftHits: number;
    warpRight: boolean;
    rightSpawn: boolean;
    rightHits: number;
    windRing: boolean;
    warpUp: boolean;
    phoenixLaunch: boolean;
    criticalSlam: boolean;
    residualTicks: number;
  };
  root: THREE.Group;
  /**
   * True 3D Directional Volumetric Sprite Rig (X-crossed intersecting ribbon planes).
   * Oriented in world 3D space via lookAt(targetWorld) so projectiles, trails, and the
   * diving phoenix literally slice through 3D space directly into the target from EVERY angle.
   */
  vfxRig: THREE.Group;
  wingA: THREE.Group;
  wingB: THREE.Group;
  holderA: THREE.Group;
  holderB: THREE.Group;
  quadMainA: THREE.Mesh;
  quadMainB: THREE.Mesh;
  quadGlowA: THREE.Mesh;
  quadGlowB: THREE.Mesh;
  spriteMainMat: THREE.ShaderMaterial;
  spriteGlowMat: THREE.ShaderMaterial;
  // Ground-projected slam echo plane for dramatic 3D shockwave splash on Row 9 (Frames 72-79)
  spriteGroundSlam: THREE.Mesh;
  spriteGroundSlamMat: THREE.ShaderMaterial;
  // Warp arrival/departure portal rings (vertical rings facing corridor axis)
  portalRingLeft: THREE.Mesh;
  portalRingRight: THREE.Mesh;
  // Impact flash + expanding hit ring directly at impactTarget on volley & slam hits
  impactFlashOrb: THREE.Mesh;
  impactHitRing: THREE.Mesh;
  // Lightweight 3D volumetric accents synced to key phases
  waistRingA: THREE.Mesh;
  waistRingB: THREE.Mesh;
  groundRing: THREE.Mesh;
  groundFracture: THREE.Mesh;
  windRingAoE: THREE.Mesh;
  // Physical 3D wind arrow bolts that converge straight into impactTarget
  volleyArrowGroups: THREE.Group[];
  diveArrowGroup: THREE.Group;
  // Soft dual-tone (dark green + light green) atmospheric aura around the character
  charHaloOuter: THREE.Mesh;
  charHaloInner: THREE.Mesh;
  charAuraCylinder: THREE.Mesh;
  charGroundGlow: THREE.Mesh;
  // Soft volumetric dark-to-light green bloom sheaths attached directly to the flying vfxRig
  projBloomDarkA: THREE.Mesh;
  projBloomDarkB: THREE.Mesh;
  projBloomLightA: THREE.Mesh;
  projBloomLightB: THREE.Mesh;
  projBloomDarkMat: THREE.MeshBasicMaterial;
  projBloomLightMat: THREE.MeshBasicMaterial;
  // Realistic tri-light setup (bright mint key + deep forest-green bounce + character aura fill)
  keyLight: PooledVfxLight;
  bounceLight: PooledVfxLight;
  charAuraLight: PooledVfxLight;
  // Orbiting emerald wind sparks / feather embers
  sparkMesh: THREE.InstancedMesh;
  sparkCount: number;
  sparkSeeds: Float32Array;
  motionState: StormPhoenixMotionState;
}

const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();
const _tmpStart = new THREE.Vector3();
const _tmpEnd = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpMat4 = new THREE.Matrix4();
const _tmpEuler = new THREE.Euler();

const MINT_CORE_HEX = 0xc6ffe0;
const EMERALD_HEX = 0x22e58b;
const JADE_HEX = 0x10b981;
const DEEP_JADE_HEX = 0x047857;

/**
 * Custom GLSL shader for the 8x10 Storm Phoenix Arrow VFX sprite sheet:
 * 1. Dual-frame premultiplied-alpha crossfade (zero stepped choppiness across all 80 frames).
 * 2. Aggressive hazy-glow fringe trimming (cuts the 31.7% low-alpha smoky halo cleanly).
 * 3. Cell-border vignette masking (prevents Row 9 top-edge bleed & neighbor seams).
 * 4. Chroma de-speckle & rich emerald-jade-mint color grading (removes white/pink core noise).
 */
const SPRITE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewV;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalMatrix * normal;
    vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 0.0, 1.0);
    vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const SPRITE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uCols;
  uniform float uRows;
  uniform float uFrameA;
  uniform float uFrameB;
  uniform float uBlend;
  uniform float uFlipX;
  uniform float uOpacity;
  uniform float uAlphaLow;
  uniform float uAlphaHigh;
  uniform float uCoreBoost;
  uniform float uAdditiveMode;
  uniform float uTime;
  uniform float uEmerge;
  uniform float uShimmer;

  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewV;

  vec4 sampleCleanedFrame(float frameIdx, vec2 localUv, float emerge, float waveMod) {
    float idx = clamp(floor(frameIdx + 0.001), 0.0, uCols * uRows - 1.0);
    float col = mod(idx, uCols);
    float row = floor(idx / uCols);

    vec2 baseFuv = vec2(uFlipX < 0.0 ? 1.0 - localUv.x : localUv.x, localUv.y);
    vec2 warp = vec2(
      sin(baseFuv.y * 10.5 - uTime * 9.0 + baseFuv.x * 4.5),
      cos(baseFuv.x * 9.5 + uTime * 7.8 - baseFuv.y * 4.0)
    ) * (0.0045 * (0.55 + 0.45 * waveMod));
    vec2 fuv = clamp(baseFuv + warp, vec2(0.0), vec2(1.0));

    float edgeX = smoothstep(0.0, 0.10, fuv.x) * smoothstep(0.0, 0.10, 1.0 - fuv.x);
    float edgeY = smoothstep(0.0, 0.085, fuv.y) * smoothstep(0.0, 0.095, 1.0 - fuv.y);
    vec2 ellip = (fuv - vec2(0.5)) * vec2(1.90, 1.94);
    float radialFeather = 1.0 - smoothstep(0.56, 0.99, length(ellip));
    float edgeMask = edgeX * edgeY * mix(0.68, 1.0, radialFeather);

    vec2 padded = mix(vec2(0.010, 0.012), vec2(0.990, 0.988), fuv);
    float u = (col + padded.x) / uCols;
    float v = 1.0 - (row + (1.0 - padded.y)) / uRows;

    vec4 tex = texture2D(uMap, vec2(u, v));

    float lowThresh = mix(0.56, uAlphaLow, emerge);
    float highThresh = mix(0.90, uAlphaHigh, emerge);
    float alphaTrim = smoothstep(lowThresh, highThresh, tex.a);
    float maxRB = max(tex.r, tex.b);
    float greenEnergy = max(0.0, tex.g - maxRB * 0.58);
    float lum = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
    float energyLow = mix(0.38, 0.05, emerge);
    float energyHigh = mix(0.76, 0.30, emerge);
    float energyMask = smoothstep(energyLow, energyHigh, greenEnergy * 1.15 + lum * 0.28);

    float cleanA = alphaTrim * energyMask * edgeMask * mix(0.86, 1.06, waveMod);

    vec3 deepJade = vec3(0.02, 0.48, 0.34);
    vec3 emerald = vec3(0.11, 0.90, 0.52);
    vec3 mintCore = vec3(0.76, 1.00, 0.88);

    float coreMix = smoothstep(0.56, 0.94, max(tex.g, lum));
    float bodyMix = smoothstep(0.18, 0.68, tex.g + greenEnergy * 0.55);

    vec3 graded = mix(deepJade, emerald, bodyMix);
    graded = mix(graded, mintCore, clamp(coreMix * uCoreBoost * (0.88 + 0.20 * waveMod), 0.0, 1.0));

    vec3 cleanOrig = vec3(tex.r * 0.55, tex.g, tex.b * 0.72);
    vec3 finalRgb = mix(graded, max(graded, cleanOrig), 0.32);

    return vec4(finalRgb, cleanA);
  }

  void main() {
    float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
    float angleFade = smoothstep(0.10, 0.48, ndv);
    if (angleFade <= 0.004) discard;

    float waveA = sin(vUv.x * 10.5 - uTime * 14.0 + sin(vUv.y * 7.5 + uTime * 9.0) * 1.2);
    float waveB = cos(vUv.y * 9.5 + uTime * 11.5 - vUv.x * 4.2);
    float waveMod = clamp(0.5 + 0.5 * (waveA * 0.58 + waveB * 0.42), 0.0, 1.0);
    float emerge = clamp(uEmerge, 0.0, 1.0);

    vec4 sA = sampleCleanedFrame(uFrameA, vUv, emerge, waveMod);
    vec4 sB = sampleCleanedFrame(uFrameB, vUv, emerge, waveMod);

    float b = clamp(uBlend, 0.0, 1.0);
    vec3 premulRgb = mix(sA.rgb * sA.a, sB.rgb * sB.a, b);
    float outA = mix(sA.a, sB.a, b) * angleFade;

    float shimmerGain = mix(0.84, 1.18, waveMod) * max(uShimmer, 0.25);

    if (uAdditiveMode > 0.5) {
      vec2 cDist = (vUv - vec2(0.5)) * 2.0;
      float r2 = dot(cDist, cDist);
      float ambientHalo = exp(-r2 * 2.85) * (1.0 - smoothstep(0.65, 1.0, sqrt(max(r2, 0.0)))) * smoothstep(0.0, 0.25, emerge) * 0.14;
      vec3 haloCol = vec3(0.04, 0.62, 0.36) * ambientHalo * angleFade * uOpacity;
      vec3 bloomTint = mix(vec3(0.05, 0.58, 0.34), vec3(0.76, 1.00, 0.85), smoothstep(0.16, 0.82, outA));
      vec3 glowRgb = (mix(premulRgb, bloomTint * outA, 0.46) * uOpacity * 1.14 + haloCol) * shimmerGain;
      float finalA = clamp(max(outA * uOpacity, ambientHalo * angleFade * uOpacity), 0.0, 1.0);
      if (finalA < 0.003) discard;
      gl_FragColor = vec4(glowRgb, finalA);
    } else {
      if (outA * uOpacity < 0.004) discard;
      vec3 unpremul = (premulRgb / max(outA / max(angleFade, 0.001), 0.001)) * mix(0.92, 1.10, waveMod);
      gl_FragColor = vec4(unpremul, clamp(outA * uOpacity, 0.0, 1.0));
    }
  }
`;

function createSpriteShaderMaterial(
  sheetTex: THREE.Texture,
  additiveMode: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: sheetTex },
      uCols: { value: STORM_PHOENIX_COLS },
      uRows: { value: STORM_PHOENIX_ROWS },
      uFrameA: { value: 0 },
      uFrameB: { value: 1 },
      uBlend: { value: 0 },
      uFlipX: { value: 1 },
      uOpacity: { value: 0 },
      uAlphaLow: { value: additiveMode ? 0.06 : 0.16 },
      uAlphaHigh: { value: additiveMode ? 0.50 : 0.50 },
      uCoreBoost: { value: additiveMode ? 0.92 : 0.82 },
      uAdditiveMode: { value: additiveMode ? 1.0 : 0.0 },
      uTime: { value: 0 },
      uEmerge: { value: 1 },
      uShimmer: { value: 1 },
    },
    vertexShader: SPRITE_VERTEX_SHADER,
    fragmentShader: SPRITE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: additiveMode ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function createSpikyCrownBurstTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, size * 0.46);
    glow.addColorStop(0, 'rgba(202, 255, 224, 0.76)');
    glow.addColorStop(0.28, 'rgba(34, 229, 139, 0.45)');
    glow.addColorStop(0.65, 'rgba(16, 185, 129, 0.14)');
    glow.addColorStop(1, 'rgba(4, 120, 87, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
    ctx.fill();

    const spikes = 18;
    for (let i = 0; i < spikes; i++) {
      const ang = (i / spikes) * Math.PI * 2;
      const len = 148 + ((i * 37) % 88);
      const halfW = 9 + (i % 3) * 4;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      const grad = ctx.createLinearGradient(34, 0, len, 0);
      grad.addColorStop(0, 'rgba(214, 255, 232, 0.88)');
      grad.addColorStop(0.5, 'rgba(34, 229, 139, 0.76)');
      grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(30, -halfW);
      ctx.lineTo(len, 0);
      ctx.lineTo(30, halfW);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFlashOrbTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(232, 255, 242, 0.98)');
    g.addColorStop(0.28, 'rgba(52, 211, 153, 0.72)');
    g.addColorStop(0.68, 'rgba(16, 185, 129, 0.20)');
    g.addColorStop(1, 'rgba(4, 120, 87, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a silky dual-tone (deep dark emerald outer mist -> vivid emerald -> light mint core)
 * radial aura texture with smooth zero-alpha border fade (no hard box edges).
 */
function createDualGreenAuraTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 122);
    g.addColorStop(0.0, 'rgba(202, 255, 222, 0.92)');
    g.addColorStop(0.24, 'rgba(74, 222, 128, 0.68)');
    g.addColorStop(0.54, 'rgba(5, 150, 105, 0.38)');
    g.addColorStop(0.78, 'rgba(6, 78, 59, 0.16)');
    g.addColorStop(1.0, 'rgba(4, 54, 42, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a seamlessly wrapping swirling dark-green + light-green mist cylinder texture
 * that climbs upward around the archer during every skill phase.
 */
function createSwirlMistCylinderTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    // Soft dark-emerald atmospheric body band fading cleanly at top & bottom
    const body = ctx.createLinearGradient(0, 0, 0, size);
    body.addColorStop(0.0, 'rgba(6, 78, 59, 0)');
    body.addColorStop(0.25, 'rgba(5, 120, 82, 0.22)');
    body.addColorStop(0.55, 'rgba(16, 185, 129, 0.30)');
    body.addColorStop(0.82, 'rgba(6, 95, 70, 0.20)');
    body.addColorStop(1.0, 'rgba(4, 54, 42, 0)');
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, size, size);

    // Rising diagonal dark-green & light-mint wind ribbons
    for (let i = 0; i < 10; i++) {
      const xStart = (i / 10) * size;
      const isLight = i % 2 === 0;
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0.0, isLight ? 'rgba(167, 243, 208, 0)' : 'rgba(5, 120, 82, 0)');
      g.addColorStop(0.35, isLight ? 'rgba(134, 239, 172, 0.52)' : 'rgba(6, 95, 70, 0.45)');
      g.addColorStop(0.65, isLight ? 'rgba(52, 211, 153, 0.44)' : 'rgba(4, 120, 87, 0.36)');
      g.addColorStop(1.0, 'rgba(4, 54, 42, 0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = isLight ? 14 : 24;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(xStart, size);
      ctx.quadraticCurveTo(xStart + 36, size * 0.5, xStart + 12, 0);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createSoftTorusGlowMat(colorHex: number, coreHex = MINT_CORE_HEX): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewV;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
        float soft = pow(max(ndv, 1e-4), 2.1);
        float mist = pow(max(ndv, 1e-4), 1.05) * 0.24;
        float wisp = 0.74 + 0.26 * sin(vUv.x * 18.84955 + uTime * 7.5);
        vec3 col = mix(uColor * 0.74, uCore, pow(max(ndv, 1e-4), 3.1) * 0.68);
        gl_FragColor = vec4(col * 1.12, clamp((soft + mist) * wisp * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

function createSoftShockRingMat(colorHex: number, coreHex = MINT_CORE_HEX, polygonOffset = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    polygonOffset,
    polygonOffsetFactor: polygonOffset ? -2 : 0,
    polygonOffsetUnits: polygonOffset ? -2 : 0,
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vLocalPos;
      void main() {
        if (uOpacity <= 0.002) discard;
        float r = length(vLocalPos.xz);
        float norm = clamp((r - 0.68) / 0.32, 0.0, 1.0);
        float d = (norm - 0.5) * 2.55;
        float bell = exp(-d * d * 1.72);
        float halo = exp(-d * d * 0.72) * 0.34;
        float edgeZero = smoothstep(0.0, 0.14, norm) * smoothstep(1.0, 0.84, norm);
        float ang = atan(vLocalPos.z, vLocalPos.x);
        float wisp = 0.78 + 0.22 * sin(ang * 12.0 - uTime * 9.0);
        vec3 col = mix(uColor * 0.65, uCore, pow(max(bell, 1e-4), 2.4) * 0.62);
        gl_FragColor = vec4(col * 1.16, clamp((bell + halo) * edgeZero * wisp * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

function createSoftVortexCylMat(tex: THREE.Texture, colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0 },
      uScrollY: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uScrollY;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        if (uOpacity <= 0.002) discard;
        float vFade = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
        float sideSoft = smoothstep(0.08, 0.54, ndv);
        vec4 samp = texture2D(uMap, vec2(vUv.x, fract(vUv.y + uScrollY)));
        float a = samp.a * vFade * sideSoft * uOpacity;
        if (a < 0.003) discard;
        vec3 col = mix(uColor * 0.58, samp.rgb * 1.12, 0.56);
        gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
      }
    `,
  });
}

function buildEmeraldWindArrowMesh(
  scale: number,
  headGeo: THREE.ConeGeometry,
  shaftGeo: THREE.CylinderGeometry,
  finGeo: THREE.PlaneGeometry,
  headMat: THREE.MeshBasicMaterial,
  shaftMat: THREE.MeshBasicMaterial,
  finMat: THREE.MeshBasicMaterial,
  glowGeo?: THREE.PlaneGeometry,
  glowMat?: THREE.MeshBasicMaterial,
): THREE.Group {
  const g = new THREE.Group();
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.z = 1.05 * scale;
  head.scale.setScalar(scale);
  g.add(head);

  const shaft = new THREE.Mesh(shaftGeo, shaftMat);
  shaft.position.z = -0.35 * scale;
  shaft.scale.setScalar(scale);
  g.add(shaft);

  const finH = new THREE.Mesh(finGeo, finMat);
  finH.position.z = -0.95 * scale;
  finH.rotation.x = Math.PI * 0.5;
  finH.scale.setScalar(scale);
  g.add(finH);

  const finV = new THREE.Mesh(finGeo, finMat);
  finV.position.z = -0.95 * scale;
  finV.rotation.y = Math.PI * 0.5;
  finV.scale.setScalar(scale);
  g.add(finV);

  if (glowGeo && glowMat) {
    // Elongated soft dark-to-light green mist sheath radiating around the flying bolt
    const sheathH = new THREE.Mesh(glowGeo, glowMat);
    sheathH.rotation.x = Math.PI * 0.5;
    sheathH.scale.set(scale * 1.15, scale * 2.1, 1);
    g.add(sheathH);

    const sheathV = new THREE.Mesh(glowGeo, glowMat);
    sheathV.rotation.y = Math.PI * 0.5;
    sheathV.rotation.x = Math.PI * 0.5;
    sheathV.scale.set(scale * 1.15, scale * 2.1, 1);
    g.add(sheathV);
  }

  return g;
}

function computePoseLockedFrame(t: number): {
  frame: number;
  phaseKey:
    | 'dash'
    | 'volley_left'
    | 'warp_pierce'
    | 'volley_right'
    | 'cyclone'
    | 'hover'
    | 'dive'
    | 'slam';
} {
  if (t < 0.56) {
    return { frame: THREE.MathUtils.clamp((t / 0.56) * 15.9, 0, 15.9), phaseKey: 'dash' };
  }
  if (t < 0.88) {
    return { frame: 16 + THREE.MathUtils.clamp(((t - 0.56) / 0.32) * 7.9, 0, 7.9), phaseKey: 'volley_left' };
  }
  if (t < 1.24) {
    return { frame: 24 + THREE.MathUtils.clamp(((t - 0.88) / 0.36) * 15.9, 0, 15.9), phaseKey: 'warp_pierce' };
  }
  if (t < 1.56) {
    return { frame: 40 + THREE.MathUtils.clamp(((t - 1.24) / 0.32) * 7.9, 0, 7.9), phaseKey: 'volley_right' };
  }
  if (t < 1.84) {
    return { frame: 48 + THREE.MathUtils.clamp(((t - 1.56) / 0.28) * 7.9, 0, 7.9), phaseKey: 'cyclone' };
  }
  if (t < 2.08) {
    return { frame: 56 + THREE.MathUtils.clamp(((t - 1.84) / 0.24) * 8.0, 0, 8.0), phaseKey: 'hover' };
  }
  if (t < 2.36) {
    return { frame: 65 + THREE.MathUtils.clamp(((t - 2.08) / 0.28) * 6.9, 0, 6.9), phaseKey: 'dive' };
  }
  return {
    frame: 72 + THREE.MathUtils.clamp(((t - 2.36) / 0.44) * 7.9, 0, 7.9),
    phaseKey: 'slam',
  };
}

/**
 * True 3D Volumetric 8x10 Sprite Sheet VFX Player for "Storm Phoenix Arrow" (ศรพายุฟีนิกซ์).
 * Every directional phase (dash, left volley, warp piercing arrow, right volley, diving phoenix)
 * uses X-crossed 3D intersecting ribbon planes oriented directly toward the real 3D target via
 * world-space trajectory lookAt() — never stuck as a flat sideways camera billboard!
 */
export class StormPhoenixVfxPlayer {
  private readonly scene: THREE.Scene;
  private quality: StormPhoenixQuality = 'high';

  private sheetTex: THREE.Texture | null = null;
  private sheetReady = false;
  private loadingStarted = false;
  private readonly fallbackTex: THREE.DataTexture;

  private readonly crownTex: THREE.CanvasTexture;
  private readonly flashTex: THREE.CanvasTexture;
  private readonly dualAuraTex: THREE.CanvasTexture;
  private readonly swirlCylinderTex: THREE.CanvasTexture;
  private readonly spritePlaneGeo: THREE.PlaneGeometry;
  private readonly projBloomDarkGeo: THREE.PlaneGeometry;
  private readonly projBloomLightGeo: THREE.PlaneGeometry;
  private readonly groundSlamPlaneGeo: THREE.PlaneGeometry;
  private readonly flashOrbGeo: THREE.PlaneGeometry;
  private readonly charHaloGeo: THREE.PlaneGeometry;
  private readonly charAuraCylGeo: THREE.CylinderGeometry;
  private readonly charGroundGlowGeo: THREE.PlaneGeometry;
  private readonly arrowGlowGeo: THREE.PlaneGeometry;
  private readonly portalRingGeo: THREE.TorusGeometry;
  private readonly waistRingGeo: THREE.TorusGeometry;
  private readonly groundRingGeo: THREE.RingGeometry;
  private readonly crownGeo: THREE.PlaneGeometry;
  private readonly windRingAoEGeo: THREE.TorusGeometry;
  private readonly arrowHeadGeo: THREE.ConeGeometry;
  private readonly arrowShaftGeo: THREE.CylinderGeometry;
  private readonly arrowFinGeo: THREE.PlaneGeometry;
  private readonly sparkGeo: THREE.PlaneGeometry;

  private readonly activeInstances: ActiveStormPhoenix[] = [];

  constructor(scene: THREE.Scene, quality: StormPhoenixQuality = 'high') {
    this.scene = scene;
    this.quality = quality;

    this.crownTex = createSpikyCrownBurstTexture();
    this.flashTex = createFlashOrbTexture();
    this.dualAuraTex = createDualGreenAuraTexture();
    this.swirlCylinderTex = createSwirlMistCylinderTexture();
    this.fallbackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    this.fallbackTex.needsUpdate = true;

    this.spritePlaneGeo = new THREE.PlaneGeometry(CELL_ASPECT, 1.0);
    // Elongated volumetric bloom sheaths wrapping every flying sprite frame
    this.projBloomDarkGeo = new THREE.PlaneGeometry(CELL_ASPECT * 1.48, 1.42);
    this.projBloomLightGeo = new THREE.PlaneGeometry(CELL_ASPECT * 1.18, 1.04);
    this.groundSlamPlaneGeo = new THREE.PlaneGeometry(CELL_ASPECT, 1.0);
    this.groundSlamPlaneGeo.rotateX(-Math.PI * 0.5);
    this.flashOrbGeo = new THREE.PlaneGeometry(3.4, 3.4);

    // Character-hugging atmospheric dual-green aura geometry
    this.charHaloGeo = new THREE.PlaneGeometry(3.6, 3.8);
    this.charAuraCylGeo = new THREE.CylinderGeometry(1.42, 1.12, 3.2, 24, 1, true);
    this.charGroundGlowGeo = new THREE.PlaneGeometry(4.2, 4.2);
    this.charGroundGlowGeo.rotateX(-Math.PI * 0.5);
    this.arrowGlowGeo = new THREE.PlaneGeometry(1.15, 1.9);

    // Vertical ring (normal along +Z so lookAt aims ring face straight down travel corridor)
    this.portalRingGeo = new THREE.TorusGeometry(1.35, 0.085, 10, 40);
    this.waistRingGeo = new THREE.TorusGeometry(1.15, 0.07, 10, 42);
    this.waistRingGeo.rotateX(Math.PI * 0.5);
    this.groundRingGeo = new THREE.RingGeometry(0.74, 1.0, 56);
    this.groundRingGeo.rotateX(-Math.PI * 0.5);
    this.crownGeo = new THREE.PlaneGeometry(1, 1);
    this.crownGeo.rotateX(-Math.PI * 0.5);
    this.windRingAoEGeo = new THREE.TorusGeometry(1.0, 0.11, 10, 40);
    this.windRingAoEGeo.rotateX(Math.PI * 0.5);

    this.arrowHeadGeo = new THREE.ConeGeometry(0.22, 0.82, 8);
    this.arrowHeadGeo.rotateX(Math.PI * 0.5);
    this.arrowShaftGeo = new THREE.CylinderGeometry(0.05, 0.028, 2.3, 8);
    this.arrowShaftGeo.rotateX(Math.PI * 0.5);
    this.arrowFinGeo = new THREE.PlaneGeometry(0.56, 1.5);
    this.sparkGeo = new THREE.PlaneGeometry(0.14, 0.42);
  }

  public preload(): void {
    if (this.loadingStarted) return;
    this.loadingStarted = true;

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      STORM_PHOENIX_SHEET_URL,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        this.sheetTex = tex;
        this.sheetReady = true;
        for (const inst of this.activeInstances) {
          inst.spriteMainMat.uniforms.uMap.value = tex;
          inst.spriteGlowMat.uniforms.uMap.value = tex;
          inst.spriteGroundSlamMat.uniforms.uMap.value = tex;
        }
      },
      undefined,
      () => {
        this.sheetReady = false;
      },
    );
  }

  public setQuality(quality: StormPhoenixQuality): void {
    this.quality = quality;
  }

  public isPlaying(): boolean {
    return this.activeInstances.length > 0;
  }

  public playStormPhoenixVFX(options: PlayStormPhoenixOptions): void {
    this.preload();
    const origin = options.origin.clone();
    const groundY = options.groundY ?? origin.y;
    const aimYaw = options.aimYaw ?? 0;
    const forward = new THREE.Vector3(Math.sin(aimYaw), 0, Math.cos(aimYaw)).normalize();
    const right = new THREE.Vector3(Math.cos(aimYaw), 0, -Math.sin(aimYaw)).normalize();
    const impactTarget = options.impactTarget
      ? options.impactTarget.clone()
      : origin.clone().addScaledVector(forward, 9.0);
    impactTarget.y = groundY;

    const root = new THREE.Group();
    root.name = 'StormPhoenixArrowVFX';
    root.position.copy(origin);

    const tex = this.sheetTex ?? this.fallbackTex;
    const spriteMainMat = createSpriteShaderMaterial(tex, false);
    const spriteGlowMat = createSpriteShaderMaterial(tex, true);

    // X-Crossed Volumetric 3D Sprite Rig (no flat sideways billboard cutout!)
    const vfxRig = new THREE.Group();
    const wingA = new THREE.Group();
    const wingB = new THREE.Group();
    const holderA = new THREE.Group();
    const holderB = new THREE.Group();

    const quadMainA = new THREE.Mesh(this.spritePlaneGeo, spriteMainMat);
    const quadMainB = new THREE.Mesh(this.spritePlaneGeo, spriteMainMat);
    const quadGlowA = new THREE.Mesh(this.spritePlaneGeo, spriteGlowMat);
    const quadGlowB = new THREE.Mesh(this.spritePlaneGeo, spriteGlowMat);
    quadMainA.renderOrder = 14;
    quadMainB.renderOrder = 14;
    quadGlowA.renderOrder = 15;
    quadGlowB.renderOrder = 15;
    quadGlowA.scale.setScalar(1.14);
    quadGlowB.scale.setScalar(1.14);
    quadGlowA.position.z = 0.05;
    quadGlowB.position.z = -0.05;

    // Soft dual-tone atmospheric bloom sheaths hugging every flying sprite frame
    const projBloomDarkMat = new THREE.MeshBasicMaterial({
      map: this.dualAuraTex,
      color: new THREE.Color(0x059669),
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const projBloomLightMat = new THREE.MeshBasicMaterial({
      map: this.dualAuraTex,
      color: new THREE.Color(0x86efac),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const projBloomDarkA = new THREE.Mesh(this.projBloomDarkGeo, projBloomDarkMat);
    const projBloomDarkB = new THREE.Mesh(this.projBloomDarkGeo, projBloomDarkMat);
    const projBloomLightA = new THREE.Mesh(this.projBloomLightGeo, projBloomLightMat);
    const projBloomLightB = new THREE.Mesh(this.projBloomLightGeo, projBloomLightMat);
    projBloomDarkA.renderOrder = 12;
    projBloomDarkB.renderOrder = 12;
    projBloomLightA.renderOrder = 15;
    projBloomLightB.renderOrder = 15;

    holderA.add(projBloomDarkA, quadMainA, quadGlowA, projBloomLightA);
    holderB.add(projBloomDarkB, quadMainB, quadGlowB, projBloomLightB);
    wingA.add(holderA);
    wingB.add(holderB);
    vfxRig.add(wingA, wingB);
    root.add(vfxRig);

    // Character-hugging atmospheric dark-green + light-green aura layers
    const charHaloOuter = new THREE.Mesh(
      this.charHaloGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(0x065f46),
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    charHaloOuter.renderOrder = 11;

    const charHaloInner = new THREE.Mesh(
      this.charHaloGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(0x86efac),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    charHaloInner.scale.setScalar(0.76);
    charHaloInner.renderOrder = 12;

    const charAuraCylinder = new THREE.Mesh(
      this.charAuraCylGeo,
      createSoftVortexCylMat(this.swirlCylinderTex, 0x34d399),
    );
    charAuraCylinder.renderOrder = 12;

    const charGroundGlow = new THREE.Mesh(
      this.charGroundGlowGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(0x10b981),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    charGroundGlow.renderOrder = 10;
    root.add(charHaloOuter, charHaloInner, charAuraCylinder, charGroundGlow);

    // Ground-projected radial slam splash for Row 9
    const spriteGroundSlamMat = createSpriteShaderMaterial(tex, true);
    spriteGroundSlamMat.polygonOffset = true;
    spriteGroundSlamMat.polygonOffsetFactor = -3;
    spriteGroundSlamMat.polygonOffsetUnits = -3;
    const spriteGroundSlam = new THREE.Mesh(this.groundSlamPlaneGeo, spriteGroundSlamMat);
    spriteGroundSlam.renderOrder = 13;
    root.add(spriteGroundSlam);

    // Departure & arrival soft glowing 3D warp portal rings
    const portalRingLeft = new THREE.Mesh(
      this.portalRingGeo,
      createSoftTorusGlowMat(EMERALD_HEX, MINT_CORE_HEX),
    );
    const portalRingRight = new THREE.Mesh(
      this.portalRingGeo,
      createSoftTorusGlowMat(0x4ade80, MINT_CORE_HEX),
    );
    root.add(portalRingLeft, portalRingRight);

    // Dynamic hit flash & soft expanding ring at impactTarget whenever projectiles land
    const impactFlashOrb = new THREE.Mesh(
      this.flashOrbGeo,
      new THREE.MeshBasicMaterial({
        map: this.flashTex,
        color: new THREE.Color(MINT_CORE_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const impactHitRing = new THREE.Mesh(
      this.groundRingGeo,
      createSoftShockRingMat(EMERALD_HEX, MINT_CORE_HEX, false),
    );
    root.add(impactFlashOrb, impactHitRing);

    // Dual 3D horizontal waist rings for hover charge (soft Fresnel energy halos)
    const waistRingA = new THREE.Mesh(
      this.waistRingGeo,
      createSoftTorusGlowMat(EMERALD_HEX, MINT_CORE_HEX),
    );
    const waistRingB = new THREE.Mesh(
      this.waistRingGeo,
      createSoftTorusGlowMat(0x4ade80, MINT_CORE_HEX),
    );
    waistRingB.scale.setScalar(1.24);
    root.add(waistRingA, waistRingB);

    // Mid-air cyclone AoE wave (soft Fresnel bloom)
    const windRingAoE = new THREE.Mesh(
      this.windRingAoEGeo,
      createSoftTorusGlowMat(EMERALD_HEX, MINT_CORE_HEX),
    );
    root.add(windRingAoE);

    // Ground shockwave ring + jagged jade crater decal on slam
    const groundRing = new THREE.Mesh(
      this.groundRingGeo,
      createSoftShockRingMat(EMERALD_HEX, MINT_CORE_HEX, true),
    );
    const groundFracture = new THREE.Mesh(
      this.crownGeo,
      new THREE.MeshBasicMaterial({
        map: this.crownTex,
        color: new THREE.Color(JADE_HEX),
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    root.add(groundRing, groundFracture);

    // 6 physical 3D emerald wind arrows converging straight onto impactTarget
    const volleyArrowGroups: THREE.Group[] = [];
    for (let i = 0; i < 6; i++) {
      const arrow = buildEmeraldWindArrowMesh(
        0.95,
        this.arrowHeadGeo,
        this.arrowShaftGeo,
        this.arrowFinGeo,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(MINT_CORE_HEX),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(EMERALD_HEX),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(JADE_HEX),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        this.arrowGlowGeo,
        new THREE.MeshBasicMaterial({
          map: this.dualAuraTex,
          color: new THREE.Color(0x4ade80),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      arrow.visible = false;
      root.add(arrow);
      volleyArrowGroups.push(arrow);
    }

    const diveArrowGroup = buildEmeraldWindArrowMesh(
      2.15,
      this.arrowHeadGeo,
      this.arrowShaftGeo,
      this.arrowFinGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(MINT_CORE_HEX),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(EMERALD_HEX),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(JADE_HEX),
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      this.arrowGlowGeo,
      new THREE.MeshBasicMaterial({
        map: this.dualAuraTex,
        color: new THREE.Color(0x4ade80),
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    diveArrowGroup.visible = false;
    root.add(diveArrowGroup);

    // Realistic tri-light setup via shared pool (zero shader recompiles!)
    const keyLight = new PooledVfxLight(0x86efac, 0, 20, 2);
    keyLight.position.set(0, 2.2, 0);
    const bounceLight = new PooledVfxLight(0x059669, 0, 28, 1.7);
    bounceLight.position.set(0, 0.6, 0);
    const charAuraLight = new PooledVfxLight(0x4ade80, 0, 11, 2);
    charAuraLight.position.set(0, 1.6, 0);
    root.add(keyLight, bounceLight, charAuraLight);

    // Instanced emerald wind sparks (start transparent so opening glow ramps in smoothly)
    const sparkCount = this.quality === 'low' ? 18 : this.quality === 'medium' ? 36 : 60;
    const sparkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(EMERALD_HEX),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sparkMesh = new THREE.InstancedMesh(this.sparkGeo, sparkMat, sparkCount);
    sparkMesh.frustumCulled = false;
    const sparkSeeds = new Float32Array(sparkCount * 5);
    const col = new THREE.Color();
    for (let i = 0; i < sparkCount; i++) {
      sparkSeeds[i * 5 + 0] = (i / sparkCount) * Math.PI * 2;
      sparkSeeds[i * 5 + 1] = 1.0 + (i % 7) * 0.34;
      sparkSeeds[i * 5 + 2] = 0.25 + (((i * 37) % 100) / 100) * 3.0;
      sparkSeeds[i * 5 + 3] = 2.6 + ((i * 19) % 10) * 0.34;
      sparkSeeds[i * 5 + 4] = 0.65 + ((i * 13) % 10) * 0.08;
      col.setHex(i % 3 === 0 ? MINT_CORE_HEX : i % 3 === 1 ? EMERALD_HEX : DEEP_JADE_HEX);
      sparkMesh.setColorAt(i, col);
    }
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
    root.add(sparkMesh);

    this.scene.add(root);

    this.activeInstances.push({
      options,
      origin,
      aimYaw,
      groundY,
      forward,
      right,
      impactTarget,
      elapsed: 0,
      firedFlags: {
        leapAudio: false,
        leftSpawn: false,
        leftHits: 0,
        warpRight: false,
        rightSpawn: false,
        rightHits: 0,
        windRing: false,
        warpUp: false,
        phoenixLaunch: false,
        criticalSlam: false,
        residualTicks: 0,
      },
      root,
      vfxRig,
      wingA,
      wingB,
      holderA,
      holderB,
      quadMainA,
      quadMainB,
      quadGlowA,
      quadGlowB,
      spriteMainMat,
      spriteGlowMat,
      spriteGroundSlam,
      spriteGroundSlamMat,
      portalRingLeft,
      portalRingRight,
      impactFlashOrb,
      impactHitRing,
      waistRingA,
      waistRingB,
      groundRing,
      groundFracture,
      windRingAoE,
      volleyArrowGroups,
      diveArrowGroup,
      charHaloOuter,
      charHaloInner,
      charAuraCylinder,
      charGroundGlow,
      projBloomDarkA,
      projBloomDarkB,
      projBloomLightA,
      projBloomLightB,
      projBloomDarkMat,
      projBloomLightMat,
      keyLight,
      bounceLight,
      charAuraLight,
      sparkMesh,
      sparkCount,
      sparkSeeds,
      motionState: {
        offset: new THREE.Vector3(),
        isIFrame: true,
        isInvisibleWarp: false,
        spinRadians: 0,
        phase: 'leap_left',
      },
    });
  }

  public update(dtRaw: number, camera?: THREE.Camera): void {
    if (this.activeInstances.length === 0) return;
    const dt = Math.min(Math.max(dtRaw, 0), 0.05);

    for (let i = this.activeInstances.length - 1; i >= 0; i--) {
      const inst = this.activeInstances[i];
      inst.elapsed += dt;
      const t = Math.min(inst.elapsed, STORM_PHOENIX_DURATION);
      const fadeOut = t > 2.54 ? Math.max(0, 1 - (t - 2.54) / 0.26) : 1;

      const m = inst.motionState;
      let anchorX = 0;
      let anchorY = 1.35;
      let anchorZ = 0;
      let keyIntensity = 4.0;
      let bounceIntensity = 2.0;

      // ---- Balanced 2.8s Motion State synchronized 1-to-1 with bow_storm_phoenix ----
      if (t < 0.56) {
        const p = t / 0.56;
        const ease = p < 0.28 ? 0 : 1 - Math.pow(1 - (p - 0.28) / 0.72, 2);
        m.phase = 'leap_left';
        m.isIFrame = true;
        m.isInvisibleWarp = false;
        m.spinRadians = 0;
        m.offset.copy(inst.right).multiplyScalar(-3.2 * ease);
        m.offset.y = p < 0.28 ? 0 : Math.sin(((p - 0.28) / 0.72) * Math.PI) * 1.15;
        anchorX = m.offset.x;
        anchorY = m.offset.y + 1.25;
        anchorZ = m.offset.z;
        keyIntensity = 4.0 + Math.sin(p * Math.PI) * 4.2;
        bounceIntensity = 2.0 + Math.sin(p * Math.PI) * 1.8;

        if (!inst.firedFlags.leapAudio) {
          inst.firedFlags.leapAudio = true;
          inst.options.onAudioBeat?.('leap');
        }
      } else if (t < 0.88) {
        const p = (t - 0.56) / 0.32;
        m.phase = 'volley_left';
        m.isIFrame = true;
        m.isInvisibleWarp = false;
        m.spinRadians = 0;
        m.offset.copy(inst.right).multiplyScalar(-3.2);
        m.offset.y = 0;
        anchorX = m.offset.x;
        anchorY = 1.38;
        anchorZ = m.offset.z;
        keyIntensity = 6.2 + Math.sin(p * Math.PI) * 4.8;
        bounceIntensity = 2.6;
      } else if (t < 1.24) {
        const p = (t - 0.88) / 0.36;
        m.phase = 'warp_right';
        m.isIFrame = true;
        m.isInvisibleWarp = p > 0.08 && p < 0.52;
        m.spinRadians = 0;
        const side = p < 0.38 ? -3.2 : 3.2;
        m.offset.copy(inst.right).multiplyScalar(side);
        m.offset.y = 0;
        anchorX = THREE.MathUtils.lerp(-3.2, 3.2, Math.min(1, p * 1.2)) * inst.right.x;
        anchorZ = THREE.MathUtils.lerp(-3.2, 3.2, Math.min(1, p * 1.2)) * inst.right.z;
        anchorY = 1.42;
        keyIntensity = 5.4 + Math.sin(p * Math.PI) * 8.4;
        bounceIntensity = 2.8 + Math.sin(p * Math.PI) * 3.5;
      } else if (t < 1.56) {
        const p = (t - 1.24) / 0.32;
        m.phase = 'volley_right';
        m.isIFrame = true;
        m.isInvisibleWarp = false;
        m.spinRadians = 0;
        m.offset.copy(inst.right).multiplyScalar(3.2);
        m.offset.y = 0;
        anchorX = m.offset.x;
        anchorY = 1.38;
        anchorZ = m.offset.z;
        keyIntensity = 6.2 + Math.sin(p * Math.PI) * 4.8;
        bounceIntensity = 2.6;
      } else if (t < 2.08) {
        const p = (t - 1.56) / 0.52;
        m.phase = 'somersault_up';
        m.isIFrame = true;
        m.isInvisibleWarp = false;
        m.spinRadians = 0;
        const centerFade = Math.min(1, p / 0.55);
        m.offset.copy(inst.right).multiplyScalar(3.2 * (1 - centerFade));
        m.offset.y = Math.sin(Math.min(1, p * 1.35) * Math.PI * 0.5) * 3.8;
        anchorX = m.offset.x;
        anchorY = m.offset.y + 1.3;
        anchorZ = m.offset.z;
        keyIntensity = 5.8 + Math.sin(p * Math.PI) * 4.8;
        bounceIntensity = 2.8;
      } else {
        const p = (t - 2.08) / 0.72;
        m.phase = t < 2.36 ? 'phoenix_dive' : 'slam_recovery';
        m.isIFrame = t < 2.52;
        m.isInvisibleWarp = false;
        m.spinRadians = 0;
        const diveT = Math.min(1, (t - 2.08) / 0.28);
        m.offset.set(0, t < 2.36 ? 3.8 * (1 - diveT * diveT) : 0, 0);
        const focusLerp = Math.min(1, p / 0.4);
        anchorX = (inst.impactTarget.x - inst.origin.x) * focusLerp;
        anchorZ = (inst.impactTarget.z - inst.origin.z) * focusLerp;
        anchorY = t < 2.36 ? THREE.MathUtils.lerp(3.2, 0.9, diveT) : 0.95;
        if (t >= 2.34 && t <= 2.66) {
          const peak = Math.max(0, 1 - Math.abs(t - 2.40) / 0.24);
          keyIntensity = 5.6 + peak * 16.5;
          bounceIntensity = 3.8 + peak * 10.2;
        } else {
          keyIntensity = 4.6 * fadeOut;
          bounceIntensity = 2.4 * fadeOut;
        }
      }

      inst.options.onMotion?.(m);

      // ---- Balanced Exact Hitbox Timing (Unchanged ATK Multipliers) ----
      const flags = inst.firedFlags;
      const fireDir = _tmpDir.copy(inst.forward);

      if (t >= 0.60 && !flags.leftSpawn) {
        flags.leftSpawn = true;
        inst.options.onAudioBeat?.('left_volley');
      }
      const leftHits = [0.66, 0.75, 0.84];
      while (flags.leftHits < leftHits.length && t >= leftHits[flags.leftHits]) {
        const idx = flags.leftHits++;
        inst.options.onHit?.({
          kind: 'left_volley',
          hitIndex: idx,
          damageMultiplier: 1.2,
          center: _tmpVecA.copy(inst.impactTarget),
          radius: 5.5,
          direction: fireDir.clone(),
          pierce: true,
          stagger: true,
          knockback: false,
          knockdown: false,
          windBleedSec: 0,
          isCritical: false,
          targets: inst.options.targets,
        });
        inst.options.onCameraShake?.(0.14);
      }

      if (t >= 0.88 && !flags.warpRight) {
        flags.warpRight = true;
        inst.options.onAudioBeat?.('warp');
      }

      if (t >= 1.28 && !flags.rightSpawn) {
        flags.rightSpawn = true;
        inst.options.onAudioBeat?.('right_volley');
      }
      const rightHits = [1.34, 1.43, 1.52];
      while (flags.rightHits < rightHits.length && t >= rightHits[flags.rightHits]) {
        const idx = flags.rightHits++;
        inst.options.onHit?.({
          kind: 'right_volley',
          hitIndex: idx,
          damageMultiplier: 1.2,
          center: _tmpVecA.copy(inst.impactTarget),
          radius: 5.5,
          direction: fireDir.clone(),
          pierce: true,
          stagger: true,
          knockback: false,
          knockdown: false,
          windBleedSec: 0,
          isCritical: false,
          targets: inst.options.targets,
        });
        inst.options.onCameraShake?.(0.14);
      }

      if (t >= 1.68 && !flags.windRing) {
        flags.windRing = true;
        inst.options.onHit?.({
          kind: 'wind_ring',
          hitIndex: 0,
          damageMultiplier: 0.6,
          center: _tmpVecA.copy(inst.origin).add(m.offset),
          radius: 7.2,
          direction: fireDir.clone(),
          pierce: false,
          stagger: true,
          knockback: true,
          knockdown: false,
          windBleedSec: 0,
          isCritical: false,
          targets: inst.options.targets,
        });
        inst.options.onAudioBeat?.('wind_ring');
        inst.options.onCameraShake?.(0.22);
      }

      if (t >= 2.08 && !flags.phoenixLaunch) {
        flags.phoenixLaunch = true;
        inst.options.onAudioBeat?.('launch');
      }

      if (t >= 2.36 && !flags.criticalSlam) {
        flags.criticalSlam = true;
        inst.options.onHit?.({
          kind: 'critical_slam',
          hitIndex: 0,
          damageMultiplier: 4.5,
          center: _tmpVecA.copy(inst.impactTarget),
          radius: 9.2,
          direction: fireDir.clone(),
          pierce: true,
          stagger: true,
          knockback: true,
          knockdown: true,
          windBleedSec: 3.0,
          isCritical: true,
          targets: inst.options.targets,
        });
        inst.options.onAudioBeat?.('critical_slam');
        inst.options.onCameraShake?.(0.58);
      }

      const residualTimes = [2.48, 2.62, 2.76];
      while (flags.residualTicks < residualTimes.length && t >= residualTimes[flags.residualTicks]) {
        const idx = flags.residualTicks++;
        inst.options.onHit?.({
          kind: 'residual_shockwave',
          hitIndex: idx,
          damageMultiplier: 0.8,
          center: _tmpVecA.copy(inst.impactTarget),
          radius: 9.6,
          direction: fireDir.clone(),
          pierce: false,
          stagger: false,
          knockback: false,
          knockdown: false,
          windBleedSec: 0,
          isCritical: false,
          targets: inst.options.targets,
        });
        inst.options.onAudioBeat?.('residual_shockwave');
        inst.options.onCameraShake?.(0.16);
      }

      // ---- True 3D Directional Rig Placement & Orientation ----
      const { frame, phaseKey } = computePoseLockedFrame(t);
      const frameA = Math.floor(frame);
      const frameB = Math.min(STORM_PHOENIX_TOTAL_FRAMES - 1, frameA + 1);
      const blend = frame - frameA;

      const localImpactX = inst.impactTarget.x - inst.origin.x;
      const localImpactY = inst.impactTarget.y - inst.origin.y;
      const localImpactZ = inst.impactTarget.z - inst.origin.z;

      let flipX = 1;
      let alphaLow = 0.22;
      let alphaHigh = 0.54;
      let mainOp = this.sheetReady ? fadeOut : 0;
      let emerge = 1.0;

      // Multi-harmonic organic shimmer ("วูบวาบ") & out-of-phase glow breathing
      const shimmerA = 0.86 + 0.14 * Math.sin(t * 17.0 + Math.sin(t * 7.4) * 1.1);
      const shimmerGlow = 0.78 + 0.28 * Math.sin(t * 21.5 + 1.0) * (0.85 + 0.15 * Math.cos(t * 9.2));

      // Reset inner quad rotations cleanly each frame before setting exact phase geometry
      inst.quadMainA.rotation.set(0, 0, 0);
      inst.quadMainB.rotation.set(0, 0, 0);
      inst.quadGlowA.rotation.set(0, 0, 0);
      inst.quadGlowB.rotation.set(0, 0, 0);
      inst.quadGlowA.position.z = 0.06 + Math.sin(t * 15.5) * 0.035;
      inst.quadGlowB.position.z = -0.06 - Math.sin(t * 15.5) * 0.035;
      const glowBreathScale = 1.14 + Math.sin(t * 18.0) * 0.08;
      inst.quadGlowA.scale.setScalar(glowBreathScale);
      inst.quadGlowB.scale.setScalar(glowBreathScale);
      inst.vfxRig.scale.set(1, 1, 1);

      if (phaseKey === 'dash') {
        // Rows 0-1: Gradual luminous emergence into feathered emerald wind ribbon along leap-left arc
        const p = t / 0.56;
        emerge = THREE.MathUtils.smoothstep(t, 0.0, 0.36);
        const swell = THREE.MathUtils.smoothstep(t, 0.0, 0.32);
        const trailPos = _tmpStart.copy(m.offset).addScaledVector(inst.right, 0.9);
        trailPos.y = m.offset.y + 1.25;
        inst.vfxRig.position.copy(trailPos);
        // Point +Z straight along the archer's leaping direction (-right + gentle lift)
        _tmpEnd.copy(inst.origin).add(m.offset).addScaledVector(inst.right, -1.6);
        _tmpEnd.y = inst.origin.y + m.offset.y + 1.35;
        inst.vfxRig.lookAt(_tmpEnd);
        // X-crossed 45-degree ribbon planes with subtle wind shimmer flutter
        const flutter = Math.sin(t * 22.0) * 0.08;
        inst.wingA.rotation.set(0, 0, Math.PI * 0.25 + flutter);
        inst.wingB.rotation.set(0, 0, -Math.PI * 0.25 - flutter);
        inst.holderA.rotation.set(0, -Math.PI * 0.5, 0);
        inst.holderB.rotation.set(0, -Math.PI * 0.5, 0);
        // Native PNG dash tip is on -X; flipX=-1 puts leading edge at +X (-> +Z toward leap head)
        flipX = -1;
        const sc = 2.0 + swell * 1.35 + Math.sin(p * Math.PI) * 0.95;
        inst.vfxRig.scale.set(sc * 0.92, sc * 0.92, sc * 1.24);
        alphaLow = 0.22;
        alphaHigh = 0.56;
        mainOp *= emerge * shimmerA * 0.95;
      } else if (phaseKey === 'volley_left' || phaseKey === 'volley_right') {
        // Rows 2 & 5: 3-Arrow Fanned Volley shooting STRAIGHT from bowtip INTO impactTarget!
        const isLeft = phaseKey === 'volley_left';
        const vp = (t - (isLeft ? 0.56 : 1.24)) / 0.32;
        emerge = THREE.MathUtils.smoothstep(vp, 0.0, 0.22);
        const fly = Math.min(1, Math.pow(vp, 0.85));
        const sideSign = isLeft ? -3.2 : 3.2;

        // Exact local bowtip origin -> exact local monster impact point
        _tmpStart
          .copy(inst.right)
          .multiplyScalar(sideSign)
          .addScaledVector(inst.forward, 1.15);
        _tmpStart.y = 1.42;
        _tmpEnd.set(localImpactX, localImpactY + 1.05, localImpactZ);

        // Travel seamlessly from bowtip right into the target center
        inst.vfxRig.position.lerpVectors(_tmpStart, _tmpEnd, fly * 0.92);
        // Aim X-crossed ribbon planes dead-center straight into the world target
        _tmpVecA.copy(inst.origin).add(_tmpEnd);
        inst.vfxRig.lookAt(_tmpVecA);
        inst.wingA.rotation.set(0, 0, Math.PI * 0.25);
        inst.wingB.rotation.set(0, 0, -Math.PI * 0.25);
        inst.holderA.rotation.set(0, -Math.PI * 0.5, 0);
        inst.holderB.rotation.set(0, -Math.PI * 0.5, 0);
        // Native PNG arrowheads point +X -> mapped cleanly onto +Z toward target!
        flipX = 1;
        const stretch = 1.0 + Math.sin(fly * Math.PI) * 0.42;
        const baseScale = 3.5 + fly * 0.85;
        inst.vfxRig.scale.set(baseScale, baseScale, baseScale * stretch);
        alphaLow = 0.22;
        alphaHigh = 0.52;
        mainOp *= THREE.MathUtils.smoothstep(vp, 0.0, 0.16) * (1 - THREE.MathUtils.smoothstep(vp, 0.78, 1.0)) * shimmerA * 0.96;
      } else if (phaseKey === 'warp_pierce') {
        // Rows 3-4: Vortex opens at left flank, giant piercing arrow blasts straight to right flank!
        const wp = (t - 0.88) / 0.36;
        emerge = THREE.MathUtils.smoothstep(wp, 0.0, 0.24);
        const fly = Math.min(1, Math.pow(wp, 0.84));
        _tmpStart.copy(inst.right).multiplyScalar(-3.1);
        _tmpStart.y = 1.45;
        _tmpEnd.copy(inst.right).multiplyScalar(3.1);
        _tmpEnd.y = 1.45;

        inst.vfxRig.position.lerpVectors(_tmpStart, _tmpEnd, fly * 0.88);
        _tmpVecA.copy(inst.origin).add(_tmpEnd);
        inst.vfxRig.lookAt(_tmpVecA);
        // Gentle barrel spin around the warp corridor axis for dynamic 3D vortex feel
        const spin = wp * Math.PI * 1.4;
        inst.wingA.rotation.set(0, 0, Math.PI * 0.25 + spin);
        inst.wingB.rotation.set(0, 0, -Math.PI * 0.25 + spin);
        inst.holderA.rotation.set(0, -Math.PI * 0.5, 0);
        inst.holderB.rotation.set(0, -Math.PI * 0.5, 0);
        flipX = 1;
        const sc = 4.2 + Math.sin(wp * Math.PI) * 0.5;
        inst.vfxRig.scale.set(sc * 0.92, sc * 0.92, sc * (1.1 + Math.sin(wp * Math.PI) * 0.38));
        alphaLow = 0.22;
        alphaHigh = 0.54;
        const envW = THREE.MathUtils.smoothstep(wp, 0.0, 0.16) * (1 - THREE.MathUtils.smoothstep(wp, 0.82, 1.0));
        mainOp *= envW * shimmerA * 0.98;
      } else if (phaseKey === 'cyclone') {
        // Row 6: True 3D spinning wind cyclone rings cradling the tucked 360° somersault!
        const cp = (t - 1.56) / 0.28;
        emerge = THREE.MathUtils.smoothstep(cp, 0.0, 0.24);
        const envC = THREE.MathUtils.smoothstep(cp, 0.0, 0.18) * (1 - THREE.MathUtils.smoothstep(cp, 0.82, 1.0));
        inst.vfxRig.position.set(m.offset.x, m.offset.y + 1.32, m.offset.z);
        inst.vfxRig.rotation.set(0, inst.aimYaw, 0);
        inst.wingA.rotation.set(0, 0, 0);
        inst.wingB.rotation.set(0, 0, 0);
        // Horizontal waist ring + tilted tumbling flip ring matching the archer's somersault
        inst.holderA.rotation.set(-Math.PI * 0.5, 0, -cp * Math.PI * 3.0);
        inst.holderB.rotation.set(-Math.PI * 0.5 + 0.65, cp * Math.PI * 2.2, cp * Math.PI * 2.6);
        flipX = 1;
        const sc = 3.5 + Math.sin(cp * Math.PI) * 1.1;
        inst.vfxRig.scale.setScalar(sc);
        alphaLow = 0.24;
        alphaHigh = 0.56;
        mainOp *= envC * shimmerA * 0.95;
      } else if (phaseKey === 'hover') {
        // Row 7: Upright crossed 3D emerald phoenix wings flaring outward around hovering archer
        const hp = (t - 1.84) / 0.24;
        emerge = THREE.MathUtils.smoothstep(hp, 0.0, 0.25);
        const envH = THREE.MathUtils.smoothstep(hp, 0.0, 0.20) * (1 - THREE.MathUtils.smoothstep(hp, 0.82, 1.0));
        inst.vfxRig.position.set(m.offset.x, m.offset.y + 1.62, m.offset.z);
        inst.vfxRig.rotation.set(0, inst.aimYaw, 0);
        inst.wingA.rotation.set(0, 0, 0);
        inst.wingB.rotation.set(0, 0, 0);
        inst.holderA.rotation.set(0, 0, 0);
        inst.holderB.rotation.set(0, Math.PI * 0.5, 0);
        flipX = 1;
        const sc = 4.0 + hp * 0.95;
        inst.vfxRig.scale.setScalar(sc);
        alphaLow = 0.25;
        alphaHigh = 0.58;
        mainOp *= envH * shimmerA * 0.94;
      } else if (phaseKey === 'dive') {
        // Row 8: Giant Emerald Phoenix plunging NOSE-FIRST along true 3D trajectory into crater!
        const dp = (t - 2.08) / 0.28;
        emerge = THREE.MathUtils.smoothstep(dp, 0.0, 0.22);
        const envD = THREE.MathUtils.smoothstep(dp, 0.0, 0.16) * (1 - THREE.MathUtils.smoothstep(dp, 0.84, 1.0));
        const easeD = dp * dp;
        _tmpStart.set(0, 5.4, 0);
        _tmpEnd.set(localImpactX, localImpactY + 0.35, localImpactZ);
        inst.vfxRig.position.lerpVectors(_tmpStart, _tmpEnd, easeD);
        // Point +Z straight into the world ground crater
        _tmpVecA.copy(inst.origin).add(_tmpEnd);
        inst.vfxRig.lookAt(_tmpVecA);
        // X-crossed volumetric wing planes so the phoenix reads lush from behind, side & top!
        const diveFlutter = Math.sin(t * 28.0) * 0.10;
        inst.wingA.rotation.set(0, 0, Math.PI * 0.25 + diveFlutter);
        inst.wingB.rotation.set(0, 0, -Math.PI * 0.25 - diveFlutter);
        inst.holderA.rotation.set(0, -Math.PI * 0.5, 0);
        inst.holderB.rotation.set(0, -Math.PI * 0.5, 0);
        // Rotate native Row 8 dive phoenix (-117.3 deg) exactly onto +X (-> +Z toward impactTarget)!
        inst.quadMainA.rotation.z = DIVE_PHOENIX_ALIGN_Z;
        inst.quadMainB.rotation.z = DIVE_PHOENIX_ALIGN_Z;
        inst.quadGlowA.rotation.z = DIVE_PHOENIX_ALIGN_Z;
        inst.quadGlowB.rotation.z = DIVE_PHOENIX_ALIGN_Z;
        flipX = 1;
        const sc = 5.0 + dp * 1.65;
        inst.vfxRig.scale.set(sc, sc, sc * 1.24);
        alphaLow = 0.24;
        alphaHigh = 0.56;
        mainOp *= envD * shimmerA * 0.98;
      } else {
        // Row 9: Upright crossed 3D emerald crown explosion standing flush at impactTarget!
        const sp = Math.min(1, (t - 2.36) / 0.44);
        emerge = THREE.MathUtils.smoothstep(sp, 0.0, 0.18);
        const envS = THREE.MathUtils.smoothstep(sp, 0.0, 0.12);
        const sc = 6.4 + sp * 2.8;
        inst.vfxRig.position.set(localImpactX, localImpactY + sc * 0.34, localImpactZ);
        inst.vfxRig.rotation.set(0, inst.aimYaw + sp * 0.2, 0);
        inst.wingA.rotation.set(0, 0, 0);
        inst.wingB.rotation.set(0, 0, 0);
        inst.holderA.rotation.set(0, 0, 0);
        inst.holderB.rotation.set(0, Math.PI * 0.5, 0);
        flipX = 1;
        inst.vfxRig.scale.setScalar(sc);
        alphaLow = 0.24;
        alphaHigh = 0.55;
        mainOp *= envS * Math.max(0, 1 - sp * 0.55) * shimmerA;
      }

      const mU = inst.spriteMainMat.uniforms;
      mU.uFrameA.value = frameA;
      mU.uFrameB.value = frameB;
      mU.uBlend.value = blend;
      mU.uFlipX.value = flipX;
      mU.uOpacity.value = mainOp;
      mU.uAlphaLow.value = alphaLow;
      mU.uAlphaHigh.value = alphaHigh;
      mU.uTime.value = t;
      mU.uEmerge.value = emerge;
      mU.uShimmer.value = shimmerA;

      const gU = inst.spriteGlowMat.uniforms;
      gU.uFrameA.value = frameA;
      gU.uFrameB.value = frameB;
      gU.uBlend.value = blend;
      gU.uFlipX.value = flipX;
      // Glow leads slightly early during the opening dash so green mist radiance swells before crisp shape
      const glowLeadOp = phaseKey === 'dash'
        ? (this.sheetReady ? fadeOut * THREE.MathUtils.smoothstep(t, 0.0, 0.24) * 0.85 : 0)
        : mainOp;
      gU.uOpacity.value = Math.max(mainOp, glowLeadOp) * 0.74;
      gU.uAlphaLow.value = 0.06;
      gU.uAlphaHigh.value = 0.50;
      gU.uTime.value = t;
      gU.uEmerge.value = Math.min(1, emerge * 1.25 + 0.12);
      gU.uShimmer.value = shimmerGlow;

      // Soft dual-tone atmospheric bloom sheaths hugging every flying sprite frame
      const bloomPulse = 0.90 + Math.sin(t * 14.0) * 0.10;
      const isProjectile =
        phaseKey === 'dash' ||
        phaseKey === 'volley_left' ||
        phaseKey === 'volley_right' ||
        phaseKey === 'warp_pierce' ||
        phaseKey === 'dive';
      const bloomLead = phaseKey === 'dash'
        ? (this.sheetReady ? fadeOut * THREE.MathUtils.smoothstep(t, 0.0, 0.26) * 0.76 : 0)
        : mainOp;
      const bloomBase = Math.max(mainOp, bloomLead);
      inst.projBloomDarkMat.opacity = bloomBase * (isProjectile ? 0.46 : 0.36) * bloomPulse * shimmerA;
      inst.projBloomLightMat.opacity = bloomBase * (isProjectile ? 0.62 : 0.46) * bloomPulse * shimmerGlow;

      // Character-hugging atmospheric dark-green + light-green aura layers (gradual beat-1 swell + shimmer)
      const charVisible = !m.isInvisibleWarp;
      const auraAttackBoost =
        phaseKey === 'volley_left' || phaseKey === 'volley_right' || phaseKey === 'hover' || phaseKey === 'dive'
          ? 1.24
          : phaseKey === 'slam'
            ? 1.05
            : 1.0;
      const charAuraEnv = THREE.MathUtils.smoothstep(t, 0.0, 0.32) * fadeOut * (charVisible ? 1 : 0.35);
      const auraShimmer = 0.84 + 0.16 * Math.sin(t * 19.5) * Math.cos(t * 8.0);
      const auraPulse = 0.92 + Math.sin(t * 11.5) * 0.09;
      const cX = m.offset.x;
      const cY = m.offset.y;
      const cZ = m.offset.z;

      const openAuraScale = 0.72 + THREE.MathUtils.smoothstep(t, 0.0, 0.34) * 0.28;
      inst.charHaloOuter.position.set(cX, cY + 1.18, cZ);
      inst.charHaloInner.position.set(cX, cY + 1.22, cZ);
      if (camera) {
        inst.charHaloOuter.quaternion.copy(camera.quaternion);
        inst.charHaloInner.quaternion.copy(camera.quaternion);
      }
      inst.charHaloOuter.scale.setScalar((0.92 + auraAttackBoost * 0.22) * auraPulse * openAuraScale);
      inst.charHaloInner.scale.setScalar((0.70 + auraAttackBoost * 0.16) * auraPulse * openAuraScale);
      (inst.charHaloOuter.material as THREE.MeshBasicMaterial).opacity = charAuraEnv * 0.54 * auraShimmer;
      (inst.charHaloInner.material as THREE.MeshBasicMaterial).opacity = charAuraEnv * 0.60 * auraAttackBoost * 0.86 * shimmerGlow;

      inst.charAuraCylinder.position.set(cX, cY + 1.35, cZ);
      inst.charAuraCylinder.rotation.y = t * 3.8;
      inst.charAuraCylinder.scale.set(
        (0.88 + auraAttackBoost * 0.14) * auraPulse * openAuraScale,
        0.95 + (m.phase === 'somersault_up' ? 0.28 : 0),
        (0.88 + auraAttackBoost * 0.14) * auraPulse * openAuraScale,
      );
      const spCylU = (inst.charAuraCylinder.material as THREE.ShaderMaterial).uniforms;
      spCylU.uScrollY.value = (t * 1.45) % 1;
      spCylU.uOpacity.value = charAuraEnv * 0.62 * auraShimmer;

      inst.charGroundGlow.position.set(cX, Math.max(0.06, cY * 0.04 + 0.06), cZ);
      inst.charGroundGlow.scale.setScalar((0.95 + auraAttackBoost * 0.2) * auraPulse * openAuraScale);
      (inst.charGroundGlow.material as THREE.MeshBasicMaterial).opacity = charAuraEnv * 0.64 * auraShimmer;

      // Ground-projected slam echo plane for 3D radial splash during Row 9
      if (phaseKey === 'slam' && this.sheetReady) {
        const sp = Math.min(1, (t - 2.36) / 0.44);
        const slamIn = THREE.MathUtils.smoothstep(sp, 0.0, 0.12);
        inst.spriteGroundSlam.position.set(localImpactX, localImpactY + 0.12, localImpactZ);
        inst.spriteGroundSlam.scale.setScalar(6.5 + Math.pow(sp, 0.55) * 6.8);
        inst.spriteGroundSlam.rotation.y = inst.aimYaw;
        const sU = inst.spriteGroundSlamMat.uniforms;
        sU.uFrameA.value = frameA;
        sU.uFrameB.value = frameB;
        sU.uBlend.value = blend;
        sU.uFlipX.value = 1;
        sU.uOpacity.value = slamIn * (1 - sp * 0.72) * 0.78 * shimmerGlow;
        sU.uAlphaLow.value = 0.28;
        sU.uAlphaHigh.value = 0.62;
        sU.uTime.value = t;
        sU.uEmerge.value = emerge;
        sU.uShimmer.value = shimmerGlow;
      } else {
        inst.spriteGroundSlamMat.uniforms.uOpacity.value = 0;
      }

      // Vertical warp portal rings on departure (left) & arrival (right) flanks
      const pLU = (inst.portalRingLeft.material as THREE.ShaderMaterial).uniforms;
      const pRU = (inst.portalRingRight.material as THREE.ShaderMaterial).uniforms;
      pLU.uTime.value = t;
      pRU.uTime.value = t;
      if (t >= 0.86 && t <= 1.28) {
        const wp = (t - 0.86) / 0.42;
        const leftEnv = Math.sin(Math.min(1, wp / 0.58) * Math.PI);
        const rightEnv = wp > 0.32 ? Math.sin(((wp - 0.32) / 0.68) * Math.PI) : 0;

        inst.portalRingLeft.position.copy(inst.right).multiplyScalar(-3.2);
        inst.portalRingLeft.position.y = 1.42;
        inst.portalRingLeft.lookAt(_tmpVecA.copy(inst.origin).addScaledVector(inst.right, 3.2).setY(inst.origin.y + 1.42));
        inst.portalRingLeft.scale.setScalar(0.55 + leftEnv * 0.95);
        pLU.uOpacity.value = Math.max(0, leftEnv) * 0.84;

        inst.portalRingRight.position.copy(inst.right).multiplyScalar(3.2);
        inst.portalRingRight.position.y = 1.42;
        inst.portalRingRight.lookAt(_tmpVecA.copy(inst.origin).addScaledVector(inst.right, -3.2).setY(inst.origin.y + 1.42));
        inst.portalRingRight.scale.setScalar(0.55 + rightEnv * 0.95);
        pRU.uOpacity.value = Math.max(0, rightEnv) * 0.90;
      } else {
        pLU.uOpacity.value = 0;
        pRU.uOpacity.value = 0;
      }

      // Target impact flash & expanding ring triggered when volleys and dive slam strike!
      const hitBurstL = t >= 0.66 && t <= 0.96 ? 1 - (t - 0.66) / 0.30 : 0;
      const hitBurstR = t >= 1.34 && t <= 1.64 ? 1 - (t - 1.34) / 0.30 : 0;
      const hitBurstS = t >= 2.35 && t <= 2.74 ? 1 - (t - 2.35) / 0.39 : 0;
      const hitStrength = Math.max(hitBurstL * 0.72, hitBurstR * 0.72, hitBurstS * 1.15);
      const hitRU = (inst.impactHitRing.material as THREE.ShaderMaterial).uniforms;
      hitRU.uTime.value = t;
      if (hitStrength > 0.01) {
        inst.impactFlashOrb.position.set(localImpactX, localImpactY + 1.15, localImpactZ);
        if (camera) inst.impactFlashOrb.quaternion.copy(camera.quaternion);
        inst.impactFlashOrb.scale.setScalar(0.75 + (1 - Math.min(1, hitStrength)) * 1.9 + hitBurstS * 1.2);
        (inst.impactFlashOrb.material as THREE.MeshBasicMaterial).opacity = Math.min(0.95, hitStrength * 0.82);

        const ringP = hitBurstS > 0 ? 1 - hitBurstS : hitBurstR > 0 ? 1 - hitBurstR : 1 - hitBurstL;
        inst.impactHitRing.position.set(localImpactX, localImpactY + 0.14, localImpactZ);
        inst.impactHitRing.scale.setScalar(1.1 + ringP * (hitBurstS > 0 ? 8.8 : 4.2));
        hitRU.uOpacity.value = (1 - ringP) * 0.92;
      } else {
        (inst.impactFlashOrb.material as THREE.MeshBasicMaterial).opacity = 0;
        hitRU.uOpacity.value = 0;
      }

      // ---- Physical 3D Arrows & Volumetric Accents ----
      this.updateVolleyArrows(inst, t, 0, 0.58, -3.2);
      this.updateVolleyArrows(inst, t, 3, 1.26, 3.2);

      const wAU = (inst.waistRingA.material as THREE.ShaderMaterial).uniforms;
      const wBU = (inst.waistRingB.material as THREE.ShaderMaterial).uniforms;
      wAU.uTime.value = t;
      wBU.uTime.value = t;
      if (t >= 1.78 && t <= 2.16) {
        const ap = (t - 1.78) / 0.38;
        const env = Math.sin(ap * Math.PI);
        inst.waistRingA.position.set(m.offset.x, m.offset.y + 1.15, m.offset.z);
        inst.waistRingB.position.set(m.offset.x, m.offset.y + 1.55, m.offset.z);
        inst.waistRingA.rotation.set(0.16, t * 8, 0.12);
        inst.waistRingB.rotation.set(-0.16, -t * 7, -0.10);
        wAU.uOpacity.value = env * 0.84;
        wBU.uOpacity.value = env * 0.72;
      } else {
        wAU.uOpacity.value = 0;
        wBU.uOpacity.value = 0;
      }

      const windU = (inst.windRingAoE.material as THREE.ShaderMaterial).uniforms;
      windU.uTime.value = t;
      if (t >= 1.66 && t <= 2.12) {
        const rp = (t - 1.66) / 0.46;
        inst.windRingAoE.position.set(m.offset.x, m.offset.y + 1.35, m.offset.z);
        inst.windRingAoE.scale.setScalar(1.0 + rp * 7.6);
        windU.uOpacity.value = (1 - rp) * 0.86;
      } else {
        windU.uOpacity.value = 0;
      }

      if (t >= 2.08 && t <= 2.38) {
        const dp = (t - 2.08) / 0.30;
        const diveEnv = THREE.MathUtils.smoothstep(dp, 0.0, 0.18) * (1 - THREE.MathUtils.smoothstep(dp, 0.78, 1.0));
        inst.diveArrowGroup.visible = true;
        inst.diveArrowGroup.position.set(
          THREE.MathUtils.lerp(0, localImpactX, Math.min(1, dp)),
          THREE.MathUtils.lerp(5.2, localImpactY + 0.35, Math.min(1, dp * dp)),
          THREE.MathUtils.lerp(0, localImpactZ, Math.min(1, dp)),
        );
        inst.diveArrowGroup.lookAt(
          _tmpVecA.set(inst.impactTarget.x, inst.impactTarget.y + 0.35, inst.impactTarget.z),
        );
        inst.diveArrowGroup.scale.setScalar(0.9 + Math.min(1, dp) * 0.3);
        const shimmerD = 0.86 + 0.14 * Math.sin(t * 24.0);
        inst.diveArrowGroup.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = diveEnv * shimmerD * 0.92;
          }
        });
      } else {
        inst.diveArrowGroup.visible = false;
      }

      const gRingU = (inst.groundRing.material as THREE.ShaderMaterial).uniforms;
      gRingU.uTime.value = t;
      if (t >= 2.34) {
        const sp = Math.min(1, (t - 2.34) / 0.46);
        const gIn = THREE.MathUtils.smoothstep(sp, 0.0, 0.12);
        inst.groundFracture.position.set(localImpactX, localImpactY + 0.05, localImpactZ);
        inst.groundFracture.scale.setScalar(2.0 + Math.pow(sp, 0.58) * 13.5);
        (inst.groundFracture.material as THREE.MeshBasicMaterial).opacity = gIn * (1 - sp * 0.85) * 0.66;

        inst.groundRing.position.set(localImpactX, localImpactY + 0.10, localImpactZ);
        inst.groundRing.scale.setScalar(1.4 + Math.pow(sp, 0.62) * 11.2);
        gRingU.uOpacity.value = gIn * (1 - sp) * 0.94 * shimmerA;
      } else {
        (inst.groundFracture.material as THREE.MeshBasicMaterial).opacity = 0;
        gRingU.uOpacity.value = 0;
      }

      // Realistic tri-light setup with gradual beat-1 ramp & organic shimmer flicker
      const lightOpenRamp = THREE.MathUtils.smoothstep(t, 0.0, 0.28);
      const lightFlicker = 0.85 + 0.15 * Math.sin(t * 22.5 + Math.cos(t * 10.5));
      inst.keyLight.position.set(inst.vfxRig.position.x, inst.vfxRig.position.y + 0.45, inst.vfxRig.position.z);
      inst.keyLight.intensity = keyIntensity * 1.28 * lightOpenRamp * lightFlicker;
      inst.bounceLight.position.set(anchorX, Math.max(0.4, localImpactY + 0.65), anchorZ);
      inst.bounceLight.intensity = bounceIntensity * 1.38 * lightOpenRamp * lightFlicker;
      inst.charAuraLight.position.set(m.offset.x, m.offset.y + 1.55, m.offset.z);
      inst.charAuraLight.intensity = charAuraEnv * (5.2 + auraAttackBoost * 2.4) * lightFlicker;

      // Orbiting emerald wind sparks
      if (inst.sparkMesh.material instanceof THREE.MeshBasicMaterial) {
        inst.sparkMesh.material.opacity = charAuraEnv * 0.88 * shimmerA;
      }
      const isSlam = t >= 2.34;
      const slamT = isSlam ? Math.min(1, (t - 2.34) / 0.46) : 0;
      const seeds = inst.sparkSeeds;
      for (let k = 0; k < inst.sparkCount; k++) {
        const phase = seeds[k * 5 + 0];
        const rBase = seeds[k * 5 + 1];
        const hOff = seeds[k * 5 + 2];
        const spd = seeds[k * 5 + 3];
        const size = seeds[k * 5 + 4] * (charAuraEnv * (isSlam ? 1.25 : 1.0));
        const ang = phase + t * spd * (isSlam ? 1.5 : 1.0);
        const r = isSlam ? rBase + slamT * 8.4 : rBase * (t >= 1.56 ? 1.15 : 0.85);
        const yPos = isSlam
          ? Math.max(0.18, hOff * 0.42 + Math.sin(slamT * Math.PI) * 2.0)
          : anchorY - 1.1 + ((hOff + t * 1.9) % 3.2);

        _tmpVecB.set(anchorX + Math.cos(ang) * r, yPos, anchorZ + Math.sin(ang) * r);
        _tmpEuler.set(ang * 0.5, -ang, t * 5.2 + phase);
        _tmpQuat.setFromEuler(_tmpEuler);
        _tmpScale.setScalar(Math.max(0.01, size));
        _tmpMat4.compose(_tmpVecB, _tmpQuat, _tmpScale);
        inst.sparkMesh.setMatrixAt(k, _tmpMat4);
      }
      inst.sparkMesh.instanceMatrix.needsUpdate = true;

      if (inst.elapsed >= STORM_PHOENIX_DURATION) {
        inst.options.onComplete?.();
        this.disposeInstance(inst);
        this.activeInstances.splice(i, 1);
      }
    }
  }

  private updateVolleyArrows(
    inst: ActiveStormPhoenix,
    t: number,
    startIdx: number,
    spawnT: number,
    sideOffset: number,
  ): void {
    const localImpactX = inst.impactTarget.x - inst.origin.x;
    const localImpactY = inst.impactTarget.y - inst.origin.y;
    const localImpactZ = inst.impactTarget.z - inst.origin.z;
    for (let j = 0; j < 3; j++) {
      const arrow = inst.volleyArrowGroups[startIdx + j];
      const stagger = j * 0.025;
      if (t < spawnT + stagger || t > spawnT + stagger + 0.30) {
        arrow.visible = false;
        continue;
      }
      const p = (t - (spawnT + stagger)) / 0.30;
      const fanSpread = (j - 1) * 1.35 * (1 - p * 0.72);
      _tmpVecC.copy(inst.right).multiplyScalar(sideOffset).addScaledVector(inst.forward, 1.1);
      const tx = localImpactX + inst.right.x * fanSpread;
      const tz = localImpactZ + inst.right.z * fanSpread;
      const ty = localImpactY + 1.0;
      arrow.visible = true;
      arrow.position.set(
        THREE.MathUtils.lerp(_tmpVecC.x, tx, p),
        THREE.MathUtils.lerp(1.42 + (j - 1) * 0.18, ty, p),
        THREE.MathUtils.lerp(_tmpVecC.z, tz, p),
      );
      arrow.lookAt(_tmpVecA.set(inst.origin.x + tx, inst.origin.y + ty, inst.origin.z + tz));
      const fade = THREE.MathUtils.smoothstep(p, 0.0, 0.15) * (1 - THREE.MathUtils.smoothstep(p, 0.72, 1.0));
      arrow.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = fade * 0.92;
        }
      });
    }
  }

  private disposeInstance(inst: ActiveStormPhoenix): void {
    this.scene.remove(inst.root);
    inst.keyLight.dispose();
    inst.bounceLight.dispose();
    inst.charAuraLight.dispose();
    inst.spriteMainMat.dispose();
    inst.spriteGlowMat.dispose();
    inst.spriteGroundSlamMat.dispose();
    inst.projBloomDarkMat.dispose();
    inst.projBloomLightMat.dispose();
    (inst.charHaloOuter.material as THREE.Material).dispose();
    (inst.charHaloInner.material as THREE.Material).dispose();
    (inst.charAuraCylinder.material as THREE.Material).dispose();
    (inst.charGroundGlow.material as THREE.Material).dispose();
    (inst.portalRingLeft.material as THREE.Material).dispose();
    (inst.portalRingRight.material as THREE.Material).dispose();
    (inst.impactFlashOrb.material as THREE.Material).dispose();
    (inst.impactHitRing.material as THREE.Material).dispose();
    (inst.waistRingA.material as THREE.Material).dispose();
    (inst.waistRingB.material as THREE.Material).dispose();
    (inst.groundRing.material as THREE.Material).dispose();
    (inst.groundFracture.material as THREE.Material).dispose();
    (inst.windRingAoE.material as THREE.Material).dispose();
    for (const grp of inst.volleyArrowGroups) {
      grp.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material;
          if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
          else mat.dispose();
        }
      });
    }
    inst.diveArrowGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
        else mat.dispose();
      }
    });
    if (inst.sparkMesh.material instanceof THREE.Material) {
      inst.sparkMesh.material.dispose();
    }
    inst.sparkMesh.dispose();
  }

  public dispose(): void {
    for (const inst of this.activeInstances) {
      this.disposeInstance(inst);
    }
    this.activeInstances.length = 0;
    this.sheetTex?.dispose();
    this.sheetTex = null;
    this.fallbackTex.dispose();
    this.crownTex.dispose();
    this.flashTex.dispose();
    this.dualAuraTex.dispose();
    this.swirlCylinderTex.dispose();
    this.spritePlaneGeo.dispose();
    this.projBloomDarkGeo.dispose();
    this.projBloomLightGeo.dispose();
    this.groundSlamPlaneGeo.dispose();
    this.flashOrbGeo.dispose();
    this.charHaloGeo.dispose();
    this.charAuraCylGeo.dispose();
    this.charGroundGlowGeo.dispose();
    this.arrowGlowGeo.dispose();
    this.portalRingGeo.dispose();
    this.waistRingGeo.dispose();
    this.groundRingGeo.dispose();
    this.crownGeo.dispose();
    this.windRingAoEGeo.dispose();
    this.arrowHeadGeo.dispose();
    this.arrowShaftGeo.dispose();
    this.arrowFinGeo.dispose();
    this.sparkGeo.dispose();
  }
}
