import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { SupervisorHomeScreen } from '../screens/supervisor/SupervisorHomeScreen';
import { ComplaintBoxScreen } from '../screens/complaints/ComplaintBoxScreen';
import { AlertsScreen } from '../screens/notifications/AlertsScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { notificationsApi } from '../api/endpoints';
import { useAppTheme } from '../theme';

const Tab = createBottomTabNavigator();
const DummyScanView = () => null;

export const SupervisorTabs: React.FC = () => {
  const { colors, typography } = useAppTheme();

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
        tabBarActiveTintColor: '#0284C7',
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: {
          fontFamily: typography.fontFamily.medium,
          fontSize: 11,
        },
      }}
    >
      <Tab.Screen
        name="SupervisorHomeTab"
        component={SupervisorHomeScreen}
        options={{
          headerShown: false,
          tabBarLabel: 'Pickup Queue',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'cube' : 'cube-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="SupervisorScanTab"
        component={DummyScanView}
        options={{
          tabBarLabel: 'Verify Scan',
          tabBarIcon: ({ size }) => (
            <Ionicons name="scan-circle" size={size + 6} color="#0284C7" />
          ),
        }}
        listeners={({ navigation }) => ({
          tabPress: (e) => {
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
        name="ComplaintsTab"
        component={ComplaintBoxScreen}
        options={{
          headerShown: false,
          tabBarLabel: 'Query Box',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'chatbox-ellipses' : 'chatbox-ellipses-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="AlertsTab"
        component={AlertsScreen}
        options={{
          headerTitle: 'Pickup Alerts',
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
          headerTitle: 'Supervisor Profile',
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
