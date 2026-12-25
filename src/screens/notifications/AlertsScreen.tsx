import React, { useEffect, useMemo } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RootStackParamList } from '../../navigation/types';
import { notificationsApi } from '../../api/endpoints';
import { NotificationItem } from '../../api/types';
import { getActiveBaseUrl, resetToLatestIp } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { useTrackingStore } from '../../store/trackingStore';
import { useAppTheme } from '../../theme';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { formatTimeAgo, isDateToday } from '../../utils/formatters';
import { socketService } from '../../services/socketService';

interface CleanNotificationDetails {
  docType: 'PO' | 'RGP' | 'DORI' | 'ZIP';
  docNumber: string;
  materialName: string;
  quantity?: string;
  stage: 'po_generated' | 'gate_verified' | 'store_verified' | 'supervisor_verified' | 'escalated' | 'scan';
  stageLabel: string;
  verifierName?: string;
  summaryText: string;
}

/**
 * Extracts clean, concise data from notifications with accurate PO/RGP/DORI/ZIP detection
 */
function parseNotificationDetails(item: NotificationItem): CleanNotificationDetails {
  const title = (item.title || '').trim();
  const rawMsg = (item.message || '').trim();
  const lot = (item.lotNumber || '').trim();
  const combined = `${title} ${rawMsg} ${lot}`.toUpperCase();

  // 1. Detect Document Type (PO, RGP, DORI, ZIP) and clean Document Number
  let docType: 'PO' | 'RGP' | 'DORI' | 'ZIP' = 'PO';
  if (combined.includes('ZIP')) docType = 'ZIP';
  else if (combined.includes('DORI') || combined.includes('DOORI')) docType = 'DORI';
  else if (combined.includes('RGP')) docType = 'RGP';

  const rgpMatch =
    lot.match(/RGP[\/-][A-Z0-9\/-]+/i) ||
    rawMsg.match(/\b(RGP[\/-][A-Z0-9\/-]+)\b/i);
  const zipMatch =
    lot.match(/ZIP[\/-]?[A-Z0-9\/-]+/i) ||
    rawMsg.match(/\b(ZIP[\/-]?[A-Z0-9\/-]+)\b/i);
  const doriMatch =
    lot.match(/(?:DORI|DOORI)[\/-]?[A-Z0-9\/-]+/i) ||
    rawMsg.match(/\b((?:DORI|DOORI)[\/-]?[A-Z0-9\/-]+)\b/i);
  const poMatch =
    lot.match(/PO[\/-][A-Z0-9\/-]+/i) ||
    rawMsg.match(/\b(PO[\/-][A-Z0-9\/-]+)\b/i);

  let docNumber = lot;
  if (docType === 'RGP' && rgpMatch) docNumber = rgpMatch[0].toUpperCase();
  else if (docType === 'ZIP' && zipMatch) docNumber = zipMatch[0].toUpperCase();
  else if (docType === 'DORI' && doriMatch) docNumber = doriMatch[0].toUpperCase();
  else if (poMatch) docNumber = poMatch[0].toUpperCase();
  else if (!docNumber) docNumber = title || 'ORDER';

  // 2. Stage & Concise Status Label
  let stage: CleanNotificationDetails['stage'] = 'scan';
  let stageLabel = 'Updated';

  if (title.includes('ESCALATION') || title.includes('Escalat') || rawMsg.includes('SLA Breached')) {
    stage = 'escalated';
    stageLabel = 'SLA Breached';
  } else if (
    title.toLowerCase().includes('store') ||
    rawMsg.toLowerCase().includes('store inward') ||
    rawMsg.toLowerCase().includes('collected from gate') ||
    rawMsg.toLowerCase().includes('in store')
  ) {
    stage = 'store_verified';
    stageLabel = 'Store Received';
  } else if (
    title.includes('Supervisor') ||
    rawMsg.includes('Supervisor Verified') ||
    rawMsg.includes('Received by Supervisor') ||
    rawMsg.includes('picked up by supervisor') ||
    rawMsg.includes('Closed')
  ) {
    stage = 'supervisor_verified';
    stageLabel = rawMsg.toLowerCase().includes('half') ? 'Half Received' : 'Supervisor Verified';
  } else if (
    title.includes('Gate') ||
    title.includes('Material Gate Par Aa Gya') ||
    rawMsg.includes('Gate Verified') ||
    rawMsg.includes('gate par aa gya') ||
    rawMsg.includes('Arrived at Gate') ||
    rawMsg.includes('scanned at gate') ||
    rawMsg.includes('Gate Inward')
  ) {
    stage = 'gate_verified';
    stageLabel = 'Gate Received';
  } else if (title.includes('New PO') || title.includes('Generated') || rawMsg.includes('PO Bill #')) {
    stage = 'po_generated';
    stageLabel = 'PO Created';
  }

  // 3. Optional Quantity (only show when explicitly found)
  let quantity: string | undefined;
  const qtyMatch =
    rawMsg.match(/Qty:\s*([^\s\|•\)]+(?:\s+[a-zA-Z]+)?)/i) ||
    rawMsg.match(/(\d+\s*(?:PCS|BOX|PACK|ROLL|BAG|KG|LTR|BUNDLE|MTR))/i);
  if (qtyMatch) {
    quantity = qtyMatch[1].trim();
  }

  // 4. Material / Short Summary
  let materialName = '';
  if (rawMsg.includes('| PO:')) {
    materialName = rawMsg.split('| PO:')[0].trim();
  } else if (rawMsg.includes('(') && !rawMsg.startsWith('SLA')) {
    materialName = rawMsg.split('(')[0].trim();
  }
  materialName = materialName
    .replace(/\s*-\s*[A-Za-z0-9\s]+Mills$/i, '')
    .replace(/\s*-\s*YKK.*$/i, '')
    .trim();

  // 5. Person Name
  let verifierName: string | undefined;
  const verifierMatch = rawMsg.match(
    /(?:Verified by|scanned at gate by|scanned by|received by|picked up by supervisor|store inward by|not acknowledged by)\s+([^.\n]+)/i
  );
  if (verifierMatch) {
    verifierName = verifierMatch[1].replace(/Status:.*$/i, '').replace(/\.$/, '').trim();
  }

  const summaryText =
    materialName ||
    rawMsg
      .replace(/^SLA Breached\s*\([^)]*\):\s*/i, '')
      .replace(/\s*Urgent pickup required\.?/i, '')
      .trim() ||
    title;

  return {
    docType,
    docNumber,
    materialName: materialName || 'Material Order',
    quantity,
    stage,
    stageLabel,
    verifierName,
    summaryText,
  };
}

