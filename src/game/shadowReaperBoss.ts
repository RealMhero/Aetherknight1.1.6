import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  type AssetFetchMeta,
  fetchArrayBufferWithProgress,
  getKnownModelBytes,
  parseGlbArrayBuffer,
} from './assetDownloader';
import { capObjectTexturesResolution, collectMaterialTextures } from './performanceOptimizer';
import { shouldUseLowMemoryAssetMode } from './settings';

export const SHADOW_REAPER_GLB_FILES = [
  'aurasy-v1.glb',
  'flysy-v1.glb',
  'bosssword.glb',
] as const;

const BODY_FILE = 'aurasy-v1.glb';
const WINGS_FILE = 'flysy-v1.glb';
const SCYTHE_FILE = 'bosssword.glb';

// Bone indices for the unified Shadow Reaper humanoid + wing skeleton (21 bones)
const B_PELVIS = 0;
const B_WAIST = 1;
const B_CHEST = 2;
const B_NECK = 3;
const B_HEAD = 4;
const B_L_SHOULDER = 5;
const B_L_ELBOW = 6;
const B_L_WRIST = 7;
const B_R_SHOULDER = 8;
const B_R_ELBOW = 9;
const B_R_WRIST = 10;
const B_L_HIP = 11;
const B_L_KNEE = 12;
const B_L_ANKLE = 13;
const B_R_HIP = 14;
const B_R_KNEE = 15;
const B_R_ANKLE = 16;
const B_L_WING_ROOT = 17;
const B_L_WING_MID = 18;
const B_L_WING_TIP = 19;
const B_R_WING_ROOT = 20;
const B_R_WING_MID = 21;
const B_R_WING_TIP = 22;
const BONE_COUNT = 23;

// Exact measured rest-pose landmarks in unit-scale normalized body space (feet at Y=0, height=1.904)
const BODY_CANONICAL_HEIGHT = 1.904;
const HAND_GRIP_R = new THREE.Vector3(0.54, 0.985, 0.15);
const WING_MOUNT_WORLD = new THREE.Vector3(0, 1.38, -0.18);
const WING_SCALE = 1.15;
const WING_CENTER_Y_OFFSET = 0.08;
// Verified scythe shaft angle in bosssword.glb raw coordinates: slope dx/dy = +0.7424
const SCYTHE_NORM_ROT_Z = Math.PI + Math.atan2(0.7424, 1);

interface ExtractedMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

interface ShadowReaperCache {
  body: ExtractedMeshPart;
  wings: ExtractedMeshPart;
  scythe: ExtractedMeshPart;
  bodyHeight: number;
  wingHalfSpan: number;
}

export interface ShadowReaperPoseInput {
  dt: number;
  animTime: number;
  gaitPhase: number;
  walkAmp: number;
  state: string;
  stateTimer: number;
  windupDur: number;
  attackDur: number;
  activeSkill: string;
  /** 0 = right->left horizontal cleave, 1 = left->right rising uppercut, 2 = 360° overhead guillotine slam */
  comboBeat: 0 | 1 | 2;
  hitRecoil: number;
}

export interface ShadowReaperBossHandle {
  root: THREE.Group;
  meshes: THREE.Mesh[];
  materials: THREE.MeshStandardMaterial[];
  hoverOffsetY: number;
  updatePose: (input: ShadowReaperPoseInput) => void;
  triggerSlashVfx: (beat: 0 | 1 | 2) => void;
  dispose: () => void;
}

let cachedAssets: ShadowReaperCache | null = null;
let inFlightLoad: Promise<ShadowReaperCache> | null = null;
let loadFailed = false;
const readyListeners = new Set<() => void>();
const failListeners = new Set<() => void>();
const sharedLoader = new GLTFLoader();

// Scratch math helpers (zero allocations in per-frame update loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _boneInvWorld = new THREE.Matrix4();

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-8) {
    t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq));
  }
  const dx = px - (ax + abx * t);
  const dy = py - (ay + aby * t);
  const dz = pz - (az + abz * t);
  return dx * dx + dy * dy + dz * dz;
}

function extractPrimaryMeshFromScene(scene: THREE.Object3D): ExtractedMeshPart {
  scene.updateMatrixWorld(true);
  let bestMesh: THREE.Mesh | null = null;
  let bestVertCount = -1;
  scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      const pos = m.geometry.getAttribute('position');
      if (pos && pos.count > bestVertCount) {
        bestVertCount = pos.count;
        bestMesh = m;
      }
    }
  });
  if (!bestMesh) {
    throw new Error('No mesh found inside Shadow Reaper GLB');
  }
  const mesh = bestMesh as THREE.Mesh;
  const geo = mesh.geometry.clone();
  geo.applyMatrix4(mesh.matrixWorld);
  geo.computeVertexNormals();
  const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const stdMat =
    rawMat && (rawMat as THREE.MeshStandardMaterial).isMeshStandardMaterial
      ? ((rawMat as THREE.MeshStandardMaterial).clone() as THREE.MeshStandardMaterial)
      : new THREE.MeshStandardMaterial({ color: 0x1a1523, roughness: 0.5, metalness: 0.55 });
  stdMat.side = THREE.DoubleSide;
  return { geometry: geo, material: stdMat };
}

function disposeExtractedPart(part: ExtractedMeshPart): void {
  part.geometry.dispose();
  const texSet = new Set<THREE.Texture>();
  collectMaterialTextures(part.material, texSet);
  texSet.forEach((t) => t.dispose());
  part.material.dispose();
}

function normalizeBodyGeometry(part: ExtractedMeshPart): number {
  const geo = part.geometry;
  geo.computeBoundingBox();
  if (!geo.boundingBox) return BODY_CANONICAL_HEIGHT;
  _box.copy(geo.boundingBox);
  _box.getCenter(_center);
  _box.getSize(_size);
  // Shift feet cleanly onto y = 0, center XZ on origin
  geo.translate(-_center.x, -_box.min.y, -_center.z);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return Math.max(0.5, _size.y);
}

