/**
 * Save API Configuration for Cloudflare Worker Proxy -> XVer Cloud Server.
 *
 * Reads Environment Variables first (`VITE_SAVE_API_URL`, `SAVE_API_URL`,
 * `VITE_SAVE_API_KEY`, `SAVE_API_KEY`, `AK_API_KEY`). If any value is missing
 * or unreadable in the browser/PWA runtime, immediately falls back to the
 * primary Cloudflare Worker URL and API Key so saving/loading never breaks.
 */

export const DEFAULT_SAVE_API_URL = 'https://aetherknight-save.sova2519.workers.dev';
export const DEFAULT_SAVE_API_KEY = 'ak_live_9f8a7b6c5d4e';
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

const resolvedUrl = (
  readEnvVar('VITE_SAVE_API_URL', 'SAVE_API_URL') || DEFAULT_SAVE_API_URL
).replace(/\/+$/, '');

const resolvedKey =
  readEnvVar('VITE_SAVE_API_KEY', 'SAVE_API_KEY', 'AK_API_KEY', 'VITE_AK_API_KEY') ||
  DEFAULT_SAVE_API_KEY;

export const SAVE_API_URL: string = resolvedUrl;
export const SAVE_API_KEY: string = resolvedKey;

export interface SaveApiEndpointConfig {
  enabled: boolean;
  mode: 'direct' | 'proxy' | 'disabled';
  baseUrl: string;
  apiKey: string;
}

export function resetSaveApiConfigCache(): void {
  // No-op: direct Worker config resolves deterministically with built-in fallback
}

export function getDirectSaveApiConfig(): SaveApiEndpointConfig {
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
