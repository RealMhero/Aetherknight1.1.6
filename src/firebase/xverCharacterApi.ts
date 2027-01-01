import type { User } from 'firebase/auth';
import { buildGameServerUrl } from '../config/gameServerConfig';
import type { CharacterClass, CharacterSlotId, PlayerSaveData } from '../game/mapData';

export interface XverCharacterApiErrorPayload {
  error?: string;
  code?: string;
}

export class XverCharacterApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = 'xver_api_error') {
    super(message);
    this.name = 'XverCharacterApiError';
    this.status = status;
    this.code = code;
  }
}

export interface XverUserSummary {
  uid: string;
  email: string;
  displayName: string;
  activeSlotId: CharacterSlotId | null;
  cash: number;
}

export interface XverNormalizedCharacter {
  slotId: number;
  slot_id: number;
  slot: number;
  slotKey: CharacterSlotId;
  name: string;
  displayName: string;
  classId: string;
  class_id: string;
  characterClass: CharacterClass;
  level: number;
  payload: Record<string, unknown>;
  [key: string]: unknown;
}

export interface XverLoadCharactersResponse {
  ok: true;
  user: XverUserSummary;
  slots: Partial<Record<CharacterSlotId, Record<string, unknown>>>;
  characters: Array<XverNormalizedCharacter | null>;
  activeSlotId: CharacterSlotId | null;
  serverTime: number;
}

export interface XverSingleCharacterResponse {
  ok: true;
  slotId: CharacterSlotId;
  character: Record<string, unknown> | null;
  cash: number;
  serverTime: number;
}

export interface XverMutateCharacterResponse {
  ok: true;
  slotId: CharacterSlotId;
  character: Record<string, unknown>;
  cash: number;
  revision: number;
  serverTime: number;
}

export interface XverDeleteCharacterResponse {
  ok: true;
  slotId: CharacterSlotId;
  deleted: boolean;
  serverTime: number;
}

export interface XverCheckNameResponse {
  ok: true;
  available: boolean;
  cleanName?: string;
  reason?: string;
}

export interface XverMetaCashResponse {
  ok: true;
  cash: number;
  serverTime: number;
}

export interface XverWipeResponse {
  ok: true;
  cash: number;
  deletedCount: number;
  serverTime: number;
}

// Keep latest ID token strictly in memory so synchronous keepalive saves (pagehide)
// can attach Authorization: Bearer without persisting tokens to web storage.
const cachedIdTokenByUid = new Map<string, { token: string; updatedAt: number }>();

export function clearCachedXverIdToken(uid?: string): void {
  if (uid) {
    cachedIdTokenByUid.delete(uid);
  } else {
    cachedIdTokenByUid.clear();
  }
}

async function getBearerToken(user: User, forceRefresh = false): Promise<string> {
  const token = await user.getIdToken(forceRefresh);
  if (token) {
    cachedIdTokenByUid.set(user.uid, { token, updatedAt: Date.now() });
  }
  return token;
}

function getCachedTokenForKeepalive(uid: string): string | null {
  const entry = cachedIdTokenByUid.get(uid);
  if (!entry) return null;
  // Firebase ID tokens expire after 1 hour; skip stale cached token.
  if (Date.now() - entry.updatedAt > 50 * 60 * 1000) return null;
  return entry.token;
}

async function requestXverApi<T>(
  user: User,
  path: string,
  init: Omit<RequestInit, 'headers'> & { headers?: Record<string, string> } = {},
  timeoutMs = 12000,
): Promise<T> {
  const url = buildGameServerUrl(path);

  const attempt = async (forceRefresh: boolean): Promise<Response> => {
    const token = await getBearerToken(user, forceRefresh);
    if (!token) {
      throw new XverCharacterApiError('ไม่พบโทเค็นยืนยันตัวตน Firebase กรุณาเข้าสู่ระบบใหม่', 401, 'missing_token');
    }
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        ...init,
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
          ...(init.headers ?? {}),
        },
      });
    } finally {
      globalThis.clearTimeout(timer);
    }
  };

  let res: Response;
  try {
    res = await attempt(false);
    if (res.status === 401) {
      res = await attempt(true);
    }
  } catch (err) {
    if (err instanceof XverCharacterApiError) throw err;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw new XverCharacterApiError(
      isAbort
        ? 'หมดเวลาเชื่อมต่อเซิร์ฟเวอร์ XVer กรุณาลองใหม่อีกครั้ง'
        : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ XVer ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
      0,
      isAbort ? 'timeout' : 'network_error',
    );
  }

  let body: (T & XverCharacterApiErrorPayload) | null = null;
  try {
    body = (await res.json()) as T & XverCharacterApiErrorPayload;
  } catch {
    body = null;
  }

  if (!res.ok) {
    const msg =
      body && typeof body.error === 'string' && body.error.trim()
        ? body.error.trim()
        : `เซิร์ฟเวอร์ XVer ตอบกลับผิดพลาด (HTTP ${res.status})`;
    const code = body && typeof body.code === 'string' ? body.code : `http_${res.status}`;
    throw new XverCharacterApiError(msg, res.status, code);
  }

  if (!body) {
    throw new XverCharacterApiError('ข้อมูลตอบกลับจากเซิร์ฟเวอร์ XVer ไม่ถูกต้อง', res.status, 'invalid_json');
  }
  return body;
}

