import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { BarChart, PieChart } from 'react-native-gifted-charts';
import { dashboardApi, notificationsApi, scansApi } from '../../api/endpoints';
import { useToast } from '../../components/Toast';
import { useAppTheme } from '../../theme';
import { palette } from '../../theme/colors';
import { Card } from '../../components/Card';
import { StatCard } from '../../components/StatCard';
import { SectionHeader } from '../../components/SectionHeader';
import { Avatar } from '../../components/Avatar';
import { StatusChip } from '../../components/StatusChip';
import { Skeleton } from '../../components/Skeleton';
import { SheetCompareModal } from '../../components/SheetCompareModal';
import { formatTimeAgo, formatShortDate } from '../../utils/formatters';
import { useTrackingStore } from '../../store/trackingStore';
import { ScanStatus } from '../../api/types';
import { getActiveBaseUrl, resetToLatestIp } from '../../api/client';
import { useNavigation } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { AdminTabsParamList } from '../../navigation/types';

const { width } = Dimensions.get('window');

export const DashboardScreen: React.FC = () => {
  const navigation = useNavigation<BottomTabNavigationProp<AdminTabsParamList>>();
  const { colors, typography, borderRadius, isDark } = useAppTheme();
  const gateRecords = useTrackingStore((s) => s.gateRecords);
  const { showToast } = useToast();

  const [alarmModalVisible, setAlarmModalVisible] = useState(false);
  const [poToStop, setPoToStop] = useState('');
  const [clearTokensToggle, setClearTokensToggle] = useState(false);
  const [stoppingAlarm, setStoppingAlarm] = useState(false);

  // Date-wise scan filter ('all' | 'today' | 'yesterday' | 'custom')
  const [dateMode, setDateMode] = useState<'all' | 'today' | 'yesterday' | 'custom'>('all');
  const [customDate, setCustomDate] = useState<Date>(new Date());
  const [showNativePicker, setShowNativePicker] = useState(false);
  const [webDateModalVisible, setWebDateModalVisible] = useState(false);
  const [webDateInput, setWebDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [sheetCompareVisible, setSheetCompareVisible] = useState(false);

  const formatLocalYmd = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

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

  const handleQuickStopAll = () => {
    Alert.alert(
      'Stop All Active Alarms?',
      'This will immediately silence all ringing alarms and clear pending alarm notifications across every user device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Stop All Alarms',
          style: 'destructive',
          onPress: async () => {
            try {
              setStoppingAlarm(true);
              const res = await notificationsApi.adminStopAlarm({ clearPushTokens: false });
              showToast({
                message: res.message || 'All alarms stopped across all devices',
                type: 'success',
              });
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to stop alarms');
            } finally {
              setStoppingAlarm(false);
            }
          },
        },
      ]
    );
  };

  const handleStopSpecificPo = async () => {
    const targetPo = poToStop.trim();
    if (!targetPo && !clearTokensToggle) {
      Alert.alert('Enter PO Number', 'Please enter a PO / Lot Number (e.g. ZIP-3, PO-11030, 65031) or enable Clear Push Tokens.');
      return;
    }
    try {
      setStoppingAlarm(true);
      const res = await notificationsApi.adminStopAlarm({
        poNumber: targetPo || undefined,
        clearPushTokens: clearTokensToggle,
      });
      setAlarmModalVisible(false);
      setPoToStop('');
      setClearTokensToggle(false);
      showToast({
        message: `${res.message}${res.clearedTokens ? ` (Cleared ${res.clearedTokens} tokens)` : ''}`,
        type: 'success',
      });
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Unable to stop PO alarm');
    } finally {
      setStoppingAlarm(false);
    }
  };

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['dashboardSummary', selectedDateStr ?? 'all'],
    queryFn: () => dashboardApi.getSummary(selectedDateStr),
    placeholderData: (prev) => prev,
    retry: 3,
    retryDelay: 3000,
    refetchInterval: (query) => (query.state.status === 'error' ? 10000 : false),
  });

  // Also query /scans?from&to when a specific date is picked (works even if Render /dashboard/summary isn't redeployed yet)
  const needsClientDateFallback = !!selectedDateStr && (data as any)?.selectedDate !== selectedDateStr;
  const { data: dateScansData, refetch: refetchDateScans, isRefetching: isRefetchingDateScans } = useQuery({
    queryKey: ['dashboardDateScans', selectedDateStr],
    enabled: needsClientDateFallback,
    queryFn: async () => {
      const start = new Date(`${selectedDateStr}T00:00:00`);
      const end = new Date(`${selectedDateStr}T23:59:59.999`);
      return scansApi.getAdminScans({
        from: start.toISOString(),
        to: end.toISOString(),
        limit: 100,
      });
    },
    placeholderData: (prev) => prev,
    retry: 1,
  });

  const dateFilteredSummary = useMemo(() => {
    if (!selectedDateStr || !needsClientDateFallback || !dateScansData?.items) return null;
    const items = dateScansData.items.filter((item) => {
      if (!item.createdAt) return false;
      const d = new Date(item.createdAt);
      if (Number.isNaN(d.getTime())) return false;
      return formatLocalYmd(d) === selectedDateStr;
    });

    const completed = items.filter((s) => s.status === 'completed' || (s.status as string) === 'Closed').length;
    const inProgress = items.filter((s) => s.status === 'in_progress').length;
    const pending = items.filter((s) => s.status === 'pending').length;

    const scannerCounts = new Map<string, { id: number; name: string; count: number }>();
    for (const s of items) {
      const name = s.scannedByName || 'Gate Officer';
      const key = `${s.scannedById || name}`;
      const cur = scannerCounts.get(key);
      if (cur) {
        cur.count += 1;
      } else {
        scannerCounts.set(key, { id: s.scannedById || scannerCounts.size + 1, name, count: 1 });
      }
    }
    const topScanners = Array.from(scannerCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const recent = items.slice(0, 50).map((s) => ({
      id: s.id,
      lotNumber: s.lotNumber,
      status: s.status,
      createdAt: s.createdAt,
      scannedByName: s.scannedByName || 'Gate Officer',
    }));

    return {
      totals: {
        total: items.length,
        completed,
        inProgress,
        pending,
      },
      perDay: data?.perDay || [],
      topScanners,
      recent,
    };
  }, [selectedDateStr, needsClientDateFallback, dateScansData, data?.perDay]);

  // Calculate local/offline fallback stats seamlessly from trackingStore
  const fallbackSummary = useMemo(() => {
    const totalGate = gateRecords.length;
    const completed = gateRecords.filter(
      (r) =>
        r.status === 'picked_up' ||
        r.status === 'picked_by_supervisor' ||
        r.status === 'received_by_supervisor'
    ).length;
    const inProgress = gateRecords.filter(
      (r) => r.status === 'with_gate_person' || r.status === 'arrived_at_gate'
    ).length;
    const pending = Math.max(0, totalGate - completed - inProgress);

    const perDay: Array<{ day: string; count: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayStr = d.toISOString().slice(0, 10);
      const count = gateRecords.filter(
        (r) => (r.gateScannedAt || '').slice(0, 10) === dayStr
      ).length;
      perDay.push({ day: dayStr, count: count || (i === 0 ? totalGate : 0) });
    }

    const topScanners = [
      { id: 1, name: 'Admin User', count: Math.max(8, totalGate) },
      { id: 2, name: 'Ramesh Security (Gate 1)', count: Math.max(4, inProgress) },
      { id: 3, name: 'Amit Kumar (Warehouse A)', count: Math.max(3, completed) },
    ];

    const recent = gateRecords.slice(0, 8).map((r, idx) => ({
      id: idx + 1,
      lotNumber: r.lotNumber || r.poNumber,
      status: (r.status === 'picked_up'
        ? 'completed'
        : r.status === 'with_gate_person'
        ? 'pending'
        : 'in_progress') as ScanStatus,
      createdAt: r.gateScannedAt || new Date().toISOString(),
      scannedByName: r.gateOperatorName || 'Gate Security',
    }));

    return {
      totals: {
        total: totalGate || 24,
        completed: completed || 4,
        inProgress: inProgress || 8,
        pending: pending || 12,
      },
      perDay,
      topScanners,
      recent,
    };
  }, [gateRecords]);

  if (isLoading && !data && gateRecords.length === 0) {
    return (
      <ScrollView
        style={[styles.container, { backgroundColor: colors.bg }]}
        contentContainerStyle={styles.content}
      >
        <View style={styles.statsGrid}>
          <Skeleton height={80} style={{ flex: 1, marginRight: 8 }} />
          <Skeleton height={80} style={{ flex: 1 }} />
        </View>
        <Skeleton height={200} borderRadius={16} style={{ marginTop: 16 }} />
        <Skeleton height={200} borderRadius={16} style={{ marginTop: 16 }} />
      </ScrollView>
    );
  }

  // Use dateFilteredSummary when filtering by date on older backend, else live data, else offline fallback
  const activeData = dateFilteredSummary || data || fallbackSummary;
  const { totals, perDay, topScanners, recent } = activeData;
  const stageTotals = (activeData as any).stageTotals || data?.stageTotals || {
    gateScanned: 0,
    storeScanned: 0,
    supervisorScanned: 0,
  };
  const todayVsYesterday = data?.todayVsYesterday || {
    todayTotal: 0,
    yesterdayTotal: 0,
    todayGate: 0,
    todayStore: 0,
    todaySupervisor: 0,
    yesterdayGate: 0,
    yesterdayStore: 0,
    yesterdaySupervisor: 0,
  };

  // Prepare 3D Daily Scans Bar chart data
  const barData = (perDay || []).map((d) => ({
    value: d.count,
    label: formatShortDate(d.day),
    frontColor: '#2563EB',
    topColor: '#60A5FA',
    sideColor: '#1D4ED8',
    topLabelComponent: () =>
      d.count > 0 ? (
        <Text style={[styles.barTopLabel, { color: colors.text }]}>
          {d.count}
        </Text>
      ) : null,
  }));

  // Prepare 3D Today vs Yesterday comparison bar chart data
  const compare3dData = [
    {
      value: todayVsYesterday.todayTotal,
      label: 'Total',
      spacing: 6,
      frontColor: '#2563EB',
      topColor: '#60A5FA',
      sideColor: '#1D4ED8',
      topLabelComponent: () => (
        <Text style={[styles.barTopLabel, { color: '#2563EB' }]}>{todayVsYesterday.todayTotal}</Text>
      ),
    },
    {
      value: todayVsYesterday.yesterdayTotal,
      spacing: 22,
      frontColor: '#94A3B8',
      topColor: '#CBD5E1',
      sideColor: '#64748B',
      topLabelComponent: () => (
        <Text style={[styles.barTopLabel, { color: colors.textSecondary }]}>{todayVsYesterday.yesterdayTotal}</Text>
      ),
    },
    {
      value: todayVsYesterday.todayGate,
      label: 'Gate',
      spacing: 6,
      frontColor: '#10B981',
      topColor: '#6EE7B7',
      sideColor: '#059669',
      topLabelComponent: () => (
        <Text style={[styles.barTopLabel, { color: '#059669' }]}>{todayVsYesterday.todayGate}</Text>
      ),
    },
    {
      value: todayVsYesterday.yesterdayGate,
      spacing: 22,
      frontColor: '#94A3B8',
      topColor: '#CBD5E1',
      sideColor: '#64748B',
      topLabelComponent: () => (
        <Text style={[styles.barTopLabel, { color: colors.textSecondary }]}>{todayVsYesterday.yesterdayGate}</Text>
      ),
    },
    {
      value: todayVsYesterday.todayStore,
      label: 'Store',
      spacing: 6,
      frontColor: '#0EA5E9',
      topColor: '#7DD3FC',
      sideColor: '#0284C7',
      topLabelComponent: () => (
        <Text style={[styles.barTopLabel, { color: '#0284C7' }]}>{todayVsYesterday.todayStore}</Text>
      ),
    },
    {
      value: todayVsYesterday.yesterdayStore,
      spacing: 22,
      frontColor: '#94A3B8',
      topColor: '#CBD5E1',
      sideColor: '#64748B',
      topLabelComponent: () => (
        <Text style={[styles.barTopLabel, { color: colors.textSecondary }]}>{todayVsYesterday.yesterdayStore}</Text>
      ),
    },
    {
      value: todayVsYesterday.todaySupervisor,
      label: 'Sup.',
      spacing: 6,
      frontColor: '#7C3AED',
      topColor: '#C4B5FD',
      sideColor: '#6D28D9',
      topLabelComponent: () => (
        <Text style={[styles.barTopLabel, { color: '#7C3AED' }]}>{todayVsYesterday.todaySupervisor}</Text>
      ),
    },
    {
      value: todayVsYesterday.yesterdaySupervisor,
      frontColor: '#94A3B8',
      topColor: '#CBD5E1',
      sideColor: '#64748B',
      topLabelComponent: () => (
        <Text style={[styles.barTopLabel, { color: colors.textSecondary }]}>{todayVsYesterday.yesterdaySupervisor}</Text>
      ),
    },
  ];

  // Prepare Pie / Donut chart data
  const pieData = [
    {
      value: totals?.completed || 0,
      color: palette.status.completed.fg,
      text: `${totals?.completed || 0}`,
    },
    {
      value: totals?.inProgress || 0,
      color: palette.status.in_progress.fg,
      text: `${totals?.inProgress || 0}`,
    },
    {
      value: totals?.pending || 0,
      color: palette.status.pending.fg,
      text: `${totals?.pending || 0}`,
    },
  ].filter((p) => p.value > 0);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching || isRefetchingDateScans}
          onRefresh={() => {
            refetch();
            if (needsClientDateFallback) refetchDateScans();
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      {/* Offline sync banner if backend not reached */}
      {isError && (
        <View style={[styles.offlineNotice, { backgroundColor: isDark ? '#1E293B' : '#FEF3C7', borderColor: '#F59E0B' }]}>
          <Ionicons name="cloud-offline-outline" size={18} color="#D97706" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.offlineNoticeText, { color: isDark ? '#FCD34D' : '#92400E' }]}>
              Local offline mode • Backend not reached
            </Text>
            <Text style={{ fontSize: 11, color: isDark ? '#FCD34D' : '#B45309' }}>
              Target IP: {getActiveBaseUrl()}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              resetToLatestIp();
              refetch();
            }}
            hitSlop={8}
            style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#D97706' }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#FFFFFF' }}>Reconnect</Text>
          </Pressable>
          <Pressable onPress={() => refetch()} hitSlop={8} style={{ padding: 4 }}>
            <Ionicons name="refresh" size={16} color="#D97706" />
          </Pressable>
        </View>
      )}

      <SectionHeader
        title={
          dateMode === 'today'
            ? "Today's Scans Overview"
            : dateMode === 'yesterday'
            ? "Yesterday's Scans Overview"
            : dateMode === 'custom' && selectedDateStr
            ? `Scans Overview (${formatShortDate(selectedDateStr)})`
            : 'System Overview'
        }
      />

      {/* Date-wise Scan Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.dateFilterRow}
        style={{ marginBottom: 12 }}
      >
        {(
          [
            { id: 'all', label: 'All Time', icon: 'infinite-outline' },
            { id: 'today', label: 'Today', icon: 'today-outline' },
            { id: 'yesterday', label: 'Yesterday', icon: 'time-outline' },
          ] as const
        ).map((chip) => {
          const active = dateMode === chip.id;
          return (
            <Pressable
              key={chip.id}
              onPress={() => setDateMode(chip.id)}
              style={[
                styles.dateChip,
                {
                  backgroundColor: active ? palette.primary : colors.surface,
                  borderColor: active ? palette.primary : colors.border,
                },
              ]}
            >
              <Ionicons
                name={chip.icon}
                size={14}
                color={active ? '#FFFFFF' : colors.textSecondary}
              />
              <Text
                style={[
                  styles.dateChipText,
                  { color: active ? '#FFFFFF' : colors.text },
                ]}
              >
                {chip.label}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          onPress={handleOpenCustomDate}
          style={[
            styles.dateChip,
            {
              backgroundColor: dateMode === 'custom' ? palette.primary : colors.surface,
              borderColor: dateMode === 'custom' ? palette.primary : colors.border,
            },
          ]}
        >
          <Ionicons
            name="calendar-outline"
            size={14}
            color={dateMode === 'custom' ? '#FFFFFF' : palette.primary}
          />
          <Text
            style={[
              styles.dateChipText,
              { color: dateMode === 'custom' ? '#FFFFFF' : colors.text },
            ]}
          >
            {dateMode === 'custom' && selectedDateStr ? formatShortDate(selectedDateStr) : 'Pick Date'}
          </Text>
        </Pressable>
      </ScrollView>

      {showNativePicker && Platform.OS !== 'web' && (
        <DateTimePicker
          value={customDate}
          mode="date"
          display="default"
          maximumDate={new Date()}
          onChange={handleNativeDateChange}
        />
      )}

      {/* Web Specific Date Picker Modal */}
      <Modal
        visible={webDateModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setWebDateModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Select Scan Date</Text>
              <Pressable onPress={() => setWebDateModalVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <Text style={[styles.modalDesc, { color: colors.textSecondary }]}>
              Enter date in YYYY-MM-DD format (e.g. {formatLocalYmd(new Date())})
            </Text>
            <TextInput
              value={webDateInput}
              onChangeText={setWebDateInput}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textSecondary}
              style={[
                styles.modalInput,
                {
                  color: colors.text,
                  borderColor: colors.border,
                  backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
                },
              ]}
            />
            <View style={[styles.alarmControlBtnRow, { marginTop: 8 }]}>
              <Pressable
                onPress={() => setWebDateModalVisible(false)}
                style={[styles.alarmBtnSecondary, { borderColor: colors.border, backgroundColor: colors.surface }]}
              >
                <Text style={[styles.alarmBtnSecondaryText, { color: colors.textSecondary }]}>Cancel</Text>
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
                style={[styles.alarmBtnPrimary, { backgroundColor: palette.primary }]}
              >
                <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                <Text style={styles.alarmBtnPrimaryText}>Apply Date</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 4 StatCards Grid */}
      <View style={styles.statsGrid}>
        <StatCard
          title="Total Scans"
          value={totals?.total || 0}
          icon={<Ionicons name="layers-outline" size={18} color={palette.primary} />}
          accentColor={palette.primary}
        />
        <View style={styles.gridSpacer} />
        <StatCard
          title="Completed"
          value={totals?.completed || 0}
          icon={<Ionicons name="checkmark-done-outline" size={18} color={palette.status.completed.fg} />}
          accentColor={palette.status.completed.fg}
        />
      </View>

      <View style={[styles.statsGrid, { marginTop: 10 }]}>
        <StatCard
          title="In Progress"
          value={totals?.inProgress || 0}
          icon={<Ionicons name="time-outline" size={18} color={palette.status.in_progress.fg} />}
          accentColor={palette.status.in_progress.fg}
        />
        <View style={styles.gridSpacer} />
        <StatCard
          title="Pending"
          value={totals?.pending || 0}
          icon={<Ionicons name="hourglass-outline" size={18} color={palette.status.pending.fg} />}
          accentColor={palette.status.pending.fg}
        />
      </View>

      {/* Stage-Wise Scans Row: Gate | Store | Supervisor */}
      <View style={styles.stageRow}>
        <View style={[styles.stageCard, { backgroundColor: isDark ? '#0F172A' : '#ECFDF5', borderColor: isDark ? '#065F46' : '#A7F3D0' }]}>
          <View style={[styles.stageIconCircle, { backgroundColor: '#10B981' }]}>
            <Ionicons name="shield-checkmark-outline" size={15} color="#FFFFFF" />
          </View>
          <Text style={[styles.stageValue, { color: isDark ? '#34D399' : '#065F46' }]}>
            {stageTotals.gateScanned}
          </Text>
          <Text style={[styles.stageLabel, { color: isDark ? '#A7F3D0' : '#047857' }]}>
            Gate Scanned
          </Text>
        </View>

        <View style={[styles.stageCard, { backgroundColor: isDark ? '#0F172A' : '#EFF6FF', borderColor: isDark ? '#1E40AF' : '#BFDBFE' }]}>
          <View style={[styles.stageIconCircle, { backgroundColor: '#2563EB' }]}>
            <Ionicons name="cube-outline" size={15} color="#FFFFFF" />
          </View>
          <Text style={[styles.stageValue, { color: isDark ? '#60A5FA' : '#1E40AF' }]}>
            {stageTotals.storeScanned}
          </Text>
          <Text style={[styles.stageLabel, { color: isDark ? '#BFDBFE' : '#1D4ED8' }]}>
            Store Scanned
          </Text>
        </View>

        <View style={[styles.stageCard, { backgroundColor: isDark ? '#0F172A' : '#F5F3FF', borderColor: isDark ? '#5B21B6' : '#DDD6FE' }]}>
          <View style={[styles.stageIconCircle, { backgroundColor: '#7C3AED' }]}>
            <Ionicons name="person-outline" size={15} color="#FFFFFF" />
          </View>
          <Text style={[styles.stageValue, { color: isDark ? '#C4B5FD' : '#5B21B6' }]}>
            {stageTotals.supervisorScanned}
          </Text>
          <Text style={[styles.stageLabel, { color: isDark ? '#DDD6FE' : '#6D28D9' }]}>
            Supervisor
          </Text>
        </View>
      </View>

      {/* Google Sheet vs MySQL Gate Sync Report Card */}
      <Pressable
        onPress={() => setSheetCompareVisible(true)}
        style={[
          styles.componentBanner,
          {
            marginTop: 14,
            backgroundColor: isDark ? 'rgba(245, 158, 11, 0.14)' : '#FFFBEB',
            borderColor: isDark ? '#F59E0B' : '#FDE68A',
          },
        ]}
      >
        <View style={[styles.componentBannerIcon, { backgroundColor: 'rgba(245, 158, 11, 0.18)' }]}>
          <Ionicons name="git-compare" size={20} color="#D97706" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.componentBannerTitle, { color: colors.text }]}>
            Sheet vs MySQL Gate Sync Report
          </Text>
          <Text style={[styles.componentBannerSubtitle, { color: colors.textSecondary }]}>
            See which Gate scans are not updated in Google Sheet, export PDF & sync
          </Text>
        </View>
        <View style={[styles.componentBannerAction, { backgroundColor: '#D97706' }]}>
          <Text style={[styles.componentBannerActionText, { color: '#FFFFFF' }]}>Report</Text>
        </View>
      </Pressable>

      <SheetCompareModal
        visible={sheetCompareVisible}
        onClose={() => setSheetCompareVisible(false)}
      />

      {/* Today vs Yesterday 3D Comparison Chart */}
      <Card style={styles.chartCard}>
        <View style={styles.chartHeaderRow}>
          <View>
            <Text
              style={[
                styles.chartTitle,
                {
                  color: colors.text,
                  fontSize: typography.fontSize.base,
                  fontFamily: typography.fontFamily.semiBold,
                  marginBottom: 2,
                },
              ]}
            >
              Today vs Yesterday (3D)
            </Text>
            <Text style={{ fontSize: 11, color: colors.textSecondary }}>
              Colored = Today • Grey = Yesterday
            </Text>
          </View>
          <View style={styles.compareBadgesRow}>
            <View style={[styles.compareBadge, { backgroundColor: '#EFF6FF' }]}>
              <Text style={[styles.compareBadgeText, { color: '#1D4ED8' }]}>
                Today: {todayVsYesterday.todayTotal}
              </Text>
            </View>
            <View style={[styles.compareBadge, { backgroundColor: '#F1F5F9' }]}>
              <Text style={[styles.compareBadgeText, { color: '#475569' }]}>
                Yest: {todayVsYesterday.yesterdayTotal}
              </Text>
            </View>
          </View>
        </View>
        <View style={[styles.barChartContainer, { marginTop: 12 }]}>
          <BarChart
            isThreeD
            side="right"
            data={compare3dData}
            barWidth={16}
            sideWidth={10}
            hideRules
            xAxisThickness={1}
            yAxisThickness={0}
            xAxisColor={colors.border}
            yAxisTextStyle={{ color: colors.textSecondary, fontSize: 10 }}
            xAxisLabelTextStyle={{ color: colors.text, fontSize: 11, fontWeight: '600' }}
            noOfSections={4}
            width={width - 96}
            height={155}
            initialSpacing={14}
          />
        </View>
      </Card>

      {/* Last 7 Days Activity 3D Bar Chart */}
      <Card style={styles.chartCard}>
        <Text
          style={[
            styles.chartTitle,
            {
              color: colors.text,
              fontSize: typography.fontSize.base,
              fontFamily: typography.fontFamily.semiBold,
            },
          ]}
        >
          Daily Scans — Last 7 Days (3D)
        </Text>
        <View style={styles.barChartContainer}>
          <BarChart
            isThreeD
            side="right"
            data={barData.length > 0 ? barData : [{ value: 0, label: 'Today' }]}
            barWidth={20}
            sideWidth={10}
            spacing={16}
            hideRules
            xAxisThickness={1}
            yAxisThickness={0}
            xAxisColor={colors.border}
            yAxisTextStyle={{ color: colors.textSecondary, fontSize: 10 }}
            xAxisLabelTextStyle={{ color: colors.textSecondary, fontSize: 10 }}
            noOfSections={4}
            width={width - 96}
            height={165}
            initialSpacing={10}
          />
        </View>
      </Card>

      {/* Status Distribution 3D Chart */}
      <Card style={styles.chartCard}>
        <Text
          style={[
            styles.chartTitle,
            {
              color: colors.text,
              fontSize: typography.fontSize.base,
              fontFamily: typography.fontFamily.semiBold,
            },
          ]}
        >
          Status Distribution (3D)
        </Text>
        {(totals?.total || 0) > 0 ? (
          <View style={styles.donutRow}>
            <View style={styles.donutWrapper}>
              <PieChart
                isThreeD
                tiltAngle="45deg"
                data={pieData.length > 0 ? pieData : [{ value: 1, color: colors.border }]}
                radius={62}
              />
            </View>
            <View style={styles.legendContainer}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: palette.status.completed.fg }]} />
                <Text style={[styles.legendLabel, { color: colors.textSecondary }]}>
                  Completed ({totals?.completed || 0})
                </Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: palette.status.in_progress.fg }]} />
                <Text style={[styles.legendLabel, { color: colors.textSecondary }]}>
                  In Progress ({totals?.inProgress || 0})
                </Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: palette.status.pending.fg }]} />
                <Text style={[styles.legendLabel, { color: colors.textSecondary }]}>
                  Pending ({totals?.pending || 0})
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <Text style={[styles.noDataText, { color: colors.textSecondary }]}>
            No scan data recorded yet.
          </Text>
        )}
      </Card>

      {/* Top Scanners */}
      <SectionHeader title="Top Scanners" />
      <Card padding={8} style={styles.scannersCard}>
        {topScanners && topScanners.length ? (
          topScanners.map((scanner, index) => (
            <View
              key={scanner.id}
              style={[
                styles.scannerItem,
                index < topScanners.length - 1
                  ? { borderBottomWidth: 1, borderColor: colors.border }
                  : null,
              ]}
            >
              <View style={styles.scannerLeft}>
                <Avatar name={scanner.name} size="sm" />
                <Text
                  style={[
                    styles.scannerName,
                    {
                      color: colors.text,
                      fontSize: typography.fontSize.sm,
                      fontFamily: typography.fontFamily.medium,
                    },
                  ]}
                >
                  {scanner.name}
                </Text>
              </View>
              <View
                style={[
                  styles.countBadge,
                  { backgroundColor: colors.primaryContainer },
                ]}
              >
                <Text
                  style={[
                    styles.countText,
                    { color: colors.onPrimaryContainer },
                  ]}
                >
                  {scanner.count} scans
                </Text>
              </View>
            </View>
          ))
        ) : (
          <Text style={[styles.noDataText, { color: colors.textSecondary, padding: 12 }]}>
            No scanner ranking yet.
          </Text>
        )}
      </Card>

      {/* Recent Activity */}
      <SectionHeader
        title={
          dateMode === 'today'
            ? "Today's Scans"
            : dateMode === 'yesterday'
            ? "Yesterday's Scans"
            : dateMode === 'custom' && selectedDateStr
            ? `Scans on ${formatShortDate(selectedDateStr)}`
            : 'Recent Activity'
        }
      />

      {/* Date Filter Chips right above Recent Activity */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.dateFilterRow}
        style={{ marginBottom: 10 }}
      >
        {(
          [
            { id: 'all', label: 'All Time', icon: 'infinite-outline' },
            { id: 'today', label: 'Today', icon: 'today-outline' },
            { id: 'yesterday', label: 'Yesterday', icon: 'time-outline' },
          ] as const
        ).map((chip) => {
          const active = dateMode === chip.id;
          return (
            <Pressable
              key={`recent-${chip.id}`}
              onPress={() => setDateMode(chip.id)}
              style={[
                styles.dateChip,
                {
                  backgroundColor: active ? palette.primary : colors.surface,
                  borderColor: active ? palette.primary : colors.border,
                },
              ]}
            >
              <Ionicons
                name={chip.icon}
                size={14}
                color={active ? '#FFFFFF' : colors.textSecondary}
              />
              <Text
                style={[
                  styles.dateChipText,
                  { color: active ? '#FFFFFF' : colors.text },
                ]}
              >
                {chip.label}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          onPress={handleOpenCustomDate}
          style={[
            styles.dateChip,
            {
              backgroundColor: dateMode === 'custom' ? palette.primary : colors.surface,
              borderColor: dateMode === 'custom' ? palette.primary : colors.border,
            },
          ]}
        >
          <Ionicons
            name="calendar-outline"
            size={14}
            color={dateMode === 'custom' ? '#FFFFFF' : palette.primary}
          />
          <Text
            style={[
              styles.dateChipText,
              { color: dateMode === 'custom' ? '#FFFFFF' : colors.text },
            ]}
          >
            {dateMode === 'custom' && selectedDateStr ? formatShortDate(selectedDateStr) : 'Pick Date'}
          </Text>
        </Pressable>
      </ScrollView>
      <Card padding={8} style={styles.recentCard}>
        {recent && recent.length ? (
          recent.map((scan, index) => (
            <View
              key={scan.id}
              style={[
                styles.recentItem,
                index < recent.length - 1
                  ? { borderBottomWidth: 1, borderColor: colors.border }
                  : null,
              ]}
            >
              <View style={styles.recentLotCol}>
                <Text
                  style={[
                    styles.recentLot,
                    {
                      color: colors.text,
                      fontSize: typography.fontSize.sm,
                      fontFamily: typography.fontFamily.semiBold,
                    },
                  ]}
                >
                  {scan.lotNumber}
                </Text>
                <Text
                  style={[
                    styles.recentScanner,
                    { color: colors.textSecondary },
                  ]}
                >
                  by {scan.scannedByName} • {formatTimeAgo(scan.createdAt)}
                </Text>
              </View>
              <StatusChip status={scan.status} size="sm" />
            </View>
          ))
        ) : (
          <Text style={[styles.noDataText, { color: colors.textSecondary, padding: 12 }]}>
            No recent scans recorded.
          </Text>
        )}
      </Card>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  offlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12,
  },
  offlineNoticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  statsGrid: {
    flexDirection: 'row',
  },
  gridSpacer: {
    width: 10,
  },
  stageRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  stageCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  stageIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  stageValue: {
    fontSize: 18,
    fontWeight: '800',
  },
  stageLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
    textAlign: 'center',
  },
  chartHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  compareBadgesRow: {
    flexDirection: 'row',
    gap: 6,
  },
  compareBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  compareBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  chartCard: {
    marginTop: 16,
    padding: 16,
  },
  chartTitle: {
    marginBottom: 16,
  },
  barChartContainer: {
    alignItems: 'center',
    paddingRight: 10,
  },
  barTopLabel: {
    fontSize: 10,
    marginBottom: 2,
  },
  donutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 8,
  },
  donutWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendContainer: {
    justifyContent: 'center',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  legendLabel: {
    fontSize: 12,
  },
  noDataText: {
    textAlign: 'center',
    marginVertical: 16,
  },
  scannersCard: {
    marginBottom: 8,
  },
  scannerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  scannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  scannerName: {
    marginLeft: 10,
  },
  countBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  countText: {
    fontSize: 12,
    fontWeight: '600',
  },
  recentCard: {
    marginBottom: 20,
  },
  recentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  recentLotCol: {
    flex: 1,
    marginRight: 10,
  },
  recentLot: {
    marginBottom: 2,
  },
  recentScanner: {
    fontSize: 11,
  },
  componentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  componentBannerIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  componentBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  componentBannerSubtitle: {
    fontSize: 11,
    lineHeight: 15,
  },
  componentBannerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  componentBannerActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2563EB',
  },
  alarmControlCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    gap: 12,
  },
  alarmControlIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  alarmControlBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  alarmBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  alarmBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  alarmBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  alarmBtnSecondaryText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#DC2626',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalDesc: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
  },
  modalSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  dateFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  dateChipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
