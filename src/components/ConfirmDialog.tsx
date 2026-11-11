import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppTheme } from '../theme';
import { Button } from './Button';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isDestructive = false,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  const { colors, typography, borderRadius } = useAppTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          onPress={loading ? undefined : onCancel}
        />
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderRadius: borderRadius.lg,
              borderColor: colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.title,
              {
                color: colors.text,
                fontSize: typography.fontSize.lg,
                fontFamily: typography.fontFamily.semiBold,
              },
            ]}
          >
            {title}
          </Text>

          <Text
            style={[
              styles.message,
              {
                color: colors.textSecondary,
                fontSize: typography.fontSize.sm,
                fontFamily: typography.fontFamily.regular,
              },
            ]}
          >
            {message}
          </Text>

          <View style={styles.buttonRow}>
            <View style={styles.buttonCol}>
              <Button
                label={cancelLabel}
                onPress={onCancel}
                variant="outline"
                size="sm"
                disabled={loading}
              />
            </View>
            <View style={[styles.buttonCol, styles.buttonSpacer]}>
              <Button
                label={confirmLabel}
                onPress={onConfirm}
                variant={isDestructive ? 'danger' : 'primary'}
                size="sm"
                loading={loading}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    padding: 24,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    padding: 20,
    borderWidth: 1,
  },
  title: {
    marginBottom: 8,
  },
  message: {
    lineHeight: 20,
    marginBottom: 20,
  },
  buttonRow: {
    flexDirection: 'row',
  },
  buttonCol: {
    flex: 1,
  },
  buttonSpacer: {
    marginLeft: 10,
  },
});
