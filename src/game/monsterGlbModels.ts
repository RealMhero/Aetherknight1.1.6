import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  type AssetFetchMeta,
  fetchArrayBufferWithProgress,
  getKnownModelBytes,
  parseGlbArrayBuffer,
} from './assetDownloader';
import { DEMON_DUNGEON_GLB_FILES } from './demonDungeonConfig';
import type { WorldMapData } from './mapData';
import {
  MONSTER_TIER_STATS,
  type MonsterArchetype,
  type MonsterKind,
  type MonsterTierStats,
} from './progression';
import {
  capObjectTexturesResolution,
  collectMaterialTextures,
  disposeUnusedGltfScene,
} from './performanceOptimizer';
import { shouldUseLowMemoryAssetMode } from './settings';
import {
  disposeShadowReaperBossGlbs,
  preloadShadowReaperBossGlbs,
  SHADOW_REAPER_GLB_FILES,
} from './shadowReaperBoss';

const COMPOSITE_BOSS_GLB_SET = new Set<string>(['aura-v1.glb', ...SHADOW_REAPER_GLB_FILES]);

export interface CachedMonsterSubMesh {
  geometry: THREE.BufferGeometry;
  baseMaterial: THREE.MeshStandardMaterial;
}

export interface CachedMonsterGlbAsset {
  glbFile: string;
  subMeshes: CachedMonsterSubMesh[];
  hasSkinnedMesh: boolean;
  animations: THREE.AnimationClip[];
  rawSceneTemplate: THREE.Group | null;
  normScale: number;
  normOffset: THREE.Vector3;
  /** Unit-height normalized aspect dimensions (where height === 1.0, base Y === 0, centered on XZ) */
  aspectWidth: number;
  aspectDepth: number;
  centerYFraction: number;
}

export interface MonsterAnimUniforms {
  uAnimTime: { value: number };
  uWalkCycle: { value: number };
  uWalkAmp: { value: number };
  uWindupAmt: { value: number };
  uStrikeAmt: { value: number };
  uSlamMode: { value: number };
  uSwingSide: { value: number };
  uHitRecoil: { value: number };
  uAttackStyle: { value: number };
  uHalfW: { value: number };
  uHalfD: { value: number };
}

export interface MonsterAutoRig {
  hips?: THREE.Object3D;
  head?: THREE.Object3D;
  armL?: THREE.Object3D;
  armR?: THREE.Object3D;
  forearmL?: THREE.Object3D;
  forearmR?: THREE.Object3D;
  legL?: THREE.Object3D;
  legR?: THREE.Object3D;
  kneeL?: THREE.Object3D;
  kneeR?: THREE.Object3D;
  weapon?: THREE.Object3D;
  wings?: THREE.Object3D;
  tail?: THREE.Object3D;
  baseRot: Map<THREE.Object3D, THREE.Euler>;
  basePos: Map<THREE.Object3D, THREE.Vector3>;
  baseScale: Map<THREE.Object3D, THREE.Vector3>;
}

export interface InstantiatedMonsterModel {
  root: THREE.Group;
  meshes: THREE.Mesh[];
  materials: THREE.MeshStandardMaterial[];
  animUniforms: MonsterAnimUniforms | null;
  clips: THREE.AnimationClip[];
  isSkinnedOrAnimated: boolean;
  isFallback?: boolean;
  autoRig?: MonsterAutoRig | null;
  aspectWidth: number;
  aspectDepth: number;
  centerYFraction: number;
}

export const ALL_MONSTER_GLB_FILES: readonly string[] = Array.from(
  new Set(
    [
      ...Object.values(MONSTER_TIER_STATS).map((s) => s.glbFile),
      ...DEMON_DUNGEON_GLB_FILES,
    ].filter((f) => !COMPOSITE_BOSS_GLB_SET.has(f)),
  ),
);

const assetCache = new Map<string, CachedMonsterGlbAsset>();
const inFlightLoads = new Map<string, Promise<CachedMonsterGlbAsset>>();
const glbListeners = new Map<string, Set<() => void>>();
const failedGlbs = new Set<string>();
const glbFailureListeners = new Map<string, Set<() => void>>();

const sharedLoader = new GLTFLoader();
const _box = new THREE.Box3();
const _partBox = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _identityMat = new THREE.Matrix4();

export function getCachedMonsterGlbAsset(glbFile: string): CachedMonsterGlbAsset | null {
  return assetCache.get(glbFile) ?? null;
}

export function isMonsterGlbFailed(glbFile: string): boolean {
  return failedGlbs.has(glbFile);
}

/**
 * Frees GPU geometries, materials, and textures for cached GLB templates (e.g. dungeon-only assets on exit).
 */
export function disposeMonsterGlbFiles(glbFiles: readonly string[]): void {
  const seenTex = new Set<THREE.Texture>();
  const disposeMat = (mat: THREE.Material) => {
    const std = mat as THREE.MeshStandardMaterial;
    for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap]) {
      if (tex && !seenTex.has(tex)) {
        seenTex.add(tex);
        tex.dispose();
      }
    }
    mat.dispose();
  };

  for (const file of glbFiles) {
    const asset = assetCache.get(file);
    if (!asset) continue;
    for (const sub of asset.subMeshes) {
      sub.geometry.dispose();
      disposeMat(sub.baseMaterial);
    }
    if (asset.rawSceneTemplate) {
      asset.rawSceneTemplate.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach(disposeMat);
          } else if (mesh.material) {
            disposeMat(mesh.material);
          }
        }
      });
    }
    assetCache.delete(file);
    failedGlbs.delete(file);
  }
  if (glbFiles.some((f) => (SHADOW_REAPER_GLB_FILES as readonly string[]).includes(f))) {
    disposeShadowReaperBossGlbs();
  }
}

export function getMonsterGlbFilesForMap(
  mapData: WorldMapData,
  bossKind: MonsterKind | null,
): string[] {
  const neededFiles = new Set<string>();
  for (const sp of mapData.monsterSpawns) {
    const stats = MONSTER_TIER_STATS[sp.kind];
    if (stats?.glbFile && !COMPOSITE_BOSS_GLB_SET.has(stats.glbFile)) neededFiles.add(stats.glbFile);
  }
  if (bossKind) {
    const bossStats = MONSTER_TIER_STATS[bossKind];
    if (bossStats?.glbFile && !COMPOSITE_BOSS_GLB_SET.has(bossStats.glbFile)) neededFiles.add(bossStats.glbFile);
  }
  if (mapData.biome === 'demon_dungeon') {
    for (const f of DEMON_DUNGEON_GLB_FILES) {
      if (!COMPOSITE_BOSS_GLB_SET.has(f)) neededFiles.add(f);
    }
  }
  return Array.from(neededFiles);
}

export function retainOnlyMonsterGlbFiles(keepFiles: readonly string[]): void {
  const keepSet = new Set(keepFiles);
  const toDispose: string[] = [];
  for (const key of assetCache.keys()) {
    if (!keepSet.has(key)) {
      toDispose.push(key);
    }
  }
  if (toDispose.length > 0) {
    disposeMonsterGlbFiles(toDispose);
  }
}

