import {
  getDirectSaveApiConfig,
  resolveSaveApiConfig,
  SAVE_API_PROXY_BASE,
} from '../config/saveApiConfig';
import { CHARACTER_SLOT_IDS, type CharacterSlotId } from '../game/mapData';

export interface RemoteAccountSaveBlob {
  version: 1;
  resetEpoch?: number;
  uid: string;
  activeSlotId: CharacterSlotId | null;
  slots: Partial<Record<CharacterSlotId, Record<string, unknown>>>;
  deletedSlotIds?: CharacterSlotId[];
  updatedAt: number;
}

export type SaveApiFallbackReason = 'quota' | 'offline' | 'error';

export class SaveApiRequestError extends Error {
  readonly reason: SaveApiFallbackReason;
  readonly status: number;

  constructor(message: string, reason: SaveApiFallbackReason, status = 0) {
    super(message);
    this.name = 'SaveApiRequestError';
    this.reason = reason;
    this.status = status;
  }
}

export interface SaveApiLoadResponse {
  configured: boolean;
  found: boolean;
  blob: RemoteAccountSaveBlob | null;
  updatedAt: number;
}

export interface SaveApiSaveResponse {
  configured: boolean;
  ok: boolean;
  updatedAt: number;
}

const cachedAccountBlobs = new Map<string, RemoteAccountSaveBlob>();
let preferSaveProxyFallback = false;
let sameOriginProxyAvailable: boolean | null = null;
let sameOriginProxyProbeInFlight: Promise<boolean> | null = null;

function canUseSameOriginProxy(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(SAVE_API_PROXY_BASE) &&
    sameOriginProxyAvailable !== false
  );
}

async function ensureSameOriginProxyAvailable(): Promise<boolean> {
  if (!canUseSameOriginProxy()) return false;
  if (sameOriginProxyAvailable === true) return true;
  if (sameOriginProxyProbeInFlight) return sameOriginProxyProbeInFlight;

  sameOriginProxyProbeInFlight = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? globalThis.setTimeout(() => controller.abort(), 3000) : null;
    try {
      const res = await fetch(`${SAVE_API_PROXY_BASE}/config`, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) {
        sameOriginProxyAvailable = false;
        return false;
      }
      const data = (await res.json().catch(() => null)) as { configured?: unknown } | null;
      const available = Boolean(data && typeof data.configured === 'boolean' && data.configured);
      sameOriginProxyAvailable = available;
      return available;
    } catch {
      sameOriginProxyAvailable = false;
      return false;
    } finally {
      if (timer !== null) globalThis.clearTimeout(timer);
      sameOriginProxyProbeInFlight = null;
    }
  })();

  return sameOriginProxyProbeInFlight;
}

function isValidSlotId(val: unknown): val is CharacterSlotId {
  return typeof val === 'string' && (CHARACTER_SLOT_IDS as readonly string[]).includes(val);
}

function toEpochMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return Math.round(val);
  }
  if (typeof val === 'string' && val.trim()) {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  }
  return 0;
}

