import React, { useState, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useAppTheme } from '../../theme';
import { Card } from '../../components/Card';
import { useToast } from '../../components/Toast';
import { notificationsApi } from '../../api/endpoints';
import { UserNotificationSettings } from '../../api/types';
import {
  startRepeatingAlertSound,
  stopRepeatingAlertSound,
  setDefaultAlarmTone,
} from '../../utils/alertAudio';

interface AlarmToneOption {
  id: string;
  title: string;
  desc: string;
  badge: string;
  badgeBg: string;
  badgeColor: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const ALARM_TONES: AlarmToneOption[] = [
  {
    id: 'voice_hi',
    title: 'Voice Alert (Hindi / Dhyan Dein)',
    desc: 'Spoken alert: "Dhyan dein! Naya Purchase Order aaya hai, kripya check karein!"',
    badge: 'VOICE ALERT',
    badgeBg: 'rgba(139, 92, 246, 0.15)',
    badgeColor: '#8B5CF6',
    icon: 'mic',
  },
  {
    id: 'voice_en',
    title: 'Voice Alert (English Announcement)',
    desc: 'Spoken alert: "Attention! New Purchase Order received! Please check your screen!"',
    badge: 'VOICE ALERT',
    badgeBg: 'rgba(139, 92, 246, 0.15)',
    badgeColor: '#8B5CF6',
    icon: 'volume-high',
  },
  {
    id: 'voice_siren',
    title: 'Siren + Voice Announcement Combo',
    desc: 'Emergency factory siren burst followed by repeating spoken voice alert',
    badge: 'SIREN + VOICE',
    badgeBg: 'rgba(236, 72, 153, 0.15)',
    badgeColor: '#EC4899',
    icon: 'megaphone',
  },
  {
    id: 'ringtone_phone',
    title: 'Incoming Phone Call Ringtone',
    desc: 'Loud classic phone/WhatsApp call ring cadence for immediate attention',
    badge: 'RINGTONE',
    badgeBg: 'rgba(16, 185, 129, 0.15)',
    badgeColor: '#10B981',
    icon: 'call',
  },
  {
    id: 'alarm_siren',
    title: 'Industrial Siren Wail',
    desc: 'Continuous 800Hz-1400Hz oscillating factory siren (Default)',
    badge: 'SIREN',
    badgeBg: 'rgba(239, 68, 68, 0.15)',
    badgeColor: '#EF4444',
    icon: 'warning',
  },
  {
    id: 'industrial_beep',
    title: 'Rapid Warning Beeps',
    desc: 'Fast pulsating urgent alarms for loud warehouse floor',
    badge: 'ALARM',
    badgeBg: 'rgba(245, 158, 11, 0.15)',
    badgeColor: '#F59E0B',
    icon: 'notifications',
  },
  {
    id: 'chime_loud',
    title: 'High Urgency Chime',
    desc: 'Loud resonating attention chime with continuous echo',
    badge: 'CHIME',
    badgeBg: 'rgba(59, 130, 246, 0.15)',
    badgeColor: '#3B82F6',
    icon: 'musical-notes',
  },
  {
    id: 'radar_alert',
    title: 'Radar Ping Pulse',
    desc: 'Piercing sonar ping cadence with repeating interval',
    badge: 'RADAR',
    badgeBg: 'rgba(99, 102, 241, 0.15)',
    badgeColor: '#6366F1',
    icon: 'radio',
  },
];

const DURATIONS = [
  { sec: 15, label: '15s' },
  { sec: 30, label: '30s (Recommended)' },
  { sec: 45, label: '45s' },
  { sec: 60, label: '60s' },
];

export const NotificationSettingsScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useAppTheme();
  const navigation = useNavigation();
  const { showToast } = useToast();

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [previewingTone, setPreviewingTone] = useState<string | null>(null);

  const [settings, setSettings] = useState<UserNotificationSettings>({
    poAlertsEnabled: true,
    alarmSoundEnabled: true,
    alarmTone: 'alarm_siren',
    alarmDurationSec: 30,
    repeatAlarm: true,
    repeatIntervalSec: 60,
  });

