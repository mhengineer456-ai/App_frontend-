import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  Share,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { scansApi } from '../../api/endpoints';
import { POTrackingItem, RGPTrackingItem } from '../../api/types';
import { useAppTheme } from '../../theme';
import { useAuthStore } from '../../store/authStore';
import { useToast } from '../../components/Toast';
import { NotificationBellButton } from '../../components/NotificationBellButton';
import { BubbleLoading } from '../../components/BubbleLoading';
import { generateScansReportHtml, downloadPdfReport } from '../../utils/pdfExport';
import { formatDateSafe } from '../../utils/formatters';

type UnifiedOrder = {
  id: string;
  orderNumber: string;
  lotNumber: string;
  type: 'ZIP' | 'DORI' | 'PO' | 'RGP';
  typeLabel: string;
  vendor: string;
  designName: string;
  date: string | null;
  status: string;
  currentStage: string;
  totalQuantity: number;
  unit: string;
  supervisor: string;
  gateOfficer: string;
  storePerson: string;
  isCancelled: boolean;
  hasScans: boolean;
  raw: POTrackingItem | RGPTrackingItem;
};

const MONTH_NAMES = [
  'All',
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const PoOrdersScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, typography, isDark } = useAppTheme();
  const user = useAuthStore((s) => s.user);
  const navigation = useNavigation<any>();
  const { showToast } = useToast();

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReportType, setSelectedReportType] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('All');
  const [selectedYear, setSelectedYear] = useState<string>('All');
  const [selectedPerson, setSelectedPerson] = useState<string>('All');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [isExporting, setIsExporting] = useState(false);
  const [sessionStartMs] = useState<number>(() => Date.now());

  // Dropdown visibility modals
  const [reportTypeModalVisible, setReportTypeModalVisible] = useState(false);
  const [monthModalVisible, setMonthModalVisible] = useState(false);
  const [yearModalVisible, setYearModalVisible] = useState(false);
  const [personModalVisible, setPersonModalVisible] = useState(false);

  // Fetch Tracking Summary (Contains POs, Zip, Doori, RGPs)
  const {
    data: trackingData,
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ['trackingSummary'],
    queryFn: () => scansApi.getTrackingSummary(),
    refetchInterval: 60000,
  });

  // Normalize all incoming orders into UnifiedOrder list
  const allOrders: UnifiedOrder[] = useMemo(() => {
    if (!trackingData) return [];
    const pos = trackingData.pos || [];
    const rgps = trackingData.rgps || [];
    const list: UnifiedOrder[] = [];

    // Map Purchase Orders (Standard, Zip, Doori)
    for (const p of pos) {
      const num = p.poNumber || `PO-${p.id}`;
      const upperNum = num.toUpperCase();
      let type: 'ZIP' | 'DORI' | 'PO' = 'PO';
      let typeLabel = 'Standard PO';

      if (p.subType === 'ZIP' || upperNum.startsWith('ZIP')) {
        type = 'ZIP';
        typeLabel = 'Zip PO';
      } else if (p.subType === 'DORI' || upperNum.startsWith('DORI') || upperNum.startsWith('DOORI')) {
        type = 'DORI';
        typeLabel = 'Dori PO';
      }

      const isCancelled = String(p.status || '').toLowerCase().includes('cancel');
      const hasScans = !!(p.gateInwardScan || p.storeScan || p.supervisorScan || (p.historyCount && p.historyCount > 0));

      list.push({
        id: `PO-${p.id || num}`,
        orderNumber: num,
        lotNumber: p.lotNumber || p.designName || num,
        type,
        typeLabel,
        vendor: p.vendor || p.vendorName || 'Vendor',
        designName: p.designName || `${typeLabel} Material`,
        date: p.date || null,
        status: p.status || 'Open',
        currentStage: p.currentStage || 'GENERATED',
        totalQuantity: Number(p.totalQuantity) || 1,
        unit: p.unit || 'PCS',
        supervisor: p.supervisorName || p.supervisor || '',
        gateOfficer: p.gateInwardScan?.officer || '',
        storePerson: p.storeScan?.officer || '',
        isCancelled,
        hasScans,
        raw: p,
      });
    }

    // Map RGPs
    for (const r of rgps) {
      const rgpNo = r.rgpNo || r.rgpNumber || `RGP-${r.id}`;
      const isCancelled = String(r.status || '').toLowerCase().includes('cancel');
      const hasScans = !!(r.gateOutScan || r.gateInScan || r.supervisorScan);

      list.push({
        id: `RGP-${r.id || rgpNo}`,
        orderNumber: rgpNo,
        lotNumber: r.entries?.[0]?.lotNo || rgpNo,
        type: 'RGP',
        typeLabel: 'RGP Gate Pass',
        vendor: r.vendor || 'Party',
        designName: r.purpose || r.entries?.[0]?.itemDesc || 'Gate Pass Material',
        date: r.date || r.createdAt || null,
        status: r.status || 'Active',
        currentStage: r.currentStage || 'GENERATED',
        totalQuantity: Number(r.entries?.[0]?.qty1) || 1,
        unit: r.entries?.[0]?.uom || 'PCS',
        supervisor: r.supervisorScan?.officer || r.preparedBy || '',
        gateOfficer: r.gateOutScan?.officer || r.gateInScan?.officer || '',
        storePerson: '',
        isCancelled,
        hasScans,
        raw: r,
      });
    }

    // If logged in as a Supervisor, show ONLY lots assigned to that supervisor
    if (user?.role === 'supervisor' && user?.name) {
      const myName = user.name.trim().toLowerCase();
      return list.filter((item) => {
        const sup = (item.supervisor || '').trim().toLowerCase();
        if (!sup) return false;
        return sup === myName || sup.includes(myName) || myName.includes(sup);
      });
    }

    return list;
  }, [trackingData, user]);

  // Compute Live Counts for Report Types Dropdown (matching image)
  const counts = useMemo(() => {
    let allCombined = allOrders.length;
    let rgpCount = 0;
    let standardPoCount = 0;
    let doriPoCount = 0;
    let zipPoCount = 0;
    let scannersCount = 0;
    let cancelledCount = 0;

    for (const item of allOrders) {
      if (item.type === 'RGP') rgpCount++;
      if (item.type === 'PO') standardPoCount++;
      if (item.type === 'DORI') doriPoCount++;
      if (item.type === 'ZIP') zipPoCount++;
      if (item.hasScans) scannersCount++;
      if (item.isCancelled) cancelledCount++;
    }

    return {
      allCombined,
      rgpCount,
      standardPoCount,
      doriPoCount,
      zipPoCount,
      scannersCount,
      cancelledCount,
    };
  }, [allOrders]);

  // Extract Unique Persons for Person Filter
  const uniquePersons = useMemo(() => {
    const set = new Set<string>();
    for (const item of allOrders) {
      if (item.supervisor) set.add(item.supervisor.trim());
      if (item.gateOfficer) set.add(item.gateOfficer.trim());
      if (item.storePerson) set.add(item.storePerson.trim());
    }
    return ['All', ...Array.from(set).sort()];
  }, [allOrders]);

  // Extract Unique Years for Year Filter
  const uniqueYears = useMemo(() => {
    const set = new Set<string>();
    for (const item of allOrders) {
      if (item.date) {
        const y = new Date(item.date).getFullYear();
        if (!isNaN(y)) set.add(String(y));
      }
    }
    if (!set.size) set.add('2026');
    return ['All', ...Array.from(set).sort((a, b) => b.localeCompare(a))];
  }, [allOrders]);

  // Filtered Orders Calculation
  const isGateOrStore = user?.role === 'gate' || user?.role === 'store';
  const hasExplicitFilter =
    !!searchQuery.trim() ||
    selectedReportType !== 'all' ||
    selectedMonth !== 'All' ||
    selectedYear !== 'All' ||
    selectedPerson !== 'All' ||
    selectedStatus !== 'all';

  const filteredOrders = useMemo(() => {
    return allOrders.filter((item) => {
      // For Gate/Store default view (no search or filter), show ONLY newly scanned orders
      if (isGateOrStore && !hasExplicitFilter) {
        const raw = (item.raw || {}) as any;
        const scanTimes = [
          raw.gateInwardScan?.time,
          raw.gateOutScan?.time,
          raw.gateInScan?.time,
          raw.storeScan?.time,
          raw.supervisorScan?.time,
        ]
          .filter(Boolean)
          .map((t: string) => new Date(t).getTime())
          .filter((ms: number) => !Number.isNaN(ms));

        const hasNewScan = scanTimes.some((ms: number) => ms >= sessionStartMs);
        if (!hasNewScan) return false;

        // In Gate panel, once Store or Supervisor picks it up, hide from default queue
        if (user?.role === 'gate') {
          const pickedByStoreOrSup =
            item.currentStage === 'AT_STORE' ||
            item.currentStage === 'CLOSED' ||
            !!raw.storeScan ||
            !!raw.supervisorScan;
          if (pickedByStoreOrSup) return false;
        }
      }

      // 1. Report Type Filter
      if (selectedReportType === 'rgp' && item.type !== 'RGP') return false;
      if (selectedReportType === 'standard_po' && item.type !== 'PO') return false;
      if (selectedReportType === 'dori_po' && item.type !== 'DORI') return false;
      if (selectedReportType === 'zip_po' && item.type !== 'ZIP') return false;
      if (selectedReportType === 'scanners' && !item.hasScans) return false;
      if (selectedReportType === 'cancelled' && !item.isCancelled) return false;

      // 2. Month Filter
      if (selectedMonth !== 'All' && item.date) {
        const itemMonthIdx = new Date(item.date).getMonth();
        const targetMonthIdx = MONTH_NAMES.indexOf(selectedMonth) - 1;
        if (itemMonthIdx !== targetMonthIdx) return false;
      }

      // 3. Year Filter
      if (selectedYear !== 'All' && item.date) {
        const itemYear = String(new Date(item.date).getFullYear());
        if (itemYear !== selectedYear) return false;
      }

      // 4. Person Filter (Supervisor, Gate, or Store)
      if (selectedPerson !== 'All') {
        const pTarget = selectedPerson.toLowerCase();
        const matchesSup = item.supervisor.toLowerCase().includes(pTarget);
        const matchesGate = item.gateOfficer.toLowerCase().includes(pTarget);
        const matchesStore = item.storePerson.toLowerCase().includes(pTarget);
        if (!matchesSup && !matchesGate && !matchesStore) return false;
      }

      // 5. Status / Stage Filter
      if (selectedStatus !== 'all') {
        const st = String(item.status || '').toLowerCase();
        const stage = String(item.currentStage || '').toLowerCase();
        if (selectedStatus === 'at_gate' && !st.includes('gate') && !stage.includes('gate')) return false;
        if (selectedStatus === 'in_store' && !st.includes('store') && !stage.includes('store')) return false;
        if (selectedStatus === 'closed' && !st.includes('close') && !st.includes('receiv') && !stage.includes('close')) return false;
        if (selectedStatus === 'half' && !st.includes('half') && !st.includes('partial')) return false;
      }

      // 6. Search Query (PO #, Lot #, Vendor, Person, Style)
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchesNum = item.orderNumber.toLowerCase().includes(q);
        const matchesLot = item.lotNumber.toLowerCase().includes(q);
        const matchesVendor = item.vendor.toLowerCase().includes(q);
        const matchesDesign = item.designName.toLowerCase().includes(q);
        const matchesSup = item.supervisor.toLowerCase().includes(q);
        if (!matchesNum && !matchesLot && !matchesVendor && !matchesDesign && !matchesSup) {
          return false;
        }
      }

      return true;
    });
  }, [
    allOrders,
    selectedReportType,
    selectedMonth,
    selectedYear,
    selectedPerson,
    selectedStatus,
    searchQuery,
    isGateOrStore,
    hasExplicitFilter,
    sessionStartMs,
    user?.role,
  ]);

  // Handle Export PDF
  const handleExportPdf = async () => {
    if (isExporting) return;
    setIsExporting(true);
    showToast({ message: 'Compiling PDF report with active filters...', type: 'info' });

    try {
      const reportRecords = filteredOrders.map((o) => ({
        id: o.id,
        lotNumber: o.orderNumber,
        materialName: `${o.typeLabel}: ${o.designName}`,
        status: (o.status.toLowerCase().includes('close') || o.status.toLowerCase().includes('receiv'))
          ? ('closed' as const)
          : ('arrived_at_gate' as const),
        scannedAt: o.date || new Date().toISOString(),
        scannedBy: o.supervisor || o.gateOfficer || 'Staff',
        supplier: o.vendor,
        totalQuantity: o.totalQuantity,
        unit: o.unit,
        docType: o.type === 'RGP' ? ('RGP' as const) : ('PO' as const),
        gateOperatorId: 1,
        gateOperatorName: o.gateOfficer || 'Gate Security',
        gateScannedAt: o.date || new Date().toISOString(),
        assignedSupervisorName: o.supervisor || 'Supervisor',
      }));

      const html = generateScansReportHtml(reportRecords, {
        title: 'PO & GATE PASS AUDIT REPORT',
        subtitle: `Filtered: ${selectedReportType.toUpperCase()} | Month: ${selectedMonth} | Year: ${selectedYear} | Records: ${filteredOrders.length}`,
        generatedBy: 'PO Tracking System',
      });

      await downloadPdfReport(html, `Orders_Report_${Date.now()}`);
      showToast({ message: 'Report exported successfully!', type: 'success' });
    } catch (err: any) {
      showToast({ message: err?.message || 'Failed to export PDF', type: 'error' });
    } finally {
      setIsExporting(false);
    }
  };

  const getBadgeStyle = (type: UnifiedOrder['type']) => {
    switch (type) {
      case 'ZIP':
        return { bg: '#EDE9FE', border: '#8B5CF6', text: '#6D28D9' };
      case 'DORI':
        return { bg: '#FEF3C7', border: '#F59E0B', text: '#B45309' };
      case 'RGP':
        return { bg: '#D1FAE5', border: '#10B981', text: '#047857' };
      case 'PO':
      default:
        return { bg: '#DBEAFE', border: '#3B82F6', text: '#1D4ED8' };
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      {/* Top Header Row with Back Button, Title and Notification Bell */}
      <View style={[styles.headerRow, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={[styles.headerLeft, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => {
              if (navigation.canGoBack()) {
                navigation.goBack();
              }
            }}
            hitSlop={10}
            style={[styles.refreshBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
          >
            <Ionicons name="arrow-back" size={18} color={colors.text} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={[styles.screenTitle, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
              Orders & PO Registry
            </Text>
            <Text style={[styles.screenSubtitle, { color: colors.textSecondary }]}>
              {filteredOrders.length} of {allOrders.length} orders tracked
            </Text>
          </View>
        </View>

        <View style={styles.headerRightActions}>
          <Pressable
            onPress={() => refetch()}
            hitSlop={8}
            style={[styles.refreshBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
          >
            <Ionicons name="reload" size={17} color={isRefetching ? colors.primary : colors.textSecondary} />
          </Pressable>

          <NotificationBellButton />
        </View>
      </View>

      {/* Search Bar Row */}
      <View style={[styles.searchRow, { backgroundColor: colors.surface }]}>
        <View style={[styles.searchContainer, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
          <Ionicons name="search" size={18} color={colors.textSecondary} style={{ marginRight: 8 }} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search PO #, Lot #, Vendor, Person, Style..."
            placeholderTextColor={colors.textSecondary}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={handleExportPdf}
          disabled={isExporting}
          style={[styles.exportBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
        >
          {isExporting ? (
            <BubbleLoading size={16} />
          ) : (
            <Ionicons name="document-text-outline" size={16} color={colors.primary} />
          )}
          <Text style={[styles.exportBtnText, { color: colors.primary }]}>PDF</Text>
        </Pressable>
      </View>

      {/* Filter Chips Bar (Exact Layout from Image) */}
      <View style={[styles.filterBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {/* 1. Report Types Filter Dropdown Button */}
          <Pressable
            onPress={() => setReportTypeModalVisible(true)}
            style={[
              styles.dropdownPill,
              {
                borderColor: selectedReportType !== 'all' ? colors.primary : colors.border,
                backgroundColor: selectedReportType !== 'all' ? (isDark ? 'rgba(59, 130, 246, 0.15)' : '#EFF6FF') : colors.surfaceSubtle,
              },
            ]}
          >
            <Text style={[styles.dropdownPillLabel, { color: colors.textSecondary }]}>Report Types</Text>
            <View style={styles.dropdownValueBadge}>
              <Text style={[styles.dropdownValueText, { color: colors.text }]}>
                {selectedReportType === 'all'
                  ? 'All'
                  : selectedReportType === 'rgp'
                  ? 'RGP'
                  : selectedReportType === 'standard_po'
                  ? 'PO'
                  : selectedReportType === 'dori_po'
                  ? 'Dori'
                  : selectedReportType === 'zip_po'
                  ? 'Zip'
                  : selectedReportType}
              </Text>
              <Ionicons name="caret-down" size={12} color={colors.textSecondary} style={{ marginLeft: 4 }} />
            </View>
          </Pressable>

          {/* 2. Months Dropdown Button */}
          <Pressable
            onPress={() => setMonthModalVisible(true)}
            style={[
              styles.dropdownPill,
              {
                borderColor: selectedMonth !== 'All' ? colors.primary : colors.border,
                backgroundColor: selectedMonth !== 'All' ? (isDark ? 'rgba(59, 130, 246, 0.15)' : '#EFF6FF') : colors.surfaceSubtle,
              },
            ]}
          >
            <Text style={[styles.dropdownPillLabel, { color: colors.textSecondary }]}>Months</Text>
            <View style={styles.dropdownValueBadge}>
              <Text style={[styles.dropdownValueText, { color: colors.text }]}>{selectedMonth}</Text>
              <Ionicons name="caret-down" size={12} color={colors.textSecondary} style={{ marginLeft: 4 }} />
            </View>
          </Pressable>

          {/* 3. Years Dropdown Button */}
          <Pressable
            onPress={() => setYearModalVisible(true)}
            style={[
              styles.dropdownPill,
              {
                borderColor: selectedYear !== 'All' ? colors.primary : colors.border,
                backgroundColor: selectedYear !== 'All' ? (isDark ? 'rgba(59, 130, 246, 0.15)' : '#EFF6FF') : colors.surfaceSubtle,
              },
            ]}
          >
            <Text style={[styles.dropdownPillLabel, { color: colors.textSecondary }]}>Years</Text>
            <View style={styles.dropdownValueBadge}>
              <Text style={[styles.dropdownValueText, { color: colors.text }]}>{selectedYear}</Text>
              <Ionicons name="caret-down" size={12} color={colors.textSecondary} style={{ marginLeft: 4 }} />
            </View>
          </Pressable>

          {/* 4. Person Wise Filter Dropdown Button */}
          <Pressable
            onPress={() => setPersonModalVisible(true)}
            style={[
              styles.dropdownPill,
              {
                borderColor: selectedPerson !== 'All' ? colors.primary : colors.border,
                backgroundColor: selectedPerson !== 'All' ? (isDark ? 'rgba(59, 130, 246, 0.15)' : '#EFF6FF') : colors.surfaceSubtle,
              },
            ]}
          >
            <Ionicons name="person-outline" size={13} color={colors.primary} style={{ marginRight: 4 }} />
            <Text style={[styles.dropdownPillLabel, { color: colors.textSecondary }]}>Person</Text>
            <View style={styles.dropdownValueBadge}>
              <Text numberOfLines={1} style={[styles.dropdownValueText, { color: colors.text, maxWidth: 80 }]}>
                {selectedPerson}
              </Text>
              <Ionicons name="caret-down" size={12} color={colors.textSecondary} style={{ marginLeft: 4 }} />
            </View>
          </Pressable>

          {/* 5. Clear All Filters Button */}
          {(selectedReportType !== 'all' || selectedMonth !== 'All' || selectedYear !== 'All' || selectedPerson !== 'All' || searchQuery) && (
            <Pressable
              onPress={() => {
                setSelectedReportType('all');
                setSelectedMonth('All');
                setSelectedYear('All');
                setSelectedPerson('All');
                setSelectedStatus('all');
                setSearchQuery('');
              }}
              style={[styles.clearPill, { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.2)' : '#FEE2E2' }]}
            >
              <Ionicons name="close" size={14} color="#EF4444" />
              <Text style={styles.clearPillText}>Reset</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>

      {/* Main Order List */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <BubbleLoading size={40} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Loading live orders...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredOrders}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="file-tray-outline" size={54} color={colors.border} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {isGateOrStore && !hasExplicitFilter ? 'Ready for New Scans' : 'No Orders Found'}
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                {isGateOrStore && !hasExplicitFilter
                  ? 'Newly scanned orders will appear here. Use Search or Filters above to track older orders.'
                  : searchQuery || selectedReportType !== 'all'
                  ? 'No records match your active search or filter selection.'
                  : 'All quiet! No pending POs or gate passes registered.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const badge = getBadgeStyle(item.type);
            const isClosed = item.currentStage === 'CLOSED' || item.status.toLowerCase().includes('close') || item.status.toLowerCase().includes('receiv');
            const isAtGate = item.currentStage === 'AT_GATE' || item.status.toLowerCase().includes('gate');
            const cleanDesign =
              item.designName &&
              item.designName !== item.orderNumber &&
              !item.designName.toLowerCase().startsWith('old po ')
                ? item.designName
                : null;
            const formattedDate = item.date
              ? formatDateSafe(item.date, 'dd MMM yyyy')
              : '';

            return (
              <View style={[styles.orderCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                {/* Top Badge Row: Type Badge on left, Status Pill on right (zero overlap) */}
                <View style={styles.cardHeader}>
                  <View style={[styles.typeBadge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                    <Text style={[styles.typeBadgeText, { color: badge.text }]}>{item.typeLabel}</Text>
                  </View>

                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: isClosed
                          ? '#DCFCE7'
                          : isAtGate
                          ? '#FEF3C7'
                          : isDark
                          ? 'rgba(59, 130, 246, 0.15)'
                          : '#EFF6FF',
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.statusPillText,
                        {
                          color: isClosed ? '#15803D' : isAtGate ? '#B45309' : '#1D4ED8',
                        },
                      ]}
                    >
                      {item.status}
                    </Text>
                  </View>
                </View>

                {/* Prominent Order Number + Optional Material / Design Name */}
                <Text numberOfLines={1} style={[styles.orderNum, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
                  {item.orderNumber}
                </Text>
                {cleanDesign ? (
                  <Text numberOfLines={2} style={[styles.designTitle, { color: colors.textSecondary }]}>
                    {cleanDesign}
                  </Text>
                ) : null}

                {/* Details Grid */}
                <View style={[styles.metaGrid, { backgroundColor: colors.surfaceSubtle }]}>
                  <View style={styles.metaRow}>
                    <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Supplier / Party:</Text>
                    <Text numberOfLines={1} style={[styles.metaValue, { color: colors.text }]}>
                      {item.vendor}
                    </Text>
                  </View>

                  <View style={styles.metaRow}>
                    <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Quantity / Pcs:</Text>
                    <Text style={[styles.metaValue, { color: colors.primary, fontWeight: '700' }]}>
                      {item.totalQuantity} {item.unit}
                    </Text>
                  </View>

                  {item.supervisor ? (
                    <View style={styles.metaRow}>
                      <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Supervisor:</Text>
                      <Text numberOfLines={1} style={[styles.metaValue, { color: colors.text }]}>
                        {item.supervisor}
                      </Text>
                    </View>
                  ) : null}

                  {item.gateOfficer ? (
                    <View style={styles.metaRow}>
                      <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Gate Officer:</Text>
                      <Text numberOfLines={1} style={[styles.metaValue, { color: colors.text }]}>
                        {item.gateOfficer}
                      </Text>
                    </View>
                  ) : null}

                  {formattedDate ? (
                    <View style={styles.metaRow}>
                      <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Date / Entry:</Text>
                      <Text style={[styles.metaValue, { color: colors.textSecondary }]}>
                        {formattedDate}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Card Actions */}
                <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
                  <Pressable
                    onPress={() => {
                      navigation.navigate('WorkflowTracker', { poOrRgp: item.orderNumber, fromAlarm: true });
                    }}
                    style={[styles.trackBtn, { borderColor: colors.primary }]}
                  >
                    <Ionicons name="git-network-outline" size={14} color={colors.primary} />
                    <Text style={[styles.trackBtnText, { color: colors.primary }]}>Track Flow</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      Share.share({
                        message: `*${item.typeLabel}: ${item.orderNumber}*\nVendor: ${item.vendor}\nMaterial: ${item.designName}\nQty: ${item.totalQuantity} ${item.unit}\nStatus: ${item.status}\nAssigned: ${item.supervisor || 'Staff'}`,
                      });
                    }}
                    style={[styles.shareIconBtn, { backgroundColor: colors.surfaceSubtle }]}
                  >
                    <Ionicons name="share-social-outline" size={16} color={colors.textSecondary} />
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      )}

      {/* =========================================================================
          REPORT TYPES FILTER MODAL (Exact Replicating User Uploaded Image 1)
          ========================================================================= */}
      <Modal
        visible={reportTypeModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setReportTypeModalVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setReportTypeModalVisible(false)}>
          <View style={[styles.dropdownCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Header: All Combined */}
            <Pressable
              onPress={() => {
                setSelectedReportType('all');
                setReportTypeModalVisible(false);
              }}
              style={[
                styles.reportTypeHeaderItem,
                { backgroundColor: selectedReportType === 'all' ? '#4A0E17' : colors.surfaceSubtle },
              ]}
            >
              <View style={styles.checkboxRow}>
                <Ionicons
                  name={selectedReportType === 'all' ? 'checkbox' : 'square-outline'}
                  size={19}
                  color={selectedReportType === 'all' ? '#FFFFFF' : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.reportTypeHeaderLabel,
                    { color: selectedReportType === 'all' ? '#FFFFFF' : colors.text },
                  ]}
                >
                  All Combined
                </Text>
              </View>
              <Text
                style={[
                  styles.reportTypeCount,
                  { color: selectedReportType === 'all' ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                {counts.allCombined}
              </Text>
            </Pressable>

            {/* List of Report Types with Checkboxes & Counts */}
            <ScrollView style={{ maxHeight: 300 }}>
              {[
                { id: 'rgp', label: 'RGP Gate Pass', count: counts.rgpCount },
                { id: 'standard_po', label: 'Standard PO', count: counts.standardPoCount },
                { id: 'dori_po', label: 'Dori PO', count: counts.doriPoCount },
                { id: 'zip_po', label: 'Zip PO', count: counts.zipPoCount },
                { id: 'scanners', label: 'Scanners', count: counts.scannersCount },
                { id: 'cancelled', label: 'Cancelled', count: counts.cancelledCount },
              ].map((opt) => {
                const isSelected = selectedReportType === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      setSelectedReportType(opt.id);
                      setReportTypeModalVisible(false);
                    }}
                    style={[
                      styles.reportTypeItem,
                      {
                        borderBottomColor: colors.border,
                        backgroundColor: isSelected ? (isDark ? 'rgba(255,255,255,0.06)' : '#F8FAFC') : 'transparent',
                      },
                    ]}
                  >
                    <View style={styles.checkboxRow}>
                      <Ionicons
                        name={isSelected ? 'checkbox' : 'square-outline'}
                        size={19}
                        color={isSelected ? colors.primary : colors.textSecondary}
                      />
                      <Text style={[styles.reportTypeLabel, { color: colors.text, fontWeight: isSelected ? '700' : '500' }]}>
                        {opt.label}
                      </Text>
                    </View>
                    <Text style={[styles.reportTypeCount, { color: colors.textSecondary }]}>{opt.count}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* =========================================================================
          MONTH SELECTOR MODAL
          ========================================================================= */}
      <Modal
        visible={monthModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMonthModalVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setMonthModalVisible(false)}>
          <View style={[styles.simplePickerCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>Select Month</Text>
            <ScrollView style={{ maxHeight: 280 }}>
              {MONTH_NAMES.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => {
                    setSelectedMonth(m);
                    setMonthModalVisible(false);
                  }}
                  style={[
                    styles.pickerItem,
                    {
                      backgroundColor: selectedMonth === m ? (isDark ? 'rgba(59,130,246,0.2)' : '#EFF6FF') : 'transparent',
                    },
                  ]}
                >
                  <Text style={[styles.pickerItemText, { color: selectedMonth === m ? colors.primary : colors.text }]}>
                    {m === 'All' ? 'All Months' : m}
                  </Text>
                  {selectedMonth === m && <Ionicons name="checkmark" size={18} color={colors.primary} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* =========================================================================
          YEAR SELECTOR MODAL
          ========================================================================= */}
      <Modal
        visible={yearModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setYearModalVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setYearModalVisible(false)}>
          <View style={[styles.simplePickerCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>Select Year</Text>
            <ScrollView style={{ maxHeight: 240 }}>
              {uniqueYears.map((y) => (
                <Pressable
                  key={y}
                  onPress={() => {
                    setSelectedYear(y);
                    setYearModalVisible(false);
                  }}
                  style={[
                    styles.pickerItem,
                    {
                      backgroundColor: selectedYear === y ? (isDark ? 'rgba(59,130,246,0.2)' : '#EFF6FF') : 'transparent',
                    },
                  ]}
                >
                  <Text style={[styles.pickerItemText, { color: selectedYear === y ? colors.primary : colors.text }]}>
                    {y === 'All' ? 'All Years' : y}
                  </Text>
                  {selectedYear === y && <Ionicons name="checkmark" size={18} color={colors.primary} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* =========================================================================
          PERSON WISE SELECTOR MODAL
          ========================================================================= */}
      <Modal
        visible={personModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPersonModalVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPersonModalVisible(false)}>
          <View style={[styles.simplePickerCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>Filter by Person / Supervisor</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {uniquePersons.map((p) => (
                <Pressable
                  key={p}
                  onPress={() => {
                    setSelectedPerson(p);
                    setPersonModalVisible(false);
                  }}
                  style={[
                    styles.pickerItem,
                    {
                      backgroundColor: selectedPerson === p ? (isDark ? 'rgba(59,130,246,0.2)' : '#EFF6FF') : 'transparent',
                    },
                  ]}
                >
                  <Text style={[styles.pickerItemText, { color: selectedPerson === p ? colors.primary : colors.text }]}>
                    {p === 'All' ? 'All Staff & Supervisors' : p}
                  </Text>
                  {selectedPerson === p && <Ionicons name="checkmark" size={18} color={colors.primary} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flex: 1,
  },
  screenTitle: {
    fontSize: 20,
    letterSpacing: -0.4,
  },
  screenSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  searchContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
  },
  exportBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  filterBar: {
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  filterScroll: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  dropdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
  },
  dropdownPillLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  dropdownValueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dropdownValueText: {
    fontSize: 12,
    fontWeight: '700',
  },
  clearPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  clearPillText: {
    color: '#EF4444',
    fontSize: 11,
    fontWeight: '700',
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  loadingText: {
    fontSize: 13,
    marginTop: 12,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 14,
  },
  emptySubtitle: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 32,
  },
  orderCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  typeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  typeBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  orderNum: {
    fontSize: 17,
    marginBottom: 4,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  designTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 10,
  },
  metaGrid: {
    borderRadius: 8,
    padding: 10,
    gap: 6,
    marginBottom: 10,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaLabel: {
    fontSize: 12,
  },
  metaValue: {
    fontSize: 12,
    fontWeight: '500',
    maxWidth: '65%',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
  },
  trackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
  },
  trackBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  shareIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dropdownCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  reportTypeHeaderItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  reportTypeHeaderLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reportTypeItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  reportTypeLabel: {
    fontSize: 13.5,
  },
  reportTypeCount: {
    fontSize: 13,
    fontWeight: '700',
  },
  simplePickerCard: {
    width: '100%',
    maxWidth: 300,
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  pickerTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 12,
  },
  pickerItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginBottom: 2,
  },
  pickerItemText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
});
