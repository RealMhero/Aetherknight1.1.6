/**
 * Legacy Save API Configuration (Disabled by Default).
 *
 * Character accounts, slots (0/4), levels, and items use Firebase Auth + Firestore
 * directly (with local fallback). The VPS (`ws.aetherknight.online`) only serves
 * WebSocket (`/ws`) and Health Check (`/health`) — no Save API routes.
 *
 * Set `VITE_SAVE_API_URL` / `SAVE_API_URL` explicitly only if re-enabling a
 * separate external Save API in the future.
 */

export const DEFAULT_SAVE_API_URL = '';
export const DEFAULT_SAVE_API_KEY = '';
export const SAVE_API_PROXY_BASE = '/api/save-proxy';

function readEnvVar(...names: string[]): string {
  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, unknown>)
      : undefined;
  const nodeEnv =
    typeof process !== 'undefined' && process.env
      ? (process.env as Record<string, unknown>)
      : undefined;

  for (const name of names) {
    const fromVite = viteEnv?.[name];
    if (typeof fromVite === 'string' && fromVite.trim()) {
      return fromVite.trim();
    }
    const fromNode = nodeEnv?.[name];
    if (typeof fromNode === 'string' && fromNode.trim()) {
      return fromNode.trim();
    }
  }
  return '';
}

const resolvedUrl = readEnvVar('VITE_SAVE_API_URL', 'SAVE_API_URL').replace(/\/+$/, '');
const resolvedKey = readEnvVar('VITE_SAVE_API_KEY', 'SAVE_API_KEY', 'AK_API_KEY', 'VITE_AK_API_KEY');

export const SAVE_API_URL: string = resolvedUrl;
export const SAVE_API_KEY: string = resolvedKey;

export interface SaveApiEndpointConfig {
  enabled: boolean;
  mode: 'direct' | 'proxy' | 'disabled';
  baseUrl: string;
  apiKey: string;
}

export function resetSaveApiConfigCache(): void {
  // No-op: config resolves deterministically from env vars
}

export function getDirectSaveApiConfig(): SaveApiEndpointConfig {
  if (!SAVE_API_URL) {
    return {
      enabled: false,
      mode: 'disabled',
      baseUrl: '',
      apiKey: '',
    };
  }
  return {
    enabled: true,
    mode: 'direct',
    baseUrl: SAVE_API_URL,
    apiKey: SAVE_API_KEY,
  };
}

export async function resolveSaveApiConfig(): Promise<SaveApiEndpointConfig> {
  return getDirectSaveApiConfig();
}
