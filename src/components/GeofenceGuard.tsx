import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme';
import { notificationsApi } from '../api/endpoints';
import { getStoredAccessToken } from '../api/tokenStorage';
import { socketService } from '../services/socketService';

export const FACTORY_LAT = 30.9544842;
export const FACTORY_LNG = 75.8577513;
export const ALLOWED_RADIUS_METERS = 800;

export function getDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

type GeofenceStatus = 'checking' | 'allowed' | 'outside' | 'denied' | 'mocked' | 'error';

export const GeofenceGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { colors, isDark } = useAppTheme();
  const [status, setStatus] = useState<GeofenceStatus>('checking');
  const statusRef = React.useRef<GeofenceStatus>('checking');
  const isCheckingRef = React.useRef<boolean>(false);
  const lastCheckAtRef = React.useRef<number>(0);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const updateStatus = useCallback((next: GeofenceStatus, dist: number | null = null) => {
    statusRef.current = next;
    setStatus((prev) => (prev === next ? prev : next));
    if (next === 'allowed' || next === 'outside' || next === 'denied' || next === 'mocked') {
      const inside = next === 'allowed';
      socketService.setInCompanyStatus(inside);
      getStoredAccessToken()
        .then((tok) => {
          if (tok) {
            notificationsApi.updateLocationStatus({ insideCompany: inside, distanceMeters: dist }).catch(() => {});
          }
        })
        .catch(() => {});
    }
  }, []);

  const checkLocation = useCallback(async (silent = false) => {
    if (isCheckingRef.current) return;
    const now = Date.now();
    // Throttle background/silent checks to at most once every 60 seconds
    if (silent && now - lastCheckAtRef.current < 60000) {
      return;
    }

    isCheckingRef.current = true;
    lastCheckAtRef.current = now;
    if (!silent) {
      updateStatus('checking');
      setErrorMsg('');
    }

    try {
      if (Platform.OS === 'web') {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          if (!silent || statusRef.current !== 'allowed') {
            updateStatus('error');
            setErrorMsg('Geolocation is not supported in this browser.');
          }
          return;
        }
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 10000,
            maximumAge: 60000,
          });
        });
        const dist = Math.round(
          getDistanceMeters(pos.coords.latitude, pos.coords.longitude, FACTORY_LAT, FACTORY_LNG)
        );
        const limit = statusRef.current === 'allowed' ? ALLOWED_RADIUS_METERS + 50 : ALLOWED_RADIUS_METERS;
        const nextStatus: GeofenceStatus = dist <= limit ? 'allowed' : 'outside';
        if (!silent || nextStatus !== 'allowed') {
          setDistanceMeters(dist);
        }
        updateStatus(nextStatus, dist);
        return;
      }

      const { status: permStatus } = await Location.requestForegroundPermissionsAsync();
      if (permStatus !== 'granted') {
        updateStatus('denied');
        return;
      }

      // Fast path: check cached last-known position first so app opens instantly
      const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 120000 }).catch(() => null);
      if (lastKnown && !(lastKnown as any).mocked) {
        const fastDist = Math.round(
          getDistanceMeters(lastKnown.coords.latitude, lastKnown.coords.longitude, FACTORY_LAT, FACTORY_LNG)
        );
        if (fastDist <= ALLOWED_RADIUS_METERS && statusRef.current === 'checking') {
          updateStatus('allowed');
        }
      }

      let loc = await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);

      if (!loc) {
        loc =
          lastKnown ||
          (await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Low,
          }).catch(() => null)) ||
          (await Location.getLastKnownPositionAsync().catch(() => null));
      }

      if (!loc) {
        if (!silent || statusRef.current !== 'allowed') {
          updateStatus('error');
          setErrorMsg('Unable to get GPS location. Please turn on device GPS / Location.');
        }
        return;
      }

      if ((loc as any).mocked) {
        updateStatus('mocked');
        return;
      }

      const dist = Math.round(
        getDistanceMeters(loc.coords.latitude, loc.coords.longitude, FACTORY_LAT, FACTORY_LNG)
      );
      const limit = statusRef.current === 'allowed' ? ALLOWED_RADIUS_METERS + 50 : ALLOWED_RADIUS_METERS;
      const nextStatus: GeofenceStatus = dist <= limit ? 'allowed' : 'outside';
      if (!silent || nextStatus !== 'allowed') {
        setDistanceMeters(dist);
      }
      updateStatus(nextStatus, dist);
    } catch (err: any) {
      if (err?.code === 1) {
        updateStatus('denied');
      } else if (!silent || statusRef.current !== 'allowed') {
        updateStatus('error');
        setErrorMsg(err?.message || 'Unable to verify your location.');
      }
    } finally {
      isCheckingRef.current = false;
    }
  }, [updateStatus]);

  useEffect(() => {
    checkLocation(false);

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkLocation(true);
      }
    });

    // Check location every 30 minutes to gate notifications & company access
    const interval = setInterval(() => {
      checkLocation(true);
    }, 30 * 60 * 1000);

    return () => {
      sub.remove();
      clearInterval(interval);
    };
  }, [checkLocation]);

  return (
    <View style={{ flex: 1 }}>
      {children}

      {status !== 'allowed' && (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.container,
            { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', zIndex: 9999 },
          ]}
        >
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: status === 'checking' ? colors.border : '#FCA5A5',
          },
        ]}
      >
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor:
                status === 'checking' ? 'rgba(37, 99, 235, 0.12)' : 'rgba(220, 38, 38, 0.12)',
            },
          ]}
        >
          {status === 'checking' ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : (
            <Ionicons name="location-outline" size={38} color="#DC2626" />
          )}
        </View>

        <Text style={[styles.title, { color: colors.text }]}>
          {status === 'checking'
            ? 'Verifying Factory Location...'
            : status === 'outside'
              ? 'Outside Factory Range'
              : status === 'mocked'
                ? 'Mock Location Blocked'
                : status === 'denied'
                  ? 'Location Permission Required'
                  : 'Location Check Failed'}
        </Text>

        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {status === 'checking'
            ? `Checking GPS distance from factory (allowed within ${ALLOWED_RADIUS_METERS}m)...`
            : status === 'outside'
              ? `This app only works within ${ALLOWED_RADIUS_METERS}m of the factory.\nYour distance: ${distanceMeters?.toLocaleString() ?? '?'}m away.`
              : status === 'mocked'
                ? 'Fake / mock GPS apps are not allowed. Turn off mock location to continue.'
                : status === 'denied'
                  ? `Please allow Location permission so we can verify you are within ${ALLOWED_RADIUS_METERS}m of the factory.`
                  : errorMsg || 'Turn on GPS / Location and try again.'}
        </Text>

        {status !== 'checking' && (
          <View style={styles.actions}>
            <Pressable
              onPress={() => checkLocation(false)}
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            >
              <Ionicons name="refresh" size={16} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Retry Location Check</Text>
            </Pressable>

            {status === 'denied' && Platform.OS !== 'web' && (
              <Pressable
                onPress={() => Linking.openSettings().catch(() => {})}
                style={[styles.secondaryBtn, { borderColor: colors.border }]}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Open Settings</Text>
              </Pressable>
            )}
          </View>
        )}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    gap: 10,
    marginTop: 8,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
