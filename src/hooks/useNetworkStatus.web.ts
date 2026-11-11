import { useEffect, useState } from 'react';

/**
 * Web-specific network status hook.
 * Uses browser-native navigator.onLine and window online/offline events.
 * Completely eliminates NetInfo reachability polling to localhost:8081 (net::ERR_CONNECTION_REFUSED).
 */
export function useNetworkStatus(): {
  isConnected: boolean;
  isInternetReachable: boolean | null;
} {
  const [status, setStatus] = useState<{
    isConnected: boolean;
    isInternetReachable: boolean | null;
  }>({
    isConnected: typeof navigator !== 'undefined' ? (navigator.onLine ?? true) : true,
    isInternetReachable: true,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => setStatus({ isConnected: true, isInternetReachable: true });
    const handleOffline = () => setStatus({ isConnected: false, isInternetReachable: false });

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return status;
}

