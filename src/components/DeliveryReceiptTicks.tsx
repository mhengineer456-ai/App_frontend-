import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DeliveryReceiptStatus } from '../api/types';

interface DeliveryReceiptTicksProps {
  status?: DeliveryReceiptStatus | string | null;
  isOffline?: boolean;
  acknowledgedByName?: string | null;
  acknowledgedAt?: string | null;
  deliveredAt?: string | null;
  size?: number;
  showLabel?: boolean;
}

export const DeliveryReceiptTicks: React.FC<DeliveryReceiptTicksProps> = ({
  status = 'pending',
  isOffline = false,
  acknowledgedByName,
  acknowledgedAt,
  size = 16,
  showLabel = true,
}) => {
  const normStatus: DeliveryReceiptStatus =
    status === 'acknowledged' ? 'acknowledged' : status === 'delivered' ? 'delivered' : 'pending';

  // 1. Offline Mode: Single Grey Tick + OFFLINE Indicator
  if (isOffline) {
    return (
      <View style={styles.container}>
        <View style={styles.ticksRow}>
          <Ionicons name="checkmark" size={size} color="#9E9E9E" />
        </View>
        {showLabel && (
          <View style={styles.offlinePill}>
            <Text style={styles.offlineText}>OFFLINE (SAVED IN DB)</Text>
          </View>
        )}
      </View>
    );
  }

  // 2. Double Blue Tick ✓✓: Acknowledged by recipient
  if (normStatus === 'acknowledged') {
    return (
      <View style={styles.container}>
        <View style={styles.ticksRow}>
          <Ionicons name="checkmark-done" size={size + 2} color="#1E88E5" />
        </View>
        {showLabel && (
          <View style={styles.ackPill}>
            <Text style={styles.ackText}>
              ACKNOWLEDGED{acknowledgedByName ? ` • ${acknowledgedByName}` : ''}
            </Text>
          </View>
        )}
      </View>
    );
  }

  // 3. Double Grey Tick ✓✓: Delivered to receiving panel
  if (normStatus === 'delivered') {
    return (
      <View style={styles.container}>
        <View style={styles.ticksRow}>
          <Ionicons name="checkmark-done" size={size + 2} color="#9E9E9E" />
        </View>
        {showLabel && (
          <View style={styles.deliveredPill}>
            <Text style={styles.deliveredText}>DELIVERED TO PANEL</Text>
          </View>
        )}
      </View>
    );
  }

  // 4. Single Grey Tick ✓: Pending delivery
  return (
    <View style={styles.container}>
      <View style={styles.ticksRow}>
        <Ionicons name="checkmark" size={size} color="#9E9E9E" />
      </View>
      {showLabel && (
        <View style={styles.pendingPill}>
          <Text style={styles.pendingText}>STORED IN DB (PENDING RECEIPT)</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ticksRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  offlinePill: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  offlineText: {
    color: '#D97706',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  pendingPill: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  pendingText: {
    color: '#6B7280',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  deliveredPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  deliveredText: {
    color: '#475569',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  ackPill: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  ackText: {
    color: '#0369A1',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});

