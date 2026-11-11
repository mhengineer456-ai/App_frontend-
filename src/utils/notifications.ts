import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { User } from '../api/types';

let oneSignalLoaded = false;
let OneSignalModule: typeof import('react-native-onesignal').OneSignal | null = null;

try {
  const isExpoGo =
    Constants.appOwnership === 'expo' ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

  if (!isExpoGo && (Platform.OS === 'android' || Platform.OS === 'ios')) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const module = require('react-native-onesignal');
    OneSignalModule = module.OneSignal || module.default || module;
    oneSignalLoaded = !!OneSignalModule;
  }
} catch {
  oneSignalLoaded = false;
}

export function initOneSignal(onNotificationClick?: (lotNumber?: string) => void): void {
  const appId = process.env.EXPO_PUBLIC_ONESIGNAL_APP_ID;
  if (!appId || !oneSignalLoaded || !OneSignalModule) {
    return;
  }

  try {
    OneSignalModule.initialize(appId);
    OneSignalModule.Notifications.requestPermission(true);

    if (onNotificationClick) {
      OneSignalModule.Notifications.addEventListener('click', (event: { notification: { additionalData?: unknown } }) => {
        const additionalData = event.notification.additionalData as { lotNumber?: string } | undefined;
        onNotificationClick(additionalData?.lotNumber);
      });
    }
  } catch (error) {
    console.warn('OneSignal initialization warning:', error);
  }
}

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

  if (!oneSignalLoaded || !OneSignalModule) return;
  try {
    if (user) {
      OneSignalModule.login(String(user.id));
      OneSignalModule.User.addEmail(user.email);
      OneSignalModule.User.addTag('role', user.role);
    } else {
      OneSignalModule.logout();
    }
  } catch (error) {
    console.warn('OneSignal sync warning:', error);
  }
}
