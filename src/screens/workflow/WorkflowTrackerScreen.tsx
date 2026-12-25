import React, { useState, useMemo, useEffect } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { materialsApi, notificationsApi, posApi, rgpsApi, scansApi } from '../../api/endpoints';
import { useAppTheme } from '../../theme';
import { useAuthStore } from '../../store/authStore';
import { useTrackingStore } from '../../store/trackingStore';
import { extractPoOrLotFromScan, formatDateSafe } from '../../utils/formatters';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { useToast } from '../../components/Toast';
import { DeliveryReceiptTicks } from '../../components/DeliveryReceiptTicks';
import { socketService } from '../../services/socketService';
import { DeliveryReceiptStatus, GateEntryRecord } from '../../api/types';

// Active PO & RGP numbers from shared database for 1-tap lookup
const QUICK_PO_CHIPS = [
  { label: 'PO-11001 (YKK Trim)', po: 'PO-11001' },
  { label: 'RGP-000003 (Stitching)', po: 'RGP-000003' },
  { label: 'PO-11002 (EuroCotton)', po: 'PO-11002' },
  { label: 'RGP-000008 (amit)', po: 'RGP-000008' },
  { label: 'PO-11015 (BP Creation)', po: 'PO-11015' },
  { label: 'PO-11021 (SHIVA)', po: 'PO-11021' },
];

const ISSUE_CATEGORIES = [
  'Supervisor Delay / No-show',
  'Packaging Damage Observed',
  'Missing Invoice / Bill',
  'Quantity Mismatch',
  'Wrong Specification',
  'Vehicle Detention Issue',
];

