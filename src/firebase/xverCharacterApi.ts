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

export type VpsCharacterClassId = 'knight' | 'elf' | 'mage' | 'assassin' | 'demon_tamer';

export interface XverNormalizedCharacter {
  slotId: number;
  slot_id: number;
  slot: number;
  slotKey: CharacterSlotId;
  name: string;
  displayName: string;
  classId: VpsCharacterClassId;
  class_id: VpsCharacterClassId;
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

export const XVER_DISCONNECTED_MESSAGE = 'ขาดการเชื่อมต่อเซิร์ฟเวอร์ (ยังไม่ได้บันทึก)';

export interface XverSyncStatus {
  online: boolean;
  pendingSync: boolean;
  lastSyncedAt: number;
  lastError: string | null;
}

const xverSyncState: XverSyncStatus = {
  online: true,
  pendingSync: false,
  lastSyncedAt: 0,
  lastError: null,
};

export function getXverSyncStatus(): XverSyncStatus {
  return { ...xverSyncState };
}

export function setXverSyncOnline(): void {
  xverSyncState.online = true;
  xverSyncState.pendingSync = false;
  xverSyncState.lastSyncedAt = Date.now();
  xverSyncState.lastError = null;
}

export function setXverSyncOffline(reason?: string): void {
  xverSyncState.online = false;
  xverSyncState.pendingSync = true;
  xverSyncState.lastError = reason
    ? `${XVER_DISCONNECTED_MESSAGE}: ${reason.slice(0, 120)}`
    : XVER_DISCONNECTED_MESSAGE;
}

/**
 * Returns true when browser is offline or last XVer VPS sync failed,
 * temporarily locking save, redeem-code, and guild-creation actions.
 */
export function isXverActionLocked(): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  return xverSyncState.pendingSync || !xverSyncState.online;
}

