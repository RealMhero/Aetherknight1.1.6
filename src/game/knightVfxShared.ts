import * as THREE from 'three';
import {
  type MageVfxQuality,
  createCurvedVolumetricShellGeo,
  createDynamicRibbonGeo,
  createFresnelVoidShellMat,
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
  dampAngle,
  easeInOutSine,
  easeOutCubic,
  ensureMageSheetLoaded,
  evalQuadraticBezier,
  loadMageSpriteSheetTexture,
  populateVolumetricBoltGeo,
  resolveVecOrPos,
  smoothstep01,
  updateDynamicCurveRibbon,
} from './mageVfxShared';

export type KnightVfxQuality = MageVfxQuality;

export const KNIGHT_SHEET_FRAMES = 80;
export const KNIGHT_CELL_ASPECT = 288 / 172.8;

/**
 * Exact visual palettes sampled directly from the 3 reference artwork sheets:
 * - Lv.35: Solar Gold + Sky-Cyan dual-tone blades/waves + dark basalt debris
 * - Lv.40: Blazing Solar Gold & Molten Amber + Storm Slate Clouds + Cyan clash blade
 * - Lv.50: Electric Sky-Blue & Sapphire-White + subtle Pale Gold lightning sparks
 */
export const KNIGHT_VFX_PALETTE = {
  goldDeep: 0x92400e,
  goldMid: 0xf59e0b,
  goldBright: 0xfbbf24,
  goldCore: 0xfef08a,
  amberWarm: 0xfde68a,
  emeraldMint: 0x6ee7b7,
  aquaMist: 0x99f6e4,
  sapphireDeep: 0x1e3a8a,
  cyanDeep: 0x0284c7,
  cyanMid: 0x06b6d4,
  cyanBright: 0x38bdf8,
  cyanCore: 0x7dd3fc,
  iceWhite: 0xf0f9ff,
  slateSteel: 0x94a3b8,
  stormDark: 0x1e293b,
  stormMid: 0x334155,
  rockDark: 0x292524,
  rockMid: 0x44403c,
} as const;

export {
  createCurvedVolumetricShellGeo,
  createDynamicRibbonGeo,
  createFresnelVoidShellMat,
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
  dampAngle,
  easeInOutSine,
  easeOutCubic,
  ensureMageSheetLoaded as ensureKnightSheetLoaded,
  evalQuadraticBezier,
  loadMageSpriteSheetTexture as loadKnightSpriteSheetTexture,
  populateVolumetricBoltGeo,
  resolveVecOrPos,
  smoothstep01,
  updateDynamicCurveRibbon,
};

/**
 * Selects the nearest alive target strictly within maxRadius of origin (never chasing distant mobs).
 */
export function findNearestTargetInRadius<T extends { position: THREE.Vector3; state?: string }>(
  origin: THREE.Vector3,
  maxRadius: number,
  tracked?: T | null,
  targets?: T[],
): T | null {
  const maxSq = maxRadius * maxRadius;
  if (tracked && tracked.state !== 'dead') {
    const dx = tracked.position.x - origin.x;
    const dz = tracked.position.z - origin.z;
    if (dx * dx + dz * dz <= maxSq) return tracked;
  }
  if (!targets || targets.length === 0) return null;
  let best: T | null = null;
  let bestSq = maxSq;
  for (let i = 0; i < targets.length; i++) {
    const m = targets[i];
    if (!m || m.state === 'dead') continue;
    const dx = m.position.x - origin.x;
    const dz = m.position.z - origin.z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestSq) {
      bestSq = dSq;
      best = m;
    }
  }
  return best;
}

/**
 * Seamless additive radial light pool locked to groundY to bounce VFX glow naturally onto terrain.
 */
