import type { User } from 'firebase/auth';
import { buildGameServerUrl } from '../config/gameServerConfig';
import type { CharacterClass, CharacterSlotId, PlayerSaveData } from '../game/mapData';

export interface XverCharacterApiErrorPayload {
  error?: string;
  message?: string;
  reason?: string;
  code?: string;
  serverRevision?: number;
  revision?: number;
  saveRevision?: number;
  save_revision?: number;
}

export class XverCharacterApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly serverRevision?: number;

  constructor(message: string, status: number, code = 'xver_api_error', serverRevision?: number) {
    super(message);
    this.name = 'XverCharacterApiError';
    this.status = status;
    this.code = code;
    if (typeof serverRevision === 'number' && Number.isFinite(serverRevision) && serverRevision >= 0) {
      this.serverRevision = Math.floor(serverRevision);
    }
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

export function sanitizeErrorTextNoHtml(raw: string, status = 0, statusText = ''): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return status > 0 ? (statusText.trim() || `HTTP ${status}`) : '';
  }
  const looksLikeHtml =
    /^\s*</.test(trimmed) ||
    /<(!doctype|html|head|body|title|h1|h2|div|span|p|pre|script|style|center)\b/i.test(trimmed);
  if (looksLikeHtml) {
    const h1Match = trimmed.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const titleMatch = trimmed.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const extracted = (h1Match?.[1] || titleMatch?.[1] || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);
    if (extracted && !/^\s*</.test(extracted)) {
      return extracted;
    }
    if (statusText.trim()) return statusText.trim().slice(0, 100);
    if (status === 404) return 'not_found';
    if (status === 400) return 'bad_request';
    if (status === 401) return 'unauthorized';
    if (status >= 500) return 'server_error';
    return status > 0 ? `http_${status}` : 'server_error';
  }
  return trimmed.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
}

export function formatXverDisconnectedError(detail?: string | null): string {
  const clean = typeof detail === 'string' ? sanitizeErrorTextNoHtml(detail).slice(0, 180) : '';
  if (!clean) return XVER_DISCONNECTED_MESSAGE;
  if (clean.includes(XVER_DISCONNECTED_MESSAGE)) return clean;
  return `${XVER_DISCONNECTED_MESSAGE} [${clean}]`;
}

