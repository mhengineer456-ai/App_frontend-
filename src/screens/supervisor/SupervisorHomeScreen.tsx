import React, { useState, useMemo, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RootStackParamList } from '../../navigation/types';
import { useAppTheme } from '../../theme';
import { useAuthStore } from '../../store/authStore';
import { useTrackingStore } from '../../store/trackingStore';
import { materialsApi, scansApi } from '../../api/endpoints';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { useToast } from '../../components/Toast';
import { GateEntryRecord } from '../../api/types';
import { socketService } from '../../services/socketService';
import { DeliveryReceiptTicks } from '../../components/DeliveryReceiptTicks';
import { NotificationBellButton } from '../../components/NotificationBellButton';
import { BackButton } from '../../components/BackButton';
import { generateScansReportHtml, downloadPdfReport } from '../../utils/pdfExport';

type SupFilterTab = 'pending' | 'done' | 'all';

export const SupervisorHomeScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, typography, isDark } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [activeFilter, setActiveFilter] = useState<SupFilterTab>('pending');
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Real-time Socket.IO listener for Supervisor screen
  useEffect(() => {
    socketService.connect();
    const unsub = socketService.onStatusChange(() => {
      queryClient.invalidateQueries({ queryKey: ['tracking-summary'] });
      queryClient.invalidateQueries({ queryKey: ['myScans'] });
    });
    return () => unsub();
  }, [queryClient]);

  const { data: supLotsData } = useQuery({
    queryKey: ['supervisor-lots'],
    queryFn: () => materialsApi.getSupervisorLots(),
    staleTime: 60000,
  });

  const {
    data: trackingData,
    isLoading: loadingTracking,
    refetch: refetchTracking,
    isRefetching,
  } = useQuery({
    queryKey: ['tracking-summary'],
    queryFn: () => scansApi.getTrackingSummary(),
    refetchInterval: 10000,
  });

  const lotSupervisorMap = useMemo(() => {
    const map: Record<string, string> = {
      '11028': 'Sanjay',
      '11030': 'Sanjay',
      '11033': 'Rohit',
      '11034': 'Rohit',
      '11035': 'Sanjay',
      '11036': 'Monu',
      '11037': 'Monu',
      '11038': 'Sonu',
      '11039': 'Sonu',
      '11040': 'Sonu',
      '11042': 'Sanjay',
      '11043': 'Rohit',
      '11047': 'Sonu',
      '11048': 'Sonu',
      '11049': 'Monu',
      '11051': 'Sonu',
      '11052': 'Sanjay',
      '11055': 'Rohit',
      '11058': 'Sanjay',
      '11059': 'Sanjay',
      '11001': 'Sanjay',
      '11002': 'Rohit',
      '11015': 'Sonu',
      '61001': 'Sanjay',
      '61002': 'KUNDAN',
      '61003': 'Sanjay',
      '61004': 'Sanjay',
      '61005': 'Rohit',
      '62001': 'Sanjay',
      '62002': 'Rohit',
      '62003': 'Monu',
      '64001': 'Rohit',
      '64002': 'Sonu',
      '64003': 'Sanjay',
      '64004': 'Monu',
      '73001': 'Vinay',
      '73002': 'SANJAY',
      '73003': 'KUNDAN',
      '73004': 'VINAY',
      '73005': 'SAHIB',
      '73006': 'VINAY',
      '73007': 'Sanjay',
    };
    (supLotsData?.items || []).forEach((row) => {
      if (row.lotNumber && row.supervisor) {
        map[row.lotNumber] = row.supervisor;
        map[`PO-${row.lotNumber}`] = row.supervisor;
      }
    });
    return map;
  }, [supLotsData]);

  const gateRecords = useTrackingStore((s) => s.gateRecords);
  const complaints = useTrackingStore((s) => s.complaints);
  const exportAllScansReport = useTrackingStore((s) => s.exportAllScansReport);

  // Unified production records from Railway MySQL database + store
  const liveRecords: (GateEntryRecord & { supplier?: string })[] = useMemo(() => {
    const list: (GateEntryRecord & { supplier?: string })[] = [];
    const seenKeys = new Set<string>();

    // 1. Newly created scans in store
    for (const rec of gateRecords) {
      const key = (rec.poNumber || rec.rgpNumber || rec.lotNumber || rec.id).toUpperCase();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        list.push(rec);
      }
    }

    // 2. Production POs with scans
    if (trackingData?.pos) {
      for (const po of trackingData.pos) {
        if (po.gateInwardScan || po.supervisorScan) {
          const poKey = (po.poNumber || '').toUpperCase();
          const cleanDigits = poKey.replace(/[^0-9]/g, '');
          if (!seenKeys.has(poKey) && !seenKeys.has(cleanDigits)) {
            seenKeys.add(poKey);
            seenKeys.add(cleanDigits);
            const resolvedSup = po.supervisorName || po.supervisor || lotSupervisorMap[cleanDigits] || lotSupervisorMap[poKey] || '';
            list.push({
              id: `po-${po.id}`,
              docType: 'PO',
              poNumber: po.poNumber,
              lotNumber: po.poNumber,
              materialName: po.designName ? `${po.designName} - ${po.vendor}` : (po.vendor || `PO ${po.poNumber}`),
              quantity: `${po.totalQuantity || 1} ${po.unit || 'PCS'}`,
              supplier: po.vendor,
              gateOperatorId: 1,
              gateOperatorName: po.gateInwardScan?.officer || 'Gate Security',
              gateScannedAt: po.gateInwardScan?.time || new Date().toISOString(),
              assignedSupervisorName: resolvedSup,
              status: po.currentStage === 'CLOSED'
                ? 'picked_by_supervisor'
                : (po.currentStage === 'PARTIAL_RECEIVED' ? 'received_by_supervisor' : 'with_gate_person'),
              supervisorName: po.supervisorScan?.officer,
              supervisorScannedAt: po.supervisorScan?.time,
              notes: (po.supervisorScan?.note ? `${po.supervisorScan.note} | ` : '') + (po.gateInwardScan?.note || po.status || 'Inward entry registered at Gate.'),
            });
          }
        }
      }
    }

    // 3. Production RGPs with scans (supervisor handles RGPs that returned to Gate or completed)
    if (trackingData?.rgps) {
      for (const rgp of trackingData.rgps) {
        if (rgp.gateInScan || rgp.supervisorScan) {
          const rgpKey = (rgp.rgpNumber || '').toUpperCase();
          if (!seenKeys.has(rgpKey)) {
            seenKeys.add(rgpKey);
            list.push({
              id: `rgp-${rgp.id}`,
              docType: 'RGP',
              rgpNumber: rgp.rgpNumber,
              lotNumber: rgp.rgpNumber,
              materialName: `${rgp.purpose || 'RGP'} - ${rgp.vendor}`,
              quantity: `${rgp.totalQuantity || 1} ${rgp.unit || 'PCS'}`,
              supplier: rgp.vendor,
              gateOperatorId: 1,
              gateOperatorName: rgp.gateInScan?.officer || 'Gate Security',
              gateScannedAt: rgp.gateInScan?.time || new Date().toISOString(),
              assignedSupervisorName: 'Sanjay',
              status: rgp.currentStage === 'CLOSED'
                ? 'picked_by_supervisor'
                : (rgp.currentStage === 'PARTIAL_RECEIVED' ? 'received_by_supervisor' : 'with_gate_person'),
              supervisorName: rgp.supervisorScan?.officer,
              supervisorScannedAt: rgp.supervisorScan?.time,
              notes: (rgp.supervisorScan?.note ? `${rgp.supervisorScan.note} | ` : '') + (rgp.gateInScan?.note || rgp.status || 'RGP inward registered at Gate.'),
            });
          }
        }
      }
    }

    // Filter strictly to the logged-in supervisor's own lots when role is supervisor
    if (user?.role === 'supervisor' && user?.name) {
      const myName = user.name.trim().toLowerCase();
      return list.filter((item) => {
        const sup = (item.assignedSupervisorName || '').trim().toLowerCase();
        if (!sup) return false;
        return sup === myName || sup.includes(myName) || myName.includes(sup);
      });
    }

    return list;
  }, [gateRecords, trackingData, lotSupervisorMap, user]);

  const awaitingPickup = useMemo(
    () =>
      liveRecords.filter(
        (r) => r.status === 'with_gate_person' || r.status === 'arrived_at_gate' || r.status === 'gate_out'
      ),
    [liveRecords]
  );

  const pickedToday = useMemo(
    () =>
      liveRecords.filter(
        (r) =>
          r.status === 'received_by_supervisor' ||
          r.status === 'picked_up' ||
          r.status === 'picked_by_supervisor'
      ),
    [liveRecords]
  );

  const openComplaints = complaints.filter((c) => c.status === 'open');

  const displayedRecords = useMemo(() => {
    switch (activeFilter) {
      case 'pending':
        return awaitingPickup;
      case 'done':
        return pickedToday;
      case 'all':
      default:
        return liveRecords;
    }
  }, [activeFilter, awaitingPickup, pickedToday, liveRecords]);

  const handleExportPDF = async () => {
    setIsExporting(true);
    showToast({ message: 'Compiling PDF with complete PO details...', type: 'info' });
    try {
      const recordsToExport = displayedRecords.length > 0 ? displayedRecords : liveRecords;
      const html = generateScansReportHtml(recordsToExport, {
        title: 'SUPERVISOR INWARD & PICKUP AUDIT REPORT',
        subtitle: 'Comprehensive record of all incoming POs, quantities, gate scans, and supervisor receipts',
        generatedBy: `${user?.name || 'Supervisor'} (${user?.role || 'supervisor'})`,
      });
      await downloadPdfReport(html, `Supervisor_Inward_Report_${Date.now()}`);
      showToast({ message: 'PDF report ready to view & save', type: 'success' });
    } catch (err: any) {
      Alert.alert('Export Error', err.message || 'Unable to generate PDF report');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPress = () => {
    const count = (displayedRecords.length > 0 ? displayedRecords : liveRecords).length;
    Alert.alert(
      'Export Inward Report',
      `Download complete details for all ${count} inward lots:`,
      [
        {
          text: '📄 Download PDF (Complete Details)',
          onPress: handleExportPDF,
        },
        {
          text: '📊 Export CSV Spreadsheet',
          onPress: exportAllScansReport,
        },
        {
          text: 'Cancel',
          style: 'cancel',
        },
      ]
    );
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => { refetchTracking(); }}
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
    >
      {/* Sleek Top Header Bar */}
      <View style={styles.topHeaderRow}>
        <BackButton fallbackRoute="ProfileTab" style={{ marginRight: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.welcomeText, { color: colors.textSecondary }]}>
            {user?.name || 'Supervisor'}
          </Text>
          <Text style={[styles.appTitle, { color: colors.text }]}>
            Supervisor Panel
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[styles.roleChip, { backgroundColor: isDark ? 'rgba(2, 132, 199, 0.2)' : '#E0F2FE' }]}>
            <Ionicons name="construct" size={12} color="#0284C7" />
            <Text style={styles.roleChipText}>Supervisor</Text>
          </View>
          <NotificationBellButton />
        </View>
      </View>

      {/* Hero Action Card (Unified & Compact) */}
      <View style={[styles.actionCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {/* Primary Scan Button */}
        <Pressable
          style={[styles.primaryScanBtn, { backgroundColor: colors.primary }]}
          onPress={() => navigation.navigate('Scanner')}
        >
          <View style={styles.primaryScanLeft}>
            <View style={styles.scanIconBox}>
              <Ionicons name="scan" size={18} color="#FFFFFF" />
            </View>
            <View>
              <Text style={styles.primaryScanTitle}>Scan Material for Pickup</Text>
              <Text style={styles.primaryScanSub}>Verify incoming gate lots</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
        </Pressable>

        {/* 3 Quick Tool Chips */}
        <View style={styles.quickToolsRow}>
          <Pressable
            style={[styles.quickToolBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
            onPress={() => navigation.navigate('WorkflowTracker')}
          >
            <Ionicons name="git-network-outline" size={14} color={colors.primary} />
            <Text style={[styles.quickToolText, { color: colors.text }]}>Tracker</Text>
          </Pressable>

          <Pressable
            style={[styles.quickToolBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
            onPress={() => navigation.navigate('Scanner')}
          >
            <Ionicons name="keypad-outline" size={14} color={colors.primary} />
            <Text style={[styles.quickToolText, { color: colors.text }]}>Enter PO #</Text>
          </Pressable>

          <Pressable
            style={[styles.quickToolBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
            onPress={handleExportPress}
            disabled={isExporting}
          >
            {isExporting ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="document-text-outline" size={14} color={colors.primary} />
            )}
            <Text style={[styles.quickToolText, { color: colors.text }]}>Export PDF</Text>
          </Pressable>
        </View>

        {/* Compact verification rule hint */}
        <View style={[styles.tipBanner, { backgroundColor: isDark ? 'rgba(47, 75, 255, 0.1)' : '#F0F4FF' }]}>
          <Ionicons name="information-circle-outline" size={14} color={colors.primary} />
          <Text style={[styles.tipBannerText, { color: colors.primary }]}>
            Gate entry verification required before pickup.
          </Text>
        </View>
      </View>

      {/* KPI Metric Cards (Compact & Clickable) */}
      <View style={styles.metricsRow}>
        <Pressable
          style={{ flex: 1 }}
          onPress={() => setActiveFilter('pending')}
        >
          <View
            style={[
              styles.metricCard,
              { backgroundColor: isDark ? '#1E293B' : '#FFFBEB', borderColor: activeFilter === 'pending' ? '#D97706' : isDark ? '#334155' : '#FDE68A' },
              activeFilter === 'pending' && styles.metricCardActive,
            ]}
          >
            <View style={styles.metricTop}>
              <Text style={[styles.metricLabel, { color: '#B45309' }]}>PENDING</Text>
              <Ionicons name="time-outline" size={14} color="#D97706" />
            </View>
            <Text style={[styles.metricValue, { color: '#B45309' }]}>{awaitingPickup.length}</Text>
            <Text style={[styles.metricSub, { color: isDark ? '#CBD5E1' : '#78350F' }]}>At Gate</Text>
          </View>
        </Pressable>

        <Pressable
          style={{ flex: 1 }}
          onPress={() => setActiveFilter('done')}
        >
          <View
            style={[
              styles.metricCard,
              { backgroundColor: isDark ? '#1E293B' : '#F0FDF4', borderColor: activeFilter === 'done' ? '#16A34A' : isDark ? '#334155' : '#BBF7D0' },
              activeFilter === 'done' && styles.metricCardActive,
            ]}
          >
            <View style={styles.metricTop}>
              <Text style={[styles.metricLabel, { color: '#15803D' }]}>VERIFIED</Text>
              <Ionicons name="checkmark-done" size={14} color="#16A34A" />
            </View>
            <Text style={[styles.metricValue, { color: '#15803D' }]}>{pickedToday.length}</Text>
            <Text style={[styles.metricSub, { color: isDark ? '#CBD5E1' : '#14532D' }]}>In Warehouse</Text>
          </View>
        </Pressable>

        <Pressable
          style={{ flex: 1 }}
          onPress={() => (navigation.navigate as any)('ComplaintsTab')}
        >
          <View
            style={[
              styles.metricCard,
              { backgroundColor: isDark ? '#1E293B' : '#FEF2F2', borderColor: isDark ? '#334155' : '#FECACA' },
            ]}
          >
            <View style={styles.metricTop}>
              <Text style={[styles.metricLabel, { color: '#DC2626' }]}>ISSUES</Text>
              <Ionicons name="alert-circle-outline" size={14} color="#DC2626" />
            </View>
            <Text style={[styles.metricValue, { color: '#DC2626' }]}>{openComplaints.length}</Text>
            <Text style={[styles.metricSub, { color: isDark ? '#CBD5E1' : '#7F1D1D' }]}>Query Box</Text>
          </View>
        </Pressable>
      </View>

      {/* Section Header */}
      <View style={styles.sectionHeader}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="cube-outline" size={16} color={colors.primary} />
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {activeFilter === 'pending'
              ? 'Awaiting Pickup'
              : activeFilter === 'done'
              ? 'Picked in Warehouse'
              : 'All Shipments'}
          </Text>
        </View>
        <Text style={[styles.sectionCount, { color: colors.primary }]}>
          {displayedRecords.length} Items
        </Text>
      </View>

      {/* Compact Filter Tabs */}
      <View style={[styles.filterBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Pressable
          onPress={() => setActiveFilter('pending')}
          style={[
            styles.filterPill,
            activeFilter === 'pending' && [styles.filterPillActive, { backgroundColor: '#D97706' }],
          ]}
        >
          <Ionicons
            name="hourglass-outline"
            size={12}
            color={activeFilter === 'pending' ? '#FFFFFF' : '#D97706'}
          />
          <Text
            style={[
              styles.filterPillText,
              { color: activeFilter === 'pending' ? '#FFFFFF' : '#D97706' },
            ]}
          >
            Pending ({awaitingPickup.length})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveFilter('done')}
          style={[
            styles.filterPill,
            activeFilter === 'done' && [styles.filterPillActive, { backgroundColor: '#16A34A' }],
          ]}
        >
          <Ionicons
            name="checkmark-circle-outline"
            size={12}
            color={activeFilter === 'done' ? '#FFFFFF' : '#16A34A'}
          />
          <Text
            style={[
              styles.filterPillText,
              { color: activeFilter === 'done' ? '#FFFFFF' : '#16A34A' },
            ]}
          >
            Done ({pickedToday.length})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveFilter('all')}
          style={[
            styles.filterPill,
            activeFilter === 'all' && [styles.filterPillActive, { backgroundColor: colors.primary }],
          ]}
        >
          <Ionicons
            name="layers-outline"
            size={12}
            color={activeFilter === 'all' ? '#FFFFFF' : colors.textSecondary}
          />
          <Text
            style={[
              styles.filterPillText,
              { color: activeFilter === 'all' ? '#FFFFFF' : colors.textSecondary },
            ]}
          >
            All ({liveRecords.length})
          </Text>
        </Pressable>
      </View>

      {/* List of Material Cards */}
      {loadingTracking && liveRecords.length === 0 ? (
        <Card variant="subtle" padding={24} style={{ alignItems: 'center', marginTop: 8 }}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={{ fontSize: 14, fontWeight: '700', marginTop: 12, color: colors.text }}>
            Syncing Supervisor Queue...
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4, textAlign: 'center' }}>
            Fetching pending material arrivals and assignments.
          </Text>
        </Card>
      ) : displayedRecords.length === 0 ? (
        <Card variant="subtle" padding={18} style={{ alignItems: 'center', marginTop: 4 }}>
          <Ionicons
            name={activeFilter === 'pending' ? 'checkmark-circle-outline' : 'cube-outline'}
            size={32}
            color={activeFilter === 'pending' ? '#16A34A' : colors.primary}
          />
          <Text style={{ fontSize: 13, fontWeight: '700', marginTop: 8, color: colors.text }}>
            {activeFilter === 'pending'
              ? 'No Materials Pending at Gate'
              : activeFilter === 'done'
              ? 'No Picked Materials'
              : 'No Records Found'}
          </Text>
          <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 3, textAlign: 'center' }}>
            {activeFilter === 'pending'
              ? 'All arrived gate materials have been verified and picked up.'
              : 'No items in this filter view.'}
          </Text>
        </Card>
      ) : (
        displayedRecords.map((item) => {
          const isClosed = item.status === 'picked_up' || item.status === 'picked_by_supervisor';
          const isPartialReceived = item.status === 'received_by_supervisor';
          const isAtGate = item.status === 'with_gate_person' || item.status === 'arrived_at_gate';
          const isGatePartial = isAtGate && (item.notes?.includes('PARTIAL') || item.notes?.includes('Half'));

          const relatedComplaints = complaints.filter(
            (c) => c.poNumber.toUpperCase() === (item.poNumber || item.lotNumber || '').toUpperCase() && c.status === 'open'
          );

          const hasDifferentLot = item.lotNumber && item.lotNumber !== item.poNumber;

          const cleanLotDigits = (item.lotNumber || item.poNumber || '').replace(/[^0-9]/g, '');
          const cleanPoKey = (item.poNumber || item.lotNumber || '').toUpperCase();
          const dbSupervisor =
            lotSupervisorMap[cleanLotDigits] ||
            lotSupervisorMap[cleanPoKey] ||
            lotSupervisorMap[item.lotNumber];

          const effectiveSupervisor =
            dbSupervisor ||
            (item.assignedSupervisorName && item.assignedSupervisorName.trim() !== '' ? item.assignedSupervisorName : 'Unassigned');

          return (
            <View
              key={item.id}
              style={[
                styles.itemCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              {/* Card Top: Identifier Pills & Status */}
              <View style={styles.cardHeaderRow}>
                <View style={styles.badgesCluster}>
                  {item.docType === 'RGP' || (item.rgpNumber && !item.poNumber) ? (
                    <View style={styles.rgpChip}>
                      <Text style={styles.rgpChipText}>{item.rgpNumber || item.lotNumber}</Text>
                    </View>
                  ) : (
                    <View style={styles.poChip}>
                      <Text style={styles.poChipText}>{item.poNumber || item.lotNumber}</Text>
                    </View>
                  )}
                  {hasDifferentLot && !item.rgpNumber && !item.lotNumber?.toUpperCase().startsWith('PO') && !item.lotNumber?.toUpperCase().startsWith('RGP') ? (
                    <View style={styles.lotChip}>
                      <Text style={styles.lotChipText}>LOT: {item.lotNumber}</Text>
                    </View>
                  ) : null}
                </View>

                {/* Status Pill on Right */}
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: isClosed
                        ? isDark ? 'rgba(22, 163, 74, 0.2)' : '#DCFCE7'
                        : isPartialReceived
                        ? isDark ? 'rgba(2, 132, 199, 0.2)' : '#E0F2FE'
                        : isDark ? 'rgba(217, 119, 6, 0.2)' : '#FEF3C7',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: isClosed ? '#16A34A' : (isPartialReceived ? '#0284C7' : '#D97706') },
                    ]}
                  />
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: isClosed ? '#15803D' : (isPartialReceived ? '#0369A1' : '#B45309') },
                    ]}
                  >
                    {isClosed ? 'In Warehouse (Closed)' : (isPartialReceived ? 'Half Received' : (isGatePartial ? 'At Gate (Half)' : 'At Gate'))}
                  </Text>
                </View>
              </View>

              {/* Material Title */}
              <Text style={[styles.itemTitle, { color: colors.text }]} numberOfLines={2}>
                {item.materialName}
              </Text>

              {/* Compact Glanceable Info Grid with Small Icons */}
              <View style={[styles.infoGrid, { backgroundColor: colors.surfaceSubtle }]}>
                {/* Row 1: Qty & Supplier */}
                <View style={styles.infoRow}>
                  <View style={styles.infoCell}>
                    <Ionicons name="cube-outline" size={13} color={colors.primary} />
                    <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                      Qty:{' '}
                      <Text style={{ color: colors.primary, fontWeight: '700' }}>
                        {item.quantity || '1 BOX'}
                      </Text>
                    </Text>
                  </View>

                  <View style={styles.infoCell}>
                    <Ionicons name="business-outline" size={13} color={colors.textSecondary} />
                    <Text style={[styles.infoText, { color: colors.text }]} numberOfLines={1}>
                      {item.supplier || 'Approved Vendor'}
                    </Text>
                  </View>
                </View>

                {/* Row 2: Gate Inward Time & Supervisor */}
                <View style={styles.infoRow}>
                  <View style={styles.infoCell}>
                    <Ionicons name="time-outline" size={13} color={colors.textSecondary} />
                    <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                      Gate:{' '}
                      <Text style={{ color: colors.text, fontWeight: '600' }}>
                        {new Date(item.gateScannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    </Text>
                  </View>

                  <View style={styles.infoCell}>
                    <Ionicons name="person-outline" size={13} color={colors.textSecondary} />
                    <Text style={[styles.infoText, { color: colors.textSecondary }]} numberOfLines={1}>
                      Sup:{' '}
                      <Text style={{ color: colors.text, fontWeight: '600' }}>
                        {effectiveSupervisor}
                      </Text>
                    </Text>
                  </View>
                </View>
              </View>

              {/* Active Issue Warning Pill (if any) */}
              {relatedComplaints.length > 0 && (
                <View style={styles.issueBanner}>
                  <Ionicons name="alert-circle" size={13} color="#DC2626" />
                  <Text style={styles.issueBannerText} numberOfLines={1}>
                    Query Active: {relatedComplaints[0].issueCategory} - "{relatedComplaints[0].comment}"
                  </Text>
                </View>
              )}

              {/* WhatsApp Delivery Status (✓, ✓✓, ✓✓) */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  backgroundColor: colors.surfaceSubtle,
                  borderRadius: 6,
                  marginHorizontal: 12,
                  marginTop: 6,
                  marginBottom: 6,
                }}
              >
                <DeliveryReceiptTicks
                  status={isClosed ? 'acknowledged' : (isPartialReceived || item.status === 'received_by_store' ? 'delivered' : 'pending')}
                  acknowledgedByName={effectiveSupervisor}
                  size={14}
                />
                <Text style={{ fontSize: 10, color: colors.textSecondary }}>
                  {isClosed ? 'Closed & Verified' : (isAtGate ? 'At Gate' : 'In Store')}
                </Text>
              </View>

              {/* Compact Bottom Action Bar */}
              <View style={styles.cardActionsRow}>
                <Pressable
                  style={[styles.miniTrackBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
                  onPress={() => navigation.navigate('WorkflowTracker', { poOrRgp: item.poNumber })}
                >
                  <Ionicons name="git-network-outline" size={13} color={colors.primary} />
                  <Text style={[styles.miniTrackBtnText, { color: colors.primary }]}>Track</Text>
                </Pressable>

                {!isClosed ? (
                  <Pressable
                    style={[styles.miniPickupBtn, { backgroundColor: colors.primary }]}
                    onPress={() => navigation.navigate('ConfirmScan', { lotNumber: item.lotNumber })}
                  >
                    <Ionicons name="checkmark-done" size={14} color="#FFFFFF" />
                    <Text style={styles.miniPickupBtnText}>Confirm Pickup</Text>
                  </Pressable>
                ) : (
                  <View style={[styles.miniDonePill, { backgroundColor: isDark ? 'rgba(22, 163, 74, 0.15)' : '#DCFCE7' }]}>
                    <Ionicons name="checkmark-circle" size={13} color="#16A34A" />
                    <Text style={styles.miniDonePillText}>Picked Up & Stored</Text>
                  </View>
                )}
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 14,
    paddingBottom: 40,
    gap: 12,
  },
  topHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  welcomeText: {
    fontSize: 11,
    fontWeight: '500',
  },
  appTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  roleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  roleChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
  },
  actionCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  primaryScanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  primaryScanLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  scanIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryScanTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  primaryScanSub: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 10,
  },
  quickToolsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickToolBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  quickToolText: {
    fontSize: 11,
    fontWeight: '600',
  },
  tipBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  tipBannerText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metricCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 8,
  },
  metricCardActive: {
    borderWidth: 1.5,
  },
  metricTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  metricLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '800',
    lineHeight: 20,
  },
  metricSub: {
    fontSize: 9.5,
    marginTop: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  sectionCount: {
    fontSize: 11,
    fontWeight: '700',
  },
  filterBar: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 3,
    gap: 3,
  },
  filterPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
    borderRadius: 7,
  },
  filterPillActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 1,
    elevation: 1,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  itemCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
    gap: 7,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badgesCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  rgpChip: {
    backgroundColor: 'rgba(234, 88, 12, 0.12)',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 4,
  },
  rgpChipText: {
    color: '#EA580C',
    fontSize: 10.5,
    fontWeight: '800',
  },
  poChip: {
    backgroundColor: 'rgba(47, 75, 255, 0.12)',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 4,
  },
  poChipText: {
    color: '#2F4BFF',
    fontSize: 10.5,
    fontWeight: '800',
  },
  lotChip: {
    backgroundColor: 'rgba(0, 184, 169, 0.12)',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 4,
  },
  lotChipText: {
    color: '#00B8A9',
    fontSize: 10.5,
    fontWeight: '800',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    paddingHorizontal: 7,
    borderRadius: 999,
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 17,
  },
  infoGrid: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoCell: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  infoText: {
    fontSize: 11,
  },
  issueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEE2E2',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  issueBannerText: {
    flex: 1,
    color: '#DC2626',
    fontSize: 10.5,
    fontWeight: '600',
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  miniTrackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 7,
    borderWidth: 1,
  },
  miniTrackBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  miniPickupBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    borderRadius: 7,
  },
  miniPickupBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  miniDonePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    borderRadius: 7,
  },
  miniDonePillText: {
    color: '#15803D',
    fontSize: 11,
    fontWeight: '700',
  },
});