export function createIdempotencyKey(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'req';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${safePrefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // Fallback below
  }
  return `${safePrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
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
    const detail = isAbort ? 'timeout' : 'network_error';
    setXverSyncOffline(detail);
    throw new XverCharacterApiError(XVER_DISCONNECTED_MESSAGE, 0, detail);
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
    if (res.status >= 500) {
      setXverSyncOffline(msg);
      throw new XverCharacterApiError(XVER_DISCONNECTED_MESSAGE, res.status, code);
    }
    setXverSyncOnline();
    throw new XverCharacterApiError(msg, res.status, code);
  }

  if (!body) {
    throw new XverCharacterApiError('ข้อมูลตอบกลับจากเซิร์ฟเวอร์ XVer ไม่ถูกต้อง', res.status, 'invalid_json');
  }
  setXverSyncOnline();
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

export function normalizeCharacterClassId(rawClass: unknown): VpsCharacterClassId | null {
  if (typeof rawClass !== 'string') return null;
  const trimmed = rawClass.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'knight' || lower === 'royal knight' || lower === 'royal_knight' || lower === 'royal-knight') {
    return 'knight';
  }
  if (
    lower === 'elf' ||
    lower === 'archer' ||
    lower === 'elf archer' ||
    lower === 'elf_archer' ||
    lower === 'elf-archer'
  ) {
    return 'elf';
  }
  if (lower === 'mage' || lower === 'arcane mage' || lower === 'arcane_mage' || lower === 'arcane-mage') {
    return 'mage';
  }
  if (
    lower === 'assassin' ||
    lower === 'shadow assassin' ||
    lower === 'shadow_assassin' ||
    lower === 'shadow-assassin'
  ) {
    return 'assassin';
  }
  if (
    lower === 'demon_tamer' ||
    lower === 'demon-tamer' ||
    lower === 'demontamer' ||
    lower === 'demon tamer'
  ) {
    return 'demon_tamer';
  }
  return null;
}

export function resolveFirstCharacterClassId(...candidates: unknown[]): VpsCharacterClassId | null {
  for (const candidate of candidates) {
    const normalized = normalizeCharacterClassId(candidate);
    if (normalized) return normalized;
  }
  return null;
}

export function toPlayableCharacterClass(rawClass: unknown): CharacterClass {
  const normalized = normalizeCharacterClassId(rawClass);
  if (normalized === 'elf' || normalized === 'mage' || normalized === 'assassin' || normalized === 'knight') {
    return normalized;
  }
  return 'knight';
}

function sanitizeNormalizedClass(rawClass: unknown): VpsCharacterClassId {
  return normalizeCharacterClassId(rawClass) ?? 'knight';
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
  const resolvedClass =
    resolveFirstCharacterClassId(
      rawEntry.classId,
      rawEntry.class_id,
      rawEntry.characterClass,
      payload.classId,
      payload.class_id,
      payload.characterClass,
    ) ?? 'knight';
  const classId: VpsCharacterClassId = resolvedClass;
  const playableClass: CharacterClass = toPlayableCharacterClass(classId);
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
    characterClass: playableClass,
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
    characterClass: playableClass,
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
    const detail = isAbort ? 'timeout' : 'network_error';
    setXverSyncOffline(detail);
    throw new XverCharacterApiError(XVER_DISCONNECTED_MESSAGE, 0, detail);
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
    if (res.status >= 500) {
      setXverSyncOffline(msg);
      throw new XverCharacterApiError(XVER_DISCONNECTED_MESSAGE, res.status, code);
    }
    setXverSyncOnline();
    throw new XverCharacterApiError(msg, res.status, code);
  }

  setXverSyncOnline();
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

function normalizePutCharacterPayload<
  T extends {
    data: Record<string, unknown>;
    classId?: string;
    class_id?: string;
    characterClass?: string;
  },
>(slotId: CharacterSlotId, payload: T): T & { data: Record<string, unknown> } {
  const dataObj: Record<string, unknown> =
    payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
      ? { ...payload.data }
      : {};
  const resolvedClass = resolveFirstCharacterClassId(
    payload.classId,
    payload.class_id,
    payload.characterClass,
    dataObj.classId,
    dataObj.class_id,
    dataObj.characterClass,
  );
  if (resolvedClass) {
    dataObj.classId = resolvedClass;
    dataObj.class_id = resolvedClass;
    dataObj.characterClass = resolvedClass;
  } else {
    if (typeof dataObj.classId === 'string' && !dataObj.classId.trim()) delete dataObj.classId;
    if (typeof dataObj.class_id === 'string' && !dataObj.class_id.trim()) delete dataObj.class_id;
    if (typeof dataObj.characterClass === 'string' && !dataObj.characterClass.trim()) {
      delete dataObj.characterClass;
    }
  }
  const normalizedPayload: Record<string, unknown> = {
    ...payload,
    data: dataObj,
  };
  if (resolvedClass) {
    normalizedPayload.classId = resolvedClass;
    normalizedPayload.class_id = resolvedClass;
    normalizedPayload.characterClass = resolvedClass;
  } else {
    delete normalizedPayload.classId;
    delete normalizedPayload.class_id;
    delete normalizedPayload.characterClass;
  }
  console.log(`[xverUpdateCharacter] PUT /api/characters/${slotId} class ->`, {
    classId: normalizedPayload.classId ?? null,
    class_id: normalizedPayload.class_id ?? null,
    characterClass: normalizedPayload.characterClass ?? null,
    dataClassId: dataObj.classId ?? null,
    dataClass_id: dataObj.class_id ?? null,
  });
  return normalizedPayload as T & { data: Record<string, unknown> };
}

export async function xverCreateCharacter(
  user: User,
  payload: {
    slotId: CharacterSlotId;
    displayName: string;
    characterClass?: CharacterClass | VpsCharacterClassId | string;
    classId?: string;
    class_id?: string;
    data: Record<string, unknown>;
  },
): Promise<XverMutateCharacterResponse> {
  const dataObj: Record<string, unknown> =
    payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
      ? { ...payload.data }
      : {};
  const resolvedClass = resolveFirstCharacterClassId(
    payload.classId,
    payload.class_id,
    payload.characterClass,
    dataObj.classId,
    dataObj.class_id,
    dataObj.characterClass,
  );
  if (!resolvedClass) {
    throw new XverCharacterApiError(
      'กรุณาเลือกอาชีพตัวละครให้ถูกต้อง (classId/class_id ไม่รองรับค่าว่าง)',
      400,
      'invalid_class_id',
    );
  }
  dataObj.classId = resolvedClass;
  dataObj.class_id = resolvedClass;
  dataObj.characterClass = resolvedClass;

  const outgoingBody = {
    slotId: payload.slotId,
    displayName: payload.displayName,
    classId: resolvedClass,
    class_id: resolvedClass,
    characterClass: resolvedClass,
    data: dataObj,
  };
  console.log('[xverCreateCharacter] POST /api/characters payload ->', {
    slotId: outgoingBody.slotId,
    displayName: outgoingBody.displayName,
    classId: outgoingBody.classId,
    class_id: outgoingBody.class_id,
    characterClass: outgoingBody.characterClass,
    dataClassId: dataObj.classId,
    dataClass_id: dataObj.class_id,
  });

  return requestXverApi<XverMutateCharacterResponse>(user, '/api/characters', {
    method: 'POST',
    body: JSON.stringify(outgoingBody),
  });
}

export function guardCharacterPatch(
  patch: {
    level?: number;
    classId?: string;
    class_id?: string;
    characterClass?: string;
    payload?: Record<string, unknown>;
  },
  _user?: User | string | null,
  _slotId?: CharacterSlotId | null,
): {
  level: number;
  classId?: VpsCharacterClassId;
  class_id?: VpsCharacterClassId;
  characterClass?: VpsCharacterClassId;
  payload: Record<string, unknown>;
} {
  const payload = patch.payload && typeof patch.payload === 'object' && !Array.isArray(patch.payload)
    ? { ...patch.payload }
    : {};

  // Strict Single Source of Truth: never read stale backup from localStorage.
  if (!Array.isArray(payload.inventory)) {
    payload.inventory = Array.isArray(payload.gearItems) ? payload.gearItems : [];
  }
  if (!payload.equipment || typeof payload.equipment !== 'object' || Array.isArray(payload.equipment)) {
    payload.equipment =
      payload.equippedGear && typeof payload.equippedGear === 'object' && !Array.isArray(payload.equippedGear)
        ? payload.equippedGear
        : {};
  }
  if (!payload.equippedItems || typeof payload.equippedItems !== 'object' || Array.isArray(payload.equippedItems)) {
    payload.equippedItems =
      payload.equippedGearIds && typeof payload.equippedGearIds === 'object' && !Array.isArray(payload.equippedGearIds)
        ? payload.equippedGearIds
        : {};
  }
  if (!payload.consumables || typeof payload.consumables !== 'object' || Array.isArray(payload.consumables)) {
    payload.consumables = {};
  }
  if (typeof payload.gold !== 'number' || !Number.isFinite(payload.gold)) {
    payload.gold = 0;
  }
  if (typeof payload.saveRevision !== 'number' || !Number.isFinite(payload.saveRevision) || payload.saveRevision < 1) {
    payload.saveRevision = 1;
  }

  const resolvedLevel = Math.max(1, Math.round(Number(patch.level ?? payload.level ?? 1) || 1));
  const resolvedClass = resolveFirstCharacterClassId(
    patch.classId,
    patch.class_id,
    patch.characterClass,
    payload.classId,
    payload.class_id,
    payload.characterClass,
  );

  payload.level = resolvedLevel;
  if (resolvedClass) {
    payload.classId = resolvedClass;
    payload.class_id = resolvedClass;
    payload.characterClass = resolvedClass;
  } else {
    if (typeof payload.classId === 'string' && !payload.classId.trim()) delete payload.classId;
    if (typeof payload.class_id === 'string' && !payload.class_id.trim()) delete payload.class_id;
    if (typeof payload.characterClass === 'string' && !payload.characterClass.trim()) {
      delete payload.characterClass;
    }
  }
  payload.gold = Math.max(0, Math.round(payload.gold as number));
  payload.saveRevision = Math.max(1, Math.round(payload.saveRevision as number));

  const guarded: {
    level: number;
    classId?: VpsCharacterClassId;
    class_id?: VpsCharacterClassId;
    characterClass?: VpsCharacterClassId;
    payload: Record<string, unknown>;
  } = {
    level: resolvedLevel,
    ...(resolvedClass
      ? {
          classId: resolvedClass,
          class_id: resolvedClass,
          characterClass: resolvedClass,
        }
      : {}),
    payload,
  };

  const payloadKeys = Object.keys(payload);
  const rootKeys = Object.keys(guarded);
  console.log(
    `[mp-patch] guardCharacterPatch class=${resolvedClass ?? '(omitted)'} -> root: [${rootKeys.join(', ')}] | payload: [${payloadKeys.join(', ')}]`,
  );

  if (payloadKeys.length === 0) {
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
    class_id?: string;
    characterClass?: string;
    payload?: Record<string, unknown>;
  },
): Promise<XverMutateCharacterResponse> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setXverSyncOffline('browser_offline');
    throw new XverCharacterApiError(XVER_DISCONNECTED_MESSAGE, 0, 'offline');
  }
  const guarded = guardCharacterPatch(patch, user, slotId);
  try {
    const res = await requestXverApi<XverMutateCharacterResponse>(
      user,
      `/api/characters/${encodeURIComponent(slotId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(guarded),
      },
    );
    console.log(`[mp-patch] ${slotId} 200 OK -> revision: ${res.revision}`);
    return res;
  } catch (err) {
    if (err instanceof XverCharacterApiError) {
      console.warn(`[mp-patch] ${slotId} PATCH status: ${err.status} code: ${err.code} msg: ${err.message}`);
    } else {
      console.warn(`[mp-patch] ${slotId} error:`, err);
    }
    throw err;
  }
}

