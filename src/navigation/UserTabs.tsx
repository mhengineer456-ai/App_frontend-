import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { UserTabsParamList } from './types';
import { HomeScreen } from '../screens/user/HomeScreen';
import { AlertsScreen } from '../screens/notifications/AlertsScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { notificationsApi } from '../api/endpoints';
import { useAppTheme } from '../theme';

const Tab = createBottomTabNavigator<UserTabsParamList>();

// Dummy view for Scan tab because tabPress opens the Scanner modal directly
const DummyScanView = () => null;

export const UserTabs: React.FC = () => {
  const { colors, typography, isDark } = useAppTheme();

  const { data: notificationsData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationsApi.getNotifications(10),
    refetchInterval: 15000,
  });

  const unreadCount = notificationsData?.unread || 0;

  return (
    <Tab.Navigator
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.surface,
          elevation: 0,
          shadowOpacity: 0,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        },
        headerTitleStyle: {
          color: colors.text,
          fontSize: typography.fontSize.lg,
          fontFamily: typography.fontFamily.semiBold,
        },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: {
          fontFamily: typography.fontFamily.medium,
          fontSize: 12,
        },
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{
          headerShown: false,
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'home' : 'home-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="ScanTab"
        component={DummyScanView}
        options={{
          tabBarLabel: 'Scan',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="scan-circle" size={size + 6} color={colors.primary} />
          ),
        }}
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            // Do not switch tab, open full-screen Scanner modal instead
            e.preventDefault();
            const parent = navigation.getParent();
            if (parent) {
              (parent.navigate as (name: string) => void)('Scanner');
            } else {
              (navigation.navigate as (name: string) => void)('Scanner');
            }
          },
        })}
      />

      <Tab.Screen
        name="AlertsTab"
        component={AlertsScreen}
        options={{
          headerTitle: 'Alerts',
          tabBarLabel: 'Alerts',
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: '#F04438',
            color: '#FFFFFF',
            fontSize: 10,
            lineHeight: 14,
          },
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'notifications' : 'notifications-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="ProfileTab"
        component={ProfileScreen}
        options={{
          headerTitle: 'Profile',
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'person' : 'person-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />
    </Tab.Navigator>
  );
};
