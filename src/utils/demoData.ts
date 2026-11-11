import { ScanStatus } from '../api/types';

export interface PODemoItem {
  poNumber: string;
  supplier: string;
  orderDate: string;
  orderTime: string;
  expectedDate: string;
  expectedTime: string;
  leadTimeMs: number;
  leadTimeHuman: string;
  supervisor: string;
  totalAmount: number;
  status: 'Received' | 'Draft' | 'At Gate' | 'In Progress';
  gateInAt: string;
  receivedAt: string;
  createdAt: string;
  updatedAt: string;
  requisitionRaisedBy: string;
  authorizedBy: string;
  // Compatibility properties for scan sheets
  lotNumber: string;
  materialName: string;
  category: string;
  quantity: string;
  scanStatus: ScanStatus;
}

export type DemoMaterial = PODemoItem;

export const PO_HEADERS = [
  'PO #',
  'Supplier',
  'Order Date',
  'Order Time',
  'Expected Date',
  'Expected Time',
  'Lead Time (ms)',
  'Lead Time (human)',
  'Supervisor',
  'Total Amount',
  'Status',
  'Gate In At',
  'Received At',
  'Created At',
  'Updated At',
  'REQUISITION RAISED BY',
  'AUTHORIZED BY',
] as const;

// Production mode: No hardcoded demo materials. All data is fetched live from Railway database.
export const DEMO_MATERIALS: PODemoItem[] = [];

export const SUPERVISOR_DETAILS_MAP: Record<string, string> = {
  '11028': 'Sanjay',
  '11030': 'Sanjay',
  '11033': 'Rohit',
  '11034': 'Rohit',
  '11035': 'Sanjay',
  '11036': 'Monu',
  '11037': 'Monu',
  '11038': 'Sonu',
  '11039': 'Sonu',
  '11040': 'Sonu',
  '11042': 'Sanjay',
  '11043': 'Rohit',
  '11047': 'Sonu',
  '11048': 'Sonu',
  '11049': 'Monu',
  '11051': 'Sonu',
  '11052': 'Sanjay',
  '11055': 'Rohit',
  '11058': 'Sanjay',
  '11059': 'Sanjay',
  '11001': 'Sanjay',
  '11002': 'Rohit',
  '11015': 'Sonu',
  '61001': 'Sanjay',
  '61002': 'KUNDAN',
  '61003': 'Sanjay',
  '61004': 'Sanjay',
  '61005': 'Rohit',
  '62001': 'Sanjay',
  '62002': 'Rohit',
  '62003': 'Monu',
  '64001': 'Rohit',
  '64002': 'Sonu',
  '64003': 'Sanjay',
  '64004': 'Monu',
  '73001': 'Vinay',
  '73002': 'SANJAY',
  '73003': 'KUNDAN',
  '73004': 'VINAY',
  '73005': 'SAHIB',
  '73006': 'VINAY',
  '73007': 'Sanjay',
};

/**
 * Returns undefined in production mode so lookup comes directly from Railway database.
 */
export function findDemoMaterial(_query: string): PODemoItem | undefined {
  return undefined;
}
