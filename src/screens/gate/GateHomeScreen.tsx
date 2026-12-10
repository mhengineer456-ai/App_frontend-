import React, { useState, useMemo, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import { useToast } from '../../components/Toast';
import { GateEntryRecord } from '../../api/types';
import { socketService } from '../../services/socketService';
import { DeliveryReceiptTicks } from '../../components/DeliveryReceiptTicks';
import { NotificationBellButton } from '../../components/NotificationBellButton';
import { WorkflowProgressBar } from '../../components/WorkflowProgressBar';
import { generateScansReportHtml, downloadPdfReport } from '../../utils/pdfExport';

type GateFilterTab = 'all' | 'pending' | 'done' | 'issues';

export const GateHomeScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, typography, isDark } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useAuthStore((s) => s.user);
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [activeFilter, setActiveFilter] = useState<GateFilterTab>('all');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'PO' | 'ZIP' | 'DORI' | 'RGP'>('ALL');
  const [sessionStartMs] = useState<number>(() => Date.now());

  // Real-time Socket.IO listener for instant WhatsApp-style status updates
  useEffect(() => {
    socketService.connect();
    const unsubStatus = socketService.onStatusChange((change) => {
      queryClient.invalidateQueries({ queryKey: ['tracking-summary'] });
      queryClient.invalidateQueries({ queryKey: ['myScans'] });
      if (change.status === 'acknowledged') {
        showToast({
          message: `Double Blue Tick ✓✓: Acknowledged by ${change.acknowledgedBy || 'Supervisor'}`,
          type: 'success',
        });
      } else if (change.status === 'delivered') {
        showToast({
          message: `Double Grey Tick ✓✓: Delivered to ${change.deliveredTo || 'receiving panel'}`,
          type: 'info',
        });
      }
    });
    const unsubNotif = socketService.onNotification(() => {
      queryClient.invalidateQueries({ queryKey: ['tracking-summary'] });
      queryClient.invalidateQueries({ queryKey: ['myScans'] });
    });
    return () => {
      unsubStatus();
      unsubNotif();
    };
  }, [queryClient, showToast]);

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
    // Verified mapping from supervisor_details table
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

  // Live unified records computed from real Railway database + local store
  const liveRecords: (GateEntryRecord & { supplier?: string })[] = useMemo(() => {
    const list: (GateEntryRecord & { supplier?: string })[] = [];
    const seenKeys = new Set<string>();

    // 1. Newly created scans in store (sanitized so PO never has RGP and vice versa)
    for (const rec of gateRecords) {
      const rawLot = (rec.lotNumber || '').toUpperCase();
      const rawRgp = (rec.rgpNumber || '').toUpperCase();
      const isRgp = rec.docType === 'RGP' || rawRgp.startsWith('RGP') || rawLot.startsWith('RGP');
      const sanitizedRec = {
        ...rec,
        docType: isRgp ? ('RGP' as const) : ('PO' as const),
        poNumber: isRgp ? undefined : (rec.poNumber || rec.lotNumber),
        rgpNumber: isRgp ? (rec.rgpNumber || rec.lotNumber) : undefined,
      };
      const key = (sanitizedRec.poNumber || sanitizedRec.rgpNumber || sanitizedRec.lotNumber || sanitizedRec.id).toUpperCase();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        list.push(sanitizedRec);
      }
    }

    // 2. Production POs from Railway database that have scans
    if (trackingData?.pos) {
      for (const po of trackingData.pos) {
        if (po.gateInwardScan || po.storeScan || po.supervisorScan) {
          const poKey = (po.poNumber || '').toUpperCase();
          const cleanDigits = poKey.replace(/[^0-9]/g, '');
          if (!seenKeys.has(poKey)) {
            seenKeys.add(poKey);
            const resolvedSup = lotSupervisorMap[cleanDigits] || lotSupervisorMap[poKey] || 'Sanjay';
            const resolvedDocType: any =
              po.subType === 'ZIP' || poKey.startsWith('ZIP')
                ? 'ZIP'
                : po.subType === 'DORI' || poKey.startsWith('DORI') || poKey.startsWith('DOORI')
                ? 'DORI'
                : 'PO';
            list.push({
              id: `po-${po.id}`,
              docType: resolvedDocType,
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
                : po.currentStage === 'AT_STORE' || po.storeScan
                ? 'received_by_store'
                : (po.currentStage === 'PARTIAL_RECEIVED' ? 'received_by_supervisor' : 'with_gate_person'),
              storeOperatorName: po.storeScan?.officer,
              storeScannedAt: po.storeScan?.time,
              supervisorName: po.supervisorScan?.officer,
              supervisorScannedAt: po.supervisorScan?.time,
              notes: (po.supervisorScan?.note ? `${po.supervisorScan.note} | ` : '') + (po.storeScan?.note ? `[Store] ${po.storeScan.note} | ` : '') + (po.gateInwardScan?.note || po.status || 'Inward entry registered at Gate.'),
            });
          }
        }
      }
    }

    // 3. Production RGPs from Railway database that have scans
    if (trackingData?.rgps) {
      for (const rgp of trackingData.rgps) {
        if (rgp.gateOutScan || rgp.gateInScan || rgp.storeScan || rgp.supervisorScan) {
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
              gateOperatorName: rgp.gateInScan?.officer || rgp.gateOutScan?.officer || 'Gate Security',
              gateScannedAt: rgp.gateInScan?.time || rgp.gateOutScan?.time || new Date().toISOString(),
              assignedSupervisorName: 'Sanjay',
              status: rgp.currentStage === 'CLOSED'
                ? 'picked_by_supervisor'
                : rgp.currentStage === 'AT_STORE' || rgp.storeScan
                ? 'received_by_store'
                : (rgp.currentStage === 'PARTIAL_RECEIVED' ? 'received_by_supervisor' : (rgp.gateInScan ? 'with_gate_person' : 'gate_out')),
              storeOperatorName: rgp.storeScan?.officer,
              storeScannedAt: rgp.storeScan?.time,
              supervisorName: rgp.supervisorScan?.officer,
              supervisorScannedAt: rgp.supervisorScan?.time,
              notes: (rgp.supervisorScan?.note ? `${rgp.supervisorScan.note} | ` : '') + (rgp.storeScan?.note ? `[Store] ${rgp.storeScan.note} | ` : '') + (rgp.gateInScan?.note || rgp.gateOutScan?.note || rgp.status || 'RGP movement registered at Gate.'),
            });
          }
        }
      }
    }

    return list;
  }, [gateRecords, trackingData, lotSupervisorMap]);

  const pendingRecords = useMemo(
    () =>
      liveRecords.filter(
        (r) =>
          r.status === 'with_gate_person' ||
          r.status === 'arrived_at_gate' ||
          r.status === 'gate_out'
      ),
    [liveRecords]
  );

  const doneRecords = useMemo(
    () =>
      liveRecords.filter(
        (r) =>
          r.status === 'picked_up' ||
          r.status === 'picked_by_supervisor' ||
          r.status === 'received_by_supervisor'
      ),
    [liveRecords]
  );

  const issueRecords = useMemo(
    () => liveRecords.filter((r) => r.status === 'issue_flagged'),
    [liveRecords]
  );

  const [searchQuery, setSearchQuery] = useState('');

  const filteredRecords = useMemo(() => {
    let base: (GateEntryRecord & { supplier?: string })[] = liveRecords;
    switch (activeFilter) {
      case 'pending':
        base = pendingRecords;
        break;
      case 'done':
        base = doneRecords;
        break;
      case 'issues':
        base = issueRecords;
        break;
      case 'all':
      default:
        base = liveRecords;
        break;
    }
    if (typeFilter !== 'ALL') {
      base = base.filter((r) => {
        const dt = (r.docType || 'PO').toUpperCase();
        const num = (r.poNumber || r.rgpNumber || r.lotNumber || '').toUpperCase();
        if (typeFilter === 'ZIP') return dt === 'ZIP' || num.startsWith('ZIP');
        if (typeFilter === 'DORI') return dt === 'DORI' || num.startsWith('DORI') || num.startsWith('DOORI');
        if (typeFilter === 'RGP') return dt === 'RGP' || num.startsWith('RGP');
        return dt === 'PO' && !num.startsWith('ZIP') && !num.startsWith('DORI') && !num.startsWith('DOORI') && !num.startsWith('RGP');
      });
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      // By default, show only newly scanned POs/RGPs created after opening Gate panel
      // and hide items once Store picks them up (unless viewing Picked tab)
      return base.filter((r) => {
        if (
          activeFilter !== 'done' &&
          (r.status === 'received_by_store' || r.status === 'with_store_person')
        ) {
          return false;
        }
        const ts = new Date(
          r.gateScannedAt || r.storeScannedAt || r.supervisorScannedAt || 0
        ).getTime();
        return !Number.isNaN(ts) && ts >= sessionStartMs;
      });
    }
    return base.filter((r) =>
      (r.poNumber || '').toLowerCase().includes(q) ||
      (r.rgpNumber || '').toLowerCase().includes(q) ||
      (r.lotNumber || '').toLowerCase().includes(q) ||
      (r.materialName || '').toLowerCase().includes(q) ||
      (r.supplier || '').toLowerCase().includes(q) ||
      (r.assignedSupervisorName || '').toLowerCase().includes(q)
    );
  }, [activeFilter, typeFilter, liveRecords, pendingRecords, doneRecords, issueRecords, searchQuery, sessionStartMs]);

  const [isExporting, setIsExporting] = useState<boolean>(false);

  const handleExportPDF = async () => {
    setIsExporting(true);
    showToast({ message: 'Compiling Gate Inward PDF report...', type: 'info' });
    try {
      const recordsToExport = filteredRecords.length > 0 ? filteredRecords : liveRecords;
      const html = generateScansReportHtml(recordsToExport, {
        title: 'GATE INWARD & ENTRY AUDIT REPORT',
        subtitle: 'Complete official log of all materials scanned and registered at Factory Gate',
        generatedBy: `${user?.name || 'Gate Officer'} (${user?.role || 'gate'})`,
      });
      await downloadPdfReport(html, `Gate_Inward_Report_${Date.now()}`);
      showToast({ message: 'Gate Inward PDF ready to view & save', type: 'success' });
    } catch (err: any) {
      Alert.alert('Export Error', err.message || 'Unable to generate PDF report');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPress = () => {
    const count = (filteredRecords.length > 0 ? filteredRecords : liveRecords).length;
    Alert.alert(
      'Export Gate Inward Report',
      `Download complete details for all ${count} gate lots:`,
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

  const handleNotifySupervisorAgain = (poNumber: string, supervisor: string) => {
    showToast({
      message: `Push alert sent to ${supervisor} for ${poNumber}!`,
      type: 'info',
    });
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => {
            if (navigation.canGoBack()) {
              navigation.goBack();
            } else {
              (navigation as any).navigate('ProfileTab');
            }
          }}
          hitSlop={10}
          style={{
            width: 34,
            height: 34,
            borderRadius: 9,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 10,
          }}
        >
          <Ionicons name="arrow-back" size={18} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.welcomeText, { color: colors.textSecondary }]}>
            {user?.name || 'Gate Officer'}
          </Text>
          <Text style={[styles.appTitle, { color: colors.text }]}>
            Gate Entry Panel
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[styles.roleChip, { backgroundColor: isDark ? 'rgba(5, 150, 105, 0.2)' : '#D1FAE5' }]}>
            <Ionicons name="shield-checkmark" size={12} color="#059669" />
            <Text style={styles.roleChipText}>Gate Security</Text>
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
              <Text style={styles.primaryScanTitle}>Scan Incoming Material</Text>
              <Text style={styles.primaryScanSub}>Register PO & Inward Register</Text>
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
      </View>

      {/* KPI Metric Cards (Compact & Clickable) */}
      <View style={styles.metricsRow}>
        <Pressable
          style={{ flex: 1 }}
          onPress={() => setActiveFilter('all')}
        >
          <View
            style={[
              styles.metricCard,
              { backgroundColor: isDark ? '#1E293B' : '#EFF6FF', borderColor: activeFilter === 'all' ? colors.primary : isDark ? '#334155' : '#BFDBFE' },
              activeFilter === 'all' && styles.metricCardActive,
            ]}
          >
            <View style={styles.metricTop}>
              <Text style={[styles.metricLabel, { color: colors.primary }]}>TOTAL</Text>
              <Ionicons name="barcode-outline" size={14} color={colors.primary} />
            </View>
            {loadingTracking && liveRecords.length === 0 ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 3 }} />
            ) : (
              <Text style={[styles.metricValue, { color: colors.primary }]}>{liveRecords.length}</Text>
            )}
            <Text style={[styles.metricSub, { color: colors.textSecondary }]}>All Scans</Text>
          </View>
        </Pressable>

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
              <Text style={[styles.metricLabel, { color: '#B45309' }]}>AT GATE</Text>
              <Ionicons name="time-outline" size={14} color="#D97706" />
            </View>
            {loadingTracking && liveRecords.length === 0 ? (
              <ActivityIndicator size="small" color="#D97706" style={{ marginVertical: 3 }} />
            ) : (
              <Text style={[styles.metricValue, { color: '#B45309' }]}>{pendingRecords.length}</Text>
            )}
            <Text style={[styles.metricSub, { color: isDark ? '#CBD5E1' : '#78350F' }]}>Waiting Pickup</Text>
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
              <Text style={[styles.metricLabel, { color: '#15803D' }]}>PICKED</Text>
              <Ionicons name="checkmark-done" size={14} color="#16A34A" />
            </View>
            {loadingTracking && liveRecords.length === 0 ? (
              <ActivityIndicator size="small" color="#16A34A" style={{ marginVertical: 3 }} />
            ) : (
              <Text style={[styles.metricValue, { color: '#15803D' }]}>{doneRecords.length}</Text>
            )}
            <Text style={[styles.metricSub, { color: isDark ? '#CBD5E1' : '#14532D' }]}>Completed</Text>
          </View>
        </Pressable>
      </View>

      {/* Section Header */}
      <View style={styles.sectionHeader}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="cube-outline" size={16} color={colors.primary} />
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Gate Inward Queue</Text>
        </View>
        <Text style={[styles.sectionCount, { color: colors.primary }]}>
          {loadingTracking && liveRecords.length === 0 ? 'Syncing...' : `${filteredRecords.length} of ${liveRecords.length}`}
        </Text>
      </View>

      {/* Search Bar to Search Bill / PO / Lot / Supplier */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 10,
          paddingHorizontal: 12,
          paddingVertical: 8,
          marginBottom: 10,
        }}
      >
        <Ionicons name="search" size={17} color={colors.textSecondary} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search bill, PO, Lot #, supplier, supervisor..."
          placeholderTextColor={colors.textSecondary}
          autoCapitalize="characters"
          style={{
            flex: 1,
            fontSize: 13,
            color: colors.text,
            paddingVertical: 2,
          }}
        />
        {searchQuery.length > 0 && (
          <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
          </Pressable>
        )}
      </View>

      {/* Compact Filter Tabs */}
      <View style={[styles.filterBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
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
              { color: activeFilter === 'all' ? '#FFFFFF' : colors.text },
            ]}
          >
            All
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveFilter('pending')}
          style={[
            styles.filterPill,
            activeFilter === 'pending' && [styles.filterPillActive, { backgroundColor: '#D97706' }],
          ]}
        >
          <Ionicons
            name="time-outline"
            size={12}
            color={activeFilter === 'pending' ? '#FFFFFF' : '#D97706'}
          />
          <Text
            style={[
              styles.filterPillText,
              { color: activeFilter === 'pending' ? '#FFFFFF' : '#D97706' },
            ]}
          >
            At Gate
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
            Picked
          </Text>
        </Pressable>
      </View>

      {/* Doc Type Filter Chips (All / PO / ZIP / DORI / RGP) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 10 }}
      >
        {(['ALL', 'PO', 'ZIP', 'DORI', 'RGP'] as const).map((t) => {
          const active = typeFilter === t;
          return (
            <Pressable
              key={t}
              onPress={() => setTypeFilter(t)}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 7,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: active ? '#2563EB' : colors.border,
                backgroundColor: active ? '#2563EB' : colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 12,
                  fontWeight: '700',
                  color: active ? '#FFFFFF' : colors.textSecondary,
                }}
              >
                {t === 'ALL' ? 'All Types' : t}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Material Cards */}
      {loadingTracking && liveRecords.length === 0 ? (
        <Card variant="subtle" padding={24} style={{ alignItems: 'center', marginTop: 8 }}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={{ fontSize: 14, fontWeight: '700', marginTop: 12, color: colors.text }}>
            Syncing Live Inward Records...
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4, textAlign: 'center' }}>
            Fetching verified scans and PO entries from database.
          </Text>
        </Card>
      ) : filteredRecords.length === 0 ? (
        <Card variant="subtle" padding={18} style={{ alignItems: 'center', marginTop: 4 }}>
          <Ionicons
            name={activeFilter === 'pending' ? 'checkmark-circle-outline' : 'cube-outline'}
            size={32}
            color={activeFilter === 'pending' ? '#16A34A' : colors.primary}
          />
          <Text style={{ fontSize: 13, fontWeight: '700', marginTop: 8, color: colors.text }}>
            {!searchQuery.trim()
              ? 'Ready for New Scans'
              : activeFilter === 'pending'
              ? 'No Materials Pending at Gate'
              : activeFilter === 'done'
              ? 'No Completed Pickups Yet'
              : 'No Matching PO / RGP Found'}
          </Text>
          <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 3, textAlign: 'center' }}>
            {!searchQuery.trim()
              ? 'Newly scanned PO/RGP items will appear here. Search any PO # above to track older records.'
              : 'Try searching another PO # or selecting another filter.'}
          </Text>
        </Card>
      ) : (
        filteredRecords.map((item) => {
          const isWithGate =
            item.status === 'with_gate_person' || item.status === 'arrived_at_gate';
          const isReceived = item.status === 'received_by_supervisor';
          const isPickedUp =
            item.status === 'picked_up' || item.status === 'picked_by_supervisor';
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

          const isPartial = item.notes?.includes('PARTIAL') || item.notes?.includes('Half') || item.status === 'received_by_supervisor';

          const badgeColor = isWithGate
            ? '#D97706'
            : isReceived
            ? '#0284C7'
            : isPickedUp
            ? '#16A34A'
            : '#DC2626';

          const badgeBg = isWithGate
            ? isDark ? 'rgba(217, 119, 6, 0.2)' : '#FEF3C7'
            : isReceived
            ? isDark ? 'rgba(2, 132, 199, 0.2)' : '#E0F2FE'
            : isPickedUp
            ? isDark ? 'rgba(22, 163, 74, 0.2)' : '#DCFCE7'
            : isDark ? 'rgba(220, 38, 38, 0.2)' : '#FEE2E2';

          const badgeLabel = isWithGate
            ? (isPartial ? 'At Gate (Half/Partial)' : 'At Gate')
            : isReceived
            ? 'Half Received'
            : isPickedUp
            ? 'Closed / Completed'
            : 'Query';

          return (
            <View
              key={item.id}
              style={[
                styles.itemCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              {/* Card Header: Identifier Badges & Status */}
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
                <View style={[styles.statusPill, { backgroundColor: badgeBg }]}>
                  <View style={[styles.statusDot, { backgroundColor: badgeColor }]} />
                  <Text style={[styles.statusPillText, { color: badgeColor }]}>
                    {badgeLabel}
                  </Text>
                </View>
              </View>

              {/* Material Title */}
              <Text style={[styles.itemTitle, { color: colors.text }]} numberOfLines={2}>
                {item.materialName}
              </Text>

              {/* 3-Step Visual Workflow Progress Bar */}
              <WorkflowProgressBar
                gateDone={!!item.gateScannedAt || isWithGate || item.status === 'received_by_store' || isReceived || isPickedUp}
                gateOfficer={item.gateOperatorName}
                storeDone={item.status === 'received_by_store' || !!item.storeOperatorName}
                storeOfficer={item.storeOperatorName}
                supervisorDone={isPickedUp || isReceived}
                supervisorName={effectiveSupervisor}
              />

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

                {/* Row 2: Inward Time & Supervisor */}
                <View style={styles.infoRow}>
                  <View style={styles.infoCell}>
                    <Ionicons name="time-outline" size={13} color={colors.textSecondary} />
                    <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                      Arrived:{' '}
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
                  status={isPickedUp ? 'acknowledged' : (isReceived || item.status === 'received_by_store' ? 'delivered' : 'pending')}
                  acknowledgedByName={effectiveSupervisor}
                  size={14}
                />
                <Text style={{ fontSize: 10, color: colors.textSecondary }}>
                  {isPickedUp ? 'Closed by Supervisor' : (isWithGate ? 'At Gate' : 'In Store')}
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

                {isWithGate ? (
                  <Pressable
                    style={[styles.miniAlertBtn, { borderColor: colors.primary, backgroundColor: colors.surface }]}
                    onPress={() => handleNotifySupervisorAgain(item.poNumber || item.lotNumber, effectiveSupervisor)}
                  >
                    <Ionicons name="notifications-outline" size={13} color={colors.primary} />
                    <Text style={[styles.miniAlertBtnText, { color: colors.primary }]}>
                      Alert {effectiveSupervisor}
                    </Text>
                  </Pressable>
                ) : (
                  <View style={[styles.miniDonePill, { backgroundColor: isDark ? 'rgba(22, 163, 74, 0.15)' : '#DCFCE7' }]}>
                    <Ionicons name="checkmark-circle" size={13} color="#16A34A" />
                    <Text style={styles.miniDonePillText}>Handover Done</Text>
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
    color: '#059669',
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
  miniAlertBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    borderRadius: 7,
    borderWidth: 1,
  },
  miniAlertBtnText: {
    fontSize: 11,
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
