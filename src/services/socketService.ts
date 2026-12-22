import { io, Socket } from 'socket.io-client';
import * as SecureStore from 'expo-secure-store';
import { getActiveBaseUrl } from '../api/client';
import { getStoredAccessToken } from '../api/tokenStorage';
import { RealtimeScanNotification, NotificationStatusChange } from '../api/types';
import { notificationsApi } from '../api/endpoints';

type NotificationListener = (notification: RealtimeScanNotification) => void;
type StatusChangeListener = (statusChange: NotificationStatusChange) => void;
type ConnectionListener = (connected: boolean) => void;
type AlarmStopListener = (data: { eventId?: string; poNumber?: string; stoppedByName?: string }) => void;

class SocketService {
  private socket: Socket | null = null;
  private notificationListeners: Set<NotificationListener> = new Set();
  private statusChangeListeners: Set<StatusChangeListener> = new Set();
  private connectionListeners: Set<ConnectionListener> = new Set();
  private alarmStopListeners: Set<AlarmStopListener> = new Set();
  private lastSyncTime: string = new Date().toISOString();
  private isConnecting: boolean = false;
  private hasLoggedConnectionError: boolean = false;
  private activeUser: { id: number; role: string; name?: string } | null = null;
  private webNetworkListenersBound: boolean = false;
  private insideCompany: boolean = true;

  public setInCompanyStatus(inside: boolean): void {
    const wasOutside = !this.insideCompany;
    this.insideCompany = inside;
    if (wasOutside && inside && this.socket?.connected) {
      this.syncMissedNotifications();
    }
  }

  private bindWebNetworkListeners(): void {
    if (this.webNetworkListenersBound || typeof window === 'undefined') return;
    this.webNetworkListenersBound = true;

    window.addEventListener('offline', () => {
      if (this.socket) {
        this.socket.disconnect();
        this.socket = null;
      }
      this.notifyConnectionState(false);
    });

    window.addEventListener('online', () => {
      this.hasLoggedConnectionError = false;
      if (this.activeUser) {
        this.connect(true).catch(() => {});
      }
    });
  }

  public setActiveUser(user: { id: number; role: string; name?: string } | null): void {
    this.activeUser = user ? { id: user.id, role: user.role, name: user.name } : null;
    if (user?.id) {
      SecureStore.getItemAsync(`materialscan_last_sync_${user.id}`)
        .then((saved) => {
          if (saved) this.lastSyncTime = saved;
          else this.lastSyncTime = new Date().toISOString();
        })
        .catch(() => {});
    }
  }

  private persistSyncTime(ts: string): void {
    this.lastSyncTime = ts;
    if (this.activeUser?.id) {
      SecureStore.setItemAsync(`materialscan_last_sync_${this.activeUser.id}`, ts).catch(() => {});
    }
  }

  private isNotificationForActiveUser(data: any): boolean {
    if (!this.insideCompany) return false;
    if (!this.activeUser?.id) return false;
    if (!data) return false;

    if (Array.isArray(data.targetUserIds) && data.targetUserIds.length > 0) {
      const ids = data.targetUserIds.map(Number);
      if (!ids.includes(this.activeUser.id)) return false;
    }

    const singleTargetId = data.targetUserId ?? data.recipientUserId;
    if (singleTargetId !== undefined && singleTargetId !== null && Number(singleTargetId) !== this.activeUser.id) {
      return false;
    }

    if (data.targetRole && String(data.targetRole).toLowerCase() !== String(this.activeUser.role).toLowerCase()) {
      return false;
    }

    return true;
  }

  /**
   * Connect and initialize authenticated Socket.IO connection (never connects without login)
   */
  public async connect(forceReconnect = false): Promise<void> {
    this.bindWebNetworkListeners();

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (this.socket) {
        this.socket.disconnect();
        this.socket = null;
      }
      this.notifyConnectionState(false);
      return;
    }

    const token = await getStoredAccessToken();
    if (!token) {
      if (this.socket) {
        this.socket.disconnect();
        this.socket = null;
      }
      this.notifyConnectionState(false);
      return;
    }

    if (this.socket?.connected) {
      if (forceReconnect) {
        this.socket.disconnect();
        this.socket = null;
      } else {
        if (token) {
          this.socket.emit('auth:identify', { token });
        }
        return;
      }
    }

    if (this.isConnecting) {
      return;
    }