export function setXverSyncOffline(reason?: string): void {
  xverSyncState.online = false;
  xverSyncState.pendingSync = true;
  xverSyncState.lastError = formatXverDisconnectedError(reason);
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

const GET_CHARACTERS_COOLDOWN_MS = 1500;
const inFlightLoadCharactersByUid = new Map<string, Promise<XverLoadCharactersResponse>>();
const recentLoadCharactersByUid = new Map<string, { at: number; data: XverLoadCharactersResponse }>();
const latestSaveRevisionByKey = new Map<string, number>();
const latestServerSlotIdByKey = new Map<string, CharacterSlotId>();
const inFlightPatchBySlot = new Map<string, Promise<unknown>>();
const pendingRevisionAckKeys = new Set<string>();

export function clearCachedXverIdToken(uid?: string): void {
  if (uid) {
    cachedIdTokenByUid.delete(uid);
  } else {
    cachedIdTokenByUid.clear();
  }
}

export function invalidateXverCharactersLoadCache(uid?: string): void {
  if (uid) {
    recentLoadCharactersByUid.delete(uid);
  } else {
    recentLoadCharactersByUid.clear();
  }
}

export function markSlotPendingRevisionAck(
  uid: string,
  slotId: CharacterSlotId | number | string,
): void {
  if (!uid) return;
  try {
    const key = getXverUidSlotKey(uid, slotId);
    pendingRevisionAckKeys.add(key);
    recentLoadCharactersByUid.delete(uid.trim());
  } catch {
    // Ignore invalid slot
  }
}

export function clearSlotPendingRevisionAck(
  uid: string,
  slotId: CharacterSlotId | number | string,
): void {
  if (!uid) return;
  try {
    pendingRevisionAckKeys.delete(getXverUidSlotKey(uid, slotId));
  } catch {
    // Ignore invalid slot
  }
}

export function hasPendingRevisionAck(
  uid?: string,
  slotId?: CharacterSlotId | number | string,
): boolean {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (cleanUid && slotId !== undefined) {
    try {
      return pendingRevisionAckKeys.has(getXverUidSlotKey(cleanUid, slotId));
    } catch {
      return false;
    }
  }
  if (cleanUid) {
    const prefix = `${cleanUid}:`;
    for (const key of pendingRevisionAckKeys) {
      if (key.startsWith(prefix)) return true;
    }
    return false;
  }
  return pendingRevisionAckKeys.size > 0;
}

export function clearXverAccountRuntimeState(uid?: string): void {
  if (uid) {
    cachedIdTokenByUid.delete(uid);
    inFlightLoadCharactersByUid.delete(uid);
    recentLoadCharactersByUid.delete(uid);
    const prefix = `${uid}:`;
    for (const key of Array.from(latestSaveRevisionByKey.keys())) {
      if (key.startsWith(prefix)) latestSaveRevisionByKey.delete(key);
    }
    for (const key of Array.from(latestServerSlotIdByKey.keys())) {
      if (key.startsWith(prefix)) latestServerSlotIdByKey.delete(key);
    }
    for (const key of Array.from(inFlightPatchBySlot.keys())) {
      if (key.startsWith(prefix)) inFlightPatchBySlot.delete(key);
    }
    for (const key of Array.from(pendingRevisionAckKeys)) {
      if (key.startsWith(prefix)) pendingRevisionAckKeys.delete(key);
    }
    return;
  }
  cachedIdTokenByUid.clear();
  inFlightLoadCharactersByUid.clear();
  recentLoadCharactersByUid.clear();
  latestSaveRevisionByKey.clear();
  latestServerSlotIdByKey.clear();
  inFlightPatchBySlot.clear();
  pendingRevisionAckKeys.clear();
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

  const method = (init.method || 'GET').toUpperCase();
  const isMutating = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
  const defaultIdemKey =
    isMutating && !init.headers?.['X-Idempotency-Key'] && !init.headers?.['x-idempotency-key']
      ? createIdempotencyKey(`ak_${method.toLowerCase()}`)
      : null;

  const attempt = async (forceRefresh: boolean): Promise<Response> => {
    const token = await getBearerToken(user, forceRefresh);
    if (!token) {
      throw new XverCharacterApiError(
        'รอการยืนยันตัวตน/ล็อกอิน Firebase (HTTP 401: missing_token)',
        401,
        'missing_token',
      );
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
          ...(defaultIdemKey ? { 'X-Idempotency-Key': defaultIdemKey } : {}),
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
      console.warn(`[XVerAPI] ${method} ${url} -> HTTP 401, retrying with refreshed Firebase ID token...`);
      res = await attempt(true);
    }
  } catch (err) {
    if (err instanceof XverCharacterApiError) throw err;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const rawMsg = err instanceof Error ? err.message : String(err ?? '');
    const detail = isAbort
      ? `timeout (${timeoutMs}ms)`
      : `network_error${rawMsg ? `: ${rawMsg}` : ''}`;
    console.error(`[XVerAPI] ${method} ${url} FAILED:`, { detail, err });
    setXverSyncOffline(detail);
    throw new XverCharacterApiError(
      formatXverDisconnectedError(detail),
      0,
      isAbort ? 'timeout' : 'network_error',
    );
  }

  let body: (T & XverCharacterApiErrorPayload) | null = null;
  let rawText = '';
  try {
    rawText = await res.text();
    body = rawText ? (JSON.parse(rawText) as T & XverCharacterApiErrorPayload) : null;
  } catch {
    body = null;
  }

  if (!res.ok) {
    const bodyErr =
      body && typeof body.error === 'string' && body.error.trim()
        ? sanitizeErrorTextNoHtml(body.error.trim(), res.status, res.statusText)
        : body && typeof body.message === 'string' && body.message.trim()
          ? sanitizeErrorTextNoHtml(body.message.trim(), res.status, res.statusText)
          : body && typeof body.reason === 'string' && body.reason.trim()
            ? sanitizeErrorTextNoHtml(body.reason.trim(), res.status, res.statusText)
            : '';
    const snippet = rawText ? sanitizeErrorTextNoHtml(rawText, res.status, res.statusText) : '';
    const serverDetail = bodyErr || snippet || (res.statusText ? res.statusText.trim() : `HTTP ${res.status}`);
    const httpDetail = `HTTP ${res.status}: ${serverDetail}`;
    const code = body && typeof body.code === 'string' ? body.code : `http_${res.status}`;
    const rawServerRev = body
      ? body.serverRevision ?? body.revision ?? body.saveRevision ?? body.save_revision
      : undefined;
    const serverRevision =
      typeof rawServerRev === 'number' && Number.isFinite(rawServerRev) && rawServerRev >= 0
        ? Math.floor(rawServerRev)
        : undefined;
    if (res.status === 409) {
      // Expected optimistic-lock conflict; caller retries automatically with serverRevision + 1.
      console.warn(`[XVerAPI] ${method} ${url} -> ${httpDetail}`, { status: res.status, code, serverRevision });
    } else {
      console.error(`[XVerAPI] ${method} ${url} -> ${httpDetail}`, { status: res.status, code, body: body ?? serverDetail });
    }
    if (res.status === 401) {
      // Do NOT lock the app into fake offline mode when waiting for login/token refresh.
      setXverSyncOnline();
      throw new XverCharacterApiError(
        `รอการยืนยันตัวตน/ล็อกอิน Firebase (${httpDetail})`,
        401,
        code,
        serverRevision,
      );
    }
    if (res.status >= 500) {
      setXverSyncOffline(httpDetail);
      throw new XverCharacterApiError(formatXverDisconnectedError(httpDetail), res.status, code, serverRevision);
    }
    setXverSyncOnline();
    throw new XverCharacterApiError(httpDetail, res.status, code, serverRevision);
  }

  if (!body) {
    if (method === 'DELETE' || res.status === 204) {
      setXverSyncOnline();
      return ({ ok: true, deleted: true, serverTime: Date.now() } as unknown) as T;
    }
    throw new XverCharacterApiError('ข้อมูลตอบกลับจากเซิร์ฟเวอร์ XVer ไม่ถูกต้อง (invalid_json)', res.status, 'invalid_json');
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
  const revCandidates = [
    rawEntry.saveRevision,
    rawEntry.revision,
    rawEntry.save_revision,
    rawEntry.serverRevision,
    payload.saveRevision,
    payload.revision,
    payload.save_revision,
  ]
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v >= 0);
  const saveRevision = revCandidates.length > 0 ? Math.floor(Math.max(...revCandidates)) : 0;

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
    ...(saveRevision > 0 ? { saveRevision, revision: saveRevision } : {}),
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

function extractUidFromJwt(token: string): string {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return '';
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const jsonStr =
      typeof atob === 'function'
        ? atob(`${b64}${pad}`)
        : Buffer.from(`${b64}${pad}`, 'base64').toString('utf8');
    const claims = JSON.parse(jsonStr) as { user_id?: unknown; sub?: unknown; uid?: unknown };
    const candidate = claims.user_id ?? claims.sub ?? claims.uid;
    return typeof candidate === 'string' ? candidate.trim() : '';
  } catch {
    return '';
  }
}

function syncTrackedRevisionsFromLoadResponse(uidHint: string, normalized: XverLoadCharactersResponse): void {
  const uid = (uidHint || normalized.user?.uid || '').trim();
  if (!uid) return;
  for (let slotNum = 1; slotNum <= 4; slotNum++) {
    const key = `${uid}:${slotNum}`;
    const slotKey = SLOT_INDEX_TO_KEY[slotNum - 1];
    const entry = normalized.characters?.[slotNum - 1] ?? null;
    const rawSlot = entry?.payload ?? normalized.slots?.[slotKey];
    if (!rawSlot || typeof rawSlot !== 'object') {
      latestSaveRevisionByKey.delete(key);
      latestServerSlotIdByKey.delete(key);
      continue;
    }
    const revCandidates = [
      (entry as Record<string, unknown> | null)?.saveRevision,
      (entry as Record<string, unknown> | null)?.revision,
      (entry as Record<string, unknown> | null)?.save_revision,
      rawSlot.saveRevision,
      rawSlot.revision,
      rawSlot.save_revision,
      rawSlot.serverRevision,
    ]
      .map((v) => Number(v))
      .filter((v) => Number.isFinite(v) && v >= 0);
    const rev = revCandidates.length > 0 ? Math.floor(Math.max(...revCandidates)) : 0;
    recordTrackedSaveRevision(uid, slotNum, rev, entry?.slotKey ?? rawSlot.slotId ?? slotKey);
  }
}

/**
 * Single Source of Truth loader for character slots 1–4 from SQLite (`GET /api/characters`).
 * Enforces per-uid in-flight deduplication and a minimum 1.5s cooldown unless `options.force` is true.
 */
export async function syncCharacterSlots(
  apiBase: string,
  idToken: string,
  setSlots?: (
    slots: Array<XverNormalizedCharacter | null>,
    meta: XverLoadCharactersResponse,
  ) => void,
  options?: { uid?: string; force?: boolean },
): Promise<XverLoadCharactersResponse> {
  if (!idToken) {
    setXverSyncOnline();
    throw new XverCharacterApiError(
      'รอการยืนยันตัวตน/ล็อกอิน Firebase (HTTP 401: missing_token)',
      401,
      'missing_token',
    );
  }
  const cleanBase = apiBase.replace(/\/+$/, '');
  const uidHint = (options?.uid ?? extractUidFromJwt(idToken)).trim();
  const dedupKey = uidHint || `__base__:${cleanBase}`;

  const mustBypassCooldown = Boolean(options?.force) || (uidHint ? hasPendingRevisionAck(uidHint) : false);
  if (!mustBypassCooldown) {
    const recent = recentLoadCharactersByUid.get(dedupKey);
    if (recent && Date.now() - recent.at < GET_CHARACTERS_COOLDOWN_MS) {
      if (uidHint) {
        syncTrackedRevisionsFromLoadResponse(uidHint, recent.data);
      }
      setSlots?.(recent.data.characters, recent.data);
      return recent.data;
    }
    const existing = inFlightLoadCharactersByUid.get(dedupKey);
    if (existing) {
      const data = await existing;
      setSlots?.(data.characters, data);
      return data;
    }
  } else if (uidHint && hasPendingRevisionAck(uidHint)) {
    recentLoadCharactersByUid.delete(dedupKey);
  }

  const runFetch = async (): Promise<XverLoadCharactersResponse> => {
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
      const rawMsg = err instanceof Error ? err.message : String(err ?? '');
      const detail = isAbort
        ? 'timeout (12000ms)'
        : `network_error${rawMsg ? `: ${sanitizeErrorTextNoHtml(rawMsg)}` : ''}`;
      console.error(`[XVerAPI] GET ${cleanBase}/api/characters FAILED:`, { detail, err });
      setXverSyncOffline(detail);
      throw new XverCharacterApiError(
        formatXverDisconnectedError(detail),
        0,
        isAbort ? 'timeout' : 'network_error',
      );
    } finally {
      globalThis.clearTimeout(timer);
    }

    let rawText = '';
    let rawBody: unknown = null;
    try {
      rawText = await res.text();
      rawBody = rawText ? (JSON.parse(rawText) as unknown) : null;
    } catch {
      rawBody = null;
    }

    if (!res.ok) {
      const errObj = rawBody && typeof rawBody === 'object' ? (rawBody as XverCharacterApiErrorPayload) : null;
      const bodyMsg =
        errObj && typeof errObj.error === 'string' && errObj.error.trim()
          ? sanitizeErrorTextNoHtml(errObj.error.trim(), res.status, res.statusText)
          : errObj && typeof errObj.message === 'string' && errObj.message.trim()
            ? sanitizeErrorTextNoHtml(errObj.message.trim(), res.status, res.statusText)
            : '';
      const msg =
        bodyMsg ||
        sanitizeErrorTextNoHtml(rawText, res.status, res.statusText) ||
        `HTTP ${res.status}`;
      const httpDetail = `HTTP ${res.status}: ${msg}`;
      const code = errObj && typeof errObj.code === 'string' ? errObj.code : `http_${res.status}`;
      if (res.status === 401) {
        console.warn(`[XVerAPI] GET ${cleanBase}/api/characters -> ${httpDetail} (waiting for token)`, { status: res.status, code });
        setXverSyncOnline();
        throw new XverCharacterApiError(
          `รอการยืนยันตัวตน/ล็อกอิน Firebase (${httpDetail})`,
          401,
          code,
        );
      }
      console.error(`[XVerAPI] GET ${cleanBase}/api/characters -> ${httpDetail}`, { status: res.status, code });
      if (res.status >= 500) {
        setXverSyncOffline(httpDetail);
        throw new XverCharacterApiError(formatXverDisconnectedError(httpDetail), res.status, code);
      }
      setXverSyncOnline();
      throw new XverCharacterApiError(httpDetail, res.status, code);
    }

    setXverSyncOnline();
    const normalized = normalizeXverCharactersPayload(rawBody);
    const effectiveUid = (uidHint || normalized.user?.uid || '').trim();
    if (effectiveUid) {
      syncTrackedRevisionsFromLoadResponse(effectiveUid, normalized);
      recentLoadCharactersByUid.set(effectiveUid, { at: Date.now(), data: normalized });
    } else {
      recentLoadCharactersByUid.set(dedupKey, { at: Date.now(), data: normalized });
    }
    return normalized;
  };

  const promise = runFetch();
  inFlightLoadCharactersByUid.set(dedupKey, promise);
  try {
    const normalized = await promise;
    setSlots?.(normalized.characters, normalized);
    return normalized;
  } finally {
    if (inFlightLoadCharactersByUid.get(dedupKey) === promise) {
      inFlightLoadCharactersByUid.delete(dedupKey);
    }
  }
}

