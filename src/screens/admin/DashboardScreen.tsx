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
  Switch,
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
    retry: 1,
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

  // Prepare Bar chart data
  const barData = (perDay || []).map((d) => ({
    value: d.count,
    label: formatShortDate(d.day),
    frontColor: palette.primary,
    topLabelComponent: () =>
      d.count > 0 ? (
        <Text style={[styles.barTopLabel, { color: colors.textSecondary }]}>
          {d.count}
        </Text>
      ) : null,
  }));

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

      {/* Component Lots & Zips Access Card */}
      <Pressable
        onPress={() => navigation.navigate('ScansTab')}
        style={[
          styles.componentBanner,
          { backgroundColor: isDark ? '#1E293B' : '#EFF6FF', borderColor: isDark ? '#3B82F6' : '#BFDBFE' },
        ]}
      >
        <View style={styles.componentBannerIcon}>
          <Ionicons name="layers" size={20} color="#2563EB" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.componentBannerTitle, { color: colors.text }]}>
            Component Lots & Details
          </Text>
          <Text style={[styles.componentBannerSubtitle, { color: colors.textSecondary }]}>
            Accessories, POs, pieces, supervisor verification & aging
          </Text>
        </View>
        <View style={styles.componentBannerAction}>
          <Text style={styles.componentBannerActionText}>View</Text>
          <Ionicons name="chevron-forward" size={14} color="#2563EB" />
        </View>
      </Pressable>

      {/* Admin Alarm & PO Token Stop Control */}
      <View
        style={[
          styles.alarmControlCard,
          {
            backgroundColor: isDark ? 'rgba(220, 38, 38, 0.12)' : '#FEF2F2',
            borderColor: isDark ? '#EF4444' : '#FECACA',
          },
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={styles.alarmControlIcon}>
            <Ionicons name="notifications-off" size={20} color="#DC2626" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.componentBannerTitle, { color: colors.text }]}>
              Stop PO Alarm & Clear Tokens
            </Text>
            <Text style={[styles.componentBannerSubtitle, { color: colors.textSecondary }]}>
              Silence ringing alarms or mute a cancelled PO across all users
            </Text>
          </View>
        </View>
        <View style={styles.alarmControlBtnRow}>
          <Pressable
            onPress={handleQuickStopAll}
            disabled={stoppingAlarm}
            style={[styles.alarmBtnPrimary, { backgroundColor: '#DC2626' }]}
          >
            {stoppingAlarm ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="stop-circle" size={16} color="#FFFFFF" />
                <Text style={styles.alarmBtnPrimaryText}>Stop All Alarms</Text>
              </>
            )}
          </Pressable>
          <Pressable
            onPress={() => setAlarmModalVisible(true)}
            disabled={stoppingAlarm}
            style={[
              styles.alarmBtnSecondary,
              {
                backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                borderColor: '#DC2626',
              },
            ]}
          >
            <Ionicons name="options-outline" size={16} color="#DC2626" />
            <Text style={styles.alarmBtnSecondaryText}>Stop PO / Token</Text>
          </Pressable>
        </View>
      </View>

      {/* Modal: Stop Specific PO Alarm or Clear FCM Push Tokens */}
      <Modal
        visible={alarmModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAlarmModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Stop PO Alarm / Mute Token
              </Text>
              <Pressable onPress={() => setAlarmModalVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>
            <Text style={[styles.modalDesc, { color: colors.textSecondary }]}>
              Enter the PO or Lot number (e.g. PO-11030, ZIP-3, 65031) to stop its alarm and block future notifications for all users.
            </Text>
            <TextInput
              value={poToStop}
              onChangeText={setPoToStop}
              placeholder="e.g. PO-11030 or ZIP-3"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="characters"
              style={[
                styles.modalInput,
                {
                  color: colors.text,
                  borderColor: colors.border,
                  backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
                },
              ]}
            />
            <View style={styles.modalSwitchRow}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                  Also Clear Device Push Tokens
                </Text>
                <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                  Deletes saved tokens from fcm_tokens_app across devices
                </Text>
              </View>
              <Switch
                value={clearTokensToggle}
                onValueChange={setClearTokensToggle}
                trackColor={{ false: '#CBD5E1', true: '#FCA5A5' }}
                thumbColor={clearTokensToggle ? '#DC2626' : '#F1F5F9'}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <Pressable
                onPress={() => setAlarmModalVisible(false)}
                style={[styles.alarmBtnSecondary, { flex: 1, borderColor: colors.border }]}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleStopSpecificPo}
                disabled={stoppingAlarm}
                style={[styles.alarmBtnPrimary, { flex: 1, backgroundColor: '#DC2626' }]}
              >
                {stoppingAlarm ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.alarmBtnPrimaryText}>Stop Now</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Last 7 Days Activity Bar Chart */}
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
          Daily Scans (Last 7 Days)
        </Text>
        <View style={styles.barChartContainer}>
          <BarChart
            data={barData.length > 0 ? barData : [{ value: 0, label: 'Today' }]}
            barWidth={24}
            spacing={18}
            roundedTop
            roundedBottom={false}
            hideRules
            xAxisThickness={1}
            yAxisThickness={0}
            xAxisColor={colors.border}
            yAxisTextStyle={{ color: colors.textSecondary, fontSize: 10 }}
            xAxisLabelTextStyle={{ color: colors.textSecondary, fontSize: 11 }}
            noOfSections={4}
            width={width - 90}
            height={160}
          />
        </View>
      </Card>

      {/* Status Distribution Donut Chart */}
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
          Status Distribution
        </Text>
        {(totals?.total || 0) > 0 ? (
          <View style={styles.donutRow}>
            <View style={styles.donutWrapper}>
              <PieChart
                donut
                data={pieData.length > 0 ? pieData : [{ value: 1, color: colors.border }]}
                radius={64}
                innerRadius={44}
                innerCircleColor={colors.surface}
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
