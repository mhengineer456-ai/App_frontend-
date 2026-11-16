import React, { useState, useMemo } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersApi } from '../../api/endpoints';
import { CreateUserResponse, User, UserRole } from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import { useAppTheme } from '../../theme';
import { Avatar } from '../../components/Avatar';
import { RoleBadge } from '../../components/RoleBadge';
import { Card } from '../../components/Card';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Skeleton } from '../../components/Skeleton';
import { ErrorState } from '../../components/ErrorState';
import { useToast } from '../../components/Toast';
import { getErrorMessage } from '../../api/client';
import { Button } from '../../components/Button';
import { TextField } from '../../components/TextField';

export const UsersScreen: React.FC = () => {
  const { colors, typography, borderRadius } = useAppTheme();
  const currentUser = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<'all' | UserRole>('all');

  // Confirmation Modal
  const [confirmModal, setConfirmModal] = useState<{
    visible: boolean;
    type: 'role' | 'active';
    user: User | null;
    targetRole?: UserRole;
    targetActive?: boolean;
  }>({
    visible: false,
    type: 'active',
    user: null,
  });

  // Add User Modal State
  const [isAddModalVisible, setIsAddModalVisible] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('supervisor');
  const [newPassword, setNewPassword] = useState('');
  const [newSecretKey, setNewSecretKey] = useState('');

  // Created Credentials Display Modal State
  const [credentialsModal, setCredentialsModal] = useState<{
    visible: boolean;
    user: (User & { tempPassword?: string }) | null;
  }>({
    visible: false,
    user: null,
  });

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['adminUsers'],
    queryFn: usersApi.getUsers,
    retry: 1,
  });

  const fallbackUsers: User[] = useMemo(() => {
    const list: User[] = [
      {
        id: 1,
        name: 'Admin User',
        email: 'admin@materialscan.com',
        role: 'admin',
        isActive: true,
        createdAt: '2026-10-25T10:00:00.000Z',
        scanCount: 15,
      },
      {
        id: 5,
        name: 'Amit Kumar (Warehouse A)',
        email: 'supervisor@billtracking.com',
        role: 'supervisor',
        isActive: true,
        createdAt: '2026-10-26T11:00:00.000Z',
        scanCount: 6,
      },
      {
        id: 6,
        name: 'Ramesh Security (Gate 1)',
        email: 'gate@billtracking.com',
        role: 'gate',
        isActive: true,
        createdAt: '2026-10-26T08:00:00.000Z',
        scanCount: 12,
      },
      {
        id: 2,
        name: 'Demo Operator',
        email: 'user@materialscan.com',
        role: 'user',
        isActive: true,
        createdAt: '2026-10-26T09:00:00.000Z',
        scanCount: 3,
      },
    ];

    if (currentUser && !list.some((u) => u.id === currentUser.id)) {
      list.unshift({
        ...currentUser,
        isActive: true,
        createdAt: new Date().toISOString(),
        scanCount: 0,
      });
    }
    return list;
  }, [currentUser]);

  const rawUsers = (data?.items && data.items.length > 0) ? data.items : fallbackUsers;

  // Filter & Search users
  const displayedUsers = useMemo(() => {
    return rawUsers.filter((u) => {
      // Role filter
      if (selectedRoleFilter !== 'all' && u.role !== selectedRoleFilter) {
        return false;
      }
      // Search query
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const matchName = (u.name || '').toLowerCase().includes(q);
      const matchEmail = (u.email || '').toLowerCase().includes(q);
      const matchId = String(u.id) === q.replace(/^#/, '');
      return matchName || matchEmail || matchId;
    });
  }, [rawUsers, selectedRoleFilter, searchQuery]);

  const supervisorCount = useMemo(() => {
    return rawUsers.filter((u) => u.role === 'supervisor' || u.baseRole === 'supervisor').length;
  }, [rawUsers]);

  // Mutations
  const roleMutation = useMutation({
    mutationFn: async ({ id, role }: { id: number; role: UserRole }) => {
      return usersApi.updateRole(id, role);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
      showToast({ message: 'User role updated', type: 'success' });
      setConfirmModal({ visible: false, type: 'role', user: null });
    },
    onError: (err) => {
      showToast({ message: getErrorMessage(err, 'Failed to update role'), type: 'error' });
      setConfirmModal({ visible: false, type: 'role', user: null });
    },
  });

  const activeMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: number; isActive: boolean }) => {
      return usersApi.updateActive(id, isActive);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
      showToast({ message: 'User status updated', type: 'success' });
      setConfirmModal({ visible: false, type: 'active', user: null });
    },
    onError: (err) => {
      showToast({ message: getErrorMessage(err, 'Failed to update user status'), type: 'error' });
      setConfirmModal({ visible: false, type: 'active', user: null });
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!newName.trim()) throw new Error('Name is required');
      if (!newEmail.trim() || !newEmail.includes('@')) throw new Error('Valid email is required');
      if (newRole === 'admin' && !newSecretKey.trim()) {
        throw new Error('Admin secret key (from server .env) is required to create an Admin account');
      }
      return usersApi.createUser({
        name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        role: newRole,
        password: newPassword.trim() || undefined,
        secretKey: newSecretKey.trim() || undefined,
      });
    },
    onSuccess: (res: CreateUserResponse) => {
      queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
      setIsAddModalVisible(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewSecretKey('');
      setNewRole('supervisor');

      // Display the generated credentials to the admin
      setCredentialsModal({
        visible: true,
        user: res.user,
      });

      showToast({ message: `${res.user.role.toUpperCase()} added successfully!`, type: 'success' });
    },
    onError: (err) => {
      showToast({ message: getErrorMessage(err, 'Failed to add user'), type: 'error' });
    },
  });

  const handleOpenAddModal = () => {
    // Generate an initial random memorable password
    const autoPass = `Sup@${Math.floor(1000 + Math.random() * 9000)}`;
    setNewPassword(autoPass);
    setNewSecretKey('');
    setNewRole('supervisor');
    setIsAddModalVisible(true);
  };

  const handleShareCredentials = async () => {
    if (!credentialsModal.user) return;
    const u = credentialsModal.user;
    const msg =
      `🔐 MaterialScan Login Credentials\n\n` +
      `Staff ID: #${u.id}\n` +
      `Name: ${u.name}\n` +
      `Assigned Role: ${u.role.toUpperCase()}\n` +
      `Login Email: ${u.email}\n` +
      `Password: ${u.tempPassword || 'Set by Admin'}\n\n` +
      `Download/Open MaterialScan app and sign in with these credentials.`;

    try {
      await Share.share({
        title: `Login Credentials for ${u.name}`,
        message: msg,
      });
    } catch {}
  };

  const handleToggleActive = (user: User, newValue: boolean) => {
    if (user.id === currentUser?.id) return;
    if (!newValue) {
      setConfirmModal({
        visible: true,
        type: 'active',
        user,
        targetActive: false,
      });
    } else {
      activeMutation.mutate({ id: user.id, isActive: true });
    }
  };

  const handleChangeRole = (user: User) => {
    if (user.id === currentUser?.id) return;
    const newRole: UserRole = user.role === 'admin' ? 'supervisor' : 'admin';
    setConfirmModal({
      visible: true,
      type: 'role',
      user,
      targetRole: newRole,
    });
  };

  const handleConfirmAction = () => {
    if (!confirmModal.user) return;
    if (confirmModal.type === 'active' && confirmModal.targetActive !== undefined) {
      activeMutation.mutate({
        id: confirmModal.user.id,
        isActive: confirmModal.targetActive,
      });
    } else if (confirmModal.type === 'role' && confirmModal.targetRole) {
      roleMutation.mutate({
        id: confirmModal.user.id,
        role: confirmModal.targetRole,
      });
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* Top Header Action Bar */}
      <View style={[styles.headerBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={styles.headerInfo}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Staff & Supervisors</Text>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
            {rawUsers.length} total staff • {supervisorCount} supervisors
          </Text>
        </View>

        <Pressable
          style={[styles.addBtn, { backgroundColor: colors.primary }]}
          onPress={handleOpenAddModal}
          hitSlop={6}
        >
          <Ionicons name="person-add" size={16} color="#FFFFFF" />
          <Text style={styles.addBtnText}>+ Add Person</Text>
        </Pressable>
      </View>

      {/* Search & Filter Bar */}
      <View style={[styles.filterBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={[styles.searchInputWrapper, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
          <Ionicons name="search" size={16} color={colors.textSecondary} />
          <TextInput
            placeholder="Search by Name, #ID or Email..."
            placeholderTextColor={colors.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={6}>
              <Ionicons name="close-circle" size={16} color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        {/* Role Pills */}
        <View style={styles.pillsRow}>
          {[
            { id: 'all', label: `All (${rawUsers.length})` },
            { id: 'supervisor', label: `Supervisors (${supervisorCount})` },
            { id: 'gate', label: 'Gate' },
            { id: 'store', label: 'Store' },
            { id: 'admin', label: 'Admin' },
          ].map((pill) => {
            const isSelected = selectedRoleFilter === pill.id;
            return (
              <Pressable
                key={pill.id}
                onPress={() => setSelectedRoleFilter(pill.id as any)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: isSelected ? colors.primary : colors.surfaceSubtle,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    { color: isSelected ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {pill.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* User List */}
      {isLoading && !data && rawUsers.length === 0 ? (
        <View style={styles.padding}>
          <Skeleton height={80} borderRadius={16} style={{ marginBottom: 12 }} />
          <Skeleton height={80} borderRadius={16} style={{ marginBottom: 12 }} />
          <Skeleton height={80} borderRadius={16} />
        </View>
      ) : isError && rawUsers.length === 0 ? (
        <View style={styles.padding}>
          <ErrorState
            title="Could not load users"
            message={(error as Error)?.message || 'Failed to fetch users'}
            onRetry={() => refetch()}
          />
        </View>
      ) : (
        <FlatList
          data={displayedUsers}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="people-outline" size={48} color={colors.textSecondary} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No Staff Found</Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                {searchQuery ? `No users match "${searchQuery}"` : 'Tap "+ Add Person" to create your first supervisor.'}
              </Text>
            </View>
          }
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
          renderItem={({ item }) => {
            const isSelf = item.id === currentUser?.id;
            const isSupervisor = item.role === 'supervisor' || item.baseRole === 'supervisor';

            return (
              <Card padding={16} style={styles.userCard}>
                <View style={styles.cardTop}>
                  <Avatar name={item.name} size="md" />
                  <View style={styles.userInfo}>
                    <View style={styles.nameRow}>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.userName,
                          {
                            color: colors.text,
                            fontSize: typography.fontSize.base,
                            fontFamily: typography.fontFamily.semiBold,
                          },
                        ]}
                      >
                        {item.name}
                      </Text>

                      {/* Unique Supervisor / Staff ID Badge */}
                      <View style={[styles.idBadge, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                        <Text style={[styles.idBadgeText, { color: colors.textSecondary }]}>#{item.id}</Text>
                      </View>

                      {isSelf && (
                        <View style={styles.youBadge}>
                          <Text style={styles.youBadgeText}>YOU</Text>
                        </View>
                      )}
                    </View>

                    <Text
                      numberOfLines={1}
                      style={[
                        styles.userEmail,
                        {
                          color: colors.textSecondary,
                          fontSize: typography.fontSize.xs,
                          fontFamily: typography.fontFamily.regular,
                        },
                      ]}
                    >
                      {item.email}
                    </Text>

                    {isSupervisor && (
                      <View style={styles.targetedRoutingTag}>
                        <Ionicons name="notifications-outline" size={11} color={colors.primary} />
                        <Text style={[styles.targetedRoutingText, { color: colors.primary }]}>
                          Targeted Alarm Routing Active
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Active Switch */}
                  <View style={styles.switchCol}>
                    <Switch
                      value={item.isActive}
                      onValueChange={(val) => handleToggleActive(item, val)}
                      disabled={isSelf || activeMutation.isPending}
                      trackColor={{ false: colors.border, true: colors.primary }}
                      thumbColor="#FFFFFF"
                    />
                    <Text
                      style={[
                        styles.activeLabel,
                        {
                          color: item.isActive ? colors.primary : colors.textSecondary,
                        },
                      ]}
                    >
                      {item.isActive ? 'Active' : 'Disabled'}
                    </Text>
                  </View>
                </View>

                <View style={[styles.cardDivider, { backgroundColor: colors.border }]} />

                <View style={styles.cardBottom}>
                  <View style={styles.roleCol}>
                    <RoleBadge role={item.role} size="sm" />
                    <Text
                      style={[
                        styles.scansText,
                        {
                          color: colors.textSecondary,
                          fontSize: typography.fontSize.xs,
                        },
                      ]}
                    >
                      {item.scanCount ?? 0} scans
                    </Text>
                  </View>

                  {!isSelf && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => handleChangeRole(item)}
                      style={[styles.changeRoleBtn, { borderColor: colors.border }]}
                      hitSlop={6}
                    >
                      <Ionicons
                        name="swap-horizontal-outline"
                        size={14}
                        color={colors.primary}
                      />
                      <Text style={[styles.changeRoleText, { color: colors.primary }]}>
                        Make {item.role === 'admin' ? 'Supervisor' : 'Admin'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </Card>
            );
          }}
        />
      )}

      {/* =========================================================================
          ADD PERSON / SUPERVISOR MODAL
          ========================================================================= */}
      <Modal
        visible={isAddModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsAddModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Add New Person / Staff</Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  Create credentials for warehouse staff or supervisors
                </Text>
              </View>
              <Pressable
                onPress={() => setIsAddModalVisible(false)}
                hitSlop={8}
                style={[styles.closeModalBtn, { backgroundColor: colors.surfaceSubtle }]}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </Pressable>
            </View>

            {/* Role Selection */}
            <Text style={[styles.inputLabel, { color: colors.text }]}>Select Role</Text>
            <View style={styles.rolePickerRow}>
              {[
                { role: 'supervisor' as UserRole, label: 'Supervisor (Recommended)', icon: 'briefcase' },
                { role: 'gate' as UserRole, label: 'Gate Security', icon: 'shield-checkmark' },
                { role: 'store' as UserRole, label: 'Store Staff', icon: 'cube' },
                { role: 'admin' as UserRole, label: 'Admin', icon: 'key' },
              ].map((item) => {
                const isSelected = newRole === item.role;
                return (
                  <Pressable
                    key={item.role}
                    onPress={() => setNewRole(item.role)}
                    style={[
                      styles.rolePickerItem,
                      {
                        backgroundColor: isSelected ? `${colors.primary}15` : colors.surfaceSubtle,
                        borderColor: isSelected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={item.icon as any}
                      size={15}
                      color={isSelected ? colors.primary : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.rolePickerLabel,
                        { color: isSelected ? colors.primary : colors.text, fontWeight: isSelected ? '700' : '500' },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Name Input */}
            <TextField
              label="Full Name (e.g., Rohit, Sanjay Kumar)"
              placeholder="Enter staff / supervisor name"
              value={newName}
              onChangeText={(text) => {
                setNewName(text);
                // Auto suggest email if email field is empty
                if (!newEmail && text.trim().length > 2) {
                  const slug = text.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
                  setNewEmail(`${slug}@materialscan.com`);
                }
              }}
              leftIcon={<Ionicons name="person-outline" size={18} color={colors.textSecondary} />}
              containerStyle={{ marginBottom: 12 }}
            />

            {/* Email Input */}
            <TextField
              label="Login Email ID"
              placeholder="e.g. rohit@materialscan.com"
              value={newEmail}
              onChangeText={setNewEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              leftIcon={<Ionicons name="mail-outline" size={18} color={colors.textSecondary} />}
              containerStyle={{ marginBottom: 12 }}
            />

            {/* Password Field with Generate Button */}
            <View style={styles.passwordHeader}>
              <Text style={[styles.inputLabel, { color: colors.text, marginBottom: 4 }]}>Login Password</Text>
              <Pressable
                onPress={() => setNewPassword(`Sup@${Math.floor(1000 + Math.random() * 9000)}`)}
                hitSlop={6}
              >
                <Text style={[styles.autoGenText, { color: colors.primary }]}>↻ Auto Generate</Text>
              </Pressable>
            </View>
            <TextField
              placeholder="Enter password (min 6 chars)"
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
              leftIcon={<Ionicons name="lock-closed-outline" size={18} color={colors.textSecondary} />}
              containerStyle={{ marginBottom: 12 }}
            />

            {/* Admin Secret Key (Required if Admin role is selected) */}
            {newRole === 'admin' && (
              <TextField
                label="Admin Secret Key (Required for Admin)"
                placeholder="Enter secret key (e.g. bill520)"
                value={newSecretKey}
                onChangeText={setNewSecretKey}
                secureTextEntry
                helperText="Server .env secret key (e.g. bill520) required to authorize Admin privileges"
                leftIcon={<Ionicons name="key-outline" size={18} color={colors.primary} />}
                containerStyle={{ marginBottom: 18 }}
              />
            )}

            <View style={styles.modalActions}>
              <Button
                label="Cancel"
                variant="outline"
                onPress={() => setIsAddModalVisible(false)}
                style={{ flex: 1, marginRight: 8 }}
              />
              <Button
                label="Create & Get Pass"
                variant="primary"
                loading={createMutation.isPending}
                onPress={() => createMutation.mutate()}
                style={{ flex: 1.4 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* =========================================================================
          SHOW CREATED CREDENTIALS MODAL (ID & PASSWORD DISPLAY)
          ========================================================================= */}
      <Modal
        visible={credentialsModal.visible}
        transparent
        animationType="fade"
        onRequestClose={() => setCredentialsModal({ visible: false, user: null })}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.credentialsCard, { backgroundColor: colors.surface }]}>
            <View style={styles.successIconBadge}>
              <Ionicons name="checkmark-circle" size={48} color="#10B981" />
            </View>

            <Text style={[styles.credTitle, { color: colors.text }]}>Login Credentials Ready</Text>
            <Text style={[styles.credSubtitle, { color: colors.textSecondary }]}>
              Account created successfully. Provide these login details to the supervisor:
            </Text>

            {credentialsModal.user && (
              <View style={[styles.credBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <View style={styles.credRow}>
                  <Text style={[styles.credKey, { color: colors.textSecondary }]}>Staff ID:</Text>
                  <Text style={[styles.credValHighlight, { color: colors.primary }]}>
                    #{credentialsModal.user.id}
                  </Text>
                </View>
                <View style={styles.credDivider} />

                <View style={styles.credRow}>
                  <Text style={[styles.credKey, { color: colors.textSecondary }]}>Name:</Text>
                  <Text style={[styles.credVal, { color: colors.text }]}>{credentialsModal.user.name}</Text>
                </View>
                <View style={styles.credDivider} />

                <View style={styles.credRow}>
                  <Text style={[styles.credKey, { color: colors.textSecondary }]}>Role:</Text>
                  <Text style={[styles.credVal, { color: colors.text }]}>
                    {credentialsModal.user.role.toUpperCase()}
                  </Text>
                </View>
                <View style={styles.credDivider} />

                <View style={styles.credRow}>
                  <Text style={[styles.credKey, { color: colors.textSecondary }]}>Login Email:</Text>
                  <Text style={[styles.credVal, { color: colors.text }]}>{credentialsModal.user.email}</Text>
                </View>
                <View style={styles.credDivider} />

                <View style={styles.credRow}>
                  <Text style={[styles.credKey, { color: colors.textSecondary }]}>Password:</Text>
                  <Text style={[styles.credValBold, { color: '#059669' }]}>
                    {credentialsModal.user.tempPassword || '******'}
                  </Text>
                </View>
              </View>
            )}

            <View style={styles.credActions}>
              <Button
                label="Share via WhatsApp / Copy"
                icon={<Ionicons name="share-social-outline" size={18} color="#FFFFFF" />}
                variant="primary"
                onPress={handleShareCredentials}
                style={{ marginBottom: 10 }}
              />

              <Button
                label="Done"
                variant="outline"
                onPress={() => setCredentialsModal({ visible: false, user: null })}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Confirmation Dialog */}
      <ConfirmDialog
        visible={confirmModal.visible}
        title={
          confirmModal.type === 'active'
            ? 'Disable User Account?'
            : `Change Role to ${confirmModal.targetRole?.toUpperCase()}?`
        }
        message={
          confirmModal.type === 'active'
            ? `Are you sure you want to disable ${confirmModal.user?.name}? They will be logged out and cannot sign in until re-enabled.`
            : `Change ${confirmModal.user?.name}'s permissions from ${confirmModal.user?.role} to ${confirmModal.targetRole}?`
        }
        confirmLabel={confirmModal.type === 'active' ? 'Disable' : 'Update Role'}
        isDestructive={confirmModal.type === 'active'}
        loading={roleMutation.isPending || activeMutation.isPending}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmModal({ visible: false, type: 'active', user: null })}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  padding: {
    padding: 16,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerInfo: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  filterBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  searchInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  pillsRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  filterPill: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  userCard: {
    marginBottom: 12,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  userInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
    flexWrap: 'wrap',
    gap: 6,
  },
  userName: {
    marginRight: 2,
  },
  idBadge: {
    paddingVertical: 1,
    paddingHorizontal: 6,
    borderRadius: 4,
    borderWidth: 1,
  },
  idBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  youBadge: {
    backgroundColor: '#E8ECFF',
    paddingVertical: 1,
    paddingHorizontal: 6,
    borderRadius: 4,
  },
  youBadgeText: {
    color: '#2F4BFF',
    fontSize: 10,
    fontWeight: '700',
  },
  userEmail: {},
  targetedRoutingTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  targetedRoutingText: {
    fontSize: 10,
    fontWeight: '600',
  },
  switchCol: {
    alignItems: 'center',
  },
  activeLabel: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
  },
  cardDivider: {
    height: 1,
    marginVertical: 12,
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  roleCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scansText: {
    marginLeft: 4,
  },
  changeRoleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  changeRoleText: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 20,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  modalContent: {
    borderRadius: 20,
    padding: 20,
    maxWidth: 500,
    alignSelf: 'center',
    width: '100%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeModalBtn: {
    padding: 4,
    borderRadius: 16,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  rolePickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  rolePickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  rolePickerLabel: {
    fontSize: 12,
  },
  passwordHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  autoGenText: {
    fontSize: 11,
    fontWeight: '700',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  credentialsCard: {
    borderRadius: 24,
    padding: 24,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
  },
  successIconBadge: {
    marginBottom: 10,
  },
  credTitle: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  credSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 18,
    lineHeight: 18,
  },
  credBox: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 20,
  },
  credRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  credDivider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 2,
  },
  credKey: {
    fontSize: 12,
    fontWeight: '500',
  },
  credVal: {
    fontSize: 13,
    fontWeight: '600',
  },
  credValHighlight: {
    fontSize: 14,
    fontWeight: '800',
  },
  credValBold: {
    fontSize: 14,
    fontWeight: '800',
  },
  credActions: {
    width: '100%',
  },
});