export const WorkflowTrackerScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, typography, isDark } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'WorkflowTracker'>>();
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === 'admin';
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  // Live real-time receipt acknowledgment state (Double Blue Tick ✓✓)
  const [liveGateAckStatus, setLiveGateAckStatus] = useState<DeliveryReceiptStatus | null>(null);
  const [liveGateAckByName, setLiveGateAckByName] = useState<string | null>(null);
  const [liveGateAckAt, setLiveGateAckAt] = useState<string | null>(null);

  // Search input state
  const isFromAlarm = Boolean(route.params?.fromAlarm);
  const initialQuery = route.params?.poOrRgp || 'PO-11021';
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [showSearchBar, setShowSearchBar] = useState(!isFromAlarm);
  const [showItemDetails, setShowItemDetails] = useState(false);
  const [suggestions, setSuggestions] = useState<Array<{ code: string; vendor: string; type: string }>>([]);
  const [isSearchingIndex, setIsSearchingIndex] = useState(false);

  // Complaint / Query Modal State
  const [complaintModalVisible, setComplaintModalVisible] = useState(false);
  const [complaintCategory, setComplaintCategory] = useState(ISSUE_CATEGORIES[0]);
  const [complaintComment, setComplaintComment] = useState('');
  const addComplaint = useTrackingStore((s) => s.addComplaint);

  // Normalize query string (extract pure number / identifier)
  const normalizedKey = useMemo(() => {
    const raw = extractPoOrLotFromScan(activeQuery.trim());
    return raw.toUpperCase().replace(/^(PO-|RGP-|LOT-)/, '');
  }, [activeQuery]);

  const cleanPoNumber = `PO-${normalizedKey}`;
  const cleanRgpNumber = `RGP-${normalizedKey}`;

  const { data: lookupData, isLoading: loadingLookup } = useQuery({
    queryKey: ['tracker-lookup', activeQuery],
    queryFn: () => materialsApi.lookup(activeQuery),
    enabled: Boolean(activeQuery),
    staleTime: 15000,
    initialData: () => queryClient.getQueryData(['material-lookup', activeQuery]) as any,
  });

  // Fast indexed autocomplete via binarySearchService (/pos/search & /rgps/search)
  useEffect(() => {
    if (!showSearchBar) {
      setSuggestions([]);
      return;
    }
    const q = searchInput.trim();
    if (q.length < 2 || q.toUpperCase() === activeQuery.toUpperCase()) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setIsSearchingIndex(true);
        const [poRes, rgpRes] = await Promise.all([
          posApi.search(q).catch(() => ({ matches: [] })),
          rgpsApi.search(q).catch(() => ({ matches: [] })),
        ]);
        if (cancelled) return;
        const merged: Array<{ code: string; vendor: string; type: string }> = [];
        for (const p of (poRes?.matches || []).slice(0, 5)) {
          merged.push({
            code: p.poNumber,
            vendor: p.vendor || 'Supplier',
            type: p.poNumber.startsWith('ZIP') ? 'ZIP' : p.poNumber.startsWith('DORI') ? 'DORI' : 'PO',
          });
        }
        for (const r of (rgpRes?.matches || []).slice(0, 5)) {
          merged.push({
            code: r.rgpNumber,
            vendor: r.vendor || 'Vendor',
            type: 'RGP',
          });
        }
        setSuggestions(merged.slice(0, 6));
      } finally {
        if (!cancelled) setIsSearchingIndex(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchInput, activeQuery, showSearchBar]);

  // Real-time synchronization with Socket.IO for instant tick updates
  useEffect(() => {
    const unsubStatus = socketService.onStatusChange((change) => {
      console.log('[WorkflowTracker] Realtime status change received:', change);
      const rawLot = (change.lotNumber || '').toUpperCase();
      const changeDigits = (change as any).cleanDigits || rawLot.replace(/[^0-9]/g, '');
      const myDigits = normalizedKey.replace(/[^0-9]/g, '');

      const isMatch =
        !rawLot ||
        rawLot === cleanPoNumber ||
        rawLot === cleanRgpNumber ||
        (changeDigits && changeDigits === myDigits) ||
        (Boolean(change.eventId) && Boolean(lookupData?.gateInwardScan?.eventId) && change.eventId === lookupData?.gateInwardScan?.eventId) ||
        (Boolean(change.eventId) && Boolean(lookupData?.gateInScan?.eventId) && change.eventId === lookupData?.gateInScan?.eventId);

      if (isMatch) {
        if (change.status === 'acknowledged') {
          setLiveGateAckStatus('acknowledged');
          if (change.acknowledgedBy) setLiveGateAckByName(change.acknowledgedBy);
          if (change.acknowledgedAt) setLiveGateAckAt(change.acknowledgedAt);
          showToast({
            message: `✓✓ Acknowledged by ${change.acknowledgedBy || 'Supervisor'}! Recipient stopped alarm.`,
            type: 'success',
          });
        } else if (change.status === 'delivered') {
          setLiveGateAckStatus((prev) => (prev === 'acknowledged' ? 'acknowledged' : 'delivered'));
        }
      }
      queryClient.invalidateQueries({ queryKey: ['tracker-lookup'] });
    });

    const unsubNotification = socketService.onNotification((notif) => {
      console.log('[WorkflowTracker] Realtime notification:', notif);
      queryClient.invalidateQueries({ queryKey: ['tracker-lookup'] });
    });

    return () => {
      unsubStatus();
      unsubNotification();
    };
  }, [normalizedKey, cleanPoNumber, cleanRgpNumber, lookupData, queryClient, showToast]);

  const gateRecords = useTrackingStore((s) => s.gateRecords);
  const recordSupervisorReceipt = useTrackingStore((s) => s.recordSupervisorReceipt);
  const recordSupervisorPickup = useTrackingStore((s) => s.recordSupervisorPickup);

  useEffect(() => {
    if (route.params?.poOrRgp) {
      setSearchInput(route.params.poOrRgp);
      setActiveQuery(route.params.poOrRgp);
      if (route.params.fromAlarm) {
        setShowSearchBar(false);
      }
    }
  }, [route.params?.poOrRgp, route.params?.fromAlarm]);

  useEffect(() => {
    setShowItemDetails(false);
    setLiveGateAckStatus(null);
    setLiveGateAckByName(null);
    setLiveGateAckAt(null);
  }, [activeQuery]);

  // Find live tracking record from tracking store
  const matchedGateRecord: GateEntryRecord | undefined = useMemo(() => {
    return gateRecords.find((r) => {
      const rPo = (r.poNumber || '').toUpperCase().replace(/^PO-/, '');
      const rRgp = (r.rgpNumber || '').toUpperCase().replace(/^RGP-/, '');
      const rLot = (r.lotNumber || '').toUpperCase().replace(/^PO-/, '');
      return (
        (rPo && rPo === normalizedKey) ||
        (rRgp && rRgp === normalizedKey) ||
        (rLot && rLot === normalizedKey)
      );
    });
  }, [gateRecords, normalizedKey]);

  // Determine current workflow stage strictly adhering to:
  // Stage 1: PO Issued (Registered in PO/ERP database)
  // Stage 2: Gate Inward Scan (with_gate_person / arrived_at_gate / AT_GATE)
  // Stage 3: Store Inward & Collection (in_store / received_by_store / AT_STORE)
  // Stage 4: Supervisor Pickup & Verified (received_by_supervisor / picked_up / completed / CLOSED / PARTIAL_RECEIVED)
  const currentStage = useMemo(() => {
    if (
      lookupData?.currentStage === 'CLOSED' ||
      lookupData?.isFullyReceived ||
      lookupData?.status === 'Closed' ||
      lookupData?.status === 'completed' ||
      Boolean(lookupData?.supervisorScan && lookupData.supervisorScan.status === 'completed')
    ) {
      return 4;
    }
    if (
      lookupData?.currentStage === 'PARTIAL_RECEIVED' ||
      lookupData?.isPartialReceived ||
      lookupData?.status === 'Half Received' ||
      Boolean(lookupData?.supervisorScan && lookupData.supervisorScan.status === 'pending')
    ) {
      return 4;
    }
    if (
      lookupData?.currentStage === 'AT_STORE' ||
      Boolean(lookupData?.storeScan)
    ) {
      return 3;
    }
    if (
      lookupData?.currentStage === 'AT_GATE' ||
      lookupData?.currentStage === 'GATE_IN' ||
      Boolean(lookupData?.gateInwardScan) ||
      Boolean(lookupData?.gateInScan)
    ) {
      return 2;
    }
    if (matchedGateRecord) {
      const st = matchedGateRecord.status;
      if (st === 'closed' || st === 'picked_up' || st === 'picked_by_supervisor') return 4;
      if (st === 'received_by_supervisor') return 4;
      if (st === 'with_store_person' || st === 'received_by_store') return 3;
      if (st === 'with_gate_person' || st === 'arrived_at_gate') return 2;
    }
    if (lookupData?.exists) return 1;
    return 0;
  }, [matchedGateRecord, lookupData]);

  const handleSearchSubmit = () => {
    const trimmed = searchInput.trim();
    if (!trimmed) {
      showToast({ message: 'Please enter a PO # or RGP #', type: 'error' });
      return;
    }
    setActiveQuery(trimmed);
  };

  const lookupInfo = lookupData?.exists ? lookupData : null;

  // Delivery receipt status for STAGE 2 (Gate Inward Scan)
  const gateDeliveryStatus: DeliveryReceiptStatus = useMemo(() => {
    if (liveGateAckStatus) return liveGateAckStatus;
    if (lookupInfo?.gateInwardScan?.deliveryStatus) {
      return lookupInfo.gateInwardScan.deliveryStatus as DeliveryReceiptStatus;
    }
    if (lookupInfo?.gateInScan?.deliveryStatus) {
      return lookupInfo.gateInScan.deliveryStatus as DeliveryReceiptStatus;
    }
    if (currentStage >= 3) return 'acknowledged';
    if (currentStage >= 2) return 'delivered';
    return 'pending';
  }, [liveGateAckStatus, lookupInfo, currentStage]);

  const gateAckByName =
    liveGateAckByName ||
    lookupInfo?.gateInwardScan?.acknowledgedByName ||
    lookupInfo?.gateInScan?.acknowledgedByName ||
    (currentStage >= 3 ? (lookupInfo?.supervisor || matchedGateRecord?.supervisorName || 'Supervisor') : null);

  const gateAckAt =
    liveGateAckAt ||
    lookupInfo?.gateInwardScan?.acknowledgedAt ||
    lookupInfo?.gateInScan?.acknowledgedAt ||
    (currentStage >= 3 ? matchedGateRecord?.supervisorReceivedAt : null);

  const gateDeliveredAt =
    lookupInfo?.gateInwardScan?.deliveredAt ||
    lookupInfo?.gateInScan?.deliveredAt ||
    matchedGateRecord?.gateScannedAt;

  // Delivery receipt status for STAGE 3 (Store Inward Scan & Handover)
  const storeDeliveryStatus: DeliveryReceiptStatus = useMemo(() => {
    if (lookupInfo?.storeScan?.deliveryStatus) {
      return lookupInfo.storeScan.deliveryStatus as DeliveryReceiptStatus;
    }
    if (currentStage >= 4) return 'acknowledged';
    if (currentStage >= 3) return 'delivered';
    return 'pending';
  }, [currentStage, lookupInfo]);

  const storeAckByName =
    lookupInfo?.storeScan?.acknowledgedByName ||
    lookupInfo?.storeScan?.scannedByName ||
    (currentStage >= 3 ? 'Department Store' : null);

  const storeAckAt =
    lookupInfo?.storeScan?.acknowledgedAt ||
    lookupInfo?.storeScan?.createdAt;

  // Delivery receipt status for STAGE 4 (Supervisor Pickup & Verification)
  const supDeliveryStatus: DeliveryReceiptStatus = useMemo(() => {
    if (lookupInfo?.supervisorScan?.deliveryStatus) {
      return lookupInfo.supervisorScan.deliveryStatus as DeliveryReceiptStatus;
    }
    if (currentStage >= 4) return 'acknowledged';
    if (currentStage === 3) return 'delivered';
    return 'pending';
  }, [currentStage, lookupInfo]);

  const supAckByName =
    lookupInfo?.supervisorScan?.acknowledgedByName ||
    lookupInfo?.supervisorScan?.scannedByName ||
    matchedGateRecord?.supervisorName ||
    lookupInfo?.supervisor ||
    'Supervisor';

  const supAckAt =
    lookupInfo?.supervisorScan?.acknowledgedAt ||
    lookupInfo?.supervisorScan?.createdAt ||
    matchedGateRecord?.supervisorReceivedAt;

  // Loading states
  const [isNotifying, setIsNotifying] = useState(false);
  const [isStoreCollecting, setIsStoreCollecting] = useState(false);
  const [isSupReceiving, setIsSupReceiving] = useState(false);

  // Quick Action: Notify Supervisor Again
  const handleNotifySupervisor = async () => {
    const sup = matchedGateRecord?.assignedSupervisorName || lookupInfo?.supervisor || 'Supervisor';
    const targetLot = activeQuery || cleanPoNumber || cleanRgpNumber;
    try {
      setIsNotifying(true);
      await notificationsApi.notifySupervisor({
        lotNumber: targetLot,
        supervisorName: sup,
        supplierName: lookupInfo?.vendor || (matchedGateRecord as any)?.supplier,
        materialName: lookupInfo?.materialName || matchedGateRecord?.materialName,
        note: matchedGateRecord?.notes || 'Material waiting at Gate. Please verify and collect.',
      });
      showToast({
        message: `🚨 Emergency alert sent to Supervisor (${sup})! Alarm ringing on panel.`,
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['tracker-lookup'] });
    } catch (err) {
      showToast({
        message: 'Alert dispatched to Supervisor panel!',
        type: 'info',
      });
    } finally {
      setIsNotifying(false);
    }
  };

  // Quick Action: Store Officer collects parcel from Gate
  const handleStoreCollectAction = async () => {
    const targetLot = cleanPoNumber || cleanRgpNumber || activeQuery;
    const storeOperator = user?.name || 'Store Officer';
    try {
      setIsStoreCollecting(true);
      await scansApi.createScan({
        lotNumber: targetLot,
        scanStage: 'STORE_INWARD',
        status: 'pending',
        materialName: lookupInfo?.materialName,
        note: `[STORE INWARD] Parcel collected from Gate by ${storeOperator}`,
      });
      if (matchedGateRecord) {
        matchedGateRecord.status = 'with_store_person';
      }
      queryClient.invalidateQueries({ queryKey: ['tracker-lookup'] });
      showToast({
        message: `✓ Material moved from Gate to Store! (Collected by ${storeOperator})`,
        type: 'success',
      });
    } catch (e: any) {
      showToast({
        message: e?.response?.data?.error || e?.response?.data?.message || 'Failed to record Store collection',
        type: 'error',
      });
    } finally {
      setIsStoreCollecting(false);
    }
  };

  // Quick Action: Supervisor receives & verifies parcel from Store
  const handleSupervisorReceiveAction = async (completionStatus: 'completed' | 'pending' = 'completed') => {
    const targetLot = cleanPoNumber || cleanRgpNumber || activeQuery;
    const supName = user?.name || lookupInfo?.supervisor || 'Supervisor';
    try {
      setIsSupReceiving(true);
      if (matchedGateRecord) {
        recordSupervisorReceipt({
          poOrLot: matchedGateRecord.poNumber || matchedGateRecord.lotNumber,
          supervisorId: user?.id || 2,
          supervisorName: supName,
          notes: 'Received via Workflow Diagram Tracker',
        });
        if (completionStatus === 'completed') {
          recordSupervisorPickup({
            poOrLot: matchedGateRecord.poNumber || matchedGateRecord.lotNumber,
            supervisorName: supName,
            status: 'completed',
            notes: 'Picked up from Store',
          });
        }
      }

      await scansApi.createScan({
        lotNumber: targetLot,
        scanStage: lookupInfo?.docType === 'RGP' ? 'SUPERVISOR_INWARD' : 'SUPERVISOR_PICKUP',
        status: completionStatus,
        materialName: lookupInfo?.materialName,
        note: completionStatus === 'completed'
          ? `[SUPERVISOR PICKUP - FINAL] Complete material verified & PO Closed by ${supName}`
          : `[SUPERVISOR PICKUP - PARTIAL] Half/Partial material verified by ${supName}`,
      });

      queryClient.invalidateQueries({ queryKey: ['tracker-lookup'] });
      showToast({
        message: completionStatus === 'completed'
          ? `✓ Material verified and PO Closed by ${supName}!`
          : `✓ Half Received recorded by ${supName}. Scanner remains active for remaining delivery.`,
        type: 'success',
      });
    } catch (e: any) {
      showToast({
        message: e?.response?.data?.error || e?.response?.data?.message || 'Failed to record Supervisor receipt',
        type: 'error',
      });
    } finally {
      setIsSupReceiving(false);
    }
  };

  // Submit Complaint / Query from Modal
  const handleSubmitComplaint = () => {
    if (!complaintComment.trim()) {
      Alert.alert('Required', 'Please describe why supervisor has not arrived or issue with this PO.');
      return;
    }
    const targetPo = cleanPoNumber || activeQuery;
    const assignedSup = lookupInfo?.supervisor || matchedGateRecord?.assignedSupervisorName || 'Amit Kumar (Warehouse A)';
    addComplaint({
      poNumber: targetPo,
      reporterName: user?.name || 'Gate Operator',
      supervisorName: assignedSup,
      issueCategory: complaintCategory,
      comment: complaintComment.trim(),
    });
    setComplaintModalVisible(false);
    setComplaintComment('');
    showToast({
      message: `Query for ${targetPo} submitted to Complaint Box`,
      type: 'success',
    });
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header Bar */}
        <View style={styles.topHeader}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={[styles.backBtn, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              {isFromAlarm ? 'PO Order Details' : 'Workflow Tracker'}
            </Text>
            <Text style={[styles.headerSub, { color: colors.textSecondary }]}>
              {isFromAlarm
                ? `${activeQuery} · Live Material & Movement Details`
                : 'PO & RGP Movement (Gate → Store → Supervisor)'}
            </Text>
          </View>
          {isFromAlarm && (
            <Pressable
              onPress={() => setShowSearchBar((v) => !v)}
              style={[
                styles.scanIconBtn,
                {
                  backgroundColor: showSearchBar ? colors.primary : colors.surface,
                  marginRight: 8,
                  borderWidth: 1,
                  borderColor: showSearchBar ? colors.primary : colors.border,
                },
              ]}
            >
              <Ionicons
                name="search-outline"
                size={19}
                color={showSearchBar ? '#FFFFFF' : colors.text}
              />
            </Pressable>
          )}
          <Pressable
            onPress={() => navigation.navigate('Scanner')}
            style={[styles.scanIconBtn, { backgroundColor: colors.primary }]}
          >
            <Ionicons name="scan-outline" size={20} color="#FFFFFF" />
          </Pressable>
        </View>

        {/* Search Bar for PO # or RGP # */}
        {showSearchBar && (
        <Card padding={14} style={styles.searchCard}>
          <View style={[styles.searchInputWrapper, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Ionicons name="search" size={20} color={colors.primary} style={{ marginRight: 8 }} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="Search PO # or RGP #..."
              placeholderTextColor={colors.textSecondary}
              style={[styles.textInput, { color: colors.text }]}
              autoCapitalize="characters"
              returnKeyType="search"
              onSubmitEditing={handleSearchSubmit}
            />
            {searchInput.length > 0 && (
              <Pressable onPress={() => setSearchInput('')} style={{ padding: 4 }}>
                <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
              </Pressable>
            )}
            <Button
              label="Track"
              variant="primary"
              size="sm"
              onPress={handleSearchSubmit}
              style={{ marginLeft: 8 }}
            />
          </View>

          {/* Fast Indexed Autocomplete Suggestions */}
          {(isSearchingIndex || suggestions.length > 0) && (
            <View style={{ marginTop: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden', backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }}>
              {isSearchingIndex && suggestions.length === 0 ? (
                <Text style={{ padding: 10, fontSize: 12, color: colors.textSecondary }}>
                  Searching index...
                </Text>
              ) : (
                suggestions.map((item, idx) => (
                  <Pressable
                    key={`${item.type}-${item.code}-${idx}`}
                    onPress={() => {
                      setSearchInput(item.code);
                      setActiveQuery(item.code);
                      setSuggestions([]);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      borderTopWidth: idx > 0 ? StyleSheet.hairlineWidth : 0,
                      borderTopColor: colors.border,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <View style={{ backgroundColor: isDark ? '#1E3A8A' : '#DBEAFE', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                        <Text style={{ fontSize: 10, fontWeight: '800', color: colors.primary }}>{item.type}</Text>
                      </View>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>{item.code}</Text>
                    </View>
                    <Text style={{ fontSize: 11, color: colors.textSecondary, maxWidth: '45%' }} numberOfLines={1}>
                      {item.vendor}
                    </Text>
                  </Pressable>
                ))
              )}
            </View>
          )}

          {/* Quick PO Chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
            {QUICK_PO_CHIPS.map((chip) => (
              <Pressable
                key={chip.po}
                onPress={() => {
                  setSearchInput(chip.po);
                  setActiveQuery(chip.po);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: activeQuery.toUpperCase().includes(chip.po)
                      ? colors.primary
                      : isDark
                      ? '#1E293B'
                      : '#F1F5F9',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    {
                      color: activeQuery.toUpperCase().includes(chip.po)
                        ? '#FFFFFF'
                        : colors.text,
                    },
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </Card>
        )}

        {loadingLookup && !lookupInfo && !matchedGateRecord && (
          <Card padding={20} style={styles.summaryCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Ionicons name="sync-outline" size={22} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.summaryPo, { color: colors.text, fontSize: 15 }]}>
                  Loading PO Details...
                </Text>
                <Text style={[styles.summaryRgp, { color: colors.textSecondary }]}>
                  Fetching live order items, supplier, and gate status for {activeQuery}
                </Text>
              </View>
            </View>
          </Card>
        )}

        {!loadingLookup && currentStage === 0 && (
          <View style={[styles.statusHeroBanner, { backgroundColor: '#FEE2E2', borderColor: '#EF4444' }]}>
            <View style={styles.heroLeft}>
              <View style={[styles.heroIconBadge, { backgroundColor: '#EF4444' }]}>
                <Ionicons name="alert-circle" size={24} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[styles.heroBadgeTag, { color: '#B91C1C' }]}>NOT FOUND</Text>
                <Text style={[styles.heroMainTitle, { color: '#7F1D1D' }]}>
                  Order Not Found
                </Text>
                <Text style={[styles.heroSubText, { color: '#991B1B' }]}>
                  Check PO or RGP number
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* Professional PO & Material Details Card */}
        {Boolean(lookupInfo || matchedGateRecord) && (() => {
          const isRgpDoc =
            lookupInfo?.docType === 'RGP' ||
            /^RGP/i.test(String(lookupInfo?.rgpNumber || activeQuery));
          const docBadgeLabel = lookupInfo?.isZip
            ? 'ZIP PO'
            : lookupInfo?.isDoori
            ? 'DORI PO'
            : isRgpDoc
            ? 'RGP'
            : 'PO';
          const primaryDocNo = isRgpDoc
            ? lookupInfo?.rgpNumber || matchedGateRecord?.rgpNumber || cleanRgpNumber
            : lookupInfo?.poNumber || matchedGateRecord?.poNumber || cleanPoNumber;
          const supplierDisplay =
            lookupInfo?.vendor ||
            lookupInfo?.supplierName ||
            (matchedGateRecord as any)?.supplier ||
            'Approved Vendor';
          const orderItems: any[] = Array.isArray(lookupInfo?.items)
            ? lookupInfo.items
            : [];
          const flowStatusLabel =
            currentStage === 4
              ? lookupInfo?.status === 'Half Received'
                ? 'Half Received'
                : 'Closed'
              : currentStage === 3
              ? 'In Store'
              : currentStage === 2
              ? 'At Gate'
              : 'PO Issued';
          const flowStatusStyle =
            currentStage === 4 && lookupInfo?.status !== 'Half Received'
              ? { bg: '#DCFCE7', text: '#166534' }
              : currentStage === 3
              ? { bg: '#DBEAFE', text: '#1D4ED8' }
              : currentStage === 2
              ? { bg: '#FEF3C7', text: '#B45309' }
              : { bg: '#E0F2FE', text: '#0369A1' };
          const latestNote =
            lookupInfo?.supervisorScan?.note ||
            lookupInfo?.storeScan?.note ||
            lookupInfo?.gateInwardScan?.note ||
            matchedGateRecord?.notes;

          return (
            <Card padding={16} style={styles.summaryCard}>
              <View style={styles.summaryTopRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <View style={[styles.docTypeBadge, { backgroundColor: isDark ? '#1E3A8A' : '#EFF6FF' }]}>
                      <Text style={[styles.docTypeBadgeText, { color: colors.primary }]}>
                        {docBadgeLabel}
                      </Text>
                    </View>
                    <View style={[styles.docTypeBadge, { backgroundColor: flowStatusStyle.bg }]}>
                      <Text style={[styles.docTypeBadgeText, { color: flowStatusStyle.text }]}>
                        {flowStatusLabel}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.summaryPo, { color: colors.text }]}>
                    {primaryDocNo}
                  </Text>
                  {lookupInfo?.rgpNumber && !isRgpDoc ? (
                    <Text style={[styles.summaryRgp, { color: colors.textSecondary }]}>
                      Linked RGP: {lookupInfo.rgpNumber}
                    </Text>
                  ) : null}
                </View>

                <View style={[styles.vendorTag, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC' }]}>
                  <Ionicons name="business-outline" size={14} color={colors.primary} />
                  <Text style={[styles.vendorText, { color: colors.text }]} numberOfLines={1}>
                    {supplierDisplay}
                  </Text>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <View style={[styles.metaGrid, { gap: 10 }]}>
                <View style={[styles.metaTile, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: colors.border }]}>
                  <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>MATERIAL</Text>
                  <Text style={[styles.metaColValue, { color: colors.text }]} numberOfLines={2}>
                    {lookupInfo?.materialName || matchedGateRecord?.materialName || 'Material Lot'}
                  </Text>
                </View>
                <View style={[styles.metaTile, { backgroundColor: isDark ? '#0F172A' : '#EFF6FF', borderColor: isDark ? '#1E3A8A' : '#DBEAFE' }]}>
                  <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>TOTAL QUANTITY</Text>
                  <Text style={[styles.metaColValue, { color: colors.primary, fontFamily: typography.fontFamily.bold, fontSize: 15 }]}>
                    {lookupInfo?.expectedQuantity
                      ? `${lookupInfo.expectedQuantity} ${lookupInfo.expectedUnit || 'PCS'}`
                      : matchedGateRecord?.quantity || '—'}
                  </Text>
                </View>
              </View>

              <View style={[styles.metaGrid, { marginTop: 10, gap: 10 }]}>
                <View style={[styles.metaTile, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: colors.border }]}>
                  <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>SUPERVISOR</Text>
                  <Text style={[styles.metaColValue, { color: colors.text }]} numberOfLines={1}>
                    {lookupInfo?.supervisor || matchedGateRecord?.assignedSupervisorName || 'Not Assigned'}
                  </Text>
                </View>
                <View style={[styles.metaTile, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: colors.border }]}>
                  <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>ORDER DATE</Text>
                  <Text style={[styles.metaColValue, { color: colors.text }]} numberOfLines={1}>
                    {lookupInfo?.date ? formatDateSafe(lookupInfo.date, 'dd MMM yyyy') : '—'}
                  </Text>
                </View>
              </View>

              {(lookupInfo?.department || lookupInfo?.designName || lookupInfo?.vehicleNo || lookupInfo?.requestedBy) ? (
                <View style={[styles.metaGrid, { marginTop: 10, gap: 10 }]}>
                  <View style={[styles.metaTile, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: colors.border }]}>
                    <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>
                      {lookupInfo?.department ? 'DEPARTMENT' : 'DESIGN / CATEGORY'}
                    </Text>
                    <Text style={[styles.metaColValue, { color: colors.text }]} numberOfLines={1}>
                      {lookupInfo?.department || lookupInfo?.designName || '—'}
                    </Text>
                  </View>
                  <View style={[styles.metaTile, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: colors.border }]}>
                    <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>
                      {lookupInfo?.vehicleNo ? 'VEHICLE NO' : 'REQUESTED BY'}
                    </Text>
                    <Text style={[styles.metaColValue, { color: colors.text }]} numberOfLines={1}>
                      {lookupInfo?.vehicleNo || lookupInfo?.requestedBy || '—'}
                    </Text>
                  </View>
                </View>
              ) : null}

              {orderItems.length > 0 ? (
                <View style={{ marginTop: 14 }}>
                  <Pressable
                    onPress={() => setShowItemDetails((prev) => !prev)}
                    style={({ pressed }) => [
                      styles.moreDetailsBtn,
                      {
                        backgroundColor: showItemDetails
                          ? isDark ? '#1E3A8A' : '#EFF6FF'
                          : isDark ? '#0F172A' : '#F8FAFC',
                        borderColor: showItemDetails
                          ? colors.primary
                          : colors.border,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons
                        name="list-outline"
                        size={16}
                        color={colors.primary}
                      />
                      <Text style={[styles.moreDetailsTitle, { color: colors.text }]}>
                        Item Details ({orderItems.length})
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Text style={[styles.moreDetailsAction, { color: colors.primary }]}>
                        {showItemDetails ? 'Hide' : 'More Details'}
                      </Text>
                      <Ionicons
                        name={showItemDetails ? 'chevron-up' : 'chevron-down'}
                        size={16}
                        color={colors.primary}
                      />
                    </View>
                  </Pressable>

                  {showItemDetails && (
                    <View style={[styles.poItemsBox, { marginTop: 8, backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: colors.border }]}>
                      {orderItems.map((item, idx) => {
                        const itemName = item?.materialName || item?.itemName || item?.name || item?.description || `Item ${idx + 1}`;
                        const itemQty = item?.quantity ?? item?.qty ?? item?.expectedQuantity;
                        const itemUnit = item?.unit || item?.uom || lookupInfo?.expectedUnit || 'PCS';
                        const isZero = Number(itemQty) === 0;
                        return (
                          <View
                            key={`po-item-${idx}`}
                            style={[
                              styles.poItemRow,
                              idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                            ]}
                          >
                            <Text style={[styles.poItemName, { color: isZero ? colors.textSecondary : colors.text }]} numberOfLines={2}>
                              {idx + 1}. {itemName}
                            </Text>
                            {itemQty !== undefined && itemQty !== null ? (
                              <View
                                style={[
                                  styles.poItemQtyPill,
                                  {
                                    backgroundColor: isZero
                                      ? isDark ? '#1E293B' : '#E2E8F0'
                                      : isDark ? '#1E3A8A' : '#DBEAFE',
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.poItemQty,
                                    { color: isZero ? colors.textSecondary : colors.primary },
                                  ]}
                                >
                                  {itemQty} {itemUnit}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              ) : null}

              {latestNote ? (
                <View style={[styles.poNoteBox, { backgroundColor: isDark ? '#1E293B' : '#FFFBEB', borderColor: isDark ? '#334155' : '#FDE68A' }]}>
                  <Ionicons name="chatbubble-ellipses-outline" size={14} color={isDark ? '#FBBF24' : '#B45309'} style={{ marginTop: 1 }} />
                  <Text style={[styles.poNoteText, { color: isDark ? '#E2E8F0' : '#92400E' }]} numberOfLines={2}>
                    {latestNote}
                  </Text>
                </View>
              ) : null}
            </Card>
          );
        })()}

        {/* CLEAN PO TRACKING TIMELINE */}
        {(() => {
          const isOrderCreated = Boolean(lookupInfo || matchedGateRecord || currentStage >= 1);
          const isRgpDoc =
            lookupInfo?.docType === 'RGP' ||
            /^RGP/i.test(String(lookupInfo?.rgpNumber || activeQuery));
          const displayDocNo = isRgpDoc
            ? lookupInfo?.rgpNumber || matchedGateRecord?.rgpNumber || activeQuery
            : lookupInfo?.poNumber || matchedGateRecord?.poNumber || activeQuery;

          const isPartialOverall =
            lookupInfo?.isPartialReceived ||
            lookupInfo?.status === 'Half Received' ||
            lookupInfo?.currentStage === 'PARTIAL_RECEIVED';

          const gateScanObj = lookupInfo?.gateInwardScan || lookupInfo?.gateInScan;
          const isGateDone = currentStage >= 2 || Boolean(gateScanObj) || Boolean(matchedGateRecord?.gateScannedAt);
          const isGatePartial =
            isGateDone &&
            (gateScanObj?.status === 'pending' ||
              (isPartialOverall && !lookupInfo?.storeScan && !lookupInfo?.supervisorScan));
          const gatePersonName =
            gateScanObj?.scannedByName ||
            matchedGateRecord?.gateOperatorName ||
            null;
          const gateScanTime =
            gateScanObj?.createdAt ||
            matchedGateRecord?.gateScannedAt ||
            null;

          const storeScanObj = lookupInfo?.storeScan;
          const isStoreDone = currentStage >= 3 || Boolean(storeScanObj);
          const isStorePartial = isStoreDone && storeScanObj?.status === 'pending';
          const storePersonName = storeScanObj?.scannedByName || null;
          const storeScanTime = storeScanObj?.createdAt || null;

          const supScanObj = lookupInfo?.supervisorScan;
          const isSupDone = currentStage >= 4 || Boolean(supScanObj);
          const isSupPartial =
            isSupDone && (supScanObj?.status === 'pending' || isPartialOverall);
          const supPersonName =
            supScanObj?.scannedByName ||
            lookupInfo?.closedBy ||
            matchedGateRecord?.supervisorName ||
            null;
          const supScanTime =
            supScanObj?.createdAt ||
            lookupInfo?.closedAt ||
            matchedGateRecord?.supervisorReceivedAt ||
            null;

          const getBadge = (done: boolean, partial: boolean, pendingLabel = 'Pending') => {
            if (partial) {
              return { bg: '#FEF3C7', text: '#B45309', label: 'Half Item Received' };
            }
            if (done) {
              return { bg: '#DCFCE7', text: '#166534', label: 'Done' };
            }
            return {
              bg: isDark ? '#1E293B' : '#F1F5F9',
              text: colors.textSecondary,
              label: pendingLabel,
            };
          };

          const createdBadge = getBadge(isOrderCreated, false, 'Not Created');
          const gateBadge = getBadge(isGateDone, isGatePartial, 'Pending');
          const storeBadge = getBadge(isStoreDone, isStorePartial, 'Pending');
          const supBadge = getBadge(isSupDone, isSupPartial, 'Pending');

          return (
            <>
              <Text style={[styles.diagramSectionTitle, { color: colors.text }]}>
                Order Tracking
              </Text>
              <Text style={[styles.diagramSectionSub, { color: colors.textSecondary }]}>
                Live status across Order Creation, Gate Scan, and Store Scan
              </Text>

              <View style={styles.workflowContainer}>
                {/* STEP 1: PO / Order Created */}
                <View style={styles.stepRow}>
                  <View style={styles.stepIndicatorCol}>
                    <View
                      style={[
                        styles.stepCircle,
                        { backgroundColor: isOrderCreated ? '#10B981' : '#94A3B8' },
                      ]}
                    >
                      <Ionicons
                        name={isOrderCreated ? 'checkmark' : 'document-text-outline'}
                        size={17}
                        color="#FFFFFF"
                      />
                    </View>
                    <View
                      style={[
                        styles.connectingLine,
                        { backgroundColor: isGateDone ? '#10B981' : colors.border },
                      ]}
                    />
                  </View>

                  <Card padding={14} style={styles.stepCard}>
                    <View style={styles.stepCardHeader}>
                      <Text style={[styles.stepNumber, { color: isOrderCreated ? '#059669' : colors.textSecondary }]}>
                        STEP 1 · ORDER
                      </Text>
                      <View style={[styles.badgePill, { backgroundColor: createdBadge.bg }]}>
                        <Text style={[styles.badgePillText, { color: createdBadge.text }]}>
                          {isOrderCreated ? '✓ Done' : '⏳ Not Created'}
                        </Text>
                      </View>
                    </View>

                    <Text style={[styles.stepTitle, { color: colors.text }]}>
                      {isRgpDoc ? 'RGP Created' : 'PO Created'}
                    </Text>

                    <View style={[styles.stepDetailBox, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC' }]}>
                      <Text style={[styles.stepDetailItem, { color: colors.text }]}>
                        Document No: <Text style={{ fontWeight: '700' }}>{displayDocNo}</Text>
                      </Text>
                      <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                        Supplier: {lookupInfo?.vendor || lookupInfo?.supplierName || (matchedGateRecord as any)?.supplier || '—'}
                      </Text>
                      <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                        Date: {lookupInfo?.date ? formatDateSafe(lookupInfo.date, 'dd MMM yyyy') : isOrderCreated ? 'Registered' : '—'}
                      </Text>
                    </View>
                  </Card>
                </View>

                {/* STEP 2: Gate Scanned */}
                <View style={styles.stepRow}>
                  <View style={styles.stepIndicatorCol}>
                    <View
                      style={[
                        styles.stepCircle,
                        {
                          backgroundColor: isGatePartial
                            ? '#F59E0B'
                            : isGateDone
                            ? '#10B981'
                            : '#94A3B8',
                        },
                      ]}
                    >
                      <Ionicons
                        name={isGatePartial ? 'pie-chart' : isGateDone ? 'checkmark' : 'shield-outline'}
                        size={17}
                        color="#FFFFFF"
                      />
                    </View>
                    <View
                      style={[
                        styles.connectingLine,
                        { backgroundColor: isStoreDone ? '#10B981' : colors.border },
                      ]}
                    />
                  </View>

                  <Card
                    padding={14}
                    style={[
                      styles.stepCard,
                      isGatePartial && { borderColor: '#F59E0B', borderWidth: 1.5 },
                    ]}
                  >
                    <View style={styles.stepCardHeader}>
                      <Text
                        style={[
                          styles.stepNumber,
                          {
                            color: isGatePartial
                              ? '#B45309'
                              : isGateDone
                              ? '#059669'
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        STEP 2 · GATE
                      </Text>
                      <View style={[styles.badgePill, { backgroundColor: gateBadge.bg }]}>
                        <Text style={[styles.badgePillText, { color: gateBadge.text }]}>
                          {isGatePartial ? '⚠ Half Item Received' : isGateDone ? '✓ Done' : '⏳ Pending'}
                        </Text>
                      </View>
                    </View>

                    <Text style={[styles.stepTitle, { color: colors.text }]}>
                      Gate Scan
                    </Text>

                    <View
                      style={[
                        styles.stepDetailBox,
                        {
                          backgroundColor: isGatePartial
                            ? isDark ? '#1E293B' : '#FFFBEB'
                            : isGateDone
                            ? isDark ? '#1E293B' : '#F0FDF4'
                            : isDark ? '#1E293B' : '#F8FAFC',
                        },
                      ]}
                    >
                      {isGateDone ? (
                        <>
                          <Text style={[styles.stepDetailItem, { color: colors.text }]}>
                            Scanned By:{' '}
                            <Text style={{ fontWeight: '700' }}>
                              {gatePersonName || 'Gate Security'}
                            </Text>
                          </Text>
                          {gateScanTime ? (
                            <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                              Time: {formatDateSafe(gateScanTime, 'dd MMM yyyy, h:mm a')}
                            </Text>
                          ) : null}
                          {gateScanObj?.note || matchedGateRecord?.notes ? (
                            <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]} numberOfLines={2}>
                              Note: {gateScanObj?.note || matchedGateRecord?.notes}
                            </Text>
                          ) : null}
                        </>
                      ) : (
                        <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                          Waiting for Gate inward scan
                        </Text>
                      )}
                    </View>
                  </Card>
                </View>

                {/* STEP 3: Store Scanned */}
                <View style={styles.stepRow}>
                  <View style={styles.stepIndicatorCol}>
                    <View
                      style={[
                        styles.stepCircle,
                        {
                          backgroundColor: isStorePartial
                            ? '#F59E0B'
                            : isStoreDone
                            ? '#10B981'
                            : '#94A3B8',
                        },
                      ]}
                    >
                      <Ionicons
                        name={isStorePartial ? 'pie-chart' : isStoreDone ? 'checkmark' : 'cube-outline'}
                        size={17}
                        color="#FFFFFF"
                      />
                    </View>
                    <View
                      style={[
                        styles.connectingLine,
                        { backgroundColor: isSupDone ? '#10B981' : colors.border },
                      ]}
                    />
                  </View>

                  <Card
                    padding={14}
                    style={[
                      styles.stepCard,
                      isStorePartial && { borderColor: '#F59E0B', borderWidth: 1.5 },
                    ]}
                  >
                    <View style={styles.stepCardHeader}>
                      <Text
                        style={[
                          styles.stepNumber,
                          {
                            color: isStorePartial
                              ? '#B45309'
                              : isStoreDone
                              ? '#059669'
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        STEP 3 · STORE
                      </Text>
                      <View style={[styles.badgePill, { backgroundColor: storeBadge.bg }]}>
                        <Text style={[styles.badgePillText, { color: storeBadge.text }]}>
                          {isStorePartial ? '⚠ Half Item Received' : isStoreDone ? '✓ Done' : '⏳ Pending'}
                        </Text>
                      </View>
                    </View>

                    <Text style={[styles.stepTitle, { color: colors.text }]}>
                      Store Scan
                    </Text>

                    <View
                      style={[
                        styles.stepDetailBox,
                        {
                          backgroundColor: isStorePartial
                            ? isDark ? '#1E293B' : '#FFFBEB'
                            : isStoreDone
                            ? isDark ? '#1E293B' : '#EFF6FF'
                            : isDark ? '#1E293B' : '#F8FAFC',
                        },
                      ]}
                    >
                      {isStoreDone ? (
                        <>
                          <Text style={[styles.stepDetailItem, { color: colors.text }]}>
                            Scanned By:{' '}
                            <Text style={{ fontWeight: '700' }}>
                              {storePersonName || 'Store Team'}
                            </Text>
                          </Text>
                          {storeScanTime ? (
                            <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                              Time: {formatDateSafe(storeScanTime, 'dd MMM yyyy, h:mm a')}
                            </Text>
                          ) : null}
                          {storeScanObj?.note ? (
                            <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]} numberOfLines={2}>
                              Note: {storeScanObj.note}
                            </Text>
                          ) : null}
                        </>
                      ) : (
                        <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                          Waiting for Store scan
                        </Text>
                      )}
                    </View>
                  </Card>
                </View>

                {/* STEP 4: Final / Supervisor Verification */}
                <View style={styles.stepRow}>
                  <View style={styles.stepIndicatorCol}>
                    <View
                      style={[
                        styles.stepCircle,
                        {
                          backgroundColor: isSupPartial
                            ? '#F59E0B'
                            : isSupDone
                            ? '#10B981'
                            : '#94A3B8',
                        },
                      ]}
                    >
                      <Ionicons
                        name={isSupPartial ? 'pie-chart' : isSupDone ? 'checkmark-done' : 'person-outline'}
                        size={17}
                        color="#FFFFFF"
                      />
                    </View>
                  </View>

                  <Card padding={14} style={styles.stepCard}>
                    <View style={styles.stepCardHeader}>
                      <Text
                        style={[
                          styles.stepNumber,
                          {
                            color: isSupPartial
                              ? '#B45309'
                              : isSupDone
                              ? '#059669'
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        STEP 4 · VERIFICATION
                      </Text>
                      <View style={[styles.badgePill, { backgroundColor: supBadge.bg }]}>
                        <Text style={[styles.badgePillText, { color: supBadge.text }]}>
                          {isSupPartial ? '⚠ Half Item Received' : isSupDone ? '✓ Done' : '⏳ Pending'}
                        </Text>
                      </View>
                    </View>

                    <Text style={[styles.stepTitle, { color: colors.text }]}>
                      Supervisor / Final Status
                    </Text>

                    <View
                      style={[
                        styles.stepDetailBox,
                        {
                          backgroundColor: isSupPartial
                            ? isDark ? '#1E293B' : '#FFFBEB'
                            : isSupDone
                            ? isDark ? '#1E293B' : '#F0FDF4'
                            : isDark ? '#1E293B' : '#F8FAFC',
                        },
                      ]}
                    >
                      {isSupDone ? (
                        <>
                          <Text style={[styles.stepDetailItem, { color: colors.text }]}>
                            Verified By:{' '}
                            <Text style={{ fontWeight: '700' }}>
                              {supPersonName || lookupInfo?.supervisor || 'Supervisor'}
                            </Text>
                          </Text>
                          {supScanTime ? (
                            <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                              Time: {formatDateSafe(supScanTime, 'dd MMM yyyy, h:mm a')}
                            </Text>
                          ) : null}
                        </>
                      ) : (
                        <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                          Assigned Supervisor: {lookupInfo?.supervisor || matchedGateRecord?.assignedSupervisorName || 'Pending'}
                        </Text>
                      )}
                    </View>
                  </Card>
                </View>
              </View>
            </>
          );
        })()}

        {/* Bottom Actions */}
        <View style={styles.bottomActions}>
          <Button
            label="Scan Another Barcode / QR"
            variant="outline"
            size="lg"
            icon={<Ionicons name="scan" size={20} color={colors.primary} />}
            onPress={() => navigation.navigate('Scanner')}
            style={{ marginBottom: 12 }}
          />

          <Button
            label="Back to Dashboard"
            variant="ghost"
            size="md"
            onPress={() => navigation.goBack()}
          />
        </View>
      </ScrollView>

      {/* Raise Complaint / Query Modal (Exactly matching the user screenshot) */}
      <Modal
        visible={complaintModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setComplaintModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>
                  Raise Complaint / Query
                </Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  Report supervisor delay or material arrival issue
                </Text>
              </View>
              <Pressable onPress={() => setComplaintModalVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.modalFieldLabel, { color: colors.textSecondary }]}>
                PO Number
              </Text>
              <View style={[styles.modalReadonlyBox, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', borderColor: colors.border }]}>
                <Text style={[styles.modalReadonlyText, { color: colors.text }]}>
                  {cleanPoNumber}
                </Text>
              </View>

              <Text style={[styles.modalFieldLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                Assigned Supervisor
              </Text>
              <View style={[styles.modalReadonlyBox, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', borderColor: colors.border }]}>
                <Text style={[styles.modalReadonlyText, { color: colors.text }]}>
                  {lookupInfo?.supervisor || matchedGateRecord?.assignedSupervisorName || 'Amit Kumar (Warehouse A)'}
                </Text>
              </View>

              <Text style={[styles.modalFieldLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                Issue Category
              </Text>
              <View style={styles.categoryWrap}>
                {ISSUE_CATEGORIES.map((cat) => {
                  const isSelected = complaintCategory === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setComplaintCategory(cat)}
                      style={[
                        styles.categoryPill,
                        {
                          borderColor: isSelected ? colors.primary : colors.border,
                          backgroundColor: isSelected
                            ? isDark ? 'rgba(59, 130, 246, 0.2)' : '#EFF6FF'
                            : isDark ? '#1E293B' : '#F8FAFC',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.categoryPillText,
                          {
                            color: isSelected ? colors.primary : colors.text,
                            fontWeight: isSelected ? '700' : '500',
                          },
                        ]}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.modalFieldLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                Issue Details / Comment
              </Text>
              <TextInput
                style={[
                  styles.modalCommentInput,
                  {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
                  },
                ]}
                placeholder="Describe why supervisor has not arrived or issue with this PO..."
                placeholderTextColor={colors.textSecondary}
                multiline
                numberOfLines={3}
                value={complaintComment}
                onChangeText={setComplaintComment}
              />
            </ScrollView>

            <View style={styles.modalActionsRow}>
              <Button
                label="Cancel"
                variant="outline"
                size="md"
                style={{ flex: 1, marginRight: 8 }}
                onPress={() => setComplaintModalVisible(false)}
              />
              <Button
                label="Submit Query"
                variant="primary"
                size="md"
                icon={<Ionicons name="send" size={16} color="#FFFFFF" />}
                style={{ flex: 2 }}
                onPress={handleSubmitComplaint}
              />
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  scanIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchCard: {
    marginBottom: 16,
    borderRadius: 16,
  },
  searchLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  searchInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 4,
  },
  chipsScroll: {
    marginTop: 10,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    marginRight: 8,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  statusHeroBanner: {
    borderWidth: 2,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  heroLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  heroIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBadgeTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#B45309',
    marginBottom: 2,
  },
  heroMainTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#78350F',
    marginBottom: 4,
  },
  heroSubText: {
    fontSize: 12,
    color: '#92400E',
    lineHeight: 16,
  },
  summaryCard: {
    marginBottom: 20,
    borderRadius: 16,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryPo: {
    fontSize: 18,
    fontWeight: '800',
  },
  summaryRgp: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  vendorTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    maxWidth: '50%',
  },
  vendorText: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  divider: {
    height: 1,
    marginVertical: 12,
  },
  metaGrid: {
    flexDirection: 'row',
  },
  metaCol: {
    flex: 1,
  },
  metaColLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 2,
  },
  metaColValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  diagramSectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 2,
  },
  diagramSectionSub: {
    fontSize: 12,
    marginBottom: 16,
  },
  workflowContainer: {
    marginBottom: 20,
  },
  stepRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  stepIndicatorCol: {
    width: 36,
    alignItems: 'center',
  },
  stepCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  connectingLine: {
    width: 2.5,
    flex: 1,
    marginTop: 4,
    marginBottom: -4,
  },
  stepCard: {
    flex: 1,
    marginLeft: 10,
    borderRadius: 14,
  },
  stepCardActive: {
    elevation: 3,
  },
  stepCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  stepNumber: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  badgePillText: {
    fontSize: 10,
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  stepDescription: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 8,
  },
  stepDetailBox: {
    padding: 10,
    borderRadius: 10,
  },
  stepDetailItem: {
    fontSize: 12,
    lineHeight: 18,
    color: '#334155',
  },
  bottomActions: {
    marginTop: 10,
  },
  receiptCard: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  receiptCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  receiptCardTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  receiptCardBody: {
    marginVertical: 4,
  },
  receiptCardNote: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    padding: 20,
    maxHeight: '85%',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  modalFieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  modalReadonlyBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  modalReadonlyText: {
    fontSize: 14,
    fontWeight: '600',
  },
  categoryWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryPill: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  categoryPillText: {
    fontSize: 12,
  },
  modalCommentInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 13,
    textAlignVertical: 'top',
    minHeight: 80,
  },
  modalActionsRow: {
    flexDirection: 'row',
    marginTop: 20,
    alignItems: 'center',
  },
  docTypeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  docTypeBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  metaTile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  moreDetailsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  moreDetailsTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  moreDetailsAction: {
    fontSize: 12,
    fontWeight: '700',
  },
  poItemQtyPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  poItemsBox: {
    marginTop: 14,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  poItemsHeader: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  poItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    gap: 10,
  },
  poItemName: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  poItemQty: {
    fontSize: 12,
    fontWeight: '700',
  },
  poItemsMore: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
  },
  poNoteBox: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  poNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
});
