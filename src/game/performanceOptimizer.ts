import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isAppleTouchDevice, type QualityLevel } from './settings';

/**
 * Reusable module-level scratch math objects to eliminate per-frame GC allocations
 * inside requestAnimationFrame loops across combat, physics, and VFX updates.
 */
export const OPT_SCRATCH_V3_A = new THREE.Vector3();
export const OPT_SCRATCH_V3_B = new THREE.Vector3();
export const OPT_SCRATCH_V3_C = new THREE.Vector3();
export const OPT_SCRATCH_QUAT = new THREE.Quaternion();
export const OPT_SCRATCH_MAT4 = new THREE.Matrix4();
export const OPT_SCRATCH_COLOR = new THREE.Color();

/**
 * Lightweight zero-allocation object pool for projectiles, hit sparks,
 * floating damage nodes, and reusable VFX sprite planes.
 */
export class ObjectPool<T> {
  private readonly available: T[] = [];
  private readonly factory: () => T;
  private readonly resetFn: (item: T) => void;
  private readonly maxSize: number;

  constructor(factory: () => T, resetFn: (item: T) => void, initialSize = 0, maxSize = 128) {
    this.factory = factory;
    this.resetFn = resetFn;
    this.maxSize = maxSize;
    for (let i = 0; i < initialSize; i++) {
      this.available.push(this.factory());
    }
  }

  public acquire(): T {
    const item = this.available.length > 0 ? this.available.pop()! : this.factory();
    this.resetFn(item);
    return item;
  }

  public release(item: T): void {
    this.resetFn(item);
    if (this.available.length < this.maxSize) {
      this.available.push(item);
    }
  }

  public get idleCount(): number {
    return this.available.length;
  }
}

/**
 * Clamps frame delta strictly to prevent physics/animation tunneling during tab switches or hiccups.
 */
export function clampDeltaTime(rawSeconds: number, maxSeconds = 0.05): number {
  if (!Number.isFinite(rawSeconds) || rawSeconds <= 0) return 0;
  return rawSeconds > maxSeconds ? maxSeconds : rawSeconds;
}

/**
 * Computes crisp yet GPU-safe devicePixelRatio for Low / Medium / High presets.
 * Preserves sharp silhouettes on both desktop and mobile while capping fill-rate spikes.
 */
export function computeOptimalDpr(
  quality: QualityLevel,
  isMobile: boolean,
  isSoftwareGl: boolean,
  adaptiveScale = 1.0,
): number {
  if (isSoftwareGl) return 1;
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const isApple = isAppleTouchDevice();
  const baseDpr = isMobile
    ? quality === 'low'
      ? Math.min(rawDpr, 1.0)
      : quality === 'medium'
        ? Math.min(rawDpr, isApple ? 1.2 : 1.3)
        : Math.min(rawDpr, isApple ? 1.45 : 1.65)
    : quality === 'low'
      ? Math.min(rawDpr, 1.0)
      : quality === 'medium'
        ? Math.min(rawDpr, 1.5)
        : Math.min(rawDpr, 2.0);
  const floor = isMobile ? 0.9 : 1.0;
  return Math.max(floor, baseDpr * adaptiveScale);
}

/**
 * Returns optimal shadow map resolution without washing out visual contrast.
 */
export function getOptimalShadowMapSize(quality: QualityLevel, isMobile: boolean): number {
  if (quality === 'low') return 0;
  if (isMobile) return quality === 'high' ? 1024 : 512;
  return quality === 'high' ? 2048 : 1024;
}

/**
 * Returns frame interval between shadow map refreshes when shadowMap.autoUpdate is disabled.
 * Cuts redundant shadow passes dramatically while keeping player/boss shadows crisp.
 */
export function getShadowUpdateInterval(
  quality: QualityLevel,
  isMobile: boolean,
  adaptiveScale = 1.0,
): number {
  if (isMobile) {
    if (adaptiveScale < 0.9) return 4;
    return quality === 'high' ? 2 : 3;
  }
  return quality === 'high' ? 2 : 3;
}

/**
 * Computes hardware-safe texture anisotropy cap per quality preset.
 */