function buildAutoRigFromScene(root: THREE.Object3D): MonsterAutoRig | null {
  const rig: MonsterAutoRig = {
    baseRot: new Map(),
    basePos: new Map(),
    baseScale: new Map(),
  };
  let found = 0;
  const assign = (slot: Exclude<keyof MonsterAutoRig, 'baseRot' | 'basePos' | 'baseScale'>, obj: THREE.Object3D) => {
    if (rig[slot]) return;
    rig[slot] = obj;
    rig.baseRot.set(obj, obj.rotation.clone());
    rig.basePos.set(obj, obj.position.clone());
    rig.baseScale.set(obj, obj.scale.clone());
    found++;
  };

  root.traverse((obj) => {
    const name = (obj.name || '').toLowerCase();
    if (!name) return;
    if (/hips|pelvis|root_bone|torso|spine|chest/.test(name)) assign('hips', obj);
    else if (/head|neck|skull/.test(name)) assign('head', obj);
    else if (/(left|l_|_l|l\.).*(forearm|elbow|wrist|hand)/.test(name)) assign('forearmL', obj);
    else if (/(right|r_|_r|r\.).*(forearm|elbow|wrist|hand)/.test(name)) assign('forearmR', obj);
    else if (/(left|l_|_l|l\.).*(upperarm|shoulder|arm)/.test(name)) assign('armL', obj);
    else if (/(right|r_|_r|r\.).*(upperarm|shoulder|arm)/.test(name)) assign('armR', obj);
    else if (/(left|l_|_l|l\.).*(calf|shin|knee|ankle|foot)/.test(name)) assign('kneeL', obj);
    else if (/(right|r_|_r|r\.).*(calf|shin|knee|ankle|foot)/.test(name)) assign('kneeR', obj);
    else if (/(left|l_|_l|l\.).*(thigh|leg|hip)/.test(name)) assign('legL', obj);
    else if (/(right|r_|_r|r\.).*(thigh|leg|hip)/.test(name)) assign('legR', obj);
    else if (/weapon|sword|blade|greatsword|halberd|axe|spear|staff|club|mace|hammer|scythe/.test(name)) assign('weapon', obj);
    else if (/wing/.test(name)) assign('wings', obj);
    else if (/tail/.test(name)) assign('tail', obj);
  });

  if (found >= 2) return rig;

  const rootBox = new THREE.Box3().setFromObject(root);
  if (rootBox.isEmpty()) return found > 0 ? rig : null;
  const size = rootBox.getSize(new THREE.Vector3());
  const center = rootBox.getCenter(new THREE.Vector3());
  const candidates: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) candidates.push(obj as THREE.Mesh);
  });
  if (candidates.length < 3) return found > 0 ? rig : null;

  for (const mesh of candidates) {
    const b = new THREE.Box3().setFromObject(mesh);
    const ms = b.getSize(new THREE.Vector3());
    const c = b.getCenter(new THREE.Vector3());
    const relY = (c.y - rootBox.min.y) / Math.max(0.01, size.y);
    const relX = (c.x - center.x) / Math.max(0.01, size.x * 0.5);
    const maxDim = Math.max(ms.x, ms.y, ms.z);
    const minDim = Math.max(0.001, Math.min(ms.x, ms.y, ms.z));
    const isElongated = maxDim / minDim > 3.6 && maxDim > size.y * 0.28 && Math.abs(relX) > 0.28;
    if (isElongated && !rig.weapon) {
      assign('weapon', mesh);
    } else if (relY > 0.72 && Math.abs(relX) < 0.35) {
      assign('head', mesh);
    } else if (relY > 0.36 && relY <= 0.72 && Math.abs(relX) < 0.25) {
      assign('hips', mesh);
    } else if (relY > 0.52 && relX <= -0.32) {
      assign('armL', mesh);
    } else if (relY > 0.52 && relX >= 0.32) {
      assign('armR', mesh);
    } else if (relY > 0.34 && relY <= 0.52 && relX <= -0.32) {
      assign('forearmL', mesh);
    } else if (relY > 0.34 && relY <= 0.52 && relX >= 0.32) {
      assign('forearmR', mesh);
    } else if (relY > 0.18 && relY <= 0.38 && relX < -0.1) {
      assign('legL', mesh);
    } else if (relY > 0.18 && relY <= 0.38 && relX > 0.1) {
      assign('legR', mesh);
    } else if (relY <= 0.18 && relX < -0.1) {
      assign('kneeL', mesh);
    } else if (relY <= 0.18 && relX > 0.1) {
      assign('kneeR', mesh);
    }
  }
  return found > 0 ? rig : null;
}

export function onMonsterGlbReady(glbFile: string, listener: () => void): () => void {
  if (assetCache.has(glbFile)) {
    listener();
    return () => {};
  }
  let set = glbListeners.get(glbFile);
  if (!set) {
    set = new Set();
    glbListeners.set(glbFile, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
  };
}

export function onMonsterGlbFailed(glbFile: string, listener: () => void): () => void {
  if (failedGlbs.has(glbFile)) {
    listener();
    return () => {};
  }
  let set = glbFailureListeners.get(glbFile);
  if (!set) {
    set = new Set();
    glbFailureListeners.set(glbFile, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
  };
}

function buildNormalizedMaterial(
  rawMaterial: THREE.Material | THREE.Material[] | undefined,
): THREE.MeshStandardMaterial {
  const src = (Array.isArray(rawMaterial) ? rawMaterial[0] : rawMaterial) as
    | THREE.MeshStandardMaterial
    | undefined;

  if (src?.map) {
    src.map.colorSpace = THREE.SRGBColorSpace;
    src.map.anisotropy = 8;
    src.map.needsUpdate = true;
  }
  if (src?.emissiveMap) {
    src.emissiveMap.colorSpace = THREE.SRGBColorSpace;
    src.emissiveMap.needsUpdate = true;
  }

  return new THREE.MeshStandardMaterial({
    map: src?.map ?? null,
    normalMap: src?.normalMap ?? null,
    roughnessMap: src?.roughnessMap ?? null,
    metalnessMap: src?.metalnessMap ?? null,
    emissiveMap: src?.emissiveMap ?? null,
    color: src?.color ? src.color.clone() : new THREE.Color(0xffffff),
    emissive: src?.emissive ? src.emissive.clone() : new THREE.Color(0x000000),
    emissiveIntensity: src?.emissiveIntensity ?? 0,
    roughness: typeof src?.roughness === 'number' ? THREE.MathUtils.clamp(src.roughness, 0.25, 0.92) : 0.64,
    metalness: typeof src?.metalness === 'number' ? THREE.MathUtils.clamp(src.metalness, 0.0, 0.75) : 0.1,
    envMapIntensity: 0.9,
    alphaTest: src?.alphaTest ?? 0,
    transparent: Boolean(src?.transparent),
    depthWrite: !src?.transparent,
    opacity: typeof src?.opacity === 'number' ? src.opacity : 1,
    side: THREE.DoubleSide,
  });
}

function normalizeMonsterScene(glbFile: string, gltf: GLTF): CachedMonsterGlbAsset {
  const sceneRoot = gltf.scene;
  sceneRoot.updateMatrixWorld(true);

  const rawMeshes: THREE.Mesh[] = [];
  let hasSkinnedMesh = false;
  sceneRoot.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      hasSkinnedMesh = true;
    }
    if ((obj as THREE.Mesh).isMesh) {
      rawMeshes.push(obj as THREE.Mesh);
    }
  });

  if (rawMeshes.length === 0) {
    throw new Error(`Monster GLB "${glbFile}" contains no mesh geometry`);
  }

  const animations = Array.isArray(gltf.animations) ? gltf.animations : [];
  const clipNames = animations.map((c, idx) => c.name || `clip_${idx}`);
  console.info(
    `[MonsterGLB] Loaded ${glbFile} | skinned=${hasSkinnedMesh} | clips=[${clipNames.join(', ') || 'none'}]`,
  );

  // If SkinnedMesh or AnimationClips are present, preserve bone hierarchy & SkeletonUtils cloning
  if (hasSkinnedMesh || animations.length > 0) {
    _box.setFromObject(sceneRoot);
    if (_box.isEmpty()) {
      _box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
    }
    _box.getSize(_size);
    _box.getCenter(_center);

    const safeHeight = Math.max(0.01, _size.y);
    const invHeight = 1 / safeHeight;
    const normOffset = new THREE.Vector3(-_center.x, -_box.min.y, -_center.z);

    for (const mesh of rawMeshes) {
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => buildNormalizedMaterial(m));
      } else {
        mesh.material = buildNormalizedMaterial(mesh.material);
      }
      if (!mesh.geometry.getAttribute('normal')) {
        mesh.geometry.computeVertexNormals();
      }
    }

    return {
      glbFile,
      subMeshes: [],
      hasSkinnedMesh,
      animations,
      rawSceneTemplate: sceneRoot,
      normScale: invHeight,
      normOffset,
      aspectWidth: Math.max(0.25, _size.x * invHeight),
      aspectDepth: Math.max(0.25, _size.z * invHeight),
      centerYFraction: 0.5,
    };
  }

  // Static GLB path: bake world transforms into normalized subMeshes for shader-kinematics
  const bakedGeos: Array<{ geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }> = [];
  _box.makeEmpty();

  for (const mesh of rawMeshes) {
    const geo = mesh.geometry.clone();
    if (!mesh.matrixWorld.equals(_identityMat)) {
      geo.applyMatrix4(mesh.matrixWorld);
    }
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      _partBox.copy(geo.boundingBox);
      _box.union(_partBox);
    }
    bakedGeos.push({ geo, mat: buildNormalizedMaterial(mesh.material) });
  }

  _box.getSize(_size);
  _box.getCenter(_center);

  // Strictly uniform scaling to canonical unit height (height = 1.0, base y = 0, centered X/Z = 0)
  // Zero non-uniform scaling ensures textures and proportions never stretch or tear.
  const safeHeight = Math.max(0.01, _size.y);
  const invHeight = 1 / safeHeight;
  const normMatrix = new THREE.Matrix4()
    .makeScale(invHeight, invHeight, invHeight)
    .multiply(new THREE.Matrix4().makeTranslation(-_center.x, -_box.min.y, -_center.z));

  const subMeshes: CachedMonsterSubMesh[] = [];
  const retainedTextures = new Set<THREE.Texture>();
  for (const item of bakedGeos) {
    item.geo.applyMatrix4(normMatrix);
    if (!item.geo.getAttribute('normal')) {
      item.geo.computeVertexNormals();
    }
    item.geo.computeBoundingBox();
    item.geo.computeBoundingSphere();
    collectMaterialTextures(item.mat, retainedTextures);
    subMeshes.push({ geometry: item.geo, baseMaterial: item.mat });
  }
  disposeUnusedGltfScene(sceneRoot, retainedTextures);

  return {
    glbFile,
    subMeshes,
    hasSkinnedMesh: false,
    animations: [],
    rawSceneTemplate: null,
    normScale: invHeight,
    normOffset: new THREE.Vector3(-_center.x, -_box.min.y, -_center.z),
    aspectWidth: Math.max(0.25, _size.x * invHeight),
    aspectDepth: Math.max(0.25, _size.z * invHeight),
    centerYFraction: 0.5,
  };
}

