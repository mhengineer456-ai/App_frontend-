export type UserRole = 'admin' | 'supervisor' | 'store' | 'gate' | 'user';

export type ScanStatus = 'pending' | 'in_progress' | 'completed' | 'closed';

export type ScanStage =
  | 'GATE_INWARD'
  | 'GATE_OUT'
  | 'GATE_IN'
  | 'STORE_INWARD'
  | 'SUPERVISOR_PICKUP'
  | 'SUPERVISOR_INWARD';

export type DocType = 'PO' | 'RGP' | 'LOT';

export interface GateEntryRecord {
  id: string;
  docType?: DocType;
  poNumber?: string;
  lotNumber: string;
  rgpNumber?: string;
  materialName: string;
  quantity?: string;
  gateOperatorId: number;
  gateOperatorName: string;
  gateScannedAt: string;
  assignedSupervisorName: string;
  status:
    | 'with_gate_person'
    | 'with_store_person'
    | 'received_by_store'
    | 'received_by_supervisor'
    | 'picked_up'
    | 'arrived_at_gate'
    | 'picked_by_supervisor'
    | 'issue_flagged'
    | 'closed'
    | 'gate_out';
  scanStage?: ScanStage;
  storeOperatorId?: number;
  storeOperatorName?: string;
  storeScannedAt?: string;
  supervisorId?: number;
  supervisorName?: string;
  supervisorReceivedAt?: string;
  pickupId?: string;
  pickedUpAt?: string;
  supervisorScannedAt?: string;
  notes?: string;
}

