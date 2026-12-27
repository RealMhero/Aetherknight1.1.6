import * as THREE from 'three';
import { isMobileDevice, isSaveDataMode, scheduleIdleTasks } from './settings';

export type MageVfxQuality = 'low' | 'medium' | 'high';

export const MAGE_SHEET_COLS = 8;
export const MAGE_SHEET_ROWS = 10;
export const MAGE_SHEET_FRAMES = 80;
export const MAGE_CELL_ASPECT = 288 / 172.8;

const loadedSheetCache = new Map<string, THREE.Texture>();

export function loadMageSpriteSheetTexture(url: string): THREE.Texture {
  const existing = loadedSheetCache.get(url);
  if (existing) return existing;

  const placeholderCanvas = document.createElement('canvas');
  placeholderCanvas.width = 1;
  placeholderCanvas.height = 1;
  const tex: THREE.Texture = new THREE.Texture(placeholderCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = isMobileDevice() ? 1 : 4;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  let started = false;
  const startLoad = () => {
    if (started) return;
    started = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      tex.image = img;
      tex.needsUpdate = true;
      tex.userData.isLoaded = true;
    };
    img.onerror = () => {
      started = false;
    };
    img.src = url;
  };

  tex.userData.ensureLoaded = startLoad;
  tex.userData.isLoaded = false;

  loadedSheetCache.set(url, tex);
  return tex;
}

export function ensureMageSheetLoaded(tex: THREE.Texture | null | undefined): void {
  const fn = tex?.userData?.ensureLoaded as (() => void) | undefined;
  if (typeof fn === 'function') fn();
}

export function preloadMageSheetUrls(urls: ReadonlyArray<string>): () => void {
  if (isSaveDataMode()) return () => {};
  const tasks = urls.map((url) => () => {
    const tex = loadMageSpriteSheetTexture(url);
    ensureMageSheetLoaded(tex);
  });
  return scheduleIdleTasks(tasks, 520);
}

/**
 * Exponentially damps an angle (radians) with wrap-around for silky smooth target tracking.
 */
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  const t = 1 - Math.exp(-lambda * Math.max(0, dt));
  return current + diff * t;
}

/**
 * True 3D Fresnel Void/Plasma Sphere shader.
 * Renders a deep obsidian-violet center that transitions smoothly into a luminous arcane rim
 * without hard billboard borders or flat cutout artifacts.
 */
