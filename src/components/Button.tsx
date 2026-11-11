import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useAppTheme } from '../theme';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
}

export const Button: React.FC<ButtonProps> = ({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  iconPosition = 'left',
  style,
  labelStyle,
  accessibilityLabel,
}) => {
  const { colors, typography, borderRadius } = useAppTheme();

  const isDisabled = disabled || loading;

  const getHeight = (): number => {
    switch (size) {
      case 'sm':
        return 40;
      case 'lg':
        return 56;
      case 'md':
      default:
        return 50; // min 48px tap target
    }
  };

  const getVariantStyles = (): { container: ViewStyle; text: TextStyle } => {
    switch (variant) {
      case 'secondary':
        return {
          container: {
            backgroundColor: colors.primaryContainer,
          },
          text: {
            color: colors.onPrimaryContainer,
          },
        };
      case 'outline':
        return {
          container: {
            backgroundColor: 'transparent',
            borderWidth: 1.5,
            borderColor: colors.border,
          },
          text: {
            color: colors.text,
          },
        };
      case 'danger':
        return {
          container: {
            backgroundColor: colors.error,
          },
          text: {
            color: '#FFFFFF',
          },
        };
      case 'ghost':
        return {
          container: {
            backgroundColor: 'transparent',
          },
          text: {
            color: colors.primary,
          },
        };
      case 'primary':
      default:
        return {
          container: {
            backgroundColor: colors.primary,
          },
          text: {
            color: '#FFFFFF',
          },
        };
    }
  };

  const { container: variantContainer, text: variantText } = getVariantStyles();

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        {
          height: getHeight(),
          borderRadius: borderRadius.md,
          opacity: isDisabled ? 0.55 : pressed ? 0.88 : 1,
        },
        variantContainer,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variantText.color as string}
        />
      ) : (
        <View style={styles.content}>
          {icon && iconPosition === 'left' ? (
            <View style={styles.iconLeft}>{icon}</View>
          ) : null}
          <Text
            style={[
              styles.text,
              {
                fontSize: size === 'sm' ? typography.fontSize.sm : typography.fontSize.base,
                fontFamily: typography.fontFamily.semiBold,
              },
              variantText,
              labelStyle,
            ]}
          >
            {label}
          </Text>
          {icon && iconPosition === 'right' ? (
            <View style={styles.iconRight}>{icon}</View>
          ) : null}
        </View>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    minHeight: 48,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    textAlign: 'center',
  },
  iconLeft: {
    marginRight: 8,
  },
  iconRight: {
    marginLeft: 8,
  },
});
