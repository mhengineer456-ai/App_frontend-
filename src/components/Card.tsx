import React from 'react';
import { View, StyleSheet, ViewStyle, StyleProp } from 'react-native';
import { useAppTheme } from '../theme';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'elevated' | 'outlined' | 'subtle';
  padding?: number;
}

export const Card: React.FC<CardProps> = ({
  children,
  style,
  variant = 'elevated',
  padding = 16,
}) => {
  const { colors, borderRadius, shadows, isDark } = useAppTheme();

  const getVariantStyle = (): ViewStyle => {
    switch (variant) {
      case 'outlined':
        return {
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        };
      case 'subtle':
        return {
          backgroundColor: colors.surfaceSubtle,
          borderWidth: isDark ? 1 : 0,
          borderColor: colors.border,
        };
      case 'elevated':
      default:
        return {
          backgroundColor: colors.surface,
          ...(isDark
            ? {
                borderWidth: 1,
                borderColor: colors.border,
                ...shadows.cardDark,
              }
            : shadows.cardLight),
        };
    }
  };

  return (
    <View
      style={[
        styles.base,
        {
          borderRadius: borderRadius.lg,
          padding,
        },
        getVariantStyle(),
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
});