export function getOptimalAnisotropy(
  maxHardwareAnisotropy: number,
  quality: QualityLevel,
  isMobile: boolean,
): number {
  const safeMax = Math.max(1, maxHardwareAnisotropy || 1);
  if (quality === 'low') return Math.min(safeMax, 2);
  if (quality === 'medium') return Math.min(safeMax, 4);
  return Math.min(safeMax, isMobile ? 4 : 8);
}

function clampMaterialTexturesAnisotropy(mat: THREE.Material, targetAniso: number): void {
  const m = mat as THREE.MeshStandardMaterial & {
    bumpMap?: THREE.Texture | null;
    lightMap?: THREE.Texture | null;
    aoMap?: THREE.Texture | null;
  };
  const texList: Array<THREE.Texture | null | undefined> = [
    m.map,
    m.normalMap,
    m.roughnessMap,
    m.metalnessMap,
    m.emissiveMap,
    m.bumpMap,
    m.aoMap,
    m.lightMap,
  ];
  for (let i = 0; i < texList.length; i++) {
    const tex = texList[i];
    if (!tex) continue;
    // Non-mipmapped sprites/nameplates do not benefit from high anisotropy.
    const desired = tex.generateMipmaps === false ? 1 : targetAniso;
    if (tex.anisotropy > desired) {
      tex.anisotropy = desired;
      tex.needsUpdate = true;
    }
  }
}

/**
 * Caps anisotropy across all textures under a scene/group without lowering resolution
 * or altering Normal/Roughness/Emissive detail.
 */
export function applyOptimalTextureAnisotropy(
  root: THREE.Object3D,
  maxHardwareAnisotropy: number,
  quality: QualityLevel,
  isMobile: boolean,
): number {
  const targetAniso = getOptimalAnisotropy(maxHardwareAnisotropy, quality, isMobile);
  const visitedMats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh && !(obj as THREE.Sprite).isSprite) return;
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      for (let i = 0; i < mat.length; i++) {
        const entry = mat[i];
        if (entry && !visitedMats.has(entry)) {
          visitedMats.add(entry);
          clampMaterialTexturesAnisotropy(entry, targetAniso);
        }
      }
    } else if (mat && !visitedMats.has(mat)) {
      visitedMats.add(mat);
      clampMaterialTexturesAnisotropy(mat, targetAniso);
    }
  });
  return targetAniso;
}

/**
 * Enables frustum culling and ensures valid bounding spheres on static non-skinned meshes.
 * Skips SkinnedMesh and dynamic InstancedMesh instances to avoid false pop-out.
 */
export function ensureFrustumCullingAndBounds(root: THREE.Object3D): number {
  let processed = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      const inst = mesh as THREE.InstancedMesh;
      if (inst.frustumCulled && !inst.boundingSphere) {
        inst.computeBoundingSphere();
      }
      return;
    }
    if (!mesh.geometry) return;
    if (!mesh.geometry.boundingSphere) {
      mesh.geometry.computeBoundingSphere();
    }
    // Preserve explicit opt-outs (e.g. sky domes / full-screen quads) via userData.noFrustumCull.
    if (mesh.userData?.noFrustumCull) return;
    mesh.frustumCulled = true;
    processed++;
  });
  return processed;
}

/**
 * Distance-based animation update throttle helper for distant NPCs, guards, and ambient props.
 * Returns true if the entity should tick its AnimationMixer / AI animation on this frame.
 */
export function shouldUpdateActorAtDistance(
  distSq: number,
  frameCounter: number,
  actorSeed: number,
  isPriority: boolean,
  isMobile: boolean,
): boolean {
  if (isPriority) return true;
  const nearSq = isMobile ? 22 * 22 : 28 * 28;
  if (distSq <= nearSq) return true;
  const midSq = isMobile ? 42 * 42 : 52 * 52;
  if (distSq <= midSq) {
    return ((frameCounter + actorSeed) & 1) === 0;
  }
  const farSq = isMobile ? 64 * 64 : 80 * 80;
  if (distSq <= farSq) {
    return ((frameCounter + actorSeed) % 4) === 0;
  }
  return ((frameCounter + actorSeed) % 8) === 0;
}

