import {
  ALL_PRELOAD_IMAGE_PATHS,
  AUDIO_MANIFEST,
  getAssetCandidateUrls,
  getAssetFileName,
  preloadImageWithFallback,
} from '../config/assetManifest';
import {
  ALL_PRELOAD_MODEL_URLS,
  bytesToMb,
  fetchArrayBufferWithProgress,
  getKnownModelBytes,
  getModelDisplayLabel,
  markPatchFirstDownloadCompleted,
  PATCH_CACHE_NAME,
  PATCH_VERSION,
} from './assetDownloader';
import { shouldUseLowMemoryAssetMode } from './settings';

const FULL_PATCH_DONE_KEY = `aetherknight_full_patch_${PATCH_VERSION}_done`;
const FULL_PATCH_AUDIO_WARMED_KEY = `aetherknight_full_patch_${PATCH_VERSION}_audio`;
const FULL_PATCH_IMAGES_WARMED_KEY = `aetherknight_full_patch_${PATCH_VERSION}_images`;

const APPROX_AUDIO_BYTES = 280 * 1024;
const APPROX_IMAGE_BYTES = 180 * 1024;

export interface UniqueAudioPatchEntry {
  key: string;
  repoPath: string;
  label: string;
}

function getUniqueAudioEntries(): UniqueAudioPatchEntry[] {
  const seen = new Set<string>();
  const out: UniqueAudioPatchEntry[] = [];
  for (const [key, entry] of Object.entries(AUDIO_MANIFEST)) {
    const repoPath = entry.repoPath ?? key;
    if (seen.has(repoPath)) continue;
    seen.add(repoPath);
    out.push({
      key,
      repoPath,
      label: entry.label || key,
    });
  }
  return out;
}

function readLocalFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeLocalFlag(key: string): void {
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // Ignore storage restriction
  }
}

export function isFullPatchMarkedDone(): boolean {
  if (typeof window === 'undefined') return true;
  return readLocalFlag(FULL_PATCH_DONE_KEY);
}

export interface RemainingPatchPlan {
  missingModelUrls: string[];
  missingAudioEntries: UniqueAudioPatchEntry[];
  missingImagePaths: string[];
  missingCount: number;
  totalCount: number;
  missingBytes: number;
  missingMb: number;
  allCached: boolean;
}

function toAudioCacheKey(repoPath: string): string {
  return `/__patch_audio__/${encodeURIComponent(repoPath)}`;
}

async function getCachedPathSet(): Promise<Set<string> | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(PATCH_CACHE_NAME);
    const keys = await cache.keys();
    const paths = new Set<string>();
    for (const req of keys) {
      try {
        paths.add(new URL(req.url).pathname);
      } catch {
        paths.add(req.url);
      }
    }
    return paths;
  } catch {
    return null;
  }
}