export interface ComplaintItem {
  id: string;
  poNumber: string;
  lotNumber?: string;
  reporterName: string;
  supervisorName: string;
  issueCategory: string;
  comment: string;
  status: 'open' | 'in_review' | 'resolved';
  createdAt: string;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  baseRole?: UserRole;
  department?: string | null;
  isActive?: boolean;
  scanCount?: number;
  plainPassword?: string;
  createdAt?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface ScanItem {
  id: number;
  lotNumber: string;
  materialName: string;
  status: ScanStatus;
  scanStage?: ScanStage | null;
  note?: string | null;
  eventId?: string | null;
  deliveryStatus?: 'pending' | 'delivered' | 'acknowledged';
  deliveredAt?: string | null;
  acknowledgedAt?: string | null;
  acknowledgedByName?: string | null;
  createdAt: string;
  scannedById: number;
  scannedByName: string;
}

export interface CreateScanPayload {
  lotNumber: string;
  materialName?: string;
  status: ScanStatus | 'Closed';
  note?: string;
  scanStage?: ScanStage;
  docType?: DocType;
  subType?: string;
  supervisorName?: string;
  scannedByName?: string;
  inspectorName?: string;
}

export interface CreateScanResponse {
  scan: ScanItem;
  rescanned: boolean;
  duplicate?: boolean;
  stage?: ScanStage;
  closed?: boolean;
  message?: string;
  completedBy?: string;
  completedAt?: string;
}

export interface MyScansStats {
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
}

export interface MyScansResponse {
  items: ScanItem[];
  page: number;
  hasMore: boolean;
  stats: MyScansStats;
}

export interface AdminScansResponse {
  items: ScanItem[];
  page: number;
  hasMore: boolean;
}

export interface MaterialLookupResponse {
  exists: boolean;
  docType?: DocType;
  subType?: string;
  isZip?: boolean;
  isDoori?: boolean;
  lotNumber?: string;
  materialName?: string;
  status?: ScanStatus | string;
  poNumber?: string | null;
  rgpNumber?: string | null;
  vendor?: string;
  supplierName?: string;
  designName?: string;
  requestedBy?: string | null;
  purpose?: string;
  department?: string;
  vehicleNo?: string;
  date?: string | null;
  expectedReturnDate?: string | null;
  expectedQuantity?: number | null;
  expectedUnit?: string | null;
  items?: any[];
  currentStage?: 'GENERATED' | 'AT_GATE' | 'AT_STORE' | 'GATE_OUT' | 'GATE_IN' | 'PARTIAL_RECEIVED' | 'CLOSED';
  nextAllowedScan?: ScanStage | null;
  isFullyReceived?: boolean;
  isPartialReceived?: boolean;
  closedBy?: string | null;
  closedAt?: string | null;
  scanHistory?: any[];
  gateInwardScan?: any;
  storeScan?: any;
  gateOutScan?: any;
  gateInScan?: any;
  supervisorScan?: any;
  supervisor?: string | null;
  supervisorDetails?: any | null;
  isOldPo?: boolean;
  isOldRgp?: boolean;
}

export interface PoSearchMatch {
  poNumber: string;
  vendor: string;
  designName?: string;
  supervisor?: string;
  quantity?: number;
  unit?: string;
  status?: string;
  source: 'live' | 'old';
}

export interface RgpSearchMatch {
  rgpNumber: string;
  vendor: string;
  purpose?: string;
  department?: string;
  quantity?: number;
  unit?: string;
  status?: string;
  source: 'live' | 'old';
}

export interface POTrackingItem {
  id: string;
  docType: 'PO';
  subType?: 'ZIP' | 'DORI' | 'PO';
  poNumber: string;
  lotNumber: string;
  vendor: string;
  vendorName?: string;
  designName?: string;
  designCategory?: string;
  supervisor?: string;
  supervisorName?: string;
  date?: string;
  status: string;
  currentStage: 'GENERATED' | 'AT_GATE' | 'AT_STORE' | 'PARTIAL_RECEIVED' | 'CLOSED';
  totalStages: number;
  currentStep: number;
  progressPercent: number;
  totalQuantity: number;
  unit: string;
  itemsCount: number;
  gateInwardScan?: {
    officer: string;
    time: string;
    note?: string;
    status?: string;
    eventId?: string | null;
    deliveryStatus?: DeliveryReceiptStatus;
    deliveredAt?: string | null;
    acknowledgedAt?: string | null;
    acknowledgedByName?: string | null;
  } | null;
  storeScan?: {
    officer: string;
    time: string;
    note?: string;
    status?: string;
    eventId?: string | null;
    deliveryStatus?: DeliveryReceiptStatus;
    deliveredAt?: string | null;
    acknowledgedAt?: string | null;
    acknowledgedByName?: string | null;
  } | null;
  supervisorScan?: {
    officer: string;
    time: string;
    note?: string;
    status?: string;
    eventId?: string | null;
    deliveryStatus?: DeliveryReceiptStatus;
    deliveredAt?: string | null;
    acknowledgedAt?: string | null;
    acknowledgedByName?: string | null;
  } | null;
  historyCount: number;
}

export interface RGPTrackingItem {
  id: string;
  docType: 'RGP';
  rgpNumber: string;
  rgpNo?: string;
  lotNumber: string;
  vendor: string;
  purpose?: string;
  department?: string;
  vehicleNo?: string;
  date?: string;
  createdAt?: string;
  preparedBy?: string;
  entries?: any[];
  expectedReturnDate?: string;
  isOldRgp?: boolean;
  status: string;
  currentStage: 'GENERATED' | 'AT_GATE' | 'AT_STORE' | 'GATE_OUT' | 'GATE_IN' | 'PARTIAL_RECEIVED' | 'CLOSED';
  totalStages: number;
  currentStep: number;
  progressPercent: number;
  totalQuantity: number;
  unit: string;
  itemsCount: number;
  gateOutScan?: {
    officer: string;
    time: string;
    note?: string;
    status?: string;
    eventId?: string | null;
    deliveryStatus?: DeliveryReceiptStatus;
    deliveredAt?: string | null;
    acknowledgedAt?: string | null;
    acknowledgedByName?: string | null;
  } | null;
  gateInScan?: {
    officer: string;
    time: string;
    note?: string;
    status?: string;
    eventId?: string | null;
    deliveryStatus?: DeliveryReceiptStatus;
    deliveredAt?: string | null;
    acknowledgedAt?: string | null;
    acknowledgedByName?: string | null;
  } | null;
  storeScan?: {
    officer: string;
    time: string;
    note?: string;
    status?: string;
    eventId?: string | null;
    deliveryStatus?: DeliveryReceiptStatus;
    deliveredAt?: string | null;
    acknowledgedAt?: string | null;
    acknowledgedByName?: string | null;
  } | null;
  supervisorScan?: {
    officer: string;
    time: string;
    note?: string;
    status?: string;
    eventId?: string | null;
    deliveryStatus?: DeliveryReceiptStatus;
    deliveredAt?: string | null;
    acknowledgedAt?: string | null;
    acknowledgedByName?: string | null;
  } | null;
  historyCount: number;
}

export interface TrackingSummaryResponse {
  pos: POTrackingItem[];
  rgps: RGPTrackingItem[];
  totalPos: number;
  totalRgps: number;
  activePos: number;
  closedPos: number;
  activeRgps: number;
  closedRgps: number;
}

export interface MaterialHistoryItem {
  id: number;
  status: ScanStatus;
  note: string | null;
  createdAt: string;
  scannedByName: string;
  isRescan: boolean;
}

export interface MaterialDetailResponse {
  material: {
    id: number;
    lotNumber: string;
    materialName: string;
    status: ScanStatus;
    scanCount: number;
    lastScannedAt: string | null;
    lastScannedByName: string | null;
  };
  history: MaterialHistoryItem[];
}

export interface DashboardDayStat {
  day: string;
  count: number;
}

export interface TopScanner {
  id: number;
  name: string;
  count: number;
}

export interface RecentScan {
  id: number;
  lotNumber: string;
  status: ScanStatus;
  createdAt: string;
  scannedByName: string;
}

export interface DashboardSummaryResponse {
  totals: {
    total: number;
    completed: number;
    inProgress: number;
    pending: number;
  };
  stageTotals?: {
    gateScanned: number;
    storeScanned: number;
    supervisorScanned: number;
  };
  todayVsYesterday?: {
    todayTotal: number;
    yesterdayTotal: number;
    todayGate: number;
    todayStore: number;
    todaySupervisor: number;
    yesterdayGate: number;
    yesterdayStore: number;
    yesterdaySupervisor: number;
  };
  perDay: DashboardDayStat[];
  topScanners: TopScanner[];
  recent: RecentScan[];
}

export interface UsersResponse {
  items: User[];
}

export interface CreateUserPayload {
  name: string;
  email: string;
  password?: string;
  role: UserRole;
  department?: string | null;
  secretKey?: string;
}

export interface CreateUserResponse {
  ok: boolean;
  user: User & { tempPassword?: string };
  message?: string;
}

export interface UpdatePasswordResponse {
  ok: boolean;
  user: User;
  newPassword: string;
  message: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  lotNumber: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  unread: number;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
  };
}