function unwrapRemoteSaveBlob(
  uid: string,
  payload: unknown,
): { found: boolean; blob: RemoteAccountSaveBlob | null; updatedAt: number } {
  if (!payload || typeof payload !== 'object') {
    return { found: false, blob: null, updatedAt: 0 };
  }
  const root = payload as Record<string, unknown>;
  if (root.found === false) {
    return { found: false, blob: null, updatedAt: 0 };
  }

  let candidate: unknown =
    'data' in root
      ? root.data
      : 'save' in root
        ? root.save
        : root;

  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed) {
      return { found: false, blob: null, updatedAt: 0 };
    }
    try {
      candidate = JSON.parse(trimmed) as unknown;
    } catch {
      return { found: false, blob: null, updatedAt: 0 };
    }
  }

  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { found: false, blob: null, updatedAt: 0 };
  }

  const obj = candidate as Record<string, unknown>;
  const rootUpdatedAt = toEpochMs(root.updatedAt);
  const innerUpdatedAt = toEpochMs(obj.updatedAt);
  const resolvedUpdatedAt = Math.max(rootUpdatedAt, innerUpdatedAt);

  // Format A: canonical multi-slot RemoteAccountSaveBlob { version, uid, activeSlotId, slots, updatedAt }
  if (obj.slots && typeof obj.slots === 'object' && !Array.isArray(obj.slots)) {
    const rawSlots = obj.slots as Record<string, unknown>;
    const normalizedSlots: Partial<Record<CharacterSlotId, Record<string, unknown>>> = {};
    for (const slotId of CHARACTER_SLOT_IDS) {
      const slotRaw = rawSlots[slotId];
      if (slotRaw && typeof slotRaw === 'object' && !Array.isArray(slotRaw)) {
        normalizedSlots[slotId] = { ...(slotRaw as Record<string, unknown>), userId: uid, slotId };
      }
    }
    const deletedSlotIds = Array.isArray(obj.deletedSlotIds)
      ? obj.deletedSlotIds.filter(isValidSlotId)
      : undefined;
    const activeSlotId = isValidSlotId(obj.activeSlotId) ? obj.activeSlotId : null;
    const resetEpoch =
      typeof obj.resetEpoch === 'number' && Number.isFinite(obj.resetEpoch)
        ? Math.max(0, Math.floor(obj.resetEpoch))
        : undefined;
    const blob: RemoteAccountSaveBlob = {
      version: 1,
      ...(resetEpoch !== undefined ? { resetEpoch } : {}),
      uid,
      activeSlotId,
      slots: normalizedSlots,
      ...(deletedSlotIds && deletedSlotIds.length > 0 ? { deletedSlotIds } : {}),
      updatedAt: resolvedUpdatedAt || Date.now(),
    };
    return {
      found:
        Object.keys(normalizedSlots).length > 0 ||
        Boolean(deletedSlotIds && deletedSlotIds.length > 0) ||
        resetEpoch !== undefined,
      blob,
      updatedAt: blob.updatedAt,
    };
  }

  // Format B: direct slot map { slot_1: {...}, slot_2: {...}, ... }
  const hasDirectSlotKeys = CHARACTER_SLOT_IDS.some(
    (slotId) => obj[slotId] && typeof obj[slotId] === 'object' && !Array.isArray(obj[slotId]),
  );
  if (hasDirectSlotKeys) {
    const normalizedSlots: Partial<Record<CharacterSlotId, Record<string, unknown>>> = {};
    for (const slotId of CHARACTER_SLOT_IDS) {
      const slotRaw = obj[slotId];
      if (slotRaw && typeof slotRaw === 'object' && !Array.isArray(slotRaw)) {
        normalizedSlots[slotId] = { ...(slotRaw as Record<string, unknown>), userId: uid, slotId };
      }
    }
    const activeSlotId = isValidSlotId(obj.activeSlotId) ? obj.activeSlotId : null;
    const blob: RemoteAccountSaveBlob = {
      version: 1,
      uid,
      activeSlotId,
      slots: normalizedSlots,
      updatedAt: resolvedUpdatedAt || Date.now(),
    };
    return {
      found: Object.keys(normalizedSlots).length > 0,
      blob,
      updatedAt: blob.updatedAt,
    };
  }

  // Format C: single-character save payload { displayName, characterClass, level, ... }
  if ('characterClass' in obj || 'level' in obj || 'displayName' in obj) {
    const targetSlot: CharacterSlotId = isValidSlotId(obj.slotId) ? obj.slotId : 'slot_1';
    const blob: RemoteAccountSaveBlob = {
      version: 1,
      uid,
      activeSlotId: targetSlot,
      slots: {
        [targetSlot]: { ...obj, userId: uid, slotId: targetSlot },
      },
      updatedAt: resolvedUpdatedAt || Date.now(),
    };
    return {
      found: true,
      blob,
      updatedAt: blob.updatedAt,
    };
  }

  return { found: false, blob: null, updatedAt: resolvedUpdatedAt };
}

