import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { User } from '../api/types';
import { notificationsApi } from '../api/endpoints';
import { stopRepeatingAlertSound } from './alertAudio';

// Configure heads-up display and alarm sound when app is running
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * Configure high-priority Android Notification Channels and Interactive Action Categories.
 * MAX importance ensures the phone displays a heads-up banner on top of the screen,
 * wakes the lock screen, vibrates, and rings the alarm sound.
 */
export async function setupAndroidNotificationChannel(): Promise<void> {
  // 1. Setup Interactive Notification Actions (OPEN PO & STOP ALARM)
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
        buttonTitle: 'STOP ALARM',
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
 * Initializes notification channels and handles notification taps & interactive actions
 * (OPEN PO, STOP ALARM) from lock screen, heads-up banner, or system tray.
 */
export function initOneSignal(onNotificationClick?: (lotNumber?: string) => void): void {
  setupAndroidNotificationChannel().catch(() => {});

  Notifications.addNotificationResponseReceivedListener((response) => {
    const actionId = response.actionIdentifier;
    const notifData = response.notification.request.content.data as {
      lotNumber?: string;
      poNumber?: string;
      eventId?: string;
      type?: string;
    } | undefined;

    const targetPo = notifData?.poNumber || notifData?.lotNumber;
    const eventId = notifData?.eventId;

    // 1. Handle STOP ALARM button click directly from lock screen / notification banner
    if (actionId === 'STOP_ALARM') {
      console.log('[NotificationAction] 🛑 User tapped STOP ALARM on notification banner');
      // Immediately stop alarm sound & vibration
      stopRepeatingAlertSound();
      // Dismiss active notification from status bar
      Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => {});
      // Inform backend that alarm was stopped
      if (eventId || targetPo) {
        notificationsApi.stopAlarm({ eventId, poNumber: targetPo }).catch(() => {});
      }
      return;
    }

    // 2. Handle OPEN PO button click or general notification tap
    console.log('[NotificationAction] 📂 User tapped OPEN PO or notification banner:', targetPo);
    // Silence alarm
    stopRepeatingAlertSound();
    Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => {});
    if (eventId || targetPo) {
      notificationsApi.openAlarm({ eventId, poNumber: targetPo }).catch(() => {});
    }

    if (onNotificationClick) {
      onNotificationClick(targetPo);
    }
  });
}

/**
 * Registers device push tokens (both Expo and Native FCM) with the backend
 * so notifications ring outside the app even when killed or locked.
 */
export async function syncOneSignalUser(user: User | null): Promise<void> {
  if (!user) return;

  try {
    await setupAndroidNotificationChannel();

    // 1. Get Expo Push Token
    const expoToken = await getPushToken();
    if (expoToken) {
      console.log(`[Push] Registering Expo token for ${user.name}:`, expoToken.slice(0, 30));
      await notificationsApi.registerFcmToken(expoToken, Platform.OS, `${user.name} (Expo)`);
    }

    // 2. Get Native Android FCM Device Token
    if (Platform.OS === 'android') {
      try {
        const deviceData = await Notifications.getDevicePushTokenAsync();
        const nativeFcmToken = typeof deviceData?.data === 'string' ? deviceData.data : (deviceData as unknown as { data: string })?.data;
        if (nativeFcmToken && nativeFcmToken !== expoToken) {
          console.log(`[Push] Registering Native FCM token for ${user.name}:`, nativeFcmToken.slice(0, 30));
          await notificationsApi.registerFcmToken(nativeFcmToken, 'android', `${user.name} (Native FCM)`);
        }
      } catch (fcmErr) {
        console.log('[Push] Native device FCM token note (Expo token active):', fcmErr);
      }
    }
  } catch (error) {
    console.warn('[Push] Failed to sync push token with server:', error);
  }
}
