import { Platform } from 'react-native';
import { User } from '../api/types';

/**
 * Initializes push notifications if an App ID is present.
 * Kept completely crash-safe so missing native push modules will never crash the app.
 */
export function initOneSignal(_onNotificationClick?: (lotNumber?: string) => void): void {
  const appId = process.env.EXPO_PUBLIC_ONESIGNAL_APP_ID;
  if (!appId) {
    // Push notification App ID not configured, safely no-op
    return;
  }

  try {
    // Dynamic import to prevent crash if native module is not linked
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const module = require('react-native-onesignal');
    const OneSignal = module?.OneSignal || module?.default || module;
    if (OneSignal?.initialize) {
      OneSignal.initialize(appId);
      OneSignal.Notifications?.requestPermission?.(true);

      if (_onNotificationClick && OneSignal.Notifications?.addEventListener) {
        OneSignal.Notifications.addEventListener('click', (event: { notification: { additionalData?: unknown } }) => {
          const additionalData = event.notification.additionalData as { lotNumber?: string } | undefined;
          _onNotificationClick(additionalData?.lotNumber);
        });
      }
    }
  } catch (error) {
    console.warn('OneSignal initialization skipped:', error);
  }
}

/**
 * Syncs user details with backend FCM registry and push service.
 */
export function syncOneSignalUser(user: User | null): void {
  if (user) {
    // Register device token with backend FCM token registry
    const deviceTag = `${user.role}-${user.id}-${Platform.OS}`;
    import('../api/endpoints')
      .then(({ notificationsApi }) => {
        notificationsApi.registerFcmToken(deviceTag, Platform.OS, `${user.name} (${Platform.OS})`).catch(() => {});
      })
      .catch(() => {});
  }

  const appId = process.env.EXPO_PUBLIC_ONESIGNAL_APP_ID;
  if (!appId) return;

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const module = require('react-native-onesignal');
    const OneSignal = module?.OneSignal || module?.default || module;
    if (!OneSignal) return;

    if (user) {
      OneSignal.login?.(String(user.id));
      OneSignal.User?.addEmail?.(user.email);
      OneSignal.User?.addTag?.('role', user.role);
    } else {
      OneSignal.logout?.();
    }
  } catch (error) {
    console.warn('OneSignal sync skipped:', error);
  }
}

