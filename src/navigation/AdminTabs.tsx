import React from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { AdminTabsParamList } from './types';
import { DashboardScreen } from '../screens/admin/DashboardScreen';
import { AdminScansScreen } from '../screens/admin/AdminScansScreen';
import { UsersScreen } from '../screens/admin/UsersScreen';
import { ComplaintBoxScreen } from '../screens/complaints/ComplaintBoxScreen';
import { PoOrdersScreen } from '../screens/orders/PoOrdersScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { NotificationBellButton } from '../components/NotificationBellButton';
import { BackButton } from '../components/BackButton';
import { useAppTheme } from '../theme';

const Tab = createBottomTabNavigator<AdminTabsParamList>();

export const AdminTabs: React.FC = () => {
  const { colors, typography } = useAppTheme();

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
        headerLeft: () => <BackButton fallbackRoute="DashboardTab" style={{ marginLeft: 14 }} />,
        headerRight: () => (
          <View style={{ marginRight: 16 }}>
            <NotificationBellButton />
          </View>
        ),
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
          fontSize: 11,
        },
      }}
    >
      <Tab.Screen
        name="DashboardTab"
        component={DashboardScreen}
        options={{
          headerTitle: 'Dashboard',
          tabBarLabel: 'Dashboard',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'grid' : 'grid-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="ScansTab"
        component={AdminScansScreen}
        options={{
          headerTitle: 'All Scans',
          tabBarLabel: 'Scans',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'barcode' : 'barcode-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="ComplaintsTab"
        component={ComplaintBoxScreen}
        options={{
          headerShown: false,
          tabBarLabel: 'Queries',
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
        name="UsersTab"
        component={UsersScreen}
        options={{
          headerTitle: 'Users',
          tabBarLabel: 'Users',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'people' : 'people-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="OrdersTab"
        component={PoOrdersScreen}
        options={{
          headerShown: false,
          tabBarLabel: 'Orders',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'receipt' : 'receipt-outline'}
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
