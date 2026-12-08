import React, { useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, NavigationContainerRef } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { RootNavigator } from './src/navigation/RootNavigator';
import { RootStackParamList } from './src/navigation/types';
import { useThemeStore } from './src/store/themeStore';
import { useAuthStore } from './src/store/authStore';
import { useAppTheme } from './src/theme';
import { ToastProvider } from './src/components/Toast';
import { OfflineBanner } from './src/components/OfflineBanner';
import { RealtimeAlertModal } from './src/components/RealtimeAlertModal';
import { GeofenceGuard } from './src/components/GeofenceGuard';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { initOneSignal } from './src/utils/notifications';
import { queryClient } from './src/api/queryClient';

export default function App() {
  const initTheme = useThemeStore((s) => s.initTheme);
  const loadInitialAuth = useAuthStore((s) => s.loadInitialAuth);
  const { isDark } = useAppTheme();
  const navigationRef = useRef<NavigationContainerRef<RootStackParamList>>(null);

  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    initTheme();
    loadInitialAuth();

    // Initialize OneSignal with notification click handler
    initOneSignal((lotNumber) => {
      const user = useAuthStore.getState().user;
      if (user?.role === 'admin' && lotNumber) {
        navigationRef.current?.navigate('LotDetail', { lotNumber });
      } else {
        // In user mode or without lot number, open alerts
        navigationRef.current?.navigate('UserRoot', { screen: 'AlertsTab' });
      }
    });
  }, [initTheme, loadInitialAuth]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <NavigationContainer ref={navigationRef}>
              <StatusBar style={isDark ? 'light' : 'dark'} />
              <GeofenceGuard>
                <OfflineBanner />
                <RealtimeAlertModal />
                <RootNavigator />
              </GeofenceGuard>
            </NavigationContainer>
          </ToastProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}