export function createFresnelVoidShellMat(
  voidHex: number,
  rimHex: number,
  coreHex: number,
  opts?: { power?: number; innerAlpha?: number; rimBoost?: number; additive?: boolean },
): THREE.ShaderMaterial {
  const additive = opts?.additive ?? false;
  return new THREE.ShaderMaterial({
    uniforms: {
      uVoid: { value: new THREE.Color(voidHex) },
      uRim: { value: new THREE.Color(rimHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uPower: { value: opts?.power ?? 2.35 },
      uInnerAlpha: { value: opts?.innerAlpha ?? 0.86 },
      uRimBoost: { value: opts?.rimBoost ?? 0.92 },
      uAdditive: { value: additive ? 1.0 : 0.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      uniform float uTime;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        float ripple = 0.022 * sin(uv.y * 14.0 - uTime * 7.5 + uv.x * 12.566);
        vec3 pos = position + normal * ripple;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uVoid;
      uniform vec3 uRim;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uPower;
      uniform float uInnerAlpha;
      uniform float uRimBoost;
      uniform float uAdditive;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewV))), 0.0, 1.0);
        float rim = pow(1.0 - ndv, uPower);
        float outerFeather = smoothstep(0.0, 0.16, ndv);
        float swirl = 0.86 + 0.14 * sin(vUv.x * 18.84955 + vUv.y * 9.0 - uTime * 9.5);
        if (uAdditive > 0.5) {
          float glowA = (rim * 0.85 + pow(ndv, 2.2) * 0.18) * outerFeather * swirl * uOpacity;
          vec3 col = mix(uRim, uCore, clamp(rim * 0.72, 0.0, 1.0)) * uRimBoost;
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.95)), clamp(glowA, 0.0, 1.0));
        } else {
          float coreFill = pow(ndv, 0.65) * uInnerAlpha;
          float a = clamp((coreFill + rim * 0.55) * outerFeather * uOpacity, 0.0, 1.0);
          vec3 col = mix(uVoid, uRim, clamp(rim * 1.15 * swirl, 0.0, 1.0));
          col = mix(col, uCore, clamp(pow(rim, 1.8) * 0.55, 0.0, 1.0));
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.92)), a);
        }
      }
    `,
  });
}

// ---------- Volumetric 3D Cross-Ribbon Lightning (Matches skills.ts native quality) ----------

const BOLT_MAX_SEGS = 14;
const BOLT_MAX_BRANCHES = 2;
const BOLT_BRANCH_SEGS = 4;
const BOLT_MAX_VERTS = (BOLT_MAX_SEGS + 1) * 4 + BOLT_MAX_BRANCHES * (BOLT_BRANCH_SEGS + 1) * 4;
const BOLT_MAX_INDICES = BOLT_MAX_SEGS * 12 + BOLT_MAX_BRANCHES * BOLT_BRANCH_SEGS * 12;

const _bMainX = new Float32Array(BOLT_MAX_SEGS + 1);
const _bMainY = new Float32Array(BOLT_MAX_SEGS + 1);
const _bMainZ = new Float32Array(BOLT_MAX_SEGS + 1);
const _bBrX = new Float32Array(BOLT_BRANCH_SEGS + 1);
const _bBrY = new Float32Array(BOLT_BRANCH_SEGS + 1);
const _bBrZ = new Float32Array(BOLT_BRANCH_SEGS + 1);
const _bDir = new THREE.Vector3();
const _bPerp1 = new THREE.Vector3();
const _bPerp2 = new THREE.Vector3();
const _bBranchDir = new THREE.Vector3();
const _bUp = new THREE.Vector3(0, 1, 0);

export function createVolumetricBoltGeo(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(new Float32Array(BOLT_MAX_VERTS * 3), 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const uvAttr = new THREE.BufferAttribute(new Float32Array(BOLT_MAX_VERTS * 2), 2);
  uvAttr.setUsage(THREE.DynamicDrawUsage);
  const idxAttr = new THREE.BufferAttribute(new Uint16Array(BOLT_MAX_INDICES), 1);
  idxAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', uvAttr);
  geo.setIndex(idxAttr);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 64);
  geo.setDrawRange(0, 0);
  return geo;
}

export function populateVolumetricBoltGeo(
  geo: THREE.BufferGeometry,
  start: THREE.Vector3,
  end: THREE.Vector3,
  segmentsInput: number,
  jagAmount: number,
  width: number,
  branchCountInput: number,
  seedOffset: number,
): void {
  const segments = Math.max(2, Math.min(BOLT_MAX_SEGS, segmentsInput));
  const branchCount = Math.max(0, Math.min(BOLT_MAX_BRANCHES, branchCountInput));

  _bDir.subVectors(end, start);
  const totalLen = Math.max(0.05, _bDir.length());
  _bDir.divideScalar(totalLen);

  if (Math.abs(_bDir.y) < 0.92) {
    _bPerp1.crossVectors(_bDir, _bUp).normalize();
  } else {
    _bPerp1.set(1, 0, 0).cross(_bDir).normalize();
  }
  _bPerp2.crossVectors(_bDir, _bPerp1).normalize();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let px = start.x + (end.x - start.x) * t;
    let py = start.y + (end.y - start.y) * t;
    let pz = start.z + (end.z - start.z) * t;
    if (i > 0 && i < segments) {
      const env = Math.sin(t * Math.PI);
      const n1 = Math.sin(t * 17.3 + seedOffset * 1.7) * 0.65 + Math.cos(t * 31.1 - seedOffset * 4.3) * 0.35;
      const n2 = Math.cos(t * 23.1 + seedOffset * 2.3) * 0.65 + Math.sin(t * 27.7 + seedOffset * 3.1) * 0.35;
      const s1 = n1 * jagAmount * env;
      const s2 = n2 * jagAmount * env;
      px += _bPerp1.x * s1 + _bPerp2.x * s2;
      py += _bPerp1.y * s1 + _bPerp2.y * s2;
      pz += _bPerp1.z * s1 + _bPerp2.z * s2;
    }
    _bMainX[i] = px;
    _bMainY[i] = py;
    _bMainZ[i] = pz;
  }

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const idxAttr = geo.index!;
  const posArr = posAttr.array as Float32Array;
  const uvArr = uvAttr.array as Float32Array;
  const idxArr = idxAttr.array as Uint16Array;

  let vCursor = 0;
  let iCursor = 0;

  const appendPolyline = (
    xs: Float32Array,
    ys: Float32Array,
    zs: Float32Array,
    count: number,
    wScale: number,
  ) => {
    for (let p = 0; p < 2; p++) {
      const axis = p === 0 ? _bPerp1 : _bPerp2;
      const baseV = vCursor;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const taper = (0.36 + 0.64 * Math.sin(t * Math.PI * 0.85 + 0.15)) * width * wScale;
        const px = xs[i];
        const py = ys[i];
        const pz = zs[i];
        const ox = axis.x * taper;
        const oy = axis.y * taper;
        const oz = axis.z * taper;

        const v0 = vCursor * 3;
        posArr[v0] = px - ox;
        posArr[v0 + 1] = py - oy;
        posArr[v0 + 2] = pz - oz;
        posArr[v0 + 3] = px + ox;
        posArr[v0 + 4] = py + oy;
        posArr[v0 + 5] = pz + oz;

        const u0 = vCursor * 2;
        uvArr[u0] = t;
        uvArr[u0 + 1] = 0;
        uvArr[u0 + 2] = t;
        uvArr[u0 + 3] = 1;
        vCursor += 2;
      }
      for (let i = 0; i < count - 1; i++) {
        const a = baseV + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idxArr[iCursor++] = a;
        idxArr[iCursor++] = b;
        idxArr[iCursor++] = c;
        idxArr[iCursor++] = b;
        idxArr[iCursor++] = d;
        idxArr[iCursor++] = c;
      }
    }
  };

  appendPolyline(_bMainX, _bMainY, _bMainZ, segments + 1, 1.0);

  for (let b = 0; b < branchCount; b++) {
    const pickIdx = Math.max(
      1,
      Math.min(segments - 2, Math.floor((0.22 + (b / Math.max(1, branchCount)) * 0.56) * segments)),
    );
    const sx = _bMainX[pickIdx];
    const sy = _bMainY[pickIdx];
    const sz = _bMainZ[pickIdx];
    const bAngle = seedOffset * 2.1 + b * 2.35;
    const bLen = totalLen * (0.26 + 0.14 * Math.abs(Math.sin(seedOffset + b * 1.9)));
    _bBranchDir
      .copy(_bDir)
      .multiplyScalar(0.68)
      .addScaledVector(_bPerp1, Math.cos(bAngle) * 0.72)
      .addScaledVector(_bPerp2, Math.sin(bAngle) * 0.72)
      .normalize();

    _bBrX[0] = sx;
    _bBrY[0] = sy;
    _bBrZ[0] = sz;
    for (let s = 1; s <= BOLT_BRANCH_SEGS; s++) {
      const bt = s / BOLT_BRANCH_SEGS;
      const j1 = Math.sin(bt * 12.1 + seedOffset * 3.7 + b) * jagAmount * 0.48;
      const j2 = Math.cos(bt * 14.7 - seedOffset * 2.9 + b) * jagAmount * 0.48;
      _bBrX[s] = sx + _bBranchDir.x * bLen * bt + _bPerp1.x * j1 + _bPerp2.x * j2;
      _bBrY[s] = sy + _bBranchDir.y * bLen * bt + _bPerp1.y * j1 + _bPerp2.y * j2;
      _bBrZ[s] = sz + _bBranchDir.z * bLen * bt + _bPerp1.z * j1 + _bPerp2.z * j2;
    }
    appendPolyline(_bBrX, _bBrY, _bBrZ, BOLT_BRANCH_SEGS + 1, 0.52);
  }

  posAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
  idxAttr.needsUpdate = true;
  geo.setDrawRange(0, iCursor);
}

export function createVolumetricBoltMat(glowHex = 0xa855f7, coreHex = 0xf3e8ff): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(glowHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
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
      uniform vec3 uColor;
      uniform vec3 uCore;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float dist = abs(vUv.y - 0.5) * 2.0;
        float crossFeather = pow(max(smoothstep(1.0, 0.0, dist), 1e-4), 1.95);
        float wideHalo = exp(-dist * dist * 1.85) * smoothstep(1.0, 0.45, dist) * 0.34;
        float coreLine = pow(max(smoothstep(0.46, 0.0, dist), 1e-4), 2.8);
        float endFeather = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float alpha = clamp((crossFeather + wideHalo) * endFeather * uOpacity, 0.0, 1.0);
        vec3 deepRim = uColor * 0.42;
        vec3 midCol = uColor * 0.96;
        vec3 col = mix(deepRim, midCol, smoothstep(0.06, 0.60, crossFeather));
        col = mix(col, uCore * 1.08, coreLine * 0.72);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(1.12)), alpha);
      }
    `,
  });
}

