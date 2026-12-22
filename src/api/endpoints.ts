import { apiClient } from './client';
import {
  AdminScansResponse,
  AuthResponse,
  ComponentLotItem,
  ComponentLotsResponse,
  CreateScanPayload,
  CreateScanResponse,
  CreateUserPayload,
  CreateUserResponse,
  DashboardSummaryResponse,
  MaterialDetailResponse,
  MaterialLookupResponse,
  MyScansResponse,
  NotificationsResponse,
  ScanStatus,
  UpdatePasswordResponse,
  User,
  UserNotificationSettings,
  UserRole,
  UsersResponse,
} from './types';

export const authApi = {
  register: async (payload: { name: string; email: string; password: string; role?: UserRole; secretKey?: string }): Promise<AuthResponse> => {
    const res = await apiClient.post<AuthResponse>('/auth/register', payload);
    return res.data;
  },

  login: async (payload: { email: string; password: string }): Promise<AuthResponse> => {
    const res = await apiClient.post<AuthResponse>('/auth/login', payload);
    return res.data;
  },

  logout: async (refreshToken?: string | null): Promise<{ ok: boolean }> => {
    const res = await apiClient.post<{ ok: boolean }>('/auth/logout', { refreshToken });
    return res.data;
  },

  getMe: async (): Promise<{ user: User }> => {
    const res = await apiClient.get<{ user: User }>('/auth/me');
    return res.data;
  },

  changePassword: async (payload: { currentPassword: string; newPassword: string }): Promise<{ ok: boolean }> => {
    const res = await apiClient.patch<{ ok: boolean }>('/auth/password', payload);
    return res.data;
  },

  switchRole: async (role: UserRole): Promise<AuthResponse> => {
    const res = await apiClient.post<AuthResponse>('/auth/switch-role', { role });
    return res.data;
  },
};

export const scansApi = {
  createScan: async (payload: CreateScanPayload): Promise<CreateScanResponse> => {
    const res = await apiClient.post<CreateScanResponse>('/scans', payload);
    return res.data;
  },

  getMyScans: async (params?: {
    status?: ScanStatus;
    page?: number;
    limit?: number;
  }): Promise<MyScansResponse> => {
    const res = await apiClient.get<MyScansResponse>('/scans/my', { params });
    return res.data;
  },

  getAdminScans: async (params?: {
    q?: string;
    status?: ScanStatus;
    userId?: number;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }): Promise<AdminScansResponse> => {
    const res = await apiClient.get<AdminScansResponse>('/scans', { params });
    return res.data;
  },

  getAuditLogs: async (params?: {
    eventType?: string;
    lotNumber?: string;
    userId?: number;
    page?: number;
    limit?: number;
  }): Promise<{ items: any[]; total: number; page: number; hasMore: boolean }> => {
    const res = await apiClient.get('/scans/audit', { params });
    return res.data;
  },

  getTrackingSummary: async (): Promise<import('./types').TrackingSummaryResponse> => {
    const res = await apiClient.get<import('./types').TrackingSummaryResponse>('/scans/tracking-summary');
    return res.data;
  },

  getScannerDetails: async (params?: {
    q?: string;
    status?: 'pending' | 'complete';
    billType?: 'PO' | 'DORI_PO' | 'ZIP_PO' | 'RGP' | 'OTHER';
    page?: number;
    limit?: number;
  }): Promise<{ items: any[]; page: number; hasMore: boolean }> => {
    const res = await apiClient.get('/scans/scanner-details', { params });
    return res.data;
  },

  closePo: async (poNumber: string, reason?: string): Promise<{ success: boolean; message: string }> => {
    const res = await apiClient.post('/scans/close-po', { poNumber, reason });
    return res.data;
  },

  closeRgp: async (rgpNo: string, reason?: string): Promise<{ success: boolean; message: string }> => {
    const res = await apiClient.post('/scans/close-rgp', { rgpNo, reason });
    return res.data;
  },

  forceClose: async (payload: {
    docNumber: string;
    docType?: 'AUTO' | 'PO' | 'ZIP' | 'DORI' | 'RGP';
    reason?: string;
  }): Promise<{ success: boolean; docType: string; docNumber: string; addedStages: number; message: string }> => {
    const res = await apiClient.post('/scans/force-close', payload);
    return res.data;
  },

  getSheetCompare: async (limit = 200, date?: string): Promise<{
    total: number;
    syncedCount: number;
    outOfSyncCount: number;
    items: Array<{
      id: number;
      billNo: string;
      docType: string;
      scanStage: string;
      mysqlStatus: string;
      scannedByName: string;
      scannedAt: string;
      note: string;
      sheetFound: boolean;
      sheetRef: string | null;
      sheetStatus: string;
      sheetGateInfo: string;
      sheetReceivedInfo: string;
      sheetUpdatedAt: string;
      inSync: boolean;
      mismatchReason: string;
    }>;
  }> => {
    const res = await apiClient.get('/scans/sheet-compare', {
      params: date ? { limit, date } : { limit },
    });
    return res.data;
  },

  syncSheetOne: async (payload: {
    billNo?: string;
    docType?: string;
    scanStage?: string;
    scannedByName?: string;
    status?: string;
    note?: string;
    items?: any[];
  }): Promise<{ success: boolean; message: string; ok?: boolean; response?: string; error?: string }> => {
    const res = await apiClient.post('/scans/sheet-sync-one', payload);
    return res.data;
  },

  getOperatorNames: async (): Promise<{
    items: Array<{ id: number; name: string; role: string }>;
    names: string[];
  }> => {
    const res = await apiClient.get('/scans/operator-names');
    return res.data;
  },

  addOperatorName: async (name: string, role = 'gate'): Promise<{
    ok: boolean;
    items: Array<{ id: number; name: string; role: string }>;
    names: string[];
  }> => {
    const res = await apiClient.post('/scans/operator-names', { name, role });
    return res.data;
  },

  deleteOperatorName: async (id: number): Promise<{
    ok: boolean;
    items: Array<{ id: number; name: string; role: string }>;
    names: string[];
  }> => {
    const res = await apiClient.delete(`/scans/operator-names/${id}`);
    return res.data;
  },
};

