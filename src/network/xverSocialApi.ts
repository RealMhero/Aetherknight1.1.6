import { buildGameServerUrl } from '../config/gameServerConfig.ts';
import { normalizeCharacterClassId, sanitizeErrorTextNoHtml } from '../firebase/xverCharacterApi.ts';
import type { CharacterClass } from '../game/mapData.ts';

export interface XverFriendRecord {
  id: string;
  uid?: string;
  name: string;
  characterClass?: CharacterClass;
  level?: number;
  online?: boolean;
  mapId?: string;
  addedAt?: number;
}

export interface XverSocialResponse {
  ok: boolean;
  status: number;
  message: string;
  code?: string;
  raw?: Record<string, unknown>;
}

export interface XverSocialTargetPayload {
  targetUid?: string;
  targetId?: string;
  targetName?: string;
  fromUid?: string;
  fromSlotId?: string;
  fromName?: string;
}

function createSocialIdempotencyKey(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

function toPlayableClassIfValid(rawClass: unknown): CharacterClass | undefined {
  const norm = normalizeCharacterClassId(rawClass);
  if (norm === 'knight' || norm === 'elf' || norm === 'mage' || norm === 'assassin') {
    return norm;
  }
  if (norm === 'demon_tamer') {
    return 'assassin';
  }
  return undefined;
}

async function parseJsonOrTextSafe(
  res: Response,
): Promise<{ json: Record<string, unknown> | null; cleanText: string }> {
  const rawText = await res.text().catch(() => '');
  let json: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        json = parsed as Record<string, unknown>;
      }
    } catch {
      json = null;
    }
  }
  const msgCandidate =
    (typeof json?.message === 'string' && json.message.trim()) ||
    (typeof json?.error === 'string' && json.error.trim()) ||
    (typeof json?.reason === 'string' && json.reason.trim()) ||
    rawText;
  const cleanText = sanitizeErrorTextNoHtml(msgCandidate, res.status, res.statusText);
  return { json, cleanText };
}

function normalizeFriendEntry(raw: unknown): XverFriendRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const uid =
    typeof row.uid === 'string' && row.uid.trim()
      ? row.uid.trim()
      : typeof row.friendUid === 'string' && row.friendUid.trim()
        ? row.friendUid.trim()
        : undefined;
  const id =
    (typeof row.id === 'string' && row.id.trim()) ||
    (typeof row.friendId === 'string' && row.friendId.trim()) ||
    uid ||
    '';
  const name =
    (typeof row.displayName === 'string' && row.displayName.trim()) ||
    (typeof row.name === 'string' && row.name.trim()) ||
    (typeof row.friendName === 'string' && row.friendName.trim()) ||
    '';
  if (!id || !name) return null;
  const characterClass = toPlayableClassIfValid(
    row.classId ?? row.class_id ?? row.characterClass,
  );
  const rawLevel = Number(row.level);
  const level = Number.isFinite(rawLevel) && rawLevel >= 1 ? Math.round(rawLevel) : undefined;
  const mapId =
    typeof row.mapId === 'string' && row.mapId.trim() ? row.mapId.trim() : undefined;
  const rawAdded = Number(row.addedAt ?? row.createdAt);
  const addedAt = Number.isFinite(rawAdded) && rawAdded > 0 ? Math.round(rawAdded) : undefined;
  return {
    id,
    ...(uid ? { uid } : {}),
    name,
    ...(characterClass ? { characterClass } : {}),
    ...(level !== undefined ? { level } : {}),
    ...(typeof row.online === 'boolean' ? { online: row.online } : {}),
    ...(mapId ? { mapId } : {}),
    ...(addedAt !== undefined ? { addedAt } : {}),
  };
}