const SLOT_INDEX_TO_KEY: readonly CharacterSlotId[] = ['slot_1', 'slot_2', 'slot_3', 'slot_4'];

function parseNumericSlotIndex(rawSlot: unknown, fallbackIndex?: number): number | null {
  if (typeof rawSlot === 'number' && Number.isInteger(rawSlot) && rawSlot >= 1 && rawSlot <= 4) {
    return rawSlot;
  }
  if (typeof rawSlot === 'string') {
    const trimmed = rawSlot.trim().toLowerCase();
    const slotMatch = trimmed.match(/^slot_([1-4])$/);
    if (slotMatch) return Number(slotMatch[1]);
    const asNum = Number(trimmed);
    if (Number.isInteger(asNum) && asNum >= 1 && asNum <= 4) return asNum;
  }
  if (typeof fallbackIndex === 'number' && Number.isInteger(fallbackIndex) && fallbackIndex >= 1 && fallbackIndex <= 4) {
    return fallbackIndex;
  }
  return null;
}

function unwrapPayloadObject(rawPayload: unknown): Record<string, unknown> {
  if (rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)) {
    return rawPayload as Record<string, unknown>;
  }
  if (typeof rawPayload === 'string' && rawPayload.trim()) {
    try {
      const parsed = JSON.parse(rawPayload) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Ignore malformed JSON string payload
    }
  }
  return {};
}

function sanitizeNormalizedClass(rawClass: unknown): CharacterClass {
  const lower = typeof rawClass === 'string' ? rawClass.trim().toLowerCase() : '';
  if (lower === 'elf' || lower === 'mage' || lower === 'assassin' || lower === 'knight') {
    return lower;
  }
  return 'knight';
}

function normalizeCharacterEntry(
  rawEntry: Record<string, unknown>,
  fallbackSlotNum?: number,
): XverNormalizedCharacter | null {
  const payload = unwrapPayloadObject(rawEntry.payload);
  const slotNum = parseNumericSlotIndex(
    rawEntry.slotId ?? rawEntry.slot_id ?? rawEntry.slot ?? payload.slotId ?? payload.slot_id ?? payload.slot,
    fallbackSlotNum,
  );
  if (!slotNum) return null;

  const slotKey = SLOT_INDEX_TO_KEY[slotNum - 1];
  const rawClass =
    rawEntry.classId ??
    rawEntry.class_id ??
    rawEntry.characterClass ??
    payload.classId ??
    payload.class_id ??
    payload.characterClass ??
    'knight';
  const classId = sanitizeNormalizedClass(rawClass);
  const rawName =
    rawEntry.displayName ??
    rawEntry.name ??
    payload.displayName ??
    payload.name ??
    '';
  const displayName = typeof rawName === 'string' ? rawName.trim() : '';
  const level = Math.max(1, Math.round(Number(rawEntry.level ?? payload.level ?? 1) || 1));

  const mergedPayload: Record<string, unknown> = {
    ...payload,
    ...rawEntry,
    slotId: slotKey,
    slot_id: slotNum,
    slot: slotNum,
    classId,
    class_id: classId,
    characterClass: classId,
    ...(displayName ? { name: displayName, displayName } : {}),
    level,
  };
  delete mergedPayload.payload;

  return {
    ...mergedPayload,
    slotId: slotNum,
    slot_id: slotNum,
    slot: slotNum,
    slotKey,
    name: displayName,
    displayName,
    classId,
    class_id: classId,
    characterClass: classId,
    level,
    payload: mergedPayload,
  };
}

