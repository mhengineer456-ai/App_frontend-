import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useAppTheme } from '../../theme';
import { useAuthStore } from '../../store/authStore';
import { useTrackingStore } from '../../store/trackingStore';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/Toast';
import { NotificationBellButton } from '../../components/NotificationBellButton';
import { ComplaintItem } from '../../api/types';
import { apiClient } from '../../api/client';
import { generateComplaintsReportHtml, downloadPdfReport } from '../../utils/pdfExport';

const ISSUE_CATEGORIES = [
  'Supervisor Delay / No-show',
  'Packaging Damage Observed',
  'Missing Invoice / Bill',
  'Quantity Mismatch',
  'Wrong Specification',
  'Vehicle Detention Issue',
];

export const ComplaintBoxScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { colors, typography, borderRadius, isDark } = useAppTheme();
  const user = useAuthStore((s) => s.user);
  const { showToast } = useToast();

  const complaints = useTrackingStore((s) => s.complaints);
  const addComplaint = useTrackingStore((s) => s.addComplaint);
  const resolveComplaint = useTrackingStore((s) => s.resolveComplaint);
  const exportAllScansReport = useTrackingStore((s) => s.exportAllScansReport);

  const [filterStatus, setFilterStatus] = useState<'all' | 'open' | 'in_review' | 'resolved'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [poNumberInput, setPoNumberInput] = useState('PO-8801');
  const [supervisorNameInput, setSupervisorNameInput] = useState('Amit Kumar (Warehouse A)');
  const [selectedCategory, setSelectedCategory] = useState(ISSUE_CATEGORIES[0]);
  const [commentInput, setCommentInput] = useState('');

  const filteredComplaints = complaints.filter((c) => {
    const matchesFilter = filterStatus === 'all' || c.status === filterStatus;
    const matchesSearch =
      !searchQuery ||
      c.poNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.comment.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.reporterName.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const handleExportPDF = async () => {
    setIsExporting(true);
    showToast({ message: 'Compiling Queries & Complaints PDF...', type: 'info' });
    try {
      const recordsToExport = filteredComplaints.length > 0 ? filteredComplaints : complaints;
      const html = generateComplaintsReportHtml(recordsToExport, {
        title: 'QUERIES & COMPLAINT BOX AUDIT LOG',
        subtitle: 'Official record of material delays, quantity mismatches, and supervisor disputes',
        generatedBy: `${user?.name || 'Staff'} (${user?.role || 'supervisor'})`,
      });
      await downloadPdfReport(html, `Complaint_Box_Audit_${Date.now()}`);
      showToast({ message: 'Complaints PDF ready to view & save', type: 'success' });
    } catch (err: any) {
      Alert.alert('Export Error', err.message || 'Unable to generate PDF');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPress = () => {
    const count = (filteredComplaints.length > 0 ? filteredComplaints : complaints).length;
    Alert.alert(
      'Export Queries & Complaints',
      `Download detailed audit log for ${count} queries:`,
      [
        {
          text: '📄 Download PDF (Complete Details)',
          onPress: handleExportPDF,
        },
        {
          text: '📊 Export CSV Spreadsheet',
          onPress: exportAllScansReport,
        },
        {
          text: 'Cancel',
          style: 'cancel',
        },
      ]
    );
  };

  const handleCreateComplaint = async () => {
    if (!poNumberInput.trim()) {
      Alert.alert('Required', 'Please enter a PO number.');
      return;
    }
    if (!commentInput.trim()) {
      Alert.alert('Required', 'Please enter details regarding the issue/complaint.');
      return;
    }

    addComplaint({
      poNumber: poNumberInput,
      reporterName: user?.name || 'Gate Operator',
      supervisorName: supervisorNameInput,
      issueCategory: selectedCategory,
      comment: commentInput,
    });

    // Persist to backend and notify Admin
    apiClient.post('/complaints', {
      poNumber: poNumberInput.trim(),
      supervisorName: supervisorNameInput.trim(),
      issueCategory: selectedCategory,
      comment: commentInput.trim(),
    }).catch(() => { });

    setModalVisible(false);
    setCommentInput('');
    showToast({
      message: `Query for ${poNumberInput.toUpperCase()} sent to Admin & Complaint Box`,
      type: 'success',
    });
  };

  const getStatusColor = (status: ComplaintItem['status']) => {
    if (status === 'open') return { fg: '#DC2626', bg: isDark ? 'rgba(220, 38, 38, 0.2)' : '#FEE2E2', label: 'Open' };
    if (status === 'in_review') return { fg: '#D97706', bg: isDark ? 'rgba(217, 119, 6, 0.2)' : '#FEF3C7', label: 'In Review' };
    return { fg: '#16A34A', bg: isDark ? 'rgba(22, 163, 74, 0.2)' : '#DCFCE7', label: 'Resolved' };
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => {
            if (navigation.canGoBack()) {
              navigation.goBack();
            }
          }}
          hitSlop={10}
          style={{
            width: 34,
            height: 34,
            borderRadius: 9,
            backgroundColor: colors.surfaceSubtle,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 8,
          }}
        >
          <Ionicons name="arrow-back" size={18} color={colors.text} />
        </Pressable>
        <View style={styles.headerInfo}>
          <Text
            numberOfLines={1}
            style={[styles.headerTitle, { color: colors.text, fontFamily: typography.fontFamily.bold }]}
          >
            Complaint & Query Box
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.headerSubtitle, { color: colors.textSecondary }]}
          >
            Track material delays, mismatches & queries
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable
            style={[styles.raiseBtn, { backgroundColor: colors.primary }]}
            onPress={() => setModalVisible(true)}
            hitSlop={8}
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={styles.raiseBtnText}>Raise Query</Text>
          </Pressable>

          <NotificationBellButton />
        </View>
      </View>

      {/* Search & Export Row */}
      <View style={styles.searchRow}>
        <View style={[styles.searchBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
          <Ionicons name="search" size={18} color={colors.textSecondary} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search by PO No, issue, or name..."
            placeholderTextColor={colors.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          style={[styles.exportBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
          onPress={handleExportPress}
          disabled={isExporting}
          hitSlop={8}
        >
          {isExporting ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="document-text-outline" size={16} color={colors.primary} />
          )}
          <Text style={[styles.exportBtnText, { color: colors.primary }]}>Export PDF</Text>
        </Pressable>
      </View>

      {/* Status Filters */}
      <View style={styles.filterRow}>
        {(['all', 'open', 'in_review', 'resolved'] as const).map((s) => {
          const isActive = filterStatus === s;
          const label = s === 'all' ? 'All' : s === 'in_review' ? 'In Review' : s.charAt(0).toUpperCase() + s.slice(1);
          return (
            <Pressable
              key={s}
              style={[
                styles.filterChip,
                {
                  backgroundColor: isActive ? colors.primary : colors.surfaceSubtle,
                  borderColor: isActive ? colors.primary : colors.border,
                },
              ]}
              onPress={() => setFilterStatus(s)}
            >
              <Text
                style={[
                  styles.filterText,
                  {
                    color: isActive ? '#FFFFFF' : colors.textSecondary,
                    fontFamily: isActive ? typography.fontFamily.semiBold : typography.fontFamily.medium,
                  },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Complaints List */}
      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {filteredComplaints.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="chatbubbles-outline" size={48} color={colors.textSecondary} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No Queries Found</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              {searchQuery ? 'Try matching a different PO number or query.' : 'All clear! No open complaints or supervisor issues.'}
            </Text>
          </View>
        ) : (
          filteredComplaints.map((item) => {
            const st = getStatusColor(item.status);
            return (
              <Card key={item.id} variant="elevated" padding={16} style={styles.card}>
                {/* Top Row: PO Badge + Status Pill */}
                <View style={styles.cardTop}>
                  <View style={styles.poBadgeBox}>
                    <Ionicons name="document-text" size={16} color={colors.primary} />
                    <Text style={[styles.poBadgeText, { color: colors.primary }]}>{item.poNumber}</Text>
                  </View>

                  <View style={[styles.statusPill, { backgroundColor: st.bg }]}>
                    <Text style={[styles.statusPillText, { color: st.fg }]}>{st.label}</Text>
                  </View>
                </View>

                {/* Category & Details */}
                <Text style={[styles.categoryTitle, { color: colors.text }]}>{item.issueCategory}</Text>
                <Text style={[styles.commentText, { color: colors.textSecondary }]}>{item.comment}</Text>

                {/* Meta details */}
                <View style={[styles.metaDivider, { backgroundColor: colors.border }]} />
                <View style={styles.metaRow}>
                  <View style={styles.metaCol}>
                    <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>REPORTED BY</Text>
                    <Text style={[styles.metaVal, { color: colors.text }]}>{item.reporterName}</Text>
                  </View>
                  <View style={styles.metaCol}>
                    <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>ASSIGNED SUPERVISOR</Text>
                    <Text style={[styles.metaVal, { color: colors.text }]}>{item.supervisorName}</Text>
                  </View>
                </View>

                {/* Bottom Action */}
                <View style={styles.cardBottomAction}>
                  <Text style={[styles.timeText, { color: colors.textSecondary }]}>
                    {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>

                  {item.status !== 'resolved' && (
                    <Pressable
                      style={[styles.resolveBtn, { borderColor: '#16A34A' }]}
                      onPress={() => {
                        resolveComplaint(item.id);
                        showToast({ message: `Query for ${item.poNumber} marked as resolved!`, type: 'success' });
                      }}
                    >
                      <Ionicons name="checkmark-done" size={14} color="#16A34A" />
                      <Text style={styles.resolveBtnText}>Mark Resolved</Text>
                    </Pressable>
                  )}
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Raise Query Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderRadius: borderRadius.xl }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Raise Complaint / Query</Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  Report supervisor delay or material arrival issue
                </Text>
              </View>
              <Pressable onPress={() => setModalVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <TextField
                label="PO Number"
                placeholder="e.g. PO-8801"
                value={poNumberInput}
                onChangeText={setPoNumberInput}
                autoCapitalize="characters"
              />

              <TextField
                label="Assigned Supervisor"
                placeholder="e.g. Amit Kumar (Warehouse A)"
                value={supervisorNameInput}
                onChangeText={setSupervisorNameInput}
              />

              {/* Issue Category */}
              <Text style={[styles.inputLabel, { color: colors.text }]}>Issue Category</Text>
              <View style={styles.categoryPillsRow}>
                {ISSUE_CATEGORIES.map((cat) => {
                  const isSel = selectedCategory === cat;
                  return (
                    <Pressable
                      key={cat}
                      style={[
                        styles.catPill,
                        {
                          backgroundColor: isSel ? colors.primaryContainer : colors.surfaceSubtle,
                          borderColor: isSel ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => setSelectedCategory(cat)}
                    >
                      <Text style={[styles.catPillText, { color: isSel ? colors.primary : colors.textSecondary }]}>
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextField
                label="Issue Details / Comment"
                placeholder="Describe why supervisor has not arrived or issue with this PO..."
                value={commentInput}
                onChangeText={setCommentInput}
                multiline
                numberOfLines={3}
              />

              <View style={styles.modalButtonRow}>
                <Button
                  label="Cancel"
                  variant="outline"
                  onPress={() => setModalVisible(false)}
                  style={{ flex: 1 }}
                />
                <Button
                  label="Submit Query"
                  variant="primary"
                  onPress={handleCreateComplaint}
                  style={{ flex: 1 }}
                  icon={<Ionicons name="send" size={16} color="#FFFFFF" />}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerInfo: {
    flex: 1,
    marginRight: 8,
  },
  headerTitle: {
    fontSize: 17,
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 11.5,
    marginTop: 2,
  },
  raiseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 8,
    flexShrink: 0,
  },
  raiseBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  searchRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    flexShrink: 0,
  },
  exportBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  filterChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
  },
  filterText: {
    fontSize: 12,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    gap: 12,
  },
  card: {
    borderRadius: 14,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  poBadgeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  poBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  statusPill: {
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  categoryTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  commentText: {
    fontSize: 13,
    lineHeight: 18,
  },
  metaDivider: {
    height: 0.5,
    marginVertical: 10,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metaCol: {
    flex: 1,
  },
  metaLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  metaVal: {
    fontSize: 12,
    fontWeight: '600',
  },
  cardBottomAction: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
  },
  timeText: {
    fontSize: 11,
  },
  resolveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  resolveBtnText: {
    color: '#16A34A',
    fontSize: 11,
    fontWeight: '700',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 40,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    maxHeight: '90%',
    padding: 20,
    paddingBottom: 30,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  categoryPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  catPill: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  catPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  modalButtonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  },
});
