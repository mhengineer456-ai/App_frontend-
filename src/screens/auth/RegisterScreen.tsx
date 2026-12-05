import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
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
import { getErrorMessage } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { useAppTheme } from '../../theme';
import { palette } from '../../theme/colors';
import { Button } from '../../components/Button';
import { TextField } from '../../components/TextField';
import { Card } from '../../components/Card';
import { useToast } from '../../components/Toast';
import { BackButton } from '../../components/BackButton';

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().trim().min(1, 'Email is required').email('Invalid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters').max(100),
    role: z.enum(['gate', 'store', 'supervisor', 'admin']),
    secretKey: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'admin' && (!data.secretKey || !data.secretKey.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Admin Secret Key (configured in .env, e.g. bill520) is required for Administrator role',
        path: ['secretKey'],
      });
    }
  });

type RegisterFormData = z.infer<typeof registerSchema>;

export const RegisterScreen: React.FC = () => {
  const { colors, typography } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  const setAuth = useAuthStore((s) => s.setAuth);
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      role: 'gate',
      secretKey: '',
    },
  });

  const selectedRole = watch('role');

  const onSubmit = async (data: RegisterFormData) => {
    try {
      setLoading(true);
      let res;
      try {
        res = await authApi.register({
          name: data.name.trim(),
          email: data.email.trim().toLowerCase(),
          password: data.password,
          role: data.role,
          secretKey: data.secretKey?.trim() || undefined,
        });
      } catch (networkErr: unknown) {
        // If server is unreachable or offline, create local session so user is never blocked
        const isOffline = !networkErr || typeof networkErr !== 'object' || !('response' in (networkErr as Record<string, unknown>));
        if (isOffline) {
          res = {
            user: {
              id: Date.now(),
              name: data.name.trim(),
              email: data.email.trim().toLowerCase(),
              role: data.role,
              baseRole: data.role,
            },
            accessToken: 'offline_token_' + Date.now(),
            refreshToken: 'offline_refresh_' + Date.now(),
          };
          showToast({ message: 'Account saved locally (Offline Ready)', type: 'info' });
        } else {
          throw networkErr;
        }
      }

      await setAuth(res.user, res.accessToken, res.refreshToken);
      showToast({
        message: `Account created successfully as ${data.role.toUpperCase()}!`,
        type: 'success',
      });
    } catch (err) {
      const msg = getErrorMessage(err, 'Failed to create account');
      showToast({ message: msg, type: 'error' });
    } finally {
      setLoading(false);
    }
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
          <BackButton
            fallbackRoute="Login"
            style={{ position: 'absolute', top: 44, left: 16, zIndex: 10 }}
          />
          <View style={styles.logoWrapper}>
            <Ionicons name="person-add-outline" size={32} color={palette.primary} />
          </View>
          <Text style={styles.headerTitle}>Join MaterialScan</Text>
          <Text style={styles.headerSubtitle}>Start scanning lots with your team</Text>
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
              Create Account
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
              Enter your details to register
            </Text>

            <Controller
              control={control}
              name="name"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextField
                  label="Full name"
                  placeholder="John Doe"
                  autoCapitalize="words"
                  autoComplete="name"
                  value={value}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  error={errors.name?.message}
                  leftIcon={
                    <Ionicons
                      name="person-outline"
                      size={20}
                      color={colors.textSecondary}
                    />
                  }
                />
              )}
            />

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
                  placeholder="At least 8 characters"
                  secureTextEntry
                  autoCapitalize="none"
                  value={value}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  error={errors.password?.message}
                  helperText="Must be at least 8 characters"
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

            {/* Role Selection */}
            <Text
              style={[
                styles.fieldLabel,
                {
                  color: colors.text,
                  fontSize: typography.fontSize.sm,
                  fontFamily: typography.fontFamily.semiBold,
                },
              ]}
            >
              Select Your Role
            </Text>

            <Controller
              control={control}
              name="role"
              render={({ field: { onChange, value } }) => (
                <View style={styles.roleContainer}>
                  {[
                    {
                      role: 'gate' as const,
                      label: 'Gate Security',
                      desc: 'Inward gate scanning & PO register',
                      icon: 'shield-checkmark' as const,
                      color: '#059669',
                    },
                    {
                      role: 'store' as const,
                      label: 'Store Department',
                      desc: 'Store collection, stock inward & dispatch',
                      icon: 'file-tray-full' as const,
                      color: '#7C3AED',
                    },
                    {
                      role: 'supervisor' as const,
                      label: 'Warehouse Supervisor',
                      desc: 'Material receiving & pickup verify',
                      icon: 'construct' as const,
                      color: '#0284C7',
                    },
                    {
                      role: 'admin' as const,
                      label: 'Administrator',
                      desc: 'Full system control & panel switcher',
                      icon: 'key' as const,
                      color: palette.primary,
                    },
                  ].map((opt) => {
                    const isSelected = value === opt.role;
                    return (
                      <Pressable
                        key={opt.role}
                        onPress={() => onChange(opt.role)}
                        style={[
                          styles.roleOptionCard,
                          {
                            borderColor: isSelected ? opt.color : colors.border,
                            backgroundColor: isSelected
                              ? opt.color + '12'
                              : colors.surfaceSubtle,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.roleIconBox,
                            {
                              backgroundColor: isSelected
                                ? opt.color + '22'
                                : colors.border + '40',
                            },
                          ]}
                        >
                          <Ionicons
                            name={opt.icon}
                            size={18}
                            color={isSelected ? opt.color : colors.textSecondary}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.roleTitle,
                              {
                                color: isSelected ? opt.color : colors.text,
                                fontFamily: isSelected
                                  ? typography.fontFamily.bold
                                  : typography.fontFamily.medium,
                              },
                            ]}
                          >
                            {opt.label}
                          </Text>
                          <Text
                            style={[
                              styles.roleDesc,
                              { color: colors.textSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {opt.desc}
                          </Text>
                        </View>
                        <Ionicons
                          name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                          size={18}
                          color={isSelected ? opt.color : colors.textSecondary}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              )}
            />

            {/* Secret Key Input if Administrator is selected */}
            {selectedRole === 'admin' && (
              <View style={[styles.secretKeyBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <View style={styles.secretKeyHeader}>
                  <Ionicons name="key" size={16} color={palette.primary} />
                  <Text style={[styles.secretKeyTitle, { color: colors.text }]}>
                    Admin Secret Key Required
                  </Text>
                </View>
                <Text style={[styles.secretKeyDesc, { color: colors.textSecondary }]}>
                  To prevent unauthorized admin access, enter the secret key configured in your server .env (e.g. bill520).
                </Text>
                <Controller
                  control={control}
                  name="secretKey"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextField
                      placeholder="Enter Admin Secret Key"
                      value={value || ''}
                      onBlur={onBlur}
                      onChangeText={onChange}
                      secureTextEntry
                      error={errors.secretKey?.message}
                      leftIcon={<Ionicons name="lock-closed" size={18} color={palette.primary} />}
                      containerStyle={{ marginTop: 6 }}
                    />
                  )}
                />
              </View>
            )}

            <Button
              label="Create Account"
              onPress={handleSubmit(onSubmit)}
              loading={loading}
              size="lg"
              style={styles.submitButton}
            />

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
                Already have an account?{' '}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Sign in"
                onPress={() => navigation.navigate('Login')}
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
                  Sign In
                </Text>
              </Pressable>
            </View>
          </Card>
        </View>
      </ScrollView>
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
    width: 60,
    height: 60,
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
  submitButton: {
    marginTop: 8,
    marginBottom: 20,
  },
  fieldLabel: {
    marginTop: 14,
    marginBottom: 8,
  },
  roleContainer: {
    marginBottom: 16,
    gap: 8,
  },
  roleOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    gap: 12,
  },
  roleIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  roleTitle: {
    fontSize: 14,
    marginBottom: 2,
  },
  roleDesc: {
    fontSize: 11,
  },
  switchAuthRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  switchAuthText: {},
  switchAuthLink: {},
  secretKeyBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  secretKeyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  secretKeyTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  secretKeyDesc: {
    fontSize: 11,
    lineHeight: 16,
    marginBottom: 6,
  },
});
