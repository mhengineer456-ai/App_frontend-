import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, Animated, Easing, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useAuthStore } from '../../store/authStore';
import { queryClient } from '../../api/queryClient';
import { scansApi, materialsApi } from '../../api/endpoints';

export const SplashScreen: React.FC = () => {
  const loadInitialAuth = useAuthStore((s) => s.loadInitialAuth);
  const finishSplash = useAuthStore((s) => s.finishSplash);

  const [statusMessage, setStatusMessage] = useState('Initializing Enterprise Security...');

  // Animations
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.85)).current;
  const pulseRing1 = useRef(new Animated.Value(0)).current;
  const pulseRing2 = useRef(new Animated.Value(0)).current;
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    let isCancelled = false;

    // 1. Entrance animation (fade + scale spring)
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 700,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 6,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();

    // 2. Continuous pulse rings around the logo
    const createPulseAnim = (anim: Animated.Value, delay: number) => {
      return Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, {
            toValue: 1,
            duration: 2200,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      );
    };

    const pulse1 = createPulseAnim(pulseRing1, 0);
    const pulse2 = createPulseAnim(pulseRing2, 1100);
    pulse1.start();
    pulse2.start();

    // 3. Loading dots animation
    const dotsAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(dot1, { toValue: 1, duration: 250, useNativeDriver: true }),
        Animated.timing(dot2, { toValue: 1, duration: 250, useNativeDriver: true }),
        Animated.timing(dot3, { toValue: 1, duration: 250, useNativeDriver: true }),
        Animated.timing(dot1, { toValue: 0.3, duration: 250, useNativeDriver: true }),
        Animated.timing(dot2, { toValue: 0.3, duration: 250, useNativeDriver: true }),
        Animated.timing(dot3, { toValue: 0.3, duration: 250, useNativeDriver: true }),
      ])
    );
    dotsAnim.start();

    // 4. Auth & Data Prefetch Pipeline
    const runInitialization = async () => {
      const startTime = Date.now();

      try {
        const { user, isAuthenticated } = await loadInitialAuth();

        if (isAuthenticated && user) {
          if (!isCancelled) {
            setStatusMessage('Syncing live material tracking...');
          }

          // Warm React Query cache with tracking data in parallel
          const prefetchTasks = [
            queryClient.prefetchQuery({
              queryKey: ['tracking-summary'],
              queryFn: () => scansApi.getTrackingSummary(),
            }),
            queryClient.prefetchQuery({
              queryKey: ['supervisor-lots'],
              queryFn: () => materialsApi.getSupervisorLots(),
            }),
          ];

          // Wait for prefetch or max 2400ms timeout so app never blocks
          await Promise.race([
            Promise.allSettled(prefetchTasks),
            new Promise((resolve) => setTimeout(resolve, 2400)),
          ]);

          if (!isCancelled) {
            setStatusMessage('System Ready ✓');
          }
        }
      } catch {
        // Fallback gracefully on any storage or network failure
      }

      // Ensure minimum display duration of 1800ms for a premium visual experience
      const elapsed = Date.now() - startTime;
      const minDisplayTime = 1800;
      if (elapsed < minDisplayTime) {
        await new Promise((resolve) => setTimeout(resolve, minDisplayTime - elapsed));
      }

      if (!isCancelled) {
        // Smoothly fade out the splash screen before entering the app
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 300,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }).start(() => {
          finishSplash();
        });
      }
    };

    runInitialization();

    return () => {
      isCancelled = true;
      pulse1.stop();
      pulse2.stop();
      dotsAnim.stop();
    };
  }, [fadeAnim, scaleAnim, pulseRing1, pulseRing2, dot1, dot2, dot3, loadInitialAuth, finishSplash]);

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      <StatusBar style="light" />
      <LinearGradient
        colors={['#060D17', '#0F172A', '#1E3A8A']}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Decorative ambient background glows */}
      <View style={styles.ambientGlowTop} />
      <View style={styles.ambientGlowBottom} />

      <Animated.View
        style={[
          styles.content,
          {
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        {/* Pulsing Logo Halo */}
        <View style={styles.logoAnchor}>
          <Animated.View
            style={[
              styles.pulseRing,
              {
                opacity: pulseRing1.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: [0.6, 0.3, 0],
                }),
                transform: [
                  {
                    scale: pulseRing1.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 2.3],
                    }),
                  },
                ],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.pulseRing,
              {
                opacity: pulseRing2.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: [0.6, 0.3, 0],
                }),
                transform: [
                  {
                    scale: pulseRing2.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 2.3],
                    }),
                  },
                ],
              },
            ]}
          />

          {/* Main Logo Card */}
          <LinearGradient
            colors={['#2563EB', '#1D4ED8', '#1E40AF']}
            style={styles.logoCard}
          >
            <View style={styles.logoInnerBorder}>
              <Ionicons name="scan" size={44} color="#FFFFFF" />
            </View>
          </LinearGradient>
        </View>

        {/* Brand Titles */}
        <View style={styles.textContainer}>
          <View style={styles.badgePill}>
            <View style={styles.badgeDot} />
            <Text style={styles.badgeText}>REALTIME LOGISTICS ENGINE</Text>
          </View>

          <Text style={styles.brandTitle}>MaterialScan</Text>
          <Text style={styles.brandSubtitle}>Gate Inward • Store Collection • Supervisor Verify</Text>
        </View>
      </Animated.View>

      {/* Footer loading indicator & build info */}
      <View style={styles.footer}>
        <View style={styles.loadingDotsRow}>
          <Animated.View style={[styles.loadingDot, { opacity: dot1 }]} />
          <Animated.View style={[styles.loadingDot, { opacity: dot2 }]} />
          <Animated.View style={[styles.loadingDot, { opacity: dot3 }]} />
        </View>
        <Text style={styles.footerStatus}>{statusMessage}</Text>
        <Text style={styles.footerVersion}>v2.5 Enterprise Edition</Text>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#060D17',
    justifyContent: 'center',
    alignItems: 'center',
  },
  ambientGlowTop: {
    position: 'absolute',
    top: -80,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(37, 99, 235, 0.18)',
    filter: Platform.OS === 'web' ? 'blur(60px)' : undefined,
  },
  ambientGlowBottom: {
    position: 'absolute',
    bottom: -60,
    left: -60,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    filter: Platform.OS === 'web' ? 'blur(50px)' : undefined,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  logoAnchor: {
    width: 104,
    height: 104,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 28,
  },
  pulseRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderColor: '#60A5FA',
    backgroundColor: 'rgba(96, 165, 250, 0.08)',
  },
  logoCard: {
    width: 96,
    height: 96,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 16,
  },
  logoInnerBorder: {
    width: 84,
    height: 84,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  textContainer: {
    alignItems: 'center',
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.3)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    marginBottom: 14,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#34D399',
    marginRight: 6,
  },
  badgeText: {
    color: '#93C5FD',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  brandSubtitle: {
    color: 'rgba(203, 213, 225, 0.85)',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  footer: {
    position: 'absolute',
    bottom: 40,
    alignItems: 'center',
  },
  loadingDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  loadingDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#60A5FA',
  },
  footerStatus: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 4,
  },
  footerVersion: {
    color: 'rgba(148, 163, 184, 0.5)',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
});
