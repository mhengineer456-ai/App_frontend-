import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  Image,
  Animated,
  Easing,
  ViewStyle,
} from 'react-native';

const BUBBLE_SVG_URL =
  'https://cdn.jsdelivr.net/npm/eos-icons@5.4.0/animated-svg/bubble_loading.svg';

interface BubbleLoadingProps {
  size?: number;
  color?: string;
  label?: string;
  style?: ViewStyle;
}

export const BubbleLoading: React.FC<BubbleLoadingProps> = ({
  size = 40,
  color = '#2563EB',
  label,
  style,
}) => {
  // 8 circles placed at 45 degree angles around radius R
  const animValues = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;

  useEffect(() => {
    // If not web, run 8 looped pulse animations with staggered delay
    if (Platform.OS === 'web') return;

    const animations = animValues.map((anim, index) => {
      return Animated.loop(
        Animated.sequence([
          Animated.delay(index * 125),
          Animated.timing(anim, {
            toValue: 1,
            duration: 350,
            easing: Easing.bezier(0.2, 0.2, 0.4, 0.8),
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration: 350,
            easing: Easing.bezier(0.2, 0.2, 0.4, 0.8),
            useNativeDriver: true,
          }),
          Animated.delay(Math.max(0, 1000 - (index * 125 + 700))),
        ])
      );
    });

    animations.forEach((a) => a.start());

    return () => {
      animations.forEach((a) => a.stop());
    };
  }, [animValues]);

  const radius = size * 0.38;
  const dotSize = Math.max(size * 0.18, 4);

  return (
    <View style={[styles.container, style]}>
      <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
        {Platform.OS === 'web' ? (
          // Web direct SVG image load from cdn.jsdelivr.net
          <Image
            source={{ uri: BUBBLE_SVG_URL }}
            style={{ width: size, height: size }}
            resizeMode="contain"
          />
        ) : (
          // Native 8-bubble animated circular loader
          <View style={{ width: size, height: size, position: 'relative' }}>
            {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, idx) => {
              const rad = (angle * Math.PI) / 180;
              const cx = size / 2 + radius * Math.cos(rad) - dotSize / 2;
              const cy = size / 2 + radius * Math.sin(rad) - dotSize / 2;

              const scale = animValues[idx].interpolate({
                inputRange: [0, 1],
                outputRange: [0.25, 1.3],
              });

              const opacity = animValues[idx].interpolate({
                inputRange: [0, 1],
                outputRange: [0.2, 1],
              });

              return (
                <Animated.View
                  key={idx}
                  style={[
                    styles.dot,
                    {
                      width: dotSize,
                      height: dotSize,
                      borderRadius: dotSize / 2,
                      backgroundColor: color,
                      left: cx,
                      top: cy,
                      opacity,
                      transform: [{ scale }],
                    },
                  ]}
                />
              );
            })}
          </View>
        )}
      </View>
      {label ? <Text style={[styles.label, { color }]}>{label}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
  },
  label: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