export async function fetchXverFriends(
  idToken: string,
  signal?: AbortSignal,
): Promise<{ ok: boolean; friends: XverFriendRecord[]; status: number; message?: string }> {
  const token = idToken.trim();
  if (!token) {
    return { ok: false, friends: [], status: 401, message: 'ยังไม่ได้เข้าสู่ระบบ' };
  }
  try {
    const res = await fetch(buildGameServerUrl('/api/friends'), {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const { json, cleanText } = await parseJsonOrTextSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        friends: [],
        status: res.status,
        message: cleanText || `HTTP ${res.status}`,
      };
    }
    const rawList = Array.isArray(json?.friends)
      ? json.friends
      : Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json?.rows)
          ? json.rows
          : [];
    const friends = rawList
      .map((entry) => normalizeFriendEntry(entry))
      .filter((entry): entry is XverFriendRecord => entry !== null);
    return { ok: true, friends, status: res.status };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'network_error';
    return {
      ok: false,
      friends: [],
      status: 0,
      message: sanitizeErrorTextNoHtml(msg, 0),
    };
  }
}

async function postXverSocialAction(
  path: string,
  idToken: string,
  idempotencyPrefix: string,
  payload: XverSocialTargetPayload,
  defaultSuccessMessage: string,
): Promise<XverSocialResponse> {
  const token = idToken.trim();
  if (!token) {
    return { ok: false, status: 401, message: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ', code: 'unauthorized' };
  }
  try {
    const bodyPayload: Record<string, unknown> = {
      ...(payload.targetUid ? { targetUid: payload.targetUid } : {}),
      ...(payload.targetId ? { targetId: payload.targetId } : {}),
      ...(payload.targetName ? { targetName: payload.targetName } : {}),
      ...(payload.fromUid ? { fromUid: payload.fromUid } : {}),
      ...(payload.fromSlotId ? { fromSlotId: payload.fromSlotId } : {}),
      ...(payload.fromName ? { fromName: payload.fromName } : {}),
    };
    const res = await fetch(buildGameServerUrl(path), {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': createSocialIdempotencyKey(idempotencyPrefix),
      },
      body: JSON.stringify(bodyPayload),
    });
    const { json, cleanText } = await parseJsonOrTextSafe(res);
    const code = typeof json?.code === 'string' ? json.code : `http_${res.status}`;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message: cleanText || `HTTP ${res.status}`,
        code,
        ...(json ? { raw: json } : {}),
      };
    }
    const ok = json?.ok !== false;
    const msg =
      (typeof json?.message === 'string' && json.message.trim()) ||
      defaultSuccessMessage;
    return {
      ok,
      status: res.status,
      message: msg,
      ...(typeof json?.code === 'string' ? { code: json.code } : {}),
      ...(json ? { raw: json } : {}),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'network_error';
    return {
      ok: false,
      status: 0,
      message: sanitizeErrorTextNoHtml(msg, 0),
      code: 'network_error',
    };
  }
}

export function sendXverFriendRequest(
  idToken: string,
  payload: XverSocialTargetPayload,
): Promise<XverSocialResponse> {
  return postXverSocialAction(
    '/api/friends/request',
    idToken,
    'ak_friend_req',
    payload,
    `ส่งคำขอเป็นเพื่อนไปยัง ${payload.targetName || 'ผู้เล่น'} แล้ว`,
  );
}

export function sendXverPartyInvite(
  idToken: string,
  payload: XverSocialTargetPayload,
): Promise<XverSocialResponse> {
  return postXverSocialAction(
    '/api/party/invite',
    idToken,
    'ak_party_inv',
    payload,
    `ส่งคำเชิญปาร์ตี้ไปยัง ${payload.targetName || 'ผู้เล่น'} แล้ว`,
  );
}

export function sendXverTradeRequest(
  idToken: string,
  payload: XverSocialTargetPayload,
): Promise<XverSocialResponse> {
  return postXverSocialAction(
    '/api/trade/request',
    idToken,
    'ak_trade_req',
    payload,
    `ส่งคำขอแลกเปลี่ยนไปยัง ${payload.targetName || 'ผู้เล่น'} แล้ว`,
  );
}

export function sendXverPvpIntent(
  idToken: string,
  payload: XverSocialTargetPayload,
): Promise<XverSocialResponse> {
  return postXverSocialAction(
    '/api/pvp/intent',
    idToken,
    'ak_pvp_int',
    payload,
    `ส่งคำท้าดวล PvP ไปยัง ${payload.targetName || 'ผู้เล่น'} แล้ว`,
  );
}
