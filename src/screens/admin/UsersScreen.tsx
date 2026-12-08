import React, { useState, useMemo } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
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

export interface DepartmentMeta {
  id: string;
  label: string;
  icon: string;
  color: string;
  bg: string;
  isCustom?: boolean;
}

export const DEFAULT_DEPARTMENTS: DepartmentMeta[] = [
  { id: 'packing', label: 'Packing', icon: 'archive-outline', color: '#8B5CF6', bg: '#F3E8FF' },
  { id: 'stitching', label: 'Stitching', icon: 'shirt-outline', color: '#EC4899', bg: '#FCE7F3' },
  { id: 'overlock', label: 'Overlock', icon: 'infinite-outline', color: '#06B6D4', bg: '#CFFAFE' },
  { id: 'store', label: 'Store', icon: 'cube-outline', color: '#D97706', bg: '#FEF3C7' },
  { id: 'cutting', label: 'Cutting', icon: 'cut-outline', color: '#EF4444', bg: '#FEE2E2' },
  { id: 'kaagbutton', label: 'Kaaj Button', icon: 'disc-outline', color: '#10B981', bg: '#D1FAE5' },
  { id: 'washing', label: 'Washing', icon: 'water-outline', color: '#2563EB', bg: '#DBEAFE' },
];

export const getDepartmentMeta = (dept?: string | null): DepartmentMeta | null => {
  if (!dept || !dept.trim()) return null;
  const raw = dept.trim();
  const normalized = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  const found = DEFAULT_DEPARTMENTS.find(
    (d) => d.id === normalized || d.id === raw.toLowerCase() || d.label.toLowerCase() === raw.toLowerCase()
  );
  if (found) return found;

  // Custom dynamically generated colors for manually added departments
  const colors = [
    { color: '#4F46E5', bg: '#EEF2FF' },
    { color: '#059669', bg: '#D1FAE5' },
    { color: '#D97706', bg: '#FEF3C7' },
    { color: '#DB2777', bg: '#FCE7F3' },
    { color: '#0284C7', bg: '#E0F2FE' },
    { color: '#7C3AED', bg: '#EDE9FE' },
  ];
  let hash = 0;
  for (let i = 0; i < raw.length; i++) hash = (hash + raw.charCodeAt(i)) % colors.length;
  const picked = colors[hash];

  return {
    id: normalized || raw.toLowerCase(),
    label: raw.charAt(0).toUpperCase() + raw.slice(1),
    icon: 'business-outline',
    color: picked.color,
    bg: picked.bg,
    isCustom: true,
  };
};

