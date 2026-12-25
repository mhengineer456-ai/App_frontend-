jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: {} },
}));

jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  getItemAsync: jest.fn().mockResolvedValue(null),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/utils/notifications', () => ({
  syncOneSignalUser: jest.fn().mockResolvedValue(undefined),
  initOneSignal: jest.fn(),
}));

import axios from 'axios';
import { apiClient } from '../src/api/client';
import { setMemoryTokens, getCachedAccessToken, onAuthFailure } from '../src/api/tokenStorage';
import { useAuthStore } from '../src/store/authStore';

describe('Axios Authentication & Auto-refresh Interceptor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setMemoryTokens('old_access_token', 'valid_refresh_token');
    onAuthFailure(() => {
      useAuthStore.getState().logout();
    });
    useAuthStore.setState({
      accessToken: 'old_access_token',
      refreshToken: 'valid_refresh_token',
      user: { id: 1, name: 'Test', email: 'test@example.com', role: 'user' },
      isAuthenticated: true,
      isLoading: false,
    });

    // Provide a dummy adapter so replayed requests resolve without network calls in tests
    apiClient.defaults.adapter = async (config) => ({
      data: { success: true },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    });
  });

  it('attaches Bearer access token to outgoing request headers', async () => {
    // @ts-expect-error accessing internal interceptor for unit testing
    const requestHandler = apiClient.interceptors.request.handlers[0].fulfilled;

    const config = await requestHandler({
      headers: {} as Record<string, string>,
      url: '/scans/my',
    } as any);

    expect(config.headers.Authorization).toBe('Bearer old_access_token');
  });

  it('triggers token refresh and updates store on 401 response', async () => {
    const mockPost = jest.spyOn(axios, 'post').mockResolvedValueOnce({
      data: {
        accessToken: 'new_access_token_123',
        refreshToken: 'new_refresh_token_456',
        user: { id: 1, name: 'Test', email: 'test@example.com', role: 'user' },
      },
    });

    const originalRequest = {
      url: '/scans/my',
      headers: { Authorization: 'Bearer old_access_token' },
    };

    // @ts-expect-error accessing internal interceptor error handler
    const responseErrorHandler = apiClient.interceptors.response.handlers[0].rejected;

    const fake401 = {
      config: originalRequest,
      response: { status: 401 },
    };

    if (responseErrorHandler) {
      await responseErrorHandler(fake401);
    }

    expect(mockPost).toHaveBeenCalledWith(
      expect.stringContaining('/auth/refresh'),
      { refreshToken: 'valid_refresh_token' },
      expect.any(Object)
    );

    expect(getCachedAccessToken()).toBe('new_access_token_123');

    mockPost.mockRestore();
  });

  it('logs out and clears auth state when token refresh fails with 401', async () => {
    const mockPost = jest.spyOn(axios, 'post').mockRejectedValueOnce({
      response: { status: 401, data: { error: { message: 'Refresh token expired' } } },
    });

    // @ts-expect-error accessing internal interceptor error handler
    const responseErrorHandler = apiClient.interceptors.response.handlers[0].rejected;

    const fake401 = {
      config: { url: '/scans/my', headers: { Authorization: 'Bearer old_access_token' } },
      response: { status: 401 },
    };

    if (responseErrorHandler) {
      await expect(responseErrorHandler(fake401)).rejects.toBeDefined();
    }

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().accessToken).toBeNull();

    mockPost.mockRestore();
  });
});
