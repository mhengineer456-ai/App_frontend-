import React from 'react';
import { StyleSheet, Text, View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PODemoItem } from '../utils/demoData';
import { useAppTheme } from '../theme';
import { useAuthStore } from '../store/authStore';

interface PODetailsTableProps {
  poItem: PODemoItem;
  compact?: boolean;
  onPress?: () => void;
  highlightGateRequirement?: boolean;
}

export const PODetailsTable: React.FC<PODetailsTableProps> = ({
  poItem,
  compact = true,
  onPress,
  highlightGateRequirement = false,
}) => {
  const { colors, typography, isDark } = useAppTheme();
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === 'admin';

  const isReceived = poItem.status === 'Received';
  const isDraft = poItem.status === 'Draft';

  const statusBg = isReceived
    ? isDark ? 'rgba(22, 163, 74, 0.2)' : '#DCFCE7'
    : isDraft
    ? isDark ? 'rgba(217, 119, 6, 0.2)' : '#FEF3C7'
    : isDark ? 'rgba(37, 99, 235, 0.2)' : '#DBEAFE';

  const statusColor = isReceived ? '#16A34A' : isDraft ? '#D97706' : '#2563EB';

  const content = (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: isDraft && highlightGateRequirement ? '#D97706' : colors.border,
        },
      ]}
    >
      {/* Header: PO Number & Status Badge */}
      <View style={styles.headerBar}>
        <View style={styles.poBadge}>
          <Text style={styles.poBadgeLabel}>PO</Text>
          <Text style={[styles.poBadgeText, { color: colors.text }]}>{poItem.poNumber}</Text>
        </View>

        <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
          <Text style={[styles.statusBadgeText, { color: statusColor }]}>
            {poItem.status}
          </Text>
        </View>
      </View>

      {/* Grid: 2 clean glanceable rows */}
      <View style={styles.tableGrid}>
        {/* Row 1: Supplier & Supervisor */}
        <View style={styles.row}>
          <View style={styles.cell}>
            <Text style={[styles.headLabel, { color: colors.textSecondary }]}>Supplier</Text>
            <Text style={[styles.cellValue, { color: colors.text }]} numberOfLines={1}>
              {poItem.supplier}
            </Text>
          </View>
          <View style={styles.cell}>
            <Text style={[styles.headLabel, { color: colors.textSecondary }]}>Supervisor</Text>
            <Text style={[styles.cellValue, { color: colors.primary, fontWeight: '700' }]} numberOfLines={1}>
              {poItem.supervisor}
            </Text>
          </View>
        </View>

        {/* Row 2: Expected Date & Quantity (or Amount for Admin) */}
        <View style={styles.row}>
          <View style={styles.cell}>
            <Text style={[styles.headLabel, { color: colors.textSecondary }]}>Expected Date</Text>
            <Text style={[styles.cellValue, { color: colors.text }]}>
              {poItem.expectedDate}
            </Text>
          </View>
          <View style={styles.cell}>
            <Text style={[styles.headLabel, { color: colors.textSecondary }]}>
              {isAdmin ? 'Total Amount' : 'Quantity'}
            </Text>
            <Text style={[styles.cellValue, { color: colors.text, fontWeight: '700' }]}>
              {isAdmin ? `₹${poItem.totalAmount.toLocaleString()}` : (poItem.quantity || '1 BOX')}
            </Text>
          </View>
        </View>

        {/* Additional details only in expanded view */}
        {!compact && (
          <>
            <View style={styles.row}>
              <View style={styles.cell}>
                <Text style={[styles.headLabel, { color: colors.textSecondary }]}>Order Date</Text>
                <Text style={[styles.cellValue, { color: colors.text }]}>{poItem.orderDate}</Text>
              </View>
              <View style={styles.cell}>
                <Text style={[styles.headLabel, { color: colors.textSecondary }]}>Gate Status</Text>
                <Text
                  style={[
                    styles.cellValue,
                    { color: poItem.gateInAt.includes('Pending') ? '#D97706' : colors.text },
                  ]}
                  numberOfLines={1}
                >
                  {poItem.gateInAt}
                </Text>
              </View>
            </View>

            {(poItem.requisitionRaisedBy || poItem.authorizedBy) && (
              <View style={[styles.row, styles.authRow, { backgroundColor: colors.surfaceSubtle }]}>
                {poItem.requisitionRaisedBy ? (
                  <View style={styles.cell}>
                    <Text style={[styles.headLabel, { color: colors.textSecondary }]}>Raised By</Text>
                    <Text style={[styles.cellValue, { color: colors.text, fontWeight: '600' }]}>
                      {poItem.requisitionRaisedBy}
                    </Text>
                  </View>
                ) : null}
                {poItem.authorizedBy ? (
                  <View style={styles.cell}>
                    <Text style={[styles.headLabel, { color: colors.textSecondary }]}>Authorized By</Text>
                    <Text style={[styles.cellValue, { color: colors.text, fontWeight: '600' }]}>
                      {poItem.authorizedBy}
                    </Text>
                  </View>
                ) : null}
              </View>
            )}
          </>
        )}
      </View>

      {/* Tap hint if clickable */}
      {onPress && (
        <View style={styles.tapFooter}>
          <Text style={[styles.tapText, { color: colors.primary }]}>
            Tap to Select →
          </Text>
        </View>
      )}
    </View>
  );

  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [{ opacity: pressed ? 0.8 : 1 }]}>
        {content}
      </Pressable>
    );
  }

  return content;
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginVertical: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150, 150, 150, 0.15)',
  },
  poBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  poBadgeLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2563EB',
    backgroundColor: 'rgba(37, 99, 235, 0.1)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    letterSpacing: 0.5,
  },
  poBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  tableGrid: {
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  cell: {
    flex: 1,
  },
  headLabel: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 1,
  },
  cellValue: {
    fontSize: 12,
  },
  authRow: {
    padding: 6,
    borderRadius: 6,
    marginTop: 2,
  },
  tapFooter: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150, 150, 150, 0.15)',
    alignItems: 'flex-end',
  },
  tapText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