export interface UserNotificationSettings {
  userId?: number;
  poAlertsEnabled: boolean;
  alarmSoundEnabled: boolean;
  alarmTone: 'alarm_siren' | 'industrial_beep' | 'chime_loud' | 'radar_alert' | string;
  alarmDurationSec: number;
  repeatAlarm: boolean;
  repeatIntervalSec: number;
}

export type DeliveryReceiptStatus = 'pending' | 'delivered' | 'acknowledged';

export interface RealtimeScanNotification {
  eventId: string;
  eventType: 'MATERIAL_RECEIVED_AT_GATE' | 'STORE_SCANNED' | 'SUPERVISOR_CLOSED' | 'SUPERVISOR_PARTIAL' | 'PO_ALARM' | string;
  billNumber: string;
  poNumber?: string;
  supplierName: string;
  vendorName?: string;
  amount?: string;
  receivedTime?: string;
  materialDetails: string;
  scannerName: string;
  scanTime: string;
  billId?: number | string;
  source: 'Gate' | 'Store' | 'Supervisor' | 'PO Generator' | string;
  title: string;
  message: string;
  status: DeliveryReceiptStatus | 'active' | 'stopped' | 'opened';
  timestamp: string;
  gateOfficerName?: string;
  isMissed?: boolean;
  isEmergencyAlarm?: boolean;
}

export interface NotificationStatusChange {
  eventId?: string;
  lotNumber?: string;
  queueId?: number;
  status: DeliveryReceiptStatus;
  deliveredAt?: string;
  deliveredTo?: string;
  deliveredToRole?: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  acknowledgedById?: number;
  acknowledgedByRole?: string;
}

export interface ComponentLotItem {
  id: number;
  srNo: number;
  lotNo: string;
  version: string;
  poNo: string;
  garmentType: string;
  style: string;
  pieces: number;
  cost: number;
  costFormatted: string;
  issueDate: string;
  supervisor: string;
  zipPlacements: string;
  gateEntry: {
    status: 'done' | 'pending';
    label: string;
    person: string;
    date: string;
  };
  materialReceived: {
    status: 'received' | 'pending';
    label: string;
    by: string;
    date: string;
  };
  supplier: {
    status: 'entered' | 'pending';
    label: string;
    name: string;
    date: string;
  };
  aging: {
    days: number;
    isCompleted: boolean;
    text: string;
  };
  status: 'Completed' | 'Pending';
}

export interface ComponentLotsResponse {
  items: ComponentLotItem[];
  total: number;
  page: number;
  limit: number;
}
