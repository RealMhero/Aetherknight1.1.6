import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { reportAssetFailure } from '../config/assetManifest';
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

interface CachedNpcSubMesh {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

interface CachedNpcPart {
  parts: CachedNpcSubMesh[];
}

let cachedNpcPart: CachedNpcPart | null = null;
let loadNpcPromise: Promise<CachedNpcPart | null> | null = null;
const npcReadyListeners = new Set<() => void>();

export function getCachedBlacksmithNpcAsset(): CachedNpcPart | null {
  return cachedNpcPart;
}

export function onBlacksmithNpcModelReady(listener: () => void): () => void {
  if (cachedNpcPart) {
    listener();
    return () => {};
  }
  npcReadyListeners.add(listener);
  return () => {
    npcReadyListeners.delete(listener);
  };
}

export async function preloadBlacksmithNpcModel(
  onProgress?: (pctFraction: number, label: string) => void,
  onBytes?: (url: string, loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<CachedNpcPart | null> {
  if (cachedNpcPart) {
    const known = getKnownModelBytes('/models/npc1-v1.glb');
    onBytes?.('/models/npc1-v1.glb', known, known, { fromCache: true });
    onProgress?.(1, 'โหลดช่างตีเหล็กประจำหมู่บ้านเรียบร้อย');
    return cachedNpcPart;
  }
  if (loadNpcPromise) return loadNpcPromise;

  const loader = new GLTFLoader();
  loadNpcPromise = (async () => {
    const buffer = await fetchArrayBufferWithProgress('/models/npc1-v1.glb', (loaded, total, meta) => {
      onBytes?.('/models/npc1-v1.glb', loaded, total, meta);
    });
    const gltf = await parseGlbArrayBuffer(loader, buffer);
    if (shouldUseLowMemoryAssetMode()) {
      capObjectTexturesResolution(gltf.scene, 512, 256);
    }
    gltf.scene.updateMatrixWorld(true);
    const rawParts: CachedNpcSubMesh[] = [];
    const totalBox = new THREE.Box3();
    gltf.scene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const srcMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
      const mat = new THREE.MeshStandardMaterial({
        map: srcMat?.map ?? null,
        normalMap: srcMat?.normalMap ?? null,
        roughnessMap: srcMat?.roughnessMap ?? null,
        metalnessMap: srcMat?.metalnessMap ?? null,
        emissiveMap: srcMat?.emissiveMap ?? null,
        color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
        emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
        emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
        metalness: srcMat?.metalness ?? 0.25,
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

    if (rawParts.length > 0 && !totalBox.isEmpty()) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      totalBox.getSize(size);
      totalBox.getCenter(center);
      const scale = 1.88 / Math.max(0.2, size.y);
      const normMat = new THREE.Matrix4()
        .makeTranslation(-center.x * scale, -totalBox.min.y * scale, -center.z * scale)
        .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
      for (const p of rawParts) {
        p.geometry.applyMatrix4(normMat);
        p.geometry.computeBoundingBox();
        p.geometry.computeBoundingSphere();
      }
      cachedNpcPart = { parts: rawParts };
    }
    const retainedTextures = new Set<THREE.Texture>();
    for (const p of rawParts) {
      collectMaterialTextures(p.material, retainedTextures);
    }
    disposeUnusedGltfScene(gltf.scene, retainedTextures);
    onProgress?.(1, 'กำลังโหลดช่างตีเหล็กประจำหมู่บ้าน (npc1-v1)...');
    for (const cb of [...npcReadyListeners]) {
      npcReadyListeners.delete(cb);
      cb();
    }
    return cachedNpcPart;
  })().catch((err) => {
    loadNpcPromise = null;
    const reason = err instanceof Error ? err.message : 'ไม่สามารถโหลดโมเดลช่างตีเหล็กได้';
    reportAssetFailure({
      logicalPath: '/models/npc1-v1.glb',
      fileName: 'npc1-v1.glb',
      url: '/models/npc1-v1.glb',
      category: 'model',
      reason,
    });
    console.warn('Failed to load npc1-v1.glb:', err);
    return null;
  });

  return loadNpcPromise;
}

export class BlacksmithNpc {
  public readonly group = new THREE.Group();
  public readonly position = new THREE.Vector3();
  private readonly modelHolder = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly questBadge: NpcQuestBadge;
  private unsubReady: (() => void) | null = null;
  private npcMesh: THREE.Mesh | null = null;
  private elapsed = 0;

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTexturePack,
    x: number,
    y: number,
    z: number,
    rotY = 0.45,
  ) {
    this.position.set(x, y, z);
    this.group.position.copy(this.position);
    this.group.rotation.y = rotY;
    this.group.name = 'BlacksmithNpc';
    this.group.add(this.modelHolder);

    // Contact shadow disc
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

    // Floating Nameplate (3805.png auto-fit banner)
    const banner = createBannerNameplateTexture({
      text: 'ช่างตีเหล็ก',
      subtitle: 'สกัดหิน & ตีบวกอุปกรณ์ [E]',
      variant: 'npc',
      accentHex: '#fbbf24',
    });
    const labelMat = new THREE.SpriteMaterial({
      map: banner.texture,
      transparent: true,
      depthWrite: false,
    });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.position.set(0, 2.42, 0);
    labelSprite.scale.set(banner.worldWidth * 0.72, banner.worldHeight * 0.72, 1);
    this.group.add(labelSprite);
    this.disposables.push({ dispose: banner.dispose }, labelMat);

    // Warm forge lantern glow beside NPC
    const orbGeo = new THREE.SphereGeometry(0.11, 10, 8);
    const orbMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const orbMesh = new THREE.Mesh(orbGeo, orbMat);
    orbMesh.position.set(0, 2.02, 0);
    this.group.add(orbMesh);
    this.disposables.push(orbGeo, orbMat);

    this.questBadge = new NpcQuestBadge(this.group, 3.0);
    scene.add(this.group);

    if (cachedNpcPart) {
      this.attachGlbMesh(cachedNpcPart);
    } else {
      void preloadBlacksmithNpcModel();
      this.unsubReady = onBlacksmithNpcModelReady(() => {
        if (cachedNpcPart) this.attachGlbMesh(cachedNpcPart);
      });
    }
  }

  private attachGlbMesh(part: CachedNpcPart): void {
    if (this.npcMesh) return;
    for (const sub of part.parts) {
      const mat = sub.material.clone();
      const mesh = new THREE.Mesh(sub.geometry, mat);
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
    this.modelHolder.rotation.y = Math.sin(this.elapsed * 0.9) * 0.055;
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
