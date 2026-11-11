import { getStatusStyle, STATUS_OPTIONS } from '../src/utils/status';
import { palette } from '../src/theme/colors';

describe('status utility helpers', () => {
  it('returns correct label and colors for completed status in light mode', () => {
    const style = getStatusStyle('completed', false);
    expect(style.label).toBe('Completed');
    expect(style.fg).toBe(palette.status.completed.fg);
    expect(style.bg).toBe(palette.status.completed.bgLight);
  });

  it('returns translucent background for completed status in dark mode', () => {
    const style = getStatusStyle('completed', true);
    expect(style.label).toBe('Completed');
    expect(style.fg).toBe(palette.status.completed.fg);
    expect(style.bg).toBe(palette.status.completed.bgDark);
  });

  it('returns correct label and colors for in_progress status in light mode', () => {
    const style = getStatusStyle('in_progress', false);
    expect(style.label).toBe('In progress');
    expect(style.fg).toBe(palette.status.in_progress.fg);
    expect(style.bg).toBe(palette.status.in_progress.bgLight);
  });

  it('returns translucent background for in_progress status in dark mode', () => {
    const style = getStatusStyle('in_progress', true);
    expect(style.label).toBe('In progress');
    expect(style.fg).toBe(palette.status.in_progress.fg);
    expect(style.bg).toBe(palette.status.in_progress.bgDark);
  });

  it('returns correct label and colors for pending status in light mode', () => {
    const style = getStatusStyle('pending', false);
    expect(style.label).toBe('Pending');
    expect(style.fg).toBe(palette.status.pending.fg);
    expect(style.bg).toBe(palette.status.pending.bgLight);
  });

  it('returns translucent background for pending status in dark mode', () => {
    const style = getStatusStyle('pending', true);
    expect(style.label).toBe('Pending');
    expect(style.fg).toBe(palette.status.pending.fg);
    expect(style.bg).toBe(palette.status.pending.bgDark);
  });

  it('includes all 3 statuses in STATUS_OPTIONS with valid labels', () => {
    expect(STATUS_OPTIONS).toHaveLength(3);
    const values = STATUS_OPTIONS.map((o) => o.value);
    expect(values).toContain('pending');
    expect(values).toContain('in_progress');
    expect(values).toContain('completed');
  });
});
