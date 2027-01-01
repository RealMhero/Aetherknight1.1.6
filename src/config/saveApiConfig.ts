/**
 * Player Save API Configuration (System 3 — Isolated from Auth & VPS Server Status).
 *
 * Points to the Save API Worker URL (`https://aetherknight-save.sova2519.workers.dev`
 * by default, overridable via `VITE_SAVE_API_URL` / `SAVE_API_URL`).
 * API key is read strictly from environment variables (`VITE_SAVE_API_KEY`,
 * `SAVE_API_KEY`, `AK_API_KEY`, `VITE_AK_API_KEY`) — never hardcoded in source.
 */

import { buildGameServerUrl } from './gameServerConfig';

export const DEFAULT_SAVE_API_URL = 'https://aetherknight-save.sova2519.workers.dev';
export const DEFAULT_SAVE_API_KEY = '';
export const SAVE_API_PROXY_BASE = buildGameServerUrl('/api/save-proxy');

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

const rawResolvedUrl = (
  readEnvVar('VITE_SAVE_API_URL', 'SAVE_API_URL') || DEFAULT_SAVE_API_URL
).replace(/\/+$/, '');
const resolvedUrl = /^https?:\/\/[^/\s]+/i.test(rawResolvedUrl)
  ? rawResolvedUrl
  : DEFAULT_SAVE_API_URL;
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
