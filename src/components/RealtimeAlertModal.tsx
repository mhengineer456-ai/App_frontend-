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
import { RealtimeScanNotification } from '../api/types';
import { socketService } from '../services/socketService';
import { startRepeatingAlertSound, stopRepeatingAlertSound } from '../utils/alertAudio';
import { useAuthStore } from '../store/authStore';

export const RealtimeAlertModal: React.FC = () => {
  const user = useAuthStore((s) => s.user);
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

  // Connect socket and listen for real-time notifications
  useEffect(() => {
    if (!user) return;

    socketService.connect();

    const unsubscribe = socketService.onNotification((notif) => {
      // Normal notifications (e.g. new PO generated) do NOT trigger the emergency alarm siren
      if (notif.eventType === 'PO_GENERATED' || (notif as any).isEmergencyAlarm === false) {
        return;
      }

      // The user who personally performed this scan must NEVER get the alarm on their own phone!
      const isMeTheScanner =
        Boolean((notif as any).scannerId && Number((notif as any).scannerId) === Number(user.id)) ||
        Boolean(notif.scannerName && user.name && notif.scannerName.trim().toLowerCase() === user.name.trim().toLowerCase());

      if (isMeTheScanner) {
        console.log(`[AlarmScreen] ⏭️ Skipping alarm siren on scanner's own phone (${user.name})`);
        return;
      }

      const myRole = user.role;
      const myBaseRole = (user as any).baseRole || myRole;

      // Every panel (gate, store, supervisor, admin) receives scan alarms
      const isTarget = true;
      if (!isTarget) return;

      if ((notif as any).isReminder || (notif as any).isResend) {
        handledEventIdsRef.current.delete(notif.billNumber);
      }

      const eventKey = notif.eventId ? notif.eventId : `${notif.billNumber}-${Date.now()}`;
      if (handledEventIdsRef.current.has(eventKey)) {
        return; // Already acknowledged/handled
      }

      console.log('[AlarmScreen] 🚨 ACTIVATING CONTINUOUS ALARM for:', eventKey);
      handledEventIdsRef.current.add(eventKey);

      setActiveNotification(notif);
      setElapsedSeconds(0);
      setIsStopping(false);

      // Start continuous siren audio & vibration!
      startRepeatingAlertSound();
    });

    return () => {
      unsubscribe();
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
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [activeNotification]);

  // Handle User Clicking the Big STOP ALARM Button
  const handleStopAlarm = async () => {
    if (!activeNotification) return;

    console.log('[AlarmScreen] 🛑 User clicked STOP ALARM!');
    setIsStopping(true);

    // 1. Immediately kill continuous sound & vibration
    stopRepeatingAlertSound();

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // 2. Send acknowledgment to backend (activates DOUBLE BLUE TICK ✓✓ on sender panel)
    await socketService.acknowledge(
      activeNotification.eventId,
      activeNotification.billNumber,
      typeof activeNotification.billId === 'number' ? activeNotification.billId : undefined
    );

    setIsStopping(false);
    setActiveNotification(null);
  };

  if (!activeNotification) {
    return null;
  }

  const isGateSource = activeNotification.source === 'Gate' || activeNotification.eventType === 'MATERIAL_RECEIVED_AT_GATE';
  const isStoreSource = activeNotification.source === 'Store' || activeNotification.eventType === 'STORE_SCANNED';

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
              backgroundColor: isGateSource ? '#DC2626' : '#2563EB',
            },
          ]}
        />

        {/* Top Emergency Bar */}
        <View style={styles.topEmergencyBar}>
          <View style={styles.liveIndicator}>
            <View style={styles.redDot} />
            <Text style={styles.liveText}>ALARM RINGING</Text>
          </View>
          <View style={styles.timerBadge}>
            <Ionicons name="time-outline" size={14} color="#F87171" />
            <Text style={styles.timerText}>{formatElapsed(elapsedSeconds)}</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} bounces={false}>
          {/* Animated Ringing Bell with Concentric Expanding Pulse Rings */}
          <View style={styles.bellVisualContainer}>
            {/* Wave Ring 1 */}
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  borderColor: isGateSource ? '#EF4444' : '#3B82F6',
                  transform: [{ scale: ringScale1 }],
                  opacity: ringOpacity1,
                },
              ]}
            />
            {/* Wave Ring 2 */}
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  borderColor: isGateSource ? '#F87171' : '#60A5FA',
                  transform: [{ scale: ringScale2 }],
                  opacity: ringOpacity2,
                },
              ]}
            />

            {/* Central Bell Hub */}
            <View
              style={[
                styles.bellHub,
                { backgroundColor: isGateSource ? '#DC2626' : '#2563EB' },
              ]}
            >
              <Animated.View style={{ transform: [{ rotate: bellSpin }] }}>
                <Ionicons name="notifications" size={54} color="#FFFFFF" />
              </Animated.View>
            </View>
          </View>

          {/* Alarm Type Banner */}
          <View
            style={[
              styles.alarmTypeBanner,
              {
                backgroundColor: isGateSource ? 'rgba(239, 68, 68, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                borderColor: isGateSource ? '#EF4444' : '#3B82F6',
              },
            ]}
          >
            <Ionicons
              name={isGateSource ? 'shield-outline' : 'cube-outline'}
              size={18}
              color={isGateSource ? '#F87171' : '#60A5FA'}
            />
            <Text
              style={[
                styles.alarmTypeText,
                { color: isGateSource ? '#FCA5A5' : '#93C5FD' },
              ]}
            >
              {isGateSource
                ? '🚨 GATE MATERIAL ARRIVAL ALARM'
                : isStoreSource
                ? '📦 STORE INWARD ALARM'
                : activeNotification.source === 'Supervisor'
                ? '✅ SUPERVISOR VERIFICATION ALARM'
                : '🚨 MATERIAL SCAN ALARM'}
            </Text>
          </View>

          {/* Main Bill Card */}
          <View style={styles.billHeroCard}>
            <Text style={styles.billHeroLabel}>BILL NUMBER</Text>
            <Text style={styles.billHeroNumber}>{activeNotification.billNumber}</Text>

            <View style={styles.divider} />

            <Text style={styles.messageHeading}>"{activeNotification.message}"</Text>

            {/* Specification Grid */}
            <View style={styles.specGrid}>
              <View style={styles.specItem}>
                <Text style={styles.specLabel}>SUPPLIER</Text>
                <Text style={styles.specValue} numberOfLines={1}>
                  {activeNotification.supplierName || 'Factory Vendor'}
                </Text>
              </View>

              <View style={styles.specItem}>
                <Text style={styles.specLabel}>
                  {isGateSource
                    ? 'GATE RECEIVED BY'
                    : isStoreSource
                    ? 'STORE RECEIVED BY'
                    : activeNotification.source === 'Supervisor'
                    ? 'SUPERVISOR VERIFIED BY'
                    : 'RECEIVED BY'}
                </Text>
                <Text style={[styles.specValue, { color: '#FDE047', fontWeight: '800' }]} numberOfLines={1}>
                  {activeNotification.scannerName || (isGateSource ? 'Gate Security Officer' : 'Authorized Officer')}
                </Text>
              </View>
            </View>

            <View style={styles.specGrid}>
              <View style={styles.specItem}>
                <Text style={styles.specLabel}>MATERIAL</Text>
                <Text style={styles.specValue} numberOfLines={1}>
                  {activeNotification.materialDetails || 'Fabric Lot'}
                </Text>
              </View>

              <View style={styles.specItem}>
                <Text style={styles.specLabel}>SOURCE PANEL</Text>
                <Text style={styles.specValue}>
                  {activeNotification.source.toUpperCase()} PANEL
                </Text>
              </View>
            </View>

            {activeNotification.eventId ? (
              <Text style={styles.eventIdText}>Event: {activeNotification.eventId}</Text>
            ) : null}
          </View>
        </ScrollView>

        {/* Big Prominent STOP ALARM Button at Bottom */}
        <View style={styles.stopActionContainer}>
          <TouchableOpacity
            style={styles.stopAlarmButton}
            activeOpacity={0.85}
            onPress={handleStopAlarm}
            disabled={isStopping}
          >
            <Ionicons name="stop-circle" size={32} color="#FFFFFF" />
            <Text style={styles.stopAlarmText}>
              {isStopping ? 'STOPPING...' : 'STOP ALARM'}
            </Text>
          </TouchableOpacity>

          <Text style={styles.stopHelperText}>
            Clicking STOP immediately silences the alarm & saves acknowledgement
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
    marginVertical: 14,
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
    marginBottom: 16,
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
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
  },
  billHeroLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 1,
  },
  billHeroNumber: {
    fontSize: 32,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 4,
    letterSpacing: 0.5,
  },
  divider: {
    width: '100%',
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    marginVertical: 14,
  },
  messageHeading: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FDE047',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 14,
  },
  specGrid: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
    marginBottom: 10,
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
    marginTop: 6,
    fontFamily: 'monospace',
  },
  stopActionContainer: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    paddingTop: 10,
    backgroundColor: '#0B132B',
  },
  stopAlarmButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DC2626',
    paddingVertical: 18,
    borderRadius: 14,
    gap: 12,
    elevation: 8,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
  },
  stopAlarmText: {
    fontSize: 19,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  stopHelperText: {
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 8,
  },
});
