import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useInfiniteQuery } from '@tanstack/react-query';
import { RootStackParamList } from '../../navigation/types';
import { scansApi } from '../../api/endpoints';
import { ScanItem, ScanStatus } from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import { useAppTheme } from '../../theme';
import { palette } from '../../theme/colors';
import { Avatar } from '../../components/Avatar';
import { StatCard } from '../../components/StatCard';
import { ScanListItem } from '../../components/ScanListItem';
import { ScanItemSkeleton } from '../../components/Skeleton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { SectionHeader } from '../../components/SectionHeader';

const STATUS_FILTERS: Array<{ label: string; value: ScanStatus | 'all' }> = [
  { label: 'All', value: 'all' },
  { label: 'Completed', value: 'completed' },
  { label: 'In progress', value: 'in_progress' },
  { label: 'Pending', value: 'pending' },
];

export const HomeScreen: React.FC = () => {
  const { colors, typography, borderRadius, isDark } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useAuthStore((s) => s.user);

  const [selectedStatus, setSelectedStatus] = useState<ScanStatus | 'all'>('all');

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useInfiniteQuery({
    queryKey: ['myScans', selectedStatus],
    initialPageParam: 1,
    queryFn: async ({ pageParam = 1 }) => {
      return scansApi.getMyScans({
        status: selectedStatus === 'all' ? undefined : selectedStatus,
        page: pageParam,
        limit: 20,
      });
    },
    getNextPageParam: (lastPage) => {
      if (lastPage.hasMore) {
        return lastPage.page + 1;
      }
      return undefined;
    },
  });

  const allItems: ScanItem[] = useMemo(() => {
    return data?.pages.flatMap((page) => page.items) || [];
  }, [data]);

  const stats = data?.pages[0]?.stats || {
    total: 0,
    completed: 0,
    inProgress: 0,
    pending: 0,
  };

  const handleOpenScanner = () => {
    navigation.navigate('Scanner');
  };

  const renderHeader = () => (
    <View style={styles.listHeader}>
      {/* User Greeting Bar */}
      <View style={styles.greetingRow}>
        <View style={styles.greetingTextContainer}>
          <Text
            style={[
              styles.greetingSub,
              {
                color: colors.textSecondary,
                fontSize: typography.fontSize.sm,
                fontFamily: typography.fontFamily.medium,
              },
            ]}
          >
            Welcome back,
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.greetingName,
              {
                color: colors.text,
                fontSize: typography.fontSize['2xl'],
                fontFamily: typography.fontFamily.bold,
              },
            ]}
          >
            {user?.name || 'Scanner'}
          </Text>
        </View>

        <Avatar name={user?.name || 'User'} size="md" />
      </View>

      {/* Big Gradient "Scan material" Action Card */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Scan material now"
        onPress={handleOpenScanner}
        style={({ pressed }) => [
          styles.scanCardPressable,
          { opacity: pressed ? 0.94 : 1 },
        ]}
      >
        <LinearGradient
          colors={[palette.primary, palette.primaryDeep]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.scanCard, { borderRadius: borderRadius.lg }]}
        >
          <View style={styles.scanCardLeft}>
            <View style={styles.scanIconBubble}>
              <Ionicons name="scan-outline" size={24} color={palette.primary} />
            </View>
            <View style={styles.scanCardTexts}>
              <Text style={styles.scanCardTitle}>Scan Material</Text>
              <Text style={styles.scanCardSubtitle}>
                Log barcode / QR code lot in seconds
              </Text>
            </View>
          </View>

          <View style={styles.scanCardArrow}>
            <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
          </View>
        </LinearGradient>
      </Pressable>

      {/* 3 Mini Stats */}
      <View style={styles.statsRow}>
        <StatCard
          title="My Scans"
          value={stats.total}
          icon={<Ionicons name="layers-outline" size={18} color={palette.primary} />}
          accentColor={palette.primary}
        />
        <View style={styles.statGap} />
        <StatCard
          title="Completed"
          value={stats.completed}
          icon={<Ionicons name="checkmark-done-outline" size={18} color={palette.status.completed.fg} />}
          accentColor={palette.status.completed.fg}
        />
        <View style={styles.statGap} />
        <StatCard
          title="In Progress"
          value={stats.inProgress}
          icon={<Ionicons name="time-outline" size={18} color={palette.status.in_progress.fg} />}
          accentColor={palette.status.in_progress.fg}
        />
      </View>

      {/* Filter Chips */}
      <View style={styles.filterSection}>
        <SectionHeader title="Recent Scans" />
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={STATUS_FILTERS}
          keyExtractor={(item) => item.value}
          contentContainerStyle={styles.filterChipsRow}
          renderItem={({ item }) => {
            const isSelected = selectedStatus === item.value;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Filter ${item.label}`}
                onPress={() => setSelectedStatus(item.value)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: isSelected
                      ? colors.primary
                      : isDark
                      ? colors.surfaceSubtle
                      : colors.surface,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    {
                      color: isSelected ? '#FFFFFF' : colors.textSecondary,
                      fontFamily: isSelected
                        ? typography.fontFamily.semiBold
                        : typography.fontFamily.medium,
                      fontSize: typography.fontSize.sm,
                    },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {isLoading ? (
        <View style={styles.loadingContainer}>
          {renderHeader()}
          <View style={styles.skeletonsWrapper}>
            <ScanItemSkeleton />
            <ScanItemSkeleton />
            <ScanItemSkeleton />
          </View>
        </View>
      ) : isError ? (
        <View style={styles.errorWrapper}>
          {renderHeader()}
          <ErrorState
            title="Could not load scans"
            message={(error as Error)?.message || 'Failed to fetch scan list'}
            onRetry={() => refetch()}
          />
        </View>
      ) : (
        <FlatList
          data={allItems}
          keyExtractor={(item) => String(item.id)}
          ListHeaderComponent={renderHeader}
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
          renderItem={({ item }) => (
            <ScanListItem item={item} />
          )}
          ListEmptyComponent={
            <EmptyState
              icon="barcode-outline"
              title="No scans found"
              description={
                selectedStatus === 'all'
                  ? 'You have not scanned any material lots yet. Tap "Scan Material" to start!'
                  : `No ${selectedStatus.replace('_', ' ')} scans found.`
              }
              actionLabel={selectedStatus === 'all' ? 'Scan Material' : undefined}
              onAction={selectedStatus === 'all' ? handleOpenScanner : undefined}
            />
          }
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) {
              fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            isFetchingNextPage ? (
              <View style={styles.footerLoader}>
                <ScanItemSkeleton />
              </View>
            ) : undefined
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  loadingContainer: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  skeletonsWrapper: {
    marginTop: 8,
  },
  errorWrapper: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  listHeader: {
    marginBottom: 8,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  greetingTextContainer: {
    flex: 1,
    marginRight: 12,
  },
  greetingSub: {
    marginBottom: 2,
  },
  greetingName: {
    letterSpacing: -0.5,
  },
  scanCardPressable: {
    marginBottom: 20,
  },
  scanCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 18,
    paddingHorizontal: 18,
    shadowColor: '#2F4BFF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 6,
  },
  scanCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  scanIconBubble: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  scanCardTexts: {
    flex: 1,
  },
  scanCardTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 2,
  },
  scanCardSubtitle: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: 12,
  },
  scanCardArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  statsRow: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  statGap: {
    width: 8,
  },
  filterSection: {
    marginBottom: 8,
  },
  filterChipsRow: {
    paddingVertical: 4,
  },
  filterChip: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 9999,
    borderWidth: 1,
    marginRight: 8,
  },
  filterChipText: {},
  footerLoader: {
    marginTop: 10,
  },
});
