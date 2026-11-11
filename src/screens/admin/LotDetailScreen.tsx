import React, { useMemo } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { RootStackParamList } from '../../navigation/types';
import { materialsApi } from '../../api/endpoints';
import { useAppTheme } from '../../theme';
import { Card } from '../../components/Card';
import { StatusChip } from '../../components/StatusChip';
import { SectionHeader } from '../../components/SectionHeader';
import { Skeleton } from '../../components/Skeleton';
import { ErrorState } from '../../components/ErrorState';
import { formatDateSafe, formatTimeAgo } from '../../utils/formatters';
import { useTrackingStore } from '../../store/trackingStore';
import { ScanStatus } from '../../api/types';

export const LotDetailScreen: React.FC = () => {
  const { colors, typography, borderRadius } = useAppTheme();
  const route = useRoute<RouteProp<RootStackParamList, 'LotDetail'>>();
  const { lotNumber } = route.params;
  const gateRecords = useTrackingStore((s) => s.gateRecords);

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['materialDetail', lotNumber],
    queryFn: () => materialsApi.getDetail(lotNumber),
    retry: 1,
  });

  const fallbackData = useMemo(() => {
    const matched = gateRecords.find(
      (r) => r.lotNumber === lotNumber || r.poNumber === lotNumber
    );
    if (!matched) return null;

    const st = (matched.status === 'picked_up'
      ? 'completed'
      : matched.status === 'with_gate_person'
      ? 'pending'
      : 'completed') as ScanStatus;

    return {
      material: {
        id: 1,
        lotNumber,
        materialName: matched.materialName || 'Material Lot',
        status: st,
        scanCount: 1,
        lastScannedByName: matched.gateOperatorName || 'Gate Officer',
        lastScannedAt: matched.gateScannedAt || new Date().toISOString(),
        createdAt: matched.gateScannedAt || new Date().toISOString(),
      },
      history: [
        {
          id: 1,
          status: st,
          note: matched.notes || 'Verified lot',
          createdAt: matched.gateScannedAt || new Date().toISOString(),
          scannedByName: matched.gateOperatorName || 'Gate Security',
          isRescan: false,
        },
      ],
    };
  }, [lotNumber, gateRecords]);

  if (isLoading && !data && !fallbackData) {
    return (
      <ScrollView
        style={[styles.container, { backgroundColor: colors.bg }]}
        contentContainerStyle={styles.content}
      >
        <Skeleton height={140} borderRadius={16} />
        <Skeleton height={240} borderRadius={16} style={{ marginTop: 20 }} />
      </ScrollView>
    );
  }

  const activeData = data || fallbackData;

  if (!activeData) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg, padding: 16 }]}>
        <ErrorState
          title="Could not load lot details"
          message={(error as Error)?.message || 'Failed to fetch lot history'}
          onRetry={() => refetch()}
        />
      </View>
    );
  }

  const { material, history } = activeData;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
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
    >
      {/* Header Overview Card */}
      <Card padding={18} style={styles.headerCard}>
        <View style={styles.headerTop}>
          <View style={styles.lotBadge}>
            <Ionicons name="barcode-outline" size={20} color={colors.primary} />
            <Text
              style={[
                styles.lotText,
                {
                  color: colors.text,
                  fontSize: typography.fontSize.xl,
                  fontFamily: typography.fontFamily.bold,
                },
              ]}
            >
              {material.lotNumber}
            </Text>
          </View>
          <StatusChip status={material.status} size="md" />
        </View>

        <Text
          style={[
            styles.materialName,
            {
              color: colors.textSecondary,
              fontSize: typography.fontSize.base,
              fontFamily: typography.fontFamily.regular,
            },
          ]}
        >
          {material.materialName || 'Unnamed Material'}
        </Text>

        <View style={[styles.statsDivider, { backgroundColor: colors.border }]} />

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>
              TOTAL SCANS
            </Text>
            <Text
              style={[
                styles.metaValue,
                {
                  color: colors.text,
                  fontFamily: typography.fontFamily.bold,
                },
              ]}
            >
              {material.scanCount}
            </Text>
          </View>

          <View style={styles.metaItem}>
            <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>
              LAST SCANNED BY
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.metaValue,
                {
                  color: colors.text,
                  fontFamily: typography.fontFamily.medium,
                },
              ]}
            >
              {material.lastScannedByName || '—'}
            </Text>
          </View>

          <View style={styles.metaItem}>
            <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>
              LAST SCAN
            </Text>
            <Text
              style={[
                styles.metaValue,
                {
                  color: colors.text,
                  fontFamily: typography.fontFamily.medium,
                },
              ]}
            >
              {material.lastScannedAt ? formatTimeAgo(material.lastScannedAt) : '—'}
            </Text>
          </View>
        </View>
      </Card>

      {/* Timeline Section */}
      <SectionHeader title="Scan History Timeline" />

      {history.length ? (
        <View style={styles.timelineWrapper}>
          {history.map((scan, index) => {
            const isLast = index === history.length - 1;
            const isRescan = !!scan.isRescan;

            return (
              <View key={scan.id} style={styles.timelineNode}>
                {/* Left Line & Indicator */}
                <View style={styles.indicatorCol}>
                  <View
                    style={[
                      styles.indicatorDot,
                      {
                        backgroundColor: isRescan ? colors.error : colors.primary,
                        borderColor: colors.surface,
                      },
                    ]}
                  />
                  {!isLast && (
                    <View
                      style={[
                        styles.indicatorLine,
                        { backgroundColor: colors.border },
                      ]}
                    />
                  )}
                </View>

                {/* Right Card / Content */}
                <View
                  style={[
                    styles.nodeCard,
                    {
                      backgroundColor: colors.surface,
                      borderRadius: borderRadius.md,
                      borderColor: isRescan ? colors.error : colors.border,
                      borderWidth: isRescan ? 1.5 : 1,
                    },
                  ]}
                >
                  {isRescan && (
                    <View style={styles.rescanBanner}>
                      <Ionicons name="warning-outline" size={14} color="#FFFFFF" />
                      <Text style={styles.rescanBannerText}>
                        Scanned again after completion
                      </Text>
                    </View>
                  )}

                  <View style={styles.nodeHeader}>
                    <Text
                      style={[
                        styles.scannerName,
                        {
                          color: colors.text,
                          fontFamily: typography.fontFamily.semiBold,
                        },
                      ]}
                    >
                      {scan.scannedByName}
                    </Text>
                    <StatusChip status={scan.status} size="sm" />
                  </View>

                  <Text style={[styles.nodeTime, { color: colors.textSecondary }]}>
                    {formatDateSafe(scan.createdAt)}
                  </Text>

                  {scan.note ? (
                    <Text
                      style={[
                        styles.nodeNote,
                        {
                          color: colors.text,
                          fontFamily: typography.fontFamily.regular,
                        },
                      ]}
                    >
                      "{scan.note}"
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <Card padding={20}>
          <Text style={{ textAlign: 'center', color: colors.textSecondary }}>
            No scan history logged for this lot.
          </Text>
        </Card>
      )}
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
  headerCard: {
    marginBottom: 16,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  lotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  lotText: {
    marginLeft: 8,
    letterSpacing: 0.2,
  },
  materialName: {
    marginBottom: 14,
  },
  statsDivider: {
    height: 1,
    marginVertical: 12,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metaItem: {
    flex: 1,
  },
  metaLabel: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  metaValue: {
    fontSize: 14,
  },
  timelineWrapper: {
    paddingLeft: 6,
    paddingRight: 2,
  },
  timelineNode: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  indicatorCol: {
    alignItems: 'center',
    width: 28,
  },
  indicatorDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    zIndex: 2,
    marginTop: 6,
  },
  indicatorLine: {
    width: 2,
    flex: 1,
    marginTop: 2,
    marginBottom: -6,
  },
  nodeCard: {
    flex: 1,
    padding: 14,
    marginLeft: 8,
    overflow: 'hidden',
  },
  rescanBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F04438',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  rescanBannerText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 4,
  },
  nodeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  scannerName: {
    fontSize: 15,
  },
  nodeTime: {
    fontSize: 12,
    marginBottom: 6,
  },
  nodeNote: {
    fontSize: 13,
    fontStyle: 'italic',
    marginTop: 2,
  },
});
