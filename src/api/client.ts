import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  getStoredAccessToken,
  getStoredRefreshToken,
  setStoredTokens,
  notifyAuthFailure,
  readStorageItem,
  writeStorageItem,
} from './tokenStorage';
import { ApiErrorPayload, AuthResponse } from './types';

export const PRODUCTION_URL = 'https://app-backend-production-8659c151.up.railway.app';
export const LATEST_PC_IP = PRODUCTION_URL;
const CUSTOM_URL_KEY = 'materialscan_custom_server_url';

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return PRODUCTION_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const isLocal =
    trimmed.startsWith('localhost') ||
    trimmed.startsWith('127.0.0.1') ||
    trimmed.startsWith('10.') ||
    trimmed.startsWith('192.168.');
  return `${isLocal ? 'http' : 'https'}://${trimmed}`;
}

export function resolveDefaultBaseUrl(): string {
  // 1. Explicit environment variable set at build/runtime
  if (process.env.EXPO_PUBLIC_API_URL) {
    return normalizeBaseUrl(process.env.EXPO_PUBLIC_API_URL);
  }

  // 2. In production standalone app, default to Render cloud server
  if (typeof __DEV__ !== 'undefined' && !__DEV__) {
    return PRODUCTION_URL;
  }

  // 3. On local web dev, default to local backend
  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    (window.location?.hostname === 'localhost' || window.location?.hostname === '127.0.0.1')
  ) {
    return 'http://localhost:3000';
  }

  // 4. Auto-detect host IP from Expo Metro bundler connection during local development
  const rawHost =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost ||
    (Constants as any).manifest?.debuggerHost;

  if (rawHost) {
    const hostIp = String(rawHost).split(':')[0].replace(/^[a-z]+:\/\//i, '');
    if (hostIp && hostIp !== 'localhost' && hostIp !== '127.0.0.1') {
      const detectedUrl = `http://${hostIp}:3000`;
      console.log('[API] Auto-detected backend from Expo Metro host:', detectedUrl);
      return detectedUrl;
    }
  }

  // 4. Fallback to production cloud URL
  return PRODUCTION_URL;
}

export const API_BASE_URL = resolveDefaultBaseUrl();

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function setCustomBaseUrl(url: string) {
  const clean = normalizeBaseUrl(url);
  apiClient.defaults.baseURL = clean;
  writeStorageItem(CUSTOM_URL_KEY, clean).catch(() => {});
}

export function resetToLatestIp(): string {
  const target = resolveDefaultBaseUrl() || PRODUCTION_URL;
  setCustomBaseUrl(target);
  return target;
}

export function getActiveBaseUrl(): string {
  return apiClient.defaults.baseURL || API_BASE_URL;
}

// Auto-load saved custom URL on app boot with automatic stale IP migration
readStorageItem(CUSTOM_URL_KEY)
  .then((saved) => {
    if (saved && saved.trim()) {
      const cleanSaved = normalizeBaseUrl(saved);
      const isLocalIp =
        cleanSaved.includes('192.168.') ||
        cleanSaved.includes('10.0.2.2') ||
        cleanSaved.includes('localhost') ||
        cleanSaved.includes('127.0.0.1');
      // In production standalone build OR when EXPO_PUBLIC_API_URL is set, upgrade any saved local LAN IP
      if (isLocalIp && (!__DEV__ || process.env.EXPO_PUBLIC_API_URL)) {
        const prod = resolveDefaultBaseUrl();
        apiClient.defaults.baseURL = prod;
        writeStorageItem(CUSTOM_URL_KEY, prod).catch(() => {});
        console.log('[API] Upgraded local IP to active backend:', prod);
      } else {
        apiClient.defaults.baseURL = cleanSaved;
      }
    }
  })
  .catch(() => {});

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else if (token) {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Request interceptor: Attach access token
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const token = await getStoredAccessToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: Handle 401 auto-refresh with single in-flight queue
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorPayload>) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    if (!originalRequest || !error.response) {
      return Promise.reject(error);
    }

    const is401 = error.response.status === 401;
    const url = originalRequest.url || '';
    const isRefreshEndpoint = url.includes('/auth/refresh');
    const isLoginEndpoint = url.includes('/auth/login');
    const isRegisterEndpoint = url.includes('/auth/register');
    const isLogoutOrBgEndpoint =
      url.includes('/auth/logout') ||
      url.includes('/notifications/fcm-token/unregister') ||
      url.includes('/notifications/location-status');
    const hadAuthHeader = Boolean(originalRequest.headers?.Authorization);

    if (
      is401 &&
      hadAuthHeader &&
      !originalRequest._retry &&
      !isRefreshEndpoint &&
      !isLoginEndpoint &&
      !isRegisterEndpoint &&
      !isLogoutOrBgEndpoint
    ) {
      if (isRefreshing) {
        return new Promise<unknown>((resolve, reject) => {
          failedQueue.push({
            resolve: (token: string) => {
              if (originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${token}`;
              }
              resolve(apiClient(originalRequest));
            },
            reject: (err: unknown) => {
              reject(err);
            },
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const storedRefreshToken = await getStoredRefreshToken();
        if (!storedRefreshToken) {
          throw new Error('No refresh token available');
        }

        // Call raw axios to prevent infinite loops
        const response = await axios.post<AuthResponse>(
          `${getActiveBaseUrl()}/auth/refresh`,
          { refreshToken: storedRefreshToken },
          { headers: { 'Content-Type': 'application/json' }, timeout: 30000 }
        );

        const { accessToken, refreshToken: newRefreshToken } = response.data;

        await setStoredTokens(accessToken, newRefreshToken);

        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        }

        processQueue(null, accessToken);
        isRefreshing = false;

        return apiClient(originalRequest);
      } catch (refreshErr: any) {
        processQueue(refreshErr, null);
        isRefreshing = false;
        const refreshStatus = refreshErr?.response?.status;
        const isMissingToken = refreshErr?.message === 'No refresh token available';
        // Only log out if server explicitly rejected refresh token (401/403) or no refresh token exists;
        // never log out on temporary network/timeout/5xx errors.
        if (isMissingToken || refreshStatus === 401 || refreshStatus === 403) {
          notifyAuthFailure();
        }
        return Promise.reject(refreshErr);
      }
    }

    return Promise.reject(error);
  }
);

export function getErrorMessage(err: unknown, fallback = 'An unexpected error occurred'): string {
  if (axios.isAxiosError(err)) {
    const serverError = err.response?.data as ApiErrorPayload | undefined;
    if (serverError?.error?.message) {
      return serverError.error.message;
    }
    if (err.message) {
      if (err.code === 'ECONNABORTED') return 'Request timed out. Please try again.';
      if (err.message.includes('Network Error')) return 'Cannot reach server. Please check your network or server URL.';
      return err.message;
    }
  }
  if (err instanceof Error) {
    return err.message;
  }
  return fallback;
}
