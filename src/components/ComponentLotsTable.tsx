import React, { useState, useMemo, useEffect } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { componentsApi } from '../api/endpoints';
import { ComponentLotItem } from '../api/types';
import { useAppTheme } from '../theme';
import { EmptyState } from './EmptyState';
import { Skeleton } from './Skeleton';
import { BubbleLoading } from './BubbleLoading';

interface ComponentLotsTableProps {
  searchQuery?: string;
}

export const ComponentLotsTable: React.FC<ComponentLotsTableProps> = ({ searchQuery = '' }) => {
  const { colors, typography, isDark } = useAppTheme();
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'pending'>('all');
  const [page, setPage] = useState(1);
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ['componentLots', debouncedSearch, page],
    queryFn: () => componentsApi.getComponentLots({ search: debouncedSearch, page, limit: 50 }),
    refetchInterval: 10000,
    placeholderData: (prev) => prev,
  });

  const rawItems = data?.items || [];

  const filteredItems = useMemo(() => {
    if (statusFilter === 'all') return rawItems;
    if (statusFilter === 'completed') return rawItems.filter((i) => i.status === 'Completed');
    return rawItems.filter((i) => i.status === 'Pending');
  }, [rawItems, statusFilter]);

  const totalEntries = data?.total || filteredItems.length;

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <View style={{ alignItems: 'center', paddingVertical: 14 }}>
          <BubbleLoading size={36} color={colors.primary} label="Loading component lots..." />
        </View>
        <Skeleton height={44} borderRadius={8} style={{ marginBottom: 12 }} />
        <Skeleton height={56} borderRadius={8} style={{ marginBottom: 8 }} />
        <Skeleton height={56} borderRadius={8} style={{ marginBottom: 8 }} />
      </View>
    );
  }

  if (isError) {
    return (
      <EmptyState
        icon="alert-circle-outline"
        title="Could Not Load Component Lots"
        description="Unable to fetch component lot details. Please check connection and try again."
        actionLabel="Retry"
        onAction={() => refetch()}
      />
    );
  }

  return (
    <View style={styles.wrapper}>
      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        {(
          [
            { id: 'all', label: `All Components (${rawItems.length})` },
            { id: 'pending', label: 'Pending Gate/Receipt' },
            { id: 'completed', label: 'Completed' },
          ] as const
        ).map((f) => {
          const active = statusFilter === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => setStatusFilter(f.id)}
              style={[
                styles.filterPill,
                active && { backgroundColor: colors.primary, borderColor: colors.primary },
              ]}
            >
              <Text style={[styles.filterPillText, { color: active ? '#FFFFFF' : colors.textSecondary }]}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Horizontal Scrollable Table */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={true}
        style={styles.tableScroll}
        contentContainerStyle={styles.tableContainer}
      >
        <View>
          {/* Table Header (Exact Image 2 Columns) */}
          <View style={[styles.tableHeader, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', borderColor: colors.border }]}>
            <Text style={[styles.th, { width: 55 }]}>SR. NO.</Text>
            <Text style={[styles.th, { width: 85 }]}>LOT NO.</Text>
            <Text style={[styles.th, { width: 60 }]}>VER.</Text>
            <Text style={[styles.th, { width: 110 }]}>PO NO.</Text>
            <Text style={[styles.th, { width: 220 }]}>GARMENT TYPE</Text>
            <Text style={[styles.th, { width: 110 }]}>STYLE</Text>
            <Text style={[styles.th, { width: 75, textAlign: 'right' }]}>PIECES</Text>
            <Text style={[styles.th, { width: 95, textAlign: 'right' }]}>COST</Text>
            <Text style={[styles.th, { width: 105 }]}>ISSUE DATE</Text>
            <Text style={[styles.th, { width: 110 }]}>SUPERVISOR</Text>
            <Text style={[styles.th, { width: 130 }]}>ZIP PLACEMENTS</Text>
            <Text style={[styles.th, { width: 155 }]}>GATE ENTRY</Text>
            <Text style={[styles.th, { width: 165 }]}>MATERIAL RECEIVED</Text>
            <Text style={[styles.th, { width: 165 }]}>SUPPLIER</Text>
            <Text style={[styles.th, { width: 130 }]}>AGING</Text>
          </View>

          {/* Table Body */}
          {filteredItems.length === 0 ? (
            <View style={{ padding: 40, alignItems: 'center' }}>
              <Ionicons name="layers-outline" size={36} color={colors.textSecondary} />
              <Text style={{ marginTop: 8, color: colors.textSecondary, fontSize: 14 }}>
                No component lots found.
              </Text>
            </View>
          ) : (
            filteredItems.map((item, idx) => {
              const isEven = idx % 2 === 1;
              const rowBg = isEven ? (isDark ? '#0F172A' : '#FAFAFA') : (isDark ? '#1E293B' : '#FFFFFF');

              return (
                <View
                  key={item.id}
                  style={[
                    styles.tableRow,
                    { backgroundColor: rowBg, borderBottomColor: isDark ? '#334155' : '#F1F5F9' },
                  ]}
                >
                  {/* SR. NO. */}
                  <Text style={[styles.td, { width: 55, color: colors.textSecondary, fontWeight: '600' }]}>
                    {item.srNo}
                  </Text>

                  {/* LOT NO. (Blue Soft Pill) */}
                  <View style={{ width: 85, justifyContent: 'center' }}>
                    <View style={styles.lotBadge}>
                      <Text style={styles.lotBadgeText}>{item.lotNo}</Text>
                    </View>
                  </View>

                  {/* VER. (Cyan Soft Pill) */}
                  <View style={{ width: 60, justifyContent: 'center' }}>
                    <View style={styles.verBadge}>
                      <Text style={styles.verBadgeText}>{item.version}</Text>
                    </View>
                  </View>

                  {/* PO NO. */}
                  <View style={{ width: 110, justifyContent: 'center' }}>
                    <View style={styles.poBadge}>
                      <Text style={styles.poBadgeText}>{item.poNo}</Text>
                    </View>
                  </View>

                  {/* GARMENT TYPE */}
                  <View style={{ width: 220, justifyContent: 'center' }}>
                    <Text style={[styles.tdBold, { color: colors.text }]} numberOfLines={2}>
                      {item.garmentType}
                    </Text>
                  </View>

                  {/* STYLE */}
                  <View style={{ width: 110, justifyContent: 'center' }}>
                    <Text style={[styles.tdText, { color: colors.text }]}>{item.style}</Text>
                  </View>

                  {/* PIECES */}
                  <View style={{ width: 75, justifyContent: 'center', alignItems: 'flex-end' }}>
                    <Text style={[styles.tdBold, { color: colors.text }]}>{item.pieces}</Text>
                  </View>

                  {/* COST */}
                  <View style={{ width: 95, justifyContent: 'center', alignItems: 'flex-end' }}>
                    <Text style={[styles.tdBold, { color: colors.text }]}>{item.costFormatted}</Text>
                  </View>

                  {/* ISSUE DATE */}
                  <View style={{ width: 105, justifyContent: 'center' }}>
                    <Text style={[styles.tdText, { color: colors.textSecondary }]}>
                      {item.issueDate}
                    </Text>
                  </View>

                  {/* SUPERVISOR */}
                  <View style={{ width: 110, justifyContent: 'center' }}>
                    <Text style={[styles.tdBold, { color: colors.text }]}>{item.supervisor}</Text>
                  </View>

                  {/* ZIP PLACEMENTS */}
                  <View style={{ width: 130, justifyContent: 'center' }}>
                    <View style={styles.placementBadge}>
                      <Text style={styles.placementBadgeText} numberOfLines={1}>
                        {item.zipPlacements}
                      </Text>
                    </View>
                  </View>

                  {/* GATE ENTRY */}
                  <View style={{ width: 155, justifyContent: 'center' }}>
                    {item.gateEntry.status === 'done' ? (
                      <View style={styles.doneBadge}>
                        <Ionicons name="checkmark" size={13} color="#059669" />
                        <View>
                          <Text style={styles.doneBadgeText}>Done</Text>
                          {item.gateEntry.person ? (
                            <Text style={styles.subDetailText}>
                              {item.gateEntry.person} {item.gateEntry.date ? item.gateEntry.date.split(' ')[0] : ''}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    ) : (
                      <View style={styles.pendingBadge}>
                        <View style={styles.orangeDot} />
                        <Text style={styles.pendingBadgeText}>Pending</Text>
                      </View>
                    )}
                  </View>

                  {/* MATERIAL RECEIVED */}
                  <View style={{ width: 165, justifyContent: 'center' }}>
                    {item.materialReceived.status === 'received' ? (
                      <View style={styles.doneBadge}>
                        <Ionicons name="checkmark" size={13} color="#059669" />
                        <View>
                          <Text style={styles.doneBadgeText}>Received</Text>
                          {item.materialReceived.by ? (
                            <Text style={styles.subDetailText}>
                              {item.materialReceived.by} {item.materialReceived.date ? item.materialReceived.date.split(' ')[0] : ''}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    ) : (
                      <View style={styles.pendingBadge}>
                        <View style={styles.orangeDot} />
                        <Text style={styles.pendingBadgeText}>Pending</Text>
                      </View>
                    )}
                  </View>

                  {/* SUPPLIER */}
                  <View style={{ width: 165, justifyContent: 'center' }}>
                    {item.supplier.status === 'entered' ? (
                      <View style={styles.doneBadge}>
                        <Ionicons name="checkmark" size={13} color="#059669" />
                        <View>
                          <Text style={styles.doneBadgeText}>Entered</Text>
                          {item.supplier.name ? (
                            <Text style={styles.subDetailText}>
                              {item.supplier.name} {item.supplier.date ? item.supplier.date.split(' ')[0] : ''}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    ) : (
                      <View style={styles.pendingBadge}>
                        <View style={styles.orangeDot} />
                        <Text style={styles.pendingBadgeText}>Pending</Text>
                      </View>
                    )}
                  </View>

                  {/* AGING */}
                  <View style={{ width: 130, justifyContent: 'center' }}>
                    <View
                      style={[
                        styles.agingBadge,
                        item.aging.isCompleted && styles.agingCompletedBadge,
                      ]}
                    >
                      <Text
                        style={[
                          styles.agingBadgeText,
                          item.aging.isCompleted && styles.agingCompletedBadgeText,
                        ]}
                      >
                        {item.aging.text}
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* Footer Pagination (Exact Image 2 Style) */}
      <View style={[styles.footerPagination, { borderTopColor: colors.border }]}>
        <Text style={[styles.footerCountText, { color: colors.textSecondary }]}>
          Showing 1 to {filteredItems.length} of {totalEntries} entries
        </Text>

        <View style={styles.paginationControls}>
          <Pressable
            disabled={page <= 1}
            onPress={() => setPage((p) => Math.max(1, p - 1))}
            style={[styles.pageBtn, page <= 1 && styles.pageBtnDisabled]}
          >
            <Text style={[styles.pageBtnText, page <= 1 && styles.pageBtnTextDisabled]}>Previous</Text>
          </Pressable>

          <View style={styles.pageNumberBadge}>
            <Text style={styles.pageNumberText}>Page {page}</Text>
          </View>

          <Pressable
            disabled={filteredItems.length < 50}
            onPress={() => setPage((p) => p + 1)}
            style={[styles.pageBtn, filteredItems.length < 50 && styles.pageBtnDisabled]}
          >
            <Text style={[styles.pageBtnText, filteredItems.length < 50 && styles.pageBtnTextDisabled]}>Next</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
  },
  loadingContainer: {
    padding: 16,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 'transparent',
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  tableScroll: {
    flex: 1,
  },
  tableContainer: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderRadius: 6,
  },
  th: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
    paddingHorizontal: 6,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
  },
  td: {
    fontSize: 12,
    paddingHorizontal: 6,
  },
  tdText: {
    fontSize: 12,
    paddingHorizontal: 6,
    fontWeight: '500',
  },
  tdBold: {
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 6,
  },
  lotBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  lotBadgeText: {
    color: '#4F46E5',
    fontWeight: '800',
    fontSize: 12,
  },
  verBadge: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  verBadgeText: {
    color: '#0284C7',
    fontWeight: '700',
    fontSize: 11,
  },
  poBadge: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  poBadgeText: {
    color: '#334155',
    fontWeight: '600',
    fontSize: 11,
  },
  placementBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  placementBadgeText: {
    color: '#1D4ED8',
    fontSize: 11,
    fontWeight: '600',
  },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  orangeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#D97706',
  },
  pendingBadgeText: {
    color: '#D97706',
    fontSize: 11,
    fontWeight: '700',
  },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  doneBadgeText: {
    color: '#059669',
    fontSize: 11,
    fontWeight: '700',
  },
  subDetailText: {
    fontSize: 9,
    color: '#059669',
    fontWeight: '500',
  },
  agingBadge: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  agingBadgeText: {
    color: '#DC2626',
    fontSize: 11,
    fontWeight: '700',
  },
  agingCompletedBadge: {
    backgroundColor: '#FEF2F2',
  },
  agingCompletedBadgeText: {
    color: '#DC2626',
  },
  footerPagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    backgroundColor: 'transparent',
  },
  footerCountText: {
    fontSize: 12,
  },
  paginationControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pageBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  pageBtnDisabled: {
    opacity: 0.5,
  },
  pageBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  pageBtnTextDisabled: {
    color: '#94A3B8',
  },
  pageNumberBadge: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  pageNumberText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
});