export async function preloadMonsterGlbFile(
  glbFile: string,
  onBytes?: (loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<CachedMonsterGlbAsset> {
  const url = `/models/${glbFile}`;
  const existing = assetCache.get(glbFile);
  if (existing) {
    const known = getKnownModelBytes(url);
    onBytes?.(known, known, { fromCache: true });
    return existing;
  }

  const pending = inFlightLoads.get(glbFile);
  if (pending) return pending;

  failedGlbs.delete(glbFile);

  const promise = (async (): Promise<CachedMonsterGlbAsset> => {
    const buffer = await fetchArrayBufferWithProgress(url, onBytes);
    const gltf = await parseGlbArrayBuffer(sharedLoader, buffer);
    if (shouldUseLowMemoryAssetMode()) {
      capObjectTexturesResolution(gltf.scene, 512, 256);
    }
    const normalized = normalizeMonsterScene(glbFile, gltf);
    assetCache.set(glbFile, normalized);
    inFlightLoads.delete(glbFile);

    const listeners = glbListeners.get(glbFile);
    if (listeners) {
      for (const cb of [...listeners]) {
        cb();
      }
      listeners.clear();
      glbListeners.delete(glbFile);
    }
    glbFailureListeners.delete(glbFile);
    return normalized;
  })().catch((err) => {
    inFlightLoads.delete(glbFile);
    failedGlbs.add(glbFile);
    const failListeners = glbFailureListeners.get(glbFile);
    if (failListeners) {
      for (const cb of [...failListeners]) {
        cb();
      }
      failListeners.clear();
      glbFailureListeners.delete(glbFile);
    }
    throw err;
  });

  inFlightLoads.set(glbFile, promise);
  return promise;
}

export async function preloadMonsterGlbModelForKind(kind: MonsterKind): Promise<CachedMonsterGlbAsset> {
  return preloadMonsterGlbFile(MONSTER_TIER_STATS[kind].glbFile);
}

export async function preloadMonsterGlbModelsForMap(
  mapData: WorldMapData,
  bossKind: MonsterKind | null,
  onProgress?: (fraction: number, label: string) => void,
  onBytes?: (url: string, loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<void> {
  const fileList = getMonsterGlbFilesForMap(mapData, bossKind);
  if (fileList.length === 0) {
    onProgress?.(1, 'ไม่มีมอนสเตอร์ในเขตปลอดภัย');
    return;
  }

  let completed = 0;
  let cursor = 0;
  const total = fileList.length;
  const concurrency = shouldUseLowMemoryAssetMode() ? 1 : 3;

  const worker = async () => {
    while (cursor < total) {
      const file = fileList[cursor++];
      const url = `/models/${file}`;
      try {
        await preloadMonsterGlbFile(file, (loaded, fileTotal, meta) => {
          onBytes?.(url, loaded, fileTotal, meta);
        });
      } catch (err) {
        console.warn(`Failed to preload monster GLB ${file}:`, err);
      }
      completed += 1;
      onProgress?.(
        completed / total,
        `กำลังโหลดโมเดลมอนสเตอร์ 3D (${completed}/${total})...`,
      );
    }
  };

  const needsReaper = mapData.biome === 'demon_dungeon' || bossKind === 'lv70_dungeon_finalboss';
  await Promise.all([
    ...Array.from({ length: Math.min(concurrency, total) }, () => worker()),
    ...(needsReaper
      ? [
          preloadShadowReaperBossGlbs(onBytes).catch((err) => {
            console.warn('Failed to preload Shadow Reaper boss GLBs:', err);
          }),
        ]
      : []),
  ]);
}

export async function preloadAllMonsterGlbModels(
  onBytes?: (url: string, loaded: number, total: number, meta?: AssetFetchMeta) => void,
  onFileComplete?: (completed: number, total: number, glbFile: string) => void,
  yieldFrame?: () => Promise<void>,
): Promise<void> {
  const files = [...ALL_MONSTER_GLB_FILES];
  const total = files.length;
  let completed = 0;
  let cursor = 0;
  const concurrency = shouldUseLowMemoryAssetMode() ? 1 : 3;

  const worker = async () => {
    while (cursor < files.length) {
      const idx = cursor++;
      const file = files[idx];
      const url = `/models/${file}`;
      try {
        await preloadMonsterGlbFile(file, (loaded, fileTotal, meta) => {
          onBytes?.(url, loaded, fileTotal, meta);
        });
      } catch (err) {
        console.warn(`Failed to preload monster GLB ${file}:`, err);
      }
      completed += 1;
      onFileComplete?.(completed, total, file);
      if (yieldFrame) {
        await yieldFrame();
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, () => worker()));
}

const GLSL_COMMON_HELPERS = `
uniform float uAnimTime;
uniform float uWalkCycle;
uniform float uWalkAmp;
uniform float uWindupAmt;
uniform float uStrikeAmt;
uniform float uSlamMode;
uniform float uSwingSide;
uniform float uHitRecoil;
uniform float uAttackStyle;
uniform float uHalfW;
uniform float uHalfD;

vec3 mRotX(vec3 p, vec3 pivot, float angle) {
  vec3 d = p - pivot;
  float c = cos(angle);
  float s = sin(angle);
  return pivot + vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c);
}
vec3 mRotY(vec3 p, vec3 pivot, float angle) {
  vec3 d = p - pivot;
  float c = cos(angle);
  float s = sin(angle);
  return pivot + vec3(d.x * c + d.z * s, d.y, -d.x * s + d.z * c);
}
vec3 mRotZ(vec3 p, vec3 pivot, float angle) {
  vec3 d = p - pivot;
  float c = cos(angle);
  float s = sin(angle);
  return pivot + vec3(d.x * c - d.y * s, d.x * s + d.y * c, d.z);
}
`;

function buildArchetypeVertexSnippet(archetype: MonsterArchetype): string {
  switch (archetype) {
    case 'quadruped_agile':
    case 'quadruped_prowl':
    case 'quadruped_boss': {
      const isBoss = archetype === 'quadruped_boss';
      const isWolf = archetype === 'quadruped_prowl';
      return `
      float zN = clamp(transformed.z / max(0.25, uHalfD), -1.0, 1.0);
      float yN = clamp(transformed.y, 0.0, 1.0);
      float bodyMask = smoothstep(0.28, 0.54, yN);
      float legMask = smoothstep(0.46, 0.34, yN) * smoothstep(0.03, 0.09, abs(transformed.x));
      float kneeMask = smoothstep(0.23, 0.13, yN) * smoothstep(0.03, 0.09, abs(transformed.x));
      float sideN = smoothstep(-0.06, 0.06, transformed.x) * 2.0 - 1.0;
      float frontMask = smoothstep(-0.04, 0.16, zN);
      float hindMask = 1.0 - frontMask;

      // Diagonal trot/prowl gait with rigid-feel silhouette preservation
      float legSideSign = sideN * (frontMask - hindMask);
      float legSwing = sin(uWalkCycle) * legSideSign;
      float legLift = cos(uWalkCycle) * legSideSign;
      float legX = clamp(abs(transformed.x), 0.06, max(0.14, uHalfW * 0.65)) * sideN;
      float pivotZ = mix(-uHalfD * 0.32, uHalfD * 0.28, frontMask);

      float kneeFlex = (0.06 + 0.24 * max(0.0, legLift) + 0.08 * max(0.0, legSwing)) * uWalkAmp * kneeMask;
      transformed = mRotX(transformed, vec3(legX, 0.19, pivotZ), kneeFlex);

      float hipSwing = -legSwing * ${isWolf ? '0.26' : '0.24'} * uWalkAmp * legMask;
      transformed = mRotX(transformed, vec3(legX, 0.38, pivotZ), hipSwing);

      float dblBob = (0.5 - 0.5 * cos(uWalkCycle * 2.0)) * ${isBoss ? '0.018' : '0.014'} * uWalkAmp;
      transformed.y += dblBob * bodyMask;
      transformed = mRotX(transformed, vec3(0.0, 0.44, 0.0), sin(uWalkCycle) * ${isBoss ? '0.032' : '0.025'} * uWalkAmp * bodyMask);
      transformed = mRotY(transformed, vec3(0.0, 0.44, 0.0), cos(uWalkCycle) * 0.028 * uWalkAmp * bodyMask);

      // Windup: compact crouch & forepaw coil
      float frontHalf = smoothstep(-0.30, 0.55, zN) * smoothstep(0.12, 0.48, yN);
      float strikeForePaw = legMask * frontMask * (0.35 + 0.65 * max(0.0, sideN * uSwingSide));
      transformed.y -= 0.032 * uWindupAmt * bodyMask;
      transformed = mRotX(transformed, vec3(0.0, 0.36, -uHalfD * 0.25), -${isBoss ? '0.18' : '0.15'} * uWindupAmt * frontHalf);
      transformed = mRotX(transformed, vec3(legX, 0.38, uHalfD * 0.28), 0.28 * uWindupAmt * strikeForePaw);

      // Strike: clean forepaw swipe + head snap without mesh tearing
      float headMask = smoothstep(-0.08, 0.72, zN) * smoothstep(0.16, 0.52, yN);
      transformed = mRotX(transformed, vec3(legX, 0.19, uHalfD * 0.28), 0.20 * uStrikeAmt * strikeForePaw * kneeMask);
      transformed = mRotX(transformed, vec3(legX, 0.38, uHalfD * 0.28), -${isBoss ? '0.50' : '0.44'} * uStrikeAmt * strikeForePaw);
      transformed = mRotX(transformed, vec3(0.0, 0.42, -uHalfD * 0.18), ${isBoss ? '0.22' : '0.18'} * uStrikeAmt * headMask);
      transformed = mRotY(transformed, vec3(0.0, 0.45, 0.0), ${isBoss ? '0.18' : '0.12'} * uSwingSide * uStrikeAmt * headMask);

      // Hit recoil
      transformed = mRotX(transformed, vec3(0.0, 0.35, 0.0), -0.12 * uHitRecoil * bodyMask);
      `;
    }

    case 'quadruped_heavy': {
      return `
      float zN = clamp(transformed.z / max(0.25, uHalfD), -1.0, 1.0);
      float yN = clamp(transformed.y, 0.0, 1.0);
      float bodyMask = smoothstep(0.28, 0.52, yN);
      float legMask = smoothstep(0.45, 0.33, yN) * smoothstep(0.03, 0.10, abs(transformed.x));
      float kneeMask = smoothstep(0.22, 0.12, yN) * smoothstep(0.03, 0.10, abs(transformed.x));
      float sideN = smoothstep(-0.08, 0.08, transformed.x) * 2.0 - 1.0;
      float frontMask = smoothstep(-0.04, 0.16, zN);

      float legSideSign = sideN * (frontMask * 2.0 - 1.0);
      float legSwing = sin(uWalkCycle) * legSideSign;
      float legLift = cos(uWalkCycle) * legSideSign;
      float legX = clamp(abs(transformed.x), 0.08, max(0.16, uHalfW * 0.65)) * sideN;
      float pivotZ = mix(-uHalfD * 0.30, uHalfD * 0.26, frontMask);

      float kneeFlex = (0.05 + 0.20 * max(0.0, legLift)) * uWalkAmp * kneeMask;
      transformed = mRotX(transformed, vec3(legX, 0.18, pivotZ), kneeFlex);
      transformed = mRotX(transformed, vec3(legX, 0.36, pivotZ), -legSwing * 0.22 * uWalkAmp * legMask);
      transformed = mRotZ(transformed, vec3(0.0, 0.42, 0.0), sin(uWalkCycle) * 0.030 * uWalkAmp * bodyMask);
      transformed.y += (0.5 - 0.5 * cos(uWalkCycle * 2.0)) * 0.012 * uWalkAmp * bodyMask;

      float rearLiftMask = smoothstep(-0.36, 0.34, zN) * smoothstep(0.10, 0.42, yN);
      float forePawMask = legMask * frontMask;
      transformed = mRotX(transformed, vec3(legX, 0.36, uHalfD * 0.26), -0.26 * uWindupAmt * forePawMask);
      transformed = mRotX(transformed, vec3(0.0, 0.30, -uHalfD * 0.32), -0.32 * uWindupAmt * rearLiftMask);

      transformed = mRotX(transformed, vec3(legX, 0.36, uHalfD * 0.26), -0.46 * uStrikeAmt * forePawMask);
      transformed = mRotX(transformed, vec3(0.0, 0.36, -uHalfD * 0.20), 0.24 * uStrikeAmt * rearLiftMask);
      transformed.y -= 0.036 * uStrikeAmt * bodyMask;

      transformed = mRotX(transformed, vec3(0.0, 0.35, 0.0), -0.10 * uHitRecoil * bodyMask);
      `;
    }

    case 'flyer': {
      return `
      float sideS = sign(transformed.x);
      float innerWing = smoothstep(0.09, max(0.24, uHalfW * 0.46), abs(transformed.x));
      float outerWing = smoothstep(max(0.22, uHalfW * 0.42), max(0.45, uHalfW * 0.88), abs(transformed.x));
      float flapSpeed = 6.0 + uWalkAmp * 3.0 + uStrikeAmt * 4.2;

      float innerFlap = sin(uAnimTime * flapSpeed) * (0.20 + 0.10 * uWalkAmp + 0.14 * uStrikeAmt) * innerWing;
      float outerFlap = sin(uAnimTime * flapSpeed - 1.15) * (0.16 + 0.08 * uWalkAmp + 0.12 * uStrikeAmt) * outerWing;
      vec3 innerPivot = vec3(sideS * 0.10, 0.50, 0.0);
      vec3 outerPivot = vec3(sideS * max(0.24, uHalfW * 0.45), 0.52, 0.0);
      transformed = mRotZ(transformed, outerPivot, -outerFlap * sideS);
      transformed = mRotZ(transformed, innerPivot, -innerFlap * sideS);

      transformed.y += -sin(uAnimTime * flapSpeed) * 0.018 * (1.0 - innerWing);

      float bodyAll = smoothstep(0.05, 0.36, transformed.y);
      transformed = mRotX(transformed, vec3(0.0, 0.50, 0.0), -0.22 * uWindupAmt * bodyAll);
      transformed = mRotZ(transformed, outerPivot, -0.16 * uWindupAmt * outerWing * sideS);
      transformed = mRotZ(transformed, innerPivot, -0.20 * uWindupAmt * innerWing * sideS);

      transformed = mRotX(transformed, vec3(0.0, 0.50, 0.0), 0.28 * uStrikeAmt * bodyAll);
      transformed = mRotZ(transformed, outerPivot, 0.20 * uStrikeAmt * outerWing * sideS);
      transformed = mRotZ(transformed, innerPivot, 0.24 * uStrikeAmt * innerWing * sideS);

      transformed = mRotX(transformed, vec3(0.0, 0.50, 0.0), -0.14 * uHitRecoil);
      `;
    }

    case 'arachnid': {
      return `
      float radial = length(transformed.xz);
      float legHip = smoothstep(0.18, max(0.36, uHalfW * 0.50), radial);
      float legKnee = smoothstep(max(0.34, uHalfW * 0.48), max(0.64, uHalfW * 0.88), radial);
      float ang = atan(transformed.z, transformed.x + 0.0001);
      float legWave = uWalkCycle * 1.3 + ang * 4.0 + sign(transformed.x) * 1.57;

      float lift = max(0.0, sin(legWave));
      float sweep = cos(legWave);
      transformed.y += lift * 0.036 * uWalkAmp * legHip + lift * 0.020 * uWalkAmp * legKnee;
      transformed = mRotY(transformed, vec3(sign(transformed.x) * 0.18, 0.25, clamp(transformed.z, -0.25, 0.25)), sweep * 0.10 * uWalkAmp * legHip);

      float zN = clamp(transformed.z / max(0.25, uHalfD), -1.0, 1.0);
      float frontRaise = smoothstep(-0.18, 0.65, zN);
      transformed = mRotX(transformed, vec3(0.0, 0.28, -uHalfD * 0.18), -0.28 * uWindupAmt * frontRaise);
      transformed = mRotX(transformed, vec3(0.0, 0.28, -uHalfD * 0.18), 0.26 * uStrikeAmt * frontRaise);
      transformed = mRotX(transformed, vec3(0.0, 0.25, 0.0), -0.12 * uHitRecoil);
      `;
    }

    case 'serpent': {
      return `
      float zN = clamp(transformed.z / max(0.25, uHalfD), -1.0, 1.0);
      float yN = clamp(transformed.y, 0.0, 1.0);
      float coilMask = smoothstep(0.92, 0.08, yN);
      float hoodMask = smoothstep(0.32, 0.84, yN);

      float slither = sin(uWalkCycle * 1.15 - zN * 2.8 - yN * 1.9);
      transformed.x += slither * (0.014 + 0.040 * uWalkAmp) * coilMask;
      transformed.y += cos(uWalkCycle * 1.15 - zN * 2.2) * 0.008 * uWalkAmp * coilMask;

      // Pure rotational hood coil/strike (zero linear Z-stretching)
      transformed = mRotX(transformed, vec3(0.0, 0.34, 0.0), -0.26 * uWindupAmt * hoodMask);
      transformed = mRotX(transformed, vec3(0.0, 0.34, 0.0), 0.32 * uStrikeAmt * hoodMask);
      transformed = mRotX(transformed, vec3(0.0, 0.35, 0.0), -0.14 * uHitRecoil * hoodMask);
      `;
    }

    case 'worm_boss': {
      return `
      float yN = clamp(transformed.y, 0.0, 1.0);
      float upperMask = smoothstep(0.24, 0.88, yN);

      float wave = sin(uAnimTime * 2.4 - yN * 4.2);
      transformed.x += wave * (0.014 + 0.022 * uWalkAmp) * upperMask;
      transformed.z += cos(uAnimTime * 2.1 - yN * 3.8) * 0.014 * upperMask;

      // Pure rotational lunge (zero linear Z-stretching)
      transformed = mRotX(transformed, vec3(0.0, 0.28, 0.0), -0.24 * uWindupAmt * upperMask);
      transformed = mRotX(transformed, vec3(0.0, 0.28, 0.0), 0.28 * uStrikeAmt * upperMask);
      transformed = mRotX(transformed, vec3(0.0, 0.30, 0.0), -0.12 * uHitRecoil * upperMask);
      `;
    }

    case 'flyer_spirit': {
      return `
      float yN = clamp(transformed.y, 0.0, 1.0);
      float sideN = smoothstep(-0.06, 0.06, transformed.x) * 2.0 - 1.0;
      float robeMask = smoothstep(0.66, 0.04, yN);
      float upperMask = smoothstep(0.36, 0.78, yN);
      float armMask = smoothstep(0.15, 0.23, abs(transformed.x)) * smoothstep(0.38, 0.56, yN);
      float elbowMask = armMask * clamp(smoothstep(0.62, 0.48, yN) + smoothstep(0.24, 0.32, abs(transformed.x)), 0.0, 1.0);
      vec3 shPivot = vec3(sideN * 0.17, 0.72, 0.0);
      vec3 elbPivot = vec3(sideN * 0.23, 0.56, 0.03);

      float floatWave = sin(uAnimTime * 2.7 - yN * 3.4);
      transformed.x += floatWave * 0.024 * robeMask;
      transformed.z += cos(uAnimTime * 2.2 - yN * 2.8) * (0.016 + 0.026 * uWalkAmp) * robeMask;

      transformed = mRotX(transformed, elbPivot, -0.28 * uWindupAmt * elbowMask);
      transformed = mRotZ(transformed, shPivot, sideN * 0.26 * uWindupAmt * armMask);
      transformed = mRotX(transformed, shPivot, -0.26 * uWindupAmt * armMask);
      transformed = mRotX(transformed, vec3(0.0, 0.46, 0.0), -0.14 * uWindupAmt * upperMask);

      transformed = mRotX(transformed, elbPivot, -0.16 * uStrikeAmt * elbowMask);
      transformed = mRotX(transformed, shPivot, -0.50 * uStrikeAmt * armMask);
      transformed = mRotX(transformed, vec3(0.0, 0.46, 0.0), 0.18 * uStrikeAmt * upperMask);
      transformed = mRotX(transformed, vec3(0.0, 0.45, 0.0), -0.12 * uHitRecoil * upperMask);
      `;
    }

    default: {
      // biped_warrior, biped_shaman, biped_colossus — crisp articulated kinematics (no weapon/limb rubber stretching)
      const isShaman = archetype === 'biped_shaman';
      const isColossus = archetype === 'biped_colossus';
      return `
      float yN = clamp(transformed.y, 0.0, 1.0);
      float sideN = smoothstep(-0.03, 0.03, transformed.x) * 2.0 - 1.0;
      float idleAmt = clamp(1.0 - uWalkAmp - uWindupAmt - uStrikeAmt, 0.0, 1.0);

      // Tight, anatomically clean region masks so arms + held weapons rotate rigidly together
      float legSideWidth = ${isColossus ? '0.20' : '0.18'};
      float legMask = smoothstep(0.45, 0.39, yN) * smoothstep(0.02, 0.06, abs(transformed.x)) * (1.0 - smoothstep(legSideWidth, legSideWidth + 0.06, abs(transformed.x)));
      float kneeMask = smoothstep(0.24, 0.18, yN) * smoothstep(0.02, 0.06, abs(transformed.x)) * (1.0 - smoothstep(legSideWidth, legSideWidth + 0.06, abs(transformed.x)));
      float headClear = 1.0 - smoothstep(0.84, 0.90, yN) * (1.0 - smoothstep(0.18, 0.24, abs(transformed.x)));
      float headMask = smoothstep(0.80, 0.86, yN) * (1.0 - smoothstep(0.14, 0.20, abs(transformed.x)));
      // Keep entire arm + held weapon (including long blades extending past hip/knee height) under ONE coherent shoulder mask (zero stretching/bending!)
      float outerWeaponZone = smoothstep(legSideWidth + 0.01, legSideWidth + 0.06, abs(transformed.x)) * smoothstep(0.02, 0.08, yN);
      float upperArmZone = smoothstep(0.13, 0.18, abs(transformed.x)) * smoothstep(0.30, 0.40, yN);
      float armMask = clamp(max(upperArmZone, outerWeaponZone), 0.0, 1.0) * headClear;
      float hipBand = smoothstep(0.38, 0.48, yN) * (1.0 - outerWeaponZone * 0.85);
      float chestMask = smoothstep(0.50, 0.72, yN);
      float torsoMask = smoothstep(0.43, 0.64, yN);
      float crouchMask = smoothstep(0.08, 0.44, yN);

      vec3 hipPivot = vec3(sideN * 0.105, 0.44, 0.0);
      vec3 kneePivot = vec3(sideN * 0.105, 0.22, 0.0);
      vec3 shPivot = vec3(sideN * 0.175, 0.71, 0.0);
      vec3 spinePivot = vec3(0.0, 0.48, 0.0);
      vec3 chestPivot = vec3(0.0, 0.62, 0.0);
      vec3 neckPivot = vec3(0.0, 0.80, 0.0);

      // 0. Alive breathing idle (gentle ribcage lift, subtle sway, calm arm poise)
      float breath = sin(uAnimTime * 2.05);
      float idleShift = sin(uAnimTime * 1.0);
      transformed.y += breath * 0.008 * chestMask * idleAmt;
      transformed.x += idleShift * 0.010 * hipBand * idleAmt;
      transformed = mRotZ(transformed, spinePivot, -idleShift * 0.025 * torsoMask * idleAmt);
      transformed = mRotY(transformed, neckPivot, sin(uAnimTime * 0.75) * 0.07 * headMask * idleAmt);
      transformed = mRotX(transformed, shPivot, breath * 0.035 * armMask * idleAmt);
      transformed = mRotZ(transformed, shPivot, sideN * (0.025 + 0.018 * breath) * armMask * idleAmt);

      // 1. Grounded stride cycle (clamped hip/knee angles, natural torso counter-twist, coherent arm swing)
      float legSwing = sin(uWalkCycle) * sideN;
      float legLift = cos(uWalkCycle) * sideN;
      float kneeFlex = (0.05 + 0.20 * max(0.0, legLift)) * uWalkAmp * kneeMask;
      transformed = mRotX(transformed, kneePivot, kneeFlex);
      transformed = mRotX(transformed, hipPivot, -legSwing * 0.26 * uWalkAmp * legMask);

      transformed.x += cos(uWalkCycle) * 0.014 * uWalkAmp * hipBand;
      transformed = mRotZ(transformed, spinePivot, -sin(uWalkCycle) * 0.035 * uWalkAmp * hipBand);
      transformed = mRotY(transformed, chestPivot, -sin(uWalkCycle) * 0.095 * uWalkAmp * chestMask);
      transformed = mRotX(transformed, spinePivot, 0.055 * uWalkAmp * torsoMask);
      transformed = mRotY(transformed, neckPivot, sin(uWalkCycle) * 0.045 * uWalkAmp * headMask);
      transformed.y += (0.5 - 0.5 * cos(uWalkCycle * 2.0)) * 0.014 * uWalkAmp * smoothstep(0.22, 0.46, yN);

      // Rigid arm + weapon swing from shoulder (no bending along weapon shaft)
      float armLag = sin(uWalkCycle - 0.28) * sideN;
      transformed = mRotX(transformed, shPivot, armLag * 0.22 * uWalkAmp * armMask);
      transformed = mRotZ(transformed, shPivot, sideN * 0.04 * uWalkAmp * armMask);

      // 2. Style weights: 0 = diagonal cleave, 1 = 360 spin-slash, 2 = overhead slam/cross, 3 = wave cast
      float wSpin = smoothstep(0.5, 1.0, uAttackStyle) * (1.0 - smoothstep(1.0, 1.5, uAttackStyle));
      float wSlam = max(uSlamMode, smoothstep(1.5, 2.0, uAttackStyle) * (1.0 - smoothstep(2.0, 2.5, uAttackStyle)));
      float wCast = smoothstep(2.5, 3.0, uAttackStyle);
      float wCleave = max(0.0, 1.0 - wSpin - wSlam - wCast);

      float windCleave = wCleave * uWindupAmt;
      float windSpin = wSpin * uWindupAmt;
      float windSlam = wSlam * uWindupAmt;
      float windCast = wCast * uWindupAmt;

      float strikeCleave = wCleave * uStrikeAmt;
      float strikeSpin = wSpin * uStrikeAmt;
      float strikeSlam = wSlam * uStrikeAmt;
      float strikeCast = wCast * uStrikeAmt;

      ${
        isShaman
          ? `
      transformed.y -= 0.018 * uWindupAmt * crouchMask;
      transformed = mRotZ(transformed, shPivot, sideN * 0.20 * uWindupAmt * armMask);
      transformed = mRotX(transformed, shPivot, -0.44 * uWindupAmt * armMask);
      transformed = mRotX(transformed, spinePivot, -0.14 * uWindupAmt * torsoMask);

      transformed = mRotX(transformed, shPivot, -0.48 * uStrikeAmt * armMask);
      transformed = mRotX(transformed, spinePivot, 0.18 * uStrikeAmt * torsoMask);
      `
          : `
      // Active arm mask uses sharp side selection so weapon arm moves cleanly without dragging opposite shoulder
      float activeArmSide = smoothstep(-0.08, 0.08, sideN * uSwingSide);
      float swingArmMask = armMask * (0.18 + 0.82 * activeArmSide);

      // --- WINDUP / ANTICIPATION (disciplined shoulder + torso coil, zero vertex shear on weapon) ---
      transformed.y -= (0.016 * windCleave + 0.024 * windSpin + 0.030 * windSlam + 0.014 * windCast) * crouchMask;
      transformed = mRotX(transformed, kneePivot, (0.10 * windCleave + 0.14 * windSpin + 0.18 * windSlam + 0.08 * windCast) * kneeMask);

      // Diagonal cleave anticipation
      transformed = mRotZ(transformed, shPivot, sideN * 0.34 * windCleave * swingArmMask);
      transformed = mRotX(transformed, shPivot, -0.36 * windCleave * swingArmMask);
      transformed = mRotY(transformed, spinePivot, -0.34 * uSwingSide * windCleave * torsoMask);
      transformed = mRotX(transformed, spinePivot, -0.10 * windCleave * torsoMask);

      // Spin-slash windup (compact coil, balanced arms)
      transformed = mRotY(transformed, spinePivot, -0.46 * uSwingSide * windSpin * torsoMask);
      transformed = mRotZ(transformed, shPivot, sideN * 0.42 * windSpin * armMask);
      transformed = mRotX(transformed, shPivot, -0.16 * windSpin * armMask);

      // Overhead slam / 4-way cross windup (both arms lift rigidly together)
      transformed = mRotZ(transformed, shPivot, sideN * 0.24 * windSlam * armMask);
      transformed = mRotX(transformed, shPivot, -0.74 * windSlam * armMask);
      transformed = mRotX(transformed, spinePivot, -0.18 * windSlam * torsoMask);

      // Wave cast windup
      transformed = mRotY(transformed, spinePivot, -0.26 * windCast * torsoMask);
      transformed = mRotZ(transformed, shPivot, sideN * 0.28 * windCast * swingArmMask);
      transformed = mRotX(transformed, shPivot, -0.46 * windCast * swingArmMask);

      // --- STRIKE / FOLLOW-THROUGH (clean rotational arc, zero stretching) ---
      transformed.y -= (0.018 * strikeCleave + 0.022 * strikeSpin + 0.036 * strikeSlam + 0.014 * strikeCast) * crouchMask;
      transformed = mRotX(transformed, kneePivot, (0.12 * strikeCleave + 0.14 * strikeSpin + 0.22 * strikeSlam + 0.08 * strikeCast) * kneeMask);

      // Diagonal cleave strike
      transformed = mRotZ(transformed, shPivot, -sideN * 0.22 * strikeCleave * swingArmMask);
      transformed = mRotX(transformed, shPivot, 0.56 * strikeCleave * swingArmMask);
      transformed = mRotY(transformed, spinePivot, 0.42 * uSwingSide * strikeCleave * torsoMask);
      transformed = mRotX(transformed, spinePivot, ${isColossus ? '0.20' : '0.16'} * strikeCleave * torsoMask);

      // Spin-slash strike (horizontal sweep driven smoothly by spine & pivot rotation)
      transformed = mRotY(transformed, spinePivot, 0.48 * uSwingSide * strikeSpin * torsoMask);
      transformed = mRotZ(transformed, shPivot, sideN * 0.48 * strikeSpin * armMask);
      transformed = mRotX(transformed, spinePivot, 0.12 * strikeSpin * torsoMask);

      // Overhead slam / 4-way cross strike
      transformed = mRotZ(transformed, shPivot, -sideN * 0.14 * strikeSlam * armMask);
      transformed = mRotX(transformed, shPivot, 0.62 * strikeSlam * armMask);
      transformed = mRotX(transformed, spinePivot, 0.26 * strikeSlam * torsoMask);

      // Wave cast strike
      transformed = mRotY(transformed, spinePivot, 0.30 * strikeCast * torsoMask);
      transformed = mRotX(transformed, shPivot, 0.48 * strikeCast * swingArmMask);
      transformed = mRotX(transformed, spinePivot, 0.16 * strikeCast * torsoMask);
      `
      }

      // 4. Hit recoil
      transformed = mRotX(transformed, chestPivot, -0.12 * uHitRecoil * torsoMask);
      `;
    }
  }
}

function buildFragmentTintSnippet(stats: MonsterTierStats): string | null {
  const hasDesat = typeof stats.colorDesaturate === 'number' && stats.colorDesaturate > 0.001;
  const hasBright = typeof stats.colorBrightness === 'number' && Math.abs(stats.colorBrightness - 1) > 0.001;
  const hasTint = typeof stats.colorTintHex === 'number';
  if (!hasDesat && !hasBright && !hasTint) return null;
  const desat = Math.max(0, Math.min(1, stats.colorDesaturate ?? 0)).toFixed(3);
  const bright = Math.max(0.02, Math.min(3, stats.colorBrightness ?? 1)).toFixed(3);
  const tint = hasTint ? new THREE.Color(stats.colorTintHex) : new THREE.Color(0xffffff);
  return `#include <map_fragment>
  {
    float _mtLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(_mtLuma), ${desat});
    diffuseColor.rgb *= vec3(${tint.r.toFixed(3)}, ${tint.g.toFixed(3)}, ${tint.b.toFixed(3)}) * ${bright};
  }`;
}

function attachMonsterTintShader(mat: THREE.Material, stats: MonsterTierStats): void {
  const fragPatch = buildFragmentTintSnippet(stats);
  if (!fragPatch) return;
  const tintKey = `tint_${stats.kind}_${stats.colorTintHex ?? 0}_${stats.colorDesaturate ?? 0}_${stats.colorBrightness ?? 1}`;
  mat.customProgramCacheKey = () => tintKey;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', fragPatch);
  };
  mat.needsUpdate = true;
}

const SNOW_FRAGMENT_PATCH = `
  {
    float _iceLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    float _iceLift = smoothstep(0.04, 0.80, _iceLum);
    float _veinA = sin(vIceLocalPos.x * 26.0 + vIceLocalPos.y * 19.0 + sin(vIceLocalPos.z * 21.0) * 1.4);
    float _veinB = cos(vIceLocalPos.y * 31.0 - vIceLocalPos.z * 23.0 + sin(vIceLocalPos.x * 18.0) * 1.3);
    float _crystalVein = pow(max(0.0, 1.0 - abs(_veinA * 0.55 + _veinB * 0.45)), 4.5);
    vec3 _iceDeepCore = vec3(0.16, 0.46, 0.78);
    vec3 _iceMidBody = vec3(0.56, 0.86, 0.99);
    vec3 _iceFrostCrest = vec3(0.91, 0.98, 1.00);
    vec3 _crystalCol = mix(_iceDeepCore, _iceMidBody, smoothstep(0.0, 0.58, _iceLift));
    _crystalCol = mix(_crystalCol, _iceFrostCrest, smoothstep(0.52, 1.0, _iceLift));
    _crystalCol = mix(_crystalCol, vec3(0.84, 0.97, 1.0), _crystalVein * 0.48);
    diffuseColor.rgb = mix(diffuseColor.rgb, _crystalCol, 0.92);
  }`;

const ICE_SPIRIT_FRAGMENT_PATCH = `
  {
    float _iceLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    float _iceLift = smoothstep(0.04, 0.82, _iceLum);
    float _veinA = sin(vIceLocalPos.x * 22.0 + vIceLocalPos.y * 24.0 + cos(vIceLocalPos.z * 19.0) * 1.6);
    float _crystalVein = pow(max(0.0, 1.0 - abs(_veinA)), 4.0);
    vec3 _iceDeep = vec3(0.10, 0.42, 0.84);
    vec3 _iceMid = vec3(0.46, 0.86, 1.00);
    vec3 _iceCrest = vec3(0.92, 0.99, 1.00);
    vec3 _iceCol = mix(_iceDeep, _iceMid, smoothstep(0.0, 0.55, _iceLift));
    _iceCol = mix(_iceCol, _iceCrest, smoothstep(0.50, 1.0, _iceLift));
    _iceCol = mix(_iceCol, vec3(0.76, 0.97, 1.0), _crystalVein * 0.52);
    diffuseColor.rgb = mix(diffuseColor.rgb, _iceCol, 0.95);
  }`;

const ICE_FRESNEL_EMISSIVE_PATCH = `
  {
    vec3 _vN = normalize(vNormal);
    vec3 _vV = normalize(vViewPosition);
    float _iceRim = pow(clamp(1.0 - max(dot(_vN, _vV), 0.0), 0.0, 1.0), 2.35);
    float _facet = pow(max(0.0, sin(vIceLocalPos.y * 28.0 + vIceLocalPos.x * 18.0)), 6.0) * 0.25;
    vec3 _rimTint = mix(vec3(0.10, 0.46, 0.86), vec3(0.68, 0.95, 1.00), _iceRim);
    totalEmissiveRadiance += _rimTint * (0.18 + _iceRim * 0.72 + _facet);
  }`;

function applySnowVariantPbrProps(mat: THREE.MeshStandardMaterial, isIceSpirit = false): void {
  if (isIceSpirit) {
    mat.color.setHex(0xd4f4ff);
    mat.roughness = 0.16;
    mat.metalness = 0.28;
    mat.emissive.setHex(0x0b6fb4);
    mat.emissiveIntensity = 0.42;
    mat.emissiveMap = null;
    return;
  }
  mat.color.setHex(0xdcf5ff);
  mat.roughness = Math.min(typeof mat.roughness === 'number' ? mat.roughness : 0.22, 0.20);
  mat.metalness = Math.max(typeof mat.metalness === 'number' ? mat.metalness : 0.20, 0.22);
  mat.emissive.setHex(0x13598c);
  mat.emissiveIntensity = 0.26;
  mat.emissiveMap = null;
}

function attachSnowShaderOnly(mat: THREE.MeshStandardMaterial, isIceSpirit = false): void {
  applySnowVariantPbrProps(mat, isIceSpirit);
  mat.customProgramCacheKey = () => (isIceSpirit ? 'monster_ice_spirit_skinned_v2' : 'monster_crystal_ice_skinned_v2');
  mat.onBeforeCompile = (shader) => {
    const fragPatch = isIceSpirit ? ICE_SPIRIT_FRAGMENT_PATCH : SNOW_FRAGMENT_PATCH;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vIceLocalPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIceLocalPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vIceLocalPos;')
      .replace('#include <map_fragment>', `#include <map_fragment>\n${fragPatch}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n${ICE_FRESNEL_EMISSIVE_PATCH}`,
      );
  };
  mat.needsUpdate = true;
}

function attachMonsterAnimShader(
  mat: THREE.Material,
  archetype: MonsterArchetype,
  uniforms: MonsterAnimUniforms,
  cachePrefix: string,
  tintStats?: MonsterTierStats,
  snowVariant = false,
  isIceSpirit = false,
): void {
  const patch = buildArchetypeVertexSnippet(archetype);
  const fragPatch = tintStats && !snowVariant && !isIceSpirit ? buildFragmentTintSnippet(tintStats) : null;
  const iceSuffix = isIceSpirit ? '_ice_spirit_v2' : snowVariant ? '_crystal_ice_v2' : '';
  mat.customProgramCacheKey = () =>
    `${cachePrefix}_${archetype}${iceSuffix}${fragPatch && tintStats ? `_t_${tintStats.kind}` : ''}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAnimTime = uniforms.uAnimTime;
    shader.uniforms.uWalkCycle = uniforms.uWalkCycle;
    shader.uniforms.uWalkAmp = uniforms.uWalkAmp;
    shader.uniforms.uWindupAmt = uniforms.uWindupAmt;
    shader.uniforms.uStrikeAmt = uniforms.uStrikeAmt;
    shader.uniforms.uSlamMode = uniforms.uSlamMode;
    shader.uniforms.uSwingSide = uniforms.uSwingSide;
    shader.uniforms.uHitRecoil = uniforms.uHitRecoil;
    shader.uniforms.uAttackStyle = uniforms.uAttackStyle;
    shader.uniforms.uHalfW = uniforms.uHalfW;
    shader.uniforms.uHalfD = uniforms.uHalfD;

    const addIceVarying = (snowVariant || isIceSpirit) && !(mat instanceof THREE.MeshDepthMaterial);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${addIceVarying ? 'varying vec3 vIceLocalPos;\n' : ''}${GLSL_COMMON_HELPERS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n{\n${patch}\n}${addIceVarying ? '\nvIceLocalPos = position;' : ''}`);
    if (addIceVarying) {
      const iceFrag = isIceSpirit ? ICE_SPIRIT_FRAGMENT_PATCH : SNOW_FRAGMENT_PATCH;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vIceLocalPos;')
        .replace('#include <map_fragment>', `#include <map_fragment>\n${iceFrag}`)
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>\n${ICE_FRESNEL_EMISSIVE_PATCH}`,
        );
    } else if (fragPatch) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', fragPatch);
    }
  };
}

/**
 * Instantiates a cached normalized GLB model:
 * - For SkinnedMesh or AnimationClip GLBs: clones skeleton & meshes via SkeletonUtils.clone
 * - For static GLBs: uses normalized subMeshes + smooth vertex-kinematics uniforms
 */
export function instantiateMonsterGlbModel(
  stats: MonsterTierStats,
  trackDisposable: <T extends { dispose: () => void }>(item: T) => T,
): InstantiatedMonsterModel | null {
  const asset = assetCache.get(stats.glbFile);
  if (!asset) return null;

  const isSnow = Boolean(stats.snowVariant);
  const isIceSpirit = stats.kind === 'lv90_ice_titan_boss';

  const root = new THREE.Group();
  root.name = `MonsterGlb_${stats.kind}`;
  // Strictly uniform scaling by targetHeight -> zero distortion / stretching
  root.scale.setScalar(stats.targetHeight);

  if ((asset.hasSkinnedMesh || asset.animations.length > 0) && asset.rawSceneTemplate) {
    const cloned = SkeletonUtils.clone(asset.rawSceneTemplate) as THREE.Group;
    const normPivot = new THREE.Group();
    normPivot.scale.setScalar(asset.normScale);
    cloned.position.copy(asset.normOffset);
    normPivot.add(cloned);
    root.add(normPivot);

    const meshes: THREE.Mesh[] = [];
    const materials: THREE.MeshStandardMaterial[] = [];
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = stats.isBoss;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
        meshes.push(mesh);
        if (Array.isArray(mesh.material)) {
          const nextMats = mesh.material.map((m) => {
            const clonedMat = trackDisposable((m as THREE.MeshStandardMaterial).clone());
            if (isSnow || isIceSpirit) {
              attachSnowShaderOnly(clonedMat, isIceSpirit);
            } else {
              attachMonsterTintShader(clonedMat, stats);
            }
            materials.push(clonedMat);
            return clonedMat;
          });
          mesh.material = nextMats;
        } else if (mesh.material) {
          const clonedMat = trackDisposable((mesh.material as THREE.MeshStandardMaterial).clone());
          if (isSnow || isIceSpirit) {
            attachSnowShaderOnly(clonedMat, isIceSpirit);
          } else {
            attachMonsterTintShader(clonedMat, stats);
          }
          mesh.material = clonedMat;
          materials.push(clonedMat);
        }
      }
    });

    const autoRig = asset.animations.length === 0 ? buildAutoRigFromScene(cloned) : null;
    return {
      root,
      meshes,
      materials,
      animUniforms: null,
      clips: asset.animations,
      isSkinnedOrAnimated: true,
      autoRig,
      aspectWidth: asset.aspectWidth,
      aspectDepth: asset.aspectDepth,
      centerYFraction: asset.centerYFraction,
    };
  }

  const animUniforms: MonsterAnimUniforms = {
    uAnimTime: { value: 0 },
    uWalkCycle: { value: 0 },
    uWalkAmp: { value: 0 },
    uWindupAmt: { value: 0 },
    uStrikeAmt: { value: 0 },
    uSlamMode: { value: 0 },
    uSwingSide: { value: 1 },
    uHitRecoil: { value: 0 },
    uAttackStyle: { value: 0 },
    uHalfW: { value: Math.max(0.15, asset.aspectWidth * 0.5) },
    uHalfD: { value: Math.max(0.15, asset.aspectDepth * 0.5) },
  };

  const depthMat = trackDisposable(
    new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      side: THREE.DoubleSide,
    }),
  );
  attachMonsterAnimShader(depthMat, stats.archetype, animUniforms, 'monster_depth_v4');

  const meshes: THREE.Mesh[] = [];
  const materials: THREE.MeshStandardMaterial[] = [];
  for (const sub of asset.subMeshes) {
    const mat = trackDisposable(sub.baseMaterial.clone());
    if (isSnow || isIceSpirit) applySnowVariantPbrProps(mat, isIceSpirit);
    attachMonsterAnimShader(mat, stats.archetype, animUniforms, 'monster_anim_v4', stats, isSnow, isIceSpirit);
    materials.push(mat);

    const mesh = new THREE.Mesh(sub.geometry, mat);
    mesh.castShadow = stats.isBoss;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.customDepthMaterial = depthMat;
    meshes.push(mesh);
    root.add(mesh);
  }

  return {
    root,
    meshes,
    materials,
    animUniforms,
    clips: [],
    isSkinnedOrAnimated: false,
    aspectWidth: asset.aspectWidth,
    aspectDepth: asset.aspectDepth,
    centerYFraction: asset.centerYFraction,
  };
}

/**
 * Stylized procedural fallback sentinel geometry if a GLB fails temporarily.
 */
export function instantiateMonsterFallbackModel(
  stats: MonsterTierStats,
  trackDisposable: <T extends { dispose: () => void }>(item: T) => T,
): InstantiatedMonsterModel {
  const root = new THREE.Group();
  root.name = `MonsterFallback_${stats.kind}`;
  root.scale.setScalar(stats.targetHeight);

  const fallbackColor = new THREE.Color(
    stats.colorTintHex ?? (stats.isBoss ? 0x451a03 : 0x3f2e1d),
  );
  if (typeof stats.colorBrightness === 'number') {
    fallbackColor.multiplyScalar(Math.max(0.1, Math.min(2, stats.colorBrightness)));
  }
  const primaryMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: fallbackColor,
      roughness: 0.52,
      metalness: 0.36,
      emissive: new THREE.Color(0x110a02),
    }),
  );
  const armorMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: stats.isBoss ? 0xd97706 : 0xb45309,
      roughness: 0.34,
      metalness: 0.65,
      emissive: new THREE.Color(stats.accentHex),
      emissiveIntensity: 0.14,
    }),
  );
  const glowMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: stats.accentHex,
      emissive: new THREE.Color(stats.accentHex),
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
  );

  const meshes: THREE.Mesh[] = [];
  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.MeshStandardMaterial,
    x: number,
    y: number,
    z: number,
    rx = 0,
    rz = 0,
  ) => {
    trackDisposable(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, 0, rz);
    m.castShadow = stats.isBoss;
    meshes.push(m);
    root.add(m);
  };

  // Legs
  addPart(new THREE.CylinderGeometry(0.06, 0.075, 0.38, 8), primaryMat, -0.1, 0.19, 0);
  addPart(new THREE.CylinderGeometry(0.06, 0.075, 0.38, 8), primaryMat, 0.1, 0.19, 0);
  // Torso + chest core
  addPart(new THREE.BoxGeometry(0.32, 0.38, 0.2), armorMat, 0, 0.56, 0);
  addPart(new THREE.OctahedronGeometry(0.075, 0), glowMat, 0, 0.58, 0.1);
  // Shoulders & arms
  addPart(new THREE.BoxGeometry(0.14, 0.12, 0.18), armorMat, -0.22, 0.68, 0, 0, 0.2);
  addPart(new THREE.BoxGeometry(0.14, 0.12, 0.18), armorMat, 0.22, 0.68, 0, 0, -0.2);
  addPart(new THREE.CylinderGeometry(0.045, 0.05, 0.34, 8), primaryMat, -0.24, 0.48, 0.03, -0.15, 0.08);
  addPart(new THREE.CylinderGeometry(0.045, 0.05, 0.34, 8), primaryMat, 0.24, 0.48, 0.03, -0.15, -0.08);
  // Head / crown + visor
  addPart(new THREE.BoxGeometry(0.18, 0.2, 0.18), armorMat, 0, 0.85, 0);
  addPart(new THREE.BoxGeometry(0.14, 0.045, 0.04), glowMat, 0, 0.86, 0.09);
  if (stats.isBoss) {
    addPart(new THREE.ConeGeometry(0.06, 0.16, 6), glowMat, -0.08, 0.99, 0, 0, 0.25);
    addPart(new THREE.ConeGeometry(0.06, 0.16, 6), glowMat, 0.08, 0.99, 0, 0, -0.25);
  }

  return {
    root,
    meshes,
    materials: [primaryMat, armorMat, glowMat],
    animUniforms: null,
    clips: [],
    isSkinnedOrAnimated: false,
    isFallback: true,
    aspectWidth: 0.58,
    aspectDepth: 0.34,
    centerYFraction: 0.5,
  };
}

// =========================================================================
// 3D MONSTER MODEL PORTRAIT RENDERER (Single shared offscreen WebGLRenderer)
// =========================================================================

const portraitCache = new Map<MonsterKind, string>();
const portraitListeners = new Map<MonsterKind, Set<(url: string) => void>>();
const portraitQueued = new Set<MonsterKind>();
const portraitQueue: MonsterKind[] = [];
let portraitPumpScheduled = false;

let portraitRenderer: THREE.WebGLRenderer | null = null;
let portraitScene: THREE.Scene | null = null;
let portraitCamera: THREE.PerspectiveCamera | null = null;
let portraitRimLight: THREE.DirectionalLight | null = null;
let portraitFillLight: THREE.PointLight | null = null;

function ensurePortraitRig(): boolean {
  if (typeof document === 'undefined' || shouldUseLowMemoryAssetMode()) return false;
  if (portraitRenderer && portraitScene && portraitCamera) return true;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 160;
    portraitRenderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
      preserveDrawingBuffer: true,
    });
    portraitRenderer.setSize(160, 160, false);
    portraitRenderer.setPixelRatio(1);
    portraitRenderer.outputColorSpace = THREE.SRGBColorSpace;
    portraitRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    portraitRenderer.toneMappingExposure = 1.24;
    portraitRenderer.setClearColor(0x000000, 0);

    portraitScene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.35);
    const key = new THREE.DirectionalLight(0xfffbeb, 1.85);
    key.position.set(1.6, 2.4, 2.8);
    portraitRimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    portraitRimLight.position.set(-2.1, 1.6, -1.8);
    portraitFillLight = new THREE.PointLight(0xffffff, 1.2, 8);
    portraitFillLight.position.set(-0.9, 0.7, 2.0);
    portraitScene.add(hemi, key, portraitRimLight, portraitFillLight);

    portraitCamera = new THREE.PerspectiveCamera(34, 1, 0.05, 30);
    return true;
  } catch {
    portraitRenderer = null;
    portraitScene = null;
    portraitCamera = null;
    return false;
  }
}

function renderPortraitNow(kind: MonsterKind, asset: CachedMonsterGlbAsset): string | null {
  if (!ensurePortraitRig() || !portraitRenderer || !portraitScene || !portraitCamera) {
    return null;
  }

  const stats = MONSTER_TIER_STATS[kind];
  if (!stats) return null;

  const holder = new THREE.Group();
  holder.rotation.y = stats.yawOffset;

  const tempMats: THREE.Material[] = [];
  if ((asset.hasSkinnedMesh || asset.animations.length > 0) && asset.rawSceneTemplate) {
    const cloned = SkeletonUtils.clone(asset.rawSceneTemplate) as THREE.Group;
    const normPivot = new THREE.Group();
    normPivot.scale.setScalar(asset.normScale);
    cloned.position.copy(asset.normOffset);
    normPivot.add(cloned);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const m = (srcMat as THREE.MeshStandardMaterial).clone();
        m.emissive.lerp(new THREE.Color(stats.accentHex), stats.isBoss ? 0.14 : 0.06);
        m.emissiveIntensity = Math.max(m.emissiveIntensity, stats.isBoss ? 0.18 : 0.08);
        tempMats.push(m);
        mesh.material = m;
      }
    });
    holder.add(normPivot);
  } else {
    for (const sub of asset.subMeshes) {
      const m = sub.baseMaterial.clone();
      m.emissive.lerp(new THREE.Color(stats.accentHex), stats.isBoss ? 0.14 : 0.06);
      m.emissiveIntensity = Math.max(m.emissiveIntensity, stats.isBoss ? 0.18 : 0.08);
      tempMats.push(m);
      const mesh = new THREE.Mesh(sub.geometry, m);
      holder.add(mesh);
    }
  }

  portraitScene.add(holder);

  if (portraitRimLight) portraitRimLight.color.setHex(stats.accentHex);
  if (portraitFillLight) portraitFillLight.color.setHex(stats.accentHex);

  const isWide = asset.aspectDepth > 1.25 || asset.aspectWidth > 1.35;
  const focusY =
    stats.archetype.startsWith('quadruped') || stats.archetype === 'arachnid'
      ? 0.56
      : stats.archetype === 'worm_boss' || stats.archetype === 'serpent'
        ? 0.64
        : 0.68;

  const span = Math.max(0.68, Math.min(1.55, Math.max(asset.aspectWidth, asset.aspectDepth * 0.72, 0.92)));
  const dist = isWide ? span * 1.48 : span * 1.55;
  const az = 0.42;
  const el = 0.18;

  portraitCamera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    focusY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist,
  );
  portraitCamera.lookAt(0, focusY, 0);
  portraitCamera.updateProjectionMatrix();

  portraitRenderer.render(portraitScene, portraitCamera);
  const dataUrl = portraitRenderer.domElement.toDataURL('image/png');

  portraitScene.remove(holder);
  for (const m of tempMats) m.dispose();
  return dataUrl;
}

function flushPortraitQueue(): void {
  portraitPumpScheduled = false;
  while (portraitQueue.length > 0) {
    const kind = portraitQueue.shift()!;
    portraitQueued.delete(kind);
    if (portraitCache.has(kind)) continue;
    const stats = MONSTER_TIER_STATS[kind];
    if (!stats) continue;
    const asset = assetCache.get(stats.glbFile);
    if (!asset) continue;

    const url = renderPortraitNow(kind, asset);
    if (url) {
      portraitCache.set(kind, url);
      const listeners = portraitListeners.get(kind);
      if (listeners) {
        for (const cb of [...listeners]) {
          cb(url);
        }
        listeners.clear();
        portraitListeners.delete(kind);
      }
    }
  }
}

function schedulePortraitRender(kind: MonsterKind): void {
  if (portraitCache.has(kind) || portraitQueued.has(kind)) return;
  const stats = MONSTER_TIER_STATS[kind];
  if (!stats) return;
  portraitQueued.add(kind);
  portraitQueue.push(kind);

  const asset = assetCache.get(stats.glbFile);
  if (!asset) {
    void preloadMonsterGlbFile(stats.glbFile)
      .then(() => {
        if (!portraitPumpScheduled) {
          portraitPumpScheduled = true;
          queueMicrotask(flushPortraitQueue);
        }
      })
      .catch(() => {
        portraitQueued.delete(kind);
      });
    return;
  }

  if (!portraitPumpScheduled) {
    portraitPumpScheduled = true;
    queueMicrotask(flushPortraitQueue);
  }
}

export function getMonsterPortraitDataUrl(kind: MonsterKind): string | null {
  return portraitCache.get(kind) ?? null;
}

export function onMonsterPortraitReady(
  kind: MonsterKind,
  listener: (url: string) => void,
): () => void {
  if (shouldUseLowMemoryAssetMode()) {
    return () => {};
  }
  const existing = portraitCache.get(kind);
  if (existing) {
    listener(existing);
    return () => {};
  }
  let set = portraitListeners.get(kind);
  if (!set) {
    set = new Set();
    portraitListeners.set(kind, set);
  }
  set.add(listener);
  schedulePortraitRender(kind);
  return () => {
    set?.delete(listener);
  };
}

