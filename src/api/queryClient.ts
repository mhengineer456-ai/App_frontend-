import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60, // 1 minute
      gcTime: 1000 * 60 * 30, // 30 minutes in memory
      retry: (failureCount, error: any) => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return false;
        }
        const status = error?.response?.status;
        if (status === 400 || status === 401 || status === 403 || status === 404) {
          return false;
        }
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
    },
  },
});
