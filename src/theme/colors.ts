export const palette = {
  primary: '#2F4BFF',
  primaryDeep: '#1B2FB8',
  primaryContainerLight: '#E8ECFF',
  primaryContainerDark: '#232C57',
  secondary: '#00B8A9',
  error: '#F04438',
  white: '#FFFFFF',
  black: '#000000',

  // Status colors
  status: {
    pending: {
      fg: '#F79009',
      bgLight: '#FFF4E0',
      bgDark: 'rgba(247, 144, 9, 0.16)',
      label: 'Pending',
    },
    in_progress: {
      fg: '#2F80ED',
      bgLight: '#E6F0FF',
      bgDark: 'rgba(47, 128, 237, 0.16)',
      label: 'In progress',
    },
    completed: {
      fg: '#12B76A',
      bgLight: '#E3F8EE',
      bgDark: 'rgba(18, 183, 106, 0.16)',
      label: 'Completed',
    },
  },
} as const;

export interface ThemeColors {
  primary: string;
  primaryDeep: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  bg: string;
  surface: string;
  surfaceSubtle: string;
  text: string;
  textSecondary: string;
  border: string;
  error: string;
  isDark: boolean;
  status: {
    pending: { fg: string; bg: string; label: string };
    in_progress: { fg: string; bg: string; label: string };
    completed: { fg: string; bg: string; label: string };
  };
}

export const lightColors: ThemeColors = {
  primary: palette.primary,
  primaryDeep: palette.primaryDeep,
  primaryContainer: palette.primaryContainerLight,
  onPrimaryContainer: palette.primaryDeep,
  secondary: palette.secondary,
  bg: '#F6F8FC',
  surface: '#FFFFFF',
  surfaceSubtle: '#F0F3F9',
  text: '#101828',
  textSecondary: '#667085',
  border: '#E4E7EC',
  error: palette.error,
  isDark: false,
  status: {
    pending: {
      fg: palette.status.pending.fg,
      bg: palette.status.pending.bgLight,
      label: palette.status.pending.label,
    },
    in_progress: {
      fg: palette.status.in_progress.fg,
      bg: palette.status.in_progress.bgLight,
      label: palette.status.in_progress.label,
    },
    completed: {
      fg: palette.status.completed.fg,
      bg: palette.status.completed.bgLight,
      label: palette.status.completed.label,
    },
  },
};

export const darkColors: ThemeColors = {
  primary: '#7C8FFF',
  primaryDeep: palette.primary,
  primaryContainer: palette.primaryContainerDark,
  onPrimaryContainer: '#E8ECFF',
  secondary: palette.secondary,
  bg: '#0E1320',
  surface: '#171D2E',
  surfaceSubtle: '#1F263B',
  text: '#F2F4F7',
  textSecondary: '#94A3B8',
  border: '#2A3147',
  error: palette.error,
  isDark: true,
  status: {
    pending: {
      fg: palette.status.pending.fg,
      bg: palette.status.pending.bgDark,
      label: palette.status.pending.label,
    },
    in_progress: {
      fg: palette.status.in_progress.fg,
      bg: palette.status.in_progress.bgDark,
      label: palette.status.in_progress.label,
    },
    completed: {
      fg: palette.status.completed.fg,
      bg: palette.status.completed.bgDark,
      label: palette.status.completed.label,
    },
  },
};
