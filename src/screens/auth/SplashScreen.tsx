import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../store/authStore';
import { palette } from '../../theme/colors';

export const SplashScreen: React.FC = () => {
  const loadInitialAuth = useAuthStore((s) => s.loadInitialAuth);

  useEffect(() => {
    // Check stored tokens and onboarding state
    const timer = setTimeout(() => {
      loadInitialAuth();
    }, 1000);

    return () => clearTimeout(timer);
  }, [loadInitialAuth]);

  return (
    <LinearGradient
      colors={[palette.primary, palette.primaryDeep]}
      style={styles.container}
    >
      <View style={styles.content}>
        <View style={styles.logoContainer}>
          <Ionicons name="qr-code-outline" size={48} color={palette.primary} />
        </View>
        <Text style={styles.appName}>MaterialScan</Text>
        <Text style={styles.tagline}>Scan. Track. Stay informed.</Text>
      </View>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    alignItems: 'center',
  },
  logoContainer: {
    width: 88,
    height: 88,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  appName: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  tagline: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 16,
    fontWeight: '500',
  },
});