export async function xverLoadCharacters(
  user: User,
  options?: { force?: boolean },
): Promise<XverLoadCharactersResponse> {
  const uid = user.uid.trim();
  const mustBypassCooldown = Boolean(options?.force) || hasPendingRevisionAck(uid);
  if (!mustBypassCooldown) {
    const recent = recentLoadCharactersByUid.get(uid);
    if (recent && Date.now() - recent.at < GET_CHARACTERS_COOLDOWN_MS) {
      syncTrackedRevisionsFromLoadResponse(uid, recent.data);
      return recent.data;
    }
    const existing = inFlightLoadCharactersByUid.get(uid);
    if (existing) {
      return existing;
    }
  } else if (hasPendingRevisionAck(uid)) {
    recentLoadCharactersByUid.delete(uid);
  }

  const runLoad = (async (): Promise<XverLoadCharactersResponse> => {
    const raw = await requestXverApi<unknown>(user, '/api/characters', { method: 'GET' });
    const normalized = normalizeXverCharactersPayload(raw);
    syncTrackedRevisionsFromLoadResponse(uid, normalized);
    recentLoadCharactersByUid.set(uid, { at: Date.now(), data: normalized });
    return normalized;
  })();

  inFlightLoadCharactersByUid.set(uid, runLoad);
  try {
    return await runLoad;
  } finally {
    if (inFlightLoadCharactersByUid.get(uid) === runLoad) {
      inFlightLoadCharactersByUid.delete(uid);
    }
  }
}

