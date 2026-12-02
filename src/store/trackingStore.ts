import { create } from 'zustand';
import { Share, Alert } from 'react-native';
import { GateEntryRecord, ComplaintItem } from '../api/types';
import { extractPoOrLotFromScan } from '../utils/formatters';
import { notificationsApi } from '../api/endpoints';
import {
  generateScansReportHtml,
  downloadPdfReport,
} from '../utils/pdfExport';

interface TrackingState {
  gateRecords: GateEntryRecord[];
  complaints: ComplaintItem[];

  setGateRecords: (records: GateEntryRecord[]) => void;

  // Gate workflow (per Gate Person flowchart)
  validateGateScan: (query: string) => {
    canScan: boolean;
    materialExists: boolean;
    alreadyScanned: boolean;
    existingRecord?: GateEntryRecord;
    title?: string;
    message?: string;
  };
  notifySupervisorDuplicateScan: (poOrLot: string, gatePersonName: string) => void;

  recordGateScan: (payload: {
    poNumber?: string;
    lotNumber: string;
    rgpNumber?: string;
    docType?: 'PO' | 'RGP';
    materialName: string;
    quantity?: string;
    gateOperatorId: number;
    gateOperatorName: string;
    gateScannedAt?: string;
    assignedSupervisorName?: string;
    notes?: string;
  }) => GateEntryRecord;

  // Supervisor workflow (per Supervisor flowchart)
  validateSupervisorScan: (query: string) => {
    canReceive: boolean;
    gateScanExists: boolean;
    alreadyReceived: boolean;
    detailsMatch: boolean;
    gateRecord?: GateEntryRecord;
    title?: string;
    message?: string;
  };

  // Store workflow (Stage 2: Collect Parcel from Gate)
  validateStoreScan: (query: string) => {
    canCollect: boolean;
    gateScanExists: boolean;
    alreadyCollected: boolean;
    gateRecord?: GateEntryRecord;
    title?: string;
    message?: string;
  };

  recordStoreScan: (payload: {
    poOrLot: string;
    storeOperatorId?: number;
    storeOperatorName?: string;
    notes?: string;
  }) => GateEntryRecord | null;

  canSupervisorScan: (poOrLot: string) => {
    allowed: boolean;
    reason?: string;
    gateRecord?: GateEntryRecord;
  };

  recordSupervisorReceipt: (payload: {
    poOrLot: string;
    supervisorId: number;
    supervisorName: string;
    notes?: string;
  }) => GateEntryRecord | null;

  recordSupervisorPickup: (payload: {
    poOrLot: string;
    supervisorName: string;
    status?: 'completed' | 'in_progress';
    notes?: string;
  }) => GateEntryRecord | null;

  // Complaints
  addComplaint: (payload: {
    poNumber: string;
    lotNumber?: string;
    reporterName: string;
    supervisorName: string;
    issueCategory: string;
    comment: string;
  }) => ComplaintItem;

  getComplaintsForPO: (poOrLot: string) => ComplaintItem[];
  resolveComplaint: (complaintId: string) => void;

  // Export
  exportAllScansReport: () => Promise<void>;
}

// Clean production store: Initial empty array, zero mock/demo records.
const INITIAL_GATE_RECORDS: GateEntryRecord[] = [];
const INITIAL_COMPLAINTS: ComplaintItem[] = [];

