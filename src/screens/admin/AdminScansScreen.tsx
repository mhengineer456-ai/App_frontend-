import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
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
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { RootStackParamList } from '../../navigation/types';
import { scansApi, usersApi } from '../../api/endpoints';
import { POTrackingItem, RGPTrackingItem, ScanItem, ScanStatus } from '../../api/types';
import { useDebounce } from '../../hooks/useDebounce';
import { useAppTheme } from '../../theme';
import { TextField } from '../../components/TextField';
import { Button } from '../../components/Button';
import { ScanListItem } from '../../components/ScanListItem';
import { ScanItemSkeleton } from '../../components/Skeleton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { STATUS_OPTIONS } from '../../utils/status';
import { formatDateSafe } from '../../utils/formatters';
import { useTrackingStore } from '../../store/trackingStore';
import { useToast } from '../../components/Toast';
import { DeliveryReceiptTicks } from '../../components/DeliveryReceiptTicks';
import { ComponentLotsTable } from '../../components/ComponentLotsTable';

export const AdminScansScreen: React.FC = () => {
  const { colors, typography, isDark } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const exportAllScansReport = useTrackingStore((s) => s.exportAllScansReport);
  const { showToast } = useToast();

  // Mode state: 'tracker' for live PO & RGP progress, 'components' for component lots, 'logs' for all raw scan events
  const [activeTab, setActiveTab] = useState<'tracker' | 'components' | 'logs'>('tracker');
  const [trackerFilter, setTrackerFilter] = useState<'all' | 'po' | 'rgp' | 'active' | 'closed'>('all');

  // Search input with debounce
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebounce(searchQuery, 300);

  // Filters state for raw logs
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ScanStatus | 'all'>('all');
  const [userFilter, setUserFilter] = useState<number | 'all'>('all');
  const [fromDate, setFromDate] = useState<Date | null>(null);
  const [toDate, setToDate] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState<'from' | 'to' | 'quick' | null>(null);
  const [quickDateMode, setQuickDateMode] = useState<'all' | 'today' | 'yesterday' | 'custom'>('all');
  const [webDateModalVisible, setWebDateModalVisible] = useState(false);
  const [webDateInput, setWebDateInput] = useState(() => new Date().toISOString().slice(0, 10));

  const applySingleDayFilter = (d: Date | null, mode: 'all' | 'today' | 'yesterday' | 'custom') => {
    setQuickDateMode(mode);
    if (!d) {
      setFromDate(null);
      setToDate(null);
      return;
    }
    const start = new Date(d);
    start.setHours(0, 0, 0, 0);
    const end = new Date(d);
    end.setHours(23, 59, 59, 999);
    setFromDate(start);
    setToDate(end);
  };

  // Fetch users for user filter
  const { data: usersData } = useQuery({
    queryKey: ['usersList'],
    queryFn: usersApi.getUsers,
  });

  // Query live PO & RGP tracking summary from Railway DB
  const {
    data: trackingSummary,
    isLoading: loadingTracker,
    refetch: refetchTracker,
    isRefetching: isRefetchingTracker,
  } = useQuery({
    queryKey: ['tracking-summary'],
    queryFn: scansApi.getTrackingSummary,
    refetchInterval: 45000,
  });

  // Query raw scans
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useInfiniteQuery({
    queryKey: [
      'adminScans',
      debouncedQuery,
      statusFilter,
      userFilter,
      fromDate?.toISOString(),
      toDate?.toISOString(),
    ],
    initialPageParam: 1,
    queryFn: async ({ pageParam = 1 }) => {
      return scansApi.getAdminScans({
        q: debouncedQuery || undefined,
        status: statusFilter === 'all' ? undefined : statusFilter,
        userId: userFilter === 'all' ? undefined : userFilter,
        from: fromDate ? fromDate.toISOString() : undefined,
        to: toDate ? toDate.toISOString() : undefined,
        page: pageParam,
        limit: 20,
      });
    },
    getNextPageParam: (lastPage) => {
      if (lastPage.hasMore) {
        return lastPage.page + 1;
      }
      return undefined;
    },
  });

  const gateRecords = useTrackingStore((s) => s.gateRecords);

  const fallbackItems: ScanItem[] = useMemo(() => {
    return gateRecords.map((r, idx) => ({
      id: idx + 1,
      lotNumber: r.lotNumber,
      materialName: r.materialName,
      status: r.status === 'picked_up' || r.status === 'picked_by_supervisor' ? 'completed' : 'pending',
      note: r.notes,
      createdAt: r.gateScannedAt,
      scannedById: r.gateOperatorId,
      scannedByName: r.gateOperatorName,
    }));
  }, [gateRecords]);

  const allItems: ScanItem[] = useMemo(() => {
    if (isError && fallbackItems.length > 0) return fallbackItems;
    if (!data?.pages) return [];
    return data.pages.flatMap((page) => page.items);
  }, [data, isError, fallbackItems]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== 'all') count++;
    if (userFilter !== 'all') count++;
    if (fromDate !== null) count++;
    if (toDate !== null) count++;
    return count;
  }, [statusFilter, userFilter, fromDate, toDate]);

  const resetFilters = () => {
    setStatusFilter('all');
    setUserFilter('all');
    setFromDate(null);
    setToDate(null);
  };

  // Filter tracker items
  const filteredTrackerItems = useMemo(() => {
    if (!trackingSummary) return [];
    const pos = trackingSummary.pos || [];
    const rgps = trackingSummary.rgps || [];

    type TrackerEntry =
      | (POTrackingItem & { itemType: 'PO' })
      | (RGPTrackingItem & { itemType: 'RGP' });

    let combined: TrackerEntry[] = [
      ...pos.map((p) => ({ ...p, itemType: 'PO' as const })),
      ...rgps.map((r) => ({ ...r, itemType: 'RGP' as const })),
    ];

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toUpperCase();
      combined = combined.filter((it) => {
        const id = (it.docType === 'PO' ? it.poNumber : it.rgpNumber).toUpperCase();
        const vendor = (it.vendor || '').toUpperCase();
        return id.includes(q) || vendor.includes(q);
      });
    }

    if (quickDateMode !== 'all' && fromDate && toDate) {
      const fromMs = fromDate.getTime();
      const toMs = toDate.getTime();
      const inRange = (iso?: string | null) => {
        if (!iso) return false;
        const t = new Date(iso).getTime();
        return !Number.isNaN(t) && t >= fromMs && t <= toMs;
      };
      combined = combined.filter((it: any) =>
        inRange(it.gateInwardScan?.createdAt) ||
        inRange(it.gateOutScan?.createdAt) ||
        inRange(it.gateInScan?.createdAt) ||
        inRange(it.storeScan?.createdAt) ||
        inRange(it.supervisorScan?.createdAt) ||
        inRange(it.updatedAt) ||
        inRange(it.createdAt)
      );
    }

    if (trackerFilter === 'po') return combined.filter((it) => it.itemType === 'PO');
    if (trackerFilter === 'rgp') return combined.filter((it) => it.itemType === 'RGP');
    if (trackerFilter === 'active') return combined.filter((it) => it.currentStage !== 'CLOSED');
    if (trackerFilter === 'closed') return combined.filter((it) => it.currentStage === 'CLOSED');
    return combined;
  }, [trackingSummary, trackerFilter, searchQuery, quickDateMode, fromDate, toDate]);

  // Handle manual Close PO
  const handleClosePo = (poNumber: string) => {
    Alert.alert(
      'Close Purchase Order',
      `Are you sure you want to mark ${poNumber} as CLOSED? All stages will be finalized.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Close PO',
          style: 'destructive',
          onPress: async () => {
            try {
              await scansApi.closePo(poNumber);
              showToast({ message: `PO ${poNumber} marked as Closed.`, type: 'success' });
              refetchTracker();
            } catch (err: any) {
              showToast({ message: err?.message || 'Failed to close PO', type: 'error' });
            }
          },
        },
      ]
    );
  };

  // Handle manual Close RGP
  const handleCloseRgp = (rgpNo: string) => {
    Alert.alert(
      'Close Returnable Gate Pass',
      `Are you sure you want to mark ${rgpNo} as CLOSED? All 3 stages will be finalized.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Close RGP',
          style: 'destructive',
          onPress: async () => {
            try {
              await scansApi.closeRgp(rgpNo);
              showToast({ message: `RGP ${rgpNo} marked as Closed.`, type: 'success' });
              refetchTracker();
            } catch (err: any) {
              showToast({ message: err?.message || 'Failed to close RGP', type: 'error' });
            }
          },
        },
      ]
    );
  };

  const handleDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === 'android') setShowDatePicker(null);
    if (event.type === 'set' && selectedDate) {
      if (showDatePicker === 'from') setFromDate(selectedDate);
      else if (showDatePicker === 'to') setToDate(selectedDate);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* Top Tab Mode Switcher: Live Tracker vs Component Lots vs Raw Logs */}
      <View style={[styles.topTabsBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Pressable
          onPress={() => setActiveTab('tracker')}
          style={[
            styles.topTabBtn,
            activeTab === 'tracker' && [styles.topTabBtnActive, { backgroundColor: colors.primary }],
          ]}
        >
          <Ionicons
            name="git-network-outline"
            size={16}
            color={activeTab === 'tracker' ? '#FFFFFF' : colors.textSecondary}
          />
          <Text
            style={[
              styles.topTabBtnText,
              { color: activeTab === 'tracker' ? '#FFFFFF' : colors.textSecondary },
            ]}
          >
            Movement Tracker
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveTab('components')}
          style={[
            styles.topTabBtn,
            activeTab === 'components' && [styles.topTabBtnActive, { backgroundColor: colors.primary }],
          ]}
        >
          <Ionicons
            name="layers-outline"
            size={16}
            color={activeTab === 'components' ? '#FFFFFF' : colors.textSecondary}
          />
          <Text
            style={[
              styles.topTabBtnText,
              { color: activeTab === 'components' ? '#FFFFFF' : colors.textSecondary },
            ]}
          >
            Component Lots
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveTab('logs')}
          style={[
            styles.topTabBtn,
            activeTab === 'logs' && [styles.topTabBtnActive, { backgroundColor: colors.primary }],
          ]}
        >
          <Ionicons
            name="receipt-outline"
            size={16}
            color={activeTab === 'logs' ? '#FFFFFF' : colors.textSecondary}
          />
          <Text
            style={[
              styles.topTabBtnText,
              { color: activeTab === 'logs' ? '#FFFFFF' : colors.textSecondary },
            ]}
          >
            Scan Logs
          </Text>
        </Pressable>
      </View>

      {/* Top Search & Filter Bar */}
      <View style={styles.searchBarRow}>
        <View style={styles.searchInputWrapper}>
          <TextField
            placeholder={
              activeTab === 'tracker'
                ? 'Search PO #, RGP #, or Vendor...'
                : activeTab === 'components'
                ? 'Search Lot No, PO #, Style, Supervisor, Supplier...'
                : 'Search by lot number...'
            }
            value={searchQuery}
            onChangeText={setSearchQuery}
            containerStyle={{ marginBottom: 0 }}
            leftIcon={<Ionicons name="search-outline" size={18} color={colors.textSecondary} />}
            rightIcon={
              searchQuery ? (
                <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color={colors.textSecondary} />
                </Pressable>
              ) : null
            }
          />
        </View>

        {activeTab === 'logs' && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open filters"
            onPress={() => setFilterModalVisible(true)}
            style={[
              styles.filterTriggerBtn,
              {
                backgroundColor: activeFilterCount > 0 ? colors.primary : colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons
              name="options-outline"
              size={18}
              color={activeFilterCount > 0 ? '#FFFFFF' : colors.text}
            />
            {activeFilterCount > 0 && (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
              </View>
            )}
          </Pressable>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Export PDF report"
          onPress={exportAllScansReport}
          style={[
            styles.filterTriggerBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Ionicons name="document-text-outline" size={18} color={colors.primary} />
        </Pressable>
      </View>

      {/* Quick Date-Wise Filter Bar (All Dates / Today / Yesterday / Pick Date) */}
      {activeTab !== 'components' && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickDateRow}
          >
            <Pressable
              onPress={() => applySingleDayFilter(null, 'all')}
              style={[
                styles.quickDateChip,
                {
                  backgroundColor: quickDateMode === 'all' ? colors.primary : colors.surface,
                  borderColor: quickDateMode === 'all' ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={[styles.quickDateText, { color: quickDateMode === 'all' ? '#FFFFFF' : colors.text }]}>
                All Dates
              </Text>
            </Pressable>

            <Pressable
              onPress={() => applySingleDayFilter(new Date(), 'today')}
              style={[
                styles.quickDateChip,
                {
                  backgroundColor: quickDateMode === 'today' ? colors.primary : colors.surface,
                  borderColor: quickDateMode === 'today' ? colors.primary : colors.border,
                },
              ]}
            >
              <Ionicons name="today-outline" size={13} color={quickDateMode === 'today' ? '#FFFFFF' : colors.textSecondary} />
              <Text style={[styles.quickDateText, { color: quickDateMode === 'today' ? '#FFFFFF' : colors.text }]}>
                Today
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                const y = new Date();
                y.setDate(y.getDate() - 1);
                applySingleDayFilter(y, 'yesterday');
              }}
              style={[
                styles.quickDateChip,
                {
                  backgroundColor: quickDateMode === 'yesterday' ? colors.primary : colors.surface,
                  borderColor: quickDateMode === 'yesterday' ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={[styles.quickDateText, { color: quickDateMode === 'yesterday' ? '#FFFFFF' : colors.text }]}>
                Yesterday
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                if (Platform.OS === 'web') {
                  setWebDateInput((fromDate || new Date()).toISOString().slice(0, 10));
                  setWebDateModalVisible(true);
                } else {
                  setShowDatePicker('quick');
                }
              }}
              style={[
                styles.quickDateChip,
                {
                  backgroundColor: quickDateMode === 'custom' ? colors.primary : colors.surface,
                  borderColor: quickDateMode === 'custom' ? colors.primary : colors.border,
                },
              ]}
            >
              <Ionicons name="calendar-outline" size={13} color={quickDateMode === 'custom' ? '#FFFFFF' : colors.primary} />
              <Text style={[styles.quickDateText, { color: quickDateMode === 'custom' ? '#FFFFFF' : colors.text }]}>
                {quickDateMode === 'custom' && fromDate ? formatDateSafe(fromDate, 'MMM d, yyyy') : 'Pick Date'}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      )}

      {showDatePicker === 'quick' && Platform.OS !== 'web' && (
        <DateTimePicker
          value={fromDate || new Date()}
          mode="date"
          display="default"
          maximumDate={new Date()}
          onChange={(event, picked) => {
            setShowDatePicker(null);
            if (event.type === 'set' && picked) {
              applySingleDayFilter(picked, 'custom');
            }
          }}
        />
      )}

      <Modal
        visible={webDateModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setWebDateModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface, borderRadius: 16 }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text, fontSize: 16, fontWeight: '700' }]}>
                Select Scan Date
              </Text>
              <Pressable onPress={() => setWebDateModalVisible(false)}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>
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
              <Button
                label="Cancel"
                variant="outline"
                onPress={() => setWebDateModalVisible(false)}
                style={{ flex: 1 }}
              />
              <Button
                label="Apply Date"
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
                  applySingleDayFilter(parsed, 'custom');
                  setWebDateModalVisible(false);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* ===================================================================== */}
      {/* VIEW 1: LIVE PO & RGP TRACKER VIEW                                   */}
      {/* ===================================================================== */}
      {activeTab === 'tracker' ? (
        <View style={{ flex: 1 }}>
          {/* KPI Summary Cards */}
          <View style={styles.kpiRow}>
            <View style={[styles.kpiBox, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.15)' : '#EFF6FF', borderColor: '#2563EB' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="document-text" size={14} color="#2563EB" />
                <Text style={[styles.kpiBoxTitle, { color: '#2563EB' }]}>POs (2-Stage)</Text>
              </View>
              <Text style={[styles.kpiBoxVal, { color: colors.text }]}>
                {trackingSummary?.totalPos || 0} Total
              </Text>
              <Text style={styles.kpiBoxSub}>
                {trackingSummary?.activePos || 0} Active • {trackingSummary?.closedPos || 0} Closed
              </Text>
            </View>

            <View style={[styles.kpiBox, { backgroundColor: isDark ? 'rgba(124, 58, 237, 0.15)' : '#F5F3FF', borderColor: '#7C3AED' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="repeat" size={14} color="#7C3AED" />
                <Text style={[styles.kpiBoxTitle, { color: '#7C3AED' }]}>RGPs (3-Stage)</Text>
              </View>
              <Text style={[styles.kpiBoxVal, { color: colors.text }]}>
                {trackingSummary?.totalRgps || 0} Total
              </Text>
              <Text style={styles.kpiBoxSub}>
                {trackingSummary?.activeRgps || 0} Active • {trackingSummary?.closedRgps || 0} Closed
              </Text>
            </View>
          </View>

          {/* Filter Pills */}
          <View style={styles.filterPillsRow}>
            {(
              [
                { id: 'all', label: `All (${filteredTrackerItems.length})` },
                { id: 'po', label: 'POs (2-Stage)' },
                { id: 'rgp', label: 'RGPs (3-Stage)' },
                { id: 'active', label: 'Active' },
                { id: 'closed', label: 'Closed' },
              ] as const
            ).map((f) => {
              const active = trackerFilter === f.id;
              return (
                <Pressable
                  key={f.id}
                  onPress={() => setTrackerFilter(f.id)}
                  style={[
                    styles.trackerPill,
                    active && { backgroundColor: colors.primary, borderColor: colors.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.trackerPillText,
                      { color: active ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Tracker Items List */}
          <FlatList
            data={filteredTrackerItems}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.trackerListContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={isRefetchingTracker}
                onRefresh={() => {
                  refetchTracker();
                }}
                tintColor={colors.primary}
              />
            }
            ListEmptyComponent={
              <EmptyState
                icon="git-network-outline"
                title="No POs or RGPs Found"
                description="No tracking records match your current filter."
                actionLabel="Reset Filter"
                onAction={() => setTrackerFilter('all')}
              />
            }
            renderItem={({ item }) => {
              const isClosed = item.currentStage === 'CLOSED';
              const isPo = item.itemType === 'PO';
              const poItem = isPo ? (item as POTrackingItem) : null;
              const rgpItem = !isPo ? (item as RGPTrackingItem) : null;

              return (
                <View style={[styles.trackerCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  {/* Card Header: Doc ID & Status Badge */}
                  <View style={styles.trackerCardHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View
                        style={[
                          styles.docTypeBadge,
                          { backgroundColor: isPo ? '#2563EB' : '#7C3AED' },
                        ]}
                      >
                        <Text style={styles.docTypeBadgeText}>
                          {isPo ? '2-STEP PO' : '3-STEP RGP'}
                        </Text>
                      </View>
                      <Text style={[styles.trackerCardId, { color: colors.text }]}>
                        {isPo ? poItem?.poNumber : rgpItem?.rgpNumber}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.trackerStatusPill,
                        {
                          backgroundColor: isClosed
                            ? '#DCFCE7'
                            : item.status === 'At Gate'
                            ? '#FEF3C7'
                            : item.status === 'Gate Out'
                            ? '#E0E7FF'
                            : '#F1F5F9',
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.trackerStatusDot,
                          {
                            backgroundColor: isClosed
                              ? '#16A34A'
                              : item.status === 'At Gate'
                              ? '#D97706'
                              : item.status === 'Gate Out'
                              ? '#4F46E5'
                              : '#64748B',
                          },
                        ]}
                      />
                      <Text
                        style={[
                          styles.trackerStatusText,
                          {
                            color: isClosed
                              ? '#15803D'
                              : item.status === 'At Gate'
                              ? '#B45309'
                              : item.status === 'Gate Out'
                              ? '#3730A3'
                              : '#475569',
                          },
                        ]}
                      >
                        {isClosed ? 'Closed' : item.status}
                      </Text>
                    </View>
                  </View>

                  {/* Summary row: Vendor & Total Qty */}
                  <View style={styles.trackerMetaRow}>
                    <Text style={[styles.trackerMetaVendor, { color: colors.text }]}>
                      {item.vendor || 'Vendor'}
                      {isPo && poItem?.designName ? ` • ${poItem.designName}` : ''}
                      {!isPo && rgpItem?.purpose ? ` • ${rgpItem.purpose}` : ''}
                    </Text>
                    <Text style={[styles.trackerMetaQty, { color: colors.primary }]}>
                      {item.totalQuantity} {item.unit}
                    </Text>
                  </View>

                  {/* Visual Step Progress Bar */}
                  {isPo ? (
                    // PO: 3 Steps (1. Gate Inward -> 2. Store Inward -> 3. Supervisor Pickup & Close)
                    <View style={styles.timelineContainer}>
                      {/* Step 1: Gate Inward */}
                      <View style={styles.timelineStep}>
                        <View
                          style={[
                            styles.timelineDot,
                            poItem?.gateInwardScan ? styles.timelineDotDone : styles.timelineDotPending,
                          ]}
                        >
                          <Ionicons
                            name={poItem?.gateInwardScan ? 'checkmark' : 'log-in-outline'}
                            size={11}
                            color="#FFFFFF"
                          />
                        </View>
                        <Text style={[styles.timelineStepTitle, { color: colors.text }]}>
                          1. Gate
                        </Text>
                        <Text
                          style={[
                            styles.timelineStepMeta,
                            {
                              color: poItem?.gateInwardScan
                                ? (poItem.gateInwardScan.status === 'pending' || poItem.gateInwardScan.note?.includes('PARTIAL') ? '#D97706' : '#16A34A')
                                : colors.textSecondary,
                              fontWeight: poItem?.gateInwardScan ? '700' : '500',
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {poItem?.gateInwardScan
                            ? `${poItem.gateInwardScan.officer} (${poItem.gateInwardScan.status === 'pending' || poItem.gateInwardScan.note?.includes('PARTIAL') ? 'Half' : 'Full'})`
                            : 'Pending'}
                        </Text>
                        {poItem?.gateInwardScan ? (
                          <View style={{ marginTop: 2, alignItems: 'center' }}>
                            <DeliveryReceiptTicks
                              status={poItem.gateInwardScan.deliveryStatus || (isClosed ? 'acknowledged' : 'delivered')}
                              size={12}
                              showLabel={false}
                            />
                          </View>
                        ) : null}
                      </View>

                      {/* Connecting Bar 1 */}
                      <View
                        style={[
                          styles.timelineBar,
                          { backgroundColor: poItem?.storeScan || poItem?.supervisorScan ? '#16A34A' : colors.border },
                        ]}
                      />

                      {/* Step 2: Store Inward */}
                      <View style={styles.timelineStep}>
                        <View
                          style={[
                            styles.timelineDot,
                            poItem?.storeScan || poItem?.supervisorScan ? styles.timelineDotDone : styles.timelineDotPending,
                          ]}
                        >
                          <Ionicons
                            name={poItem?.storeScan || poItem?.supervisorScan ? 'checkmark' : 'file-tray-full-outline'}
                            size={11}
                            color="#FFFFFF"
                          />
                        </View>
                        <Text style={[styles.timelineStepTitle, { color: colors.text }]}>
                          2. Store
                        </Text>
                        <Text
                          style={[
                            styles.timelineStepMeta,
                            {
                              color: poItem?.storeScan || poItem?.supervisorScan
                                ? '#7C3AED'
                                : colors.textSecondary,
                              fontWeight: poItem?.storeScan ? '700' : '500',
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {poItem?.storeScan
                            ? `${poItem.storeScan.officer} (In Store)`
                            : (poItem?.supervisorScan ? 'Passed' : 'Waiting')}
                        </Text>
                        {poItem?.storeScan ? (
                          <View style={{ marginTop: 2, alignItems: 'center' }}>
                            <DeliveryReceiptTicks
                              status={poItem.storeScan.deliveryStatus || (isClosed ? 'acknowledged' : 'delivered')}
                              size={12}
                              showLabel={false}
                            />
                          </View>
                        ) : null}
                      </View>

                      {/* Connecting Bar 2 */}
                      <View
                        style={[
                          styles.timelineBar,
                          { backgroundColor: poItem?.supervisorScan ? '#16A34A' : colors.border },
                        ]}
                      />

                      {/* Step 3: Supervisor Pickup */}
                      <View style={styles.timelineStep}>
                        <View
                          style={[
                            styles.timelineDot,
                            poItem?.supervisorScan ? styles.timelineDotDone : styles.timelineDotPending,
                          ]}
                        >
                          <Ionicons
                            name={poItem?.supervisorScan ? 'checkmark-done' : 'cube-outline'}
                            size={11}
                            color="#FFFFFF"
                          />
                        </View>
                        <Text style={[styles.timelineStepTitle, { color: colors.text }]}>
                          3. Supervisor
                        </Text>
                        <Text
                          style={[
                            styles.timelineStepMeta,
                            {
                              color: poItem?.supervisorScan
                                ? (isClosed ? '#16A34A' : '#0284C7')
                                : colors.textSecondary,
                              fontWeight: poItem?.supervisorScan ? '700' : '500',
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {poItem?.supervisorScan
                            ? `${poItem.supervisorScan.officer} (${isClosed ? 'Closed' : 'Half'})`
                            : 'Pending'}
                        </Text>
                        {poItem?.supervisorScan ? (
                          <View style={{ marginTop: 2, alignItems: 'center' }}>
                            <DeliveryReceiptTicks
                              status={poItem.supervisorScan.deliveryStatus || (isClosed ? 'acknowledged' : 'pending')}
                              size={12}
                              showLabel={false}
                            />
                          </View>
                        ) : null}
                      </View>
                    </View>
                  ) : (
                    // RGP: 3 Steps (1. Gate Out -> 2. Gate In -> 3. Supervisor Inward & Close)
                    <View style={styles.timelineContainer}>
                      <View style={styles.timelineStep}>
                        <View
                          style={[
                            styles.timelineDot,
                            rgpItem?.gateOutScan ? styles.timelineDotDone : styles.timelineDotPending,
                          ]}
                        >
                          <Ionicons
                            name={rgpItem?.gateOutScan ? 'checkmark' : 'arrow-forward-outline'}
                            size={11}
                            color="#FFFFFF"
                          />
                        </View>
                        <Text style={[styles.timelineStepTitle, { color: colors.text }]}>
                          1. Gate Out
                        </Text>
                        <Text style={styles.timelineStepMeta} numberOfLines={1}>
                          {rgpItem?.gateOutScan
                            ? `${rgpItem.gateOutScan.officer} • ${formatDateSafe(rgpItem.gateOutScan.time, 'p')}`
                            : 'Pending'}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.timelineBar,
                          { backgroundColor: rgpItem?.gateInScan ? '#16A34A' : colors.border },
                        ]}
                      />

                      <View style={styles.timelineStep}>
                        <View
                          style={[
                            styles.timelineDot,
                            rgpItem?.gateInScan ? styles.timelineDotDone : styles.timelineDotPending,
                          ]}
                        >
                          <Ionicons
                            name={rgpItem?.gateInScan ? 'checkmark' : 'return-down-back-outline'}
                            size={11}
                            color="#FFFFFF"
                          />
                        </View>
                        <Text style={[styles.timelineStepTitle, { color: colors.text }]}>
                          2. Gate In
                        </Text>
                        <Text style={styles.timelineStepMeta} numberOfLines={1}>
                          {rgpItem?.gateInScan
                            ? `${rgpItem.gateInScan.officer} • ${formatDateSafe(rgpItem.gateInScan.time, 'p')}`
                            : 'Awaiting Return'}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.timelineBar,
                          { backgroundColor: rgpItem?.supervisorScan ? '#16A34A' : colors.border },
                        ]}
                      />

                      <View style={styles.timelineStep}>
                        <View
                          style={[
                            styles.timelineDot,
                            rgpItem?.supervisorScan ? styles.timelineDotDone : styles.timelineDotPending,
                          ]}
                        >
                          <Ionicons
                            name={rgpItem?.supervisorScan ? 'checkmark-done' : 'shield-checkmark-outline'}
                            size={11}
                            color="#FFFFFF"
                          />
                        </View>
                        <Text style={[styles.timelineStepTitle, { color: colors.text }]}>
                          3. Supervisor
                        </Text>
                        <Text style={styles.timelineStepMeta} numberOfLines={1}>
                          {rgpItem?.supervisorScan
                            ? `${rgpItem.supervisorScan.officer} • ${formatDateSafe(rgpItem.supervisorScan.time, 'p')}`
                            : 'Pending Inward'}
                        </Text>
                      </View>
                    </View>
                  )}

                  {/* Action Bar */}
                  <View style={styles.trackerCardActions}>
                    <Pressable
                      style={[styles.diagramBtn, { borderColor: colors.border, backgroundColor: colors.surfaceSubtle }]}
                      onPress={() =>
                        navigation.navigate('WorkflowTracker', {
                          poOrRgp: isPo ? poItem?.poNumber : rgpItem?.rgpNumber,
                        })
                      }
                    >
                      <Ionicons name="git-network" size={13} color={colors.primary} />
                      <Text style={[styles.diagramBtnText, { color: colors.primary }]}>
                        Workflow Diagram
                      </Text>
                    </Pressable>

                    {!isClosed ? (
                      <Pressable
                        style={styles.closeActionBtn}
                        onPress={() =>
                          isPo
                            ? handleClosePo(poItem?.poNumber || '')
                            : handleCloseRgp(rgpItem?.rgpNumber || '')
                        }
                      >
                        <Ionicons name="checkmark-done-circle" size={14} color="#FFFFFF" />
                        <Text style={styles.closeActionBtnText}>
                          Close {isPo ? 'PO' : 'RGP'}
                        </Text>
                      </Pressable>
                    ) : (
                      <View style={styles.closedPill}>
                        <Ionicons name="lock-closed" size={12} color="#15803D" />
                        <Text style={styles.closedPillText}>Finalized & Closed</Text>
                      </View>
                    )}
                  </View>
                </View>
              );
            }}
          />
        </View>
      ) : activeTab === 'components' ? (
        /* ===================================================================== */
        /* VIEW 2: COMPONENT LOTS DETAILS TABLE (EXACT IMAGE 2 COLUMNS)          */
        /* ===================================================================== */
        <ComponentLotsTable searchQuery={debouncedQuery} />
      ) : (
        /* ===================================================================== */
        /* VIEW 3: RAW SCAN LOGS LIST                                            */
        /* ===================================================================== */
        <View style={{ flex: 1 }}>
          {isLoading && allItems.length === 0 ? (
            <View style={styles.loadingPadding}>
              <ScanItemSkeleton />
              <ScanItemSkeleton />
              <ScanItemSkeleton />
            </View>
          ) : isError && allItems.length === 0 ? (
            <View style={styles.errorPadding}>
              <ErrorState
                title="Failed to load scans"
                message={(error as Error)?.message || 'Network error'}
                onRetry={() => refetch()}
              />
            </View>
          ) : (
            <FlatList
              data={allItems}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={isRefetching}
                  onRefresh={() => {
                    refetch();
                  }}
                  tintColor={colors.primary}
                  colors={[colors.primary]}
                />
              }
              renderItem={({ item }) => (
                <ScanListItem
                  item={item}
                  showScanner
                  onPress={() => navigation.navigate('LotDetail', { lotNumber: item.lotNumber })}
                />
              )}
              ListEmptyComponent={
                <EmptyState
                  icon="search-outline"
                  title="No scans found"
                  description="Try adjusting your search terms or filter criteria."
                  actionLabel={activeFilterCount > 0 ? 'Clear Filters' : undefined}
                  onAction={activeFilterCount > 0 ? resetFilters : undefined}
                />
              }
              onEndReached={() => {
                if (hasNextPage && !isFetchingNextPage) {
                  fetchNextPage();
                }
              }}
              onEndReachedThreshold={0.4}
              ListFooterComponent={
                isFetchingNextPage ? (
                  <View style={{ marginTop: 10 }}>
                    <ScanItemSkeleton />
                  </View>
                ) : undefined
              }
            />
          )}
        </View>
      )}

      {/* Filter Modal for Raw Logs */}
      <Modal
        visible={filterModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setFilterModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text, fontSize: 16, fontWeight: '700' }]}>
                Filter Scan Logs
              </Text>
              <Pressable onPress={() => setFilterModalVisible(false)}>
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[styles.filterGroupTitle, { color: colors.text }]}>Status</Text>
            <View style={styles.chipRow}>
              <Pressable
                onPress={() => setStatusFilter('all')}
                style={[
                  styles.filterChip,
                  statusFilter === 'all'
                    ? { backgroundColor: colors.primary }
                    : { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <Text style={{ color: statusFilter === 'all' ? '#FFFFFF' : colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
                  All
                </Text>
              </Pressable>
              {STATUS_OPTIONS.map((opt) => {
                const isSelected = statusFilter === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setStatusFilter(opt.value)}
                    style={[
                      styles.filterChip,
                      isSelected ? { backgroundColor: colors.primary } : { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                    ]}
                  >
                    <Text style={{ color: isSelected ? '#FFFFFF' : colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.filterGroupTitle, { color: colors.text, marginTop: 14 }]}>Scanned By</Text>
            <View style={styles.chipRow}>
              <Pressable
                onPress={() => setUserFilter('all')}
                style={[
                  styles.filterChip,
                  userFilter === 'all' ? { backgroundColor: colors.primary } : { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <Text style={{ color: userFilter === 'all' ? '#FFFFFF' : colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
                  Everyone
                </Text>
              </Pressable>
              {usersData?.items.map((u) => {
                const isSelected = userFilter === u.id;
                return (
                  <Pressable
                    key={u.id}
                    onPress={() => setUserFilter(u.id)}
                    style={[
                      styles.filterChip,
                      isSelected ? { backgroundColor: colors.primary } : { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                    ]}
                  >
                    <Text style={{ color: isSelected ? '#FFFFFF' : colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
                      {u.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.filterGroupTitle, { color: colors.text, marginTop: 14 }]}>Date Range</Text>
            <View style={styles.dateRow}>
              <Pressable
                onPress={() => setShowDatePicker('from')}
                style={[styles.dateButton, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
              >
                <Ionicons name="calendar-outline" size={16} color={colors.textSecondary} />
                <Text style={[styles.dateText, { color: fromDate ? colors.text : colors.textSecondary }]}>
                  {fromDate ? formatDateSafe(fromDate.toISOString(), 'P') : 'From Date'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setShowDatePicker('to')}
                style={[styles.dateButton, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
              >
                <Ionicons name="calendar-outline" size={16} color={colors.textSecondary} />
                <Text style={[styles.dateText, { color: toDate ? colors.text : colors.textSecondary }]}>
                  {toDate ? formatDateSafe(toDate.toISOString(), 'P') : 'To Date'}
                </Text>
              </Pressable>
            </View>

            {showDatePicker && (
              <DateTimePicker
                value={(showDatePicker === 'from' ? fromDate : toDate) || new Date()}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={handleDateChange}
              />
            )}

            <View style={styles.modalActions}>
              <Button label="Reset Filters" variant="outline" onPress={resetFilters} style={{ flex: 1, marginRight: 8 }} />
              <Button label="Apply Filters" variant="primary" onPress={() => setFilterModalVisible(false)} style={{ flex: 1, marginLeft: 8 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topTabsBar: {
    flexDirection: 'row',
    padding: 6,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 6,
  },
  topTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
  },
  topTabBtnActive: {
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  topTabBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  searchInputWrapper: {
    flex: 1,
    marginRight: 8,
  },
  filterTriggerBtn: {
    width: 46,
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    marginLeft: 6,
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#F04438',
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  kpiRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 10,
    marginTop: 4,
    marginBottom: 8,
  },
  kpiBox: {
    flex: 1,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  kpiBoxTitle: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  kpiBoxVal: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  kpiBoxSub: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  filterPillsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 6,
    marginBottom: 8,
  },
  trackerPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: 'transparent',
  },
  trackerPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  trackerListContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  trackerCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  trackerCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  docTypeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  docTypeBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  trackerCardId: {
    fontSize: 14,
    fontWeight: '800',
  },
  trackerStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
  },
  trackerStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  trackerStatusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  trackerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  trackerMetaVendor: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
    marginRight: 8,
  },
  trackerMetaQty: {
    fontSize: 12,
    fontWeight: '700',
  },
  timelineContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  timelineStep: {
    flex: 1,
    alignItems: 'center',
  },
  timelineDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3,
  },
  timelineDotDone: {
    backgroundColor: '#16A34A',
  },
  timelineDotPending: {
    backgroundColor: '#94A3B8',
  },
  timelineStepTitle: {
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  timelineStepMeta: {
    fontSize: 9,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 1,
  },
  timelineBar: {
    width: 24,
    height: 2,
    marginTop: -14,
  },
  trackerCardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  diagramBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  diagramBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  closeActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  closeActionBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  closedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  closedPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#15803D',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  loadingPadding: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  errorPadding: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    padding: 20,
    maxHeight: '85%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {},
  filterGroupTitle: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  dateRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
  dateButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  dateText: {
    marginLeft: 8,
    fontSize: 12,
  },
  modalActions: {
    flexDirection: 'row',
    marginTop: 20,
    marginBottom: 8,
  },
  quickDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickDateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  quickDateText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
