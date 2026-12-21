import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { scansApi } from '../api/endpoints';
import { getErrorMessage } from '../api/client';
import { useAppTheme } from '../theme';
import { useToast } from './Toast';
import { downloadPdfReport } from '../utils/pdfExport';

interface SheetCompareModalProps {
  visible: boolean;
  onClose: () => void;
}

export const SheetCompareModal: React.FC<SheetCompareModalProps> = ({
  visible,
  onClose,
}) => {
  const { colors, isDark } = useAppTheme();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<'gate_missing' | 'out_of_sync' | 'all'>('gate_missing');
  const [data, setData] = useState<{
    total: number;
    syncedCount: number;
    outOfSyncCount: number;
    items: Array<any>;
  } | null>(null);
  const [syncingBillNo, setSyncingBillNo] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadCompare = async () => {
    try {
      setLoading(true);
      const res = await scansApi.getSheetCompare(60);
      setData(res);
    } catch (err: any) {
      showToast({
        message: getErrorMessage(err, 'Failed to compare Sheet vs MySQL'),
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible) {
      loadCompare();
    }
  }, [visible]);

  const isGateStage = (stage?: string) => {
    const s = String(stage || '').toUpperCase();
    return s === 'GATE_INWARD' || s === 'GATE_IN' || s === 'GATE_OUT';
  };

  const gateOutItems = (data?.items || []).filter((i) => !i.inSync && isGateStage(i.scanStage));
  const allOutItems = (data?.items || []).filter((i) => !i.inSync);

  const visibleItems = (data?.items || []).filter((i) => {
    if (filter === 'gate_missing') return !i.inSync && isGateStage(i.scanStage);
    if (filter === 'out_of_sync') return !i.inSync;
    return true;
  });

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
            <td><b>${it.billNo}</b></td>
            <td>${it.docType}</td>
            <td>${it.scanStage}</td>
            <td>${it.scannedByName || '-'}</td>
            <td>${it.scannedAt ? new Date(it.scannedAt).toLocaleString() : '-'}</td>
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
            <h2>Google Sheet vs MySQL Sync Report</h2>
            <p>Generated: ${new Date().toLocaleString()} • Checked: ${data?.total || 0} • Synced: ${data?.syncedCount || 0} • Gate Not Updated: ${gateOutItems.length} • Total Not Updated: ${allOutItems.length}</p>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Order / Ref #</th>
                  <th>Type</th>
                  <th>MySQL Stage</th>
                  <th>Officer</th>
                  <th>Scan Time</th>
                  <th>Sheet Status</th>
                  <th>Sync Status / Reason</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </body>
        </html>`;

      await downloadPdfReport(html, 'Sheet_vs_MySQL_Gate_Report');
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
          padding: 16,
        }}
      >
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: 18,
            maxHeight: '90%',
            padding: 16,
          }}
        >
          {/* Header */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 12,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>
                Sheet vs MySQL Gate Report
              </Text>
              <Text style={{ fontSize: 11.5, color: colors.textSecondary, marginTop: 2 }}>
                Compare MySQL scans with Google Sheets & sync missing Gate entries
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          {/* Summary Bar */}
          {data && (
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
              <View style={{ flex: 1, padding: 8, borderRadius: 10, backgroundColor: '#FEE2E2', alignItems: 'center' }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#DC2626' }}>{gateOutItems.length}</Text>
                <Text style={{ fontSize: 10, fontWeight: '700', color: '#991B1B' }}>Gate Missing</Text>
              </View>
              <View style={{ flex: 1, padding: 8, borderRadius: 10, backgroundColor: '#FEF3C7', alignItems: 'center' }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#B45309' }}>{allOutItems.length}</Text>
                <Text style={{ fontSize: 10, fontWeight: '700', color: '#92400E' }}>All Missing</Text>
              </View>
              <View style={{ flex: 1, padding: 8, borderRadius: 10, backgroundColor: '#DCFCE7', alignItems: 'center' }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#15803D' }}>{data.syncedCount}</Text>
                <Text style={{ fontSize: 10, fontWeight: '700', color: '#166534' }}>Synced ✓</Text>
              </View>
            </View>
          )}

          {/* Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }}
          >
            {(
              [
                { id: 'gate_missing', label: `Gate Not Updated (${gateOutItems.length})`, color: '#DC2626' },
                { id: 'out_of_sync', label: `All Not Updated (${allOutItems.length})`, color: '#D97706' },
                { id: 'all', label: `All (${data?.total || 0})`, color: '#2563EB' },
              ] as const
            ).map((f) => {
              const active = filter === f.id;
              return (
                <Pressable
                  key={f.id}
                  onPress={() => setFilter(f.id)}
                  style={{
                    paddingHorizontal: 11,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: active ? f.color : colors.surfaceSubtle,
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: active ? '#FFFFFF' : colors.textSecondary }}>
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

          {/* Items List */}
          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 400 }}>
            {loading ? (
              <View style={{ paddingVertical: 30, alignItems: 'center', gap: 8 }}>
                <ActivityIndicator size="large" color="#D97706" />
                <Text style={{ fontSize: 12.5, color: colors.textSecondary }}>
                  Comparing MySQL & Google Sheets...
                </Text>
              </View>
            ) : visibleItems.length === 0 ? (
              <View style={{ paddingVertical: 28, alignItems: 'center', gap: 6 }}>
                <Ionicons name="checkmark-done-circle" size={38} color="#16A34A" />
                <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                  All Scans Synced with Google Sheet!
                </Text>
              </View>
            ) : (
              visibleItems.map((it) => (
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
                      <View style={{ backgroundColor: '#2563EB', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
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
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};