export async function inspectRemainingPatchAssets(): Promise<RemainingPatchPlan> {
  const uniqueAudio = getUniqueAudioEntries();
  const uniqueImages = Array.from(new Set(ALL_PRELOAD_IMAGE_PATHS));
  const totalCount = ALL_PRELOAD_MODEL_URLS.length + uniqueAudio.length + uniqueImages.length;

  const cachedPaths = await getCachedPathSet();
  const audioWarmedFlag = readLocalFlag(FULL_PATCH_AUDIO_WARMED_KEY);
  const imagesWarmedFlag = readLocalFlag(FULL_PATCH_IMAGES_WARMED_KEY);

  // If Cache API is unavailable, rely on the versioned completion marker
  if (!cachedPaths) {
    if (isFullPatchMarkedDone()) {
      return {
        missingModelUrls: [],
        missingAudioEntries: [],
        missingImagePaths: [],
        missingCount: 0,
        totalCount,
        missingBytes: 0,
        missingMb: 0,
        allCached: true,
      };
    }
    const missingBytes =
      ALL_PRELOAD_MODEL_URLS.reduce((s, u) => s + getKnownModelBytes(u), 0) +
      uniqueAudio.length * APPROX_AUDIO_BYTES +
      uniqueImages.length * APPROX_IMAGE_BYTES;
    return {
      missingModelUrls: [...ALL_PRELOAD_MODEL_URLS],
      missingAudioEntries: audioWarmedFlag ? [] : uniqueAudio,
      missingImagePaths: imagesWarmedFlag ? [] : uniqueImages,
      missingCount:
        ALL_PRELOAD_MODEL_URLS.length +
        (audioWarmedFlag ? 0 : uniqueAudio.length) +
        (imagesWarmedFlag ? 0 : uniqueImages.length),
      totalCount,
      missingBytes,
      missingMb: bytesToMb(missingBytes),
      allCached: false,
    };
  }

  const missingModelUrls = ALL_PRELOAD_MODEL_URLS.filter((url) => !cachedPaths.has(url));
  const missingAudioEntries = audioWarmedFlag
    ? []
    : uniqueAudio.filter((entry) => !cachedPaths.has(toAudioCacheKey(entry.repoPath)));
  const missingImagePaths = imagesWarmedFlag ? [] : uniqueImages;

  const missingCount =
    missingModelUrls.length + missingAudioEntries.length + missingImagePaths.length;

  // If everything is actually cached now, mark done silently so future boots skip prompt
  if (missingCount === 0) {
    writeLocalFlag(FULL_PATCH_DONE_KEY);
    markPatchFirstDownloadCompleted();
  }

  const missingBytes =
    missingModelUrls.reduce((sum, u) => sum + getKnownModelBytes(u), 0) +
    missingAudioEntries.length * APPROX_AUDIO_BYTES +
    missingImagePaths.length * APPROX_IMAGE_BYTES;

  return {
    missingModelUrls,
    missingAudioEntries,
    missingImagePaths,
    missingCount,
    totalCount,
    missingBytes,
    missingMb: bytesToMb(missingBytes),
    allCached: missingCount === 0,
  };
}

export type BackgroundPatchStatus = 'idle' | 'downloading' | 'paused' | 'done' | 'error';

export interface BackgroundPatchSnapshot {
  status: BackgroundPatchStatus;
  pct: number;
  completedFiles: number;
  totalFiles: number;
  loadedMb: number;
  totalMb: number;
  speedMbps: number;
  activeLabel: string;
  failedCount: number;
  category: 'model' | 'audio' | 'image' | 'done';
}

function yieldForFrame(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function warmAudioEntry(entry: UniqueAudioPatchEntry): Promise<boolean> {
  const candidates = getAssetCandidateUrls(entry.key);
  let ok = false;
  for (const url of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14_000);
      try {
        const res = await fetch(url, {
          mode: 'cors',
          cache: 'default',
          signal: controller.signal,
        });
        if (res.ok) {
          // Consume stream lightly and discard buffer immediately to keep RAM low
          const buf = await res.arrayBuffer();
          ok = buf.byteLength > 0;
          if (ok) break;
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Try next CDN candidate
    }
  }
  if (ok && typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await window.caches.open(PATCH_CACHE_NAME);
      // Store lightweight marker so we don't duplicate audio RAM/quota across cache buckets
      await cache.put(
        toAudioCacheKey(entry.repoPath),
        new Response('1', {
          status: 200,
          headers: {
            'Content-Type': 'text/plain',
            'X-Patch-Version': PATCH_VERSION,
          },
        }),
      );
    } catch {
      // Ignore cache quota error
    }
  }
  return ok;
}

export interface RunBackgroundPatchOptions {
  plan: RemainingPatchPlan;
  shouldCancel: () => boolean;
  onProgress: (snapshot: BackgroundPatchSnapshot) => void;
}