export async function xverUpdateCharacter(
  user: User,
  slotId: CharacterSlotId,
  payload: {
    data: Record<string, unknown>;
    classId?: string;
    class_id?: string;
    characterClass?: string;
    preserveServerCash?: boolean;
    lockName?: boolean;
    displayName?: string;
    setActive?: boolean;
  },
): Promise<XverMutateCharacterResponse> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setXverSyncOffline('browser_offline');
    throw new XverCharacterApiError(XVER_DISCONNECTED_MESSAGE, 0, 'offline');
  }
  const outgoing = normalizePutCharacterPayload(slotId, payload);
  return requestXverApi<XverMutateCharacterResponse>(
    user,
    `/api/characters/${encodeURIComponent(slotId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(outgoing),
    },
  );
}

export function patchCharacterProgressKeepalive(
  user: User,
  slotId: CharacterSlotId,
  patch: {
    level?: number;
    classId?: string;
    class_id?: string;
    characterClass?: string;
    payload?: Record<string, unknown>;
  },
  callbacks?: {
    onSuccess?: (res: XverMutateCharacterResponse) => void;
    onError?: (err: unknown) => void;
  },
): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setXverSyncOffline('browser_offline');
    callbacks?.onError?.(new XverCharacterApiError(XVER_DISCONNECTED_MESSAGE, 0, 'offline'));
    return false;
  }
  const token = getCachedTokenForKeepalive(user.uid);
  if (!token) {
    console.warn(`[mp-patch] ${slotId} keepalive skipped: missing cached token for ${user.uid}`);
    return false;
  }
  let guarded: ReturnType<typeof guardCharacterPatch>;
  try {
    guarded = guardCharacterPatch(patch, user, slotId);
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
          const errText = await res.text().catch(() => '');
          if (res.status >= 500) {
            setXverSyncOffline(`PATCH HTTP ${res.status}`);
          } else {
            setXverSyncOnline();
          }
          console.warn(`[mp-patch] ${slotId} keepalive PATCH HTTP ${res.status}: ${errText}`);
          callbacks?.onError?.(
            new XverCharacterApiError(
              res.status >= 500 ? XVER_DISCONNECTED_MESSAGE : `HTTP ${res.status}: ${errText}`,
              res.status,
              `http_${res.status}`,
            ),
          );
          return;
        }
        const json = (await res.json()) as XverMutateCharacterResponse;
        setXverSyncOnline();
        console.log(`[mp-patch] ${slotId} saved (keepalive)`);
        callbacks?.onSuccess?.(json);
      })
      .catch((err) => {
        setXverSyncOffline(err instanceof Error ? err.message : 'keepalive_error');
        console.warn(`[mp-patch] ${slotId} error (keepalive):`, err);
        callbacks?.onError?.(err);
      });
    return true;
  } catch (err) {
    setXverSyncOffline(err instanceof Error ? err.message : 'keepalive_dispatch_error');
    console.warn(`[mp-patch] ${slotId} keepalive dispatch error:`, err);
    callbacks?.onError?.(err);
    return false;
  }
}

export function xverUpdateCharacterKeepalive(
  user: User,
  slotId: CharacterSlotId,
  payload: {
    data: Record<string, unknown>;
    classId?: string;
    class_id?: string;
    characterClass?: string;
    preserveServerCash?: boolean;
  },
  callbacks?: {
    onSuccess?: (res: XverMutateCharacterResponse) => void;
    onError?: (err: unknown) => void;
  },
): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setXverSyncOffline('browser_offline');
    callbacks?.onError?.(new XverCharacterApiError(XVER_DISCONNECTED_MESSAGE, 0, 'offline'));
    return false;
  }
  const token = getCachedTokenForKeepalive(user.uid);
  if (!token) {
    return false;
  }
  const outgoing = normalizePutCharacterPayload(slotId, payload);
  const url = buildGameServerUrl(`/api/characters/${encodeURIComponent(slotId)}`);
  try {
    void fetch(url, {
      method: 'PUT',
      keepalive: true,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(outgoing),
    })
      .then(async (res) => {
        if (!res.ok) {
          if (res.status >= 500) {
            setXverSyncOffline(`PUT HTTP ${res.status}`);
          } else {
            setXverSyncOnline();
          }
          callbacks?.onError?.(
            new XverCharacterApiError(
              res.status >= 500 ? XVER_DISCONNECTED_MESSAGE : `HTTP ${res.status}`,
              res.status,
              `http_${res.status}`,
            ),
          );
          return;
        }
        const json = (await res.json()) as XverMutateCharacterResponse;
        setXverSyncOnline();
        console.log(`[mp-patch] ${slotId} saved (PUT keepalive)`);
        callbacks?.onSuccess?.(json);
      })
      .catch((err) => {
        setXverSyncOffline(err instanceof Error ? err.message : 'keepalive_put_error');
        callbacks?.onError?.(err);
      });
    return true;
  } catch (err) {
    setXverSyncOffline(err instanceof Error ? err.message : 'keepalive_put_dispatch_error');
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
    characterClass?: CharacterClass | VpsCharacterClassId | string;
    classId?: string;
    class_id?: string;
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
  const resolvedClass = resolveFirstCharacterClassId(
    extra.classId,
    extra.class_id,
    extra.characterClass,
    clean.classId,
    clean.class_id,
    clean.characterClass,
  );
  clean.userId = extra.userId;
  clean.slotId = extra.slotId;
  if (resolvedClass) {
    clean.classId = resolvedClass;
    clean.class_id = resolvedClass;
    clean.characterClass = resolvedClass;
  } else {
    if (typeof clean.classId === 'string' && !clean.classId.trim()) delete clean.classId;
    if (typeof clean.class_id === 'string' && !clean.class_id.trim()) delete clean.class_id;
    if (typeof clean.characterClass === 'string' && !clean.characterClass.trim()) {
      delete clean.characterClass;
    }
  }
  clean.updatedAt = extra.updatedAt;
  if (extra.createdAt !== undefined) {
    clean.createdAt = extra.createdAt;
  }
  return clean;
}

export type { PlayerSaveData };