export function normalizeXverCharactersPayload(rawData: unknown): XverLoadCharactersResponse {
  const data = rawData && typeof rawData === 'object' ? (rawData as Record<string, unknown>) : {};
  const slotsArray: Array<XverNormalizedCharacter | null> = [null, null, null, null];
  const slotsByKey: Partial<Record<CharacterSlotId, Record<string, unknown>>> = {};

  const applyEntry = (entry: unknown, fallbackSlotNum?: number): void => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    const normalized = normalizeCharacterEntry(entry as Record<string, unknown>, fallbackSlotNum);
    if (!normalized) return;
    slotsArray[normalized.slotId - 1] = normalized;
    slotsByKey[normalized.slotKey] = normalized.payload;
  };

  // Support both data.characters (array or map) and data.slots (array or map)
  const rawSlots = data.slots;
  if (Array.isArray(rawSlots)) {
    rawSlots.forEach((item, idx) => applyEntry(item, idx + 1));
  } else if (rawSlots && typeof rawSlots === 'object') {
    for (const [k, item] of Object.entries(rawSlots as Record<string, unknown>)) {
      applyEntry(item, parseNumericSlotIndex(k) ?? undefined);
    }
  }

  const rawCharacters = data.characters;
  if (Array.isArray(rawCharacters)) {
    rawCharacters.forEach((item) => applyEntry(item));
  } else if (rawCharacters && typeof rawCharacters === 'object') {
    for (const [k, item] of Object.entries(rawCharacters as Record<string, unknown>)) {
      applyEntry(item, parseNumericSlotIndex(k) ?? undefined);
    }
  }

  const rawActiveSlotNum = parseNumericSlotIndex(data.activeSlotId);
  const rawActiveKey = rawActiveSlotNum ? SLOT_INDEX_TO_KEY[rawActiveSlotNum - 1] : null;
  const firstOccupiedKey = SLOT_INDEX_TO_KEY.find((k) => Boolean(slotsByKey[k])) ?? null;
  const activeSlotId = rawActiveKey && slotsByKey[rawActiveKey] ? rawActiveKey : firstOccupiedKey;

  const rawUser = data.user && typeof data.user === 'object' ? (data.user as Record<string, unknown>) : {};
  const user: XverUserSummary = {
    uid: typeof rawUser.uid === 'string' ? rawUser.uid : '',
    email: typeof rawUser.email === 'string' ? rawUser.email : '',
    displayName: typeof rawUser.displayName === 'string' ? rawUser.displayName : '',
    activeSlotId,
    cash: Number.isFinite(Number(rawUser.cash)) ? Math.max(0, Math.round(Number(rawUser.cash))) : 0,
  };

  const serverTime = Number.isFinite(Number(data.serverTime)) ? Number(data.serverTime) : Date.now();

  return {
    ok: true,
    user,
    slots: slotsByKey,
    characters: slotsArray,
    activeSlotId,
    serverTime,
  };
}

/**
 * Single Source of Truth loader for character slots 1–4 from SQLite (`GET /api/characters`).
 * Supports both `data.characters` and `data.slots`, always uses `cache: 'no-store'`,
 * and never overwrites `setSlots` with empty data when the HTTP request fails.
 */
export async function syncCharacterSlots(
  apiBase: string,
  idToken: string,
  setSlots?: (
    slots: Array<XverNormalizedCharacter | null>,
    meta: XverLoadCharactersResponse,
  ) => void,
): Promise<XverLoadCharactersResponse> {
  if (!idToken) {
    throw new XverCharacterApiError('ไม่พบโทเค็นยืนยันตัวตน Firebase กรุณาเข้าสู่ระบบใหม่', 401, 'missing_token');
  }
  const cleanBase = apiBase.replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 12000);
  let res: Response;
  try {
    res = await fetch(`${cleanBase}/api/characters`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw new XverCharacterApiError(
      isAbort
        ? 'หมดเวลาเชื่อมต่อเซิร์ฟเวอร์ XVer กรุณาลองใหม่อีกครั้ง'
        : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ XVer ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
      0,
      isAbort ? 'timeout' : 'network_error',
    );
  } finally {
    globalThis.clearTimeout(timer);
  }

  let rawBody: unknown = null;
  try {
    rawBody = await res.json();
  } catch {
    rawBody = null;
  }

  if (!res.ok) {
    const errObj = rawBody && typeof rawBody === 'object' ? (rawBody as XverCharacterApiErrorPayload) : null;
    const msg =
      errObj && typeof errObj.error === 'string' && errObj.error.trim()
        ? errObj.error.trim()
        : `เซิร์ฟเวอร์ XVer ตอบกลับผิดพลาด (HTTP ${res.status})`;
    const code = errObj && typeof errObj.code === 'string' ? errObj.code : `http_${res.status}`;
    throw new XverCharacterApiError(msg, res.status, code);
  }

  const normalized = normalizeXverCharactersPayload(rawBody);
  setSlots?.(normalized.characters, normalized);
  return normalized;
}