export const materialsApi = {
  lookup: async (lot: string): Promise<MaterialLookupResponse> => {
    const res = await apiClient.get<MaterialLookupResponse>('/materials/lookup', { params: { lot } });
    return res.data;
  },

  refreshSheets: async (): Promise<{
    ok: boolean;
    synced: { old_rgp: number; old_purchase_orders: number; old_doori: number; old_zip: number };
    durationMs: number;
  }> => {
    const res = await apiClient.post('/materials/refresh-sheets', {}, { timeout: 60000 });
    return res.data;
  },

  searchRgp: async (query: string): Promise<{ matches: import('./types').RgpSearchMatch[] }> => {
    const res = await apiClient.get<{ matches: import('./types').RgpSearchMatch[] }>('/materials/search-rgp', {
      params: { q: query },
    });
    return res.data;
  },

  getSupervisorLots: async (): Promise<{ items: Array<{ lotNumber: string; supervisor: string; fabric?: string; garmentType?: string; style?: string; brand?: string; cuttingQty?: number }> }> => {
    const res = await apiClient.get('/materials/supervisor-lots');
    return res.data;
  },

  getDetail: async (lot: string): Promise<MaterialDetailResponse> => {
    const res = await apiClient.get<MaterialDetailResponse>(`/materials/${encodeURIComponent(lot)}`);
    return res.data;
  },
};

export const dashboardApi = {
  getSummary: async (date?: string): Promise<DashboardSummaryResponse> => {
    const res = await apiClient.get<DashboardSummaryResponse>('/dashboard/summary', {
      params: date ? { date } : undefined,
    });
    return res.data;
  },
};

