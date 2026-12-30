import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { User } from '../api/types';
import { notificationsApi } from '../api/endpoints';
import { readStorageItem, writeStorageItem, removeStorageItem } from '../api/tokenStorage';
import { stopRepeatingAlertSound } from './alertAudio';

let activeAuthUser: User | null = null;
let webNotificationClickHandler: ((lotNumber?: string) => void) | undefined;

// Configure heads-up display and alarm sound ONLY on native when a user is logged in and targeted
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    if (!activeAuthUser?.id) {
      return {
        shouldShowAlert: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: false,
        shouldShowList: false,
      };
    }

    const data = (notification?.request?.content?.data || {}) as Record<string, any>;
    const targetUserId = data.targetUserId ?? data.recipientUserId;
    if (targetUserId !== undefined && targetUserId !== null && Number(targetUserId) !== activeAuthUser.id) {
      return {
        shouldShowAlert: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: false,
        shouldShowList: false,
      };
    }

    if (Array.isArray(data.targetUserIds) && data.targetUserIds.length > 0) {
      const ids = data.targetUserIds.map(Number);
      if (!ids.includes(activeAuthUser.id)) {
        return {
          shouldShowAlert: false,
          shouldPlaySound: false,
          shouldSetBadge: false,
          shouldShowBanner: false,
          shouldShowList: false,
        };
      }
    }

    if (data.targetRole && String(data.targetRole).toLowerCase() !== String(activeAuthUser.role).toLowerCase()) {
      return {
        shouldShowAlert: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: false,
        shouldShowList: false,
      };
    }

    return {
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    };
  },
});
}

/**
 * Show a browser desktop notification on Web when permission is granted.
 */
export function showWebNotification(
  title: string,
  body: string,
  lotNumber?: string
): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !('Notification' in window)) {
    return;
  }
  if (Notification.permission !== 'granted') return;
  try {
    const notif = new Notification(title, {
      body,
      tag: lotNumber ? `materialscan-${lotNumber}` : 'materialscan-alert',
      requireInteraction: true,
    });
    notif.onclick = () => {
      try {
        window.focus();
        notif.close();
        if (webNotificationClickHandler) {
          webNotificationClickHandler(lotNumber);
        }
      } catch {}
    };
  } catch {}
}

/**
 * Configure high-priority Android Notification Channels and Interactive Action Categories.
 * MAX importance ensures the phone displays a heads-up banner on top of the screen,
 * wakes the lock screen, vibrates, and rings the alarm sound.
 */
