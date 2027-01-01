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

export interface XverLoadCharactersResponse {
  ok: true;
  user: XverUserSummary;
  slots: Partial<Record<CharacterSlotId, Record<string, unknown>>>;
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

export async function xverLoadCharacters(user: User): Promise<XverLoadCharactersResponse> {
  return requestXverApi<XverLoadCharactersResponse>(user, '/api/characters', { method: 'GET' });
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
