import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { RootStackParamList } from '../../navigation/types';
import { useAppTheme } from '../../theme';
import { Button } from '../../components/Button';
import { TextField } from '../../components/TextField';
import { StatusChip } from '../../components/StatusChip';
import { extractPoOrLotFromScan } from '../../utils/formatters';
import { materialsApi, posApi, rgpsApi } from '../../api/endpoints';
import { PoSearchMatch, RgpSearchMatch } from '../../api/types';
import { useToast } from '../../components/Toast';
import { BackButton } from '../../components/BackButton';
import { Scan3DLoader } from '../../components/Scan3DLoader';
import { ScanStatusModal, ScanStatusDialogData } from '../../components/ScanStatusModal';

import { useAuthStore } from '../../store/authStore';
import { useTrackingStore } from '../../store/trackingStore';

const { width } = Dimensions.get('window');
const SCAN_FRAME_SIZE = width * 0.72;

export const ScannerScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, typography, borderRadius } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { showToast } = useToast();
  const user = useAuthStore((s) => s.user);
  const validateGateScan = useTrackingStore((s) => s.validateGateScan);
  const notifySupervisorDuplicateScan = useTrackingStore((s) => s.notifySupervisorDuplicateScan);
  const validateSupervisorScan = useTrackingStore((s) => s.validateSupervisorScan);
  const canSupervisorScan = useTrackingStore((s) => s.canSupervisorScan);

  const [permission, requestPermission] = useCameraPermissions();
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [isRefreshingSheets, setIsRefreshingSheets] = useState(false);
  const queryClient = useQueryClient();
  const [hasScanned, setHasScanned] = useState(false);
  const [isVerifyingScan, setIsVerifyingScan] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState<string | null>(null);
  const [scanStatusDialog, setScanStatusDialog] = useState<ScanStatusDialogData | null>(null);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      setHasScanned(false);
    });
    return unsubscribe;
  }, [navigation]);

  // Manual input modal state
  const [manualModalVisible, setManualModalVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<'po' | 'rgp'>('po');
  const [manualLotInput, setManualLotInput] = useState('');
  const [manualPoInput, setManualPoInput] = useState('');
  const [poMatches, setPoMatches] = useState<PoSearchMatch[]>([]);
  const [isSearchingPo, setIsSearchingPo] = useState(false);
  const [rgpMatches, setRgpMatches] = useState<RgpSearchMatch[]>([]);
  const [isSearchingRgp, setIsSearchingRgp] = useState(false);

  // Fast In-Memory Client Caches for Instant Keystroke Feedback
  const poCacheRef = useRef<Map<string, PoSearchMatch[]>>(new Map());
  const rgpCacheRef = useRef<Map<string, RgpSearchMatch[]>>(new Map());

  // Live and Old POs debounce search (supports last 4 digits matching)
  useEffect(() => {
    if (activeTab !== 'po' || !manualModalVisible) {
      setPoMatches([]);
      return;
    }
    const trimmed = manualPoInput.trim();
    if (trimmed.length < 2) {
      setPoMatches([]);
      return;
    }

    // Instant Cache Hit (< 0.1ms)
    if (poCacheRef.current.has(trimmed)) {
      setPoMatches(poCacheRef.current.get(trimmed)!);
    }

    let isCurrent = true;
    const timer = setTimeout(async () => {
      try {
        setIsSearchingPo(true);
        const res = await posApi.search(trimmed);
        if (isCurrent && res?.matches) {
          poCacheRef.current.set(trimmed, res.matches);
          setPoMatches(res.matches);
        }
      } catch {
        // non-blocking
      } finally {
        if (isCurrent) setIsSearchingPo(false);
      }
    }, 220);

    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [manualPoInput, activeTab, manualModalVisible]);

  // Live and Old RGPs debounce search (supports last 4 digits matching, vendor, purpose)
  useEffect(() => {
    if (activeTab !== 'rgp' || !manualModalVisible) {
      setRgpMatches([]);
      return;
    }
    const trimmed = manualLotInput.trim();
    if (trimmed.length < 2) {
      setRgpMatches([]);
      return;
    }

    // Instant Cache Hit (< 0.1ms)
    if (rgpCacheRef.current.has(trimmed)) {
      setRgpMatches(rgpCacheRef.current.get(trimmed)!);
    }

    let isCurrent = true;
    const timer = setTimeout(async () => {
      try {
        setIsSearchingRgp(true);
        const res = await rgpsApi.search(trimmed);
        if (isCurrent && res?.matches) {
          rgpCacheRef.current.set(trimmed, res.matches);
          setRgpMatches(res.matches);
        }
      } catch {
        // non-blocking
      } finally {
        if (isCurrent) setIsSearchingRgp(false);
      }
    }, 220);

    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [manualLotInput, activeTab, manualModalVisible]);

  // Moving scan line animation
  const scanLineAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineAnim, {
          toValue: SCAN_FRAME_SIZE - 4,
          duration: 1800,
          useNativeDriver: true,
        }),
        Animated.timing(scanLineAnim, {
          toValue: 0,
          duration: 1800,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();

    return () => loop.stop();
  }, [scanLineAnim]);

  const handleRefreshSheets = async (retryCode?: string) => {
    if (isRefreshingSheets) return;
    setIsRefreshingSheets(true);
    try {
      showToast({ message: 'Syncing Google Sheets to database...', type: 'info' });
      const res = await materialsApi.refreshSheets();
      poCacheRef.current.clear();
      rgpCacheRef.current.clear();
      queryClient.invalidateQueries({ queryKey: ['pos'] });
      queryClient.invalidateQueries({ queryKey: ['rgps'] });
      queryClient.invalidateQueries({ queryKey: ['tracking-summary'] });
      const s = res?.synced;
      showToast({
        message: s
          ? `Sheet Updated! RGP: ${s.old_rgp}, PO: ${s.old_purchase_orders}, Dori: ${s.old_doori}, Zip: ${s.old_zip}`
          : 'Google Sheets synced to database!',
        type: 'success',
      });
      if (retryCode) {
        setHasScanned(false);
        await verifyAndProceedToScan(retryCode);
      }
    } catch (e: any) {
      showToast({
        message: e?.response?.data?.error || e?.message || 'Failed to sync Google Sheets',
        type: 'error',
      });
    } finally {
      setIsRefreshingSheets(false);
    }
  };

  // Gate Workflow Check (Per Flowchart: Material exists in system? -> Already scanned at gate?)
  const checkGateScan = (query: string, serverExists = false): boolean => {
    const cleanQuery = extractPoOrLotFromScan(query);
    if (user?.role === 'gate') {
      const result = validateGateScan(cleanQuery);
      if (!result.materialExists && !serverExists) {
        Alert.alert(
          result.title || 'Material Not Found',
          result.message || 'Material does not exist in the system. Please verify the PO / Lot number.',
          [
            {
              text: 'Refresh Sheet',
              onPress: () => {
                handleRefreshSheets(cleanQuery);
              },
            },
            { text: 'OK', style: 'cancel' },
          ]
        );
        return false;
      }

      if (result.alreadyScanned) {
        Alert.alert(
          result.title || 'ALREADY SCANNED',
          `${result.message}\n\nA duplicate scan alert has been sent to the supervisor.`,
          [
            {
              text: 'OK',
              onPress: () => {
                notifySupervisorDuplicateScan(cleanQuery, user?.name || 'Gate Officer');
              },
            },
          ]
        );
        notifySupervisorDuplicateScan(cleanQuery, user?.name || 'Gate Officer');
        return false;
      }
    }
    return true;
  };

  // Supervisor Workflow Check (Per Flowchart: Gate Scan Exists? -> Already received? -> RGP/PO/Lot match?)
  const checkSupervisorScan = (query: string): boolean => {
    const cleanQuery = extractPoOrLotFromScan(query);
    if (user?.role === 'supervisor') {
      const result = validateSupervisorScan(cleanQuery);
      if (!result.canReceive) {
        Alert.alert(
          result.title || 'Scan Blocked',
          result.message || 'Inspection cannot proceed.',
          [
            { text: 'Understood', style: 'cancel' },
            {
              text: 'Query Box',
              onPress: () => {
                navigation.goBack();
              },
            },
          ]
        );
        return false;
      }
    }
    return true;
  };

  /**
   * Universal Scan Verifier:
   * Rule 1: If material was already FULL RECEIVED / COMPLETED -> Show "ALREADY RECEIVED & SCANNED" alert and block duplicate scan!
   * Rule 2: If material was PARTIAL (Half Received / Pending) -> Scanner IS WORKING to record remaining shipment!
   */
  const verifyAndProceedToScan = async (cleanCode: string) => {
    if (isVerifyingScan || hasScanned) return;
    setVerifyingCode(cleanCode);
    setIsVerifyingScan(true);

    // Immediate tactile feedback so Gate officer knows barcode was captured
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}

    try {
      // 1. Use cached lookup if available (<1ms), otherwise fetch with 6s fast cap
      let lookupResult: any = queryClient.getQueryData(['material-lookup', cleanCode]) || null;
      if (!lookupResult) {
        try {
          lookupResult = await Promise.race([
            materialsApi.lookup(cleanCode),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
          ]);
          if (lookupResult) {
            queryClient.setQueryData(['material-lookup', cleanCode], lookupResult);
          }
        } catch {
          // Fallback gracefully
        }
      }

      // Check Rule 1: FULL MATERIAL ALREADY RECEIVED / CLOSED
      const isAlreadyComplete =
        lookupResult?.exists &&
        (lookupResult.currentStage === 'CLOSED' ||
          lookupResult.isFullyReceived ||
          lookupResult.status === 'Closed' ||
          lookupResult.status === 'completed' ||
          (lookupResult.supervisorScan &&
            (lookupResult.supervisorScan.status === 'completed' ||
              (lookupResult.supervisorScan.note && lookupResult.supervisorScan.note.includes('FINAL')))));

      if (isAlreadyComplete && lookupResult) {
        const inspector =
          lookupResult.closedBy ||
          lookupResult.supervisorScan?.scannedByName ||
          lookupResult.supervisor ||
          'Authorized Supervisor';
        const displayLot = lookupResult.poNumber || lookupResult.rgpNumber || cleanCode;

        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        } catch {}

        setScanStatusDialog({
          variant: 'already_completed',
          title: 'Already Received & Closed',
          docNumber: displayLot,
          materialName: lookupResult.materialName || null,
          personLabel: 'Verified By',
          personName: inspector,
          statusLabel: 'Full Received & Closed',
          message: 'This order has already been completely received and verified. No further scans are needed.',
        });
        setIsVerifyingScan(false);
        return;
      }

      // Check Rule 2: Gate Security check for uncollected parcel already at Gate
      if (user?.role === 'gate' && lookupResult?.exists) {
        const lastScan = lookupResult.gateInwardScan;
        if (lastScan && lookupResult.currentStage === 'AT_GATE' && lastScan.status === 'completed') {
          try {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          } catch {}
          setScanStatusDialog({
            variant: 'gate_already_scanned',
            title: 'Already Scanned at Gate',
            docNumber: lookupResult.poNumber || lookupResult.rgpNumber || cleanCode,
            materialName: lookupResult.materialName || null,
            personLabel: 'Gate Scanned By',
            personName: lastScan.scannedByName || 'Gate Officer',
            statusLabel: 'At Gate · Awaiting Store',
            message: 'Gate inward scan is already complete. Awaiting Store collection before any further scans.',
          });
          setIsVerifyingScan(false);
          return;
        }
      }

      // Check Rule 3: PARTIAL DELIVERY (HALF RECEIVED / PENDING)
      // "if partial then now scanner is work"
      const isPartialDelivery =
        lookupResult?.exists &&
        (lookupResult.currentStage === 'PARTIAL_RECEIVED' ||
          lookupResult.isPartialReceived ||
          lookupResult.status === 'Half Received' ||
          (lookupResult.gateInwardScan && lookupResult.gateInwardScan.status === 'pending'));

      if (isPartialDelivery) {
        showToast({
          message: `Scanner Active: Receiving remaining shipment for ${cleanCode} (Previous: Half Received)`,
          type: 'info',
        });
      }

      // Local store guard checks
      if (!checkGateScan(cleanCode, Boolean(lookupResult?.exists)) || !checkSupervisorScan(cleanCode)) {
        setIsVerifyingScan(false);
        return;
      }

      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {}

      setHasScanned(true);
      setManualModalVisible(false);
      navigation.navigate('ConfirmScan', {
        lotNumber: cleanCode,
        prefetchedLookup: lookupResult || undefined,
      });
    } finally {
      setIsVerifyingScan(false);
      setVerifyingCode(null);
    }
  };

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (hasScanned || isVerifyingScan) return;
    const rawData = result.data?.trim();
    if (!rawData) return;

    const cleanCode = extractPoOrLotFromScan(rawData);
    verifyAndProceedToScan(cleanCode);
  };

  const handleManualSubmit = () => {
    let rawValue = activeTab === 'po' ? manualPoInput.trim() : manualLotInput.trim();
    if (!rawValue) {
      Alert.alert(
        'Required',
        activeTab === 'po'
          ? 'Please enter a valid PO number (e.g. 1021, 11021, or PO-11000).'
          : 'Please enter a valid RGP number (e.g. RGP-000003).'
      );
      return;
    }

    if (activeTab === 'po') {
      const cleanDigits = rawValue.replace(/[^0-9]/g, '');
      if (poMatches.length > 0) {
        const match = poMatches.find(m => m.poNumber.endsWith(cleanDigits));
        if (match) {
          rawValue = match.poNumber;
        } else {
          rawValue = poMatches[0].poNumber;
        }
      }
    } else if (activeTab === 'rgp') {
      const cleanDigits = rawValue.replace(/[^0-9]/g, '');
      if (rgpMatches.length > 0) {
        const match = rgpMatches.find(m => m.rgpNumber.endsWith(cleanDigits) || m.rgpNumber.includes(cleanDigits));
        if (match) {
          rawValue = match.rgpNumber;
        } else {
          rawValue = rgpMatches[0].rgpNumber;
        }
      }
    }

    setManualModalVisible(false);
    const cleanCode = extractPoOrLotFromScan(rawValue);
    verifyAndProceedToScan(cleanCode);
  };

  if (!permission) {
    return <View style={styles.darkBackground} />;
  }

  if (!permission.granted) {
    return (
      <View
        style={[
          styles.permissionContainer,
          {
            backgroundColor: colors.bg,
            paddingTop: insets.top + 20,
            paddingBottom: insets.bottom + 20,
          },
        ]}
      >
        <BackButton
          style={{
            position: 'absolute',
            top: Math.max(insets.top, 16) + 8,
            left: 16,
            zIndex: 10,
          }}
        />
        <View style={styles.permissionContent}>
          <View
            style={[
              styles.permissionIconWrapper,
              { backgroundColor: colors.primaryContainer },
            ]}
          >
            <Ionicons name="camera-outline" size={48} color={colors.primary} />
          </View>
          <Text
            style={[
              styles.permissionTitle,
              {
                color: colors.text,
                fontSize: typography.fontSize['2xl'],
                fontFamily: typography.fontFamily.bold,
              },
            ]}
          >
            Camera Access Required
          </Text>
          <Text
            style={[
              styles.permissionDescription,
              {
                color: colors.textSecondary,
                fontSize: typography.fontSize.base,
                fontFamily: typography.fontFamily.regular,
              },
            ]}
          >
            MaterialScan needs permission to use your camera to scan barcodes and
            QR codes on material lots.
          </Text>

          <Button
            label="Grant Permission"
            onPress={requestPermission}
            size="lg"
            style={styles.permissionButton}
          />

          <Button
            label="Enter PO or RGP Manually"
            onPress={() => {
              setActiveTab('po');
              setManualModalVisible(true);
            }}
            variant="outline"
            size="md"
            style={styles.manualFallbackBtn}
            icon={<Ionicons name="keypad-outline" size={18} color={colors.primary} />}
          />
        </View>

        {renderManualModal()}
      </View>
    );
  }

  function renderManualModal() {
    return (
      <Modal
        visible={manualModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setManualModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior="padding"
          style={[
            styles.modalOverlay,
            {
              paddingTop: Math.max(insets.top, 16),
            },
          ]}
        >
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderRadius: borderRadius.xl,
                maxHeight: '92%',
                paddingBottom: 16,
              },
            ]}
          >
            {/* Header */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text
                  style={[
                    styles.modalTitle,
                    {
                      color: colors.text,
                      fontSize: typography.fontSize.xl,
                      fontFamily: typography.fontFamily.bold,
                    },
                  ]}
                >
                  Lookup Material
                </Text>
                <Text
                  style={[
                    styles.modalSubtitle,
                    {
                      color: colors.textSecondary,
                      fontSize: typography.fontSize.xs,
                      fontFamily: typography.fontFamily.regular,
                    },
                  ]}
                >
                  Enter PO # or Returnable Gate Pass (RGP)
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable
                  onPress={() => handleRefreshSheets()}
                  disabled={isRefreshingSheets}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: isRefreshingSheets ? '#E2E8F0' : '#EFF6FF',
                    borderWidth: 1,
                    borderColor: '#BFDBFE',
                  }}
                >
                  {isRefreshingSheets ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Ionicons name="refresh" size={14} color={colors.primary} />
                  )}
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>
                    {isRefreshingSheets ? 'Syncing...' : 'Refresh Sheet'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setManualModalVisible(false)}
                  hitSlop={8}
                  style={styles.modalCloseBtn}
                >
                  <Ionicons name="close" size={22} color={colors.textSecondary} />
                </Pressable>
              </View>
            </View>

            {/* Segmented Mode Tabs */}
            <View style={[styles.tabBar, { backgroundColor: colors.surfaceSubtle }]}>
              <Pressable
                style={[styles.tabItem, activeTab === 'po' && [styles.tabItemActive, { backgroundColor: colors.surface }]]}
                onPress={() => setActiveTab('po')}
              >
                <Ionicons
                  name="document-text-outline"
                  size={15}
                  color={activeTab === 'po' ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.tabText,
                    {
                      color: activeTab === 'po' ? colors.primary : colors.textSecondary,
                      fontFamily: activeTab === 'po' ? typography.fontFamily.bold : typography.fontFamily.medium,
                    },
                  ]}
                >
                  Enter PO #
                </Text>
              </Pressable>

              <Pressable
                style={[styles.tabItem, activeTab === 'rgp' && [styles.tabItemActive, { backgroundColor: colors.surface }]]}
                onPress={() => setActiveTab('rgp')}
              >
                <Ionicons
                  name="repeat-outline"
                  size={15}
                  color={activeTab === 'rgp' ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.tabText,
                    {
                      color: activeTab === 'rgp' ? colors.primary : colors.textSecondary,
                      fontFamily: activeTab === 'rgp' ? typography.fontFamily.bold : typography.fontFamily.medium,
                    },
                  ]}
                >
                  Enter RGP #
                </Text>
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={styles.modalScroll}
            >
              {activeTab === 'po' ? (
                <View style={styles.tabContent}>
                  <TextField
                    label="Purchase Order (PO) Number"
                    placeholder="Enter PO # (e.g. 1021, 11028, PO-11000)"
                    value={manualPoInput}
                    onChangeText={setManualPoInput}
                    autoCapitalize="characters"
                    leftIcon={<Ionicons name="document-text-outline" size={18} color={colors.textSecondary} />}
                    helperText="Enter full PO or last 4 digits (e.g. 1021) to match live & old POs."
                  />

                  {/* Related & Matched Purchase Orders (Live & Old POs) */}
                  {poMatches.length > 0 && (
                    <View style={styles.relatedPoUpperBox}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <Ionicons name="sparkles" size={13} color="#2563EB" />
                          <Text style={styles.relatedPoUpperTitle}>
                            MATCHING PURCHASE ORDERS ({poMatches.length})
                          </Text>
                        </View>
                        <Text style={{ fontSize: 10, color: colors.textSecondary }}>Tap to select</Text>
                      </View>

                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
                        keyboardShouldPersistTaps="handled"
                      >
                        {poMatches.map((m) => (
                          <Pressable
                            key={`${m.source}-${m.poNumber}`}
                            style={[
                              styles.relatedPoChip,
                              m.source === 'old' ? styles.relatedPoChipOld : styles.relatedPoChipLive,
                            ]}
                            onPress={() => {
                              setManualPoInput(m.poNumber);
                              setManualModalVisible(false);
                              verifyAndProceedToScan(m.poNumber);
                            }}
                          >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                              <Ionicons
                                name={m.source === 'old' ? 'archive' : 'flash'}
                                size={12}
                                color={m.source === 'old' ? '#D97706' : '#2563EB'}
                              />
                              <Text style={[styles.relatedPoNumberText, { color: m.source === 'old' ? '#92400E' : '#1E40AF' }]}>
                                {m.poNumber}
                              </Text>
                              <View
                                style={[
                                  styles.sourceBadge,
                                  { backgroundColor: m.source === 'old' ? '#FEF3C7' : '#DBEAFE' },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.sourceBadgeText,
                                    { color: m.source === 'old' ? '#B45309' : '#1D4ED8' },
                                  ]}
                                >
                                  {m.source === 'old' ? 'OLD' : 'LIVE'}
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.relatedPoVendorText} numberOfLines={1}>
                              {m.vendor} • {m.quantity || 1} {m.unit || 'PCS'}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                  )}
                </View>
              ) : (
                <View style={styles.tabContent}>
                  <TextField
                    label="Returnable Gate Pass (RGP) Number"
                    placeholder="Enter RGP # (e.g. 1480, RGP/2026/1480, RGP-000003)"
                    value={manualLotInput}
                    onChangeText={setManualLotInput}
                    autoCapitalize="characters"
                    leftIcon={<Ionicons name="repeat-outline" size={18} color={colors.textSecondary} />}
                    helperText="Enter full RGP or last digits (e.g. 1480) to match live & old RGPs."
                  />

                  {/* Related & Matched RGPs (Live & Old RGPs) */}
                  {rgpMatches.length > 0 && (
                    <View style={styles.relatedPoUpperBox}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <Ionicons name="sparkles" size={13} color="#2563EB" />
                          <Text style={styles.relatedPoUpperTitle}>
                            MATCHING RETURNABLE GATE PASSES ({rgpMatches.length})
                          </Text>
                        </View>
                        <Text style={{ fontSize: 10, color: colors.textSecondary }}>Tap to select</Text>
                      </View>

                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
                        keyboardShouldPersistTaps="handled"
                      >
                        {rgpMatches.map((m) => (
                          <Pressable
                            key={`${m.source}-${m.rgpNumber}`}
                            style={[
                              styles.relatedPoChip,
                              m.source === 'old' ? styles.relatedPoChipOld : styles.relatedPoChipLive,
                            ]}
                            onPress={() => {
                              setManualLotInput(m.rgpNumber);
                              setManualModalVisible(false);
                              verifyAndProceedToScan(m.rgpNumber);
                            }}
                          >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                              <Ionicons
                                name={m.source === 'old' ? 'archive' : 'repeat'}
                                size={12}
                                color={m.source === 'old' ? '#D97706' : '#2563EB'}
                              />
                              <Text style={[styles.relatedPoNumberText, { color: m.source === 'old' ? '#92400E' : '#1E40AF' }]}>
                                {m.rgpNumber}
                              </Text>
                              <View
                                style={[
                                  styles.sourceBadge,
                                  { backgroundColor: m.source === 'old' ? '#FEF3C7' : '#DBEAFE' },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.sourceBadgeText,
                                    { color: m.source === 'old' ? '#B45309' : '#1D4ED8' },
                                  ]}
                                >
                                  {m.source === 'old' ? 'OLD' : 'LIVE'}
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.relatedPoVendorText} numberOfLines={1}>
                              {m.vendor} • {m.purpose} ({m.quantity || 1} {m.unit || 'PCS'})
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                  )}
                </View>
              )}
            </ScrollView>

            {/* Modal Bottom Buttons */}
            <View style={styles.modalButtonsRow}>
              <View style={styles.modalCol}>
                <Button
                  label="Cancel"
                  onPress={() => setManualModalVisible(false)}
                  variant="outline"
                  size="md"
                />
              </View>
              <View style={[styles.modalCol, styles.modalColGap]}>
                <Button
                  label="Fetch Details"
                  onPress={handleManualSubmit}
                  variant="primary"
                  size="md"
                  icon={<Ionicons name="search-outline" size={16} color="#FFFFFF" />}
                />
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torchEnabled}
        barcodeScannerSettings={{
          barcodeTypes: [
            'qr',
            'code128',
            'code39',
            'ean13',
            'ean8',
          ],
        }}
        onBarcodeScanned={hasScanned || isVerifyingScan ? undefined : handleBarcodeScanned}
      />

      {/* Dimmed Overlay Frame */}
      <View style={styles.overlay}>
        {/* Top bar controls */}
        <View
          style={[
            styles.topBar,
            { paddingTop: Math.max(insets.top, 16) },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close scanner"
            onPress={() => navigation.goBack()}
            style={styles.iconCircle}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>

          <View style={styles.topTitleBox}>
            <Text style={styles.topBarTitle}>Scanner</Text>
            <Text style={styles.topBarSubtitle}>Auto-fetch details</Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh Google Sheet data"
              onPress={() => handleRefreshSheets()}
              disabled={isRefreshingSheets}
              style={[
                styles.iconCircle,
                isRefreshingSheets && { backgroundColor: 'rgba(37, 99, 235, 0.8)' },
              ]}
            >
              {isRefreshingSheets ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="refresh" size={20} color="#FFFFFF" />
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={torchEnabled ? 'Turn flashlight off' : 'Turn flashlight on'}
              onPress={() => setTorchEnabled(!torchEnabled)}
              style={[
                styles.iconCircle,
              torchEnabled ? styles.torchActive : null,
            ]}
          >
            <Ionicons
              name={torchEnabled ? 'flash' : 'flash-outline'}
              size={22}
              color="#FFFFFF"
            />
          </Pressable>
          </View>
        </View>

        {/* Viewfinder Frame */}
        <View style={styles.viewfinderCenter}>
          <View style={[styles.frame, { width: SCAN_FRAME_SIZE, height: SCAN_FRAME_SIZE }]}>
            {/* Animated Scanning Line */}
            <Animated.View
              style={[
                styles.scanLine,
                {
                  transform: [{ translateY: scanLineAnim }],
                },
              ]}
            />

            {/* Corner Brackets */}
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
          </View>

          <Text style={styles.hintText}>Align QR code or Barcode inside frame</Text>
        </View>

        {/* Bottom Action Options */}
        <View
          style={[
            styles.bottomBar,
            { paddingBottom: Math.max(insets.bottom, 24) },
          ]}
        >
          <Pressable
            style={styles.workflowTrackerPill}
            onPress={() => {
              navigation.navigate('WorkflowTracker');
            }}
          >
            <Ionicons name="git-network-outline" size={16} color="#60A5FA" />
            <Text style={styles.workflowTrackerPillText}>
              📊 View PO / RGP Workflow Diagram
            </Text>
          </Pressable>

          <View style={styles.bottomButtonsRow}>
            <Button
              label="Enter PO #"
              onPress={() => {
                setActiveTab('po');
                setManualModalVisible(true);
              }}
              variant="outline"
              size="md"
              style={styles.bottomBtn}
              labelStyle={styles.bottomBtnText}
              icon={<Ionicons name="document-text-outline" size={18} color="#FFFFFF" />}
            />
            <Button
              label="Enter RGP #"
              onPress={() => {
                setActiveTab('rgp');
                setManualModalVisible(true);
              }}
              variant="primary"
              size="md"
              style={styles.bottomBtnPrimary}
              icon={<Ionicons name="repeat-outline" size={18} color="#FFFFFF" />}
            />
          </View>
        </View>
      </View>

      {renderManualModal()}
      <Scan3DLoader visible={isVerifyingScan} code={verifyingCode} />
      <ScanStatusModal
        data={scanStatusDialog}
        onClose={() => {
          setScanStatusDialog(null);
          setHasScanned(false);
        }}
        onViewTracker={(docNumber) => {
          setScanStatusDialog(null);
          setHasScanned(false);
          setManualModalVisible(false);
          navigation.navigate('WorkflowTracker', { poOrRgp: docNumber, fromAlarm: true });
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  darkBackground: {
    flex: 1,
    backgroundColor: '#000000',
  },
  permissionContainer: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  permissionContent: {
    alignItems: 'center',
    maxWidth: 360,
    alignSelf: 'center',
  },
  permissionIconWrapper: {
    width: 96,
    height: 96,
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  permissionTitle: {
    textAlign: 'center',
    marginBottom: 12,
  },
  permissionDescription: {
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 28,
  },
  permissionButton: {
    width: '100%',
    marginBottom: 12,
  },
  manualFallbackBtn: {
    width: '100%',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  topTitleBox: {
    alignItems: 'center',
  },
  topBarTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  topBarSubtitle: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 11,
    fontWeight: '500',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  torchActive: {
    backgroundColor: '#2F4BFF',
  },
  viewfinderCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: 'transparent',
  },
  scanLine: {
    height: 2.5,
    backgroundColor: '#2F4BFF',
    shadowColor: '#2F4BFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
    elevation: 4,
    width: '100%',
  },
  corner: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderColor: '#2F4BFF',
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 18,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 18,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 18,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 18,
  },
  hintText: {
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: 20,
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  bottomBar: {
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  workflowTrackerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(30, 41, 59, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.4)',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    alignSelf: 'center',
    marginBottom: 12,
  },
  workflowTrackerPillText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
  },
  bottomButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  bottomBtn: {
    flex: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  bottomBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
  },
  bottomBtnPrimary: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    width: '100%',
    maxHeight: '88%',
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 28,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    letterSpacing: -0.3,
  },
  modalSubtitle: {
    marginTop: 2,
  },
  modalCloseBtn: {
    padding: 6,
  },
  tabBar: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    marginBottom: 16,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 9,
    gap: 5,
  },
  tabItemActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  tabText: {
    fontSize: 12,
  },
  modalScroll: {
    maxHeight: 380,
  },
  tabContent: {
    marginBottom: 12,
  },
  suggestLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 8,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  suggestRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  suggestChip: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    backgroundColor: 'rgba(47, 75, 255, 0.05)',
  },
  suggestChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  matchCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    marginBottom: 16,
  },
  matchHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  matchTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  matchSub: {
    fontSize: 12,
  },
  matchActionRow: {
    marginTop: 8,
    alignItems: 'flex-end',
  },
  matchActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  lotBadge: {
    paddingVertical: 2,
    paddingHorizontal: 7,
    borderRadius: 6,
    backgroundColor: 'rgba(47, 75, 255, 0.14)',
  },
  lotBadgeText: {
    color: '#2F4BFF',
    fontSize: 11,
    fontWeight: '700',
  },
  poBadge: {
    paddingVertical: 2,
    paddingHorizontal: 7,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 184, 169, 0.14)',
  },
  poBadgeText: {
    color: '#00B8A9',
    fontSize: 11,
    fontWeight: '700',
  },
  modalButtonsRow: {
    flexDirection: 'row',
    paddingTop: 12,
  },
  modalCol: {
    flex: 1,
  },
  modalColGap: {
    marginLeft: 10,
  },
  relatedPoUpperBox: {
    backgroundColor: 'rgba(37, 99, 235, 0.08)',
    borderColor: 'rgba(37, 99, 235, 0.25)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  relatedPoUpperTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1E40AF',
    letterSpacing: 0.5,
  },
  relatedPoChip: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    gap: 3,
  },
  relatedPoChipLive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#93C5FD',
  },
  relatedPoChipOld: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
  },
  relatedPoNumberText: {
    fontSize: 13,
    fontWeight: '800',
  },
  sourceBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  sourceBadgeText: {
    fontSize: 9,
    fontWeight: '800',
  },
  relatedPoVendorText: {
    fontSize: 11,
    color: '#475569',
  },
});
