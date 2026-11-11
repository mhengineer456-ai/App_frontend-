import { ScanStatus } from '../api/types';
import { palette } from '../theme/colors';

export interface StatusStyle {
  fg: string;
  bg: string;
  label: string;
}

export function getStatusStyle(status: ScanStatus, isDark: boolean): StatusStyle {
  switch (status) {
    case 'completed':
      return {
        fg: palette.status.completed.fg,
        bg: isDark ? palette.status.completed.bgDark : palette.status.completed.bgLight,
        label: 'Completed',
      };
    case 'in_progress':
      return {
        fg: palette.status.in_progress.fg,
        bg: isDark ? palette.status.in_progress.bgDark : palette.status.in_progress.bgLight,
        label: 'In progress',
      };
    case 'pending':
    default:
      return {
        fg: palette.status.pending.fg,
        bg: isDark ? palette.status.pending.bgDark : palette.status.pending.bgLight,
        label: 'Pending',
      };
  }
}

export const STATUS_OPTIONS: Array<{ value: ScanStatus; label: string; hint: string }> = [
  { value: 'pending', label: 'Pending (Half)', hint: 'Half / Partial Delivery' },
  { value: 'completed', label: 'Completed (Full)', hint: 'Full Delivery' },
];