  // Fetch current user notification settings
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const res = await notificationsApi.getSettings();
        if (isMounted && res.settings) {
          setSettings(res.settings);
          if (res.settings.alarmTone) {
            setDefaultAlarmTone(res.settings.alarmTone);
          }
        }
      } catch (err: any) {
        console.warn('[NotificationSettings] Error loading settings:', err.message);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    })();

    return () => {
      isMounted = false;
      stopRepeatingAlertSound();
    };
  }, []);

  const saveSettings = async (newSettings: Partial<UserNotificationSettings>) => {
    const updated = { ...settings, ...newSettings };
    setSettings(updated);
    if (newSettings.alarmTone) {
      setDefaultAlarmTone(newSettings.alarmTone);
    }
    setIsSaving(true);
    try {
      await notificationsApi.updateSettings(updated);
      showToast({ message: 'Notification settings saved', type: 'success' });
    } catch {
      showToast({ message: 'Could not sync settings to server', type: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  // Preview Alarm Sound / Voice / Ringtone
  const handleTogglePreviewTone = (toneId: string) => {
    if (previewingTone === toneId) {
      stopRepeatingAlertSound();
      setPreviewingTone(null);
    } else {
      stopRepeatingAlertSound();
      setPreviewingTone(toneId);
      startRepeatingAlertSound(toneId, { isPreview: true, poNumber: 'PO-1042' });
      const found = ALARM_TONES.find((t) => t.id === toneId);
      showToast({
        message: `Playing ${found?.title || toneId}... Tap Stop to silence`,
        type: 'info',
      });
      setTimeout(() => {
        setPreviewingTone((curr) => {
          if (curr === toneId) {
            stopRepeatingAlertSound();
            return null;
          }
          return curr;
        });
      }, 7000);
    }
  };

  // Test Notification & Alarm
  const handleTestAlarm = async () => {
    setIsTesting(true);
    try {
      const res = await notificationsApi.testAlarm();
      showToast({
        message: `🚨 Test PO Alert sent for ${res.testPoNumber}! Check your screen & sound.`,
        type: 'success',
      });
    } catch (err: any) {
      showToast({ message: `Test trigger failed: ${err.message}`, type: 'error' });
    } finally {
      setIsTesting(false);
    }
  };

  // Stop Active Alarm
  const handleStopActiveAlarm = async () => {
    stopRepeatingAlertSound();
    try {
      await notificationsApi.stopAlarm({});
      showToast({ message: 'Active alarms stopped successfully', type: 'info' });
    } catch {
      showToast({ message: 'Alarm silenced locally', type: 'info' });
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + (Platform.OS === 'ios' ? 8 : 16),
          paddingBottom: insets.bottom + 32,
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            PO Alert & Alarm Settings
          </Text>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
            High-priority alerts, sound & notification actions
          </Text>
        </View>
        {isSaving ? <ActivityIndicator size="small" color={colors.primary} /> : null}
      </View>

      {isLoading ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
            Loading notification preferences...
          </Text>
        </View>
      ) : (
        <>
          {/* Section 1: Main Notification Controls */}
          <Card variant="elevated" padding={18} style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={[styles.iconBox, { backgroundColor: 'rgba(37, 99, 235, 0.15)' }]}>
                <Ionicons name="notifications" size={20} color="#2563EB" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Purchase Order Alerts</Text>
                <Text style={[styles.sectionSub, { color: colors.textSecondary }]}>
                  Automatically trigger mobile heads-up alerts on PO generation
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            {/* Toggle 1: Enable PO Alerts */}
            <View style={styles.toggleRow}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.toggleLabel, { color: colors.text }]}>Enable PO Alerts</Text>
                <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>
                  Receive alerts when new POs or bills are registered in the system
                </Text>
              </View>
              <Switch
                value={settings.poAlertsEnabled}
                onValueChange={(val) => saveSettings({ poAlertsEnabled: val })}
                trackColor={{ false: '#64748B', true: '#2563EB' }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={styles.divider} />

            {/* Toggle 2: Alarm Sound */}
            <View style={styles.toggleRow}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.toggleLabel, { color: colors.text }]}>Alarm Sound & Siren</Text>
                <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>
                  Play audible alarm siren even when phone is in background or locked
                </Text>
              </View>
              <Switch
                value={settings.alarmSoundEnabled}
                onValueChange={(val) => saveSettings({ alarmSoundEnabled: val })}
                trackColor={{ false: '#64748B', true: '#DC2626' }}
                thumbColor="#FFFFFF"
              />
            </View>
          </Card>

          {/* Section 2: Alarm Tone Selector */}
          <Card variant="elevated" padding={18} style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={[styles.iconBox, { backgroundColor: 'rgba(220, 38, 38, 0.15)' }]}>
                <Ionicons name="volume-high" size={20} color="#DC2626" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Alarm Tone</Text>
                <Text style={[styles.sectionSub, { color: colors.textSecondary }]}>
                  Choose the sound pattern played during incoming PO alerts
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            {ALARM_TONES.map((tone) => {
              const isSelected = settings.alarmTone === tone.id;
              const isPlaying = previewingTone === tone.id;

              return (
                <TouchableOpacity
                  key={tone.id}
                  style={[
                    styles.toneItem,
                    {
                      backgroundColor: isSelected
                        ? isDark
                          ? 'rgba(37, 99, 235, 0.2)'
                          : '#EFF6FF'
                        : 'transparent',
                      borderColor: isSelected ? '#2563EB' : colors.border,
                    },
                  ]}
                  onPress={() => saveSettings({ alarmTone: tone.id })}
                  activeOpacity={0.7}
                >
                  <View style={styles.radioOuter}>
                    {isSelected && <View style={styles.radioInner} />}
                  </View>
                  <View style={[styles.toneIconCircle, { backgroundColor: tone.badgeBg }]}>
                    <Ionicons name={tone.icon} size={15} color={tone.badgeColor} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <View style={styles.toneTitleRow}>
                      <Text style={[styles.toneTitle, { color: isSelected ? '#2563EB' : colors.text }]}>
                        {tone.title}
                      </Text>
                      <View style={[styles.toneBadge, { backgroundColor: tone.badgeBg }]}>
                        <Text style={[styles.toneBadgeText, { color: tone.badgeColor }]}>
                          {tone.badge}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.toneDesc, { color: colors.textSecondary }]}>{tone.desc}</Text>
                  </View>
                  <TouchableOpacity
                    style={[
                      styles.previewBtn,
                      {
                        backgroundColor: isPlaying ? '#DC2626' : isSelected ? '#2563EB' : colors.surfaceSubtle,
                      },
                    ]}
                    onPress={() => handleTogglePreviewTone(tone.id)}
                  >
                    <Ionicons
                      name={isPlaying ? 'stop' : 'play'}
                      size={14}
                      color={isPlaying || isSelected ? '#FFFFFF' : colors.primary}
                    />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            })}
          </Card>

          {/* Section 3: Alarm Duration */}
          <Card variant="elevated" padding={18} style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={[styles.iconBox, { backgroundColor: 'rgba(217, 119, 6, 0.15)' }]}>
                <Ionicons name="timer" size={20} color="#D97706" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Alarm Duration</Text>
                <Text style={[styles.sectionSub, { color: colors.textSecondary }]}>
                  How long the alarm continues ringing before auto-silencing
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.durationPillsRow}>
              {DURATIONS.map((dur) => {
                const isSelected = settings.alarmDurationSec === dur.sec;
                return (
                  <TouchableOpacity
                    key={dur.sec}
                    style={[
                      styles.durationPill,
                      {
                        backgroundColor: isSelected ? '#D97706' : colors.surfaceSubtle,
                        borderColor: isSelected ? '#D97706' : colors.border,
                      },
                    ]}
                    onPress={() => saveSettings({ alarmDurationSec: dur.sec })}
                  >
                    <Text
                      style={[
                        styles.durationPillText,
                        { color: isSelected ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {dur.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>

          {/* Section 4: Repeat Alarm */}
          <Card variant="elevated" padding={18} style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={[styles.iconBox, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
                <Ionicons name="repeat" size={20} color="#10B981" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Repeat Alarm</Text>
                <Text style={[styles.sectionSub, { color: colors.textSecondary }]}>
                  Re-alert if user has not tapped STOP ALARM or opened PO
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.toggleRow}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.toggleLabel, { color: colors.text }]}>Repeat After 60s</Text>
                <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>
                  Repeats notification if left unacknowledged on lock screen
                </Text>
              </View>
              <Switch
                value={settings.repeatAlarm}
                onValueChange={(val) => saveSettings({ repeatAlarm: val })}
                trackColor={{ false: '#64748B', true: '#10B981' }}
                thumbColor="#FFFFFF"
              />
            </View>
          </Card>

          {/* Section 5: Live Action Buttons */}
          <Card variant="elevated" padding={18} style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 4 }]}>
              Test & Active Alarm Controls
            </Text>
            <Text style={[styles.sectionSub, { color: colors.textSecondary, marginBottom: 16 }]}>
              Verify sound, heads-up banner, and emergency stop actions
            </Text>

            {/* Test Notification Button */}
            <TouchableOpacity
              style={styles.testBtn}
              activeOpacity={0.85}
              onPress={handleTestAlarm}
              disabled={isTesting}
            >
              {isTesting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="paper-plane" size={18} color="#FFFFFF" />
              )}
              <Text style={styles.testBtnText}>
                {isTesting ? 'SENDING TEST ALERT...' : 'TEST NOTIFICATION & ALARM'}
              </Text>
            </TouchableOpacity>

            {/* Stop Active Alarm Button */}
            <TouchableOpacity
              style={styles.stopManualBtn}
              activeOpacity={0.85}
              onPress={handleStopActiveAlarm}
            >
              <Ionicons name="stop-circle" size={18} color="#DC2626" />
              <Text style={styles.stopManualBtnText}>STOP ACTIVE ALARM</Text>
            </TouchableOpacity>
          </Card>

          {/* Section 6: Android Notification Channel Info */}
          <Card variant="subtle" padding={16} style={{ marginTop: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="shield-checkmark" size={18} color="#059669" />
              <Text style={[styles.channelInfoTitle, { color: colors.text }]}>
                Android Channel Active: po_alarm_channel
              </Text>
            </View>
            <Text style={[styles.channelInfoText, { color: colors.textSecondary }]}>
              • Heads-up banners enabled (IMPORTANCE_MAX){'\n'}
              • Audio routed through Android ALARM stream{'\n'}
              • Interactive [OPEN PO] & [STOP ALARM] actions registered{'\n'}
              • Screen wake & DND override permissions configured
            </Text>
          </Card>
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  centerLoading: {
    paddingVertical: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: 13,
    marginTop: 12,
  },
  sectionCard: {
    marginBottom: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  sectionSub: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(148, 163, 184, 0.15)',
    marginVertical: 12,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  toggleSub: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  toneItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#2563EB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#2563EB',
  },
  toneIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 10,
  },
  toneTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  toneBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  toneBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  toneTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  toneDesc: {
    fontSize: 11,
    marginTop: 2,
  },
  previewBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  durationPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  durationPill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  durationPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  testBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
    marginBottom: 10,
    elevation: 4,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  testBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  stopManualBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(220, 38, 38, 0.1)',
    borderWidth: 1.5,
    borderColor: '#DC2626',
    paddingVertical: 13,
    borderRadius: 12,
    gap: 8,
  },
  stopManualBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#DC2626',
    letterSpacing: 0.5,
  },
  channelInfoTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  channelInfoText: {
    fontSize: 11,
    marginTop: 6,
    lineHeight: 18,
  },
});
