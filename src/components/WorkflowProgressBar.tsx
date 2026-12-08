import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme';

interface WorkflowProgressBarProps {
  gateDone: boolean;
  gateOfficer?: string;
  storeDone: boolean;
  storeOfficer?: string;
  supervisorDone: boolean;
  supervisorName?: string;
}

export const WorkflowProgressBar: React.FC<WorkflowProgressBarProps> = ({
  gateDone,
  gateOfficer,
  storeDone,
  storeOfficer,
  supervisorDone,
  supervisorName,
}) => {
  const { colors, isDark } = useAppTheme();

  const step2Done = storeDone || supervisorDone;
  const storeSub = storeOfficer
    ? storeOfficer
    : supervisorDone
    ? 'Passed'
    : 'Pending';

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isDark ? 'rgba(15, 23, 42, 0.55)' : '#F8FAFC',
          borderColor: colors.border,
        },
      ]}
    >
      {/* Step 1: Gate */}
      <View style={styles.step}>
        <View
          style={[
            styles.circle,
            { backgroundColor: gateDone ? '#16A34A' : '#CBD5E1' },
          ]}
        >
          <Ionicons
            name={gateDone ? 'checkmark' : 'log-in-outline'}
            size={12}
            color="#FFFFFF"
          />
        </View>
        <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>
          1. Gate
        </Text>
        <Text
          style={[
            styles.sub,
            { color: gateDone ? '#16A34A' : colors.textSecondary },
          ]}
          numberOfLines={1}
        >
          {gateDone ? gateOfficer || 'Scanned' : 'Pending'}
        </Text>
      </View>

      <View
        style={[
          styles.line,
          { backgroundColor: step2Done ? '#16A34A' : colors.border },
        ]}
      />

      {/* Step 2: Store */}
      <View style={styles.step}>
        <View
          style={[
            styles.circle,
            { backgroundColor: step2Done ? '#16A34A' : gateDone ? '#7C3AED' : '#CBD5E1' },
          ]}
        >
          <Ionicons
            name={step2Done ? 'checkmark' : 'file-tray-full-outline'}
            size={12}
            color="#FFFFFF"
          />
        </View>
        <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>
          2. Store
        </Text>
        <Text
          style={[
            styles.sub,
            {
              color: storeOfficer
                ? '#16A34A'
                : supervisorDone
                ? '#7C3AED'
                : gateDone
                ? '#7C3AED'
                : colors.textSecondary,
            },
          ]}
          numberOfLines={1}
        >
          {storeSub}
        </Text>
      </View>

      <View
        style={[
          styles.line,
          { backgroundColor: supervisorDone ? '#16A34A' : colors.border },
        ]}
      />

      {/* Step 3: Supervisor */}
      <View style={styles.step}>
        <View
          style={[
            styles.circle,
            { backgroundColor: supervisorDone ? '#16A34A' : step2Done ? '#2563EB' : '#CBD5E1' },
          ]}
        >
          <Ionicons
            name={supervisorDone ? 'checkmark' : 'shield-checkmark-outline'}
            size={12}
            color="#FFFFFF"
          />
        </View>
        <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>
          3. Supervisor
        </Text>
        <Text
          style={[
            styles.sub,
            { color: supervisorDone ? '#16A34A' : colors.textSecondary },
          ]}
          numberOfLines={1}
        >
          {supervisorDone ? supervisorName || 'Verified' : 'Pending'}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
  },
  step: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  circle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  label: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  sub: {
    fontSize: 9.5,
    fontWeight: '600',
  },
  line: {
    width: 20,
    height: 2,
    borderRadius: 1,
    marginBottom: 18,
  },
});
