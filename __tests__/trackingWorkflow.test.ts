jest.mock('react-native', () => ({
  Share: { share: jest.fn().mockResolvedValue({ action: 'sharedAction' }) },
  Alert: { alert: jest.fn() },
  Platform: { OS: 'ios' },
}));

jest.mock('expo-print', () => ({
  printAsync: jest.fn().mockResolvedValue(undefined),
  printToFileAsync: jest.fn().mockResolvedValue({ uri: 'file:///tmp/test.pdf' }),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(false),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/api/endpoints', () => ({
  notificationsApi: {
    createNotification: jest.fn().mockResolvedValue({ ok: true }),
    getNotifications: jest.fn().mockResolvedValue({ items: [], unread: 0 }),
  },
}));

import { useTrackingStore } from '../src/store/trackingStore';

describe('Bill Tracking System - Gate & Supervisor Flowchart Logic', () => {
  beforeEach(() => {
    useTrackingStore.setState({ gateRecords: [], complaints: [] });
  });

  it('Flowchart Gate Logic: extracts PO number from scanned web QR URL (e.g. ?po=PO-11007)', () => {
    const store = useTrackingStore.getState();
    const qrUrl = 'http://192.168.1.177:5173/?action=gate&po=PO-11007&date=16%2F10%2F2026';
    const result = store.validateGateScan(qrUrl);

    expect(result.materialExists).toBe(true);
    expect(result.canScan).toBe(true);
  });

  it('Flowchart Gate Logic: rejects materials not recognized in system', () => {
    const store = useTrackingStore.getState();
    const result = store.validateGateScan('XYZ');

    expect(result.canScan).toBe(false);
    expect(result.materialExists).toBe(false);
    expect(result.title).toBe('Material Not Found');
  });

  it('Flowchart Gate Logic: detects already scanned gate materials & notifies supervisor', () => {
    const store = useTrackingStore.getState();
    store.recordGateScan({
      poNumber: 'PO-20251104-9975',
      lotNumber: 'PO-20251104-9975',
      materialName: 'Test PO',
      gateOperatorId: 3,
      gateOperatorName: 'Ramesh Security',
    });

    const result = store.validateGateScan('PO-20251104-9975');
    expect(result.canScan).toBe(false);
    expect(result.alreadyScanned).toBe(true);
    expect(result.title).toBe('ALREADY SCANNED');

    // Notify supervisor duplicate scan
    store.notifySupervisorDuplicateScan('PO-20251104-9975', 'Ramesh Security');
    const complaints = store.getComplaintsForPO('PO-20251104-9975');
    expect(complaints.length).toBeGreaterThan(0);
    expect(complaints[0].issueCategory).toContain('Duplicate Gate Scan');
  });

  it('Flowchart Gate Logic: registers new scan with clean document type and status with_gate_person', () => {
    const store = useTrackingStore.getState();
    const record = store.recordGateScan({
      poNumber: 'PO-8888',
      lotNumber: 'PO-8888',
      materialName: 'High Tension Springs',
      gateOperatorId: 3,
      gateOperatorName: 'Ramesh Security (Gate 1)',
      assignedSupervisorName: 'Sanjay',
    });

    expect(record.poNumber).toBe('PO-8888');
    expect(record.lotNumber).toBe('PO-8888');
    expect(record.docType).toBe('PO');
    expect(record.status).toBe('with_gate_person');
    expect(record.gateOperatorId).toBe(3);
    expect(record.gateScannedAt).toBeDefined();
  });

  it('Flowchart Supervisor Logic: blocks supervisor if gate scan does not exist', () => {
    const store = useTrackingStore.getState();
    const result = store.validateSupervisorScan('PO-9999-UNSCANNED');

    expect(result.canReceive).toBe(false);
    expect(result.gateScanExists).toBe(false);
    expect(result.title).toBe('NOT REGISTERED AT GATE');

    const legacyCheck = store.canSupervisorScan('PO-9999-UNSCANNED');
    expect(legacyCheck.allowed).toBe(false);
    expect(legacyCheck.reason).toContain('Gate entry scan is required first');
  });

  it('Flowchart Supervisor Logic: confirms receipt (received_by_supervisor) then pickup (picked_up)', () => {
    const store = useTrackingStore.getState();

    // 1. Gate registers PO-6666
    store.recordGateScan({
      poNumber: 'PO-6666',
      lotNumber: 'PO-6666',
      materialName: 'Hydraulic Seals',
      gateOperatorId: 3,
      gateOperatorName: 'Ramesh Security',
    });

    // 2. Supervisor validates scan
    const valid = store.validateSupervisorScan('PO-6666');
    expect(valid.canReceive).toBe(true);

    // 3. Confirm Material Receipt
    const received = store.recordSupervisorReceipt({
      poOrLot: 'PO-6666',
      supervisorId: 5,
      supervisorName: 'Amit Kumar (Warehouse A)',
    });
    expect(received?.status).toBe('received_by_supervisor');
    expect(received?.supervisorName).toBe('Amit Kumar (Warehouse A)');

    // 4. Confirm Pickup
    const picked = store.recordSupervisorPickup({
      poOrLot: 'PO-6666',
      supervisorName: 'Amit Kumar (Warehouse A)',
    });
    expect(picked?.status).toBe('picked_up');
    expect(picked?.pickupId).toBeDefined();

    // 5. Subsequent scan shows ALREADY RECEIVED
    const duplicateCheck = store.validateSupervisorScan('PO-6666');
    expect(duplicateCheck.canReceive).toBe(false);
    expect(duplicateCheck.alreadyReceived).toBe(true);
    expect(duplicateCheck.title).toBe('ALREADY RECEIVED');
  });

  it('records a complaint / query against a PO and displays in complaint box', () => {
    const store = useTrackingStore.getState();

    const complaint = store.addComplaint({
      poNumber: 'PO-7777',
      reporterName: 'Security Gate 2',
      supervisorName: 'Supervisor Singh',
      issueCategory: 'Supervisor Delay / No-show',
      comment: 'Material arrived 45m ago but supervisor has not arrived yet.',
    });

    expect(complaint.id).toBeDefined();
    expect(complaint.status).toBe('open');

    const related = store.getComplaintsForPO('PO-7777');
    expect(related.length).toBeGreaterThanOrEqual(1);
    expect(related[0].issueCategory).toBe('Supervisor Delay / No-show');
  });
});
