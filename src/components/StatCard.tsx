import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from './Card';
import { useAppTheme } from '../theme';

interface StatCardProps {
  title: string;
  value: number;
  icon?: React.ReactNode;
  accentColor?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  icon,
  accentColor,
}) => {
  const { colors, typography, isDark } = useAppTheme();
  const [displayValue, setDisplayValue] = useState(0);
  const prevValueRef = useRef(0);

  // Subtle counter animation (max 300ms)
  useEffect(() => {
    const start = prevValueRef.current;
    const end = value;
    if (start === end) {
      setDisplayValue(end);
      return;
    }
    const duration = 250;
    const startTime = Date.now();

    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // easeOutQuad
      const eased = 1 - (1 - progress) * (1 - progress);
      const current = Math.round(start + (end - start) * eased);
      setDisplayValue(current);

      if (progress >= 1) {
        clearInterval(interval);
        prevValueRef.current = end;
      }
    }, 16);

    return () => clearInterval(interval);
  }, [value]);

  const tint = accentColor || colors.primary;

  return (
    <Card padding={14} style={styles.card}>
      <View style={styles.topRow}>
        <View
          style={[
            styles.iconWrapper,
            {
              backgroundColor: isDark
                ? `${tint}26`
                : `${tint}14`,
            },
          ]}
        >
          {icon}
        </View>
        <Text
          style={[
            styles.value,
            {
              color: colors.text,
              fontSize: typography.fontSize['2xl'],
              fontFamily: typography.fontFamily.bold,
            },
          ]}
        >
          {displayValue}
        </Text>
      </View>
      <Text
        numberOfLines={1}
        style={[
          styles.title,
          {
            color: colors.textSecondary,
            fontSize: typography.fontSize.xs,
            fontFamily: typography.fontFamily.medium,
          },
        ]}
      >
        {title}
      </Text>
    </Card>
  );
};

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 100,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  iconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  value: {
    letterSpacing: -0.5,
  },
  title: {
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
});
