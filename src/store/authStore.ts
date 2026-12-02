import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { User } from '../api/types';
import { authApi } from '../api/endpoints';
import { syncOneSignalUser } from '../utils/notifications';
import { socketService } from '../services/socketService';
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  setMemoryTokens,
  setStoredTokens,
  clearStoredTokens,
  onAuthFailure,
  getStoredAccessToken as getStorageAccessToken,
  getStoredRefreshToken as getStorageRefreshToken,
} from '../api/tokenStorage';

const USER_KEY = 'materialscan_user_data';
const ONBOARDED_KEY = 'materialscan_onboarded_flag';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isOnboarded: boolean;
  isSplashActive: boolean;

  setAuth: (user: User, accessToken: string, refreshToken: string) => Promise<void>;
  setTokens: (accessToken: string, refreshToken: string) => Promise<void>;
  updateUser: (user: User) => Promise<void>;
  logout: () => Promise<void>;
  setOnboarded: (value: boolean) => Promise<void>;
  finishSplash: () => void;
  loadInitialAuth: () => Promise<{ user: User | null; isAuthenticated: boolean }>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: true,
  isOnboarded: false,
  isSplashActive: true,

  setAuth: async (user: User, accessToken: string, refreshToken: string) => {
    // 1. Immediately update in-memory state so screen navigates instantly
    setMemoryTokens(accessToken, refreshToken);
    set({
      user,
      accessToken,
      refreshToken,
      isAuthenticated: true,
      isLoading: false,
      isSplashActive: false,
    });

    // 2. Persist to SecureStore in parallel (non-blocking)
    setStoredTokens(accessToken, refreshToken);
    SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)).catch(() => {});

    syncOneSignalUser(user);
    socketService.setActiveUser(user);
    socketService.connect(true).then(() => {
      socketService.identify(user.role, user.name, user.id);
    }).catch(() => {});
  },

  setTokens: async (accessToken: string, refreshToken: string) => {
    setMemoryTokens(accessToken, refreshToken);
    set({ accessToken, refreshToken });
    setStoredTokens(accessToken, refreshToken);
  },

  updateUser: async (user: User) => {
    set({ user });
    socketService.setActiveUser(user);
    SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)).catch(() => {});
  },

  logout: async () => {
    const prevRefreshToken = get().refreshToken;

    // 1. Immediately switch UI to logged-out state and stop socket/audio
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
      isSplashActive: false,
    });

    socketService.setActiveUser(null);
    socketService.disconnect();

    // 2. Unregister push token & revoke refresh token BEFORE clearing memory auth header
    await Promise.allSettled([
      syncOneSignalUser(null),
      prevRefreshToken ? authApi.logout(prevRefreshToken) : Promise.resolve(),
    ]);

    // 3. Clear tokens from memory & SecureStore
    setMemoryTokens(null, null);
    clearStoredTokens();
    SecureStore.deleteItemAsync(USER_KEY).catch(() => {});
  },

  setOnboarded: async (value: boolean) => {
    try {
      await SecureStore.setItemAsync(ONBOARDED_KEY, value ? 'true' : 'false');
    } catch {
      // ignore
    }
    set({ isOnboarded: value });
  },

  finishSplash: () => {
    set({ isSplashActive: false, isLoading: false });
  },

  loadInitialAuth: async () => {
    onAuthFailure(() => {
      get().logout();
    });

    try {
      const onboarded = await SecureStore.getItemAsync(ONBOARDED_KEY);
      const accessToken = await getStorageAccessToken();
      const refreshToken = await getStorageRefreshToken();
      const userJson = await SecureStore.getItemAsync(USER_KEY);

      const user = userJson ? (JSON.parse(userJson) as User) : null;
      const isAuthenticated = !!(accessToken && refreshToken && user);

      if (accessToken && refreshToken) {
        setMemoryTokens(accessToken, refreshToken);
      }

      if (user && isAuthenticated) {
        socketService.setActiveUser(user);
        syncOneSignalUser(user);
      } else {
        socketService.setActiveUser(null);
      }

      set({
        isOnboarded: onboarded === 'true',
        user,
        accessToken,
        refreshToken,
        isAuthenticated,
      });

      return { user, isAuthenticated };
    } catch {
      set({
        isOnboarded: false,
        user: null,
        accessToken: null,
        refreshToken: null,
        isAuthenticated: false,
      });
      return { user: null, isAuthenticated: false };
    }
  },
}));

export async function getStoredAccessToken(): Promise<string | null> {
  return getStorageAccessToken();
}

export async function getStoredRefreshToken(): Promise<string | null> {
  return getStorageRefreshToken();
}