export const useTrackingStore = create<TrackingState>((set, get) => ({
  gateRecords: INITIAL_GATE_RECORDS,
  complaints: INITIAL_COMPLAINTS,

  setGateRecords: (records: GateEntryRecord[]) => {
    set({ gateRecords: records });
  },

  // Gate workflow (per Gate Person flowchart)
  validateGateScan: (query: string) => {
    const extracted = extractPoOrLotFromScan(query.trim());
    const q = extracted.trim().toUpperCase();
    if (!q) {
      return {
        canScan: false,
        materialExists: false,
        alreadyScanned: false,
        title: 'Required',
        message: 'Please provide a valid barcode, PO, or Lot number.',
      };
    }

    const poVariant = q.startsWith('PO-') ? q : `PO-${q}`;
    const rawVariant = q.replace(/^PO-/, '');

    const existingGateRec = get().gateRecords.find((r) => {
      const po = (r.poNumber || '').toUpperCase();
      const lot = (r.lotNumber || '').toUpperCase();
      const rgp = (r.rgpNumber || '').toUpperCase();
      return (
        (po && (po === q || po === poVariant || po.replace(/^PO-/, '') === rawVariant)) ||
        (lot && (lot === q || lot === poVariant)) ||
        (rgp && (rgp === q || rgp === `RGP-${q.replace(/^RGP-/, '')}`))
      );
    });

    const isRecognizedFormat =
      q.startsWith('PO') ||
      q.startsWith('LOT') ||
      q.startsWith('RGP') ||
      q.startsWith('ZIP') ||
      q.startsWith('DORI') ||
      q.startsWith('DOORI') ||
      /^\d{3,}$/.test(q);

    if (!existingGateRec && !isRecognizedFormat) {
      return {
        canScan: false,
        materialExists: false,
        alreadyScanned: false,
        title: 'Material Not Found',
        message: `Material "${query}" does not exist in the system. Please verify the Barcode, PO, or Lot number.`,
      };
    }

    // Step 2: Check existing gate scan status
    if (existingGateRec) {
      const displayId = existingGateRec.rgpNumber || existingGateRec.poNumber || existingGateRec.lotNumber;
      const isFullyCompleted =
        existingGateRec.status === 'picked_up' ||
        existingGateRec.status === 'picked_by_supervisor' ||
        (existingGateRec.notes && (existingGateRec.notes.includes('[COMPLETE]') || existingGateRec.notes.includes('Full material arrived')));

      if (isFullyCompleted) {
        return {
          canScan: false,
          materialExists: true,
          alreadyScanned: true,
          existingRecord: existingGateRec,
          title: 'FULL DELIVERY COMPLETED',
          message: `Material ${displayId} (${existingGateRec.materialName}) has already completed full delivery at Gate. Gate scanning is closed for this order.`,
        };
      }

      // If previous delivery was PENDING (Half/Partial):
      // Business rule: "AGAR PENDING ME H TO SCANNER IS WORKING"
      return {
        canScan: true,
        materialExists: true,
        alreadyScanned: false,
        existingRecord: existingGateRec,
        title: 'REMAINING SHIPMENT',
        message: `Material ${displayId} had a previous Half Delivery (Pending). Scanner is active for remaining shipment.`,
      };
    }

    return {
      canScan: true,
      materialExists: true,
      alreadyScanned: false,
    };
  },

  notifySupervisorDuplicateScan: (poOrLot: string, gatePersonName: string) => {
    const extracted = extractPoOrLotFromScan(poOrLot.trim());
    const q = extracted.trim().toUpperCase();
    const poVariant = q.startsWith('PO-') ? q : `PO-${q}`;
    const rawVariant = q.replace(/^PO-/, '');

    const existing = get().gateRecords.find((r) => {
      const po = (r.poNumber || '').toUpperCase();
      const lot = (r.lotNumber || '').toUpperCase();
      const rgp = (r.rgpNumber || '').toUpperCase();
      return (
        (po && (po === q || po === poVariant || po.replace(/^PO-/, '') === rawVariant)) ||
        (lot && (lot === q || lot === poVariant)) ||
        (rgp && (rgp === q || rgp === `RGP-${q.replace(/^RGP-/, '')}`))
      );
    });

    const poNumber = existing?.poNumber || (q.startsWith('PO-') ? q : `PO-${q}`);
    const lotNumber = existing?.lotNumber || q;
    const materialName = existing?.materialName || 'Material';

    get().addComplaint({
      poNumber: poNumber || lotNumber,
      lotNumber,
      reporterName: gatePersonName || 'Gate Officer',
      supervisorName: existing?.assignedSupervisorName || 'Sanjay',
      issueCategory: 'Duplicate Gate Scan Attempt',
      comment: `Duplicate scan attempted at gate for ${poNumber || lotNumber} (${materialName}) by ${gatePersonName}.`,
    });

    notificationsApi
      .createNotification({
        role: 'supervisor',
        title: 'Duplicate Scan Alert',
        message: `Duplicate scan attempted at gate for ${poNumber || lotNumber} (${materialName}) by ${gatePersonName}.`,
        lotNumber,
      })
      .catch(() => {});
  },

  recordGateScan: (payload) => {
    const rawInput = (payload.poNumber || payload.lotNumber || payload.rgpNumber || '').trim().toUpperCase();
    const isRgp = payload.docType === 'RGP' || rawInput.startsWith('RGP-') || rawInput.startsWith('RGP') || Boolean(payload.rgpNumber && !payload.poNumber);

    const docType: 'PO' | 'RGP' = isRgp ? 'RGP' : 'PO';
    let cleanPo: string | undefined = undefined;
    let cleanRgp: string | undefined = undefined;
    let cleanLot = payload.lotNumber ? payload.lotNumber.trim().toUpperCase() : rawInput;

    if (isRgp) {
      cleanRgp = payload.rgpNumber
        ? payload.rgpNumber.trim().toUpperCase()
        : (rawInput.startsWith('RGP-') ? rawInput : `RGP-${rawInput}`);
      cleanLot = cleanRgp;
      cleanPo = undefined; // RGP must NOT have poNumber
    } else {
      const extractedPo = extractPoOrLotFromScan(payload.poNumber || rawInput);
      cleanPo = (extractedPo.startsWith('PO-') ? extractedPo : `PO-${extractedPo}`).trim().toUpperCase();
      cleanLot = payload.lotNumber ? extractPoOrLotFromScan(payload.lotNumber).trim().toUpperCase() : cleanPo;
      cleanRgp = undefined; // PO must NOT have rgpNumber
    }

    const newRecord: GateEntryRecord = {
      id: `gate-rec-${Date.now()}`,
      docType,
      poNumber: cleanPo,
      lotNumber: cleanLot,
      rgpNumber: cleanRgp,
      materialName: payload.materialName,
      quantity: payload.quantity,
      gateOperatorId: payload.gateOperatorId,
      gateOperatorName: payload.gateOperatorName,
      gateScannedAt: payload.gateScannedAt || new Date().toISOString(),
      assignedSupervisorName: payload.assignedSupervisorName || 'Sanjay',
      status: isRgp ? 'gate_out' : 'with_gate_person',
      notes: payload.notes || (isRgp ? 'RGP registered at Gate.' : 'Inward registered at gate. Status: WITH GATE PERSON.'),
    };

    set((state) => {
      const matchKey = (cleanPo || cleanRgp || cleanLot).toUpperCase();
      const existingIdx = state.gateRecords.findIndex((r) => {
        const k = (r.poNumber || r.rgpNumber || r.lotNumber || '').toUpperCase();
        return k === matchKey || (cleanPo && k === cleanPo.replace(/^PO-/, ''));
      });
      if (existingIdx >= 0) {
        const updated = [...state.gateRecords];
        updated[existingIdx] = {
          ...updated[existingIdx],
          ...newRecord,
          id: updated[existingIdx].id,
          notes: `${updated[existingIdx].notes ? updated[existingIdx].notes + ' | ' : ''}${newRecord.notes}`,
        };
        return { gateRecords: updated };
      }
      return { gateRecords: [newRecord, ...state.gateRecords] };
    });

    // Notify Supervisor: Material Arrived
    const qtyText = payload.quantity ? ` | Qty: ${payload.quantity}` : '';
    const idText = isRgp ? (newRecord.rgpNumber || 'RGP') : (newRecord.poNumber || 'PO');
    notificationsApi
      .createNotification({
        role: 'supervisor',
        title: isRgp ? 'RGP Movement at Gate' : 'Material Arrived at Gate',
        message: `${newRecord.materialName} (${idText}${qtyText}) is WITH GATE PERSON. Scanned by ${newRecord.gateOperatorName}. Ready for supervisor inspection.`,
        lotNumber: newRecord.lotNumber,
      })
      .catch(() => {});

    return newRecord;
  },

  // Supervisor workflow (per Supervisor flowchart)
  validateSupervisorScan: (query: string) => {
    const extracted = extractPoOrLotFromScan(query.trim());
    const q = extracted.trim().toUpperCase();
    const poVariant = q.startsWith('PO-') ? q : `PO-${q}`;
    const rawVariant = q.replace(/^PO-/, '');
    const records = get().gateRecords;

    // Check 1: Gate Scan Exists?
    const matched = records.find((r) => {
      const po = (r.poNumber || '').toUpperCase();
      const lot = (r.lotNumber || '').toUpperCase();
      const rgp = (r.rgpNumber || '').toUpperCase();
      return (
        (po && (po === q || po === poVariant || po.replace(/^PO-/, '') === rawVariant)) ||
        (lot && (lot === q || lot === poVariant)) ||
        (rgp && (rgp === q || rgp === `RGP-${q.replace(/^RGP-/, '')}`))
      );
    });

    if (!matched) {
      return {
        canReceive: false,
        gateScanExists: false,
        alreadyReceived: false,
        detailsMatch: false,
        title: 'NOT REGISTERED AT GATE',
        message: `Gate entry scan is required first! PO/Lot "${extracted || query}" has not been scanned by Gate Security yet. Supervisor cannot inspect unverified materials.`,
      };
    }

    // Check 2: Already received by supervisor?
    const isAlreadyReceived =
      matched.status === 'picked_up' ||
      matched.status === 'picked_by_supervisor';

    if (isAlreadyReceived) {
      return {
        canReceive: false,
        gateScanExists: true,
        alreadyReceived: true,
        detailsMatch: true,
        gateRecord: matched,
        title: 'ALREADY RECEIVED & CLOSED',
        message: `Material ${matched.poNumber || matched.lotNumber} has already been completely received and verified by supervisor ${matched.supervisorName || ''}. PO is Closed.`,
      };
    }

    return {
      canReceive: true,
      gateScanExists: true,
      alreadyReceived: false,
      detailsMatch: true,
      gateRecord: matched,
    };
  },

  canSupervisorScan: (poOrLot: string) => {
    const check = get().validateSupervisorScan(poOrLot);
    return {
      allowed: check.canReceive,
      reason: check.message,
      gateRecord: check.gateRecord,
    };
  },

  recordSupervisorReceipt: (payload) => {
    const extracted = extractPoOrLotFromScan(payload.poOrLot);
    const q = extracted.trim().toUpperCase();
    const poVariant = q.startsWith('PO-') ? q : `PO-${q}`;
    const rawVariant = q.replace(/^PO-/, '');
    let updatedRecord: GateEntryRecord | null = null;

    set((state) => {
      const updated = state.gateRecords.map((r) => {
        const po = (r.poNumber || '').toUpperCase();
        const lot = (r.lotNumber || '').toUpperCase();
        const rgp = (r.rgpNumber || '').toUpperCase();
        if (
          (po && (po === q || po === poVariant || po.replace(/^PO-/, '') === rawVariant)) ||
          (lot && (lot === q || lot === poVariant)) ||
          (rgp && (rgp === q || rgp === `RGP-${q.replace(/^RGP-/, '')}`))
        ) {
          updatedRecord = {
            ...r,
            status: 'received_by_supervisor',
            supervisorId: payload.supervisorId,
            supervisorName: payload.supervisorName,
            supervisorReceivedAt: new Date().toISOString(),
            notes: payload.notes
              ? `${r.notes ? r.notes + ' | ' : ''}${payload.notes}`
              : r.notes,
          };
          return updatedRecord;
        }
        return r;
      });
      return { gateRecords: updated };
    });

    if (updatedRecord) {
      notificationsApi
        .createNotification({
          role: 'gate',
          title: 'Material Received by Supervisor',
          message: `${(updatedRecord as GateEntryRecord).materialName} (${(updatedRecord as GateEntryRecord).poNumber || (updatedRecord as GateEntryRecord).lotNumber}) has been verified and received by supervisor ${payload.supervisorName}.`,
          lotNumber: (updatedRecord as GateEntryRecord).lotNumber,
        })
        .catch(() => {});
    }

    return updatedRecord;
  },

  recordSupervisorPickup: (payload) => {
    const extracted = extractPoOrLotFromScan(payload.poOrLot);
    const q = extracted.trim().toUpperCase();
    const poVariant = q.startsWith('PO-') ? q : `PO-${q}`;
    const rawVariant = q.replace(/^PO-/, '');
    let updatedRecord: GateEntryRecord | null = null;

    set((state) => {
      const updated = state.gateRecords.map((r) => {
        const po = (r.poNumber || '').toUpperCase();
        const lot = (r.lotNumber || '').toUpperCase();
        const rgp = (r.rgpNumber || '').toUpperCase();
        if (
          (po && (po === q || po === poVariant || po.replace(/^PO-/, '') === rawVariant)) ||
          (lot && (lot === q || lot === poVariant)) ||
          (rgp && (rgp === q || rgp === `RGP-${q.replace(/^RGP-/, '')}`))
        ) {
          const now = new Date().toISOString();
          const isFinal = payload.status === 'completed';
          updatedRecord = {
            ...r,
            status: isFinal ? 'picked_up' : 'received_by_supervisor',
            pickupId: `PICK-${Date.now()}`,
            pickedUpAt: now,
            supervisorScannedAt: r.supervisorScannedAt || now,
            supervisorReceivedAt: r.supervisorReceivedAt || now,
            supervisorName: payload.supervisorName || r.supervisorName,
            notes: payload.notes
              ? `${r.notes ? r.notes + ' | ' : ''}${payload.notes}`
              : r.notes,
          };
          return updatedRecord;
        }
        return r;
      });
      return { gateRecords: updated };
    });

    return updatedRecord;
  },

  // Store Workflow (Stage 2: Collect Parcel from Gate)
  validateStoreScan: (query: string) => {
    const extracted = extractPoOrLotFromScan(query.trim());
    const q = extracted.trim().toUpperCase();
    const poVariant = q.startsWith('PO-') ? q : `PO-${q}`;
    const rawVariant = q.replace(/^PO-/, '');
    const records = get().gateRecords;

    const matched = records.find((r) => {
      const po = (r.poNumber || '').toUpperCase();
      const lot = (r.lotNumber || '').toUpperCase();
      const rgp = (r.rgpNumber || '').toUpperCase();
      return (
        (po && (po === q || po === poVariant || po.replace(/^PO-/, '') === rawVariant)) ||
        (lot && (lot === q || lot === poVariant)) ||
        (rgp && (rgp === q || rgp === `RGP-${q.replace(/^RGP-/, '')}`))
      );
    });

    if (!matched) {
      return {
        canCollect: false,
        gateScanExists: false,
        alreadyCollected: false,
        title: 'NOT ARRIVED AT GATE',
        message: `Material "${query}" has not been scanned at Factory Gate yet. Gate security must record entry first before Store can collect it.`,
      };
    }

    if (matched.status === 'with_store_person' || matched.status === 'received_by_store') {
      return {
        canCollect: true,
        gateScanExists: true,
        alreadyCollected: true,
        gateRecord: matched,
        title: 'ALREADY IN STORE',
        message: `Parcel is already collected into Store. Ready for handover to Supervisor ${matched.assignedSupervisorName || 'Sanjay'}.`,
      };
    }

    if (matched.status === 'picked_up' || matched.status === 'picked_by_supervisor') {
      return {
        canCollect: false,
        gateScanExists: true,
        alreadyCollected: true,
        gateRecord: matched,
        title: 'ALREADY CLOSED',
        message: `Parcel was already verified and closed by Supervisor.`,
      };
    }

    return {
      canCollect: true,
      gateScanExists: true,
      alreadyCollected: false,
      gateRecord: matched,
    };
  },

  recordStoreScan: (payload) => {
    const extracted = extractPoOrLotFromScan(payload.poOrLot);
    const q = extracted.trim().toUpperCase();
    const poVariant = q.startsWith('PO-') ? q : `PO-${q}`;
    const rawVariant = q.replace(/^PO-/, '');
    let updatedRecord: GateEntryRecord | null = null;

    set((state) => {
      const updated = state.gateRecords.map((r) => {
        const po = (r.poNumber || '').toUpperCase();
        const lot = (r.lotNumber || '').toUpperCase();
        const rgp = (r.rgpNumber || '').toUpperCase();
        if (
          (po && (po === q || po === poVariant || po.replace(/^PO-/, '') === rawVariant)) ||
          (lot && (lot === q || lot === poVariant)) ||
          (rgp && (rgp === q || rgp === `RGP-${q.replace(/^RGP-/, '')}`))
        ) {
          updatedRecord = {
            ...r,
            status: 'received_by_store',
            storeOperatorId: payload.storeOperatorId || 1,
            storeOperatorName: payload.storeOperatorName || 'Store Inward Desk',
            storeScannedAt: new Date().toISOString(),
            notes: payload.notes
              ? `${r.notes ? r.notes + ' | ' : ''}${payload.notes}`
              : r.notes,
          };
          return updatedRecord;
        }
        return r;
      });
      return { gateRecords: updated };
    });

    if (updatedRecord) {
      notificationsApi
        .createNotification({
          role: 'supervisor',
          title: 'Store Collected Parcel',
          message: `📦 Store has collected parcel ${(updatedRecord as GateEntryRecord).materialName} (${(updatedRecord as GateEntryRecord).poNumber || (updatedRecord as GateEntryRecord).lotNumber}). Ready for handover to Supervisor ${(updatedRecord as GateEntryRecord).assignedSupervisorName || 'Sanjay'}.`,
          lotNumber: (updatedRecord as GateEntryRecord).lotNumber,
        })
        .catch(() => {});
    }

    return updatedRecord;
  },

  addComplaint: (payload) => {
    const newComplaint: ComplaintItem = {
      id: `comp-${Date.now()}`,
      poNumber: payload.poNumber.trim().toUpperCase(),
      lotNumber: payload.lotNumber?.trim().toUpperCase(),
      reporterName: payload.reporterName,
      supervisorName: payload.supervisorName,
      issueCategory: payload.issueCategory,
      comment: payload.comment.trim(),
      status: 'open',
      createdAt: new Date().toISOString(),
    };

    set((state) => {
      const updatedGate = state.gateRecords.map((r) => {
        if ((r.poNumber || r.lotNumber || '').toUpperCase() === newComplaint.poNumber.toUpperCase()) {
          return { ...r, status: 'issue_flagged' as const };
        }
        return r;
      });

      return {
        complaints: [newComplaint, ...state.complaints],
        gateRecords: updatedGate,
      };
    });

    return newComplaint;
  },

  getComplaintsForPO: (poOrLot: string) => {
    const q = poOrLot.trim().toUpperCase();
    return get().complaints.filter(
      (c) => c.poNumber.toUpperCase() === q || (c.lotNumber && c.lotNumber.toUpperCase() === q)
    );
  },

  resolveComplaint: (complaintId: string) => {
    set((state) => ({
      complaints: state.complaints.map((c) =>
        c.id === complaintId ? { ...c, status: 'resolved' as const } : c
      ),
    }));
  },

  exportAllScansReport: async () => {
    const records = get().gateRecords;

    try {
      const html = generateScansReportHtml(records, {
        title: 'WAREHOUSE INWARD & PICKUP AUDIT REPORT',
        subtitle: 'Complete list of all incoming POs, quantities, gate entries, and supervisor verifications',
      });
      await downloadPdfReport(html, `Warehouse_Inward_Report_${Date.now()}`);
    } catch (err: any) {
      console.warn('[TrackingStore] PDF export fallback to CSV:', err.message);

      const headers = [
        'Document Type',
        'Identifier (PO / RGP)',
        'Material Name',
        'Quantity',
        'Supervisor',
        'Status',
        'Gate Scanned At',
        'Gate Officer',
        'Supervisor Scanned At',
        'Supervisor Name',
        'Notes',
      ];

      const rows = records.map((r) => {
        const idKey = r.rgpNumber || r.poNumber || r.lotNumber || '';
        return [
          r.docType || (r.rgpNumber ? 'RGP' : 'PO'),
          idKey,
          `"${(r.materialName || '').replace(/"/g, '""')}"`,
          `"${(r.quantity || '').replace(/"/g, '""')}"`,
          `"${(r.assignedSupervisorName || r.supervisorName || '').replace(/"/g, '""')}"`,
          r.status,
          r.gateScannedAt ? new Date(r.gateScannedAt).toLocaleString() : 'N/A',
          `"${(r.gateOperatorName || '').replace(/"/g, '""')}"`,
          r.supervisorScannedAt ? new Date(r.supervisorScannedAt).toLocaleString() : 'Pending',
          `"${(r.supervisorName || '').replace(/"/g, '""')}"`,
          `"${(r.notes || '').replace(/"/g, '""')}"`,
        ].join(',');
      });

      const csvText = [headers.join(','), ...rows].join('\n');

      try {
        await Share.share({
          title: 'MaterialScan - Live Inward Report',
          message: `MaterialScan - Production Inward Report\nTotal Records: ${records.length}\n\n${csvText}`,
        });
      } catch (shareErr: any) {
        Alert.alert('Export Failed', shareErr.message || 'Unable to share report');
      }
    }
  },
}));
