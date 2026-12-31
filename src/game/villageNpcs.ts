import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getAssetFileName, reportAssetFailure } from '../config/assetManifest';
import {
  type AssetFetchMeta,
  fetchArrayBufferWithProgress,
  getKnownModelBytes,
  parseGlbArrayBuffer,
} from './assetDownloader';
import { createBannerNameplateTexture } from './nameplateRenderer';
import { NpcQuestBadge } from './npcQuestBadge';
import type { NpcQuestBadgeStatus } from './questEngine';
import {
  capObjectTexturesResolution,
  collectMaterialTextures,
  disposeUnusedGltfScene,
} from './performanceOptimizer';
import { shouldUseLowMemoryAssetMode } from './settings';
import type { ProceduralTexturePack } from './textures';

export type VillageNpcKind = 'shopkeeper' | 'skill_master' | 'village_chief';

interface CachedNpcPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

interface CachedNpcModel {
  parts: CachedNpcPart[];
}

interface VillageNpcSpec {
  kind: VillageNpcKind;
  url: string;
  label: string;
  title: string;
  subtitle: string;
  interactive: boolean;
  borderHex: string;
  subtitleColor: string;
  orbHex: number | null;
}

const NPC_SPECS: Record<VillageNpcKind, VillageNpcSpec> = {
  shopkeeper: {
    kind: 'shopkeeper',
    url: '/models/npc2-v1.glb',
    label: 'NPC ร้านขายของ (npc2-v1)',
    title: 'ร้านขายของจิปาถะ',
    subtitle: 'กด [E] หรือแตะเพื่อซื้อขาย',
    interactive: true,
    borderHex: '#38bdf8',
    subtitleColor: '#7dd3fc',
    orbHex: 0x38bdf8,
  },
  skill_master: {
    kind: 'skill_master',
    url: '/models/npc3-v1.glb',
    label: 'NPC มาสเตอร์สกิล (npc3-v1)',
    title: 'มาสเตอร์สกิล',
    subtitle: 'กด [E] หรือแตะเพื่อเรียนสกิล',
    interactive: true,
    borderHex: '#c084fc',
    subtitleColor: '#e9d5ff',
    orbHex: 0xc084fc,
  },
  village_chief: {
    kind: 'village_chief',
    url: '/models/npc4-v1.glb',
    label: 'NPC หัวหน้าหมู่บ้าน (npc4-v1)',
    title: 'หัวหน้าหมู่บ้าน',
    subtitle: 'กด [E] หรือแตะเพื่อรับเควส',
    interactive: true,
    borderHex: '#f59e0b',
    subtitleColor: '#fde68a',
    orbHex: 0xf59e0b,
  },
};

const cachedNpcModels: Partial<Record<VillageNpcKind, CachedNpcModel>> = {};
let loadAllPromise: Promise<void> | null = null;
const readyListeners = new Set<() => void>();