export const usersApi = {
  getUsers: async (): Promise<UsersResponse> => {
    const res = await apiClient.get<UsersResponse>('/users');
    return res.data;
  },

  createUser: async (payload: CreateUserPayload): Promise<CreateUserResponse> => {
    const res = await apiClient.post<CreateUserResponse>('/users', payload);
    return res.data;
  },

  updatePassword: async (id: number, password?: string): Promise<UpdatePasswordResponse> => {
    const res = await apiClient.patch<UpdatePasswordResponse>(`/users/${id}/password`, { password });
    return res.data;
  },

  updateRole: async (id: number, role: UserRole): Promise<{ ok: boolean }> => {
    const res = await apiClient.patch<{ ok: boolean }>(`/users/${id}/role`, { role });
    return res.data;
  },

  updateDepartment: async (id: number, department: string | null): Promise<{ ok: boolean; department: string | null }> => {
    const res = await apiClient.patch<{ ok: boolean; department: string | null }>(`/users/${id}/department`, { department });
    return res.data;
  },

  updateActive: async (id: number, isActive: boolean): Promise<{ ok: boolean }> => {
    const res = await apiClient.patch<{ ok: boolean }>(`/users/${id}/active`, { isActive });
    return res.data;
  },

  deleteUser: async (id: number): Promise<{ ok: boolean; deletedId: number; message: string }> => {
    const res = await apiClient.delete<{ ok: boolean; deletedId: number; message: string }>(`/users/${id}?force=true`);
    return res.data;
  },
};