export const UsersScreen: React.FC = () => {
  const { colors, typography, borderRadius } = useAppTheme();
  const currentUser = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<string>('all');

  // Confirmation Modal
  const [confirmModal, setConfirmModal] = useState<{
    visible: boolean;
    type: 'role' | 'active' | 'delete';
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
  const [newDepartment, setNewDepartment] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [newSecretKey, setNewSecretKey] = useState('');

  // Custom Departments (Manually added by Admin)
  const [customDepartments, setCustomDepartments] = useState<string[]>([]);
  const [showManualDeptInput, setShowManualDeptInput] = useState(false);
  const [customDeptInput, setCustomDeptInput] = useState('');

  // Department Change Modal State (for existing user)
  const [deptModal, setDeptModal] = useState<{
    visible: boolean;
    user: User | null;
  }>({
    visible: false,
    user: null,
  });
  const [showModalManualDeptInput, setShowModalManualDeptInput] = useState(false);
  const [modalCustomDeptInput, setModalCustomDeptInput] = useState('');

  // Password Visibility Toggle per user
  const [visiblePasswords, setVisiblePasswords] = useState<Record<number, boolean>>({});

  // Change Password Modal State
  const [changePasswordModal, setChangePasswordModal] = useState<{
    visible: boolean;
    user: User | null;
    newPassword: string;
  }>({
    visible: false,
    user: null,
    newPassword: '',
  });

  // Created / Updated Credentials Display Modal State
  const [credentialsModal, setCredentialsModal] = useState<{
    visible: boolean;
    user: (User & { tempPassword?: string }) | null;
    title?: string;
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
        plainPassword: 'AdminPassword123!',
        createdAt: '2026-10-25T10:00:00.000Z',
        scanCount: 15,
      },
      {
        id: 5,
        name: 'Amit Kumar (Warehouse A)',
        email: 'supervisor@billtracking.com',
        role: 'supervisor',
        isActive: true,
        plainPassword: 'SupervisorPassword123!',
        createdAt: '2026-10-26T11:00:00.000Z',
        scanCount: 6,
      },
      {
        id: 6,
        name: 'Ramesh Security (Gate 1)',
        email: 'gate@billtracking.com',
        role: 'gate',
        isActive: true,
        plainPassword: 'GatePassword123!',
        createdAt: '2026-10-26T08:00:00.000Z',
        scanCount: 12,
      },
      {
        id: 2,
        name: 'Demo Operator',
        email: 'user@materialscan.com',
        role: 'user',
        isActive: true,
        plainPassword: 'UserPassword123!',
        createdAt: '2026-10-26T09:00:00.000Z',
        scanCount: 3,
      },
    ];

    if (currentUser && !list.some((u) => u.id === currentUser.id)) {
      list.unshift({
        ...currentUser,
        isActive: true,
        plainPassword: 'AdminPassword123!',
        createdAt: new Date().toISOString(),
        scanCount: 0,
      });
    }
    return list;
  }, [currentUser]);

  const rawUsers = (data?.items && data.items.length > 0) ? data.items : fallbackUsers;

  // Dynamically merged list of all departments (Default 7 + User Assigned + Manually Added)
  const allDepartments = useMemo(() => {
    const list: DepartmentMeta[] = [...DEFAULT_DEPARTMENTS];
    const existingKeys = new Set(list.map((d) => d.label.toLowerCase()));

    const userDepts = rawUsers
      .map((u) => u.department)
      .filter((d): d is string => !!d && d.trim().length > 0);

    const merged = [...customDepartments, ...userDepts];
    merged.forEach((name) => {
      const clean = name.trim();
      const lower = clean.toLowerCase();
      if (!existingKeys.has(lower)) {
        existingKeys.add(lower);
        const meta = getDepartmentMeta(clean);
        if (meta) list.push(meta);
      }
    });

    return list;
  }, [rawUsers, customDepartments]);

  const handleAddCustomDepartment = () => {
    const trimmed = customDeptInput.trim();
    if (!trimmed) {
      showToast({ message: 'Please enter department name', type: 'error' });
      return;
    }
    const cleanLabel = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    if (!customDepartments.some((d) => d.toLowerCase() === cleanLabel.toLowerCase())) {
      setCustomDepartments((prev) => [...prev, cleanLabel]);
    }
    setNewDepartment(cleanLabel);
    setCustomDeptInput('');
    setShowManualDeptInput(false);
    showToast({ message: `Department "${cleanLabel}" added & selected`, type: 'success' });
  };

  const handleAddModalCustomDepartment = () => {
    if (!deptModal.user) return;
    const trimmed = modalCustomDeptInput.trim();
    if (!trimmed) {
      showToast({ message: 'Please enter department name', type: 'error' });
      return;
    }
    const cleanLabel = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    if (!customDepartments.some((d) => d.toLowerCase() === cleanLabel.toLowerCase())) {
      setCustomDepartments((prev) => [...prev, cleanLabel]);
    }
    departmentMutation.mutate({
      id: deptModal.user.id,
      department: cleanLabel,
    });
    setModalCustomDeptInput('');
    setShowModalManualDeptInput(false);
  };

  // Filter & Search users
  const displayedUsers = useMemo(() => {
    return rawUsers.filter((u) => {
      // Role or Department filter
      if (selectedFilter !== 'all') {
        const isRole = ['admin', 'supervisor', 'gate', 'store', 'user'].includes(selectedFilter);
        if (isRole) {
          if (u.role !== selectedFilter && u.baseRole !== selectedFilter) return false;
        } else {
          // Department filter
          const normalizedDept = (u.department || '').toLowerCase().replace(/[^a-z]/g, '');
          const targetDept = selectedFilter.toLowerCase().replace(/[^a-z]/g, '');
          if (normalizedDept !== targetDept) return false;
        }
      }
      // Search query
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const matchName = (u.name || '').toLowerCase().includes(q);
      const matchEmail = (u.email || '').toLowerCase().includes(q);
      const matchId = String(u.id) === q.replace(/^#/, '');
      const matchDept = (u.department || '').toLowerCase().includes(q);
      return matchName || matchEmail || matchId || matchDept;
    });
  }, [rawUsers, selectedFilter, searchQuery]);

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

  const departmentMutation = useMutation({
    mutationFn: async ({ id, department }: { id: number; department: string | null }) => {
      return usersApi.updateDepartment(id, department);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
      setDeptModal({ visible: false, user: null });
      showToast({ message: 'Department updated successfully!', type: 'success' });
    },
    onError: (err) => {
      showToast({ message: getErrorMessage(err, 'Failed to update department'), type: 'error' });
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

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      return usersApi.deleteUser(id);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
      showToast({ message: res.message || 'User ID deleted permanently', type: 'success' });
      setConfirmModal({ visible: false, type: 'delete', user: null });
    },
    onError: (err) => {
      showToast({ message: getErrorMessage(err, 'Failed to delete user'), type: 'error' });
      setConfirmModal({ visible: false, type: 'delete', user: null });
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
        department: newDepartment || (newRole === 'store' ? 'store' : null),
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
      setNewDepartment(null);

      // Display the generated credentials to the admin
      setCredentialsModal({
        visible: true,
        user: res.user,
      });

      showToast({ message: `${res.user.role.toUpperCase()} added successfully!`, type: 'success' });
    },
    onError: (err) => {
      const msg = getErrorMessage(err, 'Failed to add user');
      if (msg.toLowerCase().includes('route not found') || msg.toLowerCase().includes('404')) {
        showToast({
          message: 'Render server is updating. Please push backend commits or wait for build to complete.',
          type: 'error',
        });
      } else {
        showToast({ message: msg, type: 'error' });
      }
    },
  });

  const handleOpenAddModal = () => {
    // Generate an initial random memorable password
    const autoPass = `Sup@${Math.floor(1000 + Math.random() * 9000)}`;
    setNewPassword(autoPass);
    setNewSecretKey('');
    setNewRole('supervisor');
    setNewDepartment(null);
    setIsAddModalVisible(true);
  };

  const changePasswordMutation = useMutation({
    mutationFn: async ({ id, password }: { id: number; password: string }) => {
      return usersApi.updatePassword(id, password);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
      setChangePasswordModal({ visible: false, user: null, newPassword: '' });
      setCredentialsModal({
        visible: true,
        user: {
          ...res.user,
          tempPassword: res.newPassword,
        },
        title: 'New Password Created!',
      });
      showToast({ message: `Password for ${res.user.name} updated!`, type: 'success' });
    },
    onError: (err) => {
      showToast({ message: getErrorMessage(err, 'Failed to update password'), type: 'error' });
    },
  });

  const togglePasswordVisibility = (userId: number) => {
    setVisiblePasswords((prev) => ({
      ...prev,
      [userId]: !prev[userId],
    }));
  };

  const handleOpenChangePasswordModal = (user: User) => {
    const autoPass = `Sup@${Math.floor(1000 + Math.random() * 9000)}`;
    setChangePasswordModal({
      visible: true,
      user,
      newPassword: autoPass,
    });
  };

  const handleShareSingleUserCredentials = async (user: User) => {
    const plainPass = user.plainPassword || 'SupervisorPassword123!';
    const deptInfo = user.department ? `Department: ${getDepartmentMeta(user.department)?.label || user.department}\n` : '';
    const msg =
      `🔐 MaterialScan Login Credentials\n\n` +
      `Staff ID: #${user.id}\n` +
      `Name: ${user.name}\n` +
      deptInfo +
      `Assigned Role: ${user.role.toUpperCase()}\n` +
      `Login Email: ${user.email}\n` +
      `Password: ${plainPass}\n\n` +
      `Download/Open MaterialScan app and sign in with these credentials.`;

    try {
      await Share.share({
        title: `Login Credentials for ${user.name}`,
        message: msg,
      });
    } catch {}
  };

  const handleShareCredentials = async () => {
    if (!credentialsModal.user) return;
    const u = credentialsModal.user;
    const deptInfo = u.department ? `Department: ${getDepartmentMeta(u.department)?.label || u.department}\n` : '';
    const msg =
      `🔐 MaterialScan Login Credentials\n\n` +
      `Staff ID: #${u.id}\n` +
      `Name: ${u.name}\n` +
      deptInfo +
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

  const handleDeleteUser = (user: User) => {
    if (user.id === currentUser?.id) {
      showToast({ message: 'You cannot delete your own admin account while signed in.', type: 'error' });
      return;
    }

    setConfirmModal({
      visible: true,
      type: 'delete',
      user,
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
    } else if (confirmModal.type === 'delete') {
      deleteMutation.mutate(confirmModal.user.id);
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

        {/* Role & Department Pills (Horizontal Scrollable) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.pillsScroll}
        >
          {[
            { id: 'all', label: `All (${rawUsers.length})` },
            { id: 'supervisor', label: `Supervisors (${supervisorCount})` },
            ...allDepartments.map((d) => ({ id: d.label, label: d.label })),
            { id: 'gate', label: 'Gate' },
            { id: 'store', label: 'Store' },
            { id: 'user', label: 'User' },
            { id: 'admin', label: 'Admin' },
          ].map((pill) => {
            const isSelected = selectedFilter.toLowerCase() === pill.id.toLowerCase();
            return (
              <Pressable
                key={pill.id}
                onPress={() => setSelectedFilter(pill.id)}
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
        </ScrollView>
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

                      {/* Department Badge (packing, stitching, overlock, store, cutting, kaagbutton, washing) */}
                      {item.department ? (
                        <Pressable
                          onPress={() => setDeptModal({ visible: true, user: item })}
                          style={[
                            styles.deptBadge,
                            {
                              backgroundColor: getDepartmentMeta(item.department)?.bg || colors.surfaceSubtle,
                              borderColor: `${getDepartmentMeta(item.department)?.color || colors.primary}40`,
                            },
                          ]}
                          hitSlop={6}
                        >
                          <Ionicons
                            name={(getDepartmentMeta(item.department)?.icon as any) || 'briefcase-outline'}
                            size={11}
                            color={getDepartmentMeta(item.department)?.color || colors.primary}
                          />
                          <Text
                            style={[
                              styles.deptBadgeText,
                              { color: getDepartmentMeta(item.department)?.color || colors.primary },
                            ]}
                          >
                            {getDepartmentMeta(item.department)?.label || item.department}
                          </Text>
                        </Pressable>
                      ) : !isSelf ? (
                        <Pressable
                          onPress={() => setDeptModal({ visible: true, user: item })}
                          style={[styles.setDeptBtn, { borderColor: colors.border }]}
                          hitSlop={6}
                        >
                          <Ionicons name="add" size={10} color={colors.textSecondary} />
                          <Text style={[styles.setDeptBtnText, { color: colors.textSecondary }]}>Dept</Text>
                        </Pressable>
                      ) : null}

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

                {/* Admin Password & Credentials Section (Clean Multi-Tier Box - No Text Overwrite) */}
                <View style={[styles.credSection, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                  {/* Top Row: Key icon + Label (left) and Eye Toggle Button (right) */}
                  <View style={styles.credHeaderRow}>
                    <View style={styles.credHeaderLeft}>
                      <Ionicons name="key-outline" size={13} color={colors.primary} />
                      <Text style={[styles.credFieldLabel, { color: colors.textSecondary }]}>PASSWORD</Text>
                    </View>
                    <Pressable
                      onPress={() => togglePasswordVisibility(item.id)}
                      hitSlop={8}
                      style={[styles.eyeToggleBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}
                    >
                      <Ionicons
                        name={visiblePasswords[item.id] ? 'eye-off-outline' : 'eye-outline'}
                        size={13}
                        color={colors.primary}
                      />
                      <Text style={[styles.eyeToggleBadgeText, { color: colors.primary }]}>
                        {visiblePasswords[item.id] ? 'Hide' : 'Show'}
                      </Text>
                    </Pressable>
                  </View>

                  {/* Middle Row: Dedicated Password Box (Clean Monospace/Bold Display, Never Overlapped) */}
                  <View style={[styles.credValueBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <Text
                      selectable
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={[
                        styles.credPassText,
                        {
                          color: colors.text,
                          letterSpacing: visiblePasswords[item.id] ? 0.3 : 2,
                        },
                      ]}
                    >
                      {visiblePasswords[item.id] ? (item.plainPassword || 'SupervisorPassword123!') : '••••••••••••'}
                    </Text>
                  </View>

                  {/* Bottom Row: Action Buttons (Equal width, Clean Spacing) */}
                  <View style={styles.credActionRow}>
                    <Pressable
                      onPress={() => handleShareSingleUserCredentials(item)}
                      style={[styles.credActionBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
                      hitSlop={6}
                    >
                      <Ionicons name="share-social-outline" size={14} color={colors.primary} />
                      <Text style={[styles.credActionBtnText, { color: colors.primary }]}>Share Pass</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => handleOpenChangePasswordModal(item)}
                      style={[styles.credActionBtnPrimary, { backgroundColor: colors.primary }]}
                      hitSlop={6}
                    >
                      <Ionicons name="create-outline" size={14} color="#FFFFFF" />
                      <Text style={styles.credActionBtnTextWhite}>Change Pass</Text>
                    </Pressable>
                  </View>
                </View>

                <View style={[styles.cardDivider, { backgroundColor: colors.border }]} />

                {/* Role Info & Role Switcher */}
                <View style={styles.cardInfoRow}>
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
                    <View style={styles.cardActionsGroup}>
                      <Pressable
                        onPress={() => setDeptModal({ visible: true, user: item })}
                        style={[styles.changeDeptBtn, { borderColor: colors.border }]}
                        hitSlop={6}
                      >
                        <Ionicons
                          name={(getDepartmentMeta(item.department)?.icon as any) || 'business-outline'}
                          size={12}
                          color={getDepartmentMeta(item.department)?.color || colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.changeDeptText,
                            { color: getDepartmentMeta(item.department)?.color || colors.textSecondary },
                          ]}
                        >
                          {item.department ? getDepartmentMeta(item.department)?.label : 'Set Dept'}
                        </Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        onPress={() => handleChangeRole(item)}
                        style={[styles.changeRoleBtn, { borderColor: colors.border }]}
                        hitSlop={6}
                      >
                        <Ionicons
                          name="swap-horizontal-outline"
                          size={13}
                          color={colors.primary}
                        />
                        <Text style={[styles.changeRoleText, { color: colors.primary }]}>
                          Make {item.role === 'admin' ? 'Supervisor' : 'Admin'}
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>

                {/* Dedicated Delete User Row (Prominent, Always Visible) */}
                {!isSelf && (
                  <View style={[styles.cardDeleteRow, { borderTopColor: colors.border }]}>
                    <View style={styles.statusPill}>
                      <View
                        style={[
                          styles.statusDot,
                          { backgroundColor: item.isActive ? '#10B981' : '#9CA3AF' },
                        ]}
                      />
                      <Text
                        style={[
                          styles.statusPillText,
                          { color: item.isActive ? '#047857' : '#6B7280' },
                        ]}
                      >
                        {item.isActive ? 'Active Status' : 'Disabled'}
                      </Text>
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Delete User Account"
                      onPress={() => handleDeleteUser(item)}
                      style={styles.prominentDeleteBtn}
                      hitSlop={6}
                    >
                      <Ionicons name="trash-outline" size={14} color="#DC2626" />
                      <Text style={styles.prominentDeleteBtnText}>Delete ID</Text>
                    </Pressable>
                  </View>
                )}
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
                { role: 'user' as UserRole, label: 'User (Operator)', icon: 'person' },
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

            {/* Department Selection (Horizontal Scroll Strip with + Add Manually) */}
            <View style={styles.deptHeaderRow}>
              <Text style={[styles.inputLabel, { color: colors.text, marginBottom: 0 }]}>
                Select Department
              </Text>
              <View style={styles.deptHeaderActions}>
                <Pressable
                  onPress={() => setShowManualDeptInput((prev) => !prev)}
                  hitSlop={6}
                >
                  <Text style={[styles.manualDeptToggleText, { color: colors.primary }]}>
                    {showManualDeptInput ? 'Hide' : '+ Add Manually'}
                  </Text>
                </Pressable>
                {newDepartment ? (
                  <Pressable onPress={() => setNewDepartment(null)} hitSlop={6}>
                    <Text style={[styles.clearDeptText, { color: colors.textSecondary }]}>Clear</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {/* Manual Department Input Form */}
            {showManualDeptInput && (
              <View style={[styles.manualInputCard, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <TextInput
                  placeholder="Enter department name (e.g., Finishing)..."
                  placeholderTextColor={colors.textSecondary}
                  value={customDeptInput}
                  onChangeText={setCustomDeptInput}
                  style={[styles.manualDeptInput, { color: colors.text }]}
                  returnKeyType="done"
                  onSubmitEditing={handleAddCustomDepartment}
                />
                <Pressable
                  onPress={handleAddCustomDepartment}
                  style={[styles.manualDeptAddBtn, { backgroundColor: colors.primary }]}
                  hitSlop={6}
                >
                  <Ionicons name="add" size={16} color="#FFFFFF" />
                  <Text style={styles.manualDeptAddBtnText}>Add</Text>
                </Pressable>
              </View>
            )}

            {/* Horizontal Scrollable Department Chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.deptScrollContainer}
              style={styles.deptScrollView}
            >
              {allDepartments.map((dept) => {
                const isSelected =
                  (newDepartment && newDepartment.toLowerCase() === dept.id.toLowerCase()) ||
                  (newDepartment && newDepartment.toLowerCase() === dept.label.toLowerCase());
                return (
                  <Pressable
                    key={dept.id}
                    onPress={() => setNewDepartment(isSelected ? null : dept.label)}
                    style={[
                      styles.deptPickerItem,
                      {
                        backgroundColor: isSelected ? dept.bg : colors.surfaceSubtle,
                        borderColor: isSelected ? dept.color : colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={dept.icon as any}
                      size={13}
                      color={isSelected ? dept.color : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.deptPickerLabel,
                        {
                          color: isSelected ? dept.color : colors.text,
                          fontWeight: isSelected ? '700' : '500',
                        },
                      ]}
                    >
                      {dept.label}
                    </Text>
                  </Pressable>
                );
              })}

              {/* Add Custom Dept Pill Button */}
              <Pressable
                onPress={() => setShowManualDeptInput(true)}
                style={[styles.addDeptPlusChip, { borderColor: colors.primary, backgroundColor: `${colors.primary}12` }]}
                hitSlop={6}
              >
                <Ionicons name="add" size={14} color={colors.primary} />
                <Text style={[styles.addDeptPlusText, { color: colors.primary }]}>+ Add New</Text>
              </Pressable>
            </ScrollView>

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

            <Text style={[styles.credTitle, { color: colors.text }]}>
              {credentialsModal.title || 'Login Credentials Ready'}
            </Text>
            <Text style={[styles.credSubtitle, { color: colors.textSecondary }]}>
              {credentialsModal.title ? 'Password has been updated. Provide these new login details to the user:' : 'Account created successfully. Provide these login details to the supervisor:'}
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

                {credentialsModal.user.department ? (
                  <>
                    <View style={styles.credRow}>
                      <Text style={[styles.credKey, { color: colors.textSecondary }]}>Department:</Text>
                      <Text
                        style={[
                          styles.credValHighlight,
                          { color: getDepartmentMeta(credentialsModal.user.department)?.color || colors.primary },
                        ]}
                      >
                        {getDepartmentMeta(credentialsModal.user.department)?.label || credentialsModal.user.department}
                      </Text>
                    </View>
                    <View style={styles.credDivider} />
                  </>
                ) : null}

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

      {/* =========================================================================
          CHANGE / RESET PASSWORD MODAL (ADMIN ONLY)
          ========================================================================= */}
      <Modal
        visible={changePasswordModal.visible}
        transparent
        animationType="slide"
        onRequestClose={() => setChangePasswordModal({ visible: false, user: null, newPassword: '' })}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Change User Password</Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  {changePasswordModal.user?.name} (#{changePasswordModal.user?.id}) • {changePasswordModal.user?.role?.toUpperCase()}
                </Text>
              </View>
              <Pressable
                onPress={() => setChangePasswordModal({ visible: false, user: null, newPassword: '' })}
                hitSlop={8}
                style={[styles.closeModalBtn, { backgroundColor: colors.surfaceSubtle }]}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </Pressable>
            </View>

            <View style={[styles.userNoticeBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Ionicons name="information-circle-outline" size={16} color={colors.primary} />
              <Text style={[styles.userNoticeText, { color: colors.textSecondary }]}>
                Only admin can reset this. The user can log in with this new password immediately.
              </Text>
            </View>

            <View style={styles.passwordHeader}>
              <Text style={[styles.inputLabel, { color: colors.text, marginBottom: 4 }]}>New Password</Text>
              <Pressable
                onPress={() => {
                  const autoPass = `Sup@${Math.floor(1000 + Math.random() * 9000)}`;
                  setChangePasswordModal((prev) => ({ ...prev, newPassword: autoPass }));
                }}
                hitSlop={6}
              >
                <Text style={[styles.autoGenText, { color: colors.primary }]}>↻ Auto Generate</Text>
              </Pressable>
            </View>

            <TextField
              placeholder="Enter new password (min 6 chars)"
              value={changePasswordModal.newPassword}
              onChangeText={(text) => setChangePasswordModal((prev) => ({ ...prev, newPassword: text }))}
              secureTextEntry
              leftIcon={<Ionicons name="lock-closed-outline" size={18} color={colors.primary} />}
              containerStyle={{ marginBottom: 20 }}
            />

            <View style={styles.modalActions}>
              <Button
                label="Cancel"
                variant="outline"
                onPress={() => setChangePasswordModal({ visible: false, user: null, newPassword: '' })}
                style={{ flex: 1, marginRight: 8 }}
              />
              <Button
                label="Save New Password"
                variant="primary"
                loading={changePasswordMutation.isPending}
                onPress={() => {
                  if (!changePasswordModal.user) return;
                  if (!changePasswordModal.newPassword.trim() || changePasswordModal.newPassword.trim().length < 6) {
                    showToast({ message: 'Password must be at least 6 characters', type: 'error' });
                    return;
                  }
                  changePasswordMutation.mutate({
                    id: changePasswordModal.user.id,
                    password: changePasswordModal.newPassword.trim(),
                  });
                }}
                style={{ flex: 1.5 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* =========================================================================
          CHANGE / ASSIGN DEPARTMENT MODAL
          ========================================================================= */}
      <Modal
        visible={deptModal.visible}
        transparent
        animationType="fade"
        onRequestClose={() => setDeptModal({ visible: false, user: null })}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Assign Department</Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  {deptModal.user?.name} (#{deptModal.user?.id}) • {deptModal.user?.role?.toUpperCase()}
                </Text>
              </View>
              <Pressable
                onPress={() => setDeptModal({ visible: false, user: null })}
                hitSlop={8}
                style={[styles.closeModalBtn, { backgroundColor: colors.surfaceSubtle }]}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </Pressable>
            </View>

            <View style={styles.deptHeaderRow}>
              <Text style={[styles.inputLabel, { color: colors.text, marginBottom: 0 }]}>
                Choose Department:
              </Text>
              <Pressable
                onPress={() => setShowModalManualDeptInput((prev) => !prev)}
                hitSlop={6}
              >
                <Text style={[styles.manualDeptToggleText, { color: colors.primary }]}>
                  {showModalManualDeptInput ? 'Hide' : '+ Add Manually'}
                </Text>
              </Pressable>
            </View>

            {/* Manual Add inside Dept Modal */}
            {showModalManualDeptInput && (
              <View style={[styles.manualInputCard, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, marginBottom: 12 }]}>
                <TextInput
                  placeholder="Enter custom department (e.g. Finishing)..."
                  placeholderTextColor={colors.textSecondary}
                  value={modalCustomDeptInput}
                  onChangeText={setModalCustomDeptInput}
                  style={[styles.manualDeptInput, { color: colors.text }]}
                  returnKeyType="done"
                  onSubmitEditing={handleAddModalCustomDepartment}
                />
                <Pressable
                  onPress={handleAddModalCustomDepartment}
                  style={[styles.manualDeptAddBtn, { backgroundColor: colors.primary }]}
                  hitSlop={6}
                >
                  <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                  <Text style={styles.manualDeptAddBtnText}>Save</Text>
                </Pressable>
              </View>
            )}

            <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.deptModalGrid}>
                {allDepartments.map((dept) => {
                  const currentDept = (deptModal.user?.department || '').toLowerCase().trim();
                  const isCurrent =
                    currentDept === dept.id.toLowerCase() ||
                    currentDept === dept.label.toLowerCase();
                  return (
                    <Pressable
                      key={dept.id}
                      onPress={() => {
                        if (!deptModal.user) return;
                        departmentMutation.mutate({
                          id: deptModal.user.id,
                          department: dept.label,
                        });
                      }}
                      style={[
                        styles.deptModalGridItem,
                        {
                          backgroundColor: isCurrent ? dept.bg : colors.surfaceSubtle,
                          borderColor: isCurrent ? dept.color : colors.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={dept.icon as any}
                        size={18}
                        color={isCurrent ? dept.color : colors.text}
                      />
                      <Text
                        style={[
                          styles.deptModalGridLabel,
                          {
                            color: isCurrent ? dept.color : colors.text,
                            fontWeight: isCurrent ? '700' : '600',
                          },
                        ]}
                      >
                        {dept.label}
                      </Text>
                      {isCurrent && (
                        <Ionicons name="checkmark-circle" size={18} color={dept.color} style={{ marginLeft: 'auto' }} />
                      )}
                    </Pressable>
                  );
                })}

                {/* Clear / Unassigned Option */}
                <Pressable
                  onPress={() => {
                    if (!deptModal.user) return;
                    departmentMutation.mutate({
                      id: deptModal.user.id,
                      department: null,
                    });
                  }}
                  style={[
                    styles.deptModalGridItem,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Ionicons name="close-circle-outline" size={18} color={colors.textSecondary} />
                  <Text style={[styles.deptModalGridLabel, { color: colors.textSecondary }]}>
                    None / Unassigned
                  </Text>
                </Pressable>
              </View>
            </ScrollView>

            <Button
              label="Cancel"
              variant="outline"
              onPress={() => setDeptModal({ visible: false, user: null })}
              style={{ marginTop: 14 }}
            />
          </View>
        </View>
      </Modal>

      {/* Confirmation Dialog */}
      <ConfirmDialog
        visible={confirmModal.visible}
        title={
          confirmModal.type === 'active'
            ? 'Disable User Account?'
            : confirmModal.type === 'delete'
            ? `Delete User ID #${confirmModal.user?.id}?`
            : `Change Role to ${confirmModal.targetRole?.toUpperCase()}?`
        }
        message={
          confirmModal.type === 'active'
            ? `Are you sure you want to disable ${confirmModal.user?.name}? They will be logged out and cannot sign in until re-enabled.`
            : confirmModal.type === 'delete'
            ? confirmModal.user?.isActive
              ? `User #${confirmModal.user?.id} (${confirmModal.user?.name} - ${confirmModal.user?.role?.toUpperCase()}) is currently Active.\n\nDeleting will immediately revoke all sessions and permanently delete this account. Are you sure you want to proceed?`
              : `Are you sure you want to permanently delete User #${confirmModal.user?.id} (${confirmModal.user?.name} - ${confirmModal.user?.role?.toUpperCase()})? This action cannot be undone.`
            : `Change ${confirmModal.user?.name}'s permissions from ${confirmModal.user?.role} to ${confirmModal.targetRole}?`
        }
        confirmLabel={
          confirmModal.type === 'active'
            ? 'Disable'
            : confirmModal.type === 'delete'
            ? 'Delete Account'
            : 'Update Role'
        }
        isDestructive={confirmModal.type === 'active' || confirmModal.type === 'delete'}
        loading={roleMutation.isPending || activeMutation.isPending || deleteMutation.isPending}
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
  pillsScroll: {
    flexDirection: 'row',
    gap: 8,
    paddingRight: 16,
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
    flexShrink: 1,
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
  deptBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 1.5,
    paddingHorizontal: 7,
    borderRadius: 6,
    borderWidth: 1,
  },
  deptBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  setDeptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 1.5,
    paddingHorizontal: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  setDeptBtnText: {
    fontSize: 10,
    fontWeight: '600',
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
  cardActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  changeDeptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  changeDeptText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardDeleteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    marginTop: 4,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  prominentDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  prominentDeleteBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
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
  deptHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  deptHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  manualDeptToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  clearDeptText: {
    fontSize: 12,
    fontWeight: '600',
  },
  manualInputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
  },
  manualDeptInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 4,
  },
  manualDeptAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  manualDeptAddBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  deptScrollView: {
    marginBottom: 16,
  },
  deptScrollContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
    paddingRight: 16,
  },
  deptPickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  deptPickerLabel: {
    fontSize: 12,
  },
  addDeptPlusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  addDeptPlusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deptModalGrid: {
    gap: 8,
  },
  deptModalGridItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  deptModalGridLabel: {
    fontSize: 13,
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
  credSection: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 10,
  },
  credHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  credHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  credFieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  eyeToggleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  eyeToggleBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  credValueBox: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
  },
  credPassText: {
    fontSize: 13,
    fontWeight: '700',
  },
  credActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  credActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  credActionBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  credActionBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  credActionBtnTextWhite: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  userNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 16,
  },
  userNoticeText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
  },
});