function classifyHttpStatus(status: number, bodyText: string): SaveApiFallbackReason {
  const lower = bodyText.toLowerCase();
  if (
    status === 429 ||
    lower.includes('quota') ||
    lower.includes('resource-exhausted') ||
    lower.includes('resource exhausted') ||
    lower.includes('rate limit')
  ) {
    return 'quota';
  }
  if (status === 0 || status >= 500 || status === 408) {
    return 'offline';
  }
  return 'error';
}

function extractErrorDetail(status: number, statusText: string, bodyText: string, fallback: string): string {
  let msg = bodyText;
  try {
    const parsedErr = JSON.parse(bodyText) as { error?: unknown; message?: unknown };
    if (typeof parsedErr?.error === 'string' && parsedErr.error) {
      msg = parsedErr.error;
    } else if (typeof parsedErr?.message === 'string' && parsedErr.message) {
      msg = parsedErr.message;
    }
  } catch {
    // Keep raw body text
  }
  return `HTTP ${status}: ${msg || statusText || fallback}`;
}

export function getCachedRemoteAccountBlob(uid: string): RemoteAccountSaveBlob | null {
  return cachedAccountBlobs.get(uid) ?? null;
}

export function setCachedRemoteAccountBlob(uid: string, blob: RemoteAccountSaveBlob): void {
  cachedAccountBlobs.set(uid, blob);
}

export function clearCachedRemoteAccountBlob(uid: string): void {
  cachedAccountBlobs.delete(uid);
}

export async function isSaveApiAvailable(): Promise<boolean> {
  const cfg = await resolveSaveApiConfig();
  return cfg.enabled;
}

async function performSaveApiLoadRequest(
  uid: string,
  url: string,
  isProxy: boolean,
  apiKey: string,
): Promise<SaveApiLoadResponse> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), 10_000) : null;

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(!isProxy && apiKey ? { 'x-api-key': apiKey } : {}),
    };

    const res = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers,
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (res.status === 404) {
      if (isProxy) {
        sameOriginProxyAvailable = false;
        preferSaveProxyFallback = false;
        throw new SaveApiRequestError('HTTP 404: Save proxy route not found on this host', 'error', 404);
      }
      console.info('[SaveAPI] Loaded ok (HTTP 404 - new player, no save yet)', { uid });
      return { configured: true, found: false, blob: null, updatedAt: 0 };
    }

    const text = await res.text();
    if (!res.ok) {
      if (isProxy && res.status === 404) {
        sameOriginProxyAvailable = false;
        preferSaveProxyFallback = false;
      }
      const detail = extractErrorDetail(res.status, res.statusText, text, 'Save API load failed');
      throw new SaveApiRequestError(detail, classifyHttpStatus(res.status, text), res.status);
    }

    let parsed: unknown = null;
    if (text.trim()) {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        throw new SaveApiRequestError(
          `HTTP ${res.status}: Save API returned invalid JSON`,
          'error',
          res.status,
        );
      }
    }

    if (
      parsed &&
      typeof parsed === 'object' &&
      'ok' in parsed &&
      (parsed as { ok?: unknown }).ok === false
    ) {
      const errField = (parsed as { error?: unknown }).error;
      const detail = `HTTP ${res.status}: ${typeof errField === 'string' && errField ? errField : 'Save API returned ok: false'}`;
      throw new SaveApiRequestError(detail, 'error', res.status);
    }

    const unwrapped = unwrapRemoteSaveBlob(uid, parsed);
    if (unwrapped.blob) {
      cachedAccountBlobs.set(uid, unwrapped.blob);
    }
    console.info('[SaveAPI] Loaded ok', {
      status: res.status,
      uid,
      found: unwrapped.found,
      updatedAt: unwrapped.updatedAt,
      viaProxy: isProxy,
    });
    return {
      configured: true,
      found: unwrapped.found,
      blob: unwrapped.blob,
      updatedAt: unwrapped.updatedAt,
    };
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
  }
}

/**
 * Loads player save bundle from `GET ${BASE_URL}/load/${encodeURIComponent(uid)}`
 * with automatic same-origin `/api/save-proxy/load/:uid` fallback on network/CORS errors.
 */
