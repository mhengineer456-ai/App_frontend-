import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { useAppTheme } from '../theme';

export const OfflineBanner: React.FC = () => {
  const { isConnected } = useNetworkStatus();
  const { typography } = useAppTheme();
  const insets = useSafeAreaInsets();

  if (isConnected) return null;

  return (
    <View style={[styles.banner, { paddingTop: Math.max(insets.top, 8) }]}>
      <View style={styles.content}>
        <Ionicons name="cloud-offline-outline" size={16} color="#FFFFFF" />
        <Text
          style={[
            styles.text,
            {
              fontSize: typography.fontSize.xs,
              fontFamily: typography.fontFamily.medium,
            },
          ]}
        >
          No internet connection. Changes will sync when online.
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#F79009',
    paddingBottom: 6,
    paddingHorizontal: 16,
    zIndex: 1000,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    color: '#FFFFFF',
    marginLeft: 6,
  },
});
