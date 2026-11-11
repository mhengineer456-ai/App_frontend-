import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ScanStatus } from '../api/types';
import { useAppTheme } from '../theme';
import { getStatusStyle } from '../utils/status';

interface StatusChipProps {
  status: ScanStatus;
  size?: 'sm' | 'md';
}

export const StatusChip: React.FC<StatusChipProps> = ({ status, size = 'md' }) => {
  const { isDark, typography } = useAppTheme();
  const style = getStatusStyle(status, isDark);

  const isSmall = size === 'sm';

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`Status: ${style.label}`}
      style={[
        styles.chip,
        {
          backgroundColor: style.bg,
          paddingVertical: isSmall ? 3 : 5,
          paddingHorizontal: isSmall ? 8 : 10,
          borderRadius: 9999,
        },
      ]}
    >
      <View
        style={[
          styles.dot,
          {
            backgroundColor: style.fg,
            width: isSmall ? 6 : 7,
            height: isSmall ? 6 : 7,
          },
        ]}
      />
      <Text
        style={[
          styles.label,
          {
            color: style.fg,
            fontSize: isSmall ? typography.fontSize.xs : typography.fontSize.sm,
            fontFamily: typography.fontFamily.medium,
          },
        ]}
      >
        {style.label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  dot: {
    borderRadius: 9999,
    marginRight: 6,
  },
  label: {
    letterSpacing: 0.1,
  },
});