export const AlertsScreen: React.FC = () => {
  const { colors, typography, isDark } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const currentUser = useAuthStore((s) => s.user);
  const gateRecords = useTrackingStore((s) => s.gateRecords);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const insets = useSafeAreaInsets();
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationsApi.getNotifications(50),
    refetchInterval: 60000, // Fallback polling (Socket.IO handles real-time updates)
  });

  // Real-time synchronization: instant alert card arrival for new POs & scan movements
  useEffect(() => {
    const unsubNotif = socketService.onNotification((notif) => {
      console.log('[AlertsScreen] Realtime notification received:', notif.title);
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });
    const unsubStatus = socketService.onStatusChange(() => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });
    return () => {
      unsubNotif();
      unsubStatus();
    };
  }, [queryClient]);

  const markReadMutation = useMutation({
    mutationFn: (id: number) => notificationsApi.markRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      showToast({ message: 'All notifications marked as read', type: 'info' });
    },
  });

  const deleteNotificationMutation = useMutation({
    mutationFn: (id: number) => notificationsApi.deleteNotification(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      showToast({ message: 'Notification deleted', type: 'info' });
    },
    onError: () => {
      showToast({ message: 'Could not delete notification', type: 'error' });
    },
  });

  const clearAllMutation = useMutation({
    mutationFn: () => notificationsApi.clearAllNotifications(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      showToast({ message: 'All notifications cleared', type: 'info' });
    },
    onError: () => {
      showToast({ message: 'Could not clear notifications', type: 'error' });
    },
  });

  // Combine, parse, and sort notifications: LATEST ALWAYS AT THE VERY TOP (uper)
  const { todayItems, earlierItems } = useMemo(() => {
    const allItems: NotificationItem[] = [];
    const seenLots = new Set<string>();

    // 1. Server notifications
    (data?.items || []).forEach((item) => {
      allItems.push(item);
      if (item.lotNumber) seenLots.add(item.lotNumber.toUpperCase());
    });

    // 2. Synthesize live local scans for all roles (Gate, Store, Supervisor, Admin)
    gateRecords.forEach((r, idx) => {
      const poClean = (r.poNumber || r.rgpNumber || r.lotNumber || '').toUpperCase();
      if (poClean && !seenLots.has(poClean)) {
        seenLots.add(poClean);
        const idText = r.poNumber ? `PO: ${r.poNumber}` : `RGP: ${r.rgpNumber || r.lotNumber}`;
        const isClosed = r.status === 'picked_up' || r.status === 'picked_by_supervisor';
        const isInStore = r.status === 'received_by_store' || r.status === 'with_store_person';

        let alertTitle = r.docType === 'RGP' ? 'RGP Movement at Gate' : 'Gate Verified (Arrived at Gate)';
        let alertMsg = `${r.materialName} | ${idText} | Qty: ${r.quantity || '1 BOX'} | Gate Verified by ${r.gateOperatorName}`;

        if (isClosed) {
          alertTitle = `PO Closed & Verified: ${idText}`;
          alertMsg = `${r.materialName} | Verified & Handed over to Supervisor ${r.supervisorName || r.assignedSupervisorName || 'Supervisor'}.`;
        } else if (isInStore) {
          alertTitle = `📦 Store Collected: ${idText}`;
          alertMsg = `${r.materialName} | Parcel collected into Store by ${r.storeOperatorName || 'Store Inward'}. Ready for handover to Supervisor.`;
        }

        allItems.push({
          id: -100 - idx,
          title: alertTitle,
          message: alertMsg,
          lotNumber: r.poNumber || r.rgpNumber || r.lotNumber,
          isRead: false,
          createdAt: r.supervisorScannedAt || r.storeScannedAt || r.gateScannedAt || new Date().toISOString(),
        });
      }
    });

    // STRICT SORTING: Newest / Latest timestamp ALWAYS at the very top (uper)
    allItems.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const today: NotificationItem[] = [];
    const earlier: NotificationItem[] = [];

    allItems.forEach((item) => {
      if (isDateToday(item.createdAt)) {
        today.push(item);
      } else {
        earlier.push(item);
      }
    });

    return { todayItems: today, earlierItems: earlier };
  }, [data, gateRecords, currentUser]);

  const handleItemPress = (item: NotificationItem) => {
    if (!item.isRead && item.id > 0) {
      markReadMutation.mutate(item.id);
    }

    if (item.lotNumber) {
      if (currentUser?.role === 'admin') {
        navigation.navigate('LotDetail', { lotNumber: item.lotNumber });
      } else {
        navigation.navigate('WorkflowTracker', { poOrRgp: item.lotNumber });
      }
    } else {
      Alert.alert(item.title, item.message, [{ text: 'OK' }]);
    }
  };

  const handleClearAll = () => {
    Alert.alert(
      'Clear All Notifications',
      'Are you sure you want to delete all notification messages?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: () => clearAllMutation.mutate(),
        },
      ]
    );
  };

  const handleDeleteItem = (item: NotificationItem) => {
    Alert.alert(
      'Delete Notification',
      'Remove this message from your alerts?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            if (item.id > 0) {
              deleteNotificationMutation.mutate(item.id);
            } else {
              queryClient.invalidateQueries({ queryKey: ['notifications'] });
            }
          },
        },
      ]
    );
  };

  const renderNotificationCard = (item: NotificationItem) => {
    const isUnread = !item.isRead;
    const details = parseNotificationDetails(item);

    // Dynamic styling based on stage
    let badgeBg = '#EFF6FF';
    let badgeColor = colors.primary;
    let badgeIcon: keyof typeof Ionicons.glyphMap = 'notifications-outline';

    if (details.stage === 'po_generated') {
      badgeBg = '#F3E8FF';
      badgeColor = '#7C3AED';
      badgeIcon = 'receipt-outline';
    } else if (details.stage === 'gate_verified') {
      badgeBg = '#ECFDF5';
      badgeColor = '#059669';
      badgeIcon = 'checkmark-circle';
    } else if (details.stage === 'store_verified') {
      badgeBg = '#DBEAFE';
      badgeColor = '#1D4ED8';
      badgeIcon = 'cube';
    } else if (details.stage === 'supervisor_verified') {
      badgeBg = '#DCFCE7';
      badgeColor = '#15803D';
      badgeIcon = 'shield-checkmark';
    } else if (details.stage === 'escalated') {
      badgeBg = '#FEF2F2';
      badgeColor = '#DC2626';
      badgeIcon = 'alert-circle';
    }

    const docTypeStyles =
      details.docType === 'RGP'
        ? { bg: '#FEF3C7', text: '#B45309' }
        : details.docType === 'ZIP'
        ? { bg: '#E0E7FF', text: '#4338CA' }
        : details.docType === 'DORI'
        ? { bg: '#FCE7F3', text: '#BE185D' }
        : { bg: '#DBEAFE', text: '#1D4ED8' };

    return (
      <Card
        key={item.id}
        padding={12}
        style={[
          styles.notifCard,
          isUnread && {
            borderLeftWidth: 4,
            borderLeftColor: badgeColor,
          },
        ]}
      >
        {/* Top Row: PO / RGP / DORI / ZIP Badge + Number + Time + Delete */}
        <View style={styles.cardTopRow}>
          <Pressable
            style={[styles.badgeGroup, { flex: 1, paddingRight: 8 }]}
            onPress={() => handleItemPress(item)}
          >
            {isUnread && <View style={[styles.unreadDot, { backgroundColor: badgeColor }]} />}
            <View style={[styles.docTypePill, { backgroundColor: docTypeStyles.bg }]}>
              <Text style={[styles.docTypePillText, { color: docTypeStyles.text }]}>
                {details.docType}
              </Text>
            </View>
            <Text style={[styles.docNumberTitle, { color: colors.text }]} numberOfLines={1}>
              {details.docNumber}
            </Text>
          </Pressable>

          <View style={styles.timeGroup}>
            <Ionicons name="time-outline" size={11} color={colors.textSecondary} style={{ marginRight: 3 }} />
            <Text style={[styles.timeText, { color: colors.textSecondary }]}>
              {formatTimeAgo(item.createdAt)}
            </Text>
            <Pressable
              accessibilityLabel="Delete notification"
              onPress={() => handleDeleteItem(item)}
              hitSlop={10}
              style={styles.deleteCardBtn}
            >
              <Ionicons name="trash-outline" size={13} color="#94A3B8" />
            </Pressable>
          </View>
        </View>

        {/* Clickable Body: Small Important Status Pills + Concise Summary */}
        <Pressable
          onPress={() => handleItemPress(item)}
          style={styles.cardBodyPressable}
        >
          <View style={styles.chipsRow}>
            <View style={[styles.stageBadge, { backgroundColor: badgeBg }]}>
              <Ionicons name={badgeIcon} size={12} color={badgeColor} style={{ marginRight: 4 }} />
              <Text style={[styles.stageBadgeText, { color: badgeColor }]}>
                {details.stageLabel}
              </Text>
            </View>

            {details.verifierName ? (
              <View style={[styles.chip, { backgroundColor: isDark ? '#1E293B' : '#F1F5F9' }]}>
                <Ionicons name="person-outline" size={11} color={colors.textSecondary} style={{ marginRight: 3 }} />
                <Text style={[styles.chipText, { color: colors.text }]}>
                  {details.verifierName}
                </Text>
              </View>
            ) : null}

            {details.quantity ? (
              <View style={[styles.chip, { backgroundColor: '#F0FDF4' }]}>
                <Ionicons name="cube-outline" size={11} color="#16A34A" style={{ marginRight: 3 }} />
                <Text style={[styles.chipText, { color: '#15803D' }]}>
                  {details.quantity}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.cardFooter}>
            <Text
              numberOfLines={1}
              style={[
                styles.summaryLine,
                { color: colors.textSecondary },
              ]}
            >
              {details.summaryText}
            </Text>

            <View style={styles.viewTimelineRow}>
              <Text style={[styles.viewTimelineText, { color: colors.primary }]}>
                Details
              </Text>
              <Ionicons name="chevron-forward" size={12} color={colors.primary} />
            </View>
          </View>
        </Pressable>
      </Card>
    );
  };

  const hasNotifications = todayItems.length > 0 || earlierItems.length > 0;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      {/* Top Header with Back Button */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 14,
          paddingVertical: 12,
          backgroundColor: colors.surface,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : null)}
          hitSlop={10}
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            backgroundColor: colors.surfaceSubtle,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>
            Notifications
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>
            {data?.unread ? `${data.unread} unread alerts` : 'All caught up'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Notification Settings"
          onPress={() => navigation.navigate('NotificationSettings')}
          hitSlop={10}
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            backgroundColor: colors.surfaceSubtle,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="settings-outline" size={18} color={colors.primary} />
        </Pressable>
      </View>

      {/* Top action bar */}
      <View style={styles.topActionsRow}>
        <Text style={[styles.sectionCount, { color: colors.textSecondary }]}>
          {data?.unread ? `${data.unread} unread` : 'All caught up'}
        </Text>

        <View style={styles.topRightActions}>
          {!!data?.unread && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mark all as read"
              onPress={() => markAllReadMutation.mutate()}
              hitSlop={8}
              style={styles.actionBtn}
            >
              <Ionicons name="checkmark-done" size={14} color={colors.primary} />
              <Text style={[styles.actionBtnText, { color: colors.primary }]}>
                Mark read
              </Text>
            </Pressable>
          )}

          {hasNotifications && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear all notifications"
              onPress={handleClearAll}
              hitSlop={8}
              style={[styles.actionBtn, styles.clearAllBtn]}
            >
              <Ionicons name="trash-outline" size={13} color="#EF4444" />
              <Text style={[styles.actionBtnText, { color: '#EF4444' }]}>
                Clear all
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Offline banner if server is unreachable */}
      {isError && (
        <View style={[styles.offlineNotice, { backgroundColor: isDark ? '#1E293B' : '#FEF3C7', borderColor: '#F59E0B' }]}>
          <Ionicons name="cloud-offline-outline" size={18} color="#D97706" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.offlineNoticeText, { color: isDark ? '#FCD34D' : '#92400E' }]}>
              Offline mode • Backend not reached
            </Text>
            <Text style={{ fontSize: 11, color: isDark ? '#FCD34D' : '#B45309' }}>
              Target: {getActiveBaseUrl()}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              const target = resetToLatestIp();
              showToast({ message: `Target set to ${target}`, type: 'info' });
              refetch();
            }}
            hitSlop={8}
            style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, backgroundColor: '#D97706' }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#FFFFFF' }}>Reconnect</Text>
          </Pressable>
          <Pressable onPress={() => refetch()} hitSlop={8} style={{ padding: 4 }}>
            <Ionicons name="refresh" size={16} color="#D97706" />
          </Pressable>
        </View>
      )}

      {isLoading ? (
        <View style={styles.padding}>
          <Skeleton height={85} borderRadius={12} style={{ marginBottom: 10 }} />
          <Skeleton height={85} borderRadius={12} style={{ marginBottom: 10 }} />
          <Skeleton height={85} borderRadius={12} />
        </View>
      ) : !hasNotifications ? (
        isError ? (
          <View style={styles.padding}>
            <Card variant="subtle" padding={20} style={{ alignItems: 'center', gap: 12 }}>
              <Ionicons name="cloud-offline-outline" size={44} color="#D97706" />
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, textAlign: 'center' }}>
                Server Not Reached
              </Text>
              <Text style={{ fontSize: 12, color: colors.textSecondary, textAlign: 'center', lineHeight: 18 }}>
                Cannot reach {getActiveBaseUrl()}. Check your internet connection or reconnect to the active server.
              </Text>
              <Pressable
                onPress={() => {
                  const target = resetToLatestIp();
                  showToast({ message: `Target set to ${target}`, type: 'info' });
                  refetch();
                }}
                style={{ backgroundColor: '#D97706', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>
                  Reconnect to Active Server
                </Text>
              </Pressable>
              <Pressable onPress={() => refetch()} style={{ padding: 6 }}>
                <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 12 }}>
                  🔄 Try Again
                </Text>
              </Pressable>
            </Card>
          </View>
        ) : (
          <EmptyState
            icon="notifications-off-outline"
            title="No alerts"
            description="You will be notified whenever gate entries, supervisor pickups, or SLA escalations occur."
          />
        )
      ) : (
        <FlatList
          data={[1]} // dummy single item to scroll grouped sections
          keyExtractor={() => 'alertGroups'}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                refetch();
              }}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          renderItem={() => (
            <View>
              {todayItems.length > 0 && (
                <View style={styles.groupSection}>
                  <Text style={[styles.groupHeader, { color: colors.text }]}>
                    Today (Latest First)
                  </Text>
                  {todayItems.map(renderNotificationCard)}
                </View>
              )}

              {earlierItems.length > 0 && (
                <View style={styles.groupSection}>
                  <Text style={[styles.groupHeader, { color: colors.text }]}>
                    Earlier
                  </Text>
                  {earlierItems.map(renderNotificationCard)}
                </View>
              )}
            </View>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  offlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
  },
  offlineNoticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  topActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: '#F8FAFC',
  },
  clearAllBtn: {
    backgroundColor: '#FEF2F2',
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  sectionCount: {
    fontSize: 13,
    fontWeight: '500',
  },
  padding: {
    padding: 16,
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 40,
  },
  groupSection: {
    marginBottom: 16,
  },
  groupHeader: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  notifCard: {
    marginBottom: 10,
    borderRadius: 12,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  badgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 6,
  },
  docTypePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    marginRight: 7,
  },
  docTypePillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  docNumberTitle: {
    fontSize: 15,
    fontWeight: '800',
    flexShrink: 1,
  },
  summaryLine: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    marginRight: 8,
  },
  stageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  stageBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  timeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeText: {
    fontSize: 11,
    fontWeight: '500',
    marginRight: 6,
  },
  deleteCardBtn: {
    padding: 3,
    borderRadius: 4,
  },
  cardBodyPressable: {
    paddingTop: 2,
  },
  materialName: {
    marginBottom: 8,
    lineHeight: 18,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 5,
  },
  chipLabel: {
    fontWeight: '700',
    fontSize: 10,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
    paddingTop: 6,
    marginTop: 2,
  },
  verifierGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  verifierText: {
    fontSize: 11,
    fontWeight: '500',
  },
  viewTimelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  viewTimelineText: {
    fontSize: 11,
    fontWeight: '600',
    marginRight: 2,
  },
});