export async function setupAndroidNotificationChannel(): Promise<void> {
  // 1. Setup Interactive Notification Actions (OPEN PO & STOP)
  try {
    await Notifications.setNotificationCategoryAsync('po_alarm_category', [
      {
        identifier: 'OPEN_PO',
        buttonTitle: 'OPEN PO',
        options: {
          opensAppToForeground: true,
        },
      },
      {
        identifier: 'STOP_ALARM',
        buttonTitle: 'STOP',
        options: {
          opensAppToForeground: false,
          isDestructive: true,
        },
      },
    ]);
  } catch (catErr) {
    console.warn('[Push] Error setting notification category:', catErr);
  }

  if (Platform.OS === 'android') {
    // 25-30 second continuous alarm vibration rhythm (vibrate 1s, pause 500ms... x 20 times)
    const alarmVibrationPattern = [
      0, 1000, 500, 1000, 500, 1000, 500, 1000, 500, 1000, 500,
      1000, 500, 1000, 500, 1000, 500, 1000, 500, 1000, 500,
      1000, 500, 1000, 500, 1000, 500, 1000, 500, 1000, 500
    ];

    // 1. Dedicated Smart PO Alert & Alarm Channel (Heads-up, MAX importance, ALARM audio stream)
    await Notifications.setNotificationChannelAsync('po_alarm_channel', {
      name: '🚨 Purchase Order (PO) Alarms',
      description: 'Urgent incoming PO alert with heads-up display, alarm sound, and OPEN PO / STOP ALARM buttons',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: alarmVibrationPattern,
      lightColor: '#DC2626',
      sound: 'default',
      enableVibrate: true,
      enableLights: true,
      bypassDnd: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: true,
      audioAttributes: {
        usage: Notifications.AndroidAudioUsage.ALARM,
        contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        flags: {
          enforceAudibility: true,
          requestHardwareAudioVideoSynchronization: false,
        },
      },
    });

    // 2. Dedicated 20-30s Emergency Realtime Alarm Channel (using ALARM stream)
    await Notifications.setNotificationChannelAsync('materialscan_alarm_v1', {
      name: '🚨 MaterialScan Emergency Alarms',
      description: 'Loud 20-30s emergency alarm siren for new PO arrivals, gate scans, and store collections',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: alarmVibrationPattern,
      lightColor: '#DC2626',
      sound: 'default',
      enableVibrate: true,
      enableLights: true,
      bypassDnd: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: true,
      audioAttributes: {
        usage: Notifications.AndroidAudioUsage.ALARM,
        contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        flags: {
          enforceAudibility: true,
          requestHardwareAudioVideoSynchronization: false,
        },
      },
    });

    // 3. Backward-compatible channel with MAX Importance & Alarm stream
    await Notifications.setNotificationChannelAsync('materialscan_alerts', {
      name: 'MaterialScan Realtime Alarms',
      description: 'Instant alarm notifications for PO & RGP arrivals, gate scans, and store deliveries',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: alarmVibrationPattern,
      lightColor: '#2563EB',
      sound: 'default',
      enableVibrate: true,
      enableLights: true,
      bypassDnd: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: true,
      audioAttributes: {
        usage: Notifications.AndroidAudioUsage.ALARM,
        contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        flags: {
          enforceAudibility: true,
          requestHardwareAudioVideoSynchronization: false,
        },
      },
    });

    // 4. Default Fallback Channel with MAX Importance
    await Notifications.setNotificationChannelAsync('default', {
      name: 'General Alerts',
      description: 'MaterialScan general updates and background alerts',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: alarmVibrationPattern,
      lightColor: '#2563EB',
      sound: 'default',
      enableVibrate: true,
      enableLights: true,
      bypassDnd: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: true,
    });
  }
}

/**
 * Requests push permission and retrieves the official Expo push token for the device.
 */
export async function getPushToken(): Promise<string | null> {
  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      console.log('[Push] Notification permission not granted by user.');
      return null;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId ??
      'a5425f07-bc2d-4526-a249-835ed7d55005';

    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    return tokenData.data;
  } catch (error) {
    console.warn('[Push] Error getting device push token:', error);
    return null;
  }
}

/**
 * Initializes notification channels, delivery confirmation, 60s auto-expiry,
 * and handles notification taps & interactive actions (OPEN PO, STOP).
 */
export function initOneSignal(onNotificationClick?: (lotNumber?: string) => void): void {
  webNotificationClickHandler = onNotificationClick;
  if (Platform.OS === 'web') return;

  try {
    setupAndroidNotificationChannel().catch(() => {});

    // 1. Confirm DELIVERED state to backend when notification is received on device
    if (typeof Notifications?.addNotificationReceivedListener === 'function') {
      Notifications.addNotificationReceivedListener((notification) => {
        try {
          const data = notification.request.content.data as any;
          const eventId = data?.eventId;
          const targetPo = data?.poNumber || data?.lotNumber;

          if (eventId || targetPo) {
            notificationsApi.markAlarmDelivered({ eventId, poNumber: targetPo }).catch(() => {});
          }

          // 60-Second Auto-Expiry: automatically dismiss notification after 60s
          const notifId = notification.request.identifier;
          setTimeout(() => {
            if (typeof Notifications?.dismissNotificationAsync === 'function') {
              Notifications.dismissNotificationAsync(notifId).catch(() => {});
            }
          }, 60000);
        } catch {}
      });
    }

    // 2. Handle Action Buttons (STOP, OPEN PO) & Notification Taps
    if (typeof Notifications?.addNotificationResponseReceivedListener === 'function') {
      Notifications.addNotificationResponseReceivedListener((response) => {
        try {
          const actionId = response.actionIdentifier;
          const notifData = response.notification.request.content.data as {
            lotNumber?: string;
            poNumber?: string;
            eventId?: string;
            type?: string;
          } | undefined;

          const targetPo = notifData?.poNumber || notifData?.lotNumber;
          const eventId = notifData?.eventId;

          // A. STOP Button: Immediately stop ringing & vibration without opening the app
          if (actionId === 'STOP_ALARM' || actionId === 'STOP') {
            console.log('[NotificationAction] 🛑 User tapped STOP on notification banner');
            stopRepeatingAlertSound();
            if (typeof Notifications?.dismissNotificationAsync === 'function') {
              Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => {});
            }
            if (eventId || targetPo) {
              notificationsApi.stopAlarm({ eventId, poNumber: targetPo }).catch(() => {});
            }
            return;
          }

          // B. OPEN PO Button or Banner Tap: Stop ringing & open exact PO detail screen
          console.log('[NotificationAction] 📂 User tapped OPEN PO:', targetPo);
          stopRepeatingAlertSound();
          if (typeof Notifications?.dismissNotificationAsync === 'function') {
            Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => {});
          }
          if (eventId || targetPo) {
            notificationsApi.openAlarm({ eventId, poNumber: targetPo }).catch(() => {});
          }

          if (onNotificationClick) {
            onNotificationClick(targetPo);
          }
        } catch {}
      });
    }
  } catch (e) {
    console.warn('[Push] initOneSignal skipped:', e);
  }
}

