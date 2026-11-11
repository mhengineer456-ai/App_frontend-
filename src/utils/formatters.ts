import { format, formatDistanceToNow, isToday, parseISO } from 'date-fns';

export function formatDateSafe(dateInput: string | Date | undefined | null, pattern = 'MMM d, yyyy h:mm a'): string {
  if (!dateInput) return '';
  try {
    const d = typeof dateInput === 'string' ? parseISO(dateInput) : dateInput;
    return format(d, pattern);
  } catch {
    return String(dateInput);
  }
}

export function formatTimeAgo(dateInput: string | Date | undefined | null): string {
  if (!dateInput) return '';
  try {
    const d = typeof dateInput === 'string' ? parseISO(dateInput) : (dateInput instanceof Date ? dateInput : new Date(dateInput));
    const now = Date.now();
    const diffMs = now - d.getTime();
    if (isNaN(diffMs)) return '';

    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 45) return 'Just now';

    const diffMin = Math.floor(diffSec / 60);
    if (diffMin <= 1) return '1 min ago';
    if (diffMin < 60) return `${diffMin} mins ago`;

    const diffHr = Math.floor(diffMin / 60);
    if (diffHr === 1) return '1 hr ago';
    if (diffHr < 24) return `${diffHr} hrs ago`;

    const diffDays = Math.floor(diffHr / 24);
    if (diffDays === 1) return '1 day ago';
    if (diffDays < 7) return `${diffDays} days ago`;

    return format(d, 'MMM d, h:mm a');
  } catch {
    return String(dateInput);
  }
}

export function isDateToday(dateInput: string | Date | undefined | null): boolean {
  if (!dateInput) return false;
  try {
    const d = typeof dateInput === 'string' ? parseISO(dateInput) : dateInput;
    return isToday(d);
  } catch {
    return false;
  }
}

export function formatShortDate(dateInput: string | Date | undefined | null): string {
  return formatDateSafe(dateInput, 'MMM d');
}

/**
 * Extracts a PO number, Lot number, or RGP number from raw barcode/QR data.
 * Handles:
 * - Web URLs: e.g. "http://192.168.1.177:5173/?action=gate&po=PO-11007&date=16%2F10%2F2026"
 * - Query strings: "?po=PO-11007"
 * - JSON strings: '{"po":"PO-11007"}'
 * - Raw codes: "PO-11007", "11007", "LOT-1001", "RGP-11007"
 */
export function extractPoOrLotFromScan(rawInput: string): string {
  if (!rawInput) return '';
  const raw = rawInput.trim();

  // 1. URL or query string
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.includes('?')) {
    try {
      const url = new URL(raw.startsWith('http') ? raw : 'http://dummy.local/' + raw.replace(/^\/+/, ''));
      const candidateKeys = [
        'po',
        'poNumber',
        'po_number',
        'pono',
        'po_no',
        'lot',
        'lotNumber',
        'lot_number',
        'rgp',
        'rgpNumber',
        'rgp_number',
        'rgp_no',
        'rgpNo',
      ];
      for (const k of candidateKeys) {
        const val = url.searchParams.get(k);
        if (val) return decodeURIComponent(val).trim();
      }

      const segments = url.pathname.split('/').filter(Boolean);
      if (segments.length) {
        const last = decodeURIComponent(segments[segments.length - 1]);
        if (/^(PO-|LOT-|RGP[-/]|\d{4,})/i.test(last)) return last;
      }
    } catch {
      const m = raw.match(/[?&](?:po|poNumber|po_number|pono|po_no|lot|lotNumber|lot_number|rgp|rgpNumber|rgp_number|rgp_no)=([^&#]+)/i);
      if (m) return decodeURIComponent(m[1]).trim();
    }
  }

  // 2. JSON
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const obj = JSON.parse(raw);
      const val = obj.poNumber || obj.po || obj.po_number || obj.lotNumber || obj.lot || obj.rgp || obj.rgpNumber || obj.rgp_number || obj.rgp_no;
      if (val) return String(val).trim();
    } catch {}
  }

  // 3. Regex match for explicit PO-, LOT-, or RGP- / RGP/ pattern in text
  const explicitMatch = raw.match(/(?:PO|LOT|RGP)[-/][A-Za-z0-9_/-]+/i);
  if (explicitMatch) return explicitMatch[0].trim();

  return raw;
}
