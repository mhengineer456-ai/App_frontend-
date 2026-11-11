import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme';
import { Button } from './Button';

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
}) => {
  const { colors, typography, isDark } = useAppTheme();

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.iconContainer,
          {
            backgroundColor: isDark
              ? 'rgba(240, 68, 56, 0.16)'
              : 'rgba(240, 68, 56, 0.1)',
          },
        ]}
      >
        <Ionicons name="alert-circle-outline" size={36} color={colors.error} />
      </View>

      <Text
        style={[
          styles.title,
          {
            color: colors.text,
            fontSize: typography.fontSize.lg,
            fontFamily: typography.fontFamily.semiBold,
          },
        ]}
      >
        {title}
      </Text>

      <Text
        style={[
          styles.message,
          {
            color: colors.textSecondary,
            fontSize: typography.fontSize.sm,
            fontFamily: typography.fontFamily.regular,
          },
        ]}
      >
        {message}
      </Text>

      {onRetry ? (
        <View style={styles.buttonWrapper}>
          <Button
            label={retryLabel}
            onPress={onRetry}
            size="sm"
            variant="outline"
            icon={<Ionicons name="refresh-outline" size={16} color={colors.text} />}
          />
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  iconContainer: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 290,
  },
  buttonWrapper: {
    marginTop: 20,
  },
});