// ---------- Dynamic 3D Crossed Curve Ribbon (Zero-allocation path trails & slash arcs) ----------

const _rTan = new THREE.Vector3();
const _rPerp1 = new THREE.Vector3();
const _rPerp2 = new THREE.Vector3();
const _rUp = new THREE.Vector3(0, 1, 0);

export function createDynamicRibbonGeo(segments: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const vertCount = (segments + 1) * 4;
  const idxCount = segments * 12;
  const posAttr = new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const uvAttr = new THREE.BufferAttribute(new Float32Array(vertCount * 2), 2);
  uvAttr.setUsage(THREE.DynamicDrawUsage);
  const idxArr = new Uint16Array(idxCount);

  let ic = 0;
  for (let p = 0; p < 2; p++) {
    const base = p * (segments + 1) * 2;
    for (let i = 0; i < segments; i++) {
      const a = base + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      idxArr[ic++] = a;
      idxArr[ic++] = b;
      idxArr[ic++] = c;
      idxArr[ic++] = b;
      idxArr[ic++] = d;
      idxArr[ic++] = c;
    }
  }

  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', uvAttr);
  geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 64);
  return geo;
}

export function updateDynamicCurveRibbon(
  geo: THREE.BufferGeometry,
  points: THREE.Vector3[],
  headHalfWidth: number,
  tailHalfWidth: number,
): void {
  const n = points.length;
  if (n < 2) return;
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const posArr = posAttr.array as Float32Array;
  const uvArr = uvAttr.array as Float32Array;

  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    if (i === 0) _rTan.subVectors(points[1], points[0]);
    else if (i === n - 1) _rTan.subVectors(points[n - 1], points[n - 2]);
    else _rTan.subVectors(points[i + 1], points[i - 1]);
    if (_rTan.lengthSq() < 1e-6) _rTan.set(0, 0, 1);
    else _rTan.normalize();

    if (Math.abs(_rTan.y) < 0.92) _rPerp1.crossVectors(_rTan, _rUp).normalize();
    else _rPerp1.set(1, 0, 0).cross(_rTan).normalize();
    _rPerp2.crossVectors(_rTan, _rPerp1).normalize();

    const w = THREE.MathUtils.lerp(tailHalfWidth, headHalfWidth, Math.pow(u, 0.72));
    const px = points[i].x;
    const py = points[i].y;
    const pz = points[i].z;

    // Plane 0
    const idx0 = i * 2;
    posArr[idx0 * 3] = px - _rPerp1.x * w;
    posArr[idx0 * 3 + 1] = py - _rPerp1.y * w;
    posArr[idx0 * 3 + 2] = pz - _rPerp1.z * w;
    posArr[idx0 * 3 + 3] = px + _rPerp1.x * w;
    posArr[idx0 * 3 + 4] = py + _rPerp1.y * w;
    posArr[idx0 * 3 + 5] = pz + _rPerp1.z * w;
    uvArr[idx0 * 2] = 0;
    uvArr[idx0 * 2 + 1] = u;
    uvArr[idx0 * 2 + 2] = 1;
    uvArr[idx0 * 2 + 3] = u;

    // Plane 1 (crossed 90 deg)
    const idx1 = n * 2 + i * 2;
    posArr[idx1 * 3] = px - _rPerp2.x * w;
    posArr[idx1 * 3 + 1] = py - _rPerp2.y * w;
    posArr[idx1 * 3 + 2] = pz - _rPerp2.z * w;
    posArr[idx1 * 3 + 3] = px + _rPerp2.x * w;
    posArr[idx1 * 3 + 4] = py + _rPerp2.y * w;
    posArr[idx1 * 3 + 5] = pz + _rPerp2.z * w;
    uvArr[idx1 * 2] = 0;
    uvArr[idx1 * 2 + 1] = u;
    uvArr[idx1 * 2 + 2] = 1;
    uvArr[idx1 * 2 + 3] = u;
  }

  posAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
}

