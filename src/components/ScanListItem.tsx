import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ScanItem } from '../api/types';
import { useAppTheme } from '../theme';
import { formatTimeAgo } from '../utils/formatters';
import { StatusChip } from './StatusChip';
import { Avatar } from './Avatar';
import { DeliveryReceiptTicks } from './DeliveryReceiptTicks';

interface ScanListItemProps {
  item: ScanItem;
  onPress?: () => void;
  showScanner?: boolean;
}

export const ScanListItem: React.FC<ScanListItemProps> = ({
  item,
  onPress,
  showScanner = false,
}) => {
  const { colors, typography, borderRadius, shadows, isDark } = useAppTheme();

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`Scan ${item.lotNumber}, ${item.materialName}`}
      style={({ pressed }) => [
        styles.container,
        {
          backgroundColor: colors.surface,
          borderRadius: borderRadius.lg,
          borderColor: colors.border,
          borderWidth: isDark ? 1 : 0,
          opacity: pressed && onPress ? 0.9 : 1,
          ...(isDark ? shadows.cardDark : shadows.cardLight),
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.lotContainer}>
          <Ionicons
            name="barcode-outline"
            size={18}
            color={colors.primary}
            style={styles.lotIcon}
          />
          <Text
            numberOfLines={1}
            style={[
              styles.lotNumber,
              {
                color: colors.text,
                fontSize: typography.fontSize.base,
                fontFamily: typography.fontFamily.semiBold,
              },
            ]}
          >
            {item.lotNumber}
          </Text>
        </View>

        <StatusChip status={item.status} size="sm" />
      </View>

      <Text
        numberOfLines={1}
        style={[
          styles.materialName,
          {
            color: colors.textSecondary,
            fontSize: typography.fontSize.sm,
            fontFamily: typography.fontFamily.regular,
          },
        ]}
      >
        {item.materialName || 'Unnamed Material'}
      </Text>

      {item.note ? (
        <Text
          numberOfLines={2}
          style={[
            styles.note,
            {
              color: colors.textSecondary,
              fontSize: typography.fontSize.xs,
              fontFamily: typography.fontFamily.regular,
            },
          ]}
        >
          {item.note}
        </Text>
      ) : null}

      <View style={styles.footerRow}>
        {showScanner ? (
          <View style={styles.scannerRow}>
            <Avatar name={item.scannedByName || 'User'} size="sm" />
            <Text
              numberOfLines={1}
              style={[
                styles.scannerName,
                {
                  color: colors.textSecondary,
                  fontSize: typography.fontSize.xs,
                  fontFamily: typography.fontFamily.medium,
                },
              ]}
            >
              {item.scannedByName}
            </Text>
          </View>
        ) : (
          <View />
        )}

        <Text
          style={[
            styles.time,
            {
              color: colors.textSecondary,
              fontSize: typography.fontSize.xs,
              fontFamily: typography.fontFamily.regular,
            },
          ]}
        >
          {formatTimeAgo(item.createdAt)}
        </Text>
      </View>

      {/* WhatsApp-Style Real-time Delivery Receipts (✓, ✓✓, ✓✓) */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 8,
          paddingTop: 6,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
        }}
      >
        <DeliveryReceiptTicks
          status={item.deliveryStatus || (item.status === 'completed' || item.status === 'closed' ? 'acknowledged' : 'delivered')}
          acknowledgedByName={item.acknowledgedByName}
          size={14}
        />
        {item.eventId ? (
          <Text style={{ fontSize: 9, color: colors.textSecondary, fontFamily: 'monospace' }} numberOfLines={1}>
            {item.eventId.split('-').slice(0, 2).join('-')}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    marginBottom: 10,
    minHeight: 80,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  lotContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  lotIcon: {
    marginRight: 6,
  },
  lotNumber: {
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  materialName: {
    marginBottom: 8,
  },
  note: {
    fontStyle: 'italic',
    marginBottom: 8,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  scannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  scannerName: {
    marginLeft: 8,
    flexShrink: 1,
  },
  time: {
    marginLeft: 'auto',
  },
});
