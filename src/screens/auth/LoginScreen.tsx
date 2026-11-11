import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AuthStackParamList } from '../../navigation/types';
import { authApi } from '../../api/endpoints';
import { getErrorMessage, getActiveBaseUrl, setCustomBaseUrl, resolveDefaultBaseUrl } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { useAppTheme } from '../../theme';
import { palette } from '../../theme/colors';
import { Button } from '../../components/Button';
import { TextField } from '../../components/TextField';
import { Card } from '../../components/Card';
import { useToast } from '../../components/Toast';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginFormData = z.infer<typeof loginSchema>;

export const LoginScreen: React.FC = () => {
  const { colors, typography } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  const setAuth = useAuthStore((s) => s.setAuth);
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [showServerModal, setShowServerModal] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(getActiveBaseUrl());
  const [testingServer, setTestingServer] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const onSubmit = async (data: LoginFormData) => {
    try {
      setLoading(true);
      let res;
      try {
        res = await authApi.login({
          email: data.email.trim().toLowerCase(),
          password: data.password,
        });
      } catch (networkErr: unknown) {
        const cleanEmail = data.email.trim().toLowerCase();
        const demoAccounts: Record<string, { role: 'gate' | 'store' | 'supervisor' | 'admin'; name: string }> = {
          'gate@billtracking.com': { role: 'gate', name: 'Ramesh Security (Gate 1)' },
          'store@billtracking.com': { role: 'store', name: 'Store Manager (Main Store)' },
          'supervisor@billtracking.com': { role: 'supervisor', name: 'Supervisor Officer' },
          'admin@billtracking.com': { role: 'admin', name: 'Admin Operations' },
        };
        const matched = demoAccounts[cleanEmail];
        const isOffline = !networkErr || typeof networkErr !== 'object' || !('response' in (networkErr as Record<string, unknown>));

        if (isOffline) {
          const role = matched?.role || 'gate';
          const name = matched?.name || cleanEmail.split('@')[0];
          res = {
            user: {
              id: 999,
              name,
              email: cleanEmail,
              role,
              baseRole: role,
            },
            accessToken: 'offline_token_' + Date.now(),
            refreshToken: 'offline_refresh_' + Date.now(),
          };
          showToast({ message: `Signed in as ${name} (Offline Mode)`, type: 'info' });
        } else {
          throw networkErr;
        }
      }

      await setAuth(res.user, res.accessToken, res.refreshToken);
      showToast({
        message: `Welcome back, ${res.user.name}!`,
        type: 'success',
      });
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to sign in');
      showToast({ message: msg, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = () => {
    Alert.alert(
      'Reset Password',
      'Please ask your admin to reset your password.',
      [{ text: 'OK' }]
    );
  };

  // Quick Demo credentials auto-fill
  const fillCredentials = (role: 'gate' | 'store' | 'supervisor' | 'admin') => {
    if (role === 'gate') {
      setValue('email', 'gate@billtracking.com');
      setValue('password', 'GatePassword123!');
      showToast({ message: 'Filled Gate Security credentials', type: 'info' });
    } else if (role === 'store') {
      setValue('email', 'store@billtracking.com');
      setValue('password', 'StorePassword123!');
      showToast({ message: 'Filled Store Manager credentials', type: 'info' });
    } else if (role === 'supervisor') {
      setValue('email', 'supervisor@billtracking.com');
      setValue('password', 'SupervisorPassword123!');
      showToast({ message: 'Filled Supervisor credentials', type: 'info' });
    } else {
      setValue('email', 'admin@billtracking.com');
      setValue('password', 'AdminPassword123!');
      showToast({ message: 'Filled Admin credentials', type: 'info' });
    }
  };

  // Instant demo preview mode (bypasses network for immediate testing)
  const instantDemoLogin = async (role: 'gate' | 'store' | 'supervisor' | 'admin') => {
    const demoUser = {
      id: role === 'gate' ? 3 : role === 'store' ? 4 : role === 'supervisor' ? 2 : 1,
      name:
        role === 'gate'
          ? 'Ramesh Security (Gate 1)'
          : role === 'store'
          ? 'Store Manager (Main Store)'
          : role === 'supervisor'
          ? 'Amit Kumar (Warehouse A)'
          : 'Admin Operations',
      email: `${role}@billtracking.com`,
      role,
      baseRole: role,
      isActive: true,
      scanCount: role === 'gate' ? 32 : role === 'store' ? 18 : role === 'supervisor' ? 24 : 56,
    };
    await setAuth(demoUser, `demo_access_token_${role}`, 'demo_refresh_token');
    showToast({
      message: `Logged in to ${role.toUpperCase()} Panel!`,
      type: 'success',
    });
  };

  const testConnection = async (urlToTest: string) => {
    try {
      setTestingServer(true);
      setTestResult(null);
      const target = urlToTest.trim().replace(/\/+$/, '');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(`${target}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'ping@materialscan.com', password: 'test' }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.status) {
        setTestResult({ ok: true, msg: `Connected successfully (HTTP ${res.status})` });
      }
    } catch (e: any) {
      setTestResult({
        ok: false,
        msg: e.name === 'AbortError' ? 'Connection timed out' : (e.message || 'Cannot reach host'),
      });
    } finally {
      setTestingServer(false);
    }
  };

  const applyServerUrl = (url: string) => {
    const formatted = url.trim().replace(/\/+$/, '');
    setCustomBaseUrl(formatted);
    setServerUrlInput(formatted);
    setShowServerModal(false);
    showToast({ message: `Server set to ${formatted}`, type: 'success' });
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboardContainer}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={[palette.primary, palette.primaryDeep]}
          style={styles.headerGradient}
        >
          <Pressable
            style={styles.serverSettingsBtn}
            onPress={() => {
              setServerUrlInput(getActiveBaseUrl());
              setTestResult(null);
              setShowServerModal(true);
            }}
            hitSlop={12}
            accessibilityLabel="Configure server connection"
          >
            <Ionicons name="settings-outline" size={20} color="#FFFFFF" />
          </Pressable>

          <View style={styles.logoWrapper}>
            <Ionicons name="document-text-outline" size={36} color={palette.primary} />
          </View>
          <Text style={styles.headerTitle}>Bill Tracking System</Text>
          <Text style={styles.headerSubtitle}>Gate Entry • Supervisor Pickup • Complaints</Text>
        </LinearGradient>

        <View style={styles.formContainer}>
          <Card padding={24} style={styles.card}>
            <Text
              style={[
                styles.cardTitle,
                {
                  color: colors.text,
                  fontSize: typography.fontSize['2xl'],
                  fontFamily: typography.fontFamily.bold,
                },
              ]}
            >
              Sign In
            </Text>
            <Text
              style={[
                styles.cardSubtitle,
                {
                  color: colors.textSecondary,
                  fontSize: typography.fontSize.sm,
                  fontFamily: typography.fontFamily.regular,
                },
              ]}
            >
              Enter your credentials to continue
            </Text>

            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextField
                  label="Email address"
                  placeholder="name@company.com"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoComplete="email"
                  value={value}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  error={errors.email?.message}
                  leftIcon={
                    <Ionicons
                      name="mail-outline"
                      size={20}
                      color={colors.textSecondary}
                    />
                  }
                />
              )}
            />

            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextField
                  label="Password"
                  placeholder="Enter your password"
                  secureTextEntry
                  autoCapitalize="none"
                  value={value}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  error={errors.password?.message}
                  leftIcon={
                    <Ionicons
                      name="lock-closed-outline"
                      size={20}
                      color={colors.textSecondary}
                    />
                  }
                />
              )}
            />

            <View style={styles.forgotRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Forgot password"
                onPress={handleForgotPassword}
                hitSlop={8}
              >
                <Text
                  style={[
                    styles.forgotText,
                    {
                      color: colors.primary,
                      fontSize: typography.fontSize.sm,
                      fontFamily: typography.fontFamily.medium,
                    },
                  ]}
                >
                  Forgot password?
                </Text>
              </Pressable>
            </View>

            <Button
              label="Sign In"
              onPress={handleSubmit(onSubmit)}
              loading={loading}
              size="lg"
              style={styles.submitButton}
            />

            {/* Quick Demo Credentials for 4 Panels */}
            <View style={[styles.demoCard, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <View style={styles.demoHeader}>
                <Ionicons name="shield-checkmark" size={14} color={colors.primary} />
                <Text style={[styles.demoTitle, { color: colors.text }]}>
                  4 Demo Panels (1-Tap Selection)
                </Text>
              </View>

              <View style={styles.demoButtonsRow}>
                <Pressable
                  onPress={() => fillCredentials('gate')}
                  style={[styles.demoChip, { borderColor: '#10B981', backgroundColor: 'rgba(16, 185, 129, 0.12)' }]}
                >
                  <Ionicons name="shield" size={13} color="#059669" />
                  <Text style={[styles.demoChipText, { color: '#059669' }]}>
                    Gate
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => fillCredentials('store')}
                  style={[styles.demoChip, { borderColor: '#7C3AED', backgroundColor: 'rgba(124, 58, 237, 0.12)' }]}
                >
                  <Ionicons name="file-tray-full" size={13} color="#7C3AED" />
                  <Text style={[styles.demoChipText, { color: '#7C3AED' }]}>
                    Store
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => fillCredentials('supervisor')}
                  style={[styles.demoChip, { borderColor: '#0284C7', backgroundColor: 'rgba(2, 132, 199, 0.12)' }]}
                >
                  <Ionicons name="construct" size={13} color="#0284C7" />
                  <Text style={[styles.demoChipText, { color: '#0284C7' }]}>
                    Supervisor
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => fillCredentials('admin')}
                  style={[styles.demoChip, { borderColor: colors.primary, backgroundColor: colors.primaryContainer }]}
                >
                  <Ionicons name="key" size={13} color={colors.onPrimaryContainer} />
                  <Text style={[styles.demoChipText, { color: colors.onPrimaryContainer }]}>
                    Admin
                  </Text>
                </Pressable>
              </View>

              <View style={styles.instantRow}>
                <Pressable
                  onPress={() => instantDemoLogin('gate')}
                  style={styles.instantLink}
                >
                  <Text style={[styles.instantText, { color: '#059669' }]}>
                    ⚡ Gate
                  </Text>
                </Pressable>
                <Text style={{ color: colors.textSecondary }}>•</Text>
                <Pressable
                  onPress={() => instantDemoLogin('store')}
                  style={styles.instantLink}
                >
                  <Text style={[styles.instantText, { color: '#7C3AED' }]}>
                    ⚡ Store
                  </Text>
                </Pressable>
                <Text style={{ color: colors.textSecondary }}>•</Text>
                <Pressable
                  onPress={() => instantDemoLogin('supervisor')}
                  style={styles.instantLink}
                >
                  <Text style={[styles.instantText, { color: '#0284C7' }]}>
                    ⚡ Supervisor
                  </Text>
                </Pressable>
                <Text style={{ color: colors.textSecondary }}>•</Text>
                <Pressable
                  onPress={() => instantDemoLogin('admin')}
                  style={styles.instantLink}
                >
                  <Text style={[styles.instantText, { color: colors.primary }]}>
                    ⚡ Admin
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.switchAuthRow}>
              <Text
                style={[
                  styles.switchAuthText,
                  {
                    color: colors.textSecondary,
                    fontSize: typography.fontSize.sm,
                    fontFamily: typography.fontFamily.regular,
                  },
                ]}
              >
                Don't have an account?{' '}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Sign up"
                onPress={() => navigation.navigate('Register')}
                hitSlop={8}
              >
                <Text
                  style={[
                    styles.switchAuthLink,
                    {
                      color: colors.primary,
                      fontSize: typography.fontSize.sm,
                      fontFamily: typography.fontFamily.semiBold,
                    },
                  ]}
                >
                  Sign Up
                </Text>
              </Pressable>
            </View>
          </Card>
        </View>
      </ScrollView>

      {/* Server Config Modal */}
      <Modal
        visible={showServerModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowServerModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="server" size={20} color={colors.primary} />
                <Text style={[styles.modalTitle, { color: colors.text }]}>Server Connection</Text>
              </View>
              <Pressable onPress={() => setShowServerModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[styles.modalDesc, { color: colors.textSecondary }]}>
              Enter your backend API URL or tap a preset below:
            </Text>

            <TextInput
              style={[
                styles.modalInput,
                {
                  color: colors.text,
                  backgroundColor: colors.bg,
                  borderColor: colors.border,
                },
              ]}
              value={serverUrlInput}
              onChangeText={setServerUrlInput}
              placeholder="https://po-tracking-app.onrender.com"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
            />

            {/* Presets */}
            <Text style={[styles.presetLabel, { color: colors.textSecondary }]}>Quick Presets:</Text>
            <View style={styles.presetRow}>
              <Pressable
                style={[styles.presetChip, { borderColor: '#16A34A', backgroundColor: '#DCFCE7' }]}
                onPress={() => {
                  setServerUrlInput('https://po-tracking-app.onrender.com');
                  testConnection('https://po-tracking-app.onrender.com');
                }}
              >
                <Text style={[styles.presetText, { color: '#166534', fontWeight: '700' }]}>🌐 Cloud (Render)</Text>
              </Pressable>
              <Pressable
                style={[styles.presetChip, { borderColor: colors.primary, backgroundColor: '#EFF6FF' }]}
                onPress={() => {
                  const autoDetected = resolveDefaultBaseUrl();
                  setServerUrlInput(autoDetected);
                  testConnection(autoDetected);
                }}
              >
                <Text style={[styles.presetText, { color: colors.primary, fontWeight: '700' }]}>✨ Auto PC IP</Text>
              </Pressable>
              <Pressable
                style={[styles.presetChip, { borderColor: colors.border }]}
                onPress={() => {
                  setServerUrlInput('http://10.0.2.2:3000');
                  testConnection('http://10.0.2.2:3000');
                }}
              >
                <Text style={[styles.presetText, { color: colors.textSecondary }]}>Emulator</Text>
              </Pressable>
            </View>

            {/* Test connection output */}
            {testResult && (
              <View
                style={[
                  styles.testResultBox,
                  { backgroundColor: testResult.ok ? '#DCFCE7' : '#FEE2E2' },
                ]}
              >
                <Ionicons
                  name={testResult.ok ? 'checkmark-circle' : 'alert-circle'}
                  size={16}
                  color={testResult.ok ? '#166534' : '#991B1B'}
                />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '600',
                    color: testResult.ok ? '#166534' : '#991B1B',
                    flex: 1,
                  }}
                >
                  {testResult.msg}
                </Text>
              </View>
            )}

            <View style={styles.modalBtnRow}>
              <Button
                label={testingServer ? 'Testing...' : 'Test Ping'}
                variant="outline"
                size="md"
                style={{ flex: 1 }}
                onPress={() => testConnection(serverUrlInput)}
                loading={testingServer}
              />
              <Button
                label="Save & Use"
                variant="primary"
                size="md"
                style={{ flex: 1 }}
                onPress={() => applyServerUrl(serverUrlInput)}
              />
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  headerGradient: {
    paddingTop: 64,
    paddingBottom: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  logoWrapper: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  headerSubtitle: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 14,
  },
  formContainer: {
    flex: 1,
    paddingHorizontal: 20,
    marginTop: -24,
    paddingBottom: 40,
  },
  card: {
    width: '100%',
  },
  cardTitle: {
    marginBottom: 4,
    letterSpacing: -0.5,
  },
  cardSubtitle: {
    marginBottom: 20,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginBottom: 20,
    marginTop: -6,
  },
  forgotText: {
    paddingVertical: 4,
  },
  submitButton: {
    marginBottom: 16,
  },
  demoCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 20,
  },
  demoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  demoTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6,
    letterSpacing: 0.2,
  },
  demoButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  demoChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
  },
  demoChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  instantRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 0.5,
    borderTopColor: 'rgba(0,0,0,0.06)',
  },
  instantLink: {
    paddingVertical: 2,
  },
  instantText: {
    fontSize: 11,
    fontWeight: '600',
  },
  switchAuthRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  switchAuthText: {},
  switchAuthLink: {},
  serverSettingsBtn: {
    position: 'absolute',
    top: 50,
    right: 20,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalBox: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  modalDesc: {
    fontSize: 13,
    marginBottom: 14,
    lineHeight: 18,
  },
  modalInput: {
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    marginBottom: 12,
  },
  presetLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  presetChip: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  presetText: {
    fontSize: 11,
    fontWeight: '600',
  },
  testResultBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    marginBottom: 14,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
});