export function toVpsNumericSlot(slotId: CharacterSlotId | number | string): number {
  const num = parseNumericSlotIndex(slotId);
  if (num !== null) return num;
  throw new XverCharacterApiError(`สล็อตตัวละครไม่ถูกต้อง: ${String(slotId)}`, 400, 'invalid_slot_or_uid');
}

export function getXverUidSlotKey(uid: string, slotId: CharacterSlotId | number | string): string {
  return `${uid}:${toVpsNumericSlot(slotId)}`;
}

export function resolveCanonicalServerSlotId(
  rawSlot: unknown,
  fallbackSlot?: CharacterSlotId | number | string,
): CharacterSlotId {
  const num = parseNumericSlotIndex(rawSlot) ?? parseNumericSlotIndex(fallbackSlot) ?? 1;
  return SLOT_INDEX_TO_KEY[num - 1];
}

export function recordTrackedSaveRevision(
  uid: string,
  slotId: CharacterSlotId | number | string,
  revision: unknown,
  serverSlotId?: unknown,
): number {
  if (!uid) return 0;
  let numericSlot: number;
  try {
    numericSlot = toVpsNumericSlot(slotId);
  } catch {
    return 0;
  }
  const key = `${uid}:${numericSlot}`;
  const canonical = resolveCanonicalServerSlotId(serverSlotId, numericSlot);
  latestServerSlotIdByKey.set(key, canonical);
  const parsed = Number(revision);
  const prev = latestSaveRevisionByKey.get(key) ?? 0;
  if (Number.isFinite(parsed) && parsed >= 0) {
    const next = Math.max(prev, Math.floor(parsed));
    latestSaveRevisionByKey.set(key, next);
    return next;
  }
  return prev;
}

export function syncTrackedSaveRevisionFromServer(
  uid: string,
  slotId: CharacterSlotId | number | string,
  serverRevision: unknown,
  serverSlotId?: unknown,
): number {
  if (!uid) return 0;
  let numericSlot: number;
  try {
    numericSlot = toVpsNumericSlot(slotId);
  } catch {
    return 0;
  }
  const key = `${uid}:${numericSlot}`;
  const canonical = resolveCanonicalServerSlotId(serverSlotId, numericSlot);
  latestServerSlotIdByKey.set(key, canonical);
  const parsed = Number(serverRevision);
  if (Number.isFinite(parsed) && parsed >= 0) {
    const next = Math.floor(parsed);
    latestSaveRevisionByKey.set(key, next);
    return next;
  }
  return latestSaveRevisionByKey.get(key) ?? 0;
}

export function clearTrackedSaveRevision(
  uid: string,
  slotId: CharacterSlotId | number | string,
): void {
  if (!uid) return;
  try {
    const key = getXverUidSlotKey(uid, slotId);
    latestSaveRevisionByKey.delete(key);
    latestServerSlotIdByKey.delete(key);
    pendingRevisionAckKeys.delete(key);
  } catch {
    // Ignore invalid slotId
  }
}

export function getTrackedSaveRevision(
  uid: string,
  slotId: CharacterSlotId | number | string,
): number {
  if (!uid) return 0;
  try {
    return latestSaveRevisionByKey.get(getXverUidSlotKey(uid, slotId)) ?? 0;
  } catch {
    return 0;
  }
}

export function getTrackedServerSlotId(
  uid: string,
  slotId: CharacterSlotId | number | string,
): CharacterSlotId {
  try {
    const numericSlot = toVpsNumericSlot(slotId);
    const key = `${uid}:${numericSlot}`;
    return latestServerSlotIdByKey.get(key) ?? SLOT_INDEX_TO_KEY[numericSlot - 1];
  } catch {
    return 'slot_1';
  }
}

