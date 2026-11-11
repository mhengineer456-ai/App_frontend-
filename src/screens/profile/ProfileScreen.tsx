import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { authApi } from '../../api/endpoints';
import { getErrorMessage, getActiveBaseUrl, setCustomBaseUrl, resolveDefaultBaseUrl, LATEST_PC_IP } from '../../api/client';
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
import { useTrackingStore } from '../../store/trackingStore';

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(100),
});

type PasswordFormData = z.infer<typeof passwordSchema>;

export const ProfileScreen: React.FC = () => {
  const { colors, typography, borderRadius, isDark } = useAppTheme();
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const setTokens = useAuthStore((s) => s.setTokens);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const logout = useAuthStore((s) => s.logout);
  const themeMode = useThemeStore((s) => s.mode);
  const setThemeMode = useThemeStore((s) => s.setMode);
  const exportAllScansReport = useTrackingStore((s) => s.exportAllScansReport);
  const { showToast } = useToast();
  const isAdmin = user?.baseRole === 'admin' || user?.role === 'admin';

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

  const [logoutModalVisible, setLogoutModalVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  // Server IP / Host management
  const [serverUrl, setServerUrl] = useState(getActiveBaseUrl());
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [serverInput, setServerInput] = useState(getActiveBaseUrl());
  const [testingServer, setTestingServer] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleApplyServer = (url: string) => {
    const formatted = url.trim().replace(/\/+$/, '');
    setCustomBaseUrl(formatted);
    setServerUrl(formatted);
    setServerModalVisible(false);
    showToast({ message: `Server IP updated to ${formatted}`, type: 'success' });
  };

  const handleResetToLatestIp = () => {
    setCustomBaseUrl(LATEST_PC_IP);
    setServerUrl(LATEST_PC_IP);
    setServerInput(LATEST_PC_IP);
    showToast({ message: `Updated to Latest IP: ${LATEST_PC_IP}`, type: 'success' });
  };

  const testServerConnection = async (urlToTest: string) => {
    try {
      setTestingServer(true);
      setTestResult(null);
      const target = urlToTest.trim().replace(/\/+$/, '');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(`${target}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        setTestResult({ ok: true, msg: 'Connected successfully to backend!' });
      } else {
        setTestResult({ ok: false, msg: `Server returned HTTP ${res.status}` });
      }
    } catch (e: any) {
      setTestResult({
        ok: false,
        msg: e.name === 'AbortError' ? 'Connection timed out (check Wi-Fi)' : (e.message || 'Cannot reach host'),
      });
    } finally {
      setTestingServer(false);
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
    // Fire API logout in background without blocking UI
    authApi.logout(refreshToken).catch(() => {});
    // Instantly sign out on device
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
      // Logout after password change as required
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

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* User Info Header Card */}
      <Card padding={24} style={styles.userCard}>
        <View style={styles.avatarRow}>
          <Avatar name={user?.name || 'User'} size="xl" />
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
          {user?.name}
        </Text>

        <Text
          style={[
            styles.userEmail,
            {
              color: colors.textSecondary,
              fontSize: typography.fontSize.sm,
              fontFamily: typography.fontFamily.regular,
            },
          ]}
        >
          {user?.email}
        </Text>

        <View style={styles.badgeRow}>
          <RoleBadge role={user?.role || 'user'} size="md" />
        </View>
      </Card>

      {/* Appearance / Theme Settings */}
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
                  isSelected
                    ? [
                        styles.themeOptionActive,
                        { backgroundColor: colors.surface },
                      ]
                    : null,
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
                      fontFamily: isSelected
                        ? typography.fontFamily.semiBold
                        : typography.fontFamily.medium,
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

      {/* Role Panel Management */}
      {isAdmin ? (
        /* Admin-Only 3 Panel Role Switcher Card */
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
              Switch Active Panel (Admin Only)
            </Text>
          </View>
          <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
            As an Administrator, you can view and test all 3 panels:
          </Text>

          <View style={styles.panelSwitcherRow}>
            <Pressable
              style={[
                styles.panelChip,
                user?.role === 'gate' && styles.panelChipActiveGate,
                { borderColor: user?.role === 'gate' ? '#10B981' : colors.border },
              ]}
              onPress={() => handleSwitchPanel('gate', 'Ramesh Security (Gate 1)')}
            >
              <Ionicons
                name="shield-checkmark"
                size={15}
                color={user?.role === 'gate' ? '#059669' : colors.textSecondary}
              />
              <Text
                style={[
                  styles.panelChipText,
                  { color: user?.role === 'gate' ? '#059669' : colors.text },
                ]}
              >
                Gate Panel
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.panelChip,
                user?.role === 'store' && { backgroundColor: isDark ? '#2E1065' : '#F5F3FF', borderColor: '#7C3AED' },
                { borderColor: user?.role === 'store' ? '#7C3AED' : colors.border },
              ]}
              onPress={() => handleSwitchPanel('store', 'Store Manager (Main Store)')}
            >
              <Ionicons
                name="file-tray-full"
                size={15}
                color={user?.role === 'store' ? '#7C3AED' : colors.textSecondary}
              />
              <Text
                style={[
                  styles.panelChipText,
                  { color: user?.role === 'store' ? '#7C3AED' : colors.text },
                ]}
              >
                Store
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.panelChip,
                user?.role === 'supervisor' && styles.panelChipActiveSup,
                { borderColor: user?.role === 'supervisor' ? '#0284C7' : colors.border },
              ]}
              onPress={() => handleSwitchPanel('supervisor', 'Amit Kumar (Warehouse A)')}
            >
              <Ionicons
                name="construct"
                size={15}
                color={user?.role === 'supervisor' ? '#0284C7' : colors.textSecondary}
              />
              <Text
                style={[
                  styles.panelChipText,
                  { color: user?.role === 'supervisor' ? '#0284C7' : colors.text },
                ]}
              >
                Supervisor
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.panelChip,
                user?.role === 'admin' && styles.panelChipActiveAdmin,
                { borderColor: user?.role === 'admin' ? colors.primary : colors.border },
              ]}
              onPress={() => handleSwitchPanel('admin', 'Admin User')}
            >
              <Ionicons
                name="key"
                size={15}
                color={user?.role === 'admin' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.panelChipText,
                  { color: user?.role === 'admin' ? colors.primary : colors.text },
                ]}
              >
                Admin
              </Text>
            </Pressable>
          </View>
        </Card>
      ) : (
        /* Non-Admin: Own Role & Station Details Card */
        <Card padding={16} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons
              name={user?.role === 'gate' ? 'shield-checkmark' : 'construct'}
              size={20}
              color={user?.role === 'gate' ? '#059669' : '#0284C7'}
            />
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
              My Station & Role Details
            </Text>
          </View>
          <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
            Your account is locked to your assigned operational role.
          </Text>

          <View style={[styles.detailBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <View style={[styles.detailRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Assigned Role</Text>
              <View style={styles.detailBadge}>
                <Ionicons
                  name={user?.role === 'gate' ? 'shield-checkmark' : 'construct'}
                  size={13}
                  color={user?.role === 'gate' ? '#059669' : '#0284C7'}
                />
                <Text
                  style={[
                    styles.detailBadgeText,
                    { color: user?.role === 'gate' ? '#059669' : '#0284C7' },
                  ]}
                >
                  {user?.role === 'gate' ? 'Gate Security Officer' : 'Warehouse Supervisor'}
                </Text>
              </View>
            </View>

            <View style={[styles.detailRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Station Post</Text>
              <Text style={[styles.detailVal, { color: colors.text }]}>
                {user?.role === 'gate' ? 'Factory Inward Gate 1' : 'Receiving Warehouse Bay A'}
              </Text>
            </View>

            <View style={[styles.detailRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Access Scope</Text>
              <Text style={[styles.detailVal, { color: colors.text }]}>
                {user?.role === 'gate' ? 'Gate Scans & Inward POs Only' : 'Receiving Queue & Pickups Only'}
              </Text>
            </View>

            <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
              <Text style={[styles.detailKey, { color: colors.textSecondary }]}>Panel Switcher</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="lock-closed" size={13} color={colors.textSecondary} />
                <Text style={[styles.detailVal, { color: colors.textSecondary, fontStyle: 'italic' }]}>
                  Locked (Admin Only)
                </Text>
              </View>
            </View>
          </View>
        </Card>
      )}

      {/* Export Report Card */}
      <Card padding={16} style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="document-text-outline" size={20} color={colors.primary} />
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
            Inward Scans Export
          </Text>
        </View>
        <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
          Share or export full details of Gate and Supervisor scans with timestamps and issues.
        </Text>
        <Button
          label="Export All Scans Report (CSV)"
          variant="outline"
          size="md"
          onPress={exportAllScansReport}
          icon={<Ionicons name="share-outline" size={18} color={colors.primary} />}
          style={{ marginTop: 10 }}
        />
      </Card>

      {/* Backend Server IP Connection */}
      <Card padding={16} style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="server-outline" size={20} color={colors.primary} />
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
            Backend Server IP Connection
          </Text>
        </View>
        <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
          Active host address for scanner sync, gate verification & alerts:
        </Text>

        <View
          style={{
            backgroundColor: colors.surfaceSubtle,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 10,
            padding: 12,
            marginTop: 10,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 10, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase' }}>
              Connected Host URL
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ECFDF5', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#059669' }} />
              <Text style={{ fontSize: 10, fontWeight: '700', color: '#059669' }}>Active</Text>
            </View>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginTop: 4 }}>
            {serverUrl}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button
            label="✨ Set Latest PC IP"
            variant="primary"
            size="sm"
            onPress={handleResetToLatestIp}
            style={{ flex: 1 }}
          />
          <Button
            label="Change / Test IP"
            variant="outline"
            size="sm"
            onPress={() => {
              setServerInput(serverUrl);
              setTestResult(null);
              setServerModalVisible(true);
            }}
            style={{ flex: 1 }}
          />
        </View>
      </Card>

      {/* Account Security Settings */}
      <Card padding={16} style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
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
            <Text style={[styles.menuItemText, { color: colors.text }]}>
              Change Password
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          onPress={() => setLogoutModalVisible(true)}
          style={styles.menuItem}
        >
          <View style={styles.menuItemLeft}>
            <Ionicons name="log-out-outline" size={20} color={colors.error} />
            <Text style={[styles.menuItemText, { color: colors.error }]}>
              Sign Out
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
      </Card>

      {/* App Version Info */}
      <View style={styles.versionFooter}>
        <Text style={[styles.versionText, { color: colors.textSecondary }]}>
          MaterialScan v1.0.0
        </Text>
        <Text style={[styles.versionSub, { color: colors.textSecondary }]}>
          Expo SDK 58 • React Native 0.88
        </Text>
      </View>

      {/* Change Password Modal */}
      <Modal
        visible={passwordModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderRadius: borderRadius.lg,
              },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text
                style={[
                  styles.modalTitle,
                  {
                    color: colors.text,
                    fontSize: typography.fontSize.xl,
                    fontFamily: typography.fontFamily.bold,
                  },
                ]}
              >
                Change Password
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={() => setPasswordModalVisible(false)}
                hitSlop={8}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text
              style={[
                styles.modalDesc,
                {
                  color: colors.textSecondary,
                  fontSize: typography.fontSize.sm,
                  fontFamily: typography.fontFamily.regular,
                },
              ]}
            >
              You will be signed out afterward to verify your new password.
            </Text>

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

            <View style={styles.modalButtonsRow}>
              <View style={styles.modalCol}>
                <Button
                  label="Cancel"
                  onPress={() => setPasswordModalVisible(false)}
                  variant="outline"
                  size="sm"
                  disabled={changingPassword}
                />
              </View>
              <View style={[styles.modalCol, styles.modalColGap]}>
                <Button
                  label="Update Password"
                  onPress={handleSubmit(handleChangePassword)}
                  loading={changingPassword}
                  size="sm"
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Server IP Configuration Modal */}
      <Modal
        visible={serverModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setServerModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderRadius: borderRadius.lg,
              },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="server" size={20} color={colors.primary} />
                <Text
                  style={[
                    styles.modalTitle,
                    {
                      color: colors.text,
                      fontSize: typography.fontSize.lg,
                      fontFamily: typography.fontFamily.bold,
                    },
                  ]}
                >
                  Server Connection IP
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close server modal"
                onPress={() => setServerModalVisible(false)}
                hitSlop={8}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text
              style={[
                styles.modalDesc,
                {
                  color: colors.textSecondary,
                  fontSize: typography.fontSize.sm,
                  fontFamily: typography.fontFamily.regular,
                },
              ]}
            >
              Enter the backend host URL or pick a quick preset below:
            </Text>

            <TextField
              label="Backend Host URL"
              value={serverInput}
              onChangeText={setServerInput}
              placeholder="https://po-tracking-app.onrender.com"
              autoCapitalize="none"
              autoCorrect={false}
              leftIcon={<Ionicons name="link-outline" size={18} color={colors.textSecondary} />}
            />

            <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary, marginTop: 10, marginBottom: 6, textTransform: 'uppercase' }}>
              Quick Presets:
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              <Pressable
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#16A34A', backgroundColor: '#DCFCE7' }}
                onPress={() => {
                  setServerInput('https://po-tracking-app.onrender.com');
                  testServerConnection('https://po-tracking-app.onrender.com');
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#166534' }}>
                  🌐 Render Cloud (Production)
                </Text>
              </Pressable>
              <Pressable
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.primary, backgroundColor: '#EFF6FF' }}
                onPress={() => {
                  setServerInput(LATEST_PC_IP);
                  testServerConnection(LATEST_PC_IP);
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>
                  ✨ PC IP (192.168.1.50)
                </Text>
              </Pressable>
              <Pressable
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSubtle }}
                onPress={() => {
                  const autoDetected = resolveDefaultBaseUrl();
                  setServerInput(autoDetected);
                  testServerConnection(autoDetected);
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '600', color: colors.text }}>
                  Auto-Detect from Metro
                </Text>
              </Pressable>
              <Pressable
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSubtle }}
                onPress={() => {
                  setServerInput('http://10.0.2.2:3000');
                  testServerConnection('http://10.0.2.2:3000');
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '600', color: colors.text }}>
                  Emulator (10.0.2.2)
                </Text>
              </Pressable>
            </View>

            {testResult && (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  padding: 10,
                  borderRadius: 8,
                  marginBottom: 12,
                  backgroundColor: testResult.ok ? '#ECFDF5' : '#FEF2F2',
                  borderWidth: 1,
                  borderColor: testResult.ok ? '#A7F3D0' : '#FECACA',
                }}
              >
                <Ionicons
                  name={testResult.ok ? 'checkmark-circle' : 'alert-circle'}
                  size={16}
                  color={testResult.ok ? '#059669' : '#DC2626'}
                />
                <Text style={{ fontSize: 12, fontWeight: '600', color: testResult.ok ? '#059669' : '#DC2626', flex: 1 }}>
                  {testResult.msg}
                </Text>
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              <Button
                label={testingServer ? 'Testing...' : 'Test Connection'}
                variant="outline"
                size="md"
                disabled={testingServer}
                onPress={() => testServerConnection(serverInput)}
                style={{ flex: 1 }}
              />
              <Button
                label="Apply & Save"
                variant="primary"
                size="md"
                onPress={() => handleApplyServer(serverInput)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Logout Confirm Dialog */}
      <ConfirmDialog
        visible={logoutModalVisible}
        title="Sign Out"
        message="Are you sure you want to sign out of MaterialScan?"
        confirmLabel="Sign Out"
        isDestructive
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
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  userCard: {
    alignItems: 'center',
    marginBottom: 16,
  },
  avatarRow: {
    marginBottom: 14,
  },
  userName: {
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  userEmail: {
    marginBottom: 12,
  },
  badgeRow: {},
  sectionCard: {
    marginBottom: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: {
    marginLeft: 8,
  },
  themeSegment: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 4,
  },
  themeOption: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 8,
  },
  themeOptionActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  themeOptionText: {},
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  menuItemText: {
    fontSize: 15,
    fontWeight: '500',
    marginLeft: 12,
  },
  versionFooter: {
    alignItems: 'center',
    marginTop: 8,
    paddingVertical: 16,
  },
  versionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  versionSub: {
    fontSize: 11,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    padding: 22,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  modalTitle: {},
  modalDesc: {
    marginBottom: 18,
    lineHeight: 18,
  },
  modalButtonsRow: {
    flexDirection: 'row',
    marginTop: 8,
  },
  modalCol: {
    flex: 1,
  },
  modalColGap: {
    marginLeft: 10,
  },
  sectionSubtitle: {
    fontSize: 12,
    marginTop: 2,
    marginBottom: 10,
    lineHeight: 16,
  },
  panelSwitcherRow: {
    flexDirection: 'row',
    gap: 8,
  },
  panelChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  panelChipActiveGate: {
    backgroundColor: '#D1FAE5',
  },
  panelChipActiveSup: {
    backgroundColor: '#E0F2FE',
  },
  panelChipActiveAdmin: {
    backgroundColor: '#EFF4FF',
  },
  panelChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  detailBox: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginTop: 4,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  detailKey: {
    fontSize: 13,
    fontWeight: '500',
  },
  detailVal: {
    fontSize: 13,
    fontWeight: '600',
  },
  detailBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  detailBadgeText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