export const notificationsApi = {
  getNotifications: async (limit = 50): Promise<NotificationsResponse> => {
    const res = await apiClient.get<NotificationsResponse>('/notifications', { params: { limit } });
    return res.data;
  },

  markRead: async (id: number): Promise<{ ok: boolean }> => {
    const res = await apiClient.patch<{ ok: boolean }>(`/notifications/${id}/read`);
    return res.data;
  },

  markAllRead: async (): Promise<{ ok: boolean }> => {
    const res = await apiClient.patch<{ ok: boolean }>('/notifications/read-all');
    return res.data;
  },

  registerFcmToken: async (token: string, platform?: string, deviceName?: string): Promise<{ ok: boolean }> => {
    const res = await apiClient.post<{ ok: boolean }>('/notifications/fcm-token', { token, platform, deviceName });
    return res.data;
  },

  unregisterFcmToken: async (token?: string | null): Promise<{ ok: boolean }> => {
    const res = await apiClient.post<{ ok: boolean }>('/notifications/fcm-token/unregister', { token: token || null });
    return res.data;
  },

  deleteNotification: async (id: number): Promise<{ ok: boolean }> => {
    const res = await apiClient.delete<{ ok: boolean }>(`/notifications/${id}`);
    return res.data;
  },

  clearAllNotifications: async (): Promise<{ ok: boolean; deletedCount: number }> => {
    const res = await apiClient.delete<{ ok: boolean; deletedCount: number }>('/notifications/clear-all');
    return res.data;
  },

  createNotification: async (payload: {
    role?: 'supervisor' | 'gate' | 'store' | 'admin' | 'user';
    title: string;
    message: string;
    lotNumber?: string;
  }): Promise<{ ok: boolean }> => {
    const res = await apiClient.post<{ ok: boolean }>('/notifications', payload);
    return res.data;
  },

  sync: async (payload: {
    lastSyncTimestamp?: string;
    offlineScans?: any[];
    offlineAcks?: any[];
  }): Promise<{
    success: boolean;
    serverTimestamp: string;
    syncedScans: any[];
    syncedAcks: any[];
    missedNotifications: any[];
  }> => {
    const res = await apiClient.post('/notifications/sync', payload);
    return res.data;
  },

  acknowledge: async (id: number): Promise<{ ok: boolean }> => {
    const res = await apiClient.post<{ ok: boolean }>(`/notifications/${id}/acknowledge`);
    return res.data;
  },

  acknowledgeEvent: async (payload: { eventId?: string; lotNumber?: string; queueId?: number }): Promise<{ ok: boolean; status: string; acknowledgedAt?: string }> => {
    const res = await apiClient.post<{ ok: boolean; status: string; acknowledgedAt?: string }>('/notifications/acknowledge', payload);
    return res.data;
  },

  markDelivered: async (payload: { eventId?: string; lotNumber?: string; queueId?: number }): Promise<{ ok: boolean; status: string }> => {
    const res = await apiClient.post<{ ok: boolean; status: string }>('/notifications/delivered', payload);
    return res.data;
  },

  getMissed: async (params?: { lastSyncTime?: string }): Promise<{ items: any[]; serverTimestamp: string }> => {
    const res = await apiClient.get<{ items: any[]; serverTimestamp: string }>('/notifications/missed', { params });
    return res.data;
  },

  acknowledgeLot: async (lotNumber: string): Promise<{ ok: boolean; acknowledgedCount: number }> => {
    const res = await apiClient.post<{ ok: boolean; acknowledgedCount: number }>('/notifications/ack-lot', { lotNumber });
    return res.data;
  },

  notifySupervisor: async (payload: {
    lotNumber: string;
    supervisorName?: string;
    note?: string;
    supplierName?: string;
    materialName?: string;
  }): Promise<{ ok: boolean; eventId: string; message: string }> => {
    const res = await apiClient.post<{ ok: boolean; eventId: string; message: string }>('/notifications/notify-supervisor', payload);
    return res.data;
  },

  getSettings: async (): Promise<{ ok: boolean; settings: UserNotificationSettings }> => {
    const res = await apiClient.get<{ ok: boolean; settings: UserNotificationSettings }>('/notifications/settings');
    return res.data;
  },

  updateSettings: async (settings: Partial<UserNotificationSettings>): Promise<{ ok: boolean; settings: UserNotificationSettings }> => {
    const res = await apiClient.put<{ ok: boolean; settings: UserNotificationSettings }>('/notifications/settings', settings);
    return res.data;
  },

  stopAlarm: async (payload: { eventId?: string; poNumber?: string }): Promise<{ ok: boolean; stopped: boolean }> => {
    const res = await apiClient.post<{ ok: boolean; stopped: boolean }>('/notifications/alarm/stop', payload);
    return res.data;
  },

  adminStopAlarm: async (payload: { poNumber?: string; clearPushTokens?: boolean }): Promise<{
    ok: boolean;
    poNumber: string;
    stoppedAlarms: number;
    clearedQueue: number;
    clearedTokens: number;
    message: string;
  }> => {
    const res = await apiClient.post('/notifications/alarm/admin-stop', payload);
    return res.data;
  },

  openAlarm: async (payload: { eventId?: string; poNumber?: string }): Promise<{ ok: boolean }> => {
    const res = await apiClient.post<{ ok: boolean }>('/notifications/alarm/open', payload);
    return res.data;
  },

  markAlarmDelivered: async (payload: { eventId?: string; poNumber?: string }): Promise<{ ok: boolean; status: string }> => {
    const res = await apiClient.post<{ ok: boolean; status: string }>('/notifications/alarm/delivered', payload);
    return res.data;
  },

  getPendingAlarms: async (): Promise<{ ok: boolean; items: any[] }> => {
    const res = await apiClient.get<{ ok: boolean; items: any[] }>('/notifications/alarm/pending');
    return res.data;
  },

  testAlarm: async (): Promise<{ ok: boolean; eventId: string; testPoNumber: string }> => {
    const res = await apiClient.post<{ ok: boolean; eventId: string; testPoNumber: string }>('/notifications/alarm/test');
    return res.data;
  },

  updateLocationStatus: async (payload: { insideCompany: boolean; distanceMeters?: number | null }): Promise<{ ok: boolean }> => {
    const res = await apiClient.post<{ ok: boolean }>('/notifications/location-status', payload);
    return res.data;
  },
};

export const componentsApi = {
  getComponentLots: async (params?: {
    search?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<ComponentLotsResponse> => {
    const res = await apiClient.get<ComponentLotsResponse>('/components', { params });
    return res.data;
  },
};

export const posApi = {
  search: async (query: string): Promise<{ query: string; count: number; matches: import('./types').PoSearchMatch[] }> => {
    const res = await apiClient.get<{ query: string; count: number; matches: import('./types').PoSearchMatch[] }>('/pos/search', {
      params: { q: query },
    });
    return res.data;
  },

  getByNumber: async (poNumber: string): Promise<any> => {
    const res = await apiClient.get(`/pos/${encodeURIComponent(poNumber)}`);
    return res.data;
  },
};

export const rgpsApi = {
  search: materialsApi.searchRgp,
};
