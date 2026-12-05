import React from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { UserTabsParamList } from './types';
import { HomeScreen } from '../screens/user/HomeScreen';
import { PoOrdersScreen } from '../screens/orders/PoOrdersScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { NotificationBellButton } from '../components/NotificationBellButton';
import { BackButton } from '../components/BackButton';
import { useAppTheme } from '../theme';

const Tab = createBottomTabNavigator<UserTabsParamList>();

// Dummy view for Scan tab because tabPress opens the Scanner modal directly
const DummyScanView = () => null;

export const UserTabs: React.FC = () => {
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
        headerLeft: () => <BackButton fallbackRoute="HomeTab" style={{ marginLeft: 14 }} />,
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
