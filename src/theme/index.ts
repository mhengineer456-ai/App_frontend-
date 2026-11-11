import { useThemeStore } from '../store/themeStore';
import { lightColors, darkColors, ThemeColors } from './colors';
import { typography } from './typography';
import { spacing, borderRadius, shadows } from './spacing';

export function useAppTheme(): {
  colors: ThemeColors;
  typography: typeof typography;
  spacing: typeof spacing;
  borderRadius: typeof borderRadius;
  shadows: typeof shadows;
  isDark: boolean;
} {
  const mode = useThemeStore((s) => s.mode);
  const systemColorScheme = useThemeStore((s) => s.systemColorScheme);

  const effectiveDark =
    mode === 'dark' || (mode === 'system' && systemColorScheme === 'dark');

  const colors = effectiveDark ? darkColors : lightColors;

  return {
    colors,
    typography,
    spacing,
    borderRadius,
    shadows,
    isDark: effectiveDark,
  };
}

export * from './colors';
export * from './typography';
export * from './spacing';