export async function xverLoadSingleCharacter(
  user: User,
  slotId: CharacterSlotId,
): Promise<XverSingleCharacterResponse> {
  const numericSlot = toVpsNumericSlot(slotId);
  try {
    const single = await requestXverApi<XverSingleCharacterResponse>(
      user,
      `/api/characters/${numericSlot}`,
      { method: 'GET' },
    );
    if (single.character && typeof single.character === 'object') {
      const normalizedEntry = normalizeCharacterEntry(single.character, numericSlot);
      if (normalizedEntry) {
        recordTrackedSaveRevision(
          user.uid,
          numericSlot,
          normalizedEntry.payload.saveRevision ?? normalizedEntry.payload.revision,
          normalizedEntry.slotKey,
        );
        return {
          ...single,
          slotId: normalizedEntry.slotKey,
          character: normalizedEntry.payload,
        };
      }
    }
    return single;
  } catch (err) {
    // Live XVer VPS may expose GET /api/characters without GET /api/characters/:slotId.
    if (err instanceof XverCharacterApiError && err.status === 404) {
      const all = await xverLoadCharacters(user, { force: true });
      const canonicalSlot = SLOT_INDEX_TO_KEY[numericSlot - 1];
      const slotData = all.slots[canonicalSlot] ?? null;
      return {
        ok: true,
        slotId: canonicalSlot,
        character: slotData,
        cash: all.user.cash,
        serverTime: all.serverTime,
      };
    }
    throw err;
  }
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
  const numericSlotForLog = parseNumericSlotIndex(slotId) ?? slotId;
  console.log(`[xverUpdateCharacter] PUT /api/characters/${numericSlotForLog} class ->`, {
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

  const numericSlot = toVpsNumericSlot(payload.slotId);
  const slotKey = getXverUidSlotKey(user.uid, numericSlot);
  return runSerializedSlotPatch(slotKey, async () => {
    const res = await requestXverApi<XverMutateCharacterResponse>(user, '/api/characters', {
      method: 'POST',
      body: JSON.stringify(outgoingBody),
    });
    const normalized = normalizeMutateResponseCharacter(res, payload.slotId);
    invalidateXverCharactersLoadCache(user.uid);
    syncTrackedSaveRevisionFromServer(user.uid, normalized.slotId, normalized.revision, normalized.slotId);
    clearSlotPendingRevisionAck(user.uid, normalized.slotId);
    return normalized;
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

  const resolvedUid =
    typeof _user === 'string'
      ? _user.trim()
      : _user && typeof _user === 'object' && 'uid' in _user && typeof _user.uid === 'string'
        ? _user.uid.trim()
        : typeof payload.userId === 'string'
          ? payload.userId.trim()
          : '';
  const resolvedNumericSlot =
    _slotId ? parseNumericSlotIndex(_slotId) : parseNumericSlotIndex(payload.slotId ?? payload.slot_id);

  if (resolvedNumericSlot !== null) {
    payload.slot_id = resolvedNumericSlot;
  }
  if (resolvedUid && !payload.userId) {
    payload.userId = resolvedUid;
  }
  const trackedRev =
    resolvedUid && resolvedNumericSlot !== null
      ? getTrackedSaveRevision(resolvedUid, resolvedNumericSlot)
      : 0;
  payload.saveRevision = Math.max(1, Math.round(payload.saveRevision as number), trackedRev);

  const guarded: {
    uid?: string;
    slotId?: number;
    slot_id?: number;
    saveRevision: number;
    level: number;
    classId?: VpsCharacterClassId;
    class_id?: VpsCharacterClassId;
    characterClass?: VpsCharacterClassId;
    payload: Record<string, unknown>;
  } = {
    ...(resolvedUid ? { uid: resolvedUid } : {}),
    ...(resolvedNumericSlot !== null ? { slotId: resolvedNumericSlot, slot_id: resolvedNumericSlot } : {}),
    saveRevision: payload.saveRevision as number,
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
    `[mp-patch] guardCharacterPatch slot=${resolvedNumericSlot ?? '(none)'} class=${resolvedClass ?? '(omitted)'} -> root: [${rootKeys.join(', ')}] | payload: [${payloadKeys.join(', ')}]`,
  );

  if (payloadKeys.length === 0) {
    console.error('[mp-patch] BLOCKED empty patch payload {}');
    throw new XverCharacterApiError('Cannot send empty patch payload {}', 400, 'empty_patch');
  }

  return guarded;
}

function runSerializedSlotPatch<T>(slotKey: string, task: () => Promise<T>): Promise<T> {
  const prev = inFlightPatchBySlot.get(slotKey);
  const next = (prev ? prev.catch(() => undefined) : Promise.resolve()).then(task);
  inFlightPatchBySlot.set(slotKey, next);
  return next.finally(() => {
    if (inFlightPatchBySlot.get(slotKey) === next) {
      inFlightPatchBySlot.delete(slotKey);
    }
  });
}

function trackExternalSlotPromise(slotKey: string, promise: Promise<unknown>): void {
  const prev = inFlightPatchBySlot.get(slotKey);
  const tracked = (prev
    ? Promise.allSettled([prev, promise]).then(() => undefined)
    : promise.catch(() => undefined));
  inFlightPatchBySlot.set(slotKey, tracked);
  void tracked.finally(() => {
    if (inFlightPatchBySlot.get(slotKey) === tracked) {
      inFlightPatchBySlot.delete(slotKey);
    }
  });
}

export async function awaitPendingXverSlotWork(
  uid: string,
  slotId?: CharacterSlotId | number | string,
): Promise<void> {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid) return;
  if (slotId !== undefined) {
    let slotKey: string;
    try {
      slotKey = getXverUidSlotKey(cleanUid, slotId);
    } catch {
      return;
    }
    while (inFlightPatchBySlot.has(slotKey)) {
      const p = inFlightPatchBySlot.get(slotKey);
      if (!p) break;
      await p.catch(() => undefined);
    }
    return;
  }
  const prefix = `${cleanUid}:`;
  while (true) {
    const pending: Promise<unknown>[] = [];
    for (const [k, p] of inFlightPatchBySlot.entries()) {
      if (k.startsWith(prefix)) pending.push(p);
    }
    if (pending.length === 0) break;
    await Promise.allSettled(pending);
  }
}

function normalizeMutateResponseCharacter(
  res: XverMutateCharacterResponse,
  fallbackSlotId: CharacterSlotId,
): XverMutateCharacterResponse {
  const rawChar =
    res.character && typeof res.character === 'object' && !Array.isArray(res.character)
      ? res.character
      : {};
  const rawPayload =
    rawChar.payload && typeof rawChar.payload === 'object' && !Array.isArray(rawChar.payload)
      ? (rawChar.payload as Record<string, unknown>)
      : {};
  const normalizedClass = resolveFirstCharacterClassId(
    rawChar.classId,
    rawChar.class_id,
    rawChar.characterClass,
    rawPayload.classId,
    rawPayload.class_id,
    rawPayload.characterClass,
  );
  const slotNum = parseNumericSlotIndex(
    rawChar.slotId ?? rawChar.slot_id ?? res.slotId ?? fallbackSlotId,
  );
  const resolvedSlotKey = slotNum ? SLOT_INDEX_TO_KEY[slotNum - 1] : fallbackSlotId;
  const revCandidates = [
    res.revision,
    rawChar.saveRevision,
    rawChar.revision,
    rawChar.save_revision,
    rawPayload.saveRevision,
    rawPayload.revision,
    rawPayload.save_revision,
  ]
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v >= 0);
  const normalizedRevision = revCandidates.length > 0 ? Math.floor(Math.max(...revCandidates)) : 0;
  const mergedChar: Record<string, unknown> = {
    ...rawPayload,
    ...rawChar,
    slotId: resolvedSlotKey,
    slot_id: slotNum ?? (SLOT_INDEX_TO_KEY.indexOf(resolvedSlotKey) + 1 || 1),
    ...(normalizedRevision > 0 ? { saveRevision: normalizedRevision, revision: normalizedRevision } : {}),
    ...(normalizedClass
      ? {
          classId: normalizedClass,
          class_id: normalizedClass,
          characterClass: normalizedClass,
        }
      : {}),
  };
  return {
    ...res,
    slotId: resolvedSlotKey,
    revision: normalizedRevision || res.revision,
    character: mergedChar,
  };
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
    throw new XverCharacterApiError(formatXverDisconnectedError('browser_offline'), 0, 'offline');
  }
  const numericSlot = toVpsNumericSlot(slotId);
  const slotKey = getXverUidSlotKey(user.uid, numericSlot);
  return runSerializedSlotPatch(slotKey, async () => {
    const guarded = guardCharacterPatch(patch, user, slotId);
    const path = `/api/characters/${numericSlot}`;
    const bodyStr = JSON.stringify(guarded);
    console.log(`[XVerAPI] PATCH ${buildGameServerUrl(path)}`, {
      slotId,
      numericSlot,
      level: guarded.level,
      classId: guarded.classId,
      bytes: bodyStr.length,
      saveRevision: guarded.payload.saveRevision,
    });
    try {
      const rawRes = await requestXverApi<XverMutateCharacterResponse>(user, path, {
        method: 'PATCH',
        body: bodyStr,
      });
      const res = normalizeMutateResponseCharacter(rawRes, slotId);
      invalidateXverCharactersLoadCache(user.uid);
      syncTrackedSaveRevisionFromServer(user.uid, numericSlot, res.revision, res.slotId);
      clearSlotPendingRevisionAck(user.uid, numericSlot);
      console.log(
        `[mp-patch] ${slotKey} 200 OK -> level: ${res.character?.level ?? guarded.level}, classId: ${res.character?.classId ?? guarded.classId}, revision: ${res.revision}`,
      );
      return res;
    } catch (err) {
      if (err instanceof XverCharacterApiError) {
        if (err.status === 409 && typeof err.serverRevision === 'number') {
          syncTrackedSaveRevisionFromServer(user.uid, numericSlot, err.serverRevision, slotId);
        }
        console.warn(`[mp-patch] ${slotKey} PATCH status: ${err.status} code: ${err.code} msg: ${err.message}`);
      } else {
        console.warn(`[mp-patch] ${slotKey} error:`, err);
      }
      throw err;
    }
  });
}

export async function xverPutCharacter(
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
    throw new XverCharacterApiError(formatXverDisconnectedError('browser_offline'), 0, 'offline');
  }
  const numericSlot = toVpsNumericSlot(slotId);
  const slotKey = getXverUidSlotKey(user.uid, numericSlot);
  return runSerializedSlotPatch(slotKey, async () => {
    const outgoing = normalizePutCharacterPayload(slotId, payload);
    const guarded = guardCharacterPatch(
      {
        level: typeof outgoing.data.level === 'number' ? outgoing.data.level : undefined,
        classId: outgoing.classId,
        class_id: outgoing.class_id,
        characterClass: outgoing.characterClass,
        payload: {
          ...outgoing.data,
          ...(payload.preserveServerCash ? { preserveServerCash: true } : {}),
          ...(payload.lockName ? { lockName: true } : {}),
          ...(payload.displayName ? { displayName: payload.displayName } : {}),
          ...(payload.setActive ? { setActive: true } : {}),
        },
      },
      user,
      slotId,
    );
    const path = `/api/characters/${numericSlot}`;
    const bodyStr = JSON.stringify(guarded);
    try {
      const rawRes = await requestXverApi<XverMutateCharacterResponse>(user, path, {
        method: 'PUT',
        body: bodyStr,
      });
      const res = normalizeMutateResponseCharacter(rawRes, slotId);
      invalidateXverCharactersLoadCache(user.uid);
      syncTrackedSaveRevisionFromServer(user.uid, numericSlot, res.revision, res.slotId);
      clearSlotPendingRevisionAck(user.uid, numericSlot);
      return res;
    } catch (err) {
      if (err instanceof XverCharacterApiError && err.status === 404) {
        // Fallback seamlessly to PATCH /api/characters/:slotId when PUT is absent.
        try {
          const rawRes = await requestXverApi<XverMutateCharacterResponse>(user, path, {
            method: 'PATCH',
            body: bodyStr,
          });
          const res = normalizeMutateResponseCharacter(rawRes, slotId);
          invalidateXverCharactersLoadCache(user.uid);
          syncTrackedSaveRevisionFromServer(user.uid, numericSlot, res.revision, res.slotId);
          clearSlotPendingRevisionAck(user.uid, numericSlot);
          return res;
        } catch (patchErr) {
          if (patchErr instanceof XverCharacterApiError && patchErr.status === 409 && typeof patchErr.serverRevision === 'number') {
            syncTrackedSaveRevisionFromServer(user.uid, numericSlot, patchErr.serverRevision, slotId);
          }
          throw patchErr;
        }
      }
      if (err instanceof XverCharacterApiError && err.status === 409 && typeof err.serverRevision === 'number') {
        syncTrackedSaveRevisionFromServer(user.uid, numericSlot, err.serverRevision, slotId);
      }
      throw err;
    }
  });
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
    throw new XverCharacterApiError(formatXverDisconnectedError('browser_offline'), 0, 'offline');
  }
  const numericSlot = toVpsNumericSlot(slotId);
  const slotKey = getXverUidSlotKey(user.uid, numericSlot);
  return runSerializedSlotPatch(slotKey, async () => {
    const outgoing = normalizePutCharacterPayload(slotId, payload);
    const guarded = guardCharacterPatch(
      {
        level: typeof outgoing.data.level === 'number' ? outgoing.data.level : undefined,
        classId: outgoing.classId,
        class_id: outgoing.class_id,
        characterClass: outgoing.characterClass,
        payload: {
          ...outgoing.data,
          ...(payload.preserveServerCash ? { preserveServerCash: true } : {}),
          ...(payload.lockName ? { lockName: true } : {}),
          ...(payload.displayName ? { displayName: payload.displayName } : {}),
          ...(payload.setActive ? { setActive: true } : {}),
        },
      },
      user,
      slotId,
    );
    // Primary update endpoint on XVer VPS: PATCH /api/characters/:slotId (numeric slot 1..4)
    const path = `/api/characters/${numericSlot}`;
    const bodyStr = JSON.stringify(guarded);
    console.log(`[XVerAPI] PATCH ${buildGameServerUrl(path)}`, {
      slotId,
      numericSlot,
      level: guarded.level,
      classId: guarded.classId,
      bytes: bodyStr.length,
      saveRevision: guarded.payload.saveRevision,
    });
    try {
      const rawRes = await requestXverApi<XverMutateCharacterResponse>(user, path, {
        method: 'PATCH',
        body: bodyStr,
      });
      const res = normalizeMutateResponseCharacter(rawRes, slotId);
      invalidateXverCharactersLoadCache(user.uid);
      syncTrackedSaveRevisionFromServer(user.uid, numericSlot, res.revision, res.slotId);
      clearSlotPendingRevisionAck(user.uid, numericSlot);
      console.log(`[XVerAPI] PATCH ${slotKey} 200 OK`, {
        level: res.character?.level ?? guarded.level,
        classId: res.character?.classId ?? guarded.classId,
        revision: res.revision,
        cash: res.cash,
      });
      return res;
    } catch (err) {
      if (err instanceof XverCharacterApiError && err.status === 409 && typeof err.serverRevision === 'number') {
        syncTrackedSaveRevisionFromServer(user.uid, numericSlot, err.serverRevision, slotId);
      }
      throw err;
    }
  });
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

  const numericSlot = toVpsNumericSlot(slotId);
  const slotKey = getXverUidSlotKey(user.uid, numericSlot);
  const url = buildGameServerUrl(`/api/characters/${numericSlot}`);
  const bodyStr = JSON.stringify(guarded);
  const byteLen = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(bodyStr).byteLength : bodyStr.length;
  const useKeepalive = byteLen <= 58_000;
  try {
    const fetchPromise = fetch(url, {
      method: 'PATCH',
      ...(useKeepalive ? { keepalive: true } : {}),
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': createIdempotencyKey('ak_ka_patch'),
      },
      body: bodyStr,
    })
      .then(async (res) => {
        if (!res.ok) {
          const rawErrText = await res.text().catch(() => '');
          let errBody: XverCharacterApiErrorPayload | null = null;
          try {
            errBody = rawErrText ? (JSON.parse(rawErrText) as XverCharacterApiErrorPayload) : null;
          } catch {
            errBody = null;
          }
          const bodyErr =
            errBody && typeof errBody.error === 'string' && errBody.error.trim()
              ? sanitizeErrorTextNoHtml(errBody.error.trim(), res.status, res.statusText)
              : errBody && typeof errBody.message === 'string' && errBody.message.trim()
                ? sanitizeErrorTextNoHtml(errBody.message.trim(), res.status, res.statusText)
                : '';
          const cleanDetail = bodyErr || sanitizeErrorTextNoHtml(rawErrText, res.status, res.statusText) || `HTTP ${res.status}`;
          const rawServerRev = errBody
            ? errBody.serverRevision ?? errBody.revision ?? errBody.saveRevision ?? errBody.save_revision
            : undefined;
          const serverRev =
            typeof rawServerRev === 'number' && Number.isFinite(rawServerRev) && rawServerRev >= 0
              ? Math.floor(rawServerRev)
              : undefined;
          if (res.status === 409 && typeof serverRev === 'number') {
            syncTrackedSaveRevisionFromServer(user.uid, numericSlot, serverRev, slotId);
          }
          if (res.status >= 500) {
            setXverSyncOffline(`PATCH HTTP ${res.status}`);
          } else {
            setXverSyncOnline();
          }
          console.warn(`[mp-patch] ${slotId} keepalive PATCH HTTP ${res.status}: ${cleanDetail}`);
          callbacks?.onError?.(
            new XverCharacterApiError(
              res.status >= 500 ? formatXverDisconnectedError(`HTTP ${res.status}: ${cleanDetail}`) : `HTTP ${res.status}: ${cleanDetail}`,
              res.status,
              errBody && typeof errBody.code === 'string' ? errBody.code : `http_${res.status}`,
              serverRev,
            ),
          );
          return;
        }
        const json = normalizeMutateResponseCharacter(
          (await res.json()) as XverMutateCharacterResponse,
          slotId,
        );
        invalidateXverCharactersLoadCache(user.uid);
        syncTrackedSaveRevisionFromServer(user.uid, numericSlot, json.revision, json.slotId);
        clearSlotPendingRevisionAck(user.uid, numericSlot);
        setXverSyncOnline();
        console.log(`[mp-patch] ${slotId} saved (${useKeepalive ? 'keepalive' : 'async'})`);
        callbacks?.onSuccess?.(json);
      })
      .catch((err) => {
        setXverSyncOffline(err instanceof Error ? err.message : 'keepalive_error');
        console.warn(`[mp-patch] ${slotId} error (keepalive):`, err);
        callbacks?.onError?.(err);
      });
    trackExternalSlotPromise(slotKey, fetchPromise);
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
  const guarded = guardCharacterPatch(
    {
      level: typeof outgoing.data.level === 'number' ? outgoing.data.level : undefined,
      classId: outgoing.classId,
      class_id: outgoing.class_id,
      characterClass: outgoing.characterClass,
      payload: {
        ...outgoing.data,
        ...(payload.preserveServerCash ? { preserveServerCash: true } : {}),
      },
    },
    user,
    slotId,
  );
  const numericSlot = toVpsNumericSlot(slotId);
  const slotKey = getXverUidSlotKey(user.uid, numericSlot);
  const url = buildGameServerUrl(`/api/characters/${numericSlot}`);
  const bodyStr = JSON.stringify(guarded);
  const byteLen = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(bodyStr).byteLength : bodyStr.length;
  // Browsers silently abort fetch({ keepalive: true }) when body > 64KB; fall back cleanly.
  const useKeepalive = byteLen <= 58_000;
  try {
    const fetchPromise = fetch(url, {
      // Live XVer VPS implements PATCH /api/characters/:slotId (PUT returns HTTP 404).
      method: 'PATCH',
      ...(useKeepalive ? { keepalive: true } : {}),
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': createIdempotencyKey('ak_ka_patch'),
      },
      body: bodyStr,
    })
      .then(async (res) => {
        if (!res.ok) {
          const rawErrText = await res.text().catch(() => '');
          let errBody: XverCharacterApiErrorPayload | null = null;
          try {
            errBody = rawErrText ? (JSON.parse(rawErrText) as XverCharacterApiErrorPayload) : null;
          } catch {
            errBody = null;
          }
          const bodyErr =
            errBody && typeof errBody.error === 'string' && errBody.error.trim()
              ? sanitizeErrorTextNoHtml(errBody.error.trim(), res.status, res.statusText)
              : errBody && typeof errBody.message === 'string' && errBody.message.trim()
                ? sanitizeErrorTextNoHtml(errBody.message.trim(), res.status, res.statusText)
                : '';
          const cleanDetail = bodyErr || sanitizeErrorTextNoHtml(rawErrText, res.status, res.statusText) || `HTTP ${res.status}`;
          const rawServerRev = errBody
            ? errBody.serverRevision ?? errBody.revision ?? errBody.saveRevision ?? errBody.save_revision
            : undefined;
          const serverRev =
            typeof rawServerRev === 'number' && Number.isFinite(rawServerRev) && rawServerRev >= 0
              ? Math.floor(rawServerRev)
              : undefined;
          if (res.status === 409 && typeof serverRev === 'number') {
            syncTrackedSaveRevisionFromServer(user.uid, numericSlot, serverRev, slotId);
          }
          if (res.status >= 500) {
            setXverSyncOffline(`PATCH HTTP ${res.status}`);
          } else {
            setXverSyncOnline();
          }
          console.warn(`[mp-patch] ${slotId} PATCH keepalive HTTP ${res.status} (${byteLen}B): ${cleanDetail}`);
          callbacks?.onError?.(
            new XverCharacterApiError(
              res.status >= 500 ? formatXverDisconnectedError(`HTTP ${res.status}: ${cleanDetail}`) : `HTTP ${res.status}: ${cleanDetail}`,
              res.status,
              errBody && typeof errBody.code === 'string' ? errBody.code : `http_${res.status}`,
              serverRev,
            ),
          );
          return;
        }
        const json = normalizeMutateResponseCharacter(
          (await res.json()) as XverMutateCharacterResponse,
          slotId,
        );
        invalidateXverCharactersLoadCache(user.uid);
        syncTrackedSaveRevisionFromServer(user.uid, numericSlot, json.revision, json.slotId);
        clearSlotPendingRevisionAck(user.uid, numericSlot);
        setXverSyncOnline();
        console.log(`[mp-patch] ${slotId} saved (PATCH ${useKeepalive ? 'keepalive' : 'async'}, ${byteLen}B)`);
        callbacks?.onSuccess?.(json);
      })
      .catch((err) => {
        console.warn(`[mp-patch] ${slotId} PATCH keepalive error (${byteLen}B):`, err);
        setXverSyncOffline(err instanceof Error ? err.message : 'keepalive_patch_error');
        callbacks?.onError?.(err);
      });
    trackExternalSlotPromise(slotKey, fetchPromise);
    return useKeepalive;
  } catch (err) {
    setXverSyncOffline(err instanceof Error ? err.message : 'keepalive_patch_dispatch_error');
    callbacks?.onError?.(err);
    return false;
  }
}

