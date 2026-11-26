import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { Appearance } from 'react-native';

export type ThemeMode = 'system' | 'light' | 'dark';

interface ThemeState {
  mode: ThemeMode;
  systemColorScheme: 'light' | 'dark';
  setMode: (mode: ThemeMode) => Promise<void>;
  initTheme: () => Promise<void>;
}

const THEME_KEY = 'materialscan_theme_mode';

export const useThemeStore = create<ThemeState>((set) => ({
  mode: 'light',
  systemColorScheme: Appearance.getColorScheme() === 'dark' ? 'dark' : 'light',

  setMode: async (mode: ThemeMode) => {
    set({ mode });
    try {
      await SecureStore.setItemAsync(THEME_KEY, mode);
    } catch {
      // ignore storage error
    }
  },

  initTheme: async () => {
    try {
      const saved = await SecureStore.getItemAsync(THEME_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        set({ mode: saved });
      } else {
        set({ mode: 'light' });
      }
    } catch {
      set({ mode: 'light' });
    }

    Appearance.addChangeListener(({ colorScheme }) => {
      set({ systemColorScheme: colorScheme === 'dark' ? 'dark' : 'light' });
    });
  },
}));
