import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme';

export type ToastType = 'success' | 'error' | 'info';

interface ToastOptions {
  message: string;
  type?: ToastType;
  duration?: number;
}

interface ToastContextType {
  showToast: (options: ToastOptions | string) => void;
}

const ToastContext = createContext<ToastContextType>({
  showToast: () => {},
});

export const useToast = () => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const insets = useSafeAreaInsets();
  const { colors, typography, borderRadius } = useAppTheme();
  const [toast, setToast] = useState<ToastOptions | null>(null);

  const translateY = useRef(new Animated.Value(-100)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const hideToast = useCallback(() => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -100,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setToast(null);
    });
  }, [opacity, translateY]);

  const showToast = useCallback(
    (options: ToastOptions | string) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }

      const toastData: ToastOptions =
        typeof options === 'string' ? { message: options, type: 'info' } : options;

      setToast(toastData);

      Animated.parallel([
        Animated.timing(translateY, {
          toValue: insets.top + 10,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start();

      timerRef.current = setTimeout(() => {
        hideToast();
      }, toastData.duration || 3500);
    },
    [hideToast, insets.top, opacity, translateY]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const getToastColors = () => {
    if (!toast) return { bg: colors.surface, icon: 'information-circle', color: colors.primary };
    switch (toast.type) {
      case 'success':
        return {
          bg: '#12B76A',
          icon: 'checkmark-circle' as const,
          color: '#FFFFFF',
        };
      case 'error':
        return {
          bg: '#F04438',
          icon: 'alert-circle' as const,
          color: '#FFFFFF',
        };
      case 'info':
      default:
        return {
          bg: colors.primary,
          icon: 'information-circle' as const,
          color: '#FFFFFF',
        };
    }
  };

  const styleConfig = getToastColors();

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast ? (
        <Animated.View
          style={[
            styles.container,
            {
              borderRadius: borderRadius.md,
              backgroundColor: styleConfig.bg,
              transform: [{ translateY }],
              opacity,
            },
          ]}
        >
          <Ionicons
            name={styleConfig.icon as keyof typeof Ionicons.glyphMap}
            size={20}
            color={styleConfig.color}
            style={styles.icon}
          />
          <Text
            numberOfLines={2}
            style={[
              styles.text,
              {
                color: styleConfig.color,
                fontSize: typography.fontSize.sm,
                fontFamily: typography.fontFamily.medium,
              },
            ]}
          >
            {toast.message}
          </Text>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    zIndex: 99999,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
  },
  icon: {
    marginRight: 10,
  },
  text: {
    flex: 1,
    lineHeight: 18,
  },
});
