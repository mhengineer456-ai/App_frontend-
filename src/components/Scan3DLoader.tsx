import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface Scan3DLoaderProps {
  visible: boolean;
  code?: string | null;
  title?: string;
  subtitle?: string;
}

/**
 * 3D-style gyroscope / orbital loading overlay displayed after a QR/barcode
 * is captured while fetching PO/RGP details from the backend.
 */
export const Scan3DLoader: React.FC<Scan3DLoaderProps> = ({
  visible,
  code,
  title = 'Fetching Order Details...',
  subtitle = 'Checking PO / RGP & gate status',
}) => {
  const spinOuter = useRef(new Animated.Value(0)).current;
  const spinInner = useRef(new Animated.Value(0)).current;
  const pulseCore = useRef(new Animated.Value(0)).current;
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;

    spinOuter.setValue(0);
    spinInner.setValue(0);
    pulseCore.setValue(0);
    shimmer.setValue(0);

    const outerLoop = Animated.loop(
      Animated.timing(spinOuter, {
        toValue: 1,
        duration: 1500,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const innerLoop = Animated.loop(
      Animated.timing(spinInner, {
        toValue: 1,
        duration: 1100,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseCore, {
          toValue: 1,
          duration: 650,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseCore, {
          toValue: 0,
          duration: 650,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    const shimmerLoop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: 1200,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );

    outerLoop.start();
    innerLoop.start();
    pulseLoop.start();
    shimmerLoop.start();

    return () => {
      outerLoop.stop();
      innerLoop.stop();
      pulseLoop.stop();
      shimmerLoop.stop();
    };
  }, [visible, spinOuter, spinInner, pulseCore, shimmer]);

  if (!visible) return null;

  const outerRotateZ = spinOuter.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const innerRotateZ = spinInner.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });

  const coreScale = pulseCore.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1.08],
  });

  const coreRotateY = pulseCore.interpolate({
    inputRange: [0, 1],
    outputRange: ['-16deg', '16deg'],
  });

  const shimmerTranslateX = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [-120, 220],
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {/* 3D Orbital Gyroscope Stage */}
          <View style={styles.stage}>
            {/* Ambient Glow Halo */}
            <Animated.View
              style={[
                styles.halo,
                { transform: [{ scale: coreScale }] },
              ]}
            />

            {/* Outer 3D Tilted Orbital Ring */}
            <Animated.View
              style={[
                styles.outerRing,
                {
                  transform: [
                    { perspective: 800 },
                    { rotateX: '58deg' },
                    { rotateY: '-18deg' },
                    { rotateZ: outerRotateZ },
                  ],
                },
              ]}
            />

            {/* Inner 3D Counter-Rotating Orbital Ring */}
            <Animated.View
              style={[
                styles.innerRing,
                {
                  transform: [
                    { perspective: 800 },
                    { rotateX: '-52deg' },
                    { rotateY: '26deg' },
                    { rotateZ: innerRotateZ },
                  ],
                },
              ]}
            />

            {/* 3D Floating Center Cube/Badge */}
            <Animated.View
              style={[
                styles.coreCube,
                {
                  transform: [
                    { perspective: 700 },
                    { rotateY: coreRotateY },
                    { scale: coreScale },
                  ],
                },
              ]}
            >
              <Ionicons name="qr-code-outline" size={28} color="#FFFFFF" />
            </Animated.View>
          </View>

          {code ? (
            <View style={styles.codePill}>
              <Ionicons name="checkmark-circle" size={14} color="#34D399" />
              <Text style={styles.codePillText} numberOfLines={1}>
                {code}
              </Text>
            </View>
          ) : null}

          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          {/* Animated Progress Bar */}
          <View style={styles.progressTrack}>
            <Animated.View
              style={[
                styles.progressBar,
                { transform: [{ translateX: shimmerTranslateX }] },
              ]}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    borderRadius: 24,
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
    ...Platform.select({
      ios: {
        shadowColor: '#2563EB',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.4,
        shadowRadius: 24,
      },
      android: {
        elevation: 16,
      },
    }),
  },
  stage: {
    width: 120,
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  halo: {
    position: 'absolute',
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: 'rgba(37, 99, 235, 0.24)',
  },
  outerRing: {
    position: 'absolute',
    width: 108,
    height: 108,
    borderRadius: 54,
    borderWidth: 3,
    borderColor: 'transparent',
    borderTopColor: '#38BDF8',
    borderRightColor: '#3B82F6',
  },
  innerRing: {
    position: 'absolute',
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 3,
    borderColor: 'transparent',
    borderBottomColor: '#34D399',
    borderLeftColor: '#60A5FA',
  },
  coreCube: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: '#2563EB',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    ...Platform.select({
      ios: {
        shadowColor: '#38BDF8',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.55,
        shadowRadius: 12,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 12,
    maxWidth: '100%',
  },
  codePillText: {
    color: '#A7F3D0',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 4,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    marginBottom: 18,
  },
  progressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(148, 163, 184, 0.18)',
    overflow: 'hidden',
  },
  progressBar: {
    width: 110,
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#38BDF8',
  },
});
