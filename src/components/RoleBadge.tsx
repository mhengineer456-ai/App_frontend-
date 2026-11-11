import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { UserRole } from '../api/types';
import { useAppTheme } from '../theme';

interface RoleBadgeProps {
  role: UserRole;
  size?: 'sm' | 'md';
}

export const RoleBadge: React.FC<RoleBadgeProps> = ({ role, size = 'sm' }) => {
  const { colors, typography, isDark } = useAppTheme();
  const isSmall = size === 'sm';

  let label = 'Operator';
  let bg = isDark ? 'rgba(148, 163, 184, 0.16)' : '#F1F5F9';
  let fg = colors.textSecondary;

  if (role === 'admin') {
    label = 'Admin';
    bg = colors.primaryContainer;
    fg = colors.onPrimaryContainer;
  } else if (role === 'gate') {
    label = 'Gate Security';
    bg = isDark ? 'rgba(16, 185, 129, 0.2)' : '#D1FAE5';
    fg = isDark ? '#34D399' : '#065F46';
  } else if (role === 'supervisor') {
    label = 'Supervisor';
    bg = isDark ? 'rgba(2, 132, 199, 0.2)' : '#E0F2FE';
    fg = isDark ? '#38BDF8' : '#0369A1';
  }

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`Role: ${label}`}
      style={[
        styles.badge,
        {
          backgroundColor: bg,
          paddingVertical: isSmall ? 2 : 4,
          paddingHorizontal: isSmall ? 8 : 10,
        },
      ]}
    >
      <Text
        style={[
          styles.text,
          {
            color: fg,
            fontSize: isSmall ? typography.fontSize.xs : typography.fontSize.sm,
            fontFamily: typography.fontFamily.semiBold,
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    borderRadius: 9999,
    alignSelf: 'flex-start',
  },
  text: {
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