/**
 * Registers device push tokens (both Expo and Native FCM) with the backend
 * so notifications ring outside the app even when killed or locked.
 */
const REGISTERED_TOKENS_KEY = 'materialscan_registered_push_tokens';
const PENDING_UNREGISTER_KEY = 'materialscan_pending_unregister_tokens';

export async function syncOneSignalUser(user: User | null): Promise<void> {
  activeAuthUser = user;
  if (!user) {
    stopRepeatingAlertSound();
    if (Platform.OS !== 'web' && typeof Notifications?.dismissAllNotificationsAsync === 'function') {
      Notifications.dismissAllNotificationsAsync().catch(() => {});
    }
    try {
      await notificationsApi.unregisterFcmToken();
      await removeStorageItem(PENDING_UNREGISTER_KEY).catch(() => {});
    } catch {
      const saved = await readStorageItem(REGISTERED_TOKENS_KEY).catch(() => null);
      if (saved) {
        await writeStorageItem(PENDING_UNREGISTER_KEY, saved).catch(() => {});
      }
    }
    return;
  }

  // On Web, use browser Notification API permissions instead of native FCM/Expo push tokens
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    return;
  }

  // Flush any pending unregister from an earlier offline logout
  try {
    const pendingRaw = await readStorageItem(PENDING_UNREGISTER_KEY);
    if (pendingRaw) {
      await removeStorageItem(PENDING_UNREGISTER_KEY).catch(() => {});
    }
  } catch {}

  try {
    await setupAndroidNotificationChannel();
    const collectedTokens: string[] = [];

    // 1. Get Expo Push Token
    const expoToken = await getPushToken();
    if (expoToken) {
      collectedTokens.push(expoToken);
      console.log(`[Push] Registering Expo token for ${user.name}:`, expoToken.slice(0, 30));
      await notificationsApi.registerFcmToken(expoToken, Platform.OS, `${user.name} (Expo)`);
    }

    // 2. Get Native Android FCM Device Token
    if (Platform.OS === 'android' && typeof Notifications?.getDevicePushTokenAsync === 'function') {
      try {
        const deviceData = await Notifications.getDevicePushTokenAsync();
        const nativeFcmToken = typeof deviceData?.data === 'string' ? deviceData.data : (deviceData as unknown as { data: string })?.data;
        if (nativeFcmToken && nativeFcmToken !== expoToken) {
          collectedTokens.push(nativeFcmToken);
          console.log(`[Push] Registering Native FCM token for ${user.name}:`, nativeFcmToken.slice(0, 30));
          await notificationsApi.registerFcmToken(nativeFcmToken, 'android', `${user.name} (Native FCM)`);
        }
      } catch (fcmErr) {
        console.log('[Push] Native device FCM token note (Expo token active):', fcmErr);
      }
    }

    if (collectedTokens.length > 0) {
      await writeStorageItem(REGISTERED_TOKENS_KEY, JSON.stringify(collectedTokens)).catch(() => {});
    }
  } catch (error) {
    console.warn('[Push] Failed to sync push token with server:', error);
  }
}
