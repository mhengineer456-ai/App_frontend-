import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Animated,
  ScrollView,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types';
import { RealtimeScanNotification } from '../api/types';
import { socketService } from '../services/socketService';
import { queryClient } from '../api/queryClient';
import { notificationsApi } from '../api/endpoints';
import {
  startRepeatingAlertSound,
  stopRepeatingAlertSound,
  getDefaultAlarmTone,
  setDefaultAlarmTone,
} from '../utils/alertAudio';
import { useAuthStore } from '../store/authStore';
import { BubbleLoading } from './BubbleLoading';
import { showWebNotification } from '../utils/notifications';

export const RealtimeAlertModal: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [activeNotification, setActiveNotification] = useState<RealtimeScanNotification | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [isStopping, setIsStopping] = useState<boolean>(false);

  // Set of eventIds that have already been handled so sound never restarts
  const handledEventIdsRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<any>(null);

  // Animation values for ringing alarm
  const bellRotation = useRef(new Animated.Value(0)).current;
  const pulseRing1 = useRef(new Animated.Value(0)).current;
  const pulseRing2 = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0.4)).current;

  // Animated Bell Ringing + Expanding Pulse Waves
  useEffect(() => {
    if (!activeNotification) return;

    // 1. Bell oscillating rotation animation
    const bellAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(bellRotation, { toValue: 1, duration: 90, useNativeDriver: true }),
        Animated.timing(bellRotation, { toValue: -1, duration: 180, useNativeDriver: true }),
        Animated.timing(bellRotation, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.timing(bellRotation, { toValue: 0, duration: 90, useNativeDriver: true }),
        Animated.delay(200),
      ])
    );

    // 2. Continuous radiating wave rings
    const ringAnim1 = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseRing1, { toValue: 1, duration: 1200, useNativeDriver: true }),
        Animated.timing(pulseRing1, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );

    const ringAnim2 = Animated.loop(
      Animated.sequence([
        Animated.delay(500),
        Animated.timing(pulseRing2, { toValue: 1, duration: 1200, useNativeDriver: true }),
        Animated.timing(pulseRing2, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );

    // 3. Flashing background glow
    const flashAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(glowAnim, { toValue: 0.3, duration: 400, useNativeDriver: true }),
      ])
    );

    bellAnim.start();
    ringAnim1.start();
    ringAnim2.start();
    flashAnim.start();

    return () => {
      bellAnim.stop();
      ringAnim1.stop();
      ringAnim2.stop();
      flashAnim.stop();
    };
  }, [activeNotification, bellRotation, pulseRing1, pulseRing2, glowAnim]);

  // Fetch user notification settings once mounted to sync preferred alarm tone
  useEffect(() => {
    if (!user) return;
    notificationsApi
      .getSettings()
      .then((res) => {
        if (res?.settings?.alarmTone) {
          setDefaultAlarmTone(res.settings.alarmTone);
        }
      })
      .catch(() => {});
  }, [user]);

  // Connect socket and listen for real-time notifications & remote alarm stops
  useEffect(() => {
    if (!user) return;

    socketService.connect();

    // 1. Listen for new incoming alert notifications
    const unsubscribeNotif = socketService.onNotification((notif) => {
      // Keep alerts & tracking summary fresh in real time
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['tracking-summary'] });
      queryClient.invalidateQueries({ queryKey: ['scanner-details'] });
      // Admin does NOT receive emergency alarms (only last-stage receipt & query box messages)
      if (user?.role === 'admin') {
        return;
      }
      // Normal silent notifications do NOT trigger the emergency alarm siren
      if (notif.eventType === 'PO_GENERATED' && (notif as any).isEmergencyAlarm !== true) {
        return;
      }
      if ((notif as any).isEmergencyAlarm === false) {
        return;
      }

      // Scanner's own phone is muted for their own action
      const isMeTheScanner =
        Boolean((notif as any).scannerId && Number((notif as any).scannerId) === Number(user.id)) ||
        Boolean(notif.scannerName && user.name && notif.scannerName.trim().toLowerCase() === user.name.trim().toLowerCase());

      if (isMeTheScanner && notif.eventType !== 'PO_ALARM') {
        console.log(`[AlarmScreen] ⏭️ Skipping alarm siren on scanner's own phone (${user.name})`);
        return;
      }

      const eventKey =
        notif.eventId ||
        `${notif.eventType || 'ALERT'}-${notif.poNumber || notif.billNumber || 'BILL'}-${notif.scanTime || notif.timestamp || '0'}`;
      if (handledEventIdsRef.current.has(eventKey)) {
        return; // Already acknowledged/handled
      }

      console.log('[AlarmScreen] 🚨 ACTIVATING SMART ALARM for:', eventKey, notif.eventType);
      handledEventIdsRef.current.add(eventKey);

      setActiveNotification(notif);
      setElapsedSeconds(0);
      setIsStopping(false);

      // Confirm DELIVERED state to backend
      if (notif.eventId || notif.billNumber) {
        notificationsApi.markAlarmDelivered({
          eventId: notif.eventId,
          poNumber: notif.poNumber || notif.billNumber,
        }).catch(() => {});
      }

      // Start continuous loud siren / ringtone / voice alert & vibration
      const toneToPlay =
        (notif as any).alarmTone || getDefaultAlarmTone() || 'alarm_siren';
      startRepeatingAlertSound(toneToPlay, {
        poNumber: notif.poNumber || notif.billNumber,
        supplierName: notif.supplierName,
        scannerName: notif.scannerName,
      });

      if (Platform.OS === 'web') {
        const poRef = notif.poNumber || notif.billNumber;
        showWebNotification(
          notif.title || (poRef ? `MaterialScan Alert: ${poRef}` : 'MaterialScan Alert'),
          notif.message || `New update from ${notif.scannerName || 'system'}`,
          poRef
        );
      }
    });

    // 2. Listen for remote stop signal (when another device or action stops alarm)
    const unsubscribeStop = socketService.onAlarmStopped((data) => {
      console.log('[AlarmScreen] 🛑 Remote alarm stop event received:', data);
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      stopRepeatingAlertSound();
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setIsStopping(false);
      setActiveNotification(null);
    });

    return () => {
      unsubscribeNotif();
      unsubscribeStop();
    };
  }, [user]);

  // Continuous timer (counts up elapsed ringing seconds)
  useEffect(() => {
    if (!activeNotification) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    timerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => {
        if (prev >= 60) {
          console.log('[AlarmScreen] ⏰ Auto-stopping ringing after 60 seconds.');
          handleStopAlarm();
          return 60;
        }
        return prev + 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [activeNotification]);

  // Handle User Clicking STOP ALARM Button
  const handleStopAlarm = () => {
    if (!activeNotification || isStopping) return;

    console.log('[AlarmScreen] 🛑 User clicked STOP ALARM!');
    setIsStopping(true);

    // 1. Immediately kill continuous sound & vibration
    stopRepeatingAlertSound();

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    const eventId = activeNotification.eventId;
    const targetPo = activeNotification.poNumber || activeNotification.billNumber;
    const billId = typeof activeNotification.billId === 'number' ? activeNotification.billId : undefined;

    // 2. Close the alarm screen immediately (optimistic UI) so user never waits 5-10s
    setIsStopping(false);
    setActiveNotification(null);

    // 3. Sync alarm-stopped & acknowledgment to backend in parallel in the background
    Promise.allSettled([
      notificationsApi.stopAlarm({ eventId, poNumber: targetPo }),
      socketService.acknowledge(eventId, activeNotification.billNumber, billId),
    ]).catch(() => {});
  };

  // Handle User Clicking OPEN PO Button
  const handleOpenPo = () => {
    if (!activeNotification) return;

    const targetPo = activeNotification.poNumber || activeNotification.billNumber;
    const eventId = activeNotification.eventId;

    console.log('[AlarmScreen] 📂 User clicked OPEN PO:', targetPo);

    // 1. Immediately silence alarm
    stopRepeatingAlertSound();

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // 2. Close modal immediately and navigate to PO Details
    setActiveNotification(null);

    if (targetPo && navigation) {
      try {
        navigation.navigate('WorkflowTracker', { poOrRgp: targetPo, fromAlarm: true });
      } catch {
        // Fallback to LotDetail if WorkflowTracker isn't in current stack
        navigation.navigate('LotDetail', { lotNumber: targetPo });
      }
    }

    // 3. Record opened state in backend in the background
    notificationsApi.openAlarm({ eventId, poNumber: targetPo }).catch(() => {});
  };

  if (!activeNotification) {
    return null;
  }

  const isPoAlarm = activeNotification.eventType === 'PO_ALARM';
  const isGateSource = activeNotification.source === 'Gate' || activeNotification.eventType === 'MATERIAL_RECEIVED_AT_GATE';
  const isStoreSource = activeNotification.source === 'Store' || activeNotification.eventType === 'STORE_SCANNED';

  const alarmPrimary = isGateSource && !isPoAlarm ? '#16A34A' : isPoAlarm ? '#DC2626' : '#2563EB';
  const alarmBright = isGateSource && !isPoAlarm ? '#22C55E' : isPoAlarm ? '#EF4444' : '#3B82F6';
  const alarmLight = isGateSource && !isPoAlarm ? '#4ADE80' : isPoAlarm ? '#F87171' : '#60A5FA';
  const alarmSoftText = isGateSource && !isPoAlarm ? '#86EFAC' : isPoAlarm ? '#FCA5A5' : '#93C5FD';
  const alarmBannerBg = isGateSource && !isPoAlarm
    ? 'rgba(22, 163, 74, 0.16)'
    : isPoAlarm
    ? 'rgba(239, 68, 68, 0.15)'
    : 'rgba(59, 130, 246, 0.15)';

  const displayPoNumber = activeNotification.poNumber || activeNotification.billNumber || 'PO-1025';
  const displaySupplier = activeNotification.supplierName || activeNotification.vendorName || 'ABC Traders';
  const displayLotNo =
    (activeNotification as any).lotNo ||
    (activeNotification as any).lotNumber ||
    (activeNotification as any).designName ||
    displayPoNumber.replace(/^(PO-|ZIP-|DORI-|DOORI-)/i, '') ||
    displayPoNumber;
  const rawTime = activeNotification.receivedTime || activeNotification.timestamp;
  const displayTime = (() => {
    if (!rawTime) return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    // If already formatted like "3:02 pm", keep it; if ISO date string, format cleanly
    if (/^\d{4}-\d{2}-\d{2}T/.test(String(rawTime))) {
      const d = new Date(rawTime);
      if (!isNaN(d.getTime())) {
        return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
      }
    }
    return String(rawTime);
  })();
  const cleanMaterialDetails = (() => {
    const raw = String(activeNotification.materialDetails || '').trim();
    if (!raw || /^Amount:\s*₹/i.test(raw)) {
      return `Lot No: ${displayLotNo} • Material Inward`;
    }
    return raw;
  })();

  // Bell swing interpolation (-16deg to +16deg)
  const bellSpin = bellRotation.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['-18deg', '0deg', '18deg'],
  });

  const ringScale1 = pulseRing1.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.3],
  });
  const ringOpacity1 = pulseRing1.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.8, 0.3, 0],
  });

  const ringScale2 = pulseRing2.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.3],
  });
  const ringOpacity2 = pulseRing2.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.8, 0.3, 0],
  });

  const formatElapsed = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m > 0 ? `${m}m ` : ''}${s}s`;
  };

  return (
    <Modal
      visible={true}
      transparent={false}
      animationType="slide"
      statusBarTranslucent={true}
    >
      <StatusBar style="light" />
      <View style={styles.alarmScreen}>
        {/* Flashing Ambient Beacon Glow */}
        <Animated.View
          style={[
            styles.ambientGlow,
            {
              opacity: glowAnim,
              backgroundColor: alarmBright,
            },
          ]}
        />

        {/* Top Emergency Bar */}
        <View style={styles.topEmergencyBar}>
          <View style={styles.liveIndicator}>
            <BubbleLoading size={16} color={alarmBright} />
            <Text style={[styles.liveText, { marginLeft: 6 }]}>ALARM RINGING</Text>
          </View>
          <View style={styles.timerBadge}>
            <Ionicons name="time-outline" size={14} color={alarmLight} />
            <Text style={[styles.timerText, { color: alarmSoftText }]}>{formatElapsed(elapsedSeconds)}</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} bounces={false}>
          {/* Animated Ringing Bell with Concentric Expanding Pulse Rings */}
          <View style={styles.bellVisualContainer}>
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  borderColor: alarmBright,
                  transform: [{ scale: ringScale1 }],
                  opacity: ringOpacity1,
                },
              ]}
            />
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  borderColor: alarmLight,
                  transform: [{ scale: ringScale2 }],
                  opacity: ringOpacity2,
                },
              ]}
            />

            {/* Central Bell Hub */}
            <View
              style={[
                styles.bellHub,
                { backgroundColor: alarmPrimary },
              ]}
            >
              <Animated.View style={{ transform: [{ rotate: bellSpin }] }}>
                <Ionicons name="notifications" size={54} color="#FFFFFF" />
              </Animated.View>
            </View>
          </View>

          {/* Animated Bubble Indicator during Alarm */}
          <View style={{ alignItems: 'center', marginBottom: 12 }}>
            <BubbleLoading
              size={32}
              color={alarmBright}
            />
          </View>

          {/* Alarm Type Banner */}
          <View
            style={[
              styles.alarmTypeBanner,
              {
                backgroundColor: alarmBannerBg,
                borderColor: alarmBright,
              },
            ]}
          >
            <Ionicons
              name={isPoAlarm ? 'document-text' : isGateSource ? 'shield-checkmark' : 'cube-outline'}
              size={18}
              color={alarmLight}
            />
            <Text
              style={[
                styles.alarmTypeText,
                { color: alarmSoftText },
              ]}
            >
              {isPoAlarm
                ? '🚨 NEW PURCHASE ORDER ALERT'
                : isGateSource
                ? '✅ GATE MATERIAL ARRIVAL ALARM'
                : isStoreSource
                ? '📦 STORE INWARD ALARM'
                : '🚨 MATERIAL SCAN ALARM'}
            </Text>
          </View>

          {/* Main PO Hero Card (Uber/Rapido Style) */}
          <View style={styles.billHeroCard}>
            <Text style={styles.billHeroLabel}>
              {isPoAlarm ? 'NEW PURCHASE ORDER RECEIVED!' : 'BILL NUMBER'}
            </Text>
            <Text style={styles.billHeroNumber}>{displayPoNumber}</Text>

            <View style={styles.divider} />

            {/* Structured Specifications */}
            <View style={styles.specGrid}>
              <View style={styles.specItem}>
                <Text style={styles.specLabel}>PO NUMBER</Text>
                <Text style={[styles.specValue, { color: '#60A5FA', fontWeight: '800' }]} numberOfLines={1}>
                  {displayPoNumber}
                </Text>
              </View>

              <View style={styles.specItem}>
                <Text style={styles.specLabel}>SUPPLIER / CUSTOMER</Text>
                <Text style={styles.specValue} numberOfLines={1}>
                  {displaySupplier}
                </Text>
              </View>
            </View>

            <View style={styles.specGrid}>
              <View style={styles.specItem}>
                <Text style={styles.specLabel}>LOT NO</Text>
                <Text style={[styles.specValue, { color: '#34D399', fontWeight: '900', fontSize: 16 }]} numberOfLines={1}>
                  {displayLotNo}
                </Text>
              </View>

              <View style={styles.specItem}>
                <Text style={styles.specLabel}>RECEIVED TIME</Text>
                <Text style={styles.specValue} numberOfLines={1}>
                  {displayTime}
                </Text>
              </View>
            </View>

            {cleanMaterialDetails ? (
              <View style={[styles.specItem, { width: '100%', marginTop: 2 }]}>
                <Text style={styles.specLabel}>MATERIALS SUMMARY</Text>
                <Text style={[styles.specValue, { fontSize: 12, color: '#E2E8F0' }]} numberOfLines={2}>
                  {cleanMaterialDetails}
                </Text>
              </View>
            ) : null}

            {activeNotification.eventId ? (
              <Text style={styles.eventIdText}>Event: {activeNotification.eventId}</Text>
            ) : null}
          </View>
        </ScrollView>

        {/* Action Buttons: [OPEN PO] and [STOP ALARM] */}
        <View style={styles.stopActionContainer}>
          <View style={styles.actionButtonsRow}>
            {/* OPEN PO Button */}
            <TouchableOpacity
              style={styles.openPoButton}
              activeOpacity={0.85}
              onPress={handleOpenPo}
            >
              <Ionicons name="folder-open-outline" size={22} color="#FFFFFF" />
              <Text style={styles.openPoText}>OPEN PO</Text>
            </TouchableOpacity>

            {/* STOP ALARM Button */}
            <TouchableOpacity
              style={styles.stopAlarmButtonHalf}
              activeOpacity={0.85}
              onPress={handleStopAlarm}
              disabled={isStopping}
            >
              {isStopping ? (
                <BubbleLoading size={20} color="#FFFFFF" />
              ) : (
                <Ionicons name="stop-circle" size={22} color="#FFFFFF" />
              )}
              <Text style={styles.stopAlarmText}>
                {isStopping ? 'STOPPING...' : 'STOP'}
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.stopHelperText}>
            Clicking STOP ALARM silences audio immediately. The PO remains safe and intact.
          </Text>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  alarmScreen: {
    flex: 1,
    backgroundColor: '#0B132B',
    paddingTop: Platform.OS === 'android' ? 24 : 44,
    justifyContent: 'space-between',
  },
  ambientGlow: {
    position: 'absolute',
    top: -100,
    left: '20%',
    width: 250,
    height: 250,
    borderRadius: 125,
    ...(Platform.OS === 'web' ? { filter: 'blur(70px)' as any } : {}),
  },
  topEmergencyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  redDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
  },
  liveText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  timerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    gap: 5,
  },
  timerText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    alignItems: 'center',
  },
  bellVisualContainer: {
    width: 130,
    height: 130,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
  },
  pulseRing: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 3,
  },
  bellHub: {
    width: 90,
    height: 90,
    borderRadius: 45,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 16,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.6,
    shadowRadius: 16,
  },
  alarmTypeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    gap: 8,
    marginBottom: 14,
  },
  alarmTypeText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  billHeroCard: {
    width: '100%',
    backgroundColor: '#1C2541',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
  },
  billHeroLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: '#F87171',
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  billHeroNumber: {
    fontSize: 30,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 4,
    letterSpacing: 0.5,
  },
  divider: {
    width: '100%',
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    marginVertical: 12,
  },
  specGrid: {
    flexDirection: 'row',
    width: '100%',
    gap: 8,
    marginBottom: 8,
  },
  specItem: {
    flex: 1,
    backgroundColor: '#0F172A',
    padding: 10,
    borderRadius: 8,
  },
  specLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  specValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F8FAFC',
    marginTop: 3,
  },
  eventIdText: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 8,
    fontFamily: 'monospace',
  },
  stopActionContainer: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    paddingTop: 10,
    backgroundColor: '#0B132B',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  openPoButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
    elevation: 8,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
  },
  openPoText: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  stopAlarmButtonHalf: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DC2626',
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
    elevation: 8,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
  },
  stopAlarmText: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  stopHelperText: {
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 15,
  },
});