export async function xverDeleteCharacter(
  user: User,
  slotId: CharacterSlotId,
): Promise<XverDeleteCharacterResponse> {
  const numericSlot = toVpsNumericSlot(slotId);
  const slotKey = getXverUidSlotKey(user.uid, numericSlot);
  return runSerializedSlotPatch(slotKey, async () => {
    const res = await requestXverApi<XverDeleteCharacterResponse>(
      user,
      `/api/characters/${numericSlot}`,
      { method: 'DELETE' },
    );
    clearTrackedSaveRevision(user.uid, numericSlot);
    invalidateXverCharactersLoadCache(user.uid);
    return res;
  });
}

export async function xverSetActiveSlot(
  user: User,
  slotId: CharacterSlotId,
): Promise<void> {
  const token = await getBearerToken(user, false).catch(() => '');
  if (!token) {
    console.warn(`[XVerAPI] PUT /api/characters/meta/active-slot skipped: waiting for Firebase ID token`);
    return;
  }
  const numericSlot = toVpsNumericSlot(slotId);
  try {
    await requestXverApi<Record<string, unknown>>(user, '/api/characters/meta/active-slot', {
      method: 'PUT',
      body: JSON.stringify({ activeSlotId: numericSlot, slotId: numericSlot, slot_id: numericSlot }),
    });
  } catch (err) {
    if (err instanceof XverCharacterApiError && (err.status === 404 || err.status === 401)) {
      // Non-fatal: 404 when route is absent, 401 when waiting for login/token (do not lock offline).
      console.warn(`[XVerAPI] PUT /api/characters/meta/active-slot -> HTTP ${err.status} (${err.code})`);
      return;
    }
    throw err;
  }
}

export async function xverSaveAccountCash(
  user: User,
  cash: number,
): Promise<XverMetaCashResponse> {
  const token = await getBearerToken(user, false).catch(() => '');
  if (!token) {
    console.warn('[XVerAPI] PUT /api/characters/meta/cash skipped: waiting for Firebase ID token');
    return { ok: true, cash, serverTime: Date.now() };
  }
  try {
    return await requestXverApi<XverMetaCashResponse>(user, '/api/characters/meta/cash', {
      method: 'PUT',
      body: JSON.stringify({ cash }),
    });
  } catch (err) {
    if (err instanceof XverCharacterApiError && err.status === 404) {
      return { ok: true, cash, serverTime: Date.now() };
    }
    if (err instanceof XverCharacterApiError && err.status === 401) {
      console.warn(`[XVerAPI] PUT /api/characters/meta/cash -> HTTP 401 (waiting for login/token)`);
      throw err;
    }
    throw err;
  }
}

export async function xverWipeCharacters(user: User): Promise<XverWipeResponse> {
  const res = await requestXverApi<XverWipeResponse>(user, '/api/characters/wipe', {
    method: 'POST',
  });
  clearXverAccountRuntimeState(user.uid);
  return res;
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
