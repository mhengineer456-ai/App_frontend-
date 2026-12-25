import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface ScanStatusDialogData {
  variant: 'gate_already_scanned' | 'already_completed';
  title: string;
  docNumber: string;
  materialName?: string | null;
  personLabel: string;
  personName: string;
  statusLabel: string;
  message: string;
}

interface ScanStatusModalProps {
  data: ScanStatusDialogData | null;
  onClose: () => void;
  onViewTracker: (docNumber: string) => void;
}

export const ScanStatusModal: React.FC<ScanStatusModalProps> = ({
  data,
  onClose,
  onViewTracker,
}) => {
  if (!data) return null;

  const isGateWait = data.variant === 'gate_already_scanned';
  const accentColor = isGateWait ? '#F59E0B' : '#10B981';
  const accentBg = isGateWait ? 'rgba(245, 158, 11, 0.14)' : 'rgba(16, 185, 129, 0.14)';
  const accentBorder = isGateWait ? 'rgba(245, 158, 11, 0.35)' : 'rgba(16, 185, 129, 0.35)';
  const badgeTextColor = isGateWait ? '#B45309' : '#047857';

  return (
    <Modal
      visible={Boolean(data)}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {/* Top Icon + Pill */}
          <View style={[styles.iconWrap, { backgroundColor: accentBg, borderColor: accentBorder }]}>
            <Ionicons
              name={isGateWait ? 'shield-checkmark' : 'checkmark-done-circle'}
              size={34}
              color={accentColor}
            />
          </View>

          <View style={[styles.docPill, { backgroundColor: accentBg, borderColor: accentBorder }]}>
            <Text style={[styles.docPillText, { color: badgeTextColor }]}>
              {data.docNumber}
            </Text>
          </View>

          <Text style={styles.title}>{data.title}</Text>
          <Text style={styles.subtitle}>{data.message}</Text>

          {/* Structured Info Card */}
          <View style={styles.infoBox}>
            {data.materialName ? (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Material</Text>
                <Text style={styles.infoValue} numberOfLines={2}>
                  {data.materialName}
                </Text>
              </View>
            ) : null}

            <View style={[styles.infoRow, data.materialName ? styles.infoRowBorder : null]}>
              <Text style={styles.infoLabel}>{data.personLabel}</Text>
              <Text style={[styles.infoValue, { fontWeight: '700', color: '#0F172A' }]}>
                {data.personName}
              </Text>
            </View>

            <View style={[styles.infoRow, styles.infoRowBorder]}>
              <Text style={styles.infoLabel}>Status</Text>
              <View style={[styles.statusTag, { backgroundColor: accentBg }]}>
                <Text style={[styles.statusTagText, { color: badgeTextColor }]}>
                  {data.statusLabel}
                </Text>
              </View>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionsRow}>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [
                styles.okBtn,
                pressed && { opacity: 0.75 },
              ]}
            >
              <Text style={styles.okBtnText}>OK</Text>
            </Pressable>

            <Pressable
              onPress={() => onViewTracker(data.docNumber)}
              style={({ pressed }) => [
                styles.trackerBtn,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons name="git-network-outline" size={17} color="#FFFFFF" />
              <Text style={styles.trackerBtnText}>View Tracking</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.25,
        shadowRadius: 24,
      },
      android: {
        elevation: 16,
      },
    }),
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  docPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 10,
  },
  docPillText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  infoBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 18,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    gap: 12,
  },
  infoRowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  infoValue: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
    textAlign: 'right',
  },
  statusTag: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusTagText: {
    fontSize: 11,
    fontWeight: '800',
  },
  actionsRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  okBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    justifyContent: 'center',
    alignItems: 'center',
  },
  okBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  trackerBtn: {
    flex: 1.5,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#2563EB',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
  },
  trackerBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
