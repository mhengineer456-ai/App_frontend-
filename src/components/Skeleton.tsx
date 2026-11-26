import React, { useEffect, useRef } from 'react';
import { Animated, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useAppTheme } from '../theme';
import { BubbleLoading } from './BubbleLoading';

interface SkeletonProps {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  width = '100%',
  height = 20,
  borderRadius = 8,
  style,
}) => {
  const { colors, isDark } = useAppTheme();
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.8,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 650,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();

    return () => pulse.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        styles.skeleton,
        {
          width: width as ViewStyle['width'],
          height,
          borderRadius,
          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)',
          opacity,
        },
        style,
      ]}
    />
  );
};

export const ScanItemSkeleton: React.FC = () => {
  const { colors, borderRadius, isDark } = useAppTheme();
  return (
    <View
      style={[
        styles.cardSkeleton,
        {
          backgroundColor: colors.surface,
          borderRadius: borderRadius.lg,
          borderColor: colors.border,
          borderWidth: isDark ? 1 : 0,
        },
      ]}
    >
      <View style={styles.skeletonRow}>
        <Skeleton width="45%" height={20} />
        <Skeleton width={80} height={24} borderRadius={12} />
      </View>
      <Skeleton width="70%" height={16} style={{ marginTop: 10 }} />
      <View style={[styles.skeletonRow, { marginTop: 14 }]}>
        <Skeleton width={100} height={14} />
        <Skeleton width={60} height={14} />
      </View>
    </View>
  );
};

export const DataLoadingState: React.FC<{ label?: string }> = ({ label = 'Loading data...' }) => {
  const { colors } = useAppTheme();
  return (
    <View style={{ paddingVertical: 28, alignItems: 'center', justifyContent: 'center' }}>
      <BubbleLoading size={40} color={colors.primary} label={label} />
    </View>
  );
};

const styles = StyleSheet.create({
  skeleton: {
    overflow: 'hidden',
  },
  cardSkeleton: {
    padding: 16,
    marginBottom: 10,
    minHeight: 80,
  },
  skeletonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