export async function xverLoadCharacters(user: User): Promise<XverLoadCharactersResponse> {
  const raw = await requestXverApi<unknown>(user, '/api/characters', { method: 'GET' });
  return normalizeXverCharactersPayload(raw);
}

export async function xverLoadSingleCharacter(
  user: User,
  slotId: CharacterSlotId,
): Promise<XverSingleCharacterResponse> {
  return requestXverApi<XverSingleCharacterResponse>(
    user,
    `/api/characters/${encodeURIComponent(slotId)}`,
    { method: 'GET' },
  );
}

export async function xverCheckCharacterName(
  user: User,
  name: string,
): Promise<XverCheckNameResponse> {
  return requestXverApi<XverCheckNameResponse>(
    user,
    `/api/characters/check-name?name=${encodeURIComponent(name)}`,
    { method: 'GET' },
  );
}

export async function xverCreateCharacter(
  user: User,
  payload: {
    slotId: CharacterSlotId;
    displayName: string;
    characterClass: CharacterClass;
    data: Record<string, unknown>;
  },
): Promise<XverMutateCharacterResponse> {
  return requestXverApi<XverMutateCharacterResponse>(user, '/api/characters', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function guardCharacterPatch(patch: {
  level?: number;
  classId?: string;
  payload?: Record<string, unknown>;
}): {
  level?: number;
  classId?: string;
  payload: Record<string, unknown>;
} {
  const payload = patch.payload && typeof patch.payload === 'object' && !Array.isArray(patch.payload)
    ? { ...patch.payload }
    : {};

  if (!Array.isArray(payload.inventory)) payload.inventory = [];
  if (!payload.equipment || typeof payload.equipment !== 'object' || Array.isArray(payload.equipment)) payload.equipment = {};
  if (!payload.equippedItems || typeof payload.equippedItems !== 'object') payload.equippedItems = {};
  if (!payload.consumables || typeof payload.consumables !== 'object') payload.consumables = {};
  if (typeof payload.gold !== 'number' || !Number.isFinite(payload.gold)) payload.gold = 0;
  if (typeof payload.saveRevision !== 'number' || !Number.isFinite(payload.saveRevision)) payload.saveRevision = 1;

  const guarded = {
    ...(patch.level !== undefined ? { level: patch.level } : {}),
    ...(patch.classId !== undefined ? { classId: patch.classId } : {}),
    payload,
  };

  const payloadKeys = Object.keys(payload);
  const rootKeys = Object.keys(guarded);
  console.log(`[mp-patch] guardCharacterPatch keys -> root: [${rootKeys.join(', ')}] | payload: [${payloadKeys.join(', ')}]`);

  if (payloadKeys.length === 0 && rootKeys.length === 0) {
    console.error('[mp-patch] BLOCKED empty patch payload {}');
    throw new XverCharacterApiError('Cannot send empty patch payload {}', 400, 'empty_patch');
  }

  return guarded;
}

export async function patchCharacterProgress(
  user: User,
  slotId: CharacterSlotId,
  patch: {
    level?: number;
    classId?: string;
    payload?: Record<string, unknown>;
  },
): Promise<XverMutateCharacterResponse> {
  const guarded = guardCharacterPatch(patch);
  return requestXverApi<XverMutateCharacterResponse>(
    user,
    `/api/characters/${encodeURIComponent(slotId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(guarded),
    },
  );
}

export async function xverUpdateCharacter(
  user: User,
  slotId: CharacterSlotId,
  payload: {
    data: Record<string, unknown>;
    preserveServerCash?: boolean;
    lockName?: boolean;
    displayName?: string;
    setActive?: boolean;
  },
): Promise<XverMutateCharacterResponse> {
  return requestXverApi<XverMutateCharacterResponse>(
    user,
    `/api/characters/${encodeURIComponent(slotId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
  );
}

export function patchCharacterProgressKeepalive(
  user: User,
  slotId: CharacterSlotId,
  patch: {
    level?: number;
    classId?: string;
    payload?: Record<string, unknown>;
  },
  callbacks?: {
    onSuccess?: (res: XverMutateCharacterResponse) => void;
    onError?: (err: unknown) => void;
  },
): boolean {
  const token = getCachedTokenForKeepalive(user.uid);
  if (!token) {
    return false;
  }
  let guarded: ReturnType<typeof guardCharacterPatch>;
  try {
    guarded = guardCharacterPatch(patch);
  } catch (err) {
    console.warn(`[mp-patch] ${slotId} keepalive guard blocked:`, err);
    callbacks?.onError?.(err);
    return false;
  }

  const url = buildGameServerUrl(`/api/characters/${encodeURIComponent(slotId)}`);
  try {
    void fetch(url, {
      method: 'PATCH',
      keepalive: true,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(guarded),
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as XverMutateCharacterResponse;
        console.log(`[mp-patch] ${slotId} saved (keepalive)`);
        callbacks?.onSuccess?.(json);
      })
      .catch((err) => {
        console.warn(`[mp-patch] ${slotId} error (keepalive):`, err);
        callbacks?.onError?.(err);
      });
    return true;
  } catch (err) {
    callbacks?.onError?.(err);
    return false;
  }
}

export function xverUpdateCharacterKeepalive(
  user: User,
  slotId: CharacterSlotId,
  payload: {
    data: Record<string, unknown>;
    preserveServerCash?: boolean;
  },
  callbacks?: {
    onSuccess?: (res: XverMutateCharacterResponse) => void;
    onError?: (err: unknown) => void;
  },
): boolean {
  const token = getCachedTokenForKeepalive(user.uid);
  if (!token) {
    return false;
  }
  const url = buildGameServerUrl(`/api/characters/${encodeURIComponent(slotId)}`);
  try {
    void fetch(url, {
      method: 'PUT',
      keepalive: true,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as XverMutateCharacterResponse;
        console.log(`[mp-patch] ${slotId} saved (PUT keepalive)`);
        callbacks?.onSuccess?.(json);
      })
      .catch((err) => {
        callbacks?.onError?.(err);
      });
    return true;
  } catch (err) {
    callbacks?.onError?.(err);
    return false;
  }
}

export async function xverDeleteCharacter(
  user: User,
  slotId: CharacterSlotId,
): Promise<XverDeleteCharacterResponse> {
  return requestXverApi<XverDeleteCharacterResponse>(
    user,
    `/api/characters/${encodeURIComponent(slotId)}`,
    { method: 'DELETE' },
  );
}

export async function xverSetActiveSlot(
  user: User,
  slotId: CharacterSlotId,
): Promise<void> {
  await requestXverApi<{ ok: true }>(user, '/api/characters/meta/active-slot', {
    method: 'PUT',
    body: JSON.stringify({ slotId }),
  });
}

export async function xverSaveAccountCash(
  user: User,
  cash: number,
): Promise<XverMetaCashResponse> {
  return requestXverApi<XverMetaCashResponse>(user, '/api/characters/meta/cash', {
    method: 'PUT',
    body: JSON.stringify({ cash }),
  });
}

export async function xverWipeCharacters(user: User): Promise<XverWipeResponse> {
  return requestXverApi<XverWipeResponse>(user, '/api/characters/wipe', {
    method: 'POST',
  });
}

export function buildXverSerializableSaveData(
  mutable: Record<string, unknown>,
  extra: {
    userId: string;
    slotId: CharacterSlotId;
    characterClass: CharacterClass;
    updatedAt: number;
    createdAt?: number;
  },
): Record<string, unknown> {
  // Strip any non-JSON sentinels (e.g., Firestore serverTimestamp/deleteField if ever passed)
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(mutable)) {
    if (k === 'updatedAt' || k === 'createdAt') continue;
    if (v === undefined) continue;
    if (typeof v === 'function') continue;
    if (typeof v === 'object' && v !== null && '_methodName' in v) continue;
    clean[k] = v;
  }
  clean.userId = extra.userId;
  clean.slotId = extra.slotId;
  clean.characterClass = extra.characterClass;
  clean.updatedAt = extra.updatedAt;
  if (extra.createdAt !== undefined) {
    clean.createdAt = extra.createdAt;
  }
  return clean;
}

export type { PlayerSaveData };
