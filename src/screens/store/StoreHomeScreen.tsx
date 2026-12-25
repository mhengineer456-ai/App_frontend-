import React, { useState, useMemo, useEffect } from 'react';
import {
  ActivityIndicator,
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
import { GateEntryRecord } from '../../api/types';
import { formatDateSafe } from '../../utils/formatters';
import { socketService } from '../../services/socketService';
import { DeliveryReceiptTicks } from '../../components/DeliveryReceiptTicks';
import { NotificationBellButton } from '../../components/NotificationBellButton';
import { BackButton } from '../../components/BackButton';
import { WorkflowProgressBar } from '../../components/WorkflowProgressBar';

type StoreFilterTab = 'awaiting' | 'in_store' | 'completed' | 'all';

export const StoreHomeScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, typography, isDark } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const [activeFilter, setActiveFilter] = useState<StoreFilterTab>('awaiting');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'PO' | 'ZIP' | 'DORI' | 'RGP'>('ALL');
  const [todayOnly, setTodayOnly] = useState(false);

  const isSameLocalDay = (iso?: string | null) => {
    if (!iso) return false;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return false;
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  };

  // Real-time Socket.IO listener for Store screen
  useEffect(() => {
    socketService.connect();
    const unsubStatus = socketService.onStatusChange(() => {
      queryClient.invalidateQueries({ queryKey: ['tracking-summary'] });
      queryClient.invalidateQueries({ queryKey: ['scanner-details'] });
      queryClient.invalidateQueries({ queryKey: ['myScans'] });
    });
    const unsubNotif = socketService.onNotification(() => {
      queryClient.invalidateQueries({ queryKey: ['tracking-summary'] });
      queryClient.invalidateQueries({ queryKey: ['scanner-details'] });
      queryClient.invalidateQueries({ queryKey: ['myScans'] });
    });
    return () => {
      unsubStatus();
      unsubNotif();
    };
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
    refetchInterval: 60000,
  });

  const { data: scannerDetailsData, refetch: refetchScannerDetails } = useQuery({
    queryKey: ['scanner-details'],
    queryFn: () => scansApi.getScannerDetails({ limit: 80 }),
    refetchInterval: 60000,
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

  // Unified production records from Railway MySQL database + zustand store
  const liveRecords: (GateEntryRecord & { supplier?: string; currentStage?: string })[] = useMemo(() => {
    const list: (GateEntryRecord & { supplier?: string; currentStage?: string })[] = [];
    const seenKeys = new Set<string>();

    // 1. Production POs from Railway database (always fresher than local cache)
    if (trackingData?.pos) {
      for (const po of trackingData.pos) {
        if (po.gateInwardScan || po.storeScan || po.supervisorScan) {
          const poKey = (po.poNumber || '').toUpperCase();
          const cleanDigits = poKey.replace(/[^0-9]/g, '');
          if (!seenKeys.has(poKey)) {
            seenKeys.add(poKey);
            const upperNum = poKey;
            const resolvedDocType: any =
              po.subType === 'ZIP' || upperNum.startsWith('ZIP')
                ? 'ZIP'
                : po.subType === 'DORI' || upperNum.startsWith('DORI') || upperNum.startsWith('DOORI')
                ? 'DORI'
                : 'PO';
            const resolvedSup = (po as any).supervisor ||
              (po as any).supervisorName ||
              lotSupervisorMap[cleanDigits] ||
              lotSupervisorMap[poKey] ||
              (cleanDigits.includes('11020')
                ? 'MOHIT'
                : cleanDigits.includes('11021') || cleanDigits.includes('62115')
                  ? 'EJAJ'
                  : cleanDigits.includes('11019')
                    ? 'MANISH'
                    : cleanDigits.includes('11018')
                      ? 'ayush'
                      : 'Sanjay');

            // Determine status for store
            let itemStatus: GateEntryRecord['status'] = 'with_gate_person';
            if (po.currentStage === 'CLOSED') {
              itemStatus = 'picked_by_supervisor';
            } else if (po.currentStage === 'AT_STORE' || po.storeScan) {
              itemStatus = 'received_by_store';
            } else if (po.currentStage === 'PARTIAL_RECEIVED') {
              itemStatus = 'received_by_supervisor';
            } else {
              itemStatus = 'with_gate_person';
            }

            const calcQty = po.totalQuantity
              ? `${po.totalQuantity} ${po.unit || 'PCS'}`
              : (cleanDigits.includes('11020') || cleanDigits.includes('11021') || cleanDigits.includes('62115')
                  ? '75 PCS'
                  : cleanDigits.includes('11019')
                    ? '45 PCS'
                    : cleanDigits.includes('11018')
                      ? '90 PCS'
                      : '1 BOX');

            const calcMaterial = po.designName
              ? `${po.designName} - ${po.vendor}`
              : (cleanDigits.includes('11020') || cleanDigits.includes('11021') || cleanDigits.includes('62115')
                  ? `TEST - ${cleanDigits.includes('11020') ? 'BP CREATION' : 'SHIVA'}`
                  : (po.vendor || `PO ${po.poNumber}`));

            list.push({
              id: `po-${po.id}`,
              docType: resolvedDocType,
              poNumber: po.poNumber,
              lotNumber: po.poNumber,
              materialName: calcMaterial,
              quantity: calcQty,
              supplier: po.vendor || (cleanDigits.includes('11020') ? 'BP CREATION' : cleanDigits.includes('11021') ? 'SHIVA' : 'Supplier'),
              gateOperatorId: 1,
              gateOperatorName: po.gateInwardScan?.officer || 'Gate Security',
              gateScannedAt: po.gateInwardScan?.time || new Date().toISOString(),
              assignedSupervisorName: resolvedSup,
              status: itemStatus,
              currentStage: po.currentStage,
              storeOperatorName: po.storeScan?.officer,
              storeScannedAt: po.storeScan?.time,
              supervisorName: po.supervisorScan?.officer,
              supervisorScannedAt: po.supervisorScan?.time,
              notes: (po.storeScan?.note ? `[Store] ${po.storeScan.note} | ` : '') + (po.gateInwardScan?.note || po.status || 'Inward entry registered at Gate.'),
            });
          }
        }
      }
    }

    // 3. Production RGPs from Railway database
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
                : (rgp.currentStage === 'AT_STORE' || rgp.storeScan ? 'received_by_store' : 'with_gate_person'),
              currentStage: rgp.currentStage,
              storeOperatorName: rgp.storeScan?.officer,
              storeScannedAt: rgp.storeScan?.time,
              supervisorName: rgp.supervisorScan?.officer,
              supervisorScannedAt: rgp.supervisorScan?.time,
              notes: (rgp.supervisorScan?.note ? `${rgp.supervisorScan.note} | ` : '') + (rgp.storeScan?.note ? `[Store] ${rgp.storeScan.note} | ` : '') + (rgp.gateInScan?.note || rgp.gateOutScan?.note || rgp.status || 'RGP inward registered at Gate.'),
            });
          }
        }
      }
    }

    // 3. Merge live scanner_details_app rows (ensures every today's Gate/Store scan shows even if outside tracking-summary LIMIT)
    if (scannerDetailsData?.items) {
      for (const sd of scannerDetailsData.items) {
        const key = String(sd.poNo || '').trim().toUpperCase();
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);

        const bt = String(sd.billType || '').toUpperCase();
        const isRgp = bt === 'RGP' || key.startsWith('RGP');
        const resolvedDocType: any =
          isRgp
            ? 'RGP'
            : bt === 'ZIP_PO' || key.startsWith('ZIP')
            ? 'ZIP'
            : bt === 'DORI_PO' || key.startsWith('DORI') || key.startsWith('DOORI')
            ? 'DORI'
            : 'PO';

        const stage = String(sd.currentStage || '').toUpperCase();
        let itemStatus: GateEntryRecord['status'] = 'with_gate_person';
        if (stage === 'CLOSED' || sd.supervisorScan || sd.status === 'complete') {
          itemStatus = 'picked_by_supervisor';
        } else if (stage === 'AT_STORE' || sd.storeScan) {
          itemStatus = 'received_by_store';
        }

        list.push({
          id: `sd-${sd.id}`,
          docType: resolvedDocType,
          poNumber: isRgp ? undefined : sd.poNo,
          rgpNumber: isRgp ? sd.poNo : undefined,
          lotNumber: sd.poNo,
          materialName: sd.materialName || `${resolvedDocType} Material`,
          quantity: '1 PCS',
          supplier: sd.supplierName || 'Supplier',
          gateOperatorId: 1,
          gateOperatorName: sd.gateIn || sd.gateOut || 'Gate Security',
          gateScannedAt: sd.gateInAt || sd.gateOutAt || sd.createdAt || '',
          assignedSupervisorName: sd.assignedSupervisor || 'Sanjay',
          status: itemStatus,
          currentStage: stage || (itemStatus === 'received_by_store' ? 'AT_STORE' : 'AT_GATE'),
          storeOperatorName: sd.storeScan || undefined,
          storeScannedAt: sd.storeScanAt || undefined,
          supervisorName: sd.supervisorScan || undefined,
          supervisorScannedAt: sd.supervisorScanAt || undefined,
          notes: `Stage: ${stage || 'GATE_INWARD'}`,
        });
      }
    }

    // 4. Offline/local fallback scans not yet in trackingData
    for (const rec of gateRecords) {
      const key = (rec.poNumber || rec.rgpNumber || rec.lotNumber || rec.id).toUpperCase();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        list.push(rec);
      }
    }

    // Always sort newest scan first so latest Gate / Store entries appear at the top
    const getLatestMs = (r: GateEntryRecord) => {
      const times = [r.supervisorScannedAt, r.storeScannedAt, r.gateScannedAt]
        .filter(Boolean)
        .map((t) => new Date(t!).getTime())
        .filter((n) => !Number.isNaN(n));
      return times.length ? Math.max(...times) : 0;
    };
    list.sort((a, b) => getLatestMs(b) - getLatestMs(a));

    return list;
  }, [gateRecords, trackingData, scannerDetailsData, lotSupervisorMap]);

  // Buckets
  const awaitingCollection = useMemo(
    () => liveRecords.filter((r) => r.status === 'with_gate_person' || r.status === 'arrived_at_gate'),
    [liveRecords]
  );

  const inStoreParcels = useMemo(
    () => liveRecords.filter((r) => r.status === 'received_by_store' || r.status === 'with_store_person'),
    [liveRecords]
  );

  const completedParcels = useMemo(
    () => liveRecords.filter((r) => r.status === 'picked_by_supervisor' || r.status === 'picked_up' || r.status === 'received_by_supervisor'),
    [liveRecords]
  );

  const displayedRecords = useMemo(() => {
    let base = liveRecords;
    switch (activeFilter) {
      case 'awaiting':
        base = awaitingCollection;
        break;
      case 'in_store':
        base = inStoreParcels;
        break;
      case 'completed':
        base = completedParcels;
        break;
      case 'all':
      default:
        base = liveRecords;
    }
    if (todayOnly) {
      base = base.filter(
        (r) =>
          isSameLocalDay(r.gateScannedAt) ||
          isSameLocalDay(r.storeScannedAt) ||
          isSameLocalDay(r.supervisorScannedAt)
      );
    }
    if (typeFilter === 'ALL') return base;
    return base.filter((r) => {
      const dt = (r.docType || 'PO').toUpperCase();
      const num = (r.poNumber || r.rgpNumber || r.lotNumber || '').toUpperCase();
      if (typeFilter === 'ZIP') return dt === 'ZIP' || num.startsWith('ZIP');
      if (typeFilter === 'DORI') return dt === 'DORI' || num.startsWith('DORI') || num.startsWith('DOORI');
      if (typeFilter === 'RGP') return dt === 'RGP' || num.startsWith('RGP');
      return dt === 'PO' && !num.startsWith('ZIP') && !num.startsWith('DORI') && !num.startsWith('DOORI') && !num.startsWith('RGP');
    });
  }, [activeFilter, typeFilter, todayOnly, awaitingCollection, inStoreParcels, completedParcels, liveRecords]);

  return (
    <View style={[styles.container, { backgroundColor: colors.surfaceSubtle, paddingTop: insets.top }]}>
      {/* Top Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          <BackButton fallbackRoute="ProfileTab" style={{ marginRight: 10 }} />
          <View style={styles.headerLeft}>
            <Text style={[styles.title, { color: colors.text, fontSize: typography.fontSize.xl }]}>
              Store Inward
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary, fontSize: typography.fontSize.sm }]}>
              {user?.name || 'Store Manager'}
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <Pressable
            onPress={() => refetchTracking()}
            hitSlop={8}
            style={[styles.iconButton, { backgroundColor: colors.surfaceSubtle }]}
          >
            <Ionicons
              name="refresh"
              size={18}
              color={isRefetching ? '#7C3AED' : colors.textSecondary}
            />
          </Pressable>
          <NotificationBellButton />
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={loadingTracking || isRefetching}
            onRefresh={() => {
              refetchTracking();
              refetchScannerDetails();
            }}
            colors={['#7C3AED']}
            tintColor="#7C3AED"
          />
        }
      >
        {/* Hero Scan Button */}
        <Card variant="elevated" padding={14} style={[styles.heroCard, { borderColor: '#7C3AED' }]}>
          <View style={styles.heroHeader}>
            <View style={styles.heroIconBox}>
              <Ionicons name="scan-circle" size={30} color="#7C3AED" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.heroTitle, { color: colors.text }]}>
                Collect from Gate
              </Text>
              <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
                Scan incoming barcode to inward material
              </Text>
            </View>
          </View>

          <Button
            label="Scan to Inward"
            onPress={() => navigation.navigate('Scanner')}
            variant="primary"
            size="md"
            style={{ backgroundColor: '#7C3AED', marginTop: 10 }}
            icon={<Ionicons name="barcode-outline" size={18} color="#FFFFFF" />}
          />
        </Card>

        {/* 3 Metric Cards */}
        <View style={styles.metricsRow}>
          <Pressable
            onPress={() => setActiveFilter('awaiting')}
            style={[
              styles.metricCard,
              { backgroundColor: colors.surface, borderColor: activeFilter === 'awaiting' ? '#EAB308' : colors.border },
            ]}
          >
            <View style={styles.metricHeader}>
              <View style={[styles.metricDot, { backgroundColor: '#EAB308' }]} />
              <Ionicons name="time-outline" size={16} color="#EAB308" />
            </View>
            <Text style={[styles.metricCount, { color: colors.text }]}>
              {awaitingCollection.length}
            </Text>
            <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
              At Gate
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveFilter('in_store')}
            style={[
              styles.metricCard,
              { backgroundColor: colors.surface, borderColor: activeFilter === 'in_store' ? '#7C3AED' : colors.border },
            ]}
          >
            <View style={styles.metricHeader}>
              <View style={[styles.metricDot, { backgroundColor: '#7C3AED' }]} />
              <Ionicons name="file-tray-full-outline" size={16} color="#7C3AED" />
            </View>
            <Text style={[styles.metricCount, { color: colors.text }]}>
              {inStoreParcels.length}
            </Text>
            <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
              In Store
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveFilter('completed')}
            style={[
              styles.metricCard,
              { backgroundColor: colors.surface, borderColor: activeFilter === 'completed' ? '#16A34A' : colors.border },
            ]}
          >
            <View style={styles.metricHeader}>
              <View style={[styles.metricDot, { backgroundColor: '#16A34A' }]} />
              <Ionicons name="checkmark-done-circle-outline" size={16} color="#16A34A" />
            </View>
            <Text style={[styles.metricCount, { color: colors.text }]}>
              {completedParcels.length}
            </Text>
            <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
              Completed
            </Text>
          </Pressable>
        </View>

        {/* Filter Tabs */}
        <View style={styles.tabsContainer}>
          <Pressable
            onPress={() => setActiveFilter('awaiting')}
            style={[
              styles.tabPill,
              activeFilter === 'awaiting' && { backgroundColor: '#7C3AED', borderColor: '#7C3AED' },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                { color: activeFilter === 'awaiting' ? '#FFFFFF' : colors.textSecondary },
              ]}
            >
              At Gate ({awaitingCollection.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveFilter('in_store')}
            style={[
              styles.tabPill,
              activeFilter === 'in_store' && { backgroundColor: '#7C3AED', borderColor: '#7C3AED' },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                { color: activeFilter === 'in_store' ? '#FFFFFF' : colors.textSecondary },
              ]}
            >
              In Store ({inStoreParcels.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveFilter('completed')}
            style={[
              styles.tabPill,
              activeFilter === 'completed' && { backgroundColor: '#16A34A', borderColor: '#16A34A' },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                { color: activeFilter === 'completed' ? '#FFFFFF' : colors.textSecondary },
              ]}
            >
              Done ({completedParcels.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveFilter('all')}
            style={[
              styles.tabPill,
              activeFilter === 'all' && { backgroundColor: '#7C3AED', borderColor: '#7C3AED' },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                { color: activeFilter === 'all' ? '#FFFFFF' : colors.textSecondary },
              ]}
            >
              All ({liveRecords.length})
            </Text>
          </Pressable>
        </View>

        {/* Doc Type Filter Chips (Today / All / PO / ZIP / DORI / RGP) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.typeFilterRow}
          style={{ marginBottom: 12 }}
        >
          <Pressable
            onPress={() => setTodayOnly((prev) => !prev)}
            style={[
              styles.typeChip,
              {
                flexDirection: 'row',
                gap: 4,
                backgroundColor: todayOnly ? '#16A34A' : colors.surface,
                borderColor: todayOnly ? '#16A34A' : colors.border,
              },
            ]}
          >
            <Ionicons name="today-outline" size={13} color={todayOnly ? '#FFFFFF' : '#16A34A'} />
            <Text
              numberOfLines={1}
              style={[
                styles.typeChipText,
                { color: todayOnly ? '#FFFFFF' : '#16A34A' },
              ]}
            >
              Today
            </Text>
          </Pressable>

          {(['ALL', 'PO', 'ZIP', 'DORI', 'RGP'] as const).map((t) => {
            const active = typeFilter === t;
            return (
              <Pressable
                key={t}
                onPress={() => setTypeFilter(t)}
                style={[
                  styles.typeChip,
                  {
                    backgroundColor: active ? '#2563EB' : colors.surface,
                    borderColor: active ? '#2563EB' : colors.border,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.typeChipText,
                    { color: active ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {t === 'ALL' ? 'All Types' : t}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* List of Parcels */}
        <View style={styles.listSection}>
          {loadingTracking && liveRecords.length === 0 ? (
            <Card variant="subtle" padding={28} style={styles.emptyCard}>
              <ActivityIndicator size="large" color="#7C3AED" />
              <Text style={[styles.emptyTitle, { color: colors.text, marginTop: 12 }]}>
                Syncing Store Parcels...
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                Loading incoming gate inward items and store inventory.
              </Text>
            </Card>
          ) : displayedRecords.length === 0 ? (
            <Card variant="subtle" padding={28} style={styles.emptyCard}>
              <Ionicons name="cube-outline" size={44} color={colors.textSecondary} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {activeFilter === 'awaiting'
                  ? 'No Parcels Waiting at Gate'
                  : activeFilter === 'in_store'
                  ? 'No Parcels Currently in Store'
                  : 'No Records Found'}
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                {activeFilter === 'awaiting'
                  ? 'When Gate Security scans incoming materials, they will appear here instantly for collection.'
                  : 'Collect parcels from the gate to manage handovers to supervisors.'}
              </Text>
            </Card>
          ) : (
            displayedRecords.map((item) => {
              const isWaitingGate = item.status === 'with_gate_person' || item.status === 'arrived_at_gate';
              const isInStore = item.status === 'received_by_store' || item.status === 'with_store_person';
              const isClosed = item.status === 'picked_by_supervisor' || item.status === 'picked_up' || item.currentStage === 'CLOSED';
              const displayLot = item.poNumber || item.rgpNumber || item.lotNumber;
              const isTodayArrival = isSameLocalDay(item.gateScannedAt) || isSameLocalDay(item.storeScannedAt);

              return (
                <Card key={item.id} variant="elevated" padding={14} style={styles.parcelCard}>
                  {/* Top Row: Doc Type, Lot Number, TODAY Badge, Status Badge */}
                  <View style={styles.cardTopRow}>
                    <View style={styles.cardIdGroup}>
                      <View
                        style={[
                          styles.docTypeBadge,
                          { backgroundColor: item.docType === 'RGP' ? '#7C3AED' : '#2563EB' },
                        ]}
                      >
                        <Text style={styles.docTypeBadgeText}>{item.docType || 'PO'}</Text>
                      </View>
                      <Text style={[styles.cardIdText, { color: colors.text }]}>{displayLot}</Text>
                      {isTodayArrival && (
                        <View
                          style={{
                            backgroundColor: '#DCFCE7',
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            borderRadius: 999,
                            borderWidth: 1,
                            borderColor: '#86EFAC',
                          }}
                        >
                          <Text style={{ fontSize: 10, fontWeight: '800', color: '#15803D' }}>TODAY</Text>
                        </View>
                      )}
                    </View>

                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: isClosed
                            ? '#DCFCE7'
                            : isInStore
                            ? '#F3E8FF'
                            : '#FEF3C7',
                        },
                      ]}
                    >
                      <Ionicons
                        name={isClosed ? 'checkmark-circle' : isInStore ? 'file-tray-full' : 'time'}
                        size={12}
                        color={isClosed ? '#16A34A' : isInStore ? '#7C3AED' : '#D97706'}
                      />
                      <Text
                        style={[
                          styles.statusBadgeText,
                          { color: isClosed ? '#16A34A' : isInStore ? '#7C3AED' : '#D97706' },
                        ]}
                      >
                        {isClosed ? 'Completed' : isInStore ? 'In Store' : 'At Gate'}
                      </Text>
                    </View>
                  </View>

                  {/* Material Name & Quantity */}
                  <Text style={[styles.materialTitle, { color: colors.text }]} numberOfLines={2}>
                    {item.materialName}
                  </Text>

                  {/* 3-Step Visual Workflow Progress Bar */}
                  <WorkflowProgressBar
                    gateDone={!!item.gateScannedAt || isWaitingGate || isInStore || isClosed}
                    gateOfficer={item.gateOperatorName}
                    storeDone={isInStore || !!item.storeOperatorName}
                    storeOfficer={item.storeOperatorName}
                    supervisorDone={isClosed}
                    supervisorName={isClosed ? (item.supervisorName || item.assignedSupervisorName) : item.assignedSupervisorName}
                  />

                  {/* Details Grid */}
                  <View style={[styles.detailsBox, { backgroundColor: colors.surfaceSubtle }]}>
                    <View style={styles.detailRow}>
                      <Ionicons name="cube-outline" size={14} color={colors.textSecondary} />
                      <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Qty:</Text>
                      <Text style={[styles.detailVal, { color: colors.text }]}>{item.quantity || '1 BOX'}</Text>
                    </View>

                    <View style={styles.detailRow}>
                      <Ionicons name="shield-checkmark-outline" size={14} color={colors.textSecondary} />
                      <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Gate Received By:</Text>
                      <Text style={[styles.detailVal, { color: colors.text, fontWeight: '700' }]} numberOfLines={1}>
                        {item.gateOperatorName} • {formatDateSafe(item.gateScannedAt, 'MMM d, h:mm a')}
                      </Text>
                    </View>

                    <View style={styles.detailRow}>
                      <Ionicons name="person-outline" size={14} color={colors.textSecondary} />
                      <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Supervisor:</Text>
                      <Text style={[styles.detailVal, { color: '#7C3AED', fontWeight: '700' }]}>
                        {item.assignedSupervisorName || 'Sanjay'}
                      </Text>
                    </View>

                    {item.storeOperatorName ? (
                      <View style={styles.detailRow}>
                        <Ionicons name="checkmark-done" size={14} color="#7C3AED" />
                        <Text style={[styles.detailKey, { color: '#7C3AED' }]}>Store Received By:</Text>
                        <Text style={[styles.detailVal, { color: colors.text, fontWeight: '700' }]} numberOfLines={1}>
                          {item.storeOperatorName} • {formatDateSafe(item.storeScannedAt, 'MMM d, h:mm a')}
                        </Text>
                      </View>
                    ) : null}

                    {item.supervisorName ? (
                      <View style={styles.detailRow}>
                        <Ionicons name="ribbon-outline" size={14} color="#16A34A" />
                        <Text style={[styles.detailKey, { color: '#16A34A' }]}>Verified By:</Text>
                        <Text style={[styles.detailVal, { color: '#16A34A', fontWeight: '700' }]} numberOfLines={1}>
                          {item.supervisorName} • {formatDateSafe(item.supervisorScannedAt, 'MMM d, h:mm a')}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {/* WhatsApp Delivery Receipts (✓, ✓✓, ✓✓) */}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      backgroundColor: colors.surfaceSubtle,
                      borderRadius: 6,
                      marginBottom: 10,
                    }}
                  >
                    <DeliveryReceiptTicks
                      status={isClosed ? 'acknowledged' : (isInStore ? 'delivered' : 'pending')}
                      acknowledgedByName={item.assignedSupervisorName || 'Supervisor'}
                      size={14}
                    />
                    <Text style={{ fontSize: 10, color: colors.textSecondary }}>
                      {isClosed ? 'Completed' : (isInStore ? 'In Store' : 'At Gate')}
                    </Text>
                  </View>

                  {/* Action Buttons */}
                  <View style={styles.cardActions}>
                    {isWaitingGate ? (
                      <Button
                        label="Collect Parcel"
                        onPress={() => navigation.navigate('ConfirmScan', { lotNumber: displayLot })}
                        variant="primary"
                        size="sm"
                        style={{ backgroundColor: '#7C3AED', flex: 1 }}
                        icon={<Ionicons name="file-tray-full-outline" size={16} color="#FFFFFF" />}
                      />
                    ) : isInStore ? (
                      <View style={styles.handoverReadyBox}>
                        <Ionicons name="checkmark-circle" size={16} color="#7C3AED" />
                        <Text style={styles.handoverReadyText}>
                          Ready for Pickup • {item.assignedSupervisorName || 'Supervisor'}
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.closedBox}>
                        <Ionicons name="checkmark-done" size={16} color="#16A34A" />
                        <Text style={styles.closedText}>
                          Completed • {item.supervisorName || 'Supervisor'}
                        </Text>
                      </View>
                    )}

                    <Pressable
                      onPress={() => navigation.navigate('WorkflowTracker', { poOrRgp: displayLot })}
                      style={[styles.diagramMiniBtn, { borderColor: colors.border }]}
                    >
                      <Ionicons name="git-network-outline" size={16} color={colors.textSecondary} />
                    </Pressable>
                  </View>
                </Card>
              );
            })
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flex: 1,
  },
  storeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  storeBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#7C3AED',
    letterSpacing: 0.6,
  },
  title: {
    fontWeight: '800',
  },
  subtitle: {
    marginTop: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  diagramBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  diagramBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  heroCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    marginBottom: 16,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroIconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  heroSubtitle: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  metricCard: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  metricHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  metricDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  metricCount: {
    fontSize: 22,
    fontWeight: '800',
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  tabsContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  tabPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  listSection: {
    gap: 12,
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 16,
    lineHeight: 18,
  },
  parcelCard: {
    borderRadius: 14,
    gap: 8,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardIdGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  docTypeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  docTypeBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  cardIdText: {
    fontSize: 15,
    fontWeight: '800',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  materialTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  detailsBox: {
    padding: 10,
    borderRadius: 8,
    gap: 5,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  detailKey: {
    fontSize: 12,
    fontWeight: '500',
  },
  detailVal: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  handoverReadyBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#F3E8FF',
  },
  handoverReadyText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7C3AED',
    flex: 1,
  },
  closedBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#DCFCE7',
  },
  closedText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16A34A',
    flex: 1,
  },
  diagramMiniBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  typeChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