    this.isConnecting = true;
    try {
      // Close existing socket if any
      if (this.socket) {
        this.socket.disconnect();
        this.socket = null;
      }

      const targetUrl = getActiveBaseUrl();
      console.log('[SocketClient] 🔌 Connecting to real-time server:', targetUrl);

      this.socket = io(targetUrl, {
        auth: { token: token || 'guest' },
        transports: ['polling', 'websocket'],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 3000,
        reconnectionDelayMax: 10000,
        timeout: 20000,
        autoConnect: true,
      });

      this.setupListeners();
    } catch (err) {
      // Graceful fallback
    } finally {
      this.isConnecting = false;
    }
  }

  public identify(role?: string, name?: string, userId?: number): void {
    if (this.socket?.connected) {
      getStoredAccessToken().then((token) => {
        this.socket?.emit('auth:identify', { token, role, name, userId });
      }).catch(() => {});
    }
  }

  private setupListeners(): void {
    if (!this.socket) return;

    this.socket.on('connect', () => {
      console.log('[SocketClient] 🟢 Connected successfully (ID:', this.socket?.id, ')');
      this.hasLoggedConnectionError = false;
      this.notifyConnectionState(true);

      // Re-identify to ensure role rooms (supervisor, store, etc.) are always active
      this.identify();

      // Retrieve missed notifications during disconnection
      this.syncMissedNotifications();
    });

    this.socket.on('disconnect', (reason) => {
      this.notifyConnectionState(false);
    });

    this.socket.on('connect_error', (error) => {
      // Log connection status once without repeating console spam
      if (!this.hasLoggedConnectionError) {
        console.log('[SocketClient] ⏳ Real-time connection waiting for server:', error.message);
        this.hasLoggedConnectionError = true;
      }
      this.notifyConnectionState(false);
    });

    // Real-time Event: New Scan Notification (Stage 1 or Stage 2)
    this.socket.on('new_notification', (data: RealtimeScanNotification) => {
      if (!this.isNotificationForActiveUser(data)) {
        return;
      }
      console.log('[SocketClient] 📩 Real-time Notification Received:', data.title, data.billNumber);

      // Immediately confirm delivery back to backend to activate DOUBLE GREY TICK ✓✓ on sender panel!
      this.markDelivered(data.eventId, data.billNumber);

      // Notify all UI listeners (triggers Alert Popup Modal + Audio)
      this.notificationListeners.forEach((listener) => {
        try {
          listener(data);
        } catch (e) {
          console.warn('[SocketClient] Listener error:', e);
        }
      });
    });

    // Real-time Event: Targeted PO Alarm
    this.socket.on('po:alarm', (data: RealtimeScanNotification) => {
      if (!this.isNotificationForActiveUser(data)) {
        return;
      }
      this.markDelivered(data.eventId, (data as any).poNumber || data.billNumber);
      this.notificationListeners.forEach((listener) => {
        try {
          listener(data);
        } catch (e) {
          console.warn('[SocketClient] PO Alarm listener error:', e);
        }
      });
    });

    // Real-time Event: Status Change (Single Grey ✓ -> Double Grey ✓✓ -> Double Blue ✓✓)
    this.socket.on('notification:status_change', (data: NotificationStatusChange) => {
      console.log('[SocketClient] 📬 Notification Status Change:', data.lotNumber || data.eventId, '->', data.status);

      this.statusChangeListeners.forEach((listener) => {
        try {
          listener(data);
        } catch (e) {
          console.warn('[SocketClient] Status listener error:', e);
        }
      });
    });

    // Real-time Event: Alarm Stopped by user or remote panel
    this.socket.on('po:alarm_stopped', (data: { eventId?: string; poNumber?: string; stoppedByName?: string }) => {
      console.log('[SocketClient] 🛑 Real-time PO Alarm Stopped:', data.poNumber || data.eventId, 'by', data.stoppedByName);
      this.alarmStopListeners.forEach((listener) => {
        try {
          listener(data);
        } catch (e) {
          console.warn('[SocketClient] Alarm stop listener error:', e);
        }
      });
    });

    // Real-time Event: Batch of Missed Notifications after reconnect
    this.socket.on('notification:missed_batch', (data: { notifications: RealtimeScanNotification[]; serverTimestamp: string }) => {
      if (data.serverTimestamp) {
        this.lastSyncTime = data.serverTimestamp;
      }
      if (Array.isArray(data.notifications)) {
        console.log(`[SocketClient] 📥 Received ${data.notifications.length} missed notifications`);
        data.notifications.forEach((item) => {
          if (!this.isNotificationForActiveUser(item)) return;
          this.markDelivered(item.eventId, item.billNumber);
          this.notificationListeners.forEach((listener) => listener(item));
        });
      }
    });
  }

  /**
   * Immediately inform backend that notification reached receiving panel (Double Grey Tick ✓✓)
   */
  public markDelivered(eventId?: string, lotNumber?: string, queueId?: number): void {
    if (this.socket?.connected) {
      this.socket.emit('notification:delivered', { eventId, lotNumber, queueId });
    }
    // Also send HTTP fallback to guarantee persistence
    notificationsApi.markDelivered({ eventId, lotNumber, queueId }).catch(() => {});
  }

  /**
   * User clicked STOP / ACKNOWLEDGE on the alert popup (Double Blue Tick ✓✓)
   */
  public async acknowledge(eventId?: string, lotNumber?: string, queueId?: number): Promise<boolean> {
    console.log('[SocketClient] 🛑 Acknowledging alert:', eventId || lotNumber);

    // 1. Emit via socket
    if (this.socket?.connected) {
      this.socket.emit('notification:acknowledge', { eventId, lotNumber, queueId });
    }

    // 2. Guaranteed HTTP persistence
    try {
      await notificationsApi.acknowledgeEvent({ eventId, lotNumber, queueId });
      return true;
    } catch (e) {
      console.warn('[SocketClient] HTTP acknowledge fallback error:', e);
      return false;
    }
  }

  /**
   * Reconnect and sync missed notifications
   */
  public syncMissedNotifications(): void {
    if (!this.activeUser?.id) return;
    if (this.socket?.connected) {
      this.socket.emit('notification:sync_missed', { lastSyncTime: this.lastSyncTime });
    }
    // HTTP fallback for offline sync
    notificationsApi
      .getMissed({ lastSyncTime: this.lastSyncTime })
      .then((res) => {
        if (!this.activeUser?.id) return;
        if (res.serverTimestamp) this.persistSyncTime(res.serverTimestamp);
        if (res.items?.length) {
          res.items.forEach((item: RealtimeScanNotification) => {
            if (!this.isNotificationForActiveUser(item)) return;
            this.markDelivered(item.eventId, item.billNumber);
            this.notificationListeners.forEach((listener) => listener(item));
          });
        }
      })
      .catch(() => {});

    // Sync pending unexpired PO Alarms (if recipient was offline when PO arrived)
    notificationsApi
      .getPendingAlarms()
      .then((res) => {
        if (!this.activeUser?.id) return;
        if (res.items?.length) {
          res.items.forEach((item: any) => {
            if (!this.isNotificationForActiveUser(item)) return;
            this.markDelivered(item.eventId, item.poNumber);
            const resolvedLot = item.lotNo || item.lotNumber || (String(item.amount || '').startsWith('Lot ') ? String(item.amount).slice(4).trim() : item.poNumber);
            const formattedTime = item.receivedAt
              ? new Date(item.receivedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
              : undefined;
            this.notificationListeners.forEach((listener) =>
              listener({
                eventId: item.eventId,
                eventType: 'PO_ALARM',
                billNumber: item.poNumber,
                poNumber: item.poNumber,
                lotNo: resolvedLot,
                lotNumber: resolvedLot,
                supplierName: item.supplierName || 'Supplier',
                materialDetails: item.materialDetails || `Lot No: ${resolvedLot}`,
                receivedTime: formattedTime,
                scannerName: 'PO System',
                scanTime: item.receivedAt,
                source: 'PO Generator',
                title: '🚨 NEW PURCHASE ORDER RECEIVED!',
                message: `PO Number: ${item.poNumber}\nLot No: ${resolvedLot}\nSupplier: ${item.supplierName || 'Supplier'}`,
                status: 'pending',
                timestamp: item.receivedAt,
                isEmergencyAlarm: true,
              } as any)
            );
          });
        }
      })
      .catch(() => {});
  }

  public onNotification(listener: NotificationListener): () => void {
    this.notificationListeners.add(listener);
    return () => {
      this.notificationListeners.delete(listener);
    };
  }

  public onAlarmStopped(listener: AlarmStopListener): () => void {
    this.alarmStopListeners.add(listener);
    return () => {
      this.alarmStopListeners.delete(listener);
    };
  }

  public onStatusChange(listener: StatusChangeListener): () => void {
    this.statusChangeListeners.add(listener);
    return () => {
      this.statusChangeListeners.delete(listener);
    };
  }

  public onConnectionChange(listener: ConnectionListener): () => void {
    this.connectionListeners.add(listener);
    listener(this.isConnected());
    return () => {
      this.connectionListeners.delete(listener);
    };
  }

  private notifyConnectionState(connected: boolean): void {
    this.connectionListeners.forEach((listener) => {
      try {
        listener(connected);
      } catch (e) {
        // Safe execution
      }
    });
  }

  public isConnected(): boolean {
    return !!this.socket?.connected;
  }

  public disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.notifyConnectionState(false);
  }
}

export const socketService = new SocketService();