function skinBodyGeometry(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const count = pos.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  // World-space rest joint coordinates for capsule weight falloff
  const sLx = -0.22, sLy = 1.43, sLz = 0.0;
  const eLx = -0.38, eLy = 1.21, eLz = 0.075;
  const wLx = -0.54, wLy = 0.985, wLz = 0.15;

  const sRx = 0.22, sRy = 1.43, sRz = 0.0;
  const eRx = 0.38, eRy = 1.21, eRz = 0.075;
  const wRx = 0.54, wRy = 0.985, wRz = 0.15;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const absX = Math.abs(x);

    let b0 = B_WAIST, w0 = 1;
    let b1 = B_PELVIS, w1 = 0;
    let b2 = B_CHEST, w2 = 0;
    let b3 = B_NECK, w3 = 0;

    if (y >= 1.50 && absX < 0.21) {
      // Neck & head region
      const headBlend = smoothstep01(1.50, 1.62, y);
      b0 = B_CHEST; w0 = (1 - headBlend) * 0.45;
      b1 = B_NECK; w1 = (1 - headBlend) * 0.55;
      b2 = B_HEAD; w2 = headBlend;
      b3 = B_PELVIS; w3 = 0;
    } else if (y < 0.86) {
      // Legs & pelvis region with soft midline blend so robes/thighs never tear
      const hipFade = smoothstep01(0.70, 0.86, y);
      const isLeft = x < 0;
      const hipB = isLeft ? B_L_HIP : B_R_HIP;
      const kneeB = isLeft ? B_L_KNEE : B_R_KNEE;
      const ankleB = isLeft ? B_L_ANKLE : B_R_ANKLE;

      const kneeBlend = smoothstep01(0.56, 0.36, y);
      const ankleBlend = smoothstep01(0.24, 0.08, y);

      const sideLock = smoothstep01(0.0, 0.075, absX);
      const legW = (1 - hipFade * 0.65) * sideLock;
      const pelvisW = 1 - legW;

      b0 = B_PELVIS; w0 = pelvisW;
      b1 = hipB; w1 = legW * (1 - kneeBlend);
      b2 = kneeB; w2 = legW * kneeBlend * (1 - ankleBlend);
      b3 = ankleB; w3 = legW * kneeBlend * ankleBlend;
    } else {
      // Upper body vs arms
      const isLeft = x < 0;
      const dUpper = isLeft
        ? Math.sqrt(pointToSegmentDistSq(x, y, z, sLx, sLy, sLz, eLx, eLy, eLz))
        : Math.sqrt(pointToSegmentDistSq(x, y, z, sRx, sRy, sRz, eRx, eRy, eRz));
      const dFore = isLeft
        ? Math.sqrt(pointToSegmentDistSq(x, y, z, eLx, eLy, eLz, wLx, wLy, wLz))
        : Math.sqrt(pointToSegmentDistSq(x, y, z, eRx, eRy, eRz, wRx, wRy, wRz));
      const armDist = Math.min(dUpper, dFore);

      // Compute arm mask smoothly outside torso width (absX > 0.21) & near arm capsule
      const lateralGate = smoothstep01(0.18, 0.29, absX) * smoothstep01(1.56, 1.44, y);
      const capsuleGate = 1 - smoothstep01(0.11, 0.23, armDist);
      const armMask = Math.max(lateralGate * smoothstep01(0.26, 0.42, absX), lateralGate * capsuleGate);

      if (armMask > 0.04) {
        const shB = isLeft ? B_L_SHOULDER : B_R_SHOULDER;
        const elB = isLeft ? B_L_ELBOW : B_R_ELBOW;
        const wrB = isLeft ? B_L_WRIST : B_R_WRIST;

        // Progress down arm from shoulder (0) -> elbow (0.5) -> wrist (1)
        const sx = isLeft ? sLx : sRx;
        const wx = isLeft ? wLx : wRx;
        const armDirX = wx - sx;
        const armDirY = (isLeft ? wLy : wRy) - (isLeft ? sLy : sRy);
        const armDirZ = (isLeft ? wLz : wRz) - (isLeft ? sLz : sRz);
        const armLenSq = armDirX * armDirX + armDirY * armDirY + armDirZ * armDirZ;
        const along = Math.max(
          0,
          Math.min(1, ((x - sx) * armDirX + (y - sLy) * armDirY + (z - sLz) * armDirZ) / armLenSq),
        );

        const elBlend = smoothstep01(0.32, 0.58, along);
        const wrBlend = smoothstep01(0.68, 0.90, along);

        b0 = B_CHEST; w0 = 1 - armMask;
        b1 = shB; w1 = armMask * (1 - elBlend);
        b2 = elB; w2 = armMask * elBlend * (1 - wrBlend);
        b3 = wrB; w3 = armMask * elBlend * wrBlend;
      } else {
        // Spine torso blend: pelvis -> waist -> chest
        const waistUp = smoothstep01(0.84, 1.02, y);
        const chestUp = smoothstep01(1.06, 1.32, y);
        b0 = B_PELVIS; w0 = 1 - waistUp;
        b1 = B_WAIST; w1 = waistUp * (1 - chestUp);
        b2 = B_CHEST; w2 = waistUp * chestUp;
        b3 = B_NECK; w3 = 0;
      }
    }

    const sum = w0 + w1 + w2 + w3;
    const inv = sum > 1e-6 ? 1 / sum : 1;
    const base = i * 4;
    skinIndices[base] = b0;
    skinIndices[base + 1] = b1;
    skinIndices[base + 2] = b2;
    skinIndices[base + 3] = b3;
    skinWeights[base] = w0 * inv;
    skinWeights[base + 1] = w1 * inv;
    skinWeights[base + 2] = w2 * inv;
    skinWeights[base + 3] = w3 * inv;
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

function normalizeAndSkinWings(part: ExtractedMeshPart): number {
  const geo = part.geometry;
  geo.computeBoundingBox();
  if (!geo.boundingBox) return 1.0;
  _box.copy(geo.boundingBox);
  _box.getCenter(_center);
  _box.getSize(_size);

  // Center wing bridge at origin, scale to dramatic demonic wingspan, mount at chest back
  geo.translate(-_center.x, -_center.y, -_center.z);
  geo.scale(WING_SCALE, WING_SCALE, WING_SCALE);
  geo.translate(
    WING_MOUNT_WORLD.x,
    WING_MOUNT_WORLD.y + WING_CENTER_Y_OFFSET,
    WING_MOUNT_WORLD.z,
  );
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const halfSpan = Math.max(0.45, (_size.x * WING_SCALE) * 0.5);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const count = pos.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const absX = Math.abs(x);
    const u = Math.max(0, Math.min(1, absX / halfSpan));
    const isLeft = x < 0;

    const rootB = isLeft ? B_L_WING_ROOT : B_R_WING_ROOT;
    const midB = isLeft ? B_L_WING_MID : B_R_WING_MID;
    const tipB = isLeft ? B_L_WING_TIP : B_R_WING_TIP;

    // Lock center bridge smoothly onto B_CHEST so left/right seam never tears
    const bridgeLock = 1 - smoothstep01(0.02, 0.14, u);
    const midBlend = smoothstep01(0.18, 0.56, u);
    const tipBlend = smoothstep01(0.56, 0.92, u);

    const wingW = 1 - bridgeLock;
    const wChest = bridgeLock;
    const wRoot = wingW * (1 - midBlend);
    const wMid = wingW * midBlend * (1 - tipBlend);
    const wTip = wingW * midBlend * tipBlend;

    const sum = wChest + wRoot + wMid + wTip;
    const inv = sum > 1e-6 ? 1 / sum : 1;
    const base = i * 4;
    skinIndices[base] = B_CHEST;
    skinIndices[base + 1] = rootB;
    skinIndices[base + 2] = midB;
    skinIndices[base + 3] = tipB;
    skinWeights[base] = wChest * inv;
    skinWeights[base + 1] = wRoot * inv;
    skinWeights[base + 2] = wMid * inv;
    skinWeights[base + 3] = wTip * inv;
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  return halfSpan;
}

function normalizeScytheGeometry(part: ExtractedMeshPart): void {
  const geo = part.geometry;
  // Exact verified alignment so shaft is vertical and curved scythe blade sweeps across top forward (+Z)
  geo.rotateZ(SCYTHE_NORM_ROT_Z);
  geo.translate(-0.08, 0.25, 0);
  geo.rotateY(-Math.PI * 0.5);
  geo.scale(1.18, 1.18, 1.18);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

function notifyReady(): void {
  for (const cb of [...readyListeners]) {
    cb();
  }
  readyListeners.clear();
  failListeners.clear();
}

function notifyFailed(): void {
  for (const cb of [...failListeners]) {
    cb();
  }
  failListeners.clear();
}

export function areShadowReaperBossGlbsReady(): boolean {
  return cachedAssets !== null;
}

export function isShadowReaperBossGlbsFailed(): boolean {
  return loadFailed;
}

export function onShadowReaperBossReady(cb: () => void): () => void {
  if (cachedAssets) {
    cb();
    return () => {};
  }
  readyListeners.add(cb);
  return () => {
    readyListeners.delete(cb);
  };
}

export function onShadowReaperBossFailed(cb: () => void): () => void {
  if (loadFailed) {
    cb();
    return () => {};
  }
  failListeners.add(cb);
  return () => {
    failListeners.delete(cb);
  };
}

export function preloadShadowReaperBossGlbs(
  onBytes?: (url: string, loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<ShadowReaperCache> {
  if (cachedAssets) {
    for (const f of SHADOW_REAPER_GLB_FILES) {
      const url = `/models/${f}`;
      const known = getKnownModelBytes(url);
      onBytes?.(url, known, known, { fromCache: true });
    }
    return Promise.resolve(cachedAssets);
  }
  if (inFlightLoad) return inFlightLoad;

  loadFailed = false;
  const lowMem = shouldUseLowMemoryAssetMode();

  const loadOne = async (file: string): Promise<ExtractedMeshPart> => {
    const url = `/models/${file}`;
    const buf = await fetchArrayBufferWithProgress(url, (loaded, total, meta) => {
      onBytes?.(url, loaded, total, meta);
    });
    const gltf = await parseGlbArrayBuffer(sharedLoader, buf);
    if (lowMem) {
      capObjectTexturesResolution(gltf.scene, 512, 256);
    }
    return extractPrimaryMeshFromScene(gltf.scene);
  };

  inFlightLoad = Promise.all([
    loadOne(BODY_FILE),
    loadOne(WINGS_FILE),
    loadOne(SCYTHE_FILE),
  ])
    .then(([body, wings, scythe]) => {
      const bodyHeight = normalizeBodyGeometry(body);
      skinBodyGeometry(body.geometry);
      const wingHalfSpan = normalizeAndSkinWings(wings);
      normalizeScytheGeometry(scythe);

      cachedAssets = {
        body,
        wings,
        scythe,
        bodyHeight,
        wingHalfSpan,
      };
      inFlightLoad = null;
      notifyReady();
      return cachedAssets;
    })
    .catch((err) => {
      inFlightLoad = null;
      loadFailed = true;
      console.warn('Failed to preload Shadow Reaper boss GLBs:', err);
      notifyFailed();
      throw err;
    });

  return inFlightLoad;
}

export function disposeShadowReaperBossGlbs(): void {
  if (!cachedAssets) return;
  disposeExtractedPart(cachedAssets.body);
  disposeExtractedPart(cachedAssets.wings);
  disposeExtractedPart(cachedAssets.scythe);
  cachedAssets = null;
}

/**
 * Shared GLSL value noise, FBM, and ridged lightning helpers for organic non-geometric VFX.
 */
const GLSL_ORGANIC_NOISE = `
float _srHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float _srNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(_srHash(i + vec2(0.0, 0.0)), _srHash(i + vec2(1.0, 0.0)), u.x),
    mix(_srHash(i + vec2(0.0, 1.0)), _srHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float _srFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * _srNoise(p);
    p = rot * p * 2.04 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}
float _srRidge(vec2 p) {
  return 1.0 - abs(_srFbm(p) * 2.0 - 1.0);
}
`;

/**
 * Celestial-gothic 8-point arcane halo behind the boss head (matches Main Pose in reference art).
 */
function createArcaneHaloTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // Soft radial ambient glow behind the rune rings
    const bg = ctx.createRadialGradient(c, c, size * 0.05, c, c, size * 0.48);
    bg.addColorStop(0, 'rgba(147, 197, 253, 0.30)');
    bg.addColorStop(0.45, 'rgba(99, 102, 241, 0.22)');
    bg.addColorStop(0.75, 'rgba(67, 56, 202, 0.08)');
    bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(c, c);

    // Outer & inner luminous rune rings
    const drawGlowRing = (r: number, lw: number, alpha: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    };
    drawGlowRing(size * 0.33, 6, 0.26, '#818cf8');
    drawGlowRing(size * 0.33, 2.2, 0.88, '#e0f2fe');
    drawGlowRing(size * 0.26, 3.5, 0.24, '#6366f1');
    drawGlowRing(size * 0.26, 1.3, 0.72, '#bfdbfe');

    // 8 gothic celestial star spikes & diamonds
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 - Math.PI * 0.5;
      const isMajor = i % 2 === 0;
      const rIn = size * 0.24;
      const rOut = isMajor ? size * (i === 0 ? 0.47 : 0.42) : size * 0.37;
      ctx.save();
      ctx.rotate(ang);
      ctx.globalAlpha = isMajor ? 0.88 : 0.62;
      const grad = ctx.createLinearGradient(rIn, 0, rOut, 0);
      grad.addColorStop(0, 'rgba(99, 102, 241, 0.15)');
      grad.addColorStop(0.55, 'rgba(191, 219, 254, 0.92)');
      grad.addColorStop(1, 'rgba(240, 249, 255, 0.0)');
      ctx.fillStyle = grad;
      const w = isMajor ? 7.5 : 4.2;
      ctx.beginPath();
      ctx.moveTo(rIn, 0);
      ctx.lineTo(rIn + (rOut - rIn) * 0.35, -w);
      ctx.lineTo(rOut, 0);
      ctx.lineTo(rIn + (rOut - rIn) * 0.35, w);
      ctx.closePath();
      ctx.fill();

      // Delicate rune tick arc halfway between spikes
      ctx.rotate(Math.PI / 8);
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(size * 0.295, 0, isMajor ? 2.8 : 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Multi-tendril ink-cloud smoke texture (NormalBlending makes abyssal midnight wisps velvety & organic).
 */
function createBlackAuraSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const blobs = [
      { x: 0.49, y: 0.54, r: 0.44, a: 0.92, col: '3, 2, 10' },
      { x: 0.30, y: 0.46, r: 0.33, a: 0.78, col: '9, 7, 26' },
      { x: 0.68, y: 0.50, r: 0.34, a: 0.76, col: '12, 9, 34' },
      { x: 0.44, y: 0.24, r: 0.29, a: 0.58, col: '30, 26, 78' },
      { x: 0.62, y: 0.26, r: 0.25, a: 0.48, col: '48, 42, 138' },
      { x: 0.25, y: 0.66, r: 0.24, a: 0.54, col: '14, 10, 38' },
      { x: 0.72, y: 0.68, r: 0.22, a: 0.50, col: '10, 8, 30' },
      { x: 0.50, y: 0.70, r: 0.28, a: 0.62, col: '6, 4, 18' },
    ];
    for (const b of blobs) {
      const gx = b.x * size;
      const gy = b.y * size;
      const gr = b.r * size;
      const grad = ctx.createRadialGradient(gx, gy, gr * 0.03, gx, gy, gr);
      grad.addColorStop(0, `rgba(${b.col}, ${b.a})`);
      grad.addColorStop(0.46, `rgba(${b.col}, ${b.a * 0.58})`);
      grad.addColorStop(0.78, `rgba(${b.col}, ${b.a * 0.18})`);
      grad.addColorStop(1, `rgba(${b.col}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Elongated glowing pale-blue soul wisp / slash spark texture.
 */
function createSoulSparkTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(240, 249, 255, 1.0)');
    grad.addColorStop(0.24, 'rgba(147, 197, 253, 0.85)');
    grad.addColorStop(0.58, 'rgba(99, 102, 241, 0.36)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Multi-branch jagged electric lightning arc texture (ice-white core + spectral indigo halo).
 */
function createLightningArcTexture(seed = 1): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    let s = seed * 16807;
    const rand = () => {
      s = (s * 48271) % 2147483647;
      return (s - 1) / 2147483646;
    };
    const drawBolt = (pts: Array<[number, number]>, width: number, color: string, alpha: number) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
      ctx.restore();
    };
    const mainPts: Array<[number, number]> = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const env = Math.sin(t * Math.PI);
      const x = t * (w - 16) + 8;
      const y = h * 0.5 + (rand() - 0.5) * h * 0.52 * env;
      mainPts.push([x, y]);
    }
    drawBolt(mainPts, 14, '#6366f1', 0.34);
    drawBolt(mainPts, 6.5, '#93c5fd', 0.72);
    drawBolt(mainPts, 2.2, '#f0f9ff', 1.0);

    // Subtle organic sub-branches
    for (let b = 0; b < 4; b++) {
      const idx = 3 + Math.floor(rand() * (steps - 6));
      let [bx, by] = mainPts[idx];
      const bPts: Array<[number, number]> = [[bx, by]];
      const dir = rand() > 0.5 ? 1 : -1;
      for (let k = 0; k < 4; k++) {
        bx += 12 + rand() * 14;
        by += dir * (8 + rand() * 14) + (rand() - 0.5) * 10;
        bPts.push([bx, by]);
      }
      drawBolt(bPts, 5, '#818cf8', 0.30);
      drawBolt(bPts, 1.5, '#e0f2fe', 0.85);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a 3D curved organic slash ribbon shell (parabolic needle taper + subtle bowl arch + helical twist)
 * so scythe slashes feel dimensional and razor-sharp from EVERY camera angle.
 */
function buildCurvedSlashRibbonGeo(
  innerR: number,
  outerR: number,
  arcAngle: number,
  bowlLift: number,
  segs = 56,
  rings = 5,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rowLen = rings + 1;

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const ang = -arcAngle * 0.5 + arcAngle * u;
    const sinA = Math.sin(ang);
    const cosA = Math.cos(ang);
    // Razor-sharp needle taper at both head (u=1) and tail (u=0)
    const taper = Math.pow(Math.sin(u * Math.PI), 0.78);
    const curInner = innerR + (outerR - innerR) * 0.24 * (1 - taper);
    const curOuter = innerR + (outerR - innerR) * (0.06 + 0.94 * taper);
    // Gentle 3D bowl arch & trailing sweep lift
    const arcLift = Math.sin(u * Math.PI) * bowlLift * 0.35;

    for (let j = 0; j <= rings; j++) {
      const v = j / rings;
      const r = curInner + (curOuter - curInner) * v;
      // Curve outer blade edge forward/down subtly like a real sweeping scythe wave
      const yCurve = (1 - v) * bowlLift * 0.42 - Math.pow(v, 1.8) * bowlLift * 0.22 + arcLift * (0.6 - v);
      positions.push(sinA * r, yCurve, cosA * r);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < rings; j++) {
      const a = i * rowLen + j;
      const b = a + 1;
      const c = (i + 1) * rowLen + j;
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

/**
 * Builds a sleek 3D twisting spiral ribbon funnel for Skill 02 (Abyssal Vortex).
 */
function buildSpiralVortexRibbonGeo(
  baseR: number,
  topR: number,
  height: number,
  turns: number,
  ribbonWidth: number,
  segs = 64,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const ang = u * Math.PI * 2 * turns;
    const r = baseR + (topR - baseR) * Math.pow(u, 0.85);
    const y = u * height;
    const taper = Math.sin(u * Math.PI);
    const hw = ribbonWidth * (0.2 + 0.8 * taper);
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    const flare = 0.26 * hw;
    positions.push(x * (1 - flare / Math.max(0.2, r)), y - hw * 0.5, z * (1 - flare / Math.max(0.2, r)));
    uvs.push(u, 0);
    positions.push(x * (1 + flare / Math.max(0.2, r)), y + hw * 0.5, z * (1 + flare / Math.max(0.2, r)));
    uvs.push(u, 1);
    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Luminous razor-sharp blade-light slash shader (icy white leading edge -> cerulean blue -> indigo wisps).
 * Uses 3-octave FBM noise erosion so edges look like painted razor light, NEVER flat geometric strips.
 */
function createRazorLightSlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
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
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      ${GLSL_ORGANIC_NOISE}
      void main() {
        if (uOpacity <= 0.005) discard;
        // Sweep head shoots fast along arc (0 -> 1.25) while ragged tail dissolves organically
        float head = uProgress * 1.32 - 0.06;
        float nWarp = _srFbm(vec2(vUv.x * 7.5 - uTime * 3.8, vUv.y * 4.5));
        float nFine = _srFbm(vec2(vUv.x * 19.0 - uTime * 7.5, vUv.y * 9.0));
        float leadEdge = head + (nFine - 0.5) * 0.07;
        float tailEdge = head - 0.62 - (nWarp - 0.5) * 0.24;

        float sweepMask = smoothstep(leadEdge + 0.04, leadEdge - 0.06, vUv.x)
                        * smoothstep(tailEdge - 0.14, tailEdge + 0.20, vUv.x);
        // Razor-sharp parabolic tip fade on both arc ends
        float tipEnv = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265), 0.55);

        // Multi-strand wind fiber streaks racing along vUv.x
        float streaks = pow(_srNoise(vec2(vUv.x * 9.0 - uTime * 5.2, vUv.y * 14.0)), 1.35);
        float ridgeBolt = pow(_srRidge(vec2(vUv.x * 12.0 - uTime * 6.0, vUv.y * 5.2)), 4.5);

        // Blinding razor cutting edge focused near outer lip v = 0.80..0.94 with feathered inner mist
        float innerMist = smoothstep(0.02, 0.55, vUv.y - (nWarp - 0.5) * 0.34);
        float outerLip = smoothstep(1.0, 0.86, vUv.y + (nFine - 0.5) * 0.09);
        float razorCore = smoothstep(0.68, 0.88, vUv.y) * smoothstep(0.99, 0.89, vUv.y);
        float secondaryRib = smoothstep(0.32, 0.54, vUv.y) * smoothstep(0.76, 0.52, vUv.y) * (0.45 + 0.55 * streaks);

        float bodyAlpha = innerMist * outerLip * (0.36 + 0.64 * streaks) * sweepMask * tipEnv;
        float alpha = (bodyAlpha * 0.72 + razorCore * sweepMask * tipEnv * 1.15 + secondaryRib * sweepMask * tipEnv * 0.45 + ridgeBolt * sweepMask * innerMist * 0.65) * uOpacity;
        if (alpha <= 0.01) discard;

        vec3 deepIndigo = vec3(0.24, 0.20, 0.78);
        vec3 arcaneBlue = vec3(0.38, 0.64, 0.99);
        vec3 iceWhite   = vec3(0.94, 0.98, 1.00);

        vec3 col = mix(deepIndigo, arcaneBlue, smoothstep(0.22, 0.76, vUv.y + (nWarp - 0.5) * 0.2));
        col = mix(col, iceWhite, clamp(razorCore * 0.92 + ridgeBolt * 0.65, 0.0, 1.0));
        gl_FragColor = vec4(col * 1.38, clamp(alpha, 0.0, 0.98));
      }
    `,
  });
}

/**
 * Billowing dark-indigo smoke wake trailing behind each razor slash (NormalBlending gives true darkness & depth).
 */
function createShadowWakeSlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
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
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      ${GLSL_ORGANIC_NOISE}
      void main() {
        if (uOpacity <= 0.005) discard;
        float n = _srFbm(vec2(vUv.x * 6.5 - uTime * 2.8, vUv.y * 4.2 + 1.7));
        float head = uProgress * 1.24 - 0.08;
        float sweepMask = smoothstep(head + 0.06, head - 0.10, vUv.x)
                        * smoothstep(head - 0.85 - (n - 0.5) * 0.28, head - 0.24, vUv.x);
        float tipEnv = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        float crossMask = smoothstep(0.0, 0.36, vUv.y - (n - 0.5) * 0.35) * smoothstep(1.0, 0.62, vUv.y + (n - 0.5) * 0.22);
        float alpha = sweepMask * tipEnv * crossMask * (0.45 + 0.55 * n) * uOpacity;
        if (alpha <= 0.01) discard;
        vec3 col = mix(vec3(0.015, 0.01, 0.05), vec3(0.14, 0.12, 0.38), smoothstep(0.45, 0.9, vUv.y) * n);
        gl_FragColor = vec4(col, clamp(alpha * 0.88, 0.0, 0.86));
      }
    `,
  });
}

/**
 * Swirling translucent vortex wind-blade shader for Skill 02 (Abyssal Vortex).
 */
function createVortexRibbonMaterial(isDarkWake: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: isDarkWake ? THREE.NormalBlending : THREE.AdditiveBlending,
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
      ${GLSL_ORGANIC_NOISE}
      void main() {
        if (uOpacity <= 0.005) discard;
        float n = _srFbm(vec2(vUv.x * 14.0 - uTime * 5.6, vUv.y * 5.5));
        float ridge = pow(_srRidge(vec2(vUv.x * 18.0 - uTime * 7.2, vUv.y * 4.5)), 3.2);
        float edgeFade = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265)
                       * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float alpha = edgeFade * (0.28 + 0.72 * n) * uOpacity;
        if (alpha <= 0.01) discard;
        ${
          isDarkWake
            ? `vec3 col = mix(vec3(0.02, 0.01, 0.06), vec3(0.16, 0.14, 0.42), n);
               gl_FragColor = vec4(col, clamp(alpha * 0.85, 0.0, 0.82));`
            : `vec3 col = mix(vec3(0.32, 0.30, 0.88), vec3(0.88, 0.96, 1.0), clamp(ridge * 0.95, 0.0, 1.0));
               gl_FragColor = vec4(col * 1.25, clamp(alpha * 0.72 + ridge * edgeFade * uOpacity * 0.65, 0.0, 0.92));`
        }
      }
    `,
  });
}

/**
 * Refined onBeforeCompile PBR rim & wing lightning shader matching the reference art's indigo-ice aura.
 */
function createDarkAuraRimShader(
  mat: THREE.MeshStandardMaterial,
  timeUniform: { value: number },
  intensityUniform: { value: number },
  cacheKey: string,
  mode: 'body' | 'wings' | 'scythe',
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDarkAuraTime = timeUniform;
    shader.uniforms.uDarkAuraPower = intensityUniform;
    shader.fragmentShader =
      `uniform float uDarkAuraTime;\nuniform float uDarkAuraPower;\n` +
      `float _srSRH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n` +
      `float _srSRN(vec2 p){vec2 i=floor(p);vec2 f=fract(p);vec2 u=f*f*(3.0-2.0*f);return mix(mix(_srSRH(i),_srSRH(i+vec2(1,0)),u.x),mix(_srSRH(i+vec2(0,1)),_srSRH(i+vec2(1,1)),u.x),u.y);}\n` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec3 _sn = normalize(vNormal);
          vec3 _sv = normalize(vViewPosition);
          float _sRim = pow(clamp(1.0 - max(dot(_sn, _sv), 0.0), 0.0, 1.0), ${mode === 'scythe' ? '1.55' : '2.15'});
          float _sPulse = 0.78 + 0.22 * sin(uDarkAuraTime * 3.4 + vViewPosition.y * 3.2 - vViewPosition.x * 1.8);
          vec3 _sIndigo = vec3(0.32, 0.28, 0.92);
          vec3 _sIceBlue = vec3(0.76, 0.91, 1.00);
          ${
            mode === 'wings'
              ? `float _v1 = 1.0 - abs(_srSRN(vViewPosition.xy * 7.8 + vec2(uDarkAuraTime * 2.0, -uDarkAuraTime * 1.4)) * 2.0 - 1.0);
                 float _v2 = 1.0 - abs(_srSRN(vViewPosition.xy * 14.5 - vec2(uDarkAuraTime * 2.8, uDarkAuraTime * 1.1)) * 2.0 - 1.0);
                 float _veins = pow(clamp(_v1 * 0.68 + _v2 * 0.58, 0.0, 1.0), 4.6);
                 vec3 _wCol = mix(_sIndigo, _sIceBlue, smoothstep(0.38, 0.90, _sRim + _veins * 0.55));
                 totalEmissiveRadiance += _wCol * ((_sRim * 1.15 + _veins * 1.75) * _sPulse * uDarkAuraPower);`
              : mode === 'scythe'
                ? `float _runes = pow(1.0 - abs(_srSRN(vViewPosition.xy * 16.0 + vec2(0.0, uDarkAuraTime * 2.6)) * 2.0 - 1.0), 4.0);
                   vec3 _bCol = mix(_sIndigo, _sIceBlue, smoothstep(0.24, 0.80, _sRim + _runes * 0.42));
                   totalEmissiveRadiance += _bCol * ((_sRim * 1.9 + _runes * 1.05) * _sPulse * uDarkAuraPower);`
                : `vec3 _rCol = mix(_sIndigo, _sIceBlue, smoothstep(0.55, 0.98, _sRim));
                   totalEmissiveRadiance += _rCol * (_sRim * 1.05 * _sPulse * uDarkAuraPower);`
          }
        }`,
      );
  };
}

/**
 * Instantiates the composite Shadow Reaper winged boss (`aurasy-v1.glb` + `flysy-v1.glb` + `bosssword.glb`)
 * scaled proportionally to targetHeight (default 5.1m) with organic dark-indigo & icy blue-white VFX matching reference art.
 */
export function createShadowReaperBossInstance(
  targetHeight: number,
  trackDisposable?: <T extends { dispose: () => void }>(item: T) => T,
): ShadowReaperBossHandle | null {
  if (!cachedAssets) return null;

  const localDisposables: Array<{ dispose: () => void }> = [];
  const trackLocal = <T extends { dispose: () => void }>(item: T): T => {
    localDisposables.push(item);
    return item;
  };
  const trackOuter = <T extends { dispose: () => void }>(item: T): T => {
    return trackDisposable ? trackDisposable(item) : item;
  };

  // Proportional scale factor (1.0 at halved targetHeight = 5.1m)
  const fxScale = targetHeight / 5.1;

  const root = new THREE.Group();
  root.name = 'ShadowReaperBossGlb';

  // Build unified skeleton at unit scale (1,1,1) BEFORE applying uniformScale!
  const rigRoot = new THREE.Group();
  rigRoot.name = 'ShadowReaperRigRoot';
  root.add(rigRoot);

  const bones: THREE.Bone[] = Array.from({ length: BONE_COUNT }, () => new THREE.Bone());
  bones[B_PELVIS].position.set(0, 0.80, 0);
  bones[B_WAIST].position.set(0, 0.15, 0);
  bones[B_CHEST].position.set(0, 0.29, 0);
  bones[B_NECK].position.set(0, 0.32, 0.005);
  bones[B_HEAD].position.set(0, 0.10, 0.005);

  bones[B_L_SHOULDER].position.set(-0.22, 0.19, 0.0);
  bones[B_L_ELBOW].position.set(-0.16, -0.22, 0.075);
  bones[B_L_WRIST].position.set(-0.16, -0.225, 0.075);

  bones[B_R_SHOULDER].position.set(0.22, 0.19, 0.0);
  bones[B_R_ELBOW].position.set(0.16, -0.22, 0.075);
  bones[B_R_WRIST].position.set(0.16, -0.225, 0.075);

  bones[B_L_HIP].position.set(-0.22, 0, 0);
  bones[B_L_KNEE].position.set(-0.005, -0.34, 0.01);
  bones[B_L_ANKLE].position.set(0, -0.32, -0.01);

  bones[B_R_HIP].position.set(0.22, 0, 0);
  bones[B_R_KNEE].position.set(0.005, -0.34, 0.01);
  bones[B_R_ANKLE].position.set(0, -0.32, -0.01);

  const wHalf = cachedAssets.wingHalfSpan;
  bones[B_L_WING_ROOT].position.set(-0.09, 0.14 + WING_CENTER_Y_OFFSET, -0.18);
  bones[B_L_WING_MID].position.set(-wHalf * 0.38, 0.06, -0.04);
  bones[B_L_WING_TIP].position.set(-wHalf * 0.44, 0.04, -0.02);

  bones[B_R_WING_ROOT].position.set(0.09, 0.14 + WING_CENTER_Y_OFFSET, -0.18);
  bones[B_R_WING_MID].position.set(wHalf * 0.38, 0.06, -0.04);
  bones[B_R_WING_TIP].position.set(wHalf * 0.44, 0.04, -0.02);

  rigRoot.add(bones[B_PELVIS]);
  bones[B_PELVIS].add(bones[B_WAIST]);
  bones[B_WAIST].add(bones[B_CHEST]);
  bones[B_CHEST].add(bones[B_NECK]);
  bones[B_NECK].add(bones[B_HEAD]);

  bones[B_CHEST].add(bones[B_L_SHOULDER]);
  bones[B_L_SHOULDER].add(bones[B_L_ELBOW]);
  bones[B_L_ELBOW].add(bones[B_L_WRIST]);

  bones[B_CHEST].add(bones[B_R_SHOULDER]);
  bones[B_R_SHOULDER].add(bones[B_R_ELBOW]);
  bones[B_R_ELBOW].add(bones[B_R_WRIST]);

  bones[B_PELVIS].add(bones[B_L_HIP]);
  bones[B_L_HIP].add(bones[B_L_KNEE]);
  bones[B_L_KNEE].add(bones[B_L_ANKLE]);

  bones[B_PELVIS].add(bones[B_R_HIP]);
  bones[B_R_HIP].add(bones[B_R_KNEE]);
  bones[B_R_KNEE].add(bones[B_R_ANKLE]);

  bones[B_CHEST].add(bones[B_L_WING_ROOT]);
  bones[B_L_WING_ROOT].add(bones[B_L_WING_MID]);
  bones[B_L_WING_MID].add(bones[B_L_WING_TIP]);

  bones[B_CHEST].add(bones[B_R_WING_ROOT]);
  bones[B_R_WING_ROOT].add(bones[B_R_WING_MID]);
  bones[B_R_WING_MID].add(bones[B_R_WING_TIP]);

  rigRoot.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  const auraShaderTime = { value: 0 };
  const auraShaderPower = { value: 1.0 };

  const bodyMat = trackOuter(cachedAssets.body.material.clone());
  bodyMat.color.multiplyScalar(0.66);
  bodyMat.roughness = 0.34;
  bodyMat.metalness = 0.56;
  bodyMat.emissive.setHex(0x131130);
  bodyMat.emissiveIntensity = 0.44;
  createDarkAuraRimShader(bodyMat, auraShaderTime, auraShaderPower, 'shadow_reaper_body_v2', 'body');

  const wingsMat = trackOuter(cachedAssets.wings.material.clone());
  wingsMat.color.multiplyScalar(0.52);
  wingsMat.roughness = 0.42;
  wingsMat.metalness = 0.35;
  wingsMat.emissive.setHex(0x0f0c29);
  wingsMat.emissiveIntensity = 0.48;
  createDarkAuraRimShader(wingsMat, auraShaderTime, auraShaderPower, 'shadow_reaper_wings_v2', 'wings');

  const scytheMat = trackOuter(cachedAssets.scythe.material.clone());
  scytheMat.color.multiplyScalar(0.84);
  scytheMat.roughness = 0.2;
  scytheMat.metalness = 0.82;
  scytheMat.emissive.setHex(0x1e295d);
  scytheMat.emissiveIntensity = 0.58;
  createDarkAuraRimShader(scytheMat, auraShaderTime, auraShaderPower, 'shadow_reaper_scythe_v2', 'scythe');

  const bodyMesh = new THREE.SkinnedMesh(cachedAssets.body.geometry, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = false;
  bodyMesh.frustumCulled = false;
  bodyMesh.bindMode = THREE.AttachedBindMode;
  bodyMesh.bind(skeleton, new THREE.Matrix4());
  rigRoot.add(bodyMesh);

  const wingsMesh = new THREE.SkinnedMesh(cachedAssets.wings.geometry, wingsMat);
  wingsMesh.castShadow = true;
  wingsMesh.receiveShadow = false;
  wingsMesh.frustumCulled = false;
  wingsMesh.bindMode = THREE.AttachedBindMode;
  wingsMesh.bind(skeleton, new THREE.Matrix4());
  rigRoot.add(wingsMesh);

  // Mount scythe directly inside right wrist bone at exact hand grip socket (unit-scale local transform)
  const scytheMount = new THREE.Group();
  scytheMount.name = 'ShadowReaperScytheMount';
  _boneInvWorld.copy(bones[B_R_WRIST].matrixWorld).invert();
  _vecA.copy(HAND_GRIP_R).applyMatrix4(_boneInvWorld);
  scytheMount.position.copy(_vecA);
  // Two-handed diagonal scythe grip matching reference art (blade low on viewer-left/boss-right, shaft rising across chest)
  scytheMount.rotation.set(0.22, -0.34, -2.16);
  const scytheMesh = new THREE.Mesh(cachedAssets.scythe.geometry, scytheMat);
  scytheMesh.castShadow = true;
  scytheMesh.receiveShadow = false;
  scytheMesh.frustumCulled = false;
  scytheMount.add(scytheMesh);
  bones[B_R_WRIST].add(scytheMount);

  // ── Arcane Celestial Crown-Halo hovering behind the horned head (in bone unit space!) ───────
  const haloTex = trackLocal(createArcaneHaloTexture());
  const haloMat = trackLocal(
    new THREE.MeshBasicMaterial({
      map: haloTex,
      color: 0xdbeafe,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
    }),
  );
  const haloMesh = new THREE.Mesh(trackLocal(new THREE.PlaneGeometry(0.95, 0.95)), haloMat);
  haloMesh.position.set(0, 0.08, -0.22);
  haloMesh.frustumCulled = false;
  bones[B_HEAD].add(haloMesh);

  // Apply uniform scale AFTER skeleton binding so boss height matches targetHeight EXACTLY
  const uniformScale = targetHeight / Math.max(0.5, cachedAssets.bodyHeight);
  root.scale.setScalar(uniformScale);
  root.updateMatrixWorld(true);

  const invRootScale = 1 / uniformScale;

  // ── Procedural Textures ─────────────────────────────────────────────────────────────────────
  const blackSmokeTex = trackLocal(createBlackAuraSmokeTexture());
  const sparkTex = trackLocal(createSoulSparkTexture());
  const boltTexA = trackLocal(createLightningArcTexture(3));
  const boltTexB = trackLocal(createLightningArcTexture(17));

  // ── Abyssal Aura Group (world meters relative to boss root) ─────────────────────────────────
  const auraGroup = new THREE.Group();
  auraGroup.name = 'ShadowReaperDarkAura';
  auraGroup.scale.setScalar(invRootScale);
  root.add(auraGroup);

  interface SmokeWisp {
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    angle: number;
    radius: number;
    height: number;
    speed: number;
    riseSpeed: number;
    baseScale: number;
  }
  const smokeWisps: SmokeWisp[] = [];
  const smokeCount = shouldUseLowMemoryAssetMode() ? 22 : 34;
  for (let i = 0; i < smokeCount; i++) {
    const isLowerCore = i < Math.floor(smokeCount * 0.42);
    const mat = trackLocal(
      new THREE.SpriteMaterial({
        map: blackSmokeTex,
        color: i % 5 === 0 ? 0x1b174d : i % 3 === 0 ? 0x060414 : 0x020108,
        transparent: true,
        depthWrite: false,
        opacity: isLowerCore ? 0.78 : 0.66,
        blending: THREE.NormalBlending,
      }),
    );
    const sp = new THREE.Sprite(mat);
    const w: SmokeWisp = {
      sprite: sp,
      mat,
      angle: (i / smokeCount) * Math.PI * 2 + Math.random() * 0.45,
      radius: (isLowerCore ? 0.55 + (i % 3) * 0.28 : 0.85 + (i % 4) * 0.38) * fxScale,
      height: (i / smokeCount) * (isLowerCore ? 2.4 : 5.3) * fxScale,
      speed: (i % 2 === 0 ? 1 : -1) * (0.8 + Math.random() * 0.72),
      riseSpeed: (isLowerCore ? 0.72 + Math.random() * 0.48 : 0.95 + Math.random() * 0.75) * fxScale,
      baseScale: (isLowerCore ? 1.85 + (i % 3) * 0.55 : 1.65 + (i % 3) * 0.62) * fxScale,
    };
    smokeWisps.push(w);
    auraGroup.add(sp);
  }

  // Swirling icy blue-white soul wisps & electric micro-embers
  const emberCount = shouldUseLowMemoryAssetMode() ? 26 : 44;
  const emberPositions = new Float32Array(emberCount * 3);
  const emberAngles = new Float32Array(emberCount);
  const emberRadii = new Float32Array(emberCount);
  const emberHeights = new Float32Array(emberCount);
  const emberSpeeds = new Float32Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    emberAngles[i] = Math.random() * Math.PI * 2;
    emberRadii[i] = (0.95 + Math.random() * 1.65) * fxScale;
    emberHeights[i] = Math.random() * 5.6 * fxScale;
    emberSpeeds[i] = (i % 2 === 0 ? 1 : -1) * (1.35 + Math.random() * 1.4);
    emberPositions[i * 3] = Math.cos(emberAngles[i]) * emberRadii[i];
    emberPositions[i * 3 + 1] = emberHeights[i];
    emberPositions[i * 3 + 2] = Math.sin(emberAngles[i]) * emberRadii[i];
  }
  const emberGeo = trackLocal(new THREE.BufferGeometry());
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
  const emberMat = trackLocal(
    new THREE.PointsMaterial({
      map: sparkTex,
      color: 0xbfdbfe,
      size: 0.42 * fxScale,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.frustumCulled = false;
  auraGroup.add(emberPoints);

  // Organic FBM-eroded midnight smoke pool with jagged radial energy cracks (NO hard circle ring!)
  const groundPoolMat = trackLocal(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        varying vec2 vUv;
        ${GLSL_ORGANIC_NOISE}
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float ang = atan(p.y, p.x);
          float swirl = _srFbm(vec2(cos(ang - uTime * 0.45) * 2.2 + r * 2.6, sin(ang - uTime * 0.45) * 2.2));
          float wisps = smoothstep(0.95, 0.22, r + (swirl - 0.5) * 0.36);
          float crack = pow(_srRidge(vec2(ang * 3.8 + swirl * 1.4, r * 4.5 - uTime * 0.35)), 5.8) * smoothstep(0.85, 0.14, r);
          vec3 abyss = vec3(0.008, 0.005, 0.028);
          vec3 indigo = vec3(0.28, 0.25, 0.85);
          vec3 iceGlow = vec3(0.84, 0.94, 1.0);
          vec3 col = mix(abyss, indigo, crack * 1.4 * swirl);
          col = mix(col, iceGlow, pow(crack, 2.0) * 0.95);
          float alpha = clamp((wisps * 0.78 + crack * 0.82) * uIntensity, 0.0, 0.92);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }),
  );
  const groundPoolGeo = trackLocal(new THREE.PlaneGeometry(6.8 * fxScale, 6.8 * fxScale));
  const groundPoolMesh = new THREE.Mesh(groundPoolGeo, groundPoolMat);
  groundPoolMesh.rotation.x = -Math.PI * 0.5;
  groundPoolMesh.position.y = -0.82 * fxScale;
  auraGroup.add(groundPoolMesh);

  // ── 3-Hit Razor-Sharp Organic Scythe VFX Group ──────────────────────────────────────────────
  const slashGroup = new THREE.Group();
  slashGroup.name = 'ShadowReaperSlashVfx';
  slashGroup.scale.setScalar(invRootScale);
  root.add(slashGroup);

  interface SlashLayerSet {
    group: THREE.Group;
    wakeMesh: THREE.Mesh;
    wakeMat: THREE.ShaderMaterial;
    lightMesh: THREE.Mesh;
    lightMat: THREE.ShaderMaterial;
    boltMesh: THREE.Mesh;
    boltMat: THREE.MeshBasicMaterial;
    baseY: number;
  }

  const buildSlashBeatSet = (
    innerR: number,
    outerR: number,
    arcAngle: number,
    bowlLift: number,
    posY: number,
    posZ: number,
    rot: [number, number, number],
    boltTex: THREE.CanvasTexture,
  ): SlashLayerSet => {
    const g = new THREE.Group();
    g.position.set(0, posY * fxScale, posZ * fxScale);
    g.rotation.set(rot[0], rot[1], rot[2]);
    g.visible = false;

    const wakeGeo = trackLocal(buildCurvedSlashRibbonGeo(innerR * 0.82 * fxScale, outerR * 0.96 * fxScale, arcAngle * 1.04, bowlLift * fxScale, 52, 5));
    const wakeMat = trackLocal(createShadowWakeSlashMaterial());
    const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
    wakeMesh.frustumCulled = false;
    g.add(wakeMesh);

    const lightGeo = trackLocal(buildCurvedSlashRibbonGeo(innerR * fxScale, outerR * 1.04 * fxScale, arcAngle, bowlLift * fxScale, 56, 5));
    const lightMat = trackLocal(createRazorLightSlashMaterial());
    const lightMesh = new THREE.Mesh(lightGeo, lightMat);
    lightMesh.frustumCulled = false;
    g.add(lightMesh);

    const boltGeo = trackLocal(buildCurvedSlashRibbonGeo((innerR + (outerR - innerR) * 0.45) * fxScale, outerR * 1.12 * fxScale, arcAngle * 0.92, bowlLift * 1.08 * fxScale, 36, 1));
    const boltMat = trackLocal(
      new THREE.MeshBasicMaterial({
        map: boltTex,
        color: 0xe0f2fe,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        opacity: 0,
        blending: THREE.AdditiveBlending,
      }),
    );
    const boltMesh = new THREE.Mesh(boltGeo, boltMat);
    boltMesh.frustumCulled = false;
    g.add(boltMesh);

    slashGroup.add(g);
    return { group: g, wakeMesh, wakeMat, lightMesh, lightMat, boltMesh, boltMat, baseY: posY * fxScale };
  };

  // Beat 0: Skill 01 — Soul Reaper Slash (wide right->left horizontal sweeping blade wave)
  const slashBeat0 = buildSlashBeatSet(1.6, 4.3, Math.PI * 1.16, 0.72, 2.55, 0.85, [0.10, 0.0, 0.12], boltTexA);
  // Beat 1: Skill 02 — Abyssal Vortex (rising diagonal left->right sweeping blade wave)
  const slashBeat1 = buildSlashBeatSet(1.7, 4.6, Math.PI * 1.24, 0.82, 2.75, 0.92, [-0.26, 0.0, Math.PI - 0.56], boltTexB);
  // Beat 2: Skill 03 — Vertical Guillotine Cleave crashing down from overhead
  const slashBeat2 = buildSlashBeatSet(1.9, 5.4, Math.PI * 1.32, 0.65, 3.05, 1.05, [0.16, 0.0, Math.PI * 0.5], boltTexA);

  // Swirling 3D spiral wind-blade funnel for Beat 1 (Skill 02: Abyssal Vortex)
  const vortexGroup = new THREE.Group();
  vortexGroup.position.set(0, 0.25 * fxScale, 0);
  vortexGroup.visible = false;
  const vortexDarkMat = trackLocal(createVortexRibbonMaterial(true));
  const vortexLightMat = trackLocal(createVortexRibbonMaterial(false));
  const vortexOuterDark = new THREE.Mesh(
    trackLocal(buildSpiralVortexRibbonGeo(1.8 * fxScale, 4.1 * fxScale, 3.4 * fxScale, 1.65, 1.15 * fxScale, 64)),
    vortexDarkMat,
  );
  const vortexInnerLight = new THREE.Mesh(
    trackLocal(buildSpiralVortexRibbonGeo(1.45 * fxScale, 3.65 * fxScale, 3.2 * fxScale, 1.9, 0.62 * fxScale, 64)),
    vortexLightMat,
  );
  vortexOuterDark.frustumCulled = false;
  vortexInnerLight.frustumCulled = false;
  vortexGroup.add(vortexOuterDark, vortexInnerLight);
  slashGroup.add(vortexGroup);

  // Organic Abyssal Rift Ground Crack Fissure + Rising Vertical Plume + Demonic Eclipse Dome (NO hard ring!)
  const riftGroup = new THREE.Group();
  riftGroup.position.set(0, -0.78 * fxScale, 1.85 * fxScale);
  riftGroup.visible = false;

  const riftCrackMat = trackLocal(
    new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0 },
        uProgress: { value: 0 },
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
        uniform float uOpacity;
        uniform float uProgress;
        uniform float uTime;
        varying vec2 vUv;
        ${GLSL_ORGANIC_NOISE}
        void main() {
          if (uOpacity <= 0.005) discard;
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float ang = atan(p.y, p.x);
          float f = _srFbm(vec2(cos(ang) * 3.0 + r * 3.8, sin(ang) * 3.0 - uTime * 0.4));
          // Jagged radial lightning cracks expanding outward from scythe impact
          float crack = pow(_srRidge(vec2(ang * 4.2 + f * 1.1, r * 3.6)), 6.2);
          float shockwave = smoothstep(uProgress + 0.08, uProgress - 0.04, r)
                          * smoothstep(uProgress - 0.34, uProgress - 0.06, r)
                          * (0.45 + 0.55 * f);
          float coreBurst = smoothstep(0.45, 0.0, r) * (1.0 - uProgress * 0.72);
          float fade = smoothstep(1.0, 0.55, r);
          float intensity = (crack * 1.45 * smoothstep(uProgress + 0.12, uProgress - 0.1, r) + shockwave * 0.78 + coreBurst * 1.1) * fade;
          vec3 col = mix(vec3(0.36, 0.34, 0.96), vec3(0.92, 0.97, 1.0), clamp(crack * 0.95 + coreBurst * 0.85, 0.0, 1.0));
          gl_FragColor = vec4(col * 1.4, clamp(intensity * uOpacity, 0.0, 0.98));
        }
      `,
    }),
  );
  const riftCrackMesh = new THREE.Mesh(trackLocal(new THREE.PlaneGeometry(9.6 * fxScale, 9.6 * fxScale)), riftCrackMat);
  riftCrackMesh.rotation.x = -Math.PI * 0.5;
  riftGroup.add(riftCrackMesh);

  // Rising vertical tapered energy flare plume (Skill 03 Ground Slam burst)
  const plumeMat = trackLocal(
    new THREE.ShaderMaterial({
      uniforms: {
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
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        ${GLSL_ORGANIC_NOISE}
        void main() {
          if (uOpacity <= 0.005) discard;
          float n = _srFbm(vec2(vUv.x * 6.0, vUv.y * 5.0 - uTime * 7.5));
          float xDist = abs(vUv.x - 0.5) * 2.0;
          float taper = 1.0 - smoothstep(0.0, 1.0, vUv.y);
          float body = smoothstep(taper + 0.12, 0.0, xDist + (n - 0.5) * 0.28) * smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
          vec3 col = mix(vec3(0.32, 0.36, 0.95), vec3(0.92, 0.98, 1.0), smoothstep(0.35, 0.0, xDist));
          gl_FragColor = vec4(col * 1.35, clamp(body * uOpacity, 0.0, 0.95));
        }
      `,
    }),
  );
  const plumeGeo = trackLocal(new THREE.PlaneGeometry(3.2 * fxScale, 6.4 * fxScale));
  plumeGeo.translate(0, 3.0 * fxScale, 0);
  const plumeA = new THREE.Mesh(plumeGeo, plumeMat);
  const plumeB = new THREE.Mesh(plumeGeo, plumeMat);
  plumeB.rotation.y = Math.PI * 0.5;
  riftGroup.add(plumeA, plumeB);

  // Soft expanding Demonic Eclipse shockwave dome with crackling lightning veins (Skill 05)
  const domeMat = trackLocal(
    new THREE.ShaderMaterial({
      uniforms: {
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
        uniform float uOpacity;
        uniform float uTime;
        varying vec3 vNormalV;
        varying vec3 vViewV;
        varying vec2 vUv;
        ${GLSL_ORGANIC_NOISE}
        void main() {
          if (uOpacity <= 0.005) discard;
          float fres = pow(clamp(1.0 - abs(dot(normalize(vNormalV), normalize(vViewV))), 0.0, 1.0), 2.4);
          float bolts = pow(_srRidge(vec2(vUv.x * 9.0 + uTime * 2.2, vUv.y * 6.5 - uTime * 1.4)), 4.8);
          float alpha = (fres * 0.72 + bolts * 0.85 * (0.35 + fres * 0.65)) * smoothstep(0.0, 0.16, vUv.y) * uOpacity;
          vec3 col = mix(vec3(0.38, 0.30, 0.96), vec3(0.88, 0.96, 1.0), clamp(fres * 0.6 + bolts * 0.8, 0.0, 1.0));
          gl_FragColor = vec4(col * 1.35, clamp(alpha, 0.0, 0.92));
        }
      `,
    }),
  );
  const domeMesh = new THREE.Mesh(trackLocal(new THREE.SphereGeometry(2.6 * fxScale, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52)), domeMat);
  domeMesh.position.y = -0.1 * fxScale;
  riftGroup.add(domeMesh);

  // Flying faceted dark shadow rock shards on Beat 2 slam
  const shardGeo = trackLocal(new THREE.ConeGeometry(0.18 * fxScale, 0.72 * fxScale, 5));
  const shardMat = trackLocal(new THREE.MeshStandardMaterial({ color: 0x0b0a18, emissive: 0x1e1b4b, emissiveIntensity: 0.45, roughness: 0.62, metalness: 0.4 }));
  const shards: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; rx: number; rz: number }> = [];
  for (let i = 0; i < 8; i++) {
    const sm = new THREE.Mesh(shardGeo, shardMat);
    const a = (i / 8) * Math.PI * 2 + 0.2;
    sm.visible = false;
    riftGroup.add(sm);
    shards.push({
      mesh: sm,
      vx: Math.cos(a) * (2.6 + (i % 3) * 1.1) * fxScale,
      vy: (5.2 + (i % 2) * 2.1) * fxScale,
      vz: Math.sin(a) * (2.6 + (i % 3) * 1.1) * fxScale,
      rx: (i % 2 === 0 ? 1 : -1) * 5.2,
      rz: 3.4 + (i % 3),
    });
  }
  slashGroup.add(riftGroup);

  const slashBeats = [slashBeat0, slashBeat1, slashBeat2];
  const slashTimers = [-1, -1, -1];
  const slashDurs = [0.48, 0.54, 0.62];
  let vortexTimer = -1;
  let riftTimer = -1;

  // Store rest rotations so damping always returns smoothly from any skill/combo
  const baseBonePosY = bones.map((b) => b.position.y);
  const dampRot = (boneIdx: number, rx: number, ry: number, rz: number, speed: number, dt: number) => {
    const b = bones[boneIdx];
    b.rotation.x = THREE.MathUtils.damp(b.rotation.x, rx, speed, dt);
    b.rotation.y = THREE.MathUtils.damp(b.rotation.y, ry, speed, dt);
    b.rotation.z = THREE.MathUtils.damp(b.rotation.z, rz, speed, dt);
  };

  let curHoverOffsetY = 0;

  const triggerSlashVfx = (beat: 0 | 1 | 2) => {
    slashTimers[beat] = 0;
    if (beat === 1) {
      vortexTimer = 0;
    }
    if (beat === 2) {
      riftTimer = 0;
    }
  };

  const updatePose = (input: ShadowReaperPoseInput) => {
    const {
      dt,
      animTime,
      walkAmp,
      state,
      stateTimer,
      windupDur,
      attackDur,
      activeSkill,
      comboBeat,
      hitRecoil,
    } = input;

    const isDead = state === 'dead';
    const isWindup = state === 'windup';
    const isAttack = state === 'attack';

    auraShaderTime.value = animTime;
    const targetAuraPow = isDead ? 0.15 : isAttack ? 1.85 : isWindup ? 1.48 : 1.0 + 0.14 * Math.sin(animTime * 2.4);
    auraShaderPower.value = THREE.MathUtils.damp(auraShaderPower.value, targetAuraPow, 8, dt);

    // Rotate & breathe arcane celestial crown-halo smoothly behind head
    haloMesh.rotation.z = animTime * (isAttack ? 1.4 : isWindup ? 0.85 : 0.28);
    const haloPulse = (isAttack ? 1.18 : isWindup ? 1.08 : 1.0) + 0.04 * Math.sin(animTime * 3.1);
    haloMesh.scale.setScalar(haloPulse);
    haloMat.opacity = isDead ? 0.08 : isAttack ? 0.96 : isWindup ? 0.88 : 0.72;

    // ── Smooth Hover / Flight & Wing Flapping (scaled proportionally to targetHeight) ────────
    const wingSpeed = isDead ? 0.6 : isWindup ? 4.0 : isAttack ? 7.2 : 2.65 + walkAmp * 1.4;
    const flapWave = Math.sin(animTime * wingSpeed);
    const flapLagMid = Math.sin(animTime * wingSpeed - 0.72);
    const flapLagTip = Math.sin(animTime * wingSpeed - 1.35);

    let hoverTarget = (isDead ? -0.78 : Math.sin(animTime * 2.1) * 0.26 + walkAmp * 0.12) * fxScale;
    let pelvisPitch = 0.08 * walkAmp + Math.sin(animTime * 1.9) * 0.035;
    let pelvisYaw = Math.sin(animTime * 1.1) * 0.05 * (1 - walkAmp);
    let pelvisRoll = Math.sin(animTime * 1.4) * 0.04 * (0.4 + walkAmp * 0.6);
    let chestPitch = 0.05 * walkAmp;
    let chestYaw = 0;
    let headPitch = -0.04 + Math.sin(animTime * 1.8) * 0.03;

    // Default floating aggressive grim-reaper stance matching reference art:
    // two-handed diagonal scythe grip — right hand lower near curved blade collar (viewer-left / boss-right),
    // left hand lifted across chest gripping upper diagonal shaft.
    let rShX = -0.32 + 0.04 * Math.sin(animTime * 2.1);
    let rShY = 0.06;
    let rShZ = 0.14;
    let rElX = -0.30 + 0.03 * Math.sin(animTime * 2.1);
    let rWrX = 0.06;
    let rWrY = 0.0;
    let rWrZ = 0.04;

    let lShX = -0.78 + 0.04 * Math.cos(animTime * 1.9);
    let lShY = -0.22;
    let lShZ = -0.32;
    let lElX = -0.92 + 0.03 * Math.cos(animTime * 1.9);

    let lHipX = 0.24 + 0.07 * Math.sin(animTime * 2.1);
    let rHipX = 0.16 + 0.07 * Math.cos(animTime * 2.1);
    let lKneeX = 0.36 + 0.05 * Math.sin(animTime * 2.1 + 0.6);
    let rKneeX = 0.44 + 0.05 * Math.cos(animTime * 2.1 + 0.6);

    let wingSpread = 0;
    let wingSweep = 0;
    let scytheMountPitch = 0.22;
    let scytheMountYaw = -0.34;
    let scytheMountRoll = -2.16;
    let rigSpinYaw = 0;

    if (isDead) {
      hoverTarget = -0.82 * fxScale;
      pelvisPitch = 0.95;
      chestPitch = 0.35;
      headPitch = 0.45;
      rShX = -0.5;
      lShX = -0.4;
      wingSpread = -0.55;
      wingSweep = -0.45;
      lHipX = -0.1;
      rHipX = -0.1;
    } else if (isWindup) {
      const k = smoothstep01(0, 0.92, THREE.MathUtils.clamp(stateTimer / Math.max(0.1, windupDur), 0, 1));
      scytheMountPitch = THREE.MathUtils.lerp(0.22, 0.28, k);
      scytheMountYaw = THREE.MathUtils.lerp(-0.34, 0.0, k);
      scytheMountRoll = THREE.MathUtils.lerp(-2.16, -0.14, k);
      const isHeavySkill =
        activeSkill === 'lord_hellfire_slam' || activeSkill === 'lord_cataclysm_cross';

      if (comboBeat === 0 && !isHeavySkill) {
        hoverTarget += 0.22 * fxScale * k;
        pelvisPitch = -0.14 * k;
        pelvisYaw = -0.58 * k;
        chestYaw = -0.38 * k;
        rShX = -1.42 * k - 0.12;
        rShY = -0.82 * k;
        rShZ = 0.72 * k;
        rElX = -0.55 * k - 0.2;
        scytheMountPitch = 0.18 - 0.35 * k;
        scytheMountRoll = -0.18 - 0.25 * k;
        lShX = -0.42 * k;
        lShZ = -0.58 * k;
        wingSpread = 0.42 * k;
        wingSweep = -0.38 * k;
      } else if (comboBeat === 1 && !isHeavySkill) {
        hoverTarget -= 0.16 * fxScale * k;
        pelvisPitch = 0.22 * k;
        pelvisYaw = 0.62 * k;
        chestYaw = 0.42 * k;
        rShX = 0.38 * k;
        rShY = 0.85 * k;
        rShZ = -0.32 * k;
        rElX = -0.78 * k;
        scytheMountPitch = 0.52 * k;
        scytheMountRoll = 0.48 * k;
        lShX = -0.65 * k;
        lShZ = -0.42 * k;
        wingSpread = 0.28 * k;
        wingSweep = -0.25 * k;
      } else {
        hoverTarget += (isHeavySkill ? 0.78 : 0.58) * fxScale * k;
        pelvisPitch = -0.28 * k;
        chestPitch = -0.22 * k;
        headPitch = -0.28 * k;
        rShX = -2.25 * k;
        rShY = -0.18 * k;
        rShZ = 0.34 * k;
        rElX = -0.42 * k;
        lShX = -1.65 * k;
        lShZ = -0.42 * k;
        lElX = -0.52 * k;
        scytheMountPitch = -0.48 * k;
        wingSpread = 0.56 * k;
        wingSweep = -0.48 * k;
        lHipX = 0.45 * k + 0.2;
        rHipX = 0.36 * k + 0.15;
      }
    } else if (isAttack) {
      const p = THREE.MathUtils.clamp(stateTimer / Math.max(0.1, attackDur), 0, 1);
      const snap = p < 0.32 ? smoothstep01(0, 0.32, p) : 1;
      const follow = p < 0.32 ? smoothstep01(0, 0.32, p) : Math.pow(Math.max(0, 1 - (p - 0.32) / 0.68), 1.3);
      scytheMountPitch = 0.28;
      scytheMountYaw = 0.0;
      scytheMountRoll = -0.14;
      const isHeavySkill =
        activeSkill === 'lord_hellfire_slam' || activeSkill === 'lord_cataclysm_cross';

      if (comboBeat === 0 && !isHeavySkill) {
        pelvisPitch = 0.24 * follow;
        pelvisYaw = -0.58 + 1.38 * snap;
        chestYaw = -0.38 + 0.88 * snap;
        rShX = -0.95 + 0.55 * snap;
        rShY = -0.82 + 1.92 * snap;
        rShZ = 0.72 - 0.85 * snap;
        rElX = -0.28 * follow;
        scytheMountPitch = 0.55 * snap;
        scytheMountYaw = -0.35 * snap;
        lShX = 0.25 * follow;
        lShZ = -0.62 * follow;
        wingSpread = 0.25 * follow;
        wingSweep = 0.58 * snap;
      } else if (comboBeat === 1 && !isHeavySkill) {
        hoverTarget += 0.24 * fxScale * follow;
        pelvisPitch = -0.18 * follow;
        pelvisYaw = 0.62 - 1.44 * snap;
        chestYaw = 0.42 - 0.86 * snap;
        rShX = 0.38 - 1.92 * snap;
        rShY = 0.85 - 1.72 * snap;
        rShZ = -0.32 + 0.92 * snap;
        rElX = -0.22;
        scytheMountPitch = -0.18 * snap;
        scytheMountRoll = -0.58 * snap;
        lShX = -0.85 * follow;
        wingSpread = 0.38 * follow;
        wingSweep = 0.46 * snap;
      } else {
        hoverTarget += ((1 - snap) * 0.54 - 0.32 * follow) * fxScale;
        rigSpinYaw = smoothstep01(0.0, 0.72, p) * Math.PI * 2;
        pelvisPitch = 0.38 * follow;
        chestPitch = 0.28 * follow;
        rShX = -2.25 + 2.85 * snap;
        rShY = 0.0;
        rShZ = 0.16;
        rElX = -0.12;
        lShX = -1.65 + 1.95 * snap;
        lElX = -0.22;
        scytheMountPitch = 0.86 * snap;
        wingSpread = 0.18 * follow;
        wingSweep = 0.72 * snap;
      }
    }

    if (hitRecoil > 0.02 && !isDead) {
      chestPitch -= hitRecoil * 0.24;
      headPitch -= hitRecoil * 0.18;
    }

    const dampSpd = isAttack ? 18 : isWindup ? 13 : 9;
    curHoverOffsetY = THREE.MathUtils.damp(curHoverOffsetY, hoverTarget, isAttack ? 14 : 6.5, dt);
    bones[B_PELVIS].position.y = baseBonePosY[B_PELVIS] + curHoverOffsetY * (1 / Math.max(0.5, root.scale.y));

    if (!isAttack && !isWindup && Math.abs(bones[B_PELVIS].rotation.y) > Math.PI) {
      let wrapped = (bones[B_PELVIS].rotation.y + Math.PI) % (Math.PI * 2);
      if (wrapped < 0) wrapped += Math.PI * 2;
      bones[B_PELVIS].rotation.y = wrapped - Math.PI;
    }
    dampRot(B_PELVIS, pelvisPitch, pelvisYaw + rigSpinYaw, pelvisRoll, isAttack ? 20 : 10, dt);
    dampRot(B_WAIST, chestPitch * 0.45, chestYaw * 0.45, 0, dampSpd, dt);
    dampRot(B_CHEST, chestPitch * 0.55, chestYaw * 0.55, 0, dampSpd, dt);
    dampRot(B_HEAD, headPitch, -chestYaw * 0.3, 0, dampSpd, dt);

    dampRot(B_R_SHOULDER, rShX, rShY, rShZ, dampSpd, dt);
    dampRot(B_R_ELBOW, rElX, 0, 0, dampSpd, dt);
    dampRot(B_R_WRIST, rWrX, rWrY, rWrZ, dampSpd, dt);

    dampRot(B_L_SHOULDER, lShX, lShY, lShZ, dampSpd, dt);
    dampRot(B_L_ELBOW, lElX, 0, 0, dampSpd, dt);

    dampRot(B_L_HIP, lHipX, 0, -0.06, 8, dt);
    dampRot(B_R_HIP, rHipX, 0, 0.06, 8, dt);
    dampRot(B_L_KNEE, lKneeX, 0, 0, 8, dt);
    dampRot(B_R_KNEE, rKneeX, 0, 0, 8, dt);

    const wingRootY = flapWave * 0.32 + wingSweep * 0.65;
    const wingRootZ = flapWave * 0.14 + wingSpread * 0.38;
    const wingMidY = flapLagMid * 0.28 + wingSweep * 0.22;
    const wingTipY = flapLagTip * 0.34;
    dampRot(B_L_WING_ROOT, 0.08 + wingSpread * 0.18, -wingRootY, -wingRootZ, 12, dt);
    dampRot(B_L_WING_MID, 0, -wingMidY, flapLagMid * 0.08, 12, dt);
    dampRot(B_L_WING_TIP, 0, -wingTipY, flapLagTip * 0.10, 12, dt);

    dampRot(B_R_WING_ROOT, 0.08 + wingSpread * 0.18, wingRootY, wingRootZ, 12, dt);
    dampRot(B_R_WING_MID, 0, wingMidY, -flapLagMid * 0.08, 12, dt);
    dampRot(B_R_WING_TIP, 0, wingTipY, -flapLagTip * 0.10, 12, dt);

    scytheMount.rotation.x = THREE.MathUtils.damp(scytheMount.rotation.x, scytheMountPitch, dampSpd, dt);
    scytheMount.rotation.y = THREE.MathUtils.damp(scytheMount.rotation.y, scytheMountYaw, dampSpd, dt);
    scytheMount.rotation.z = THREE.MathUtils.damp(scytheMount.rotation.z, scytheMountRoll, dampSpd, dt);

    // ── Animate Black-Indigo Smoke Wisps & Soul Embers ───────────────────────────────────────
    const auraBoost = isDead ? 0.25 : isAttack ? 2.15 : isWindup ? 1.55 : 1.0;
    const maxH = 5.4 * fxScale;
    for (let i = 0; i < smokeWisps.length; i++) {
      const w = smokeWisps[i];
      w.angle += w.speed * auraBoost * dt;
      w.height += w.riseSpeed * auraBoost * dt;
      if (w.height > maxH) w.height = 0.12 * fxScale;
      const rPulse = w.radius * (0.9 + 0.15 * Math.sin(animTime * 2.3 + i * 1.1));
      w.sprite.position.set(
        Math.cos(w.angle) * rPulse,
        w.height + curHoverOffsetY * 0.65,
        Math.sin(w.angle) * rPulse,
      );
      const hNorm = THREE.MathUtils.clamp(w.height / maxH, 0, 1);
      const alphaEnv = Math.sin(hNorm * Math.PI);
      w.sprite.scale.setScalar(w.baseScale * (0.76 + 0.62 * hNorm) * (isAttack ? 1.24 : 1.0));
      w.mat.opacity = (isDead ? 0.20 : 0.78) * alphaEnv * (isWindup || isAttack ? 1.18 : 1.0);
    }

    const posAttr = emberGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < emberCount; i++) {
      emberAngles[i] += emberSpeeds[i] * auraBoost * dt;
      emberHeights[i] += dt * (1.1 + (i % 4) * 0.28) * fxScale * auraBoost;
      if (emberHeights[i] > maxH * 1.06) emberHeights[i] = 0.15 * fxScale;
      const r = emberRadii[i] * (0.92 + 0.12 * Math.sin(animTime * 2.8 + i));
      arr[i * 3] = Math.cos(emberAngles[i]) * r;
      arr[i * 3 + 1] = emberHeights[i] + curHoverOffsetY * 0.65;
      arr[i * 3 + 2] = Math.sin(emberAngles[i]) * r;
    }
    posAttr.needsUpdate = true;
    emberMat.opacity = isDead ? 0.15 : isAttack ? 0.96 : isWindup ? 0.85 : 0.68;

    groundPoolMat.uniforms.uTime.value = animTime * (isAttack ? 1.85 : 1.0);
    groundPoolMat.uniforms.uIntensity.value = isDead ? 0.18 : isAttack ? 1.25 : isWindup ? 1.1 : 0.88;

    // ── Animate 3-Beat Organic Razor Scythe Ribbons ──────────────────────────────────────────
    for (let i = 0; i < 3; i++) {
      if (slashTimers[i] >= 0) {
        slashTimers[i] += dt;
        const t = slashTimers[i] / slashDurs[i];
        const b = slashBeats[i];
        if (t >= 1) {
          slashTimers[i] = -1;
          b.group.visible = false;
        } else {
          b.group.visible = true;
          const prog = THREE.MathUtils.clamp(t * 1.18, 0, 1.18);
          const env = Math.sin(Math.min(1, t) * Math.PI);
          b.wakeMat.uniforms.uTime.value = animTime;
          b.wakeMat.uniforms.uProgress.value = prog;
          b.wakeMat.uniforms.uOpacity.value = env * 0.92;
          b.lightMat.uniforms.uTime.value = animTime;
          b.lightMat.uniforms.uProgress.value = prog;
          b.lightMat.uniforms.uOpacity.value = Math.pow(env, 0.72) * 1.0;
          b.boltMat.opacity = Math.pow(env, 1.2) * (0.55 + 0.45 * Math.abs(Math.sin(animTime * 36.0 + i)));
          const expand = 0.88 + 0.34 * t;
          b.group.scale.setScalar(expand);
          b.group.position.y = b.baseY + curHoverOffsetY * 0.6;
        }
      }
    }

    // ── Animate Swirling Abyssal Vortex (Beat 1) ─────────────────────────────────────────────
    if (vortexTimer >= 0) {
      vortexTimer += dt;
      const t = vortexTimer / 0.72;
      if (t >= 1) {
        vortexTimer = -1;
        vortexGroup.visible = false;
      } else {
        vortexGroup.visible = true;
        const env = Math.sin(t * Math.PI);
        vortexGroup.rotation.y = animTime * 7.2 + t * Math.PI * 2.4;
        vortexGroup.scale.setScalar(0.82 + 0.38 * t);
        vortexDarkMat.uniforms.uTime.value = animTime;
        vortexDarkMat.uniforms.uOpacity.value = env * 0.92;
        vortexLightMat.uniforms.uTime.value = animTime;
        vortexLightMat.uniforms.uOpacity.value = env * 0.95;
      }
    }

    // ── Animate Abyssal Rift Cracks + Vertical Plume + Eclipse Dome + Shards (Beat 2) ────────
    if (riftTimer >= 0) {
      riftTimer += dt;
      const t = riftTimer / 0.78;
      if (t >= 1) {
        riftTimer = -1;
        riftGroup.visible = false;
        for (let i = 0; i < shards.length; i++) shards[i].mesh.visible = false;
      } else {
        riftGroup.visible = true;
        const fadeOut = 1 - Math.pow(t, 1.5);
        riftCrackMat.uniforms.uTime.value = animTime;
        riftCrackMat.uniforms.uProgress.value = Math.min(1, t * 1.45);
        riftCrackMat.uniforms.uOpacity.value = fadeOut * 0.98;

        plumeMat.uniforms.uTime.value = animTime;
        plumeMat.uniforms.uOpacity.value = Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.95;
        const pScale = 0.7 + t * 0.8;
        plumeA.scale.set(0.8 + t * 0.55, pScale, 1);
        plumeB.scale.set(0.8 + t * 0.55, pScale, 1);

        domeMat.uniforms.uTime.value = animTime;
        domeMat.uniforms.uOpacity.value = Math.pow(1 - t, 1.25) * 0.82;
        domeMesh.scale.setScalar(0.65 + t * 2.15);

        const grav = 16.5 * fxScale;
        for (let i = 0; i < shards.length; i++) {
          const sh = shards[i];
          sh.mesh.visible = true;
          const st = riftTimer;
          const sy = Math.max(0, sh.vy * st - 0.5 * grav * st * st);
          sh.mesh.position.set(sh.vx * st, sy, sh.vz * st);
          sh.mesh.rotation.set(sh.rx * st, st * 2.2, sh.rz * st);
        }
      }
    }
  };

  // Prevent unused scratch warning if future transforms need them
  void _vecB;
  void _vecC;
  void _mat4;

  return {
    root,
    meshes: [bodyMesh, wingsMesh, scytheMesh],
    materials: [bodyMat, wingsMat, scytheMat],
    get hoverOffsetY() {
      return curHoverOffsetY;
    },
    updatePose,
    triggerSlashVfx,
    dispose: () => {
      for (const d of localDisposables) {
        d.dispose();
      }
      localDisposables.length = 0;
    },
  };
}