/**
 * Pixel-exact Gaussian x edgeFade ambient glow texture (zero banding, zero hard disc boundary).
 */
export function createSoftGaussianHaloTexture(
  coreRgb: [number, number, number],
  midRgb: [number, number, number],
  outerRgb: [number, number, number],
  peakAlpha = 0.86,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const half = size * 0.5;
    for (let py = 0; py < size; py++) {
      const dy = (py + 0.5 - half) / half;
      for (let px = 0; px < size; px++) {
        const dx = (px + 0.5 - half) / half;
        const r = Math.hypot(dx, dy);
        const off = (py * size + px) * 4;
        if (r >= 1.0) {
          data[off] = 0;
          data[off + 1] = 0;
          data[off + 2] = 0;
          data[off + 3] = 0;
        } else {
          const edgeFade = Math.pow(1.0 - r, 2.35);
          const gauss = Math.exp(-r * r * 3.8);
          const a = edgeFade * gauss * peakAlpha;
          const tMid = Math.min(1, Math.max(0, r / 0.42));
          const tOut = Math.min(1, Math.max(0, (r - 0.35) / 0.65));
          const cr = (coreRgb[0] * (1 - tMid) + midRgb[0] * tMid) * (1 - tOut) + outerRgb[0] * tOut;
          const cg = (coreRgb[1] * (1 - tMid) + midRgb[1] * tMid) * (1 - tOut) + outerRgb[1] * tOut;
          const cb = (coreRgb[2] * (1 - tMid) + midRgb[2] * tMid) * (1 - tOut) + outerRgb[2] * tOut;
          data[off] = Math.round(Math.min(255, cr));
          data[off + 1] = Math.round(Math.min(255, cg));
          data[off + 2] = Math.round(Math.min(255, cb));
          data[off + 3] = Math.round(Math.min(255, a * 255));
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createSoftGlowBillboardTexture(stops: Array<[number, string]>): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(128, 128, 1, 128, 128, 124);
    for (const [offset, color] of stops) {
      g.addColorStop(offset, color);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createSoftArcaneCircleTexture(opts: {
  innerColor: string;
  midColor: string;
  outerColor: string;
  runeColor: string;
  spokes?: number;
  darkFill?: string;
  pentagram?: boolean;
}): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = 256;
    const cy = 256;
    ctx.clearRect(0, 0, size, size);

    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 246);
    g.addColorStop(0.0, opts.innerColor);
    g.addColorStop(0.38, opts.midColor);
    g.addColorStop(0.76, opts.outerColor);
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 246, 0, Math.PI * 2);
    ctx.fill();

    if (opts.darkFill) {
      const dg = ctx.createRadialGradient(cx, cy, 6, cx, cy, 212);
      dg.addColorStop(0.0, opts.darkFill);
      dg.addColorStop(0.58, opts.darkFill);
      dg.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(cx, cy, 212, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = opts.runeColor;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 212, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 188, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(cx, cy, 152, 0, Math.PI * 2);
    ctx.stroke();

    if (opts.pentagram) {
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      for (let i = 0; i <= 5; i++) {
        const idx = (i * 2) % 5;
        const a = (idx / 5) * Math.PI * 2 - Math.PI * 0.5;
        const x = cx + Math.cos(a) * 150;
        const y = cy + Math.sin(a) * 150;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }

    const spokes = opts.spokes ?? 12;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.strokeStyle = opts.runeColor;
      ctx.lineWidth = i % 2 === 0 ? 3.2 : 2.0;
      ctx.beginPath();
      ctx.moveTo(58, 0);
      ctx.lineTo(i % 2 === 0 ? 210 : 152, 0);
      ctx.stroke();

      ctx.fillStyle = opts.runeColor;
      ctx.beginPath();
      ctx.moveTo(198, -5);
      ctx.lineTo(208, 0);
      ctx.lineTo(198, 5);
      ctx.lineTo(190, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftMistCylinderTex(
  topCol: string,
  midCol: string,
  brightCol: string,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const body = ctx.createLinearGradient(0, 0, 0, size);
    body.addColorStop(0.0, 'rgba(0,0,0,0)');
    body.addColorStop(0.24, topCol);
    body.addColorStop(0.54, midCol);
    body.addColorStop(0.84, topCol);
    body.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 10; i++) {
      const x = (i / 10) * size;
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0.0, 'rgba(0,0,0,0)');
      g.addColorStop(0.45, i % 2 === 0 ? brightCol : midCol);
      g.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = i % 2 === 0 ? 12 : 22;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, size);
      ctx.quadraticCurveTo(x + 32, size * 0.5, x + 8, 0);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createSoftShockwaveMat(
  colorHex: number,
  coreHex: number,
  additive = true,
): THREE.ShaderMaterial {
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
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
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
        float ang = atan(vLocalPos.z, vLocalPos.x);
        float rippleR = 0.028 * sin(ang * 7.0 - uTime * 8.0) + 0.016 * cos(ang * 13.0 + uTime * 6.0);
        float norm = clamp((r + rippleR - 0.64) / 0.36, 0.0, 1.0);
        float d = (norm - 0.5) * 2.55;
        float bell = exp(-d * d * 1.72);
        float halo = exp(-d * d * 0.72) * 0.34;
        float wisp = 0.72 + 0.28 * sin(ang * 9.0 - uTime * 9.5 + sin(ang * 4.0) * 1.4);
        float edgeZero = smoothstep(0.0, 0.14, norm) * smoothstep(1.0, 0.84, norm);
        float a = (bell + halo) * edgeZero * wisp * uOpacity;
        vec3 col = mix(uColor * 0.82, uCore * 0.94, pow(max(bell, 1e-4), 2.3) * 0.66);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.95)), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

export function createSoftTorusEnergyMat(
  colorHex: number,
  coreHex: number,
  additive = true,
): THREE.ShaderMaterial {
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
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      uniform float uTime;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position + normal * (0.025 * sin(uv.x * 18.84955 + uTime * 9.0));
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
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
        float soft = pow(max(ndv, 1e-4), 2.05);
        float outerMist = pow(max(ndv, 1e-4), 1.05) * 0.24;
        float wisp = 0.68 + 0.32 * sin(vUv.x * 18.84955 - uTime * 10.5 + sin(vUv.y * 6.28) * 1.1);
        float a = (soft + outerMist) * wisp * uOpacity;
        vec3 col = mix(uColor * 0.85, uCore * 0.94, pow(max(ndv, 1e-4), 2.9) * 0.70);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.94)), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

export function createSoftMistCylMat(
  tex: THREE.Texture,
  colorHex: number,
  additive = true,
): THREE.ShaderMaterial {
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
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      uniform float uScrollY;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        vUv = uv;
        float sway = sin(uv.y * 8.5 + uScrollY * 6.0 + uv.x * 12.566) * 0.045;
        vec3 pos = position + normal * sway;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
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
        float warpU = 0.032 * sin(vUv.y * 10.0 + uScrollY * 7.0);
        vec4 samp = texture2D(uMap, vec2(fract(vUv.x + warpU), fract(vUv.y + uScrollY)));
        float flicker = 0.80 + 0.20 * sin(vUv.y * 12.0 - uScrollY * 11.0 + vUv.x * 6.283);
        float a = samp.a * vFade * sideSoft * flicker * uOpacity;
        if (a < 0.003) discard;
        vec3 col = mix(uColor * 0.84, samp.rgb * 0.92, 0.58);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.92)), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

export function createSoftRibbonMat(
  darkHex: number,
  lightHex: number,
  coreHex: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDark: { value: new THREE.Color(darkHex) },
      uLight: { value: new THREE.Color(lightHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        vUv = uv;
        vec3 pos = position;
        pos.x += sin(uv.y * 11.0 - uTime * 16.0) * 0.045 * (1.0 - uv.y * 0.5);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 0.0, 1.0);
        vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uDark;
      uniform vec3 uLight;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        if (uOpacity <= 0.002) discard;
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
        float angleSoft = smoothstep(0.08, 0.44, ndv);
        float headCut = smoothstep(1.0, 0.84, vUv.y);
        float tailFade = pow(max(vUv.y, 1e-4), 1.45);
        float halfW = mix(0.14, 0.46, pow(max(vUv.y, 1e-4), 0.70));
        float wobble = 0.04 * sin(vUv.y * 14.0 - uTime * 22.0);
        float dx = (vUv.x - 0.5 + wobble) / max(halfW, 0.04);
        float cross = exp(-dx * dx * 2.15);
        float halo = exp(-dx * dx * 0.85) * 0.32;
        float flow = 0.74 + 0.26 * sin(vUv.y * 18.0 - uTime * 26.0);
        float sideEdge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float a = (cross + halo) * sideEdge * tailFade * headCut * flow * angleSoft * uOpacity;
        if (a < 0.003) discard;
        vec3 col = mix(uDark, uLight, smoothstep(0.06, 0.58, vUv.y));
        col = mix(col, uCore * 0.94, smoothstep(0.48, 0.94, vUv.y) * smoothstep(0.36, 0.98, cross) * 0.72);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.94)), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

export function createSoftGlowVolumeMat(colorHex: number, coreHex: number, additive = true): THREE.ShaderMaterial {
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
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewV;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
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
        float soft = pow(max(ndv, 1e-4), 1.95);
        float mist = pow(max(ndv, 1e-4), 1.15) * 0.22;
        float tip = smoothstep(0.0, 0.20, vUv.y) * smoothstep(1.0, 0.74, vUv.y);
        float shimmer = 0.84 + 0.16 * sin(vUv.y * 14.0 - uTime * 11.0 + vUv.x * 6.283);
        float a = (soft + mist) * (0.44 + 0.56 * tip) * shimmer * uOpacity;
        vec3 col = mix(uColor * 0.86, uCore * 0.94, pow(max(ndv, 1e-4), 2.7) * 0.68);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.94)), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

export function resolveVecOrPos(
  input: THREE.Vector3 | { position: THREE.Vector3 } | undefined,
  fallback: THREE.Vector3,
): THREE.Vector3 {
  if (!input) return fallback.clone();
  if (input instanceof THREE.Vector3) return input.clone();
  return input.position.clone();
}

export function smoothstep01(a: number, b: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return 1 - (1 - t) * (1 - t) * (1 - t);
}

export function easeInOutSine(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

export function evalQuadraticBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  u: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  const omt = 1 - t;
  return out
    .set(0, 0, 0)
    .addScaledVector(p0, omt * omt)
    .addScaledVector(p1, 2 * omt * t)
    .addScaledVector(p2, t * t);
}

// ---------- True 3D Volumetric Sprite-Sheet Shells & Depth Parallax Rigs ----------

/**
 * Creates a subdivided spherically-domed shell (never a flat 2D card) so sprite-sheet
 * artwork exhibits smooth 3D curvature, parallax depth, and organic vertex ripple.
 */
export function createCurvedVolumetricShellGeo(
  widthSegs = 14,
  heightSegs = 14,
  domeDepth = 0.24,
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, widthSegs, heightSegs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.min(1, Math.hypot(x * 2.0, y * 2.0));
    const z = (1 - r * r) * domeDepth;
    pos.setZ(i, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export interface MageSpriteSheetMatOptions {
  additive?: boolean;
  darkHex?: number;
  midHex?: number;
  coreHex?: number;
  preserveDarkCores?: boolean;
  coreBoost?: number;
  saturationBoost?: number;
  haloStrength?: number;
  warpAmp?: number;
  edgePadX?: number;
  edgePadY?: number;
  maxRgb?: number;
  disableGrazingFade?: boolean;
}

/**
 * Sub-frame interpolated, softly edge-feathered, background-clean 3D sprite-sheet ShaderMaterial.
 * Removes rectangular cutout edges and dark-box fringes while amplifying 3D plasma depth.
 */
export function createMageSpriteSheetMat(
  tex: THREE.Texture,
  opts: MageSpriteSheetMatOptions = {},
): THREE.ShaderMaterial {
  const additive = opts.additive ?? false;
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uDark: { value: new THREE.Color(opts.darkHex ?? 0x160530) },
      uMid: { value: new THREE.Color(opts.midHex ?? 0x7e22ce) },
      uCore: { value: new THREE.Color(opts.coreHex ?? 0xf3e8ff) },
      uFrameA: { value: 0 },
      uFrameB: { value: 1 },
      uBlend: { value: 0 },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uParallaxOffset: { value: new THREE.Vector2(0, 0) },
      uPreserveDark: { value: opts.preserveDarkCores ? 1.0 : 0.0 },
      uAdditive: { value: additive ? 1.0 : 0.0 },
      uCoreBoost: { value: opts.coreBoost ?? 0.62 },
      uSatBoost: { value: opts.saturationBoost ?? 1.25 },
      uHaloStrength: { value: opts.haloStrength ?? 0.16 },
      uWarpAmp: { value: opts.warpAmp ?? 0.0045 },
      uEdgePad: { value: new THREE.Vector2(opts.edgePadX ?? 0.06, opts.edgePadY ?? 0.06) },
      uMaxRgb: { value: opts.maxRgb ?? 0.95 },
      uDisableGrazing: { value: opts.disableGrazingFade ? 1.0 : 0.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      uniform float uTime;
      uniform float uWarpAmp;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;
      void main() {
        vUv = uv;
        float ripple = sin(uv.x * 9.42 + uTime * 5.2) * cos(uv.y * 8.5 - uTime * 4.4) * (uWarpAmp * 8.0);
        vec3 pos = position + normal * ripple;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalV = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 0.0, 1.0);
        vViewV = dot(mv.xyz, mv.xyz) > 1e-6 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uDark;
      uniform vec3 uMid;
      uniform vec3 uCore;
      uniform float uFrameA;
      uniform float uFrameB;
      uniform float uBlend;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec2 uParallaxOffset;
      uniform float uPreserveDark;
      uniform float uAdditive;
      uniform float uCoreBoost;
      uniform float uSatBoost;
      uniform float uHaloStrength;
      uniform float uWarpAmp;
      uniform vec2 uEdgePad;
      uniform float uMaxRgb;
      uniform float uDisableGrazing;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewV;

      vec2 spriteCellUv(float frameIdx, vec2 localUv) {
        float col = mod(frameIdx, ${MAGE_SHEET_COLS.toFixed(1)});
        float row = floor(frameIdx / ${MAGE_SHEET_COLS.toFixed(1)});
        vec2 safeUv = clamp(localUv, vec2(0.014), vec2(0.986));
        return vec2(
          (col + safeUv.x) / ${MAGE_SHEET_COLS.toFixed(1)},
          1.0 - (row + 1.0 - safeUv.y) / ${MAGE_SHEET_ROWS.toFixed(1)}
        );
      }

      void main() {
        if (uOpacity <= 0.002) discard;

        // Smooth edge feathering + curved radial vignette so zero rectangular box borders ever appear
        vec2 centered = (vUv - 0.5) * 2.0;
        float ellipDist = length(vec2(centered.x * 0.94, centered.y * 0.98));
        float radialFeather = 1.0 - smoothstep(0.68, 0.995, ellipDist);
        float borderX = smoothstep(0.0, uEdgePad.x + 0.02, vUv.x) * smoothstep(1.0, 1.0 - uEdgePad.x - 0.02, vUv.x);
        float borderY = smoothstep(0.0, uEdgePad.y + 0.02, vUv.y) * smoothstep(1.0, 1.0 - uEdgePad.y - 0.02, vUv.y);
        float edgeMask = radialFeather * borderX * borderY;
        if (edgeMask <= 0.003) discard;

        float ndv = abs(dot(normalize(vNormalV), normalize(vViewV)));
        float grazing = uDisableGrazing > 0.5 ? 1.0 : smoothstep(0.10, 0.44, ndv);
        if (grazing <= 0.003) discard;

        vec2 warp = vec2(
          sin(vUv.y * 12.0 - uTime * 6.0) * uWarpAmp,
          cos(vUv.x * 11.0 + uTime * 5.2) * uWarpAmp
        ) + uParallaxOffset;
        vec2 uvLocal = vUv + warp;

        vec4 sA = texture2D(uMap, spriteCellUv(uFrameA, uvLocal));
        vec4 sB = texture2D(uMap, spriteCellUv(uFrameB, uvLocal));
        float tMix = smoothstep(0.0, 1.0, uBlend);
        vec4 samp = mix(sA, sB, tMix);

        float maxCh = max(samp.r, max(samp.g, samp.b));
        float lum = dot(samp.rgb, vec3(0.299, 0.587, 0.114));

        // Intelligent background removal: handles PNG alpha AND keys out dark matte backgrounds
        float lumaMask = smoothstep(0.035, 0.22, maxCh);
        float centerCoreKeep = uPreserveDark > 0.5
          ? (1.0 - smoothstep(0.20, 0.64, ellipDist)) * smoothstep(0.06, 0.25, samp.a) * 0.72
          : 0.0;
        float energyMask = max(lumaMask, centerCoreKeep);
        float alpha = samp.a * energyMask * edgeMask * grazing * uOpacity;

        if (uAdditive > 0.5) {
          alpha *= (0.45 + 0.55 * lumaMask);
        }
        if (alpha <= 0.004) discard;

        // Harmonized vibrant color grading tuned to the scene
        vec3 baseCol = samp.rgb;
        float gray = lum;
        vec3 boosted = mix(vec3(gray), baseCol, uSatBoost);
        boosted = max(boosted, vec3(0.0));

        vec3 tintGrad = mix(uDark, uMid, smoothstep(0.08, 0.55, maxCh));
        vec3 finalCol = mix(tintGrad, boosted, 0.74);
        finalCol = mix(finalCol, uCore, pow(max(lum, 1e-4), 1.75) * uCoreBoost);

        // Soft 3D rim/fresnel luminance depth
        float rimGlow = pow(1.0 - ndv, 2.0) * uHaloStrength * lumaMask;
        finalCol += uMid * rimGlow;
        finalCol = clamp(finalCol, vec3(0.0), vec3(uMaxRgb));

        gl_FragColor = vec4(finalCol, clamp(alpha, 0.0, 1.0));
      }
    `,
  });
}

export interface VolumetricSpriteRig {
  group: THREE.Group;
  backMesh: THREE.Mesh;
  mainMesh: THREE.Mesh;
  frontMesh: THREE.Mesh;
  wingLeftMesh: THREE.Mesh;
  wingRightMesh: THREE.Mesh;
  backMat: THREE.ShaderMaterial;
  mainMat: THREE.ShaderMaterial;
  frontMat: THREE.ShaderMaterial;
}

/**
 * Builds a multi-depth 3D curved parallax rig for sprite-sheet energy so it reads with
 * real spherical thickness, front-to-back chromatic layering, and 360-degree side wings.
 */
export function createVolumetricSpriteRig(
  curvedShellGeo: THREE.BufferGeometry,
  tex: THREE.Texture,
  width: number,
  height: number,
  palette: { darkHex: number; midHex: number; coreHex: number; preserveDarkCores?: boolean },
): VolumetricSpriteRig {
  const group = new THREE.Group();

  const backMat = createMageSpriteSheetMat(tex, {
    additive: false,
    darkHex: palette.darkHex,
    midHex: palette.midHex,
    coreHex: palette.midHex,
    preserveDarkCores: palette.preserveDarkCores ?? true,
    coreBoost: 0.25,
    saturationBoost: 1.15,
    haloStrength: 0.08,
    warpAmp: 0.003,
    edgePadX: 0.075,
    edgePadY: 0.075,
    maxRgb: 0.72,
    disableGrazingFade: true,
  });

  const mainMat = createMageSpriteSheetMat(tex, {
    additive: false,
    darkHex: palette.darkHex,
    midHex: palette.midHex,
    coreHex: palette.coreHex,
    preserveDarkCores: palette.preserveDarkCores ?? true,
    coreBoost: 0.56,
    saturationBoost: 1.28,
    haloStrength: 0.20,
    warpAmp: 0.0042,
    edgePadX: 0.06,
    edgePadY: 0.06,
    maxRgb: 0.90,
    disableGrazingFade: true,
  });

  const frontMat = createMageSpriteSheetMat(tex, {
    additive: true,
    darkHex: palette.midHex,
    midHex: palette.midHex,
    coreHex: palette.coreHex,
    preserveDarkCores: false,
    coreBoost: 0.74,
    saturationBoost: 1.35,
    haloStrength: 0.28,
    warpAmp: 0.0058,
    edgePadX: 0.065,
    edgePadY: 0.065,
    maxRgb: 0.94,
    disableGrazingFade: false,
  });

  const backMesh = new THREE.Mesh(curvedShellGeo, backMat);
  backMesh.scale.set(width * 1.08, height * 1.08, 1.0);
  backMesh.position.z = -0.22;
  backMesh.renderOrder = 12;

  const mainMesh = new THREE.Mesh(curvedShellGeo, mainMat);
  mainMesh.scale.set(width, height, 1.0);
  mainMesh.position.z = 0.0;
  mainMesh.renderOrder = 15;

  const frontMesh = new THREE.Mesh(curvedShellGeo, frontMat);
  frontMesh.scale.set(width * 1.05, height * 1.05, 1.0);
  frontMesh.position.z = 0.22;
  frontMesh.renderOrder = 17;

  // Crossed angled 3D parallax wings so side/overhead camera angles retain true volume
  const wingLeftMesh = new THREE.Mesh(curvedShellGeo, frontMat);
  wingLeftMesh.scale.set(width * 0.88, height * 0.94, 0.9);
  wingLeftMesh.rotation.y = 0.56;
  wingLeftMesh.position.z = 0.04;
  wingLeftMesh.renderOrder = 16;

  const wingRightMesh = new THREE.Mesh(curvedShellGeo, frontMat);
  wingRightMesh.scale.set(width * 0.88, height * 0.94, 0.9);
  wingRightMesh.rotation.y = -0.56;
  wingRightMesh.position.z = 0.04;
  wingRightMesh.renderOrder = 16;

  group.add(backMesh, mainMesh, wingLeftMesh, wingRightMesh, frontMesh);

  return {
    group,
    backMesh,
    mainMesh,
    frontMesh,
    wingLeftMesh,
    wingRightMesh,
    backMat,
    mainMat,
    frontMat,
  };
}

export function updateVolumetricSpriteRig(
  rig: VolumetricSpriteRig,
  exactFrame: number,
  frameMin: number,
  frameMax: number,
  opacity: number,
  scale: number,
  time: number,
  camera?: THREE.Camera,
  camPosScratch?: THREE.Vector3,
): void {
  rig.group.visible = opacity > 0.008;
  if (!rig.group.visible) return;

  if (camera && camPosScratch) {
    rig.group.lookAt(camPosScratch);
  }
  rig.group.scale.setScalar(scale);

  const clamped = THREE.MathUtils.clamp(exactFrame, frameMin, frameMax);
  const frameA = Math.min(frameMax, Math.floor(clamped));
  const frameB = Math.min(frameMax, frameA + 1);
  const blend = clamped - Math.floor(clamped);

  const mats = [rig.backMat, rig.mainMat, rig.frontMat];
  for (let i = 0; i < mats.length; i++) {
    const m = mats[i];
    m.uniforms.uFrameA.value = frameA;
    m.uniforms.uFrameB.value = frameB;
    m.uniforms.uBlend.value = blend;
    m.uniforms.uTime.value = time;
  }

  rig.backMat.uniforms.uOpacity.value = opacity * 0.54;
  rig.backMat.uniforms.uParallaxOffset.value.set(-0.004 * Math.sin(time * 2.2), -0.003);

  rig.mainMat.uniforms.uOpacity.value = opacity * 0.92;
  rig.mainMat.uniforms.uParallaxOffset.value.set(0, 0);

  rig.frontMat.uniforms.uOpacity.value = opacity * 0.56;
  rig.frontMat.uniforms.uParallaxOffset.value.set(0.004 * Math.sin(time * 2.2), 0.003);
}

export function disposeVolumetricSpriteRig(rig: VolumetricSpriteRig): void {
  rig.backMat.dispose();
  rig.mainMat.dispose();
  rig.frontMat.dispose();
}