export async function loadFromSaveApi(uid: string): Promise<SaveApiLoadResponse> {
  const cfg = await resolveSaveApiConfig();
  if (!cfg.enabled) {
    return { configured: false, found: false, blob: null, updatedAt: 0 };
  }

  const directUrl = `${cfg.baseUrl}/load/${encodeURIComponent(uid)}`;
  const proxyUrl = `${SAVE_API_PROXY_BASE}/load/${encodeURIComponent(uid)}`;
  const tryProxyFirst = preferSaveProxyFallback && canUseSameOriginProxy();

  console.info('[SaveAPI] Loading from', tryProxyFirst ? proxyUrl : directUrl);

  if (tryProxyFirst && (await ensureSameOriginProxyAvailable())) {
    try {
      return await performSaveApiLoadRequest(uid, proxyUrl, true, cfg.apiKey);
    } catch (proxyErr) {
      if (
        proxyErr instanceof SaveApiRequestError &&
        proxyErr.status < 500 &&
        proxyErr.status !== 404
      ) {
        throw proxyErr;
      }
      preferSaveProxyFallback = false;
    }
  }

  try {
    return await performSaveApiLoadRequest(uid, directUrl, false, cfg.apiKey);
  } catch (directErr) {
    if (directErr instanceof SaveApiRequestError) {
      if (
        !cfg.apiKey &&
        (directErr.status === 401 || directErr.status === 403) &&
        (await ensureSameOriginProxyAvailable())
      ) {
        try {
          const res = await performSaveApiLoadRequest(uid, proxyUrl, true, cfg.apiKey);
          preferSaveProxyFallback = true;
          return res;
        } catch (proxyErr) {
          if (proxyErr instanceof SaveApiRequestError) {
            throw proxyErr;
          }
        }
      }
      console.warn('[SaveAPI] Load failed', { url: directUrl, detail: directErr.message });
      throw directErr;
    }

    // Network/CORS failure on direct Worker request -> retry transparently via same-origin server proxy
    if (await ensureSameOriginProxyAvailable()) {
      try {
        const res = await performSaveApiLoadRequest(uid, proxyUrl, true, cfg.apiKey);
        preferSaveProxyFallback = true;
        return res;
      } catch (proxyErr) {
        if (proxyErr instanceof SaveApiRequestError) {
          console.warn('[SaveAPI] Load proxy failed', { url: proxyUrl, detail: proxyErr.message });
          throw proxyErr;
        }
      }
    }

    const msg = directErr instanceof Error ? directErr.message : String(directErr ?? 'Network error');
    console.warn('[SaveAPI] Load network/CORS fallback queued', { url: directUrl, error: msg });
    const isQuota = msg.toLowerCase().includes('quota') || msg.toLowerCase().includes('429');
    throw new SaveApiRequestError(`Network/CORS Error: ${msg}`, isQuota ? 'quota' : 'offline', 0);
  }
}

async function performSaveApiPostRequest(
  uid: string,
  url: string,
  isProxy: boolean,
  apiKey: string,
  data: RemoteAccountSaveBlob,
  updatedAt: number,
): Promise<SaveApiSaveResponse> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), 12_000) : null;

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(!isProxy && apiKey ? { 'x-api-key': apiKey } : {}),
    };

    const payload = {
      uid,
      updatedAt,
      data: {
        ...data,
        updatedAt,
      },
    };

    const res = await fetch(url, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers,
      body: JSON.stringify(payload),
      ...(controller ? { signal: controller.signal } : {}),
    });

    const text = await res.text();
    if (!res.ok) {
      if (isProxy && res.status === 404) {
        sameOriginProxyAvailable = false;
        preferSaveProxyFallback = false;
      }
      const detail = extractErrorDetail(res.status, res.statusText, text, 'Save API save failed');
      throw new SaveApiRequestError(detail, classifyHttpStatus(res.status, text), res.status);
    }

    cachedAccountBlobs.set(uid, { ...data, updatedAt });
    console.info('[SaveAPI] Saved ok', {
      status: res.status,
      uid,
      updatedAt,
      viaProxy: isProxy,
    });
    return {
      configured: true,
      ok: true,
      updatedAt,
    };
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
  }
}