function hasNoMergeAncestor(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    if (cur.userData?.noMerge) return true;
    cur = cur.parent;
  }
  return Boolean(stopAt.userData?.noMerge);
}

function getGeometryAttributeSignature(geo: THREE.BufferGeometry): string {
  const keys = Object.keys(geo.attributes).sort();
  let sig = '';
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const attr = geo.attributes[k];
    if (!attr) continue;
    sig += `${k}:${attr.itemSize}:${attr.normalized ? 1 : 0},`;
  }
  return sig;
}

/**
 * Safely merges static non-moving child meshes sharing the exact same single Material,
 * shadow flags, and geometry attribute layout into fewer draw calls using
 * BufferGeometryUtils.mergeGeometries.
 * Leaves skinned meshes, instanced meshes, transparent/shader meshes, dynamic
 * customDepthMaterial meshes, colliders, and userData.noMerge subtrees untouched.
 * Does NOT dispose source geometries directly because geometries may be shared across
 * unmerged meshes; callers rely on zone teardown disposal via track().
 */
export function mergeStaticGroupByMaterial(group: THREE.Group): number {
  if (group.userData?.noMerge) return 0;
  group.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const buckets = new Map<
    string,
    {
      mat: THREE.Material;
      meshes: THREE.Mesh[];
      geos: THREE.BufferGeometry[];
      castShadow: boolean;
      receiveShadow: boolean;
    }
  >();

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if (!mesh.visible || Array.isArray(mesh.material)) return;
    if (hasNoMergeAncestor(mesh, group)) return;
    if (mesh.customDepthMaterial) return;
    if (!mesh.geometry || !mesh.geometry.attributes?.position) return;
    if (mesh.geometry.morphAttributes.position?.length) return;
    const mat = mesh.material as THREE.Material;
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) return;
    if (mat.transparent || mat.depthWrite === false) return;

    const attrSig = getGeometryAttributeSignature(mesh.geometry);
    const cast = Boolean(mesh.castShadow);
    const recv = Boolean(mesh.receiveShadow);
    const key = `${mat.uuid}|${cast ? 1 : 0}|${recv ? 1 : 0}|${attrSig}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        mat,
        meshes: [],
        geos: [],
        castShadow: cast,
        receiveShadow: recv,
      };
      buckets.set(key, bucket);
    }
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    relMat.multiplyMatrices(invRoot, mesh.matrixWorld);
    g.applyMatrix4(relMat);
    bucket.meshes.push(mesh);
    bucket.geos.push(g);
  });

  let mergedDrawCallsSaved = 0;
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 3) {
      for (const g of bucket.geos) g.dispose();
      continue;
    }
    const mergedGeo = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    if (!mergedGeo) continue;
    mergedGeo.computeBoundingSphere();
    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.mat);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.frustumCulled = true;
    mergedMesh.userData.isMergedStaticBatch = true;
    group.add(mergedMesh);
    for (const m of bucket.meshes) {
      m.parent?.remove(m);
    }
    mergedDrawCallsSaved += bucket.meshes.length - 1;
  }

  return mergedDrawCallsSaved;
}

/**
 * Safely disposes geometries, materials, and owned textures under a zone root
 * strictly during zone transitions to prevent VRAM leaks.
 */
export function disposeObjectHierarchy(root: THREE.Object3D): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !seenGeo.has(mesh.geometry)) {
      seenGeo.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || seenMat.has(mat)) continue;
      seenMat.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      std.map?.dispose();
      std.normalMap?.dispose();
      std.roughnessMap?.dispose();
      std.metalnessMap?.dispose();
      std.emissiveMap?.dispose();
      mat.dispose();
    }
  });
}

/**
 * Downscales oversized decoded GLB textures (e.g. 2048px -> 512px/256px) on mobile/iOS
 * so Safari WebKit VRAM stays safely below per-tab Jetsam limits.
 */
export function capTextureResolution(
  tex: THREE.Texture | null | undefined,
  maxDim: number,
  seenTextures?: Set<THREE.Texture>,
): void {
  if (!tex || maxDim <= 0) return;
  if (seenTextures) {
    if (seenTextures.has(tex)) return;
    seenTextures.add(tex);
  }
  const img = tex.image as
    | (CanvasImageSource & {
        width?: number;
        height?: number;
        naturalWidth?: number;
        naturalHeight?: number;
        close?: () => void;
      })
    | undefined;
  if (!img || typeof document === 'undefined') return;
  const w = Number(img.naturalWidth || img.width || 0);
  const h = Number(img.naturalHeight || img.height || 0);
  const largest = Math.max(w, h);
  if (!Number.isFinite(largest) || largest <= maxDim || w <= 0 || h <= 0) return;

  const scale = maxDim / largest;
  const targetW = Math.max(1, Math.round(w * scale));
  const targetH = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  try {
    ctx.drawImage(img, 0, 0, targetW, targetH);
  } catch {
    return;
  }

  tex.image = canvas;
  tex.needsUpdate = true;
  if (typeof img.close === 'function') {
    try {
      img.close();
    } catch {
      // Ignore already-closed ImageBitmap
    }
  }
}

export function capObjectTexturesResolution(
  root: THREE.Object3D | null | undefined,
  maxColorDim: number,
  maxDataDim = Math.min(256, maxColorDim),
): void {
  if (!root || maxColorDim <= 0) return;
  const seenMats = new Set<THREE.Material>();
  const seenTextures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i] as
        | (THREE.MeshStandardMaterial & {
            bumpMap?: THREE.Texture | null;
            aoMap?: THREE.Texture | null;
            lightMap?: THREE.Texture | null;
          })
        | undefined;
      if (!mat || seenMats.has(mat)) continue;
      seenMats.add(mat);
      capTextureResolution(mat.map, maxColorDim, seenTextures);
      capTextureResolution(mat.emissiveMap, maxColorDim, seenTextures);
      capTextureResolution(mat.normalMap, maxDataDim, seenTextures);
      capTextureResolution(mat.roughnessMap, maxDataDim, seenTextures);
      capTextureResolution(mat.metalnessMap, maxDataDim, seenTextures);
      capTextureResolution(mat.bumpMap, maxDataDim, seenTextures);
      capTextureResolution(mat.aoMap, maxDataDim, seenTextures);
      capTextureResolution(mat.lightMap, maxDataDim, seenTextures);
    }
  });
}

export function collectMaterialTextures(
  mat: THREE.Material | null | undefined,
  out: Set<THREE.Texture>,
): void {
  if (!mat) return;
  const std = mat as THREE.MeshStandardMaterial & {
    bumpMap?: THREE.Texture | null;
    aoMap?: THREE.Texture | null;
    lightMap?: THREE.Texture | null;
    alphaMap?: THREE.Texture | null;
  };
  for (const tex of [
    std.map,
    std.emissiveMap,
    std.normalMap,
    std.roughnessMap,
    std.metalnessMap,
    std.bumpMap,
    std.aoMap,
    std.lightMap,
    std.alphaMap,
  ]) {
    if (tex) out.add(tex);
  }
}

/**
 * Releases temporary parsed GLTF scene geometries, materials, and unretained textures
 * immediately after sub-meshes have been extracted into lightweight runtime caches.
 */
export function disposeUnusedGltfScene(
  root: THREE.Object3D | null | undefined,
  retainedTextures?: ReadonlySet<THREE.Texture>,
): void {
  if (!root) return;
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !seenGeo.has(mesh.geometry)) {
      seenGeo.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat || seenMat.has(mat)) continue;
      seenMat.add(mat);
      const std = mat as THREE.MeshStandardMaterial & {
        bumpMap?: THREE.Texture | null;
        aoMap?: THREE.Texture | null;
        lightMap?: THREE.Texture | null;
        alphaMap?: THREE.Texture | null;
      };
      for (const tex of [
        std.map,
        std.emissiveMap,
        std.normalMap,
        std.roughnessMap,
        std.metalnessMap,
        std.bumpMap,
        std.aoMap,
        std.lightMap,
        std.alphaMap,
      ]) {
        if (tex && !seenTex.has(tex) && (!retainedTextures || !retainedTextures.has(tex))) {
          seenTex.add(tex);
          tex.dispose();
        }
      }
      mat.dispose();
    }
  });
}
