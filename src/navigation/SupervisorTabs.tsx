import React from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { SupervisorHomeScreen } from '../screens/supervisor/SupervisorHomeScreen';
import { ComplaintBoxScreen } from '../screens/complaints/ComplaintBoxScreen';
import { PoOrdersScreen } from '../screens/orders/PoOrdersScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { NotificationBellButton } from '../components/NotificationBellButton';
import { BackButton } from '../components/BackButton';
import { useAppTheme } from '../theme';

const Tab = createBottomTabNavigator();
const DummyScanView = () => null;

export const SupervisorTabs: React.FC = () => {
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
        headerLeft: () => <BackButton fallbackRoute="SupervisorHomeTab" style={{ marginLeft: 14 }} />,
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
          tabBarLabel: 'Pickup',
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
          tabBarLabel: 'Scan',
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
