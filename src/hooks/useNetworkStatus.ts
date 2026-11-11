import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import NetInfo, { NetInfoState } from '@react-native-community/netinfo';

// Configure NetInfo on native with reliable public 204 endpoint to prevent any localhost:8081 poll
if (Platform.OS !== 'web') {
  NetInfo.configure({
    reachabilityUrl: 'https://clients3.google.com/generate_204',
    reachabilityTest: async (response) => response.status === 204,
    reachabilityLongTimeout: 60 * 1000,
    reachabilityShortTimeout: 15 * 1000,
    reachabilityRequestTimeout: 5 * 1000,
  });
}

export function useNetworkStatus(): {
  isConnected: boolean;
  isInternetReachable: boolean | null;
} {
  const [status, setStatus] = useState<{
    isConnected: boolean;
    isInternetReachable: boolean | null;
  }>({
    isConnected: true,
    isInternetReachable: true,
  });

  useEffect(() => {
    if (Platform.OS === 'web') {
      const handleOnline = () => setStatus({ isConnected: true, isInternetReachable: true });
      const handleOffline = () => setStatus({ isConnected: false, isInternetReachable: false });

      if (typeof window !== 'undefined') {
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
          window.removeEventListener('online', handleOnline);
          window.removeEventListener('offline', handleOffline);
        };
      }
      return;
    }

    const unsubscribe = NetInfo.addEventListener((state: NetInfoState) => {
      setStatus({
        isConnected: state.isConnected ?? true,
        isInternetReachable: state.isInternetReachable ?? true,
      });
    });

    return () => {
      unsubscribe();
    };
  }, []);

  return status;
}