export function createKnightSoftGlowPoolMat(
  outerHex: number,
  coreHex: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOuter: { value: new THREE.Color(outerHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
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
      uniform vec3 uOuter;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float pulse = 0.92 + 0.08 * sin(uTime * 11.0 - r * 7.0);
        float core = exp(-r * r * 5.2);
        float halo = pow(max(1.0 - r, 0.0), 2.1);
        float a = (core * 0.55 + halo * 0.45) * pulse * uOpacity;
        if (a <= 0.003) discard;
        vec3 col = mix(uOuter, uCore, clamp(core * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.9)), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Soft volumetric vertical/diagonal lightning beam pillar shader with crisp hot core and feathered rim.
 * Used for Lv.35 crater eruption, Lv.40 sky thunder column, and Lv.50 triple vertical/diagonal beams.
 */
export function createKnightLightPillarMat(
  outerHex: number,
  coreHex: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOuter: { value: new THREE.Color(outerHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uCoreColorMix: { value: 0.0 },
      uAltOuter: { value: new THREE.Color(outerHex) },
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
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 0.0, 1.0);
        vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uOuter;
      uniform vec3 uAltOuter;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uCoreColorMix;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        if (uOpacity <= 0.002) discard;
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
        float coreAxis = pow(max(ndv, 0.0), 1.55);
        float hotCenter = pow(max(ndv, 0.0), 3.6);
        float vFade = smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float streak = 0.72 + 0.28 * sin(vUv.x * 25.13 + uTime * 11.0) * sin(vUv.y * 14.0 - uTime * 18.0);
        float a = (coreAxis * 0.75 + hotCenter * 0.45) * vFade * streak * uOpacity;
        if (a <= 0.003) discard;
        vec3 outerC = mix(uOuter, uAltOuter, clamp(uCoreColorMix, 0.0, 1.0));
        vec3 col = mix(outerC, uCore, clamp(hotCenter * 0.92, 0.0, 1.0));
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.96)), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Procedural 3D Starburst Plasma Flare shader — zero box edges, razor-sharp radial rays
 * matching the clash flashes in Lv.35 (f15), Lv.40 (r1 c4..c8), and Lv.50 (f14..f18).
 */
export function createKnightStarburstMat(
  outerHex: number,
  coreHex: number,
  rayCount = 8,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOuter: { value: new THREE.Color(outerHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uRays: { value: rayCount },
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
      uniform vec3 uOuter;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uRays;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float ang = atan(p.y, p.x);
        float primaryRay = pow(max(abs(cos(ang * (uRays * 0.5) + uTime * 0.8)), 0.0), 10.0);
        float secRay = pow(max(abs(cos(ang * (uRays * 0.5) + 0.785 - uTime * 0.5)), 0.0), 14.0) * 0.65;
        float rayEnv = pow(max(1.0 - r, 0.0), 1.65);
        float core = exp(-r * r * 14.0);
        float halo = exp(-r * r * 4.2) * 0.45;
        float a = (core * 1.15 + halo + (primaryRay + secRay) * rayEnv * 0.92) * uOpacity;
        if (a <= 0.003) discard;
        vec3 col = mix(uOuter, uCore, clamp(core * 0.95 + primaryRay * 0.45, 0.0, 1.0));
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.98)), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Swirling dark thunderhead vortex ring with warm golden inner lightning rim (NormalBlending, feathered edge).
 * Recreates the iconic Lv.40 sky storm clouds seamlessly with ZERO rectangular box borders!
 */
export function createStormCloudVortexMat(
  cloudHex: number,
  rimHex: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCloud: { value: new THREE.Color(cloudHex) },
      uRim: { value: new THREE.Color(rimHex) },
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
      uniform vec3 uCloud;
      uniform vec3 uRim;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float ang = atan(p.y, p.x);
        float swirl = ang + r * 3.8 - uTime * 2.2;
        vec2 np = vec2(cos(swirl) * r * 3.6, sin(swirl) * r * 3.6);
        float n = vnoise(np) * 0.62 + vnoise(np * 2.3 + vec2(uTime * 0.6, -uTime * 0.4)) * 0.38;

        // Soft feathered donut/eye-of-the-storm cloud silhouette
        float outerFade = smoothstep(0.98, 0.54, r + (n - 0.5) * 0.24);
        float innerEye = smoothstep(0.12, 0.34, r);
        float cloudBody = outerFade * innerEye * (0.62 + 0.52 * n);

        // Glowing golden-white rim right along inner eye where lightning drops
        float rimGlow = exp(-pow((r - 0.28) * 6.5, 2.0)) * (0.7 + 0.4 * n);
        float alpha = clamp((cloudBody * 0.86 + rimGlow * 0.42) * uOpacity, 0.0, 0.94);
        if (alpha <= 0.004) discard;

        vec3 col = mix(uCloud * (0.72 + 0.48 * n), uRim, clamp(rimGlow * 1.15, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Crisp glowing circular lightning magic rune ring on ground (Lv.40 & Lv.50 endings).
 */
export function createKnightRuneRingMat(
  outerHex: number,
  coreHex: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOuter: { value: new THREE.Color(outerHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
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
      uniform vec3 uOuter;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float ang = atan(p.y, p.x);
        float wobble = sin(ang * 14.0 + uTime * 9.0) * 0.012 + cos(ang * 7.0 - uTime * 6.0) * 0.008;
        float ringMain = exp(-pow((r - 0.78 + wobble) * 18.0, 2.0));
        float ringInner = exp(-pow((r - 0.52 - wobble) * 20.0, 2.0)) * 0.68;
        float halo = exp(-pow((r - 0.78) * 5.2, 2.0)) * 0.35;
        float spokes = pow(max(abs(sin(ang * 4.0 + uTime * 0.6)), 0.0), 18.0) * smoothstep(0.2, 0.5, r) * smoothstep(0.86, 0.72, r) * 0.55;
        float a = (ringMain + ringInner + halo + spokes) * uOpacity;
        if (a <= 0.003) discard;
        vec3 col = mix(uOuter, uCore, clamp(ringMain * 0.78 + ringInner * 0.55, 0.0, 1.0));
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.96)), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Generates a realistic cracked-earth dark scorched crater texture (NormalBlending)
 * so ground impacts sit physically into terrain just like the 3 reference sheets.
 */
export function createKnightCraterDecalTexture(glowCss: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // Dark scorched center soil/shadow
  const scorch = ctx.createRadialGradient(cx, cy, 8, cx, cy, size * 0.45);
  scorch.addColorStop(0.0, 'rgba(18, 16, 14, 0.88)');
  scorch.addColorStop(0.45, 'rgba(28, 25, 23, 0.58)');
  scorch.addColorStop(0.78, 'rgba(41, 37, 36, 0.22)');
  scorch.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = scorch;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  const count = 14;
  for (let i = 0; i < count; i++) {
    const baseAng = (i / count) * Math.PI * 2;
    // Outer dark rock fissure
    ctx.strokeStyle = 'rgba(10, 10, 12, 0.92)';
    ctx.lineWidth = i % 2 === 0 ? 7.5 : 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(Math.cos(baseAng) * 14, Math.sin(baseAng) * 14);
    for (let s = 1; s <= 5; s++) {
      const dist = 14 + s * 39;
      const jitter = (((i * 19 + s * 29) % 13) - 6) * 0.042;
      ctx.lineTo(Math.cos(baseAng + jitter) * dist, Math.sin(baseAng + jitter) * dist);
    }
    ctx.stroke();

    // Inner glowing crack vein
    ctx.strokeStyle = glowCss;
    ctx.lineWidth = i % 2 === 0 ? 2.6 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(baseAng) * 14, Math.sin(baseAng) * 14);
    for (let s = 1; s <= 4; s++) {
      const dist = 14 + s * 36;
      const jitter = (((i * 19 + s * 29) % 13) - 6) * 0.042;
      ctx.lineTo(Math.cos(baseAng + jitter) * dist, Math.sin(baseAng + jitter) * dist);
    }
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a stylized glowing ground lightning-fissure + rune shockwave texture
 * locked strictly to groundY for crisp 3D spatial grounding.
 */
export function createKnightLightningDecalTexture(
  primaryCss: string,
  secondaryCss: string,
  ringCount = 2,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, size * 0.48);
  grad.addColorStop(0.0, secondaryCss);
  grad.addColorStop(0.32, primaryCss);
  grad.addColorStop(0.75, 'rgba(6, 182, 212, 0.1)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  for (let r = 0; r < ringCount; r++) {
    const rad = r === 0 ? size * 0.41 : size * 0.28;
    ctx.strokeStyle = r === 0 ? primaryCss : secondaryCss;
    ctx.lineWidth = r === 0 ? 4.5 : 3;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.stroke();
  }

  const crackCount = 12;
  for (let i = 0; i < crackCount; i++) {
    const baseAng = (i / crackCount) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? secondaryCss : primaryCss;
    ctx.lineWidth = i % 2 === 0 ? 3.2 : 2.1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(baseAng) * 26, Math.sin(baseAng) * 26);
    for (let s = 1; s <= 5; s++) {
      const dist = 26 + s * 36;
      const jitter = (((i * 17 + s * 31) % 11) - 5) * 0.045;
      const a = baseAng + jitter;
      ctx.lineTo(Math.cos(a) * dist, Math.sin(a) * dist);
    }
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Instanced 3D tumbling basalt rock debris pool reproducing the explosive flying rocks
 * seen in Lv.35 (Rows 3, 5, 7–8), Lv.40 (Rows 5–6), and Lv.50 (Rows 7–8).
 */
export interface KnightDebrisSystem {
  mesh: THREE.InstancedMesh;
  count: number;
  active: boolean;
  origins: Float32Array;
  vels: Float32Array;
  rots: Float32Array;
  baseScales: Float32Array;
  birthTimes: Float32Array;
  lifeTimes: Float32Array;
}

const _debMat = new THREE.Matrix4();
const _debPos = new THREE.Vector3();
const _debQuat = new THREE.Quaternion();
const _debEuler = new THREE.Euler();
const _debScale = new THREE.Vector3();

export function createKnightDebrisSystem(
  geo: THREE.BufferGeometry,
  count: number,
  colorHex = KNIGHT_VFX_PALETTE.rockDark,
): KnightDebrisSystem {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.92,
    metalness: 0.08,
    emissive: 0x09090b,
    emissiveIntensity: 0.15,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;

  const baseScales = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    baseScales[i] = 0.55 + Math.random() * 1.15;
    _debMat.makeScale(0, 0, 0);
    mesh.setMatrixAt(i, _debMat);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return {
    mesh,
    count,
    active: false,
    origins: new Float32Array(count * 3),
    vels: new Float32Array(count * 3),
    rots: new Float32Array(count * 3),
    baseScales,
    birthTimes: new Float32Array(count).fill(-99),
    lifeTimes: new Float32Array(count).fill(0.9),
  };
}

export function triggerKnightDebrisBurst(
  sys: KnightDebrisSystem,
  centerX: number,
  groundY: number,
  centerZ: number,
  nowTime: number,
  startIdx: number,
  burstCount: number,
  speedMin: number,
  speedMax: number,
  upMin: number,
  upMax: number,
  spreadRadius = 0.9,
  lifeSec = 0.95,
): void {
  sys.active = true;
  sys.mesh.visible = true;
  for (let k = 0; k < burstCount; k++) {
    const i = (startIdx + k) % sys.count;
    const ang = (k / burstCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const r = Math.random() * spreadRadius;
    const spd = speedMin + Math.random() * (speedMax - speedMin);
    const up = upMin + Math.random() * (upMax - upMin);
    sys.origins[i * 3 + 0] = centerX + Math.cos(ang) * r;
    sys.origins[i * 3 + 1] = groundY + 0.14;
    sys.origins[i * 3 + 2] = centerZ + Math.sin(ang) * r;
    sys.vels[i * 3 + 0] = Math.cos(ang) * spd;
    sys.vels[i * 3 + 1] = up;
    sys.vels[i * 3 + 2] = Math.sin(ang) * spd;
    sys.rots[i * 3 + 0] = (Math.random() - 0.5) * 14;
    sys.rots[i * 3 + 1] = (Math.random() - 0.5) * 14;
    sys.rots[i * 3 + 2] = (Math.random() - 0.5) * 14;
    sys.birthTimes[i] = nowTime;
    sys.lifeTimes[i] = lifeSec * (0.78 + Math.random() * 0.44);
  }
}

export function updateKnightDebrisSystem(
  sys: KnightDebrisSystem,
  nowTime: number,
  gravity = 16.5,
): void {
  if (!sys.active) return;
  let anyAlive = false;
  for (let i = 0; i < sys.count; i++) {
    const age = nowTime - sys.birthTimes[i];
    const life = sys.lifeTimes[i];
    if (age < 0 || age >= life) {
      _debMat.makeScale(0, 0, 0);
      sys.mesh.setMatrixAt(i, _debMat);
      continue;
    }
    anyAlive = true;
    const ox = sys.origins[i * 3 + 0];
    const oy = sys.origins[i * 3 + 1];
    const oz = sys.origins[i * 3 + 2];
    const vx = sys.vels[i * 3 + 0];
    const vy = sys.vels[i * 3 + 1];
    const vz = sys.vels[i * 3 + 2];
    let py = oy + vy * age - 0.5 * gravity * age * age;
    if (py < oy - 0.05) {
      // Soft single bounce on ground
      const over = oy - 0.05 - py;
      py = oy - 0.05 + over * 0.28;
    }
    _debPos.set(ox + vx * age, py, oz + vz * age);
    _debEuler.set(
      sys.rots[i * 3 + 0] * age,
      sys.rots[i * 3 + 1] * age,
      sys.rots[i * 3 + 2] * age,
    );
    _debQuat.setFromEuler(_debEuler);
    const fade = 1 - smoothstep01(life * 0.55, life, age);
    const s = sys.baseScales[i] * fade;
    _debScale.set(s, s * 0.78, s * 1.12);
    _debMat.compose(_debPos, _debQuat, _debScale);
    sys.mesh.setMatrixAt(i, _debMat);
  }
  sys.mesh.instanceMatrix.needsUpdate = true;
  if (!anyAlive) {
    sys.active = false;
    sys.mesh.visible = false;
  }
}

export function disposeKnightDebrisSystem(sys: KnightDebrisSystem): void {
  (sys.mesh.material as THREE.Material).dispose();
}

export interface KnightSwordGeoPack {
  bladeGeo: THREE.BufferGeometry;
  fullerGeo: THREE.BufferGeometry;
  guardGeo: THREE.BufferGeometry;
  gripGeo: THREE.BufferGeometry;
  pommelGeo: THREE.BufferGeometry;
  auraShellGeo: THREE.BufferGeometry;
}

export function createKnightSwordGeoPack(): KnightSwordGeoPack {
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0);
  bladeShape.lineTo(0.068, 0.045);
  bladeShape.lineTo(0.056, 0.8);
  bladeShape.lineTo(0, 1.04);
  bladeShape.lineTo(-0.056, 0.8);
  bladeShape.lineTo(-0.068, 0.045);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2,
    steps: 1,
  });
  bladeGeo.translate(0, 0.14, -0.009);

  const fullerGeo = new THREE.BoxGeometry(0.026, 0.72, 0.032);
  fullerGeo.translate(0, 0.54, 0);

  const guardGeo = new THREE.BoxGeometry(0.32, 0.048, 0.064);
  guardGeo.translate(0, 0.12, 0);

  const gripGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.25, 10);
  gripGeo.translate(0, -0.01, 0);

  const pommelGeo = new THREE.OctahedronGeometry(0.048, 0);
  pommelGeo.translate(0, -0.15, 0);

  const auraShape = new THREE.Shape();
  auraShape.moveTo(0, -0.02);
  auraShape.lineTo(0.13, 0.09);
  auraShape.lineTo(0.105, 0.86);
  auraShape.lineTo(0, 1.24);
  auraShape.lineTo(-0.105, 0.86);
  auraShape.lineTo(-0.13, 0.09);
  auraShape.closePath();
  const auraShellGeo = new THREE.ExtrudeGeometry(auraShape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.016,
    bevelSegments: 2,
    steps: 1,
  });
  auraShellGeo.translate(0, 0.11, -0.021);

  return {
    bladeGeo,
    fullerGeo,
    guardGeo,
    gripGeo,
    pommelGeo,
    auraShellGeo,
  };
}

export interface VolumetricKnightSwordInstance {
  group: THREE.Group;
  bladeMat: THREE.MeshStandardMaterial;
  guardMat: THREE.MeshStandardMaterial;
  fullerMat: THREE.MeshStandardMaterial;
  auraMat: THREE.ShaderMaterial;
}

/**
 * Instantiates a 3D volumetric Knight greatsword (tip along +Y, length ~1.3m at scale=1)
 * with beveled steel blade, luminous fuller ridge, and soft additive plasma sheath.
 */
export function createVolumetricKnightSwordInstance(
  pack: KnightSwordGeoPack,
  opts?: {
    bladeHex?: number;
    emissiveHex?: number;
    guardHex?: number;
    auraOuterHex?: number;
    auraCoreHex?: number;
  },
): VolumetricKnightSwordInstance {
  const group = new THREE.Group();

  const bladeMat = new THREE.MeshStandardMaterial({
    color: opts?.bladeHex ?? 0xe2e8f0,
    emissive: opts?.emissiveHex ?? KNIGHT_VFX_PALETTE.cyanMid,
    emissiveIntensity: 0.78,
    metalness: 0.86,
    roughness: 0.2,
    transparent: true,
    opacity: 1,
  });

  const guardMat = new THREE.MeshStandardMaterial({
    color: opts?.guardHex ?? KNIGHT_VFX_PALETTE.goldBright,
    emissive: KNIGHT_VFX_PALETTE.goldDeep,
    emissiveIntensity: 0.58,
    metalness: 0.88,
    roughness: 0.24,
    transparent: true,
    opacity: 1,
  });

  const fullerMat = new THREE.MeshStandardMaterial({
    color: opts?.auraCoreHex ?? KNIGHT_VFX_PALETTE.cyanCore,
    emissive: opts?.emissiveHex ?? KNIGHT_VFX_PALETTE.cyanBright,
    emissiveIntensity: 0.95,
    metalness: 0.48,
    roughness: 0.18,
    transparent: true,
    opacity: 1,
  });

  const auraMat = createSoftGlowVolumeMat(
    opts?.auraOuterHex ?? KNIGHT_VFX_PALETTE.cyanMid,
    opts?.auraCoreHex ?? KNIGHT_VFX_PALETTE.goldCore,
    true,
  );

  const bladeMesh = new THREE.Mesh(pack.bladeGeo, bladeMat);
  const fullerMesh = new THREE.Mesh(pack.fullerGeo, fullerMat);
  const guardMesh = new THREE.Mesh(pack.guardGeo, guardMat);
  const gripMesh = new THREE.Mesh(pack.gripGeo, guardMat);
  const pommelMesh = new THREE.Mesh(pack.pommelGeo, fullerMat);
  const auraMesh = new THREE.Mesh(pack.auraShellGeo, auraMat);
  auraMesh.renderOrder = 14;

  group.add(bladeMesh, fullerMesh, guardMesh, gripMesh, pommelMesh, auraMesh);

  return {
    group,
    bladeMat,
    guardMat,
    fullerMat,
    auraMat,
  };
}

/**
 * Builds a tapered 3D crescent wave arc geometry (open along +Z, standing or horizontal)
 * for spinning dual-sword waves & sweeping Lv.35 / Lv.50 lightning blades.
 */
export function createSwordWaveCrescentGeo(
  innerR = 0.65,
  outerR = 1.48,
  arcAngle = Math.PI * 0.95,
  segs = 32,
  thickness = 0.14,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = (u - 0.5) * arcAngle;
    const bell = Math.sin(u * Math.PI);
    const rIn = THREE.MathUtils.lerp(outerR * 0.96, innerR, bell);
    const rOut = THREE.MathUtils.lerp(outerR * 0.98, outerR, bell);
    const yRidge = thickness * bell;

    const sinA = Math.sin(a);
    const cosA = Math.cos(a);

    positions.push(
      sinA * rIn,
      0,
      cosA * rIn,
      sinA * ((rIn + rOut) * 0.5),
      yRidge,
      cosA * ((rIn + rOut) * 0.5),
      sinA * rOut,
      0,
      cosA * rOut,
    );
    normals.push(0, 1, 0, sinA * 0.35, 0.9, cosA * 0.35, 0, 1, 0);
    uvs.push(u, 0.0, u, 0.5, u, 1.0);
  }

  for (let i = 0; i < segs; i++) {
    const row0 = i * 3;
    const row1 = (i + 1) * 3;
    indices.push(
      row0,
      row0 + 1,
      row1,
      row0 + 1,
      row1 + 1,
      row1,
      row0 + 1,
      row0 + 2,
      row1 + 1,
      row0 + 2,
      row1 + 2,
      row1 + 1,
    );
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createCrescentEnergyShaderMat(
  outerHex: number,
  coreHex: number,
  additive = true,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOuter: { value: new THREE.Color(outerHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        vUv = uv;
        vec3 pos = position;
        pos.y += sin(uv.x * 15.7 + uTime * 22.0) * 0.025 * sin(uv.x * 3.14159);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uOuter;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        if (uOpacity <= 0.002) discard;
        float arcMask = pow(max(sin(vUv.x * 3.14159), 0.0), 0.58);
        float edgeMask = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float ridge = exp(-pow((vUv.y - 0.68) * 3.4, 2.0));
        float streak = 0.78 + 0.22 * sin(vUv.x * 26.0 - uTime * 28.0);
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
        float soft = smoothstep(0.04, 0.32, ndv);
        float a = (edgeMask * 0.55 + ridge * 0.72) * arcMask * streak * soft * uOpacity;
        if (a <= 0.003) discard;
        vec3 col = mix(uOuter * 0.92, uCore * 0.98, ridge * 0.8);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.95)), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

export function disposeKnightSwordInstance(inst: VolumetricKnightSwordInstance): void {
  inst.bladeMat.dispose();
  inst.guardMat.dispose();
  inst.fullerMat.dispose();
  inst.auraMat.dispose();
}

export interface KnightSpriteSheetMeta {
  cols: number;
  rows: number;
  aspect: number; // cellWidth / cellHeight
}

export const KNIGHT_LV35_SHEET_META: KnightSpriteSheetMeta = {
  cols: 8,
  rows: 10,
  aspect: 288 / 172.8,
};

export const KNIGHT_LV40_SHEET_META: KnightSpriteSheetMeta = {
  cols: 10,
  rows: 8,
  aspect: 230.4 / 216,
};

export const KNIGHT_LV50_SHEET_META: KnightSpriteSheetMeta = {
  cols: 8,
  rows: 10,
  aspect: 288 / 172.8,
};

export interface KnightSheetMatOptions {
  additive?: boolean;
  stripKnight?: number; // 0 = keep full painted art (pure VFX frames), 1 = key out dark/desaturated Knight armor
  cropUv?: [number, number, number, number]; // [uMin, vMin, uMax, vMax] within cell
  maskCenter?: [number, number]; // cell-local normalized center of Knight torso to suppress
  maskRadii?: [number, number]; // elliptical radii for Knight suppression
  maskStrength?: number; // 0..1
  edgeFeather?: number; // soft border feather within cropped cell UV
  bottomFeather?: number; // soft ground-edge feathering
  ovalFeather?: number; // elliptical soft fade for storm clouds / halo crops
  tintHex?: number;
  brightness?: number;
  contrast?: number;
  flipX?: boolean;
  inset?: number; // pixel-bleed guard inside each cell
}

/**
 * Dual-frame crossfade GLSL shader for high-resolution Knight VFX sprite sheets.
 * Supports:
 *  - Mode A (stripKnight=0, additive=false): Full painted pure-VFX artwork (swords, pillars, rocks, waves, rune rings)
 *    with soft border feathering so zero rectangular cutout edges appear.
 *  - Mode B (stripKnight=1, additive=true): Smart chroma/luminance keying that strips the 2D drawn Knight armor
 *    silhouette while preserving 100% of vivid painted gold/cyan/ice-blue/white energy right around the real 3D Knight.
 */
export function createKnightSheetShaderMat(
  texture: THREE.Texture,
  meta: KnightSpriteSheetMeta,
  opts?: KnightSheetMatOptions,
): THREE.ShaderMaterial {
  const additive = opts?.additive ?? false;
  const crop = opts?.cropUv ?? [0, 0, 1, 1];
  const maskCenter = opts?.maskCenter ?? [0.5, 0.45];
  const maskRadii = opts?.maskRadii ?? [0.16, 0.34];

  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uCols: { value: meta.cols },
      uRows: { value: meta.rows },
      uFrameA: { value: 0 },
      uFrameB: { value: 0 },
      uBlend: { value: 0 },
      uOpacity: { value: 0 },
      uStripKnight: { value: opts?.stripKnight ?? 0 },
      uCropUv: { value: new THREE.Vector4(crop[0], crop[1], crop[2], crop[3]) },
      uMaskCenter: { value: new THREE.Vector2(maskCenter[0], maskCenter[1]) },
      uMaskRadii: { value: new THREE.Vector2(maskRadii[0], maskRadii[1]) },
      uMaskStrength: { value: opts?.maskStrength ?? 0 },
      uEdgeFeather: { value: opts?.edgeFeather ?? 0.08 },
      uBottomFeather: { value: opts?.bottomFeather ?? 0.05 },
      uOvalFeather: { value: opts?.ovalFeather ?? 0 },
      uTint: { value: new THREE.Color(opts?.tintHex ?? 0xffffff) },
      uBrightness: { value: opts?.brightness ?? 1.0 },
      uContrast: { value: opts?.contrast ?? 1.0 },
      uFlipX: { value: opts?.flipX ? 1.0 : 0.0 },
      uInset: { value: opts?.inset ?? 0.016 },
      uAdditive: { value: additive ? 1.0 : 0.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uCols;
      uniform float uRows;
      uniform float uFrameA;
      uniform float uFrameB;
      uniform float uBlend;
      uniform float uOpacity;
      uniform float uStripKnight;
      uniform vec4 uCropUv;
      uniform vec2 uMaskCenter;
      uniform vec2 uMaskRadii;
      uniform float uMaskStrength;
      uniform float uEdgeFeather;
      uniform float uBottomFeather;
      uniform float uOvalFeather;
      uniform vec3 uTint;
      uniform float uBrightness;
      uniform float uContrast;
      uniform float uFlipX;
      uniform float uInset;
      uniform float uAdditive;
      varying vec2 vUv;

      vec2 frameToAtlasUv(float idx, vec2 localUv) {
        float col = mod(floor(idx + 0.001), uCols);
        float row = floor((idx + 0.001) / uCols);
        vec2 safeUv = clamp(localUv, vec2(uInset), vec2(1.0 - uInset));
        float u = (col + safeUv.x) / uCols;
        float v = 1.0 - (row + 1.0 - safeUv.y) / uRows;
        return vec2(u, v);
      }

      vec4 sampleFrame(float idx, vec2 localUv) {
        return texture2D(uMap, frameToAtlasUv(idx, localUv));
      }

      void main() {
        if (uOpacity <= 0.002) discard;
        vec2 uv = vUv;
        if (uFlipX > 0.5) uv.x = 1.0 - uv.x;

        // Map quad UV [0..1] into optional cell sub-crop [uMin, vMin, uMax, vMax]
        vec2 localUv = mix(uCropUv.xy, uCropUv.zw, uv);

        vec4 cA = sampleFrame(uFrameA, localUv);
        vec4 cB = sampleFrame(uFrameB, localUv);
        vec4 tex = mix(cA, cB, clamp(uBlend, 0.0, 1.0));
        if (tex.a <= 0.01) discard;

        float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
        float maxC = max(tex.r, max(tex.g, tex.b));
        float minC = min(tex.r, min(tex.g, tex.b));
        float sat = maxC > 0.001 ? (maxC - minC) / maxC : 0.0;

        float keepAlpha = tex.a;

        // Smart Knight-armor suppression: drops low-saturation dark/mid slate steel armor
        // while keeping 100% of vivid painted gold/amber/cyan/blue/white VFX energy intact!
        if (uStripKnight > 0.001) {
          float vividEnergy = smoothstep(0.18, 0.42, sat) * smoothstep(0.22, 0.48, maxC);
          float brightCore = smoothstep(0.68, 0.9, luma);
          float energyMask = clamp(max(vividEnergy, brightCore), 0.0, 1.0);

          // Stronger suppression right inside the optional Knight torso ellipse
          float torsoFactor = 0.0;
          if (uMaskStrength > 0.001) {
            vec2 dp = (localUv - uMaskCenter) / max(uMaskRadii, vec2(0.01));
            float td = length(dp);
            torsoFactor = (1.0 - smoothstep(0.45, 1.0, td)) * uMaskStrength;
          }

          // Pure white-hot flares & intense lightning still shine through even near torso
          float ultraBright = smoothstep(0.84, 0.97, luma);
          float kept = mix(energyMask, max(energyMask * 0.12, ultraBright), torsoFactor);
          keepAlpha *= mix(1.0, kept, uStripKnight);

          // Gentle dark-background kill in additive mode so only luminous paint adds light
          if (uAdditive > 0.5) {
            float bgKill = smoothstep(0.12, 0.34, maxC);
            keepAlpha *= bgKill;
          }
        }

        // Soft cell-border feathering so zero rectangular edges ever show
        if (uEdgeFeather > 0.001) {
          float fx = smoothstep(0.0, uEdgeFeather, vUv.x) * smoothstep(1.0, 1.0 - uEdgeFeather, vUv.x);
          float ft = smoothstep(1.0, 1.0 - uEdgeFeather, vUv.y);
          keepAlpha *= fx * ft;
        }
        if (uBottomFeather > 0.001) {
          keepAlpha *= smoothstep(0.0, uBottomFeather, vUv.y);
        }
        if (uOvalFeather > 0.001) {
          vec2 op = vUv * 2.0 - 1.0;
          float od = length(op * vec2(1.0, 1.08));
          keepAlpha *= smoothstep(1.0, 1.0 - uOvalFeather, od);
        }

        float finalA = keepAlpha * uOpacity;
        if (finalA <= 0.004) discard;

        vec3 col = tex.rgb * uTint;
        if (abs(uContrast - 1.0) > 0.001) {
          col = (col - 0.5) * uContrast + 0.5;
        }
        col = max(col * uBrightness, vec3(0.0));

        if (uAdditive > 0.5) {
          // Strict un-premultiplied output for Three.js AdditiveBlending (SRC_ALPHA, ONE)
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.96)), clamp(finalA, 0.0, 1.0));
        } else {
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(1.0)), clamp(finalA, 0.0, 1.0));
        }
      }
    `,
  });
}

/**
 * Sets smooth interpolated frame indices on a knight sprite-sheet shader material.
 */
export function setKnightSheetFrame(
  mat: THREE.ShaderMaterial,
  frameFloat: number,
  minFrame: number,
  maxFrame: number,
): void {
  const clamped = THREE.MathUtils.clamp(frameFloat, minFrame, maxFrame);
  const fA = Math.floor(clamped);
  const fB = Math.min(maxFrame, fA + 1);
  mat.uniforms.uFrameA.value = fA;
  mat.uniforms.uFrameB.value = fB;
  mat.uniforms.uBlend.value = clamped - fA;
}

/**
 * Creates a clean quad geometry either anchored at bottom-center (for grounded pillars/waves/crater explosions)
 * or centered (for starbursts, halos, X-slashes).
 */
export function createKnightSpriteQuadGeo(
  width: number,
  height: number,
  anchorBottom = true,
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 1, 1);
  if (anchorBottom) {
    geo.translate(0, height * 0.5, 0);
  }
  return geo;
}

const _camWorldPos = new THREE.Vector3();
const _objWorldPos = new THREE.Vector3();

/**
 * Rotates an upright grounded sprite card around Y axis only to face the active camera cleanly
 * without slanting awkwardly backward into the terrain under an elevated isometric view.
 */
export function faceCameraYawOnly(mesh: THREE.Object3D, camera: THREE.Camera | null): void {
  if (!camera) return;
  camera.getWorldPosition(_camWorldPos);
  mesh.getWorldPosition(_objWorldPos);
  const dx = _camWorldPos.x - _objWorldPos.x;
  const dz = _camWorldPos.z - _objWorldPos.z;
  if (dx * dx + dz * dz < 1e-6) return;
  mesh.rotation.y = Math.atan2(dx, dz);
}

export function faceCameraFull(mesh: THREE.Object3D, camera: THREE.Camera | null): void {
  if (!camera) return;
  mesh.quaternion.copy(camera.quaternion);
}

/**
 * Aligns a directional VFX rig strictly along a horizontal forward direction vector
 * so slashes, waves, slams, and beams ALWAYS emit accurately from the Knight's pose.
 */
export function alignObjectToYaw(obj: THREE.Object3D, yaw: number): void {
  obj.rotation.y = yaw;
}

export interface VolumetricArtCross {
  group: THREE.Group;
  planes: THREE.Mesh[];
}

/**
 * Mounts a painted sprite-sheet ShaderMaterial across intersecting 3D depth planes
 * so the artwork has genuine 3D parallax and volume from every camera angle
 * (never turning paper-thin when viewed sideways or from above).
 */
export function createVolumetricArtCross(
  geo: THREE.BufferGeometry,
  mat: THREE.ShaderMaterial,
  anglesY: number[] = [0, 0.56, -0.56],
  renderOrder = 15,
): VolumetricArtCross {
  const group = new THREE.Group();
  const planes: THREE.Mesh[] = [];
  for (let i = 0; i < anglesY.length; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.y = anglesY[i];
    m.renderOrder = renderOrder - (i === 0 ? 0 : 1);
    group.add(m);
    planes.push(m);
  }
  return { group, planes };
}

/**
 * Safely reads a Knight hand socket in root-local space (relative to cast root position),
 * falling back cleanly to a pose-aligned local offset if the getter is unavailable.
 */
export function readHandLocalSafe(
  getter: ((out: THREE.Vector3) => void) | undefined,
  rootPos: THREE.Vector3,
  aimYaw: number,
  fallbackLocal: THREE.Vector3,
  out: THREE.Vector3,
  tmpWorld: THREE.Vector3,
): THREE.Vector3 {
  if (getter) {
    tmpWorld.set(NaN, NaN, NaN);
    getter(tmpWorld);
    if (Number.isFinite(tmpWorld.x) && Number.isFinite(tmpWorld.y) && Number.isFinite(tmpWorld.z)) {
      const dx = tmpWorld.x - rootPos.x;
      const dy = tmpWorld.y - rootPos.y;
      const dz = tmpWorld.z - rootPos.z;
      if (dx * dx + dy * dy + dz * dz < 16) {
        return out.set(dx, dy, dz);
      }
    }
  }
  const s = Math.sin(aimYaw);
  const c = Math.cos(aimYaw);
  // Local +Z = forward, +X = left (up x forward), -X = right
  return out.set(
    fallbackLocal.x * c + fallbackLocal.z * s,
    fallbackLocal.y,
    -fallbackLocal.x * s + fallbackLocal.z * c,
  );
}