/**
 * Persists player save bundle via `POST ${BASE_URL}/save`
 * with automatic same-origin `/api/save-proxy/save` fallback on network/CORS errors.
 */
export async function saveToSaveApi(
  uid: string,
  data: RemoteAccountSaveBlob,
  updatedAt: number = Date.now(),
): Promise<SaveApiSaveResponse> {
  const cfg = await resolveSaveApiConfig();
  if (!cfg.enabled) {
    return { configured: false, ok: false, updatedAt };
  }

  const directUrl = `${cfg.baseUrl}/save`;
  const proxyUrl = `${SAVE_API_PROXY_BASE}/save`;
  const tryProxyFirst = preferSaveProxyFallback && canUseSameOriginProxy();

  console.info('[SaveAPI] Saving to', tryProxyFirst ? proxyUrl : directUrl, { uid, updatedAt });

  if (tryProxyFirst && (await ensureSameOriginProxyAvailable())) {
    try {
      return await performSaveApiPostRequest(uid, proxyUrl, true, cfg.apiKey, data, updatedAt);
    } catch (proxyErr) {
      if (
        proxyErr instanceof SaveApiRequestError &&
        proxyErr.status >= 400 &&
        proxyErr.status < 500 &&
        proxyErr.status !== 404
      ) {
        throw proxyErr;
      }
      preferSaveProxyFallback = false;
    }
  }

  try {
    return await performSaveApiPostRequest(uid, directUrl, false, cfg.apiKey, data, updatedAt);
  } catch (directErr) {
    if (directErr instanceof SaveApiRequestError) {
      if (
        !cfg.apiKey &&
        (directErr.status === 401 || directErr.status === 403) &&
        (await ensureSameOriginProxyAvailable())
      ) {
        try {
          const res = await performSaveApiPostRequest(uid, proxyUrl, true, cfg.apiKey, data, updatedAt);
          preferSaveProxyFallback = true;
          return res;
        } catch (proxyErr) {
          if (proxyErr instanceof SaveApiRequestError) {
            throw proxyErr;
          }
        }
      }
      console.warn('[SaveAPI] Save failed', { url: directUrl, detail: directErr.message });
      throw directErr;
    }

    // Network/CORS failure on direct Worker request -> retry transparently via same-origin server proxy
    if (await ensureSameOriginProxyAvailable()) {
      try {
        const res = await performSaveApiPostRequest(uid, proxyUrl, true, cfg.apiKey, data, updatedAt);
        preferSaveProxyFallback = true;
        return res;
      } catch (proxyErr) {
        if (proxyErr instanceof SaveApiRequestError) {
          console.warn('[SaveAPI] Save proxy failed', { url: proxyUrl, detail: proxyErr.message });
          throw proxyErr;
        }
      }
    }

    const msg = directErr instanceof Error ? directErr.message : String(directErr ?? 'Network error');
    console.warn('[SaveAPI] Save network/CORS fallback queued', { url: directUrl, error: msg });
    const isQuota = msg.toLowerCase().includes('quota') || msg.toLowerCase().includes('429');
    throw new SaveApiRequestError(`Network/CORS Error: ${msg}`, isQuota ? 'quota' : 'offline', 0);
  }
}

export interface SaveApiKeepaliveCallbacks {
  onSuccess?: () => void;
  onError?: (reason: SaveApiFallbackReason, message: string) => void;
}

const MAX_KEEPALIVE_BYTES = 60_000;

/**
 * Non-blocking fire-and-forget save for exit, pagehide, visibilitychange(hidden),
 * character slot switches, and account logout/switch.
 * Uses `fetch(..., { keepalive: true })` with automatic same-origin `/api/save-proxy/save`
 * and `navigator.sendBeacon` fallback.
 */