export function onVillageNpcModelsReady(listener: () => void): () => void {
  if (
    cachedNpcModels.shopkeeper &&
    cachedNpcModels.skill_master &&
    cachedNpcModels.village_chief
  ) {
    listener();
    return () => {};
  }
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

export async function preloadVillageNpcModels(
  onProgress?: (pctFraction: number, label: string) => void,
  onBytes?: (url: string, loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<void> {
  const kinds: VillageNpcKind[] = ['shopkeeper', 'skill_master', 'village_chief'];
  if (kinds.every((k) => cachedNpcModels[k])) {
    for (const k of kinds) {
      const url = NPC_SPECS[k].url;
      const b = getKnownModelBytes(url);
      onBytes?.(url, b, b, { fromCache: true });
    }
    onProgress?.(1, 'โหลด NPC ประจำหมู่บ้านเรียบร้อย');
    return;
  }
  if (loadAllPromise) return loadAllPromise;

  const loader = new GLTFLoader();
  let completed = 0;

  const concurrency = shouldUseLowMemoryAssetMode() ? 1 : kinds.length;
  let cursor = 0;

  loadAllPromise = (async () => {
    const worker = async () => {
      while (cursor < kinds.length) {
        const kind = kinds[cursor++];
        const spec = NPC_SPECS[kind];
        try {
          const buffer = await fetchArrayBufferWithProgress(spec.url, (loaded, total, meta) => {
            onBytes?.(spec.url, loaded, total, meta);
          });
          const gltf = await parseGlbArrayBuffer(loader, buffer);
          if (shouldUseLowMemoryAssetMode()) {
            capObjectTexturesResolution(gltf.scene, 512, 256);
          }
          gltf.scene.updateMatrixWorld(true);
          const rawParts: CachedNpcPart[] = [];
          const totalBox = new THREE.Box3();
          gltf.scene.traverse((obj) => {
            if (!(obj as THREE.Mesh).isMesh) return;
            const mesh = obj as THREE.Mesh;
            const srcMat = (
              Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
            ) as THREE.MeshStandardMaterial;
            const mat = new THREE.MeshStandardMaterial({
              map: srcMat?.map ?? null,
              normalMap: srcMat?.normalMap ?? null,
              roughnessMap: srcMat?.roughnessMap ?? null,
              metalnessMap: srcMat?.metalnessMap ?? null,
              emissiveMap: srcMat?.emissiveMap ?? null,
              color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
              emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
              emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
              metalness: srcMat?.metalness ?? 0.22,
              roughness: srcMat?.roughness ?? 0.58,
              envMapIntensity: 0.95,
              side: THREE.DoubleSide,
            });
            if (mat.map) {
              mat.map.colorSpace = THREE.SRGBColorSpace;
              mat.map.anisotropy = 8;
              mat.map.needsUpdate = true;
            }
            const geo = mesh.geometry.clone();
            geo.applyMatrix4(mesh.matrixWorld);
            geo.computeBoundingBox();
            if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
              totalBox.union(geo.boundingBox);
            }
            rawParts.push({ geometry: geo, material: mat });
          });
          const retainedTextures = new Set<THREE.Texture>();
          if (rawParts.length > 0 && !totalBox.isEmpty()) {
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            totalBox.getSize(size);
            totalBox.getCenter(center);
            const scale = 1.86 / Math.max(0.2, size.y);
            const normMat = new THREE.Matrix4()
              .makeTranslation(-center.x * scale, -totalBox.min.y * scale, -center.z * scale)
              .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
            for (const part of rawParts) {
              part.geometry.applyMatrix4(normMat);
              part.geometry.computeBoundingBox();
              part.geometry.computeBoundingSphere();
              collectMaterialTextures(part.material, retainedTextures);
            }
            cachedNpcModels[kind] = { parts: rawParts };
          }
          disposeUnusedGltfScene(gltf.scene, retainedTextures);
        } catch (err) {
          const reason = err instanceof Error ? err.message : `ไม่สามารถโหลด ${spec.url} ได้`;
          reportAssetFailure({
            logicalPath: spec.url,
            fileName: getAssetFileName(spec.url),
            url: spec.url,
            category: 'model',
            reason,
          });
          console.warn(`Failed to load ${spec.url}:`, err);
        } finally {
          completed += 1;
          onProgress?.(completed / kinds.length, `กำลังโหลด ${spec.label}...`);
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, kinds.length) }, () => worker()));

    for (const cb of [...readyListeners]) {
      readyListeners.delete(cb);
      cb();
    }
  })().catch((err) => {
    loadAllPromise = null;
    console.warn('Village NPC preload error:', err);
  });

  return loadAllPromise;
}

export class VillageNpc {
  public readonly kind: VillageNpcKind;
  public readonly interactive: boolean;
  public readonly group = new THREE.Group();
  public readonly position = new THREE.Vector3();
  private readonly modelHolder = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly questBadge: NpcQuestBadge;
  private unsubReady: (() => void) | null = null;
  private npcMesh: THREE.Mesh | null = null;
  private elapsed: number;

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTexturePack,
    kind: VillageNpcKind,
    x: number,
    y: number,
    z: number,
    rotY = 0,
  ) {
    const spec = NPC_SPECS[kind];
    this.kind = kind;
    this.interactive = spec.interactive;
    this.elapsed = kind === 'shopkeeper' ? 0.5 : kind === 'skill_master' ? 1.7 : 3.1;

    this.position.set(x, y, z);
    this.group.position.copy(this.position);
    this.group.rotation.y = rotY;
    this.group.name = `VillageNpc_${kind}`;
    this.group.add(this.modelHolder);

    const shadowGeo = new THREE.PlaneGeometry(1.4, 1.4);
    shadowGeo.rotateX(-Math.PI * 0.5);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.y = 0.03;
    this.group.add(shadowMesh);
    this.disposables.push(shadowGeo, shadowMat);

    const npcBanner = createBannerNameplateTexture({
      text: spec.title,
      subtitle: spec.subtitle,
      variant: 'npc',
      accentHex: spec.subtitleColor,
    });
    const labelMat = new THREE.SpriteMaterial({
      map: npcBanner.texture,
      transparent: true,
      depthWrite: false,
    });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.position.set(0, 2.4, 0);
    labelSprite.scale.set(npcBanner.worldWidth * 0.72, npcBanner.worldHeight * 0.72, 1);
    this.group.add(labelSprite);
    this.disposables.push({ dispose: npcBanner.dispose }, labelMat);

    if (spec.orbHex !== null) {
      const orbGeo = new THREE.SphereGeometry(0.11, 10, 8);
      const orbMat = new THREE.MeshBasicMaterial({
        color: spec.orbHex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const orbMesh = new THREE.Mesh(orbGeo, orbMat);
      orbMesh.position.set(0, 2.02, 0);
      this.group.add(orbMesh);
      this.disposables.push(orbGeo, orbMat);
    }

    this.questBadge = new NpcQuestBadge(this.group, 2.98);
    scene.add(this.group);

    const cached = cachedNpcModels[kind];
    if (cached) {
      this.attachGlbMesh(cached);
    } else {
      void preloadVillageNpcModels();
      this.unsubReady = onVillageNpcModelsReady(() => {
        const loaded = cachedNpcModels[this.kind];
        if (loaded) this.attachGlbMesh(loaded);
      });
    }
  }

  private attachGlbMesh(asset: CachedNpcModel): void {
    if (this.npcMesh) return;
    for (const part of asset.parts) {
      const mat = part.material.clone();
      const mesh = new THREE.Mesh(part.geometry, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      if (!this.npcMesh) this.npcMesh = mesh;
      this.modelHolder.add(mesh);
      this.disposables.push(mat);
    }
  }

  public setQuestBadgeStatus(status: NpcQuestBadgeStatus): void {
    this.questBadge.setStatus(status);
  }

  public update(dt: number): void {
    this.elapsed += dt;
    const breathe = 1 + Math.sin(this.elapsed * 2.1) * 0.008;
    this.modelHolder.scale.setScalar(breathe);
    this.modelHolder.rotation.y = Math.sin(this.elapsed * 0.8) * 0.055;
    this.questBadge.updateBob(this.elapsed);
  }

  public dispose(): void {
    this.unsubReady?.();
    this.unsubReady = null;
    this.questBadge.dispose();
    this.group.removeFromParent();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
