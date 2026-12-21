import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { scansApi } from '../api/endpoints';
import { getErrorMessage } from '../api/client';
import { useAppTheme } from '../theme';
import { useToast } from './Toast';
import { downloadPdfReport } from '../utils/pdfExport';
import { formatShortDate } from '../utils/formatters';

interface SheetCompareModalProps {
  visible: boolean;
  onClose: () => void;
}

const DOC_TYPE_PRIORITY: Record<string, number> = {
  PO: 0,
  RGP: 1,
  ZIP: 2,
  DORI: 3,
};

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const SheetCompareModal: React.FC<SheetCompareModalProps> = ({
  visible,
  onClose,
}) => {
  const { colors, isDark } = useAppTheme();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<'gate_missing' | 'out_of_sync' | 'all'>('gate_missing');
  const [docTypeFilter, setDocTypeFilter] = useState<'ALL' | 'PO' | 'RGP' | 'ZIP' | 'DORI'>('ALL');
  const [dateMode, setDateMode] = useState<'all' | 'today' | 'yesterday' | 'custom'>('all');
  const [customDate, setCustomDate] = useState<Date>(new Date());
  const [showNativePicker, setShowNativePicker] = useState(false);
  const [webDateModalVisible, setWebDateModalVisible] = useState(false);
  const [webDateInput, setWebDateInput] = useState(() => formatLocalYmd(new Date()));

  const [data, setData] = useState<{
    total: number;
    syncedCount: number;
    outOfSyncCount: number;
    items: Array<any>;
  } | null>(null);
  const [syncingBillNo, setSyncingBillNo] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const selectedDateStr = useMemo(() => {
    if (dateMode === 'all') return undefined;
    if (dateMode === 'today') return formatLocalYmd(new Date());
    if (dateMode === 'yesterday') {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      return formatLocalYmd(d);
    }
    return formatLocalYmd(customDate);
  }, [dateMode, customDate]);

  const loadCompare = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await scansApi.getSheetCompare(250, selectedDateStr);
      setData(res);
    } catch (err: any) {
      const msg = getErrorMessage(err, 'Failed to compare Sheet vs MySQL');
      const status = err?.response?.status;
      setErrorMsg(
        status === 404
          ? 'Backend /scans/sheet-compare endpoint not deployed yet. Please push & deploy MaterialScan/backend to Render.'
          : msg
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible) {
      loadCompare();
    }
  }, [visible, selectedDateStr]);

  const isGateStage = (stage?: string) => {
    const s = String(stage || '').toUpperCase();
    return s === 'GATE_INWARD' || s === 'GATE_IN' || s === 'GATE_OUT';
  };

  const baseTypeFiltered = useMemo(() => {
    const raw = data?.items || [];
    return raw.filter((i) => (docTypeFilter === 'ALL' ? true : i.docType === docTypeFilter));
  }, [data?.items, docTypeFilter]);

  const gateOutItems = baseTypeFiltered.filter((i) => !i.inSync && isGateStage(i.scanStage));
  const allOutItems = baseTypeFiltered.filter((i) => !i.inSync);

  const visibleItems = useMemo(() => {
    const list = baseTypeFiltered.filter((i) => {
      if (filter === 'gate_missing') return !i.inSync && isGateStage(i.scanStage);
      if (filter === 'out_of_sync') return !i.inSync;
      return true;
    });

    // Sort daily-wise (newest day first), then PO & RGP first, then newest timestamp
    return [...list].sort((a, b) => {
      const dayA = a.scannedAt ? formatLocalYmd(new Date(a.scannedAt)) : '';
      const dayB = b.scannedAt ? formatLocalYmd(new Date(b.scannedAt)) : '';
      if (dayA !== dayB) return dayB.localeCompare(dayA);

      const pA = DOC_TYPE_PRIORITY[a.docType] ?? 9;
      const pB = DOC_TYPE_PRIORITY[b.docType] ?? 9;
      if (pA !== pB) return pA - pB;

      return new Date(b.scannedAt || 0).getTime() - new Date(a.scannedAt || 0).getTime();
    });
  }, [baseTypeFiltered, filter]);

  const groupedByDay = useMemo(() => {
    const groups: Array<{ dayKey: string; label: string; items: any[] }> = [];
    const map = new Map<string, any[]>();
    for (const it of visibleItems) {
      const dayKey = it.scannedAt ? formatLocalYmd(new Date(it.scannedAt)) : 'Unknown';
      if (!map.has(dayKey)) {
        map.set(dayKey, []);
        groups.push({
          dayKey,
          label: dayKey === 'Unknown' ? 'Unknown Date' : formatShortDate(dayKey),
          items: map.get(dayKey)!,
        });
      }
      map.get(dayKey)!.push(it);
    }
    return groups;
  }, [visibleItems]);

  const handleOpenCustomDate = () => {
    if (Platform.OS === 'web') {
      setWebDateInput(selectedDateStr || formatLocalYmd(new Date()));
      setWebDateModalVisible(true);
    } else {
      setShowNativePicker(true);
    }
  };

  const handleNativeDateChange = (event: DateTimePickerEvent, picked?: Date) => {
    setShowNativePicker(false);
    if (event.type === 'set' && picked) {
      setCustomDate(picked);
      setDateMode('custom');
    }
  };

  const handleSyncSingle = async (item: any) => {
    try {
      setSyncingBillNo(item.billNo);
      const res = await scansApi.syncSheetOne({
        billNo: item.billNo,
        docType: item.docType,
        scanStage: item.scanStage,
        scannedByName: item.scannedByName,
        status: item.mysqlStatus,
        note: item.note,
      });
      showToast({
        message: res.message || `${item.billNo} synced to Google Sheet`,
        type: res.success ? 'success' : 'error',
      });
      await loadCompare();
    } catch (err: any) {
      showToast({
        message: getErrorMessage(err, 'Failed to sync to Google Sheet'),
        type: 'error',
      });
    } finally {
      setSyncingBillNo(null);
    }
  };

  const handleSyncAll = async () => {
    const targets = filter === 'gate_missing' ? gateOutItems : allOutItems;
    if (!targets.length) {
      showToast({ message: 'All scans in this view are already synced!', type: 'success' });
      return;
    }
    try {
      setSyncingBillNo('ALL');
      const res = await scansApi.syncSheetOne({ items: targets });
      showToast({
        message: res.message || `Synced ${targets.length} item(s) to Google Sheet`,
        type: res.success ? 'success' : 'info',
      });
      await loadCompare();
    } catch (err: any) {
      showToast({
        message: getErrorMessage(err, 'Bulk sync failed'),
        type: 'error',
      });
    } finally {
      setSyncingBillNo(null);
    }
  };

  const handleExportReport = async () => {
    if (!visibleItems.length) {
      showToast({ message: 'No items to export in current filter', type: 'info' });
      return;
    }
    try {
      setExporting(true);
      const rowsHtml = visibleItems
        .map(
          (it, idx) => `
          <tr>
            <td>${idx + 1}</td>
            <td>${it.scannedAt ? formatShortDate(formatLocalYmd(new Date(it.scannedAt))) : '-'}</td>
            <td><b>${it.billNo}</b></td>
            <td>${it.docType}</td>
            <td>${it.scanStage}</td>
            <td>${it.scannedByName || '-'}</td>
            <td>${it.sheetStatus || 'Not Found'}</td>
            <td style="color:${it.inSync ? '#15803D' : '#DC2626'};font-weight:700;">
              ${it.inSync ? 'Synced' : it.mismatchReason || 'Not Updated'}
            </td>
          </tr>`
        )
        .join('');

      const html = `
        <html>
          <head>
            <meta charset="utf-8" />
            <style>
              body { font-family: Arial, sans-serif; padding: 20px; color: #0F172A; }
              h2 { margin: 0 0 4px; }
              p { margin: 0 0 14px; color: #475569; font-size: 12px; }
              table { width: 100%; border-collapse: collapse; font-size: 11px; }
              th, td { border: 1px solid #CBD5E1; padding: 7px 8px; text-align: left; }
              th { background: #1E293B; color: #FFFFFF; }
              tr:nth-child(even) { background: #F8FAFC; }
            </style>
          </head>
          <body>
            <h2>Google Sheet vs MySQL Daily Report (${selectedDateStr || 'All Days'})</h2>
            <p>Generated: ${new Date().toLocaleString()} • Checked: ${data?.total || 0} • Synced: ${data?.syncedCount || 0} • Gate Missing: ${gateOutItems.length} • All Missing: ${allOutItems.length}</p>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Date</th>
                  <th>Order / Ref #</th>
                  <th>Type</th>
                  <th>MySQL Stage</th>
                  <th>Officer</th>
                  <th>Sheet Status</th>
                  <th>Sync Status / Reason</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </body>
        </html>`;

      await downloadPdfReport(html, 'Sheet_vs_MySQL_Daily_Report');
      showToast({ message: 'Report generated!', type: 'success' });
    } catch (err: any) {
      showToast({ message: err?.message || 'Failed to export report', type: 'error' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.55)',
          justifyContent: 'center',
          padding: 14,
        }}
      >
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: 18,
            maxHeight: '92%',
            padding: 16,
          }}
        >
          {/* Header */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 10,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>
                Sheet vs MySQL Daily Report
              </Text>
              <Text style={{ fontSize: 11.5, color: colors.textSecondary, marginTop: 2 }}>
                Daily-wise comparison (PO & RGP shown first)
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          {/* Summary Bar */}
          {data && (
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
              <View style={{ flex: 1, padding: 7, borderRadius: 10, backgroundColor: '#FEE2E2', alignItems: 'center' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#DC2626' }}>{gateOutItems.length}</Text>
                <Text style={{ fontSize: 10, fontWeight: '700', color: '#991B1B' }}>Gate Missing</Text>
              </View>
              <View style={{ flex: 1, padding: 7, borderRadius: 10, backgroundColor: '#FEF3C7', alignItems: 'center' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#B45309' }}>{allOutItems.length}</Text>
                <Text style={{ fontSize: 10, fontWeight: '700', color: '#92400E' }}>All Missing</Text>
              </View>
              <View style={{ flex: 1, padding: 7, borderRadius: 10, backgroundColor: '#DCFCE7', alignItems: 'center' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#15803D' }}>{data.syncedCount}</Text>
                <Text style={{ fontSize: 10, fontWeight: '700', color: '#166534' }}>Synced ✓</Text>
              </View>
            </View>
          )}

          {/* Daily Date Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}
          >
            {(
              [
                { id: 'all', label: 'All Days' },
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
              ] as const
            ).map((d) => {
              const active = dateMode === d.id;
              return (
                <Pressable
                  key={d.id}
                  onPress={() => setDateMode(d.id)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: active ? '#7C3AED' : colors.border,
                    backgroundColor: active ? '#7C3AED' : colors.surfaceSubtle,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : colors.text }}>
                    {d.label}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={handleOpenCustomDate}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: dateMode === 'custom' ? '#7C3AED' : colors.border,
                backgroundColor: dateMode === 'custom' ? '#7C3AED' : colors.surfaceSubtle,
              }}
            >
              <Ionicons name="calendar-outline" size={12} color={dateMode === 'custom' ? '#FFFFFF' : '#7C3AED'} />
              <Text style={{ fontSize: 11, fontWeight: '700', color: dateMode === 'custom' ? '#FFFFFF' : colors.text }}>
                {dateMode === 'custom' && selectedDateStr ? formatShortDate(selectedDateStr) : 'Pick Date'}
              </Text>
            </Pressable>
          </ScrollView>

          {/* Doc Type Filter Pills (All / PO / RGP / ZIP / DORI) */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}
          >
            {(['ALL', 'PO', 'RGP', 'ZIP', 'DORI'] as const).map((t) => {
              const active = docTypeFilter === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => setDocTypeFilter(t)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    backgroundColor: active ? '#2563EB' : colors.surfaceSubtle,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : colors.textSecondary }}>
                    {t === 'ALL' ? 'All Types' : t}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Status Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}
          >
            {(
              [
                { id: 'gate_missing', label: `Gate Not Updated (${gateOutItems.length})`, color: '#DC2626' },
                { id: 'out_of_sync', label: `All Not Updated (${allOutItems.length})`, color: '#D97706' },
                { id: 'all', label: `All (${baseTypeFiltered.length})`, color: '#0F172A' },
              ] as const
            ).map((f) => {
              const active = filter === f.id;
              return (
                <Pressable
                  key={f.id}
                  onPress={() => setFilter(f.id)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    backgroundColor: active ? f.color : colors.surfaceSubtle,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : colors.textSecondary }}>
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Actions Row */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Pressable
              onPress={loadCompare}
              disabled={loading}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 10,
                paddingVertical: 7,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Ionicons name="refresh" size={14} color={colors.primary} />
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.text }}>Refresh</Text>
            </Pressable>

            <Pressable
              onPress={handleExportReport}
              disabled={exporting || loading}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 10,
                paddingVertical: 7,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: '#2563EB',
                backgroundColor: isDark ? 'rgba(37,99,235,0.15)' : '#EFF6FF',
              }}
            >
              <Ionicons name="document-text-outline" size={14} color="#2563EB" />
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#2563EB' }}>
                {exporting ? 'Exporting...' : 'PDF Report'}
              </Text>
            </Pressable>

            {(filter === 'gate_missing' ? gateOutItems.length : allOutItems.length) > 0 && (
              <Pressable
                onPress={handleSyncAll}
                disabled={syncingBillNo !== null}
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 8,
                  backgroundColor: '#D97706',
                }}
              >
                {syncingBillNo === 'ALL' ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="cloud-upload-outline" size={14} color="#FFFFFF" />
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#FFFFFF' }}>Sync All</Text>
                  </>
                )}
              </Pressable>
            )}
          </View>

          {/* Items List Grouped Daily-Wise */}
          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 360 }}>
            {loading ? (
              <View style={{ paddingVertical: 30, alignItems: 'center', gap: 8 }}>
                <ActivityIndicator size="large" color="#D97706" />
                <Text style={{ fontSize: 12.5, color: colors.textSecondary }}>
                  Comparing MySQL & Google Sheets...
                </Text>
              </View>
            ) : errorMsg ? (
              <View style={{ padding: 14, borderRadius: 12, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', gap: 8 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#DC2626' }}>
                  Unable to Load Comparison
                </Text>
                <Text style={{ fontSize: 12, color: '#7F1D1D', lineHeight: 17 }}>{errorMsg}</Text>
                <Pressable
                  onPress={loadCompare}
                  style={{ alignSelf: 'flex-start', backgroundColor: '#DC2626', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Retry</Text>
                </Pressable>
              </View>
            ) : groupedByDay.length === 0 ? (
              <View style={{ paddingVertical: 28, alignItems: 'center', gap: 6 }}>
                <Ionicons name="checkmark-done-circle" size={38} color="#16A34A" />
                <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                  No Missing / Out-of-Sync Scans Found
                </Text>
                <Text style={{ fontSize: 11.5, color: colors.textSecondary, textAlign: 'center' }}>
                  Try switching to "All" or selecting another date above.
                </Text>
              </View>
            ) : (
              groupedByDay.map((group) => (
                <View key={group.dayKey} style={{ marginBottom: 10 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 8,
                      backgroundColor: colors.surfaceSubtle,
                      marginBottom: 6,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                      {group.label}
                    </Text>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                      {group.items.length} item(s)
                    </Text>
                  </View>

                  {group.items.map((it) => (
                    <View
                      key={`${it.id}-${it.billNo}`}
                      style={{
                        borderWidth: 1,
                        borderColor: it.inSync ? '#BBF7D0' : '#FECACA',
                        backgroundColor: it.inSync
                          ? isDark
                            ? 'rgba(22,163,74,0.08)'
                            : '#F0FDF4'
                          : isDark
                          ? 'rgba(220,38,38,0.08)'
                          : '#FEF2F2',
                        borderRadius: 12,
                        padding: 10,
                        marginBottom: 8,
                        gap: 4,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <View
                            style={{
                              backgroundColor: it.docType === 'RGP' ? '#7C3AED' : '#2563EB',
                              paddingHorizontal: 6,
                              paddingVertical: 2,
                              borderRadius: 4,
                            }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>{it.docType}</Text>
                          </View>
                          <Text style={{ fontSize: 13.5, fontWeight: '800', color: colors.text }}>{it.billNo}</Text>
                        </View>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: it.inSync ? '#16A34A' : '#DC2626' }}>
                          {it.inSync ? '✓ Synced' : '⚠ Not Updated'}
                        </Text>
                      </View>

                      <Text style={{ fontSize: 11.5, color: colors.text }}>
                        MySQL: <Text style={{ fontWeight: '700' }}>{it.scanStage}</Text> • {it.scannedByName}
                      </Text>
                      <Text style={{ fontSize: 11.5, color: colors.textSecondary }}>
                        Google Sheet: <Text style={{ fontWeight: '700' }}>{it.sheetStatus}</Text>
                        {it.sheetGateInfo ? ` • ${it.sheetGateInfo}` : ''}
                      </Text>
                      {!it.inSync && it.mismatchReason ? (
                        <Text style={{ fontSize: 11, color: '#DC2626', fontWeight: '600' }}>
                          {it.mismatchReason}
                        </Text>
                      ) : null}

                      {!it.inSync && (
                        <Pressable
                          onPress={() => handleSyncSingle(it)}
                          disabled={syncingBillNo !== null}
                          style={{
                            marginTop: 4,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            backgroundColor: '#2563EB',
                            paddingVertical: 7,
                            borderRadius: 8,
                          }}
                        >
                          {syncingBillNo === it.billNo ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <>
                              <Ionicons name="sync" size={14} color="#FFFFFF" />
                              <Text style={{ fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>
                                Sync to Google Sheet
                              </Text>
                            </>
                          )}
                        </Pressable>
                      )}
                    </View>
                  ))}
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>

      {showNativePicker && Platform.OS !== 'web' && (
        <DateTimePicker
          value={customDate}
          mode="date"
          display="default"
          maximumDate={new Date()}
          onChange={handleNativeDateChange}
        />
      )}

      <Modal
        visible={webDateModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setWebDateModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 18 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 6 }}>
              Select Report Date
            </Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 10 }}>
              Enter date in YYYY-MM-DD format
            </Text>
            <TextInput
              value={webDateInput}
              onChangeText={setWebDateInput}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textSecondary}
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                color: colors.text,
                fontSize: 14,
                marginBottom: 14,
              }}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                onPress={() => setWebDateModalVisible(false)}
                style={{ flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: 'center' }}
              >
                <Text style={{ fontWeight: '700', color: colors.text }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  const trimmed = webDateInput.trim();
                  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
                    Alert.alert('Invalid Date', 'Please enter date as YYYY-MM-DD');
                    return;
                  }
                  const parsed = new Date(`${trimmed}T00:00:00`);
                  if (Number.isNaN(parsed.getTime())) {
                    Alert.alert('Invalid Date', 'Please enter a valid calendar date');
                    return;
                  }
                  setCustomDate(parsed);
                  setDateMode('custom');
                  setWebDateModalVisible(false);
                }}
                style={{ flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: '#7C3AED', alignItems: 'center' }}
              >
                <Text style={{ fontWeight: '700', color: '#FFFFFF' }}>Apply Date</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Modal>
  );
};
