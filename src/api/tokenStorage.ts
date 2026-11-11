import * as SecureStore from 'expo-secure-store';

export const ACCESS_TOKEN_KEY = 'materialscan_access_token';
export const REFRESH_TOKEN_KEY = 'materialscan_refresh_token';

let cachedAccessToken: string | null = null;
let cachedRefreshToken: string | null = null;
const authFailureListeners: Array<() => void> = [];

export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}

export function setMemoryTokens(access: string | null, refresh: string | null) {
  cachedAccessToken = access;
  cachedRefreshToken = refresh;
}

export async function getStoredAccessToken(): Promise<string | null> {
  if (cachedAccessToken) return cachedAccessToken;
  try {
    cachedAccessToken = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
    return cachedAccessToken;
  } catch {
    return null;
  }
}

export async function getStoredRefreshToken(): Promise<string | null> {
  if (cachedRefreshToken) return cachedRefreshToken;
  try {
    cachedRefreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    return cachedRefreshToken;
  } catch {
    return null;
  }
}

export async function setStoredTokens(accessToken: string, refreshToken: string): Promise<void> {
  cachedAccessToken = accessToken;
  cachedRefreshToken = refreshToken;
  try {
    await Promise.allSettled([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken),
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken),
    ]);
  } catch {}
}

export async function clearStoredTokens(): Promise<void> {
  cachedAccessToken = null;
  cachedRefreshToken = null;
  try {
    await Promise.allSettled([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    ]);
  } catch {}
}

export function onAuthFailure(listener: () => void) {
  authFailureListeners.push(listener);
}

export function notifyAuthFailure() {
  authFailureListeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