export async function runBackgroundPatchDownload(
  options: RunBackgroundPatchOptions,
): Promise<BackgroundPatchSnapshot> {
  const { plan, shouldCancel, onProgress } = options;
  const lowMem = shouldUseLowMemoryAssetMode();
  const gapMs = lowMem ? 120 : 40;

  const totalFiles = Math.max(1, plan.missingCount);
  const totalBytes = Math.max(1, plan.missingBytes);

  let completedFiles = 0;
  let completedBytes = 0;
  let activeLoadedBytes = 0;
  let failedCount = 0;
  let lastEmitAt = 0;
  let activeLabel = 'กำลังเตรียมทรัพยากร...';
  let activeCategory: 'model' | 'audio' | 'image' | 'done' = 'model';

  const speedSamples: Array<{ t: number; bytes: number }> = [];
  const recordSpeed = (bytes: number) => {
    const now = performance.now();
    speedSamples.push({ t: now, bytes });
    const cutoff = now - 2000;
    while (speedSamples.length > 2 && speedSamples[0].t < cutoff) {
      speedSamples.shift();
    }
  };

  const computeSpeed = (): number => {
    if (speedSamples.length < 2) return 0;
    const first = speedSamples[0];
    const last = speedSamples[speedSamples.length - 1];
    const dt = (last.t - first.t) / 1000;
    if (dt < 0.1) return 0;
    return bytesToMb(Math.max(0, last.bytes - first.bytes)) / dt;
  };

  const emit = (status: BackgroundPatchStatus, force = false) => {
    const now = performance.now();
    if (!force && now - lastEmitAt < 110) return;
    lastEmitAt = now;
    const loadedBytes = Math.min(totalBytes, completedBytes + activeLoadedBytes);
    const pct =
      status === 'done'
        ? 100
        : Math.min(99, Math.max(0, Math.round((loadedBytes / totalBytes) * 100)));
    onProgress({
      status,
      pct,
      completedFiles,
      totalFiles,
      loadedMb: bytesToMb(loadedBytes),
      totalMb: bytesToMb(totalBytes),
      speedMbps: computeSpeed(),
      activeLabel,
      failedCount,
      category: activeCategory,
    });
  };

  emit('downloading', true);

  // 1) Download missing 3D GLB models directly into PATCH_CACHE_NAME and immediately drop RAM buffers
  for (const modelUrl of plan.missingModelUrls) {
    if (shouldCancel()) {
      const snap: BackgroundPatchSnapshot = {
        status: 'paused',
        pct: Math.min(99, Math.round((completedBytes / totalBytes) * 100)),
        completedFiles,
        totalFiles,
        loadedMb: bytesToMb(completedBytes),
        totalMb: bytesToMb(totalBytes),
        speedMbps: 0,
        activeLabel: 'หยุดโหลดชั่วคราว',
        failedCount,
        category: 'model',
      };
      onProgress(snap);
      return snap;
    }

    const estBytes = getKnownModelBytes(modelUrl);
    activeCategory = 'model';
    activeLabel = getModelDisplayLabel(modelUrl);
    activeLoadedBytes = 0;
    emit('downloading', true);

    try {
      await fetchArrayBufferWithProgress(modelUrl, (loaded, _total, meta) => {
        if (!meta?.fromCache) {
          activeLoadedBytes = Math.min(estBytes, loaded);
          recordSpeed(completedBytes + activeLoadedBytes);
          emit('downloading');
        }
      });
    } catch {
      failedCount += 1;
    } finally {
      completedBytes += estBytes;
      activeLoadedBytes = 0;
      completedFiles += 1;
      recordSpeed(completedBytes);
      emit('downloading', true);
    }

    await yieldForFrame(gapMs);
  }

  // 2) Warm unique audio SFX/BGM files into browser cache (skip duplicate repoPaths)
  let audioFailed = 0;
  for (const entry of plan.missingAudioEntries) {
    if (shouldCancel()) {
      const snap: BackgroundPatchSnapshot = {
        status: 'paused',
        pct: Math.min(99, Math.round((completedBytes / totalBytes) * 100)),
        completedFiles,
        totalFiles,
        loadedMb: bytesToMb(completedBytes),
        totalMb: bytesToMb(totalBytes),
        speedMbps: 0,
        activeLabel: 'หยุดโหลดชั่วคราว',
        failedCount,
        category: 'audio',
      };
      onProgress(snap);
      return snap;
    }

    activeCategory = 'audio';
    activeLabel = `เสียง: ${entry.label}`;
    emit('downloading');

    const ok = await warmAudioEntry(entry);
    if (!ok) {
      audioFailed += 1;
      failedCount += 1;
    }
    completedBytes += APPROX_AUDIO_BYTES;
    completedFiles += 1;
    recordSpeed(completedBytes);
    emit('downloading');

    await yieldForFrame(gapMs);
  }

  if (plan.missingAudioEntries.length > 0 && audioFailed <= 2) {
    writeLocalFlag(FULL_PATCH_AUDIO_WARMED_KEY);
  }

  // 3) Warm UI images without forcing GPU decode (keeps mobile RAM flat)
  let imgFailed = 0;
  for (const imgPath of plan.missingImagePaths) {
    if (shouldCancel()) {
      const snap: BackgroundPatchSnapshot = {
        status: 'paused',
        pct: Math.min(99, Math.round((completedBytes / totalBytes) * 100)),
        completedFiles,
        totalFiles,
        loadedMb: bytesToMb(completedBytes),
        totalMb: bytesToMb(totalBytes),
        speedMbps: 0,
        activeLabel: 'หยุดโหลดชั่วคราว',
        failedCount,
        category: 'image',
      };
      onProgress(snap);
      return snap;
    }

    activeCategory = 'image';
    activeLabel = `ภาพ UI: ${getAssetFileName(imgPath)}`;
    emit('downloading');

    const res = await preloadImageWithFallback(imgPath, {
      skipDecode: true,
      timeoutMs: 8000,
    });
    if (!res.ok) {
      imgFailed += 1;
      failedCount += 1;
    }
    completedBytes += APPROX_IMAGE_BYTES;
    completedFiles += 1;
    recordSpeed(completedBytes);
    emit('downloading');

    await yieldForFrame(lowMem ? 55 : 20);
  }

  if (plan.missingImagePaths.length > 0 && imgFailed <= Math.max(2, Math.floor(plan.missingImagePaths.length * 0.08))) {
    writeLocalFlag(FULL_PATCH_IMAGES_WARMED_KEY);
  }

  const allModelsOk = failedCount === 0 || failedCount <= Math.max(1, Math.floor(totalFiles * 0.03));
  if (allModelsOk) {
    markPatchFirstDownloadCompleted();
    writeLocalFlag(FULL_PATCH_DONE_KEY);
    activeCategory = 'done';
    activeLabel = 'โหลดแพทครบแล้ว';
    const doneSnap: BackgroundPatchSnapshot = {
      status: 'done',
      pct: 100,
      completedFiles: totalFiles,
      totalFiles,
      loadedMb: bytesToMb(totalBytes),
      totalMb: bytesToMb(totalBytes),
      speedMbps: 0,
      activeLabel,
      failedCount,
      category: 'done',
    };
    onProgress(doneSnap);
    return doneSnap;
  }

  const errSnap: BackgroundPatchSnapshot = {
    status: 'error',
    pct: Math.min(99, Math.round((completedBytes / totalBytes) * 100)),
    completedFiles,
    totalFiles,
    loadedMb: bytesToMb(completedBytes),
    totalMb: bytesToMb(totalBytes),
    speedMbps: 0,
    activeLabel: `โหลดไม่สำเร็จ ${failedCount} ไฟล์`,
    failedCount,
    category: activeCategory,
  };
  onProgress(errSnap);
  return errSnap;
}
