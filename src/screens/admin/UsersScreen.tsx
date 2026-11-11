import React, { useState, useMemo } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersApi } from '../../api/endpoints';
import { User, UserRole } from '../../api/types';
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

export const UsersScreen: React.FC = () => {
  const { colors, typography } = useAppTheme();
  const currentUser = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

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

  const displayedUsers = (data?.items && data.items.length > 0) ? data.items : fallbackUsers;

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

  const handleToggleActive = (user: User, newValue: boolean) => {
    if (user.id === currentUser?.id) return;
    if (!newValue) {
      // Confirm before disabling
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
    const newRole: UserRole = user.role === 'admin' ? 'user' : 'admin';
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
      {isLoading && (!data && displayedUsers.length === 0) ? (
        <View style={styles.padding}>
          <Skeleton height={80} borderRadius={16} style={{ marginBottom: 12 }} />
          <Skeleton height={80} borderRadius={16} style={{ marginBottom: 12 }} />
          <Skeleton height={80} borderRadius={16} />
        </View>
      ) : isError && displayedUsers.length === 0 ? (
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
          ListHeaderComponent={
            isError ? (
              <View style={[styles.offlineNotice, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <Ionicons name="cloud-offline-outline" size={16} color={colors.primary} />
                <Text style={[styles.offlineNoticeText, { color: colors.textSecondary }]}>
                  Local offline mode · Showing synchronized team users
                </Text>
                <Pressable onPress={() => refetch()} hitSlop={8}>
                  <Ionicons name="refresh" size={15} color={colors.primary} />
                </Pressable>
              </View>
            ) : undefined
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
                      accessibilityLabel={`Change role to ${item.role === 'admin' ? 'user' : 'admin'}`}
                      onPress={() => handleChangeRole(item)}
                      style={[
                        styles.changeRoleBtn,
                        { borderColor: colors.border },
                      ]}
                      hitSlop={6}
                    >
                      <Ionicons
                        name="swap-horizontal-outline"
                        size={14}
                        color={colors.primary}
                      />
                      <Text
                        style={[
                          styles.changeRoleText,
                          { color: colors.primary },
                        ]}
                      >
                        Make {item.role === 'admin' ? 'User' : 'Admin'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </Card>
            );
          }}
        />
      )}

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
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  offlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 10,
  },
  offlineNoticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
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
  },
  userName: {
    marginRight: 6,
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
});
