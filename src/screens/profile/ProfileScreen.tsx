import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { authApi, notificationsApi, scansApi } from '../../api/endpoints';
import { getErrorMessage } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { useThemeStore, ThemeMode } from '../../store/themeStore';
import { useAppTheme } from '../../theme';
import { Avatar } from '../../components/Avatar';
import { RoleBadge } from '../../components/RoleBadge';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { TextField } from '../../components/TextField';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useToast } from '../../components/Toast';

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(100),
});

type PasswordFormData = z.infer<typeof passwordSchema>;

export const ProfileScreen: React.FC = () => {
  const { colors, typography, isDark } = useAppTheme();
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const setTokens = useAuthStore((s) => s.setTokens);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const logout = useAuthStore((s) => s.logout);
  const themeMode = useThemeStore((s) => s.mode);
  const setThemeMode = useThemeStore((s) => s.setMode);
  const { showToast } = useToast();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const isAdmin = user?.baseRole === 'admin' || user?.role === 'admin';

  const [logoutModalVisible, setLogoutModalVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  // Admin Alarm & PO Token Stop Controls
  const [alarmModalVisible, setAlarmModalVisible] = useState(false);
  const [poToStop, setPoToStop] = useState('');
  const [clearTokensToggle, setClearTokensToggle] = useState(false);
  const [stoppingAlarm, setStoppingAlarm] = useState(false);

  // Admin Force-Close PO / ZIP / DORI / RGP Controls
  const [closeModalVisible, setCloseModalVisible] = useState(false);
  const [closeDocType, setCloseDocType] = useState<'AUTO' | 'PO' | 'ZIP' | 'DORI' | 'RGP'>('AUTO');
  const [closeDocNumber, setCloseDocNumber] = useState('');
  const [closeReason, setCloseReason] = useState('');
  const [closingOrder, setClosingOrder] = useState(false);

  // Admin Google Sheet vs MySQL Compare & Sync
  const [compareModalVisible, setCompareModalVisible] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareFilter, setCompareFilter] = useState<'all' | 'out_of_sync'>('out_of_sync');
  const [compareData, setCompareData] = useState<{
    total: number;
    syncedCount: number;
    outOfSyncCount: number;
    items: Array<any>;
  } | null>(null);
  const [syncingBillNo, setSyncingBillNo] = useState<string | null>(null);

  const loadSheetCompare = async () => {
    try {
      setCompareLoading(true);
      const res = await scansApi.getSheetCompare(50);
      setCompareData(res);
    } catch (err: any) {
      showToast({ message: getErrorMessage(err, 'Failed to compare Sheet vs MySQL'), type: 'error' });
    } finally {
      setCompareLoading(false);
    }
  };

  const handleSyncSingleToSheet = async (item: any) => {
    try {
      setSyncingBillNo(item.billNo);
      const res = await scansApi.syncSheetOne({
        billNo: item.billNo,
        docType: item.docType,
        scanStage: item.scanStage,
        scannedByName: item.scannedByName,
        status: item.mysqlStatus,
        note: item.note,
      });
      showToast({
        message: res.message || `${item.billNo} synced to Google Sheet`,
        type: res.success ? 'success' : 'error',
      });
      await loadSheetCompare();
    } catch (err: any) {
      showToast({ message: getErrorMessage(err, 'Failed to sync to Google Sheet'), type: 'error' });
    } finally {
      setSyncingBillNo(null);
    }
  };

  const handleSyncAllOutOfSync = async () => {
    const outItems = (compareData?.items || []).filter((i) => !i.inSync);
    if (!outItems.length) {
      showToast({ message: 'All scans are already synced with Google Sheet!', type: 'success' });
      return;
    }
    try {
      setSyncingBillNo('ALL');
      const res = await scansApi.syncSheetOne({ items: outItems });
      showToast({
        message: res.message || `Synced ${outItems.length} items to Google Sheet`,
        type: res.success ? 'success' : 'info',
      });
      await loadSheetCompare();
    } catch (err: any) {
      showToast({ message: getErrorMessage(err, 'Bulk sync failed'), type: 'error' });
    } finally {
      setSyncingBillNo(null);
    }
  };

  const handleForceCloseOrder = async () => {
    const num = closeDocNumber.trim();
    if (!num) {
      Alert.alert('Enter Number', 'Please enter a PO, ZIP, DORI, or RGP number (e.g. 11033, ZIP-3, DORI-15002, RGP-1556).');
      return;
    }
    try {
      setClosingOrder(true);
      const res = await scansApi.forceClose({
        docNumber: num,
        docType: closeDocType,
        reason: closeReason.trim() || undefined,
      });
      setCloseModalVisible(false);
      setCloseDocNumber('');
      setCloseReason('');
      setCloseDocType('AUTO');
      queryClient.invalidateQueries({ queryKey: ['tracking-summary'] });
      queryClient.invalidateQueries({ queryKey: ['adminScans'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] });
      queryClient.invalidateQueries({ queryKey: ['componentLots'] });
      showToast({
        message: res.message || `${res.docType} ${res.docNumber} closed!`,
        type: 'success',
      });
    } catch (err: any) {
      Alert.alert('Error', getErrorMessage(err, 'Failed to close order'));
    } finally {
      setClosingOrder(false);
    }
  };

  const handleQuickStopAll = () => {
    Alert.alert(
      'Stop All Active Alarms?',
      'This will immediately silence all ringing alarms and clear pending alarm notifications across every user device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Stop All Alarms',
          style: 'destructive',
          onPress: async () => {
            try {
              setStoppingAlarm(true);
              const res = await notificationsApi.adminStopAlarm({ clearPushTokens: false });
              showToast({
                message: res.message || 'All alarms stopped across all devices',
                type: 'success',
              });
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to stop alarms');
            } finally {
              setStoppingAlarm(false);
            }
          },
        },
      ]
    );
  };

  const handleStopSpecificPo = async () => {
    const targetPo = poToStop.trim();
    if (!targetPo && !clearTokensToggle) {
      Alert.alert('Enter PO Number', 'Please enter a PO / Lot Number (e.g. ZIP-3, PO-11030, 65031) or enable Clear Push Tokens.');
      return;
    }
    try {
      setStoppingAlarm(true);
      const res = await notificationsApi.adminStopAlarm({
        poNumber: targetPo || undefined,
        clearPushTokens: clearTokensToggle,
      });
      setAlarmModalVisible(false);
      setPoToStop('');
      setClearTokensToggle(false);
      showToast({
        message: `${res.message}${res.clearedTokens ? ` (Cleared ${res.clearedTokens} tokens)` : ''}`,
        type: 'success',
      });
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Unable to stop PO alarm');
    } finally {
      setStoppingAlarm(false);
    }
  };

  const handleSwitchPanel = async (targetRole: 'gate' | 'store' | 'supervisor' | 'admin', fallbackName: string) => {
    if (!user) return;
    try {
      const res = await authApi.switchRole(targetRole);
      await setTokens(res.accessToken, res.refreshToken);
      await updateUser({
        ...res.user,
        baseRole: res.user.baseRole || user.baseRole || 'admin',
      });
      showToast({ message: `Switched to ${targetRole.toUpperCase()} Panel!`, type: 'success' });
    } catch {
      await updateUser({
        ...user,
        role: targetRole,
        name: fallbackName,
        baseRole: user.baseRole || 'admin',
      });
      showToast({ message: `Switched to ${targetRole.toUpperCase()} Panel!`, type: 'success' });
    }
  };

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PasswordFormData>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
    },
  });

  const handleLogout = async () => {
    setLogoutModalVisible(false);
    authApi.logout(refreshToken).catch(() => {});
    await logout();
    showToast({ message: 'Signed out successfully', type: 'info' });
  };

  const handleChangePassword = async (data: PasswordFormData) => {
    try {
      setChangingPassword(true);
      await authApi.changePassword({
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
      });

      setPasswordModalVisible(false);
      reset();
      showToast({
        message: 'Password changed. Please sign in with your new password.',
        type: 'success',
      });
      await logout();
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to update password');
      showToast({ message: msg, type: 'error' });
    } finally {
      setChangingPassword(false);
    }
  };

  const themeOptions: Array<{ mode: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
    { mode: 'system', label: 'System', icon: 'phone-portrait-outline' },
    { mode: 'light', label: 'Light', icon: 'sunny-outline' },
    { mode: 'dark', label: 'Dark', icon: 'moon-outline' },
  ];

  // Format readable role and station title
  const roleDisplay = user?.role === 'gate'
    ? 'Gate Security'
    : user?.role === 'store'
    ? 'Store Officer'
    : user?.role === 'supervisor'
    ? 'Supervisor'
    : 'System Administrator';

  const stationDisplay = user?.role === 'gate'
    ? 'Factory Inward Gate 1'
    : user?.role === 'store'
    ? 'Main Warehouse Store'
    : user?.role === 'supervisor'
    ? 'Floor & Quality Inspection'
    : 'Enterprise Admin Console';

  const roleThemeColor = user?.role === 'gate'
    ? '#10B981'
    : user?.role === 'store'
    ? '#8B5CF6'
    : user?.role === 'supervisor'
    ? '#0284C7'
    : '#F59E0B';

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* 1. User Profile Hero Card */}
      <Card padding={24} style={styles.userHeroCard}>
        <View style={styles.avatarContainer}>
          <Avatar name={user?.name || 'User'} size="xl" />
          <View style={[styles.activeStatusDot, { borderColor: colors.surface }]} />
        </View>

        <Text
          style={[
            styles.userName,
            {
              color: colors.text,
              fontSize: typography.fontSize['2xl'],
              fontFamily: typography.fontFamily.bold,
            },
          ]}
        >
          {user?.name || 'User Name'}
        </Text>

        <Text
          style={[
            styles.userEmail,
            {
              color: colors.textSecondary,
              fontSize: typography.fontSize.sm,
              fontFamily: typography.fontFamily.medium,
            },
          ]}
        >
          {user?.email || 'user@materialscan.com'}
        </Text>

        <View style={styles.badgeRow}>
          <View
            style={[
              styles.roleTagPill,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)',
                borderColor: roleThemeColor,
              },
            ]}
          >
            <View style={[styles.roleTagDot, { backgroundColor: roleThemeColor }]} />
            <Text style={[styles.roleTagText, { color: colors.text }]}>
              {roleDisplay.toUpperCase()}
            </Text>
          </View>
        </View>
      </Card>

      {/* 2. Focused User Details Card (Only Name, Email, Gate/Station, User ID) */}
      <Card padding={18} style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="person-circle-outline" size={20} color={colors.primary} />
          <Text
            style={[
              styles.sectionTitle,
              {
                color: colors.text,
                fontSize: typography.fontSize.base,
                fontFamily: typography.fontFamily.semiBold,
              },
            ]}
          >
            User Details
          </Text>
        </View>

        <View style={[styles.detailBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
          {/* Full Name */}
          <View style={[styles.detailRow, { borderBottomColor: colors.border }]}>
            <View style={styles.detailKeyRow}>
              <Ionicons name="person-outline" size={16} color={colors.textSecondary} />
              <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Full Name</Text>
            </View>
            <Text style={[styles.detailVal, { color: colors.text }]}>
              {user?.name || '-'}
            </Text>
          </View>

          {/* Email Address */}
          <View style={[styles.detailRow, { borderBottomColor: colors.border }]}>
            <View style={styles.detailKeyRow}>
              <Ionicons name="mail-outline" size={16} color={colors.textSecondary} />
              <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Email</Text>
            </View>
            <Text style={[styles.detailVal, { color: colors.text }]}>
              {user?.email || '-'}
            </Text>
          </View>

          {/* Assigned Panel / Gate */}
          <View style={[styles.detailRow, { borderBottomColor: colors.border }]}>
            <View style={styles.detailKeyRow}>
              <Ionicons name="shield-checkmark-outline" size={16} color={roleThemeColor} />
              <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Assigned Role</Text>
            </View>
            <View style={styles.roleValueBadge}>
              <Text style={[styles.roleValueText, { color: roleThemeColor }]}>
                {roleDisplay}
              </Text>
            </View>
          </View>

          {/* Station / Gate Post */}
          <View style={[styles.detailRow, { borderBottomColor: colors.border }]}>
            <View style={styles.detailKeyRow}>
              <Ionicons name="location-outline" size={16} color={colors.textSecondary} />
              <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Gate / Station</Text>
            </View>
            <Text style={[styles.detailVal, { color: colors.text, fontWeight: '600' }]}>
              {stationDisplay}
            </Text>
          </View>

          {/* User ID */}
          <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
            <View style={styles.detailKeyRow}>
              <Ionicons name="id-card-outline" size={16} color={colors.textSecondary} />
              <Text style={[styles.detailKey, { color: colors.textSecondary }]}>User ID</Text>
            </View>
            <Text style={[styles.detailVal, { color: colors.textSecondary, fontFamily: typography.fontFamily.semiBold }]}>
              #{user?.id || '504'}
            </Text>
          </View>
        </View>
      </Card>

      {/* 3. Admin-Only Panel Switcher (Visible ONLY when user is an administrator) */}
      {isAdmin && (
        <Card padding={16} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="swap-horizontal" size={20} color={colors.primary} />
            <Text
              style={[
                styles.sectionTitle,
                {
                  color: colors.text,
                  fontSize: typography.fontSize.base,
                  fontFamily: typography.fontFamily.semiBold,
                },
              ]}
            >
              Switch Panel (Admin)
            </Text>
          </View>

          <View style={styles.panelSwitcherRow}>
            <Pressable
              style={[
                styles.panelChip,
                user?.role === 'gate' && styles.panelChipActiveGate,
                { borderColor: user?.role === 'gate' ? '#10B981' : colors.border },
              ]}
              onPress={() => handleSwitchPanel('gate', 'Ramesh Security (Gate 1)')}
            >
              <Ionicons name="shield-checkmark" size={14} color={user?.role === 'gate' ? '#059669' : colors.textSecondary} />
              <Text style={[styles.panelChipText, { color: user?.role === 'gate' ? '#059669' : colors.text }]}>Gate</Text>
            </Pressable>

            <Pressable
              style={[
                styles.panelChip,
                user?.role === 'store' && { backgroundColor: isDark ? '#2E1065' : '#F5F3FF', borderColor: '#7C3AED' },
                { borderColor: user?.role === 'store' ? '#7C3AED' : colors.border },
              ]}
              onPress={() => handleSwitchPanel('store', 'Store Manager (Main Store)')}
            >
              <Ionicons name="file-tray-full" size={14} color={user?.role === 'store' ? '#7C3AED' : colors.textSecondary} />
              <Text style={[styles.panelChipText, { color: user?.role === 'store' ? '#7C3AED' : colors.text }]}>Store</Text>
            </Pressable>

            <Pressable
              style={[
                styles.panelChip,
                user?.role === 'supervisor' && styles.panelChipActiveSup,
                { borderColor: user?.role === 'supervisor' ? '#0284C7' : colors.border },
              ]}
              onPress={() => handleSwitchPanel('supervisor', 'Amit Kumar (Warehouse A)')}
            >
              <Ionicons name="construct" size={14} color={user?.role === 'supervisor' ? '#0284C7' : colors.textSecondary} />
              <Text style={[styles.panelChipText, { color: user?.role === 'supervisor' ? '#0284C7' : colors.text }]}>Supervisor</Text>
            </Pressable>

            <Pressable
              style={[
                styles.panelChip,
                user?.role === 'admin' && styles.panelChipActiveAdmin,
                { borderColor: user?.role === 'admin' ? colors.primary : colors.border },
              ]}
              onPress={() => handleSwitchPanel('admin', 'Admin User')}
            >
              <Ionicons name="key" size={14} color={user?.role === 'admin' ? colors.primary : colors.textSecondary} />
              <Text style={[styles.panelChipText, { color: user?.role === 'admin' ? colors.primary : colors.text }]}>Admin</Text>
            </Pressable>
          </View>
        </Card>
      )}

      {/* 3b. Admin Quick Controls (Component Lots & Alarm Stop) */}
      {isAdmin && (
        <>
          <Pressable
            onPress={() => navigation.navigate('ScansTab')}
            style={[
              styles.adminBannerCard,
              {
                backgroundColor: isDark ? '#1E293B' : '#EFF6FF',
                borderColor: isDark ? '#3B82F6' : '#BFDBFE',
              },
            ]}
          >
            <View style={styles.adminBannerIcon}>
              <Ionicons name="layers" size={20} color="#2563EB" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.adminBannerTitle, { color: colors.text }]}>
                Component Lots & Details
              </Text>
              <Text style={[styles.adminBannerSubtitle, { color: colors.textSecondary }]}>
                Accessories, POs, pieces, supervisor verification & aging
              </Text>
            </View>
            <View style={styles.adminBannerAction}>
              <Text style={styles.adminBannerActionText}>View</Text>
              <Ionicons name="chevron-forward" size={14} color="#2563EB" />
            </View>
          </Pressable>

          <Pressable
            onPress={() => {
              setCompareModalVisible(true);
              loadSheetCompare();
            }}
            style={[
              styles.adminBannerCard,
              {
                backgroundColor: isDark ? 'rgba(245, 158, 11, 0.14)' : '#FFFBEB',
                borderColor: isDark ? '#F59E0B' : '#FDE68A',
              },
            ]}
          >
            <View style={[styles.adminBannerIcon, { backgroundColor: 'rgba(245, 158, 11, 0.16)' }]}>
              <Ionicons name="git-compare" size={20} color="#D97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.adminBannerTitle, { color: colors.text }]}>
                Google Sheet vs MySQL Compare
              </Text>
              <Text style={[styles.adminBannerSubtitle, { color: colors.textSecondary }]}>
                Check which Gate/Store scans updated in Sheet & sync missing ones
              </Text>
            </View>
            <View style={[styles.adminBannerAction, { backgroundColor: '#D97706' }]}>
              <Text style={[styles.adminBannerActionText, { color: '#FFFFFF' }]}>Compare</Text>
            </View>
          </Pressable>

          {/* Modal: Google Sheet vs MySQL Compare & Sync */}
          <Modal
            visible={compareModalVisible}
            transparent
            animationType="slide"
            onRequestClose={() => setCompareModalVisible(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { backgroundColor: colors.surface, maxHeight: '88%', padding: 16 }]}>
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.modalTitle, { color: colors.text }]}>
                      Google Sheet vs MySQL Compare
                    </Text>
                    <Text style={{ fontSize: 11.5, color: colors.textSecondary, marginTop: 2 }}>
                      Live comparison of scanned Gate/Store/Supervisor records
                    </Text>
                  </View>
                  <Pressable onPress={() => setCompareModalVisible(false)} hitSlop={8}>
                    <Ionicons name="close" size={22} color={colors.textSecondary} />
                  </Pressable>
                </View>

                {/* Summary Bar */}
                {compareData && (
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                    <View style={{ flex: 1, padding: 8, borderRadius: 10, backgroundColor: '#DCFCE7', alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: '#15803D' }}>{compareData.syncedCount}</Text>
                      <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#166534' }}>Synced ✓</Text>
                    </View>
                    <View style={{ flex: 1, padding: 8, borderRadius: 10, backgroundColor: '#FEE2E2', alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: '#DC2626' }}>{compareData.outOfSyncCount}</Text>
                      <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#991B1B' }}>Not Updated</Text>
                    </View>
                    <View style={{ flex: 1, padding: 8, borderRadius: 10, backgroundColor: colors.surfaceSubtle, alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{compareData.total}</Text>
                      <Text style={{ fontSize: 10.5, fontWeight: '700', color: colors.textSecondary }}>Checked</Text>
                    </View>
                  </View>
                )}

                {/* Filter + Action Row */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      onPress={() => setCompareFilter('out_of_sync')}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: compareFilter === 'out_of_sync' ? '#DC2626' : colors.surfaceSubtle,
                      }}
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: compareFilter === 'out_of_sync' ? '#FFFFFF' : colors.textSecondary }}>
                        Not Updated ({compareData?.outOfSyncCount || 0})
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setCompareFilter('all')}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: compareFilter === 'all' ? '#2563EB' : colors.surfaceSubtle,
                      }}
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: compareFilter === 'all' ? '#FFFFFF' : colors.textSecondary }}>
                        All ({compareData?.total || 0})
                      </Text>
                    </Pressable>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      onPress={loadSheetCompare}
                      disabled={compareLoading}
                      style={{ padding: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.border }}
                    >
                      <Ionicons name="refresh" size={16} color={colors.primary} />
                    </Pressable>
                    {(compareData?.outOfSyncCount || 0) > 0 && (
                      <Pressable
                        onPress={handleSyncAllOutOfSync}
                        disabled={syncingBillNo !== null}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 8,
                          backgroundColor: '#D97706',
                        }}
                      >
                        {syncingBillNo === 'ALL' ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <>
                            <Ionicons name="cloud-upload-outline" size={14} color="#FFFFFF" />
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#FFFFFF' }}>Sync All</Text>
                          </>
                        )}
                      </Pressable>
                    )}
                  </View>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
                  {compareLoading ? (
                    <View style={{ paddingVertical: 30, alignItems: 'center', gap: 8 }}>
                      <ActivityIndicator size="large" color="#D97706" />
                      <Text style={{ fontSize: 12.5, color: colors.textSecondary }}>Comparing MySQL & Google Sheets...</Text>
                    </View>
                  ) : (() => {
                    const visibleItems = (compareData?.items || []).filter((i) =>
                      compareFilter === 'all' ? true : !i.inSync
                    );
                    if (visibleItems.length === 0) {
                      return (
                        <View style={{ paddingVertical: 28, alignItems: 'center', gap: 6 }}>
                          <Ionicons name="checkmark-done-circle" size={38} color="#16A34A" />
                          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                            All Scans Synced with Google Sheet!
                          </Text>
                        </View>
                      );
                    }
                    return visibleItems.map((it) => (
                      <View
                        key={`${it.id}-${it.billNo}`}
                        style={{
                          borderWidth: 1,
                          borderColor: it.inSync ? '#BBF7D0' : '#FECACA',
                          backgroundColor: it.inSync
                            ? (isDark ? 'rgba(22,163,74,0.08)' : '#F0FDF4')
                            : (isDark ? 'rgba(220,38,38,0.08)' : '#FEF2F2'),
                          borderRadius: 12,
                          padding: 10,
                          marginBottom: 8,
                          gap: 4,
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <View style={{ backgroundColor: '#2563EB', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                              <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>{it.docType}</Text>
                            </View>
                            <Text style={{ fontSize: 13.5, fontWeight: '800', color: colors.text }}>{it.billNo}</Text>
                          </View>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: it.inSync ? '#16A34A' : '#DC2626' }}>
                            {it.inSync ? '✓ Synced' : '⚠ Not Updated'}
                          </Text>
                        </View>

                        <Text style={{ fontSize: 11.5, color: colors.text }}>
                          MySQL: <Text style={{ fontWeight: '700' }}>{it.scanStage}</Text> • {it.scannedByName}
                        </Text>
                        <Text style={{ fontSize: 11.5, color: colors.textSecondary }}>
                          Google Sheet: <Text style={{ fontWeight: '700' }}>{it.sheetStatus}</Text>
                          {it.sheetGateInfo ? ` • ${it.sheetGateInfo}` : ''}
                        </Text>
                        {!it.inSync && it.mismatchReason ? (
                          <Text style={{ fontSize: 11, color: '#DC2626', fontWeight: '600' }}>
                            {it.mismatchReason}
                          </Text>
                        ) : null}

                        {!it.inSync && (
                          <Pressable
                            onPress={() => handleSyncSingleToSheet(it)}
                            disabled={syncingBillNo !== null}
                            style={{
                              marginTop: 4,
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6,
                              backgroundColor: '#2563EB',
                              paddingVertical: 7,
                              borderRadius: 8,
                            }}
                          >
                            {syncingBillNo === it.billNo ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <>
                                <Ionicons name="sync" size={14} color="#FFFFFF" />
                                <Text style={{ fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>
                                  Sync to Google Sheet
                                </Text>
                              </>
                            )}
                          </Pressable>
                        )}
                      </View>
                    ));
                  })()}
                </ScrollView>
              </View>
            </View>
          </Modal>

          <Pressable
            onPress={() => setCloseModalVisible(true)}
            style={[
              styles.adminBannerCard,
              {
                backgroundColor: isDark ? 'rgba(22, 163, 74, 0.14)' : '#F0FDF4',
                borderColor: isDark ? '#16A34A' : '#BBF7D0',
              },
            ]}
          >
            <View style={[styles.adminBannerIcon, { backgroundColor: 'rgba(22, 163, 74, 0.15)' }]}>
              <Ionicons name="checkmark-done-circle" size={20} color="#16A34A" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.adminBannerTitle, { color: colors.text }]}>
                Close PO / ZIP / DORI / RGP
              </Text>
              <Text style={[styles.adminBannerSubtitle, { color: colors.textSecondary }]}>
                Mark all missing scans complete and close any order in one tap
              </Text>
            </View>
            <View style={[styles.adminBannerAction, { backgroundColor: '#16A34A' }]}>
              <Text style={[styles.adminBannerActionText, { color: '#FFFFFF' }]}>Close Order</Text>
            </View>
          </Pressable>

          {/* Modal: Admin Force Close PO / ZIP / DORI / RGP */}
          <Modal
            visible={closeModalVisible}
            transparent
            animationType="fade"
            onRequestClose={() => setCloseModalVisible(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
                <View style={styles.modalHeader}>
                  <Text style={[styles.modalTitle, { color: colors.text }]}>
                    Close PO / ZIP / DORI / RGP
                  </Text>
                  <Pressable onPress={() => setCloseModalVisible(false)} hitSlop={8}>
                    <Ionicons name="close" size={22} color={colors.textSecondary} />
                  </Pressable>
                </View>

                <Text style={[styles.alarmModalDesc, { color: colors.textSecondary }]}>
                  Enter the PO, ZIP, DORI, or RGP number to mark all missing scan stages complete and close the order.
                </Text>

                {/* Type Selector Pills */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                  {(['AUTO', 'PO', 'ZIP', 'DORI', 'RGP'] as const).map((t) => {
                    const active = closeDocType === t;
                    return (
                      <Pressable
                        key={t}
                        onPress={() => setCloseDocType(t)}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 6,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: active ? '#16A34A' : colors.border,
                          backgroundColor: active ? '#16A34A' : colors.surfaceSubtle,
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFFFFF' : colors.text }}>
                          {t === 'AUTO' ? 'Auto Detect' : t}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <TextInput
                  value={closeDocNumber}
                  onChangeText={setCloseDocNumber}
                  placeholder="e.g. 11033, ZIP-3, DORI-15002, RGP-1556"
                  placeholderTextColor={colors.textSecondary}
                  autoCapitalize="characters"
                  style={[
                    styles.alarmModalInput,
                    {
                      color: colors.text,
                      borderColor: colors.border,
                      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
                    },
                  ]}
                />

                <TextInput
                  value={closeReason}
                  onChangeText={setCloseReason}
                  placeholder="Reason / Note (optional)"
                  placeholderTextColor={colors.textSecondary}
                  style={[
                    styles.alarmModalInput,
                    {
                      color: colors.text,
                      borderColor: colors.border,
                      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
                    },
                  ]}
                />

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                  <Pressable
                    onPress={() => setCloseModalVisible(false)}
                    style={[styles.alarmBtnSecondary, { flex: 1, borderColor: colors.border }]}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleForceCloseOrder}
                    disabled={closingOrder}
                    style={[styles.alarmBtnPrimary, { flex: 1, backgroundColor: '#16A34A' }]}
                  >
                    {closingOrder ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="checkmark-done" size={16} color="#FFFFFF" />
                        <Text style={styles.alarmBtnPrimaryText}>Closed</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </View>
            </View>
          </Modal>

          <View
            style={[
              styles.alarmControlCard,
              {
                backgroundColor: isDark ? 'rgba(220, 38, 38, 0.12)' : '#FEF2F2',
                borderColor: isDark ? '#EF4444' : '#FECACA',
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={styles.alarmControlIcon}>
                <Ionicons name="notifications-off" size={20} color="#DC2626" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.adminBannerTitle, { color: colors.text }]}>
                  Stop PO Alarm & Clear Tokens
                </Text>
                <Text style={[styles.adminBannerSubtitle, { color: colors.textSecondary }]}>
                  Silence ringing alarms or mute a cancelled PO across all users
                </Text>
              </View>
            </View>
            <View style={styles.alarmControlBtnRow}>
              <Pressable
                onPress={handleQuickStopAll}
                disabled={stoppingAlarm}
                style={[styles.alarmBtnPrimary, { backgroundColor: '#DC2626' }]}
              >
                {stoppingAlarm ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="stop-circle" size={16} color="#FFFFFF" />
                    <Text style={styles.alarmBtnPrimaryText}>Stop All Alarms</Text>
                  </>
                )}
              </Pressable>
              <Pressable
                onPress={() => setAlarmModalVisible(true)}
                disabled={stoppingAlarm}
                style={[
                  styles.alarmBtnSecondary,
                  {
                    backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                    borderColor: '#DC2626',
                  },
                ]}
              >
                <Ionicons name="options-outline" size={16} color="#DC2626" />
                <Text style={styles.alarmBtnSecondaryText}>Stop PO / Token</Text>
              </Pressable>
            </View>
          </View>

          {/* Modal: Stop Specific PO Alarm or Clear FCM Push Tokens */}
          <Modal
            visible={alarmModalVisible}
            transparent
            animationType="fade"
            onRequestClose={() => setAlarmModalVisible(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
                <View style={styles.modalHeader}>
                  <Text style={[styles.modalTitle, { color: colors.text }]}>
                    Stop PO Alarm / Mute Token
                  </Text>
                  <Pressable onPress={() => setAlarmModalVisible(false)} hitSlop={8}>
                    <Ionicons name="close" size={22} color={colors.textSecondary} />
                  </Pressable>
                </View>
                <Text style={[styles.alarmModalDesc, { color: colors.textSecondary }]}>
                  Enter the PO or Lot number (e.g. PO-11030, ZIP-3, 65031) to stop its alarm and block future notifications for all users.
                </Text>
                <TextInput
                  value={poToStop}
                  onChangeText={setPoToStop}
                  placeholder="e.g. PO-11030 or ZIP-3"
                  placeholderTextColor={colors.textSecondary}
                  autoCapitalize="characters"
                  style={[
                    styles.alarmModalInput,
                    {
                      color: colors.text,
                      borderColor: colors.border,
                      backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
                    },
                  ]}
                />
                <View style={styles.alarmSwitchRow}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                      Also Clear Device Push Tokens
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                      Deletes saved tokens from fcm_tokens_app across devices
                    </Text>
                  </View>
                  <Switch
                    value={clearTokensToggle}
                    onValueChange={setClearTokensToggle}
                    trackColor={{ false: '#CBD5E1', true: '#FCA5A5' }}
                    thumbColor={clearTokensToggle ? '#DC2626' : '#F1F5F9'}
                  />
                </View>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                  <Pressable
                    onPress={() => setAlarmModalVisible(false)}
                    style={[styles.alarmBtnSecondary, { flex: 1, borderColor: colors.border }]}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleStopSpecificPo}
                    disabled={stoppingAlarm}
                    style={[styles.alarmBtnPrimary, { flex: 1, backgroundColor: '#DC2626' }]}
                  >
                    {stoppingAlarm ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.alarmBtnPrimaryText}>Stop Now</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            </View>
          </Modal>
        </>
      )}

      {/* 4. Smart PO Alert & Alarm Settings */}
      <Card padding={16} style={styles.sectionCard}>
        <Pressable
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          onPress={() => navigation.navigate('NotificationSettings')}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
            <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: 'rgba(37, 99, 235, 0.12)', justifyContent: 'center', alignItems: 'center' }}>
              <Ionicons name="notifications" size={20} color="#2563EB" />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={[styles.sectionTitle, { color: colors.text, fontSize: typography.fontSize.base }]}>
                PO Alert & Alarm Settings
              </Text>
              <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                Configure siren sound, duration & test alerts
              </Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
      </Card>

      {/* 5. Appearance / Theme Card */}
      <Card padding={16} style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="color-palette-outline" size={20} color={colors.primary} />
          <Text
            style={[
              styles.sectionTitle,
              {
                color: colors.text,
                fontSize: typography.fontSize.base,
                fontFamily: typography.fontFamily.semiBold,
              },
            ]}
          >
            Appearance
          </Text>
        </View>

        <View style={[styles.themeSegment, { backgroundColor: colors.surfaceSubtle }]}>
          {themeOptions.map((opt) => {
            const isSelected = themeMode === opt.mode;
            return (
              <Pressable
                key={opt.mode}
                accessibilityRole="button"
                accessibilityLabel={`Theme: ${opt.label}`}
                onPress={() => setThemeMode(opt.mode)}
                style={[
                  styles.themeOption,
                  isSelected ? [styles.themeOptionActive, { backgroundColor: colors.surface }] : null,
                ]}
              >
                <Ionicons
                  name={opt.icon}
                  size={16}
                  color={isSelected ? colors.primary : colors.textSecondary}
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.themeOptionText,
                    {
                      color: isSelected ? colors.primary : colors.textSecondary,
                      fontFamily: isSelected ? typography.fontFamily.semiBold : typography.fontFamily.medium,
                      fontSize: typography.fontSize.sm,
                    },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* 5. Account Security & Session */}
      <Card padding={16} style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="shield-outline" size={20} color={colors.primary} />
          <Text
            style={[
              styles.sectionTitle,
              {
                color: colors.text,
                fontSize: typography.fontSize.base,
                fontFamily: typography.fontFamily.semiBold,
              },
            ]}
          >
            Security & Session
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change password"
          onPress={() => setPasswordModalVisible(true)}
          style={[styles.menuItem, { borderBottomWidth: 1, borderColor: colors.border }]}
        >
          <View style={styles.menuItemLeft}>
            <Ionicons name="key-outline" size={20} color={colors.textSecondary} />
            <Text style={[styles.menuItemText, { color: colors.text }]}>Change Password</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          onPress={() => setLogoutModalVisible(true)}
          style={[styles.menuItem, styles.logoutMenuItem]}
        >
          <View style={styles.menuItemLeft}>
            <Ionicons name="log-out-outline" size={20} color={colors.error} />
            <Text style={[styles.menuItemText, { color: colors.error, fontFamily: typography.fontFamily.semiBold }]}>
              Sign Out
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.error} />
        </Pressable>
      </Card>

      {/* App Build Brand Tag */}
      <View style={styles.buildFooter}>
        <Text style={[styles.buildTag, { color: colors.textSecondary }]}>
          MaterialScan • Enterprise Logistics Suite
        </Text>
        <Text style={[styles.buildSub, { color: colors.textSecondary }]}>
          v2.5.0 • Realtime FCM Active
        </Text>
      </View>

      {/* Change Password Modal */}
      <Modal
        visible={passwordModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Change Password</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={() => {
                  setPasswordModalVisible(false);
                  reset();
                }}
              >
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.modalForm}>
              <Controller
                control={control}
                name="currentPassword"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextField
                    label="Current Password"
                    placeholder="Enter current password"
                    secureTextEntry
                    value={value}
                    onBlur={onBlur}
                    onChangeText={onChange}
                    error={errors.currentPassword?.message}
                  />
                )}
              />

              <Controller
                control={control}
                name="newPassword"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextField
                    label="New Password"
                    placeholder="At least 8 characters"
                    secureTextEntry
                    value={value}
                    onBlur={onBlur}
                    onChangeText={onChange}
                    error={errors.newPassword?.message}
                  />
                )}
              />

              <View style={styles.modalActions}>
                <Button
                  label="Cancel"
                  variant="outline"
                  onPress={() => {
                    setPasswordModalVisible(false);
                    reset();
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  label="Update Password"
                  variant="primary"
                  onPress={handleSubmit(handleChangePassword)}
                  loading={changingPassword}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Logout Confirmation Dialog */}
      <ConfirmDialog
        visible={logoutModalVisible}
        title="Sign Out"
        message="Are you sure you want to sign out from your account?"
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        isDestructive={true}
        onConfirm={handleLogout}
        onCancel={() => setLogoutModalVisible(false)}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  userHeroCard: {
    alignItems: 'center',
    marginBottom: 16,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  avatarContainer: {
    position: 'relative',
    marginBottom: 14,
  },
  activeStatusDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#10B981',
    borderWidth: 3,
  },
  userName: {
    textAlign: 'center',
    marginBottom: 4,
  },
  userEmail: {
    textAlign: 'center',
    marginBottom: 14,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  roleTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  roleTagDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  roleTagText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  sectionCard: {
    marginBottom: 16,
    borderRadius: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  sectionTitle: {
    fontWeight: '700',
  },
  detailBox: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
  },
  detailKeyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailKey: {
    fontSize: 13,
    fontWeight: '500',
  },
  detailVal: {
    fontSize: 14,
    fontWeight: '600',
  },
  roleValueBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  roleValueText: {
    fontSize: 13,
    fontWeight: '700',
  },
  panelSwitcherRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    marginTop: 4,
  },
  panelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 5,
  },
  panelChipActiveGate: {
    backgroundColor: '#ECFDF5',
  },
  panelChipActiveSup: {
    backgroundColor: '#E0F2FE',
  },
  panelChipActiveAdmin: {
    backgroundColor: '#EEF2FF',
  },
  panelChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  themeSegment: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 4,
  },
  themeOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 8,
  },
  themeOptionActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  themeOptionText: {
    fontWeight: '600',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  menuItemText: {
    fontSize: 14,
    fontWeight: '500',
  },
  logoutMenuItem: {
    marginTop: 2,
  },
  buildFooter: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 20,
  },
  buildTag: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  buildSub: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
    opacity: 0.7,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    borderRadius: 20,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalForm: {
    gap: 14,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  adminBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
  },
  adminBannerIcon: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: 'rgba(37, 99, 235, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  adminBannerSubtitle: {
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
  },
  adminBannerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(37, 99, 235, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  adminBannerActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  alarmControlCard: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
    gap: 12,
  },
  alarmControlIcon: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: 'rgba(220, 38, 38, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  alarmControlBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  alarmBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  alarmBtnPrimaryText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  alarmBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  alarmBtnSecondaryText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#DC2626',
  },
  alarmModalDesc: {
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 12,
  },
  alarmModalInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
  },
  alarmSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
});
