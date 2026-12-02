import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList, AuthStackParamList } from './types';
import { useAuthStore } from '../store/authStore';
import { SplashScreen } from '../screens/auth/SplashScreen';
import { OnboardingScreen } from '../screens/auth/OnboardingScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { UserTabs } from './UserTabs';
import { GateTabs } from './GateTabs';
import { StoreTabs } from './StoreTabs';
import { SupervisorTabs } from './SupervisorTabs';
import { AdminTabs } from './AdminTabs';
import { ScannerScreen } from '../screens/scanner/ScannerScreen';
import { ConfirmScanSheet } from '../screens/scanner/ConfirmScanSheet';
import { LotDetailScreen } from '../screens/admin/LotDetailScreen';
import { WorkflowTrackerScreen } from '../screens/workflow/WorkflowTrackerScreen';
import { NotificationSettingsScreen } from '../screens/notifications/NotificationSettingsScreen';
import { AlertsScreen } from '../screens/notifications/AlertsScreen';
import { useAppTheme } from '../theme';

const RootStack = createNativeStackNavigator<RootStackParamList>();
const AuthStack = createNativeStackNavigator<AuthStackParamList>();

const AuthNavigator: React.FC = () => {
  const isOnboarded = useAuthStore((s) => s.isOnboarded);

  return (
    <AuthStack.Navigator screenOptions={{ headerShown: false }}>
      {!isOnboarded && (
        <AuthStack.Screen name="Onboarding" component={OnboardingScreen} />
      )}
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="Register" component={RegisterScreen} />
    </AuthStack.Navigator>
  );
};

export const RootNavigator: React.FC = () => {
  const { colors, typography } = useAppTheme();
  const isSplashActive = useAuthStore((s) => s.isSplashActive);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  if (isSplashActive) {
    return <SplashScreen />;
  }

  return (
    <RootStack.Navigator
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.surface,
        },
        headerTitleStyle: {
          color: colors.text,
          fontSize: typography.fontSize.lg,
          fontFamily: typography.fontFamily.semiBold,
        },
        headerTintColor: colors.primary,
        headerShadowVisible: false,
      }}
    >
      {!isAuthenticated || !user ? (
        <RootStack.Screen
          name="Auth"
          component={AuthNavigator}
          options={{ headerShown: false }}
        />
      ) : user.role === 'admin' ? (
        <RootStack.Screen
          name="AdminRoot"
          component={AdminTabs}
          options={{ headerShown: false }}
        />
      ) : user.role === 'gate' ? (
        <RootStack.Screen
          name="GateRoot"
          component={GateTabs}
          options={{ headerShown: false }}
        />
      ) : user.role === 'store' ? (
        <RootStack.Screen
          name="StoreRoot"
          component={StoreTabs}
          options={{ headerShown: false }}
        />
      ) : (
        <RootStack.Screen
          name="SupervisorRoot"
          component={SupervisorTabs}
          options={{ headerShown: false }}
        />
      )}

      {/* Common Modals & Protected Overlays */}
      {isAuthenticated && (
        <RootStack.Group>
          <RootStack.Screen
            name="Scanner"
            component={ScannerScreen}
            options={{
              headerShown: false,
              presentation: 'fullScreenModal',
              animation: 'slide_from_bottom',
            }}
          />

          <RootStack.Screen
            name="ConfirmScan"
            component={ConfirmScanSheet}
            options={{
              headerShown: false,
              presentation: 'transparentModal',
              animation: 'fade',
            }}
          />

          <RootStack.Screen
            name="WorkflowTracker"
            component={WorkflowTrackerScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />

          <RootStack.Screen
            name="NotificationSettings"
            component={NotificationSettingsScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />

          <RootStack.Screen
            name="Alerts"
            component={AlertsScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />

          {user?.role === 'admin' && (
            <RootStack.Screen
              name="LotDetail"
              component={LotDetailScreen}
              options={({ route }) => ({
                headerTitle: `Lot ${route.params.lotNumber}`,
                headerBackTitle: 'Back',
              })}
            />
          )}
        </RootStack.Group>
      )}
    </RootStack.Navigator>
  );
};