export function sendSaveApiKeepalive(
  uid: string,
  data: RemoteAccountSaveBlob,
  updatedAt: number = Date.now(),
  callbacks?: SaveApiKeepaliveCallbacks,
): boolean {
  const cfg = getDirectSaveApiConfig();
  if (!cfg.enabled) {
    callbacks?.onError?.('error', 'Save API is not configured');
    return false;
  }

  const directUrl = `${cfg.baseUrl}/save`;
  const proxyUrl = `${SAVE_API_PROXY_BASE}/save`;
  const useProxy = preferSaveProxyFallback && canUseSameOriginProxy();
  const targetUrl = useProxy ? proxyUrl : directUrl;

  const nextBlob: RemoteAccountSaveBlob = { ...data, updatedAt };
  const body = JSON.stringify({
    uid,
    updatedAt,
    data: nextBlob,
  });

  cachedAccountBlobs.set(uid, nextBlob);

  const byteLen =
    typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(body).byteLength : body.length;
  const canKeepalive = byteLen <= MAX_KEEPALIVE_BYTES;

  console.info('[SaveAPI] Keepalive save dispatch', {
    url: targetUrl,
    uid,
    updatedAt,
    bytes: byteLen,
    keepalive: canKeepalive,
  });

  const dispatchFetch = (url: string, isProxy: boolean) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(!isProxy && cfg.apiKey ? { 'x-api-key': cfg.apiKey } : {}),
    };
    return fetch(url, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers,
      body,
      ...(canKeepalive ? { keepalive: true } : {}),
    });
  };

  try {
    void dispatchFetch(targetUrl, useProxy)
      .then(async (res) => {
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          const reason = classifyHttpStatus(res.status, text);
          const detail = `HTTP ${res.status}: ${text || res.statusText || 'Save API keepalive failed'}`;
          console.warn('[SaveAPI] Keepalive save failed', { status: res.status, url: targetUrl, detail });
          callbacks?.onError?.(reason, detail);
          return;
        }
        console.info('[SaveAPI] Keepalive saved ok', {
          status: res.status,
          uid,
          updatedAt,
          viaProxy: useProxy,
        });
        callbacks?.onSuccess?.();
      })
      .catch(async (err) => {
        if (!useProxy && canUseSameOriginProxy()) {
          try {
            const proxyRes = await dispatchFetch(proxyUrl, true);
            if (proxyRes.ok) {
              preferSaveProxyFallback = true;
              console.info('[SaveAPI] Keepalive saved ok via proxy fallback', { uid, updatedAt });
              callbacks?.onSuccess?.();
              return;
            }
          } catch {
            // Fall through to queued offline retry
          }
        }
        const msg = err instanceof Error ? err.message : String(err ?? 'Network error');
        console.warn('[SaveAPI] Keepalive network/CORS fallback queued', { url: targetUrl, error: msg });
        const isQuota = msg.toLowerCase().includes('quota') || msg.toLowerCase().includes('429');
        callbacks?.onError?.(isQuota ? 'quota' : 'offline', `Network/CORS Error: ${msg}`);
      });

    return true;
  } catch (syncErr) {
    // Fallback to sendBeacon on same-origin proxy (which injects x-api-key server-side)
    if (
      canKeepalive &&
      typeof navigator !== 'undefined' &&
      typeof navigator.sendBeacon === 'function' &&
      typeof Blob !== 'undefined'
    ) {
      try {
        const beaconTarget = canUseSameOriginProxy() ? proxyUrl : directUrl;
        const beaconBlob = new Blob([body], { type: 'application/json' });
        const sent = navigator.sendBeacon(beaconTarget, beaconBlob);
        if (sent) {
          console.info('[SaveAPI] Keepalive fallback sendBeacon queued', {
            url: beaconTarget,
            uid,
            updatedAt,
          });
          callbacks?.onSuccess?.();
          return true;
        }
      } catch {
        // Fall through to error callback
      }
    }
    const msg = syncErr instanceof Error ? syncErr.message : String(syncErr ?? 'Save dispatch failed');
    console.warn('[SaveAPI] Keepalive synchronous fallback queued', { url: targetUrl, error: msg });
    callbacks?.onError?.('offline', msg);
    return false;
  }
}

