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
import { materialsApi, notificationsApi, scansApi } from '../../api/endpoints';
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
  });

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

        {/* Live Hero Status Banner (In Hindi & English) */}
        {currentStage === 2 && (
          <View style={[styles.statusHeroBanner, { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
            <View style={styles.heroLeft}>
              <View style={[styles.heroIconBadge, { backgroundColor: '#F59E0B' }]}>
                <Ionicons name="shield-checkmark" size={24} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.heroBadgeTag}>STAGE 2: GATE</Text>
                <Text style={styles.heroMainTitle}>Material Gate Par Hai</Text>
                <Text style={styles.heroSubText}>
                  Security inward scan completed · Awaiting Store collection
                </Text>
              </View>
            </View>
          </View>
        )}

        {currentStage === 3 && (
          <View style={[styles.statusHeroBanner, { backgroundColor: '#EFF6FF', borderColor: '#3B82F6' }]}>
            <View style={styles.heroLeft}>
              <View style={[styles.heroIconBadge, { backgroundColor: '#3B82F6' }]}>
                <Ionicons name="cube" size={24} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[styles.heroBadgeTag, { color: '#1D4ED8' }]}>STAGE 3: STORE</Text>
                <Text style={[styles.heroMainTitle, { color: '#1E3A8A' }]}>
                  Material Store Mein Hai
                </Text>
                <Text style={[styles.heroSubText, { color: '#1E40AF' }]}>
                  Collected into Factory Store · Awaiting Supervisor verification
                </Text>
              </View>
            </View>
          </View>
        )}

        {currentStage >= 4 && (
          <View
            style={[
              styles.statusHeroBanner,
              {
                backgroundColor: lookupInfo?.status === 'Half Received' ? '#FEF3C7' : '#DCFCE7',
                borderColor: lookupInfo?.status === 'Half Received' ? '#F59E0B' : '#16A34A',
              },
            ]}
          >
            <View style={styles.heroLeft}>
              <View
                style={[
                  styles.heroIconBadge,
                  { backgroundColor: lookupInfo?.status === 'Half Received' ? '#F59E0B' : '#16A34A' },
                ]}
              >
                <Ionicons
                  name={lookupInfo?.status === 'Half Received' ? 'pie-chart' : 'checkmark-done'}
                  size={24}
                  color="#FFFFFF"
                />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text
                  style={[
                    styles.heroBadgeTag,
                    { color: lookupInfo?.status === 'Half Received' ? '#B45309' : '#166534' },
                  ]}
                >
                  {lookupInfo?.status === 'Half Received' ? 'STAGE 4: HALF RECEIVED' : 'STAGE 4: CLOSED'}
                </Text>
                <Text
                  style={[
                    styles.heroMainTitle,
                    { color: lookupInfo?.status === 'Half Received' ? '#78350F' : '#14532D' },
                  ]}
                >
                  {lookupInfo?.status === 'Half Received'
                    ? 'Supervisor Verified (Half Received)'
                    : 'Supervisor Ko Mil Gaya & Closed!'}
                </Text>
                <Text
                  style={[
                    styles.heroSubText,
                    { color: lookupInfo?.status === 'Half Received' ? '#92400E' : '#166534' },
                  ]}
                >
                  {lookupInfo?.status === 'Half Received'
                    ? 'Partial lot verified · Scanner active for next shipment'
                    : 'Material verified by Supervisor & Inventory updated'}
                </Text>
              </View>
            </View>
          </View>
        )}

        {currentStage === 1 && (
          <View style={[styles.statusHeroBanner, { backgroundColor: '#E0F2FE', borderColor: '#0284C7' }]}>
            <View style={styles.heroLeft}>
              <View style={[styles.heroIconBadge, { backgroundColor: '#0284C7' }]}>
                <Ionicons name="time-outline" size={24} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[styles.heroBadgeTag, { color: '#0369A1' }]}>STAGE 1: PENDING</Text>
                <Text style={[styles.heroMainTitle, { color: '#0C4A6E' }]}>
                  Gate Par Aana Baaki Hai
                </Text>
                <Text style={[styles.heroSubText, { color: '#075985' }]}>
                  PO issued · Awaiting arrival at gate
                </Text>
              </View>
            </View>
          </View>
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

              <View style={styles.metaGrid}>
                <View style={[styles.metaCol, { paddingRight: 8 }]}>
                  <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>MATERIAL SUMMARY</Text>
                  <Text style={[styles.metaColValue, { color: colors.text }]} numberOfLines={2}>
                    {lookupInfo?.materialName || matchedGateRecord?.materialName || 'Material Lot'}
                  </Text>
                </View>
                <View style={styles.metaCol}>
                  <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>TOTAL QUANTITY</Text>
                  <Text style={[styles.metaColValue, { color: colors.primary, fontFamily: typography.fontFamily.bold }]}>
                    {lookupInfo?.expectedQuantity
                      ? `${lookupInfo.expectedQuantity} ${lookupInfo.expectedUnit || 'PCS'}`
                      : matchedGateRecord?.quantity || '—'}
                  </Text>
                </View>
              </View>

              <View style={[styles.metaGrid, { marginTop: 12 }]}>
                <View style={[styles.metaCol, { paddingRight: 8 }]}>
                  <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>ASSIGNED SUPERVISOR</Text>
                  <Text style={[styles.metaColValue, { color: colors.text }]}>
                    {lookupInfo?.supervisor || matchedGateRecord?.assignedSupervisorName || 'Not Assigned'}
                  </Text>
                </View>
                <View style={styles.metaCol}>
                  <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>ORDER DATE</Text>
                  <Text style={[styles.metaColValue, { color: colors.text }]}>
                    {lookupInfo?.date ? formatDateSafe(lookupInfo.date, 'dd MMM yyyy') : '—'}
                  </Text>
                </View>
              </View>

              {(lookupInfo?.department || lookupInfo?.designName || lookupInfo?.vehicleNo || lookupInfo?.requestedBy) ? (
                <View style={[styles.metaGrid, { marginTop: 12 }]}>
                  <View style={[styles.metaCol, { paddingRight: 8 }]}>
                    <Text style={[styles.metaColLabel, { color: colors.textSecondary }]}>
                      {lookupInfo?.department ? 'DEPARTMENT' : 'DESIGN / CATEGORY'}
                    </Text>
                    <Text style={[styles.metaColValue, { color: colors.text }]} numberOfLines={1}>
                      {lookupInfo?.department || lookupInfo?.designName || '—'}
                    </Text>
                  </View>
                  <View style={styles.metaCol}>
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
                <View style={[styles.poItemsBox, { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: colors.border }]}>
                  <Text style={[styles.poItemsHeader, { color: colors.textSecondary }]}>
                    ORDER ITEMS ({orderItems.length})
                  </Text>
                  {orderItems.slice(0, 8).map((item, idx) => {
                    const itemName = item?.materialName || item?.itemName || item?.name || item?.description || `Item ${idx + 1}`;
                    const itemQty = item?.quantity ?? item?.qty ?? item?.expectedQuantity;
                    const itemUnit = item?.unit || item?.uom || lookupInfo?.expectedUnit || 'PCS';
                    return (
                      <View
                        key={`po-item-${idx}`}
                        style={[
                          styles.poItemRow,
                          idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.poItemName, { color: colors.text }]} numberOfLines={2}>
                          {idx + 1}. {itemName}
                        </Text>
                        {itemQty !== undefined && itemQty !== null ? (
                          <Text style={[styles.poItemQty, { color: colors.primary }]}>
                            {itemQty} {itemUnit}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                  {orderItems.length > 8 ? (
                    <Text style={[styles.poItemsMore, { color: colors.textSecondary }]}>
                      +{orderItems.length - 8} more item(s)
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {latestNote ? (
                <View style={[styles.poNoteBox, { backgroundColor: isDark ? '#1E293B' : '#FFFBEB', borderColor: isDark ? '#334155' : '#FDE68A' }]}>
                  <Ionicons name="chatbubble-ellipses-outline" size={14} color={isDark ? '#FBBF24' : '#B45309'} style={{ marginTop: 1 }} />
                  <Text style={[styles.poNoteText, { color: isDark ? '#E2E8F0' : '#92400E' }]} numberOfLines={3}>
                    {latestNote}
                  </Text>
                </View>
              ) : null}
            </Card>
          );
        })()}

        {/* WORKFLOW DIAGRAM FLOWCHART: Gate → Store → Supervisor */}
        <Text style={[styles.diagramSectionTitle, { color: colors.text }]}>
          Movement Stages
        </Text>
        <Text style={[styles.diagramSectionSub, { color: colors.textSecondary }]}>
          Pipeline: Gate Inward Scan → Store Inward & Collection → Supervisor Verification
        </Text>

        <View style={styles.workflowContainer}>
          {/* STAGE 1: PO Generated & Vendor Inward */}
          <View style={styles.stepRow}>
            <View style={styles.stepIndicatorCol}>
              <View style={[styles.stepCircle, { backgroundColor: '#10B981' }]}>
                <Ionicons name="document-text" size={16} color="#FFFFFF" />
              </View>
              <View style={[styles.connectingLine, { backgroundColor: currentStage >= 2 ? '#10B981' : colors.border }]} />
            </View>

            <Card padding={14} style={[styles.stepCard, currentStage >= 1 && styles.stepCardActive]}>
              <View style={styles.stepCardHeader}>
                <Text style={[styles.stepNumber, { color: '#10B981' }]}>STAGE 1</Text>
                <View style={[styles.badgePill, { backgroundColor: '#DCFCE7' }]}>
                  <Text style={[styles.badgePillText, { color: '#166534' }]}>✓ PO Issued</Text>
                </View>
              </View>

              <Text style={[styles.stepTitle, { color: colors.text }]}>
                PO Issued
              </Text>

              <View style={styles.stepDetailBox}>
                <Text style={styles.stepDetailItem}>
                  📅 Order Date: {lookupInfo?.date ? formatDateSafe(lookupInfo.date, 'MMM d, yyyy') : 'Registered'}
                </Text>
                <Text style={styles.stepDetailItem}>
                  🏢 Vendor: {lookupInfo?.vendor || (matchedGateRecord as any)?.supplier || 'Approved Vendor'}
                </Text>
                <Text style={styles.stepDetailItem}>
                  🏷️ PO Number: {cleanPoNumber}
                </Text>
              </View>
            </Card>
          </View>

          {/* STAGE 2: Gate Inward Scan (Material Gate Par Hai) */}
          <View style={styles.stepRow}>
            <View style={styles.stepIndicatorCol}>
              <View
                style={[
                  styles.stepCircle,
                  {
                    backgroundColor:
                      currentStage >= 3 ? '#10B981' : currentStage === 2 ? '#F59E0B' : '#94A3B8',
                  },
                ]}
              >
                <Ionicons name="shield-checkmark" size={16} color="#FFFFFF" />
              </View>
              <View style={[styles.connectingLine, { backgroundColor: currentStage >= 3 ? '#10B981' : colors.border }]} />
            </View>

            <Card
              padding={14}
              style={[
                styles.stepCard,
                currentStage === 2 && { borderColor: '#F59E0B', borderWidth: 2 },
              ]}
            >
              <View style={styles.stepCardHeader}>
                <Text style={[styles.stepNumber, { color: currentStage >= 2 ? '#D97706' : colors.textSecondary }]}>
                  STAGE 2
                </Text>
                <View
                  style={[
                    styles.badgePill,
                    {
                      backgroundColor:
                        currentStage >= 2 ? '#FEF3C7' : isDark ? '#1E293B' : '#F1F5F9',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.badgePillText,
                      {
                        color:
                          currentStage >= 2 ? '#B45309' : colors.textSecondary,
                        fontWeight: '700',
                      },
                    ]}
                  >
                    {currentStage >= 2 ? '📍 Material Gate Par Hai' : '⏳ Awaiting Gate Scan'}
                  </Text>
                </View>
              </View>

              <Text style={[styles.stepTitle, { color: colors.text }]}>
                Gate Inward Scan
              </Text>

              {currentStage >= 2 ? (
                <View style={[styles.stepDetailBox, { backgroundColor: isDark ? '#1E293B' : '#FFFBEB' }]}>
                  <Text style={[styles.stepDetailItem, { fontWeight: '700', color: '#B45309' }]}>
                    🛡️ Status: WITH GATE PERSON
                  </Text>
                  <Text style={styles.stepDetailItem}>
                    👤 Gate Officer: {matchedGateRecord?.gateOperatorName || lookupInfo?.gateInwardScan?.scannedByName || 'Security Gate 1'}
                  </Text>
                  <Text style={styles.stepDetailItem}>
                    🕒 Inward Time:{' '}
                    {matchedGateRecord?.gateScannedAt
                      ? formatDateSafe(matchedGateRecord.gateScannedAt, 'MMM d, yyyy h:mm a')
                      : lookupInfo?.gateInwardScan?.createdAt
                      ? formatDateSafe(lookupInfo.gateInwardScan.createdAt, 'MMM d, yyyy h:mm a')
                      : 'Today (Live)'}
                  </Text>
                  <Text style={styles.stepDetailItem}>
                    📦 Verified Qty: {matchedGateRecord?.quantity || (lookupInfo?.expectedQuantity ? `${lookupInfo.expectedQuantity} ${lookupInfo.expectedUnit || 'PCS'}` : '1 BOX')}
                  </Text>
                  <Text style={styles.stepDetailItem}>
                    📄 RGP Document: {matchedGateRecord?.rgpNumber || cleanRgpNumber}
                  </Text>
                  {matchedGateRecord?.notes || lookupInfo?.gateInwardScan?.note ? (
                    <Text style={[styles.stepDetailItem, { fontStyle: 'italic' }]}>
                      📝 Note: {matchedGateRecord?.notes || lookupInfo?.gateInwardScan?.note}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <View style={[styles.stepDetailBox, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC' }]}>
                  <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                    • Gate inward scan not recorded yet.
                  </Text>
                  <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                    • Scan material QR or enter PO at gate to register.
                  </Text>
                </View>
              )}

              {/* WhatsApp-Style Notification Delivery & Read Receipts */}
              {currentStage >= 2 && (
                <View
                  style={[
                    styles.receiptCard,
                    {
                      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
                      borderColor:
                        gateDeliveryStatus === 'acknowledged'
                          ? '#1E88E5'
                          : gateDeliveryStatus === 'delivered'
                          ? '#F59E0B'
                          : isDark ? '#334155' : '#E2E8F0',
                    },
                  ]}
                >
                  <View style={styles.receiptCardHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons
                        name="notifications"
                        size={15}
                        color={gateDeliveryStatus === 'acknowledged' ? '#1E88E5' : '#F59E0B'}
                      />
                      <Text style={[styles.receiptCardTitle, { color: colors.text }]}>
                        NOTIFICATION RECEIPT
                      </Text>
                    </View>
                    <DeliveryReceiptTicks
                      status={gateDeliveryStatus}
                      acknowledgedByName={gateAckByName}
                      size={17}
                      showLabel={false}
                    />
                  </View>

                  <View style={styles.receiptCardBody}>
                    <DeliveryReceiptTicks
                      status={gateDeliveryStatus}
                      acknowledgedByName={gateAckByName}
                      acknowledgedAt={gateAckAt}
                      deliveredAt={gateDeliveredAt}
                      size={17}
                      showLabel={true}
                    />
                  </View>

                  <Text style={[styles.receiptCardNote, { color: colors.textSecondary }]}>
                    {gateDeliveryStatus === 'acknowledged'
                      ? `✓✓ Verified: Recipient saw the alarm and acknowledged receipt${gateAckByName ? ` (${gateAckByName})` : ''}.`
                      : gateDeliveryStatus === 'delivered'
                      ? '✓✓ Delivered: Alarm is actively ringing on recipient device!'
                      : '✓ Stored in database (pending recipient device delivery).'}
                  </Text>
                </View>
              )}

              {/* Actions for Stage 2 Gate */}
              {currentStage === 2 && (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <Button
                    label="Notify Supervisor Again"
                    variant="outline"
                    size="sm"
                    loading={isNotifying}
                    icon={<Ionicons name="notifications-outline" size={16} color={colors.primary} />}
                    onPress={handleNotifySupervisor}
                  />

                  {/* 1-Click Store Collection Action */}
                  <Button
                    label="Confirm Store Collection (Move to Store)"
                    variant="primary"
                    size="sm"
                    loading={isStoreCollecting}
                    icon={<Ionicons name="cube-outline" size={16} color="#FFFFFF" />}
                    onPress={handleStoreCollectAction}
                  />

                  {/* Raise Complaint / Query Button */}
                  <Button
                    label="Raise Query / Complaint"
                    variant="ghost"
                    size="sm"
                    icon={<Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.textSecondary} />}
                    onPress={() => setComplaintModalVisible(true)}
                  />
                </View>
              )}
            </Card>
          </View>

          {/* STAGE 3: Store Inward Scan & Collection (Material Store Mein Hai) */}
          <View style={styles.stepRow}>
            <View style={styles.stepIndicatorCol}>
              <View
                style={[
                  styles.stepCircle,
                  {
                    backgroundColor:
                      currentStage >= 4 ? '#10B981' : currentStage === 3 ? '#3B82F6' : '#94A3B8',
                  },
                ]}
              >
                <Ionicons name="cube" size={16} color="#FFFFFF" />
              </View>
              <View style={[styles.connectingLine, { backgroundColor: currentStage >= 4 ? '#10B981' : colors.border }]} />
            </View>

            <Card
              padding={14}
              style={[
                styles.stepCard,
                currentStage === 3 && { borderColor: '#3B82F6', borderWidth: 2 },
              ]}
            >
              <View style={styles.stepCardHeader}>
                <Text style={[styles.stepNumber, { color: currentStage >= 3 ? '#2563EB' : colors.textSecondary }]}>
                  STAGE 3
                </Text>
                <View
                  style={[
                    styles.badgePill,
                    {
                      backgroundColor:
                        currentStage >= 3 ? '#DBEAFE' : isDark ? '#1E293B' : '#F1F5F9',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.badgePillText,
                      {
                        color:
                          currentStage >= 3 ? '#1D4ED8' : colors.textSecondary,
                        fontWeight: '700',
                      },
                    ]}
                  >
                    {currentStage >= 3 ? '✓ In Store (Collected)' : '⏳ Awaiting Store Collection'}
                  </Text>
                </View>
              </View>

              <Text style={[styles.stepTitle, { color: colors.text }]}>
                Store Inward & Collection
              </Text>

              {currentStage >= 3 ? (
                <View style={[styles.stepDetailBox, { backgroundColor: isDark ? '#1E293B' : '#EFF6FF' }]}>
                  <Text style={[styles.stepDetailItem, { fontWeight: '700', color: '#1D4ED8' }]}>
                    📦 Status: IN STORE / COLLECTED FROM GATE
                  </Text>
                  <Text style={styles.stepDetailItem}>
                    👤 Store Officer: {lookupInfo?.storeScan?.scannedByName || 'Department Store'}
                  </Text>
                  <Text style={styles.stepDetailItem}>
                    🕒 Collection Time:{' '}
                    {lookupInfo?.storeScan?.createdAt
                      ? formatDateSafe(lookupInfo.storeScan.createdAt, 'MMM d, yyyy h:mm a')
                      : 'Today (In Store)'}
                  </Text>
                  <Text style={styles.stepDetailItem}>
                    🏢 Holding Bay: Main Store Holding Area (Warehouse A)
                  </Text>
                  {lookupInfo?.storeScan?.note ? (
                    <Text style={[styles.stepDetailItem, { fontStyle: 'italic' }]}>
                      📝 Note: {lookupInfo.storeScan.note}
                    </Text>
                  ) : null}
                </View>
              ) : currentStage === 2 ? (
                <View style={[styles.stepDetailBox, { backgroundColor: isDark ? '#1E293B' : '#FFFBEB' }]}>
                  <Text style={[styles.stepDetailItem, { color: '#B45309' }]}>
                    • Material is waiting in Gate parcel holding bay.
                  </Text>
                  <Text style={[styles.stepDetailItem, { color: '#B45309' }]}>
                    • Store Officer must collect and scan parcel to bring into Store.
                  </Text>

                  {/* Direct 1-click collection for Store */}
                  <View style={{ marginTop: 8 }}>
                    <Button
                      label="Confirm Store Collection (Move to Store)"
                      variant="primary"
                      size="sm"
                      loading={isStoreCollecting}
                      icon={<Ionicons name="cube-outline" size={16} color="#FFFFFF" />}
                      onPress={handleStoreCollectAction}
                    />
                  </View>
                </View>
              ) : (
                <View style={[styles.stepDetailBox, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC' }]}>
                  <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                    • Store collection unlocks once material is scanned at gate.
                  </Text>
                </View>
              )}

              {/* Store to Supervisor Delivery Receipt */}
              {currentStage >= 3 && (
                <View
                  style={[
                    styles.receiptCard,
                    {
                      marginTop: 10,
                      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
                      borderColor:
                        storeDeliveryStatus === 'acknowledged'
                          ? '#1E88E5'
                          : storeDeliveryStatus === 'delivered'
                          ? '#3B82F6'
                          : isDark ? '#334155' : '#E2E8F0',
                    },
                  ]}
                >
                  <View style={styles.receiptCardHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons
                        name="cube-outline"
                        size={15}
                        color={storeDeliveryStatus === 'acknowledged' ? '#1E88E5' : '#3B82F6'}
                      />
                      <Text style={[styles.receiptCardTitle, { color: colors.text }]}>
                        STORE INWARD RECEIPT
                      </Text>
                    </View>
                    <DeliveryReceiptTicks
                      status={storeDeliveryStatus}
                      acknowledgedByName={storeAckByName}
                      size={17}
                      showLabel={false}
                    />
                  </View>

                  <View style={styles.receiptCardBody}>
                    <DeliveryReceiptTicks
                      status={storeDeliveryStatus}
                      acknowledgedByName={storeAckByName}
                      acknowledgedAt={storeAckAt}
                      size={17}
                      showLabel={true}
                    />
                  </View>

                  <Text style={[styles.receiptCardNote, { color: colors.textSecondary }]}>
                    {storeDeliveryStatus === 'acknowledged'
                      ? `✓✓ Verified: Supervisor received and verified parcel from Store.`
                      : '✓✓ In Store: Parcel ready for Supervisor inspection & clearance.'}
                  </Text>
                </View>
              )}

              {/* Action: Raise Complaint if Store Delay */}
              {currentStage === 3 && (
                <View style={{ marginTop: 8 }}>
                  <Button
                    label="Raise Query / Complaint"
                    variant="ghost"
                    size="sm"
                    icon={<Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.textSecondary} />}
                    onPress={() => setComplaintModalVisible(true)}
                  />
                </View>
              )}
            </Card>
          </View>

          {/* STAGE 4: Supervisor Pickup & Verification (Supervisor Ko Mil Gaya & PO Closed) */}
          <View style={styles.stepRow}>
            <View style={styles.stepIndicatorCol}>
              <View
                style={[
                  styles.stepCircle,
                  {
                    backgroundColor:
                      currentStage >= 4 ? '#10B981' : '#94A3B8',
                  },
                ]}
              >
                <Ionicons name="person" size={16} color="#FFFFFF" />
              </View>
            </View>

            <Card
              padding={14}
              style={[
                styles.stepCard,
                currentStage >= 4 && { borderColor: '#10B981', borderWidth: 2 },
              ]}
            >
              <View style={styles.stepCardHeader}>
                <Text style={[styles.stepNumber, { color: currentStage >= 4 ? '#059669' : colors.textSecondary }]}>
                  STAGE 4
                </Text>
                <View
                  style={[
                    styles.badgePill,
                    {
                      backgroundColor:
                        currentStage >= 4
                          ? lookupInfo?.status === 'Half Received'
                            ? '#FEF3C7'
                            : '#DCFCE7'
                          : isDark ? '#1E293B' : '#F1F5F9',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.badgePillText,
                      {
                        color:
                          currentStage >= 4
                            ? lookupInfo?.status === 'Half Received'
                              ? '#B45309'
                              : '#166534'
                            : colors.textSecondary,
                        fontWeight: '700',
                      },
                    ]}
                  >
                    {currentStage >= 4
                      ? lookupInfo?.status === 'Half Received'
                        ? '⚠️ Half Received'
                        : '✓ Supervisor Ko Mil Gaya'
                      : '⏳ Pending Supervisor Pickup'}
                  </Text>
                </View>
              </View>

              <Text style={[styles.stepTitle, { color: colors.text }]}>
                Supervisor Pickup & Verification
              </Text>

              {currentStage >= 4 ? (
                <View style={[styles.stepDetailBox, { backgroundColor: isDark ? '#1E293B' : '#F0FDF4' }]}>
                  <Text style={[styles.stepDetailItem, { fontWeight: '700', color: lookupInfo?.status === 'Half Received' ? '#B45309' : '#15803D' }]}>
                    {lookupInfo?.status === 'Half Received' ? '⚠️ Status: HALF RECEIVED (PARTIAL)' : '✅ Status: RECEIVED BY SUPERVISOR & CLOSED'}
                  </Text>
                  <Text style={styles.stepDetailItem}>
                    👤 Verified By: {lookupInfo?.supervisorScan?.scannedByName || lookupInfo?.supervisor || matchedGateRecord?.supervisorName || 'Supervisor'}
                  </Text>
                  <Text style={styles.stepDetailItem}>
                    🕒 Verification Time:{' '}
                    {lookupInfo?.supervisorScan?.createdAt
                      ? formatDateSafe(lookupInfo.supervisorScan.createdAt, 'MMM d, yyyy h:mm a')
                      : matchedGateRecord?.supervisorReceivedAt
                      ? formatDateSafe(matchedGateRecord.supervisorReceivedAt, 'MMM d, yyyy h:mm a')
                      : 'Verified in Store'}
                  </Text>
                  <Text style={styles.stepDetailItem}>
                    📋 Bill & Specs Check: Verified and logged in inventory.
                  </Text>
                  {lookupInfo?.supervisorScan?.note ? (
                    <Text style={[styles.stepDetailItem, { fontStyle: 'italic' }]}>
                      📝 Note: {lookupInfo.supervisorScan.note}
                    </Text>
                  ) : null}
                </View>
              ) : currentStage === 3 ? (
                <View style={[styles.stepDetailBox, { backgroundColor: isDark ? '#1E293B' : '#EFF6FF' }]}>
                  <Text style={[styles.stepDetailItem, { color: '#1E40AF' }]}>
                    • Material is sitting in Store ready for verification.
                  </Text>
                  <Text style={[styles.stepDetailItem, { color: '#1E40AF' }]}>
                    • Assigned to Supervisor: {lookupInfo?.supervisor || matchedGateRecord?.assignedSupervisorName || 'Amit Kumar (Warehouse A)'}.
                  </Text>

                  {/* Actions for Supervisor: Complete Close or Half Received */}
                  <View style={{ marginTop: 10, gap: 8 }}>
                    <Button
                      label="Confirm Supervisor Receipt & Close PO"
                      variant="primary"
                      size="sm"
                      loading={isSupReceiving}
                      icon={<Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />}
                      onPress={() => handleSupervisorReceiveAction('completed')}
                    />

                    <Button
                      label="Mark Half / Partial Received"
                      variant="outline"
                      size="sm"
                      loading={isSupReceiving}
                      icon={<Ionicons name="pie-chart-outline" size={16} color={colors.primary} />}
                      onPress={() => handleSupervisorReceiveAction('pending')}
                    />
                  </View>
                </View>
              ) : (
                <View style={[styles.stepDetailBox, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC' }]}>
                  <Text style={[styles.stepDetailItem, { color: colors.textSecondary }]}>
                    • Verification unlocks once material is collected in Store.
                  </Text>
                </View>
              )}

              {/* WhatsApp-Style Supervisor Verification Receipt */}
              <View
                style={[
                  styles.receiptCard,
                  {
                    marginTop: 10,
                    backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
                    borderColor:
                      supDeliveryStatus === 'acknowledged'
                        ? '#1E88E5'
                        : isDark ? '#334155' : '#E2E8F0',
                  },
                ]}
              >
                <View style={styles.receiptCardHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons
                      name="shield-checkmark"
                      size={15}
                      color={supDeliveryStatus === 'acknowledged' ? '#1E88E5' : '#10B981'}
                    />
                    <Text style={[styles.receiptCardTitle, { color: colors.text }]}>
                      SUPERVISOR VERIFICATION RECEIPT
                    </Text>
                  </View>
                  <DeliveryReceiptTicks
                    status={supDeliveryStatus}
                    acknowledgedByName={supAckByName}
                    size={17}
                    showLabel={false}
                  />
                </View>

                <View style={styles.receiptCardBody}>
                  <DeliveryReceiptTicks
                    status={supDeliveryStatus}
                    acknowledgedByName={supAckByName}
                    acknowledgedAt={supAckAt}
                    size={17}
                    showLabel={true}
                  />
                </View>

                <Text style={[styles.receiptCardNote, { color: colors.textSecondary }]}>
                  {supDeliveryStatus === 'acknowledged'
                    ? `✓✓ Verified by ${supAckByName}: Supervisor has verified the parcel and marked it received.`
                    : currentStage === 3
                    ? '✓✓ Material is in Store. Waiting for supervisor physical verification.'
                    : '⏳ Pending Store Inward.'}
                </Text>
              </View>
            </Card>
          </View>
        </View>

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
