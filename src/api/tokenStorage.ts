import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export const ACCESS_TOKEN_KEY = 'materialscan_access_token';
export const REFRESH_TOKEN_KEY = 'materialscan_refresh_token';

export async function readStorageItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

export async function writeStorageItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
    } catch {}
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function removeStorageItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem(key);
    } catch {}
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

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
    cachedAccessToken = await readStorageItem(ACCESS_TOKEN_KEY);
    return cachedAccessToken;
  } catch {
    return null;
  }
}

export async function getStoredRefreshToken(): Promise<string | null> {
  if (cachedRefreshToken) return cachedRefreshToken;
  try {
    cachedRefreshToken = await readStorageItem(REFRESH_TOKEN_KEY);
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
      writeStorageItem(ACCESS_TOKEN_KEY, accessToken),
      writeStorageItem(REFRESH_TOKEN_KEY, refreshToken),
    ]);
  } catch {}
}

export async function clearStoredTokens(): Promise<void> {
  cachedAccessToken = null;
  cachedRefreshToken = null;
  try {
    await Promise.allSettled([
      removeStorageItem(ACCESS_TOKEN_KEY),
      removeStorageItem(REFRESH_TOKEN_KEY),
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

