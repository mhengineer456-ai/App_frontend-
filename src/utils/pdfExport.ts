import { Alert, Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { GateEntryRecord, ComplaintItem } from '../api/types';

export interface ExportReportOptions {
  title?: string;
  subtitle?: string;
  generatedBy?: string;
  userRole?: string;
}

// ---------------------------------------------------------------------------
// HTML Styling Template
// ---------------------------------------------------------------------------

const BASE_CSS = `
  @page {
    size: A4 landscape;
    margin: 12mm 10mm 12mm 10mm;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    color: #1E293B;
    background: #FFFFFF;
    margin: 0;
    padding: 0;
    font-size: 11px;
    line-height: 1.4;
  }
  .report-container {
    padding: 8px 12px;
  }
  /* Header */
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #2563EB;
    padding-bottom: 12px;
    margin-bottom: 16px;
  }
  .brand-title {
    font-size: 20px;
    font-weight: 800;
    color: #1E3A8A;
    letter-spacing: -0.5px;
    margin: 0 0 4px 0;
    text-transform: uppercase;
  }
  .report-title {
    font-size: 14px;
    font-weight: 700;
    color: #2563EB;
    margin: 0 0 4px 0;
  }
  .report-sub {
    font-size: 10px;
    color: #64748B;
    margin: 0;
  }
  .meta-box {
    text-align: right;
    font-size: 10px;
    color: #475569;
    line-height: 1.6;
  }
  .meta-box strong {
    color: #0F172A;
  }

  /* KPI Summary */
  .kpi-row {
    display: flex;
    gap: 12px;
    margin-bottom: 16px;
  }
  .kpi-card {
    flex: 1;
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 8px;
    padding: 10px 14px;
  }
  .kpi-card.blue { border-left: 4px solid #2563EB; }
  .kpi-card.green { border-left: 4px solid #10B981; }
  .kpi-card.amber { border-left: 4px solid #F59E0B; }
  .kpi-card.red { border-left: 4px solid #EF4444; }

  .kpi-num {
    font-size: 18px;
    font-weight: 800;
    color: #0F172A;
    margin: 0;
  }
  .kpi-label {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    color: #64748B;
    margin-top: 2px;
    letter-spacing: 0.5px;
  }

  /* Data Table */
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10px;
    margin-top: 8px;
  }
  th {
    background: #1E293B;
    color: #FFFFFF;
    font-weight: 700;
    text-align: left;
    padding: 8px 10px;
    text-transform: uppercase;
    font-size: 9px;
    letter-spacing: 0.4px;
    border: 1px solid #0F172A;
  }
  td {
    padding: 7px 10px;
    border: 1px solid #E2E8F0;
    vertical-align: top;
  }
  tr:nth-child(even) td {
    background: #F8FAFC;
  }
  tr {
    page-break-inside: avoid;
  }

  /* Badges */
  .badge {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 4px;
    font-size: 8.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.3px;
    white-space: nowrap;
  }
  .badge-po { background: #DBEAFE; color: #1E40AF; }
  .badge-rgp { background: #FEF3C7; color: #92400E; }

  .badge-green { background: #DCFCE7; color: #166534; }
  .badge-blue { background: #EFF6FF; color: #1D4ED8; }
  .badge-amber { background: #FEF3C7; color: #B45309; }
  .badge-red { background: #FEE2E2; color: #B91C1C; }
  .badge-gray { background: #F1F5F9; color: #475569; }

  /* Footer */
  .footer {
    margin-top: 20px;
    border-top: 1px solid #CBD5E1;
    padding-top: 8px;
    display: flex;
    justify-content: space-between;
    font-size: 9px;
    color: #94A3B8;
  }
`;

function getStatusBadgeClass(status?: string): { label: string; cls: string } {
  switch (status) {
    case 'picked_up':
    case 'picked_by_supervisor':
    case 'closed':
    case 'resolved':
      return { label: 'Verified in Warehouse', cls: 'badge-green' };
    case 'received_by_supervisor':
      return { label: 'Received by Supervisor', cls: 'badge-blue' };
    case 'received_by_store':
    case 'with_store_person':
      return { label: 'In Store', cls: 'badge-blue' };
    case 'with_gate_person':
    case 'arrived_at_gate':
      return { label: 'Pending at Gate', cls: 'badge-amber' };
    case 'open':
    case 'issue_flagged':
      return { label: 'Issue Flagged', cls: 'badge-red' };
    case 'in_review':
      return { label: 'In Review', cls: 'badge-amber' };
    case 'gate_out':
      return { label: 'Gate Out', cls: 'badge-gray' };
    default:
      return { label: status || 'Pending', cls: 'badge-gray' };
  }
}

// ---------------------------------------------------------------------------
// 1. PO & Scans Report HTML Generator
// ---------------------------------------------------------------------------

export function generateScansReportHtml(
  records: (GateEntryRecord & { supplier?: string })[],
  options?: ExportReportOptions
): string {
  const now = new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const title = options?.title || 'WAREHOUSE INWARD & PICKUP AUDIT REPORT';
  const subtitle =
    options?.subtitle ||
    'Comprehensive record of incoming purchase orders, gate entries, and supervisor verifications';
  const user = options?.generatedBy || 'Supervisor / Staff';

  // Compute metrics
  const totalCount = records.length;
  const verifiedCount = records.filter(
    (r) =>
      r.status === 'picked_up' ||
      r.status === 'picked_by_supervisor' ||
      r.status === 'closed'
  ).length;
  const pendingCount = records.filter(
    (r) =>
      r.status === 'with_gate_person' ||
      r.status === 'arrived_at_gate' ||
      r.status === 'gate_out'
  ).length;
  const inStoreCount = records.filter(
    (r) =>
      r.status === 'received_by_store' ||
      r.status === 'with_store_person' ||
      r.status === 'received_by_supervisor'
  ).length;

  const rowsHtml = records
    .map((r, index) => {
      const idKey = r.rgpNumber || r.poNumber || r.lotNumber || '-';
      const docType = r.docType || (r.rgpNumber ? 'RGP' : 'PO');
      const badgeType = docType === 'RGP' ? 'badge-rgp' : 'badge-po';
      const statusBadge = getStatusBadgeClass(r.status);
      const gateTime = r.gateScannedAt
        ? new Date(r.gateScannedAt).toLocaleString('en-IN', {
            dateStyle: 'short',
            timeStyle: 'short',
          })
        : '-';
      const supTime = r.supervisorScannedAt || r.supervisorReceivedAt
        ? new Date(r.supervisorScannedAt || r.supervisorReceivedAt!).toLocaleString('en-IN', {
            dateStyle: 'short',
            timeStyle: 'short',
          })
        : 'Pending';

      return `
      <tr>
        <td style="text-align: center; color: #64748B;">${index + 1}</td>
        <td>
          <span class="badge ${badgeType}">${docType}</span>
          <strong style="margin-left: 4px; font-size: 10.5px;">${idKey}</strong>
        </td>
        <td><strong>${r.materialName || '-'}</strong></td>
        <td>${r.supplier || '-'}</td>
        <td style="font-weight: 700;">${r.quantity || '1 PCS'}</td>
        <td>${r.assignedSupervisorName || r.supervisorName || '-'}</td>
        <td>
          <div>${gateTime}</div>
          <small style="color: #64748B;">${r.gateOperatorName || 'Gate Officer'}</small>
        </td>
        <td>
          <div>${supTime}</div>
          <small style="color: #64748B;">${r.supervisorName || '-'}</small>
        </td>
        <td><span class="badge ${statusBadge.cls}">${statusBadge.label}</span></td>
        <td style="color: #475569; max-width: 140px;">${r.notes || '-'}</td>
      </tr>
    `;
    })
    .join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${title}</title>
        <style>${BASE_CSS}</style>
      </head>
      <body>
        <div class="report-container">
          <!-- Header -->
          <div class="header">
            <div>
              <div class="brand-title">MaterialScan Enterprise</div>
              <div class="report-title">${title}</div>
              <div class="report-sub">${subtitle}</div>
            </div>
            <div class="meta-box">
              <div><strong>Generated:</strong> ${now}</div>
              <div><strong>Generated By:</strong> ${user}</div>
              <div><strong>Total Records:</strong> ${totalCount}</div>
            </div>
          </div>

          <!-- KPI Summary -->
          <div class="kpi-row">
            <div class="kpi-card blue">
              <div class="kpi-num">${totalCount}</div>
              <div class="kpi-label">Total Inward Orders</div>
            </div>
            <div class="kpi-card green">
              <div class="kpi-num">${verifiedCount}</div>
              <div class="kpi-label">Verified in Warehouse</div>
            </div>
            <div class="kpi-card amber">
              <div class="kpi-num">${pendingCount}</div>
              <div class="kpi-label">Pending at Gate</div>
            </div>
            <div class="kpi-card blue">
              <div class="kpi-num">${inStoreCount}</div>
              <div class="kpi-label">In Store / Transit</div>
            </div>
          </div>

          <!-- Table -->
          <table>
            <thead>
              <tr>
                <th style="width: 25px; text-align: center;">#</th>
                <th style="width: 100px;">Doc / ID</th>
                <th>Material Details</th>
                <th>Vendor / Supplier</th>
                <th style="width: 65px;">Quantity</th>
                <th>Supervisor</th>
                <th style="width: 105px;">Gate Entry</th>
                <th style="width: 105px;">Supervisor Receipt</th>
                <th style="width: 110px;">Status</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="10" style="text-align: center; padding: 20px; color: #94A3B8;">No inward records found.</td></tr>'}
            </tbody>
          </table>

          <!-- Footer -->
          <div class="footer">
            <div>MaterialScan Mobile System • Confidential & Proprietary Warehouse Audit Record</div>
            <div>Generated automatically • Check all items against physical delivery</div>
          </div>
        </div>
      </body>
    </html>
  `;
}

// ---------------------------------------------------------------------------
// 2. Complaints & Queries Report HTML Generator
// ---------------------------------------------------------------------------

export function generateComplaintsReportHtml(
  complaints: ComplaintItem[],
  options?: ExportReportOptions
): string {
  const now = new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const title = options?.title || 'QUERIES & COMPLAINT BOX AUDIT LOG';
  const subtitle =
    options?.subtitle ||
    'Official log of material delays, quantity mismatches, and supervisor disputes';
  const user = options?.generatedBy || 'Supervisor / Staff';

  const total = complaints.length;
  const openCount = complaints.filter((c) => c.status === 'open').length;
  const inReviewCount = complaints.filter((c) => c.status === 'in_review').length;
  const resolvedCount = complaints.filter((c) => c.status === 'resolved').length;

  const rowsHtml = complaints
    .map((c, index) => {
      const statusBadge = getStatusBadgeClass(c.status);
      const createdDate = c.createdAt
        ? new Date(c.createdAt).toLocaleString('en-IN', {
            dateStyle: 'short',
            timeStyle: 'short',
          })
        : '-';

      return `
      <tr>
        <td style="text-align: center; color: #64748B;">${index + 1}</td>
        <td><strong style="color: #2563EB;">${c.id}</strong></td>
        <td><strong>${c.poNumber || c.lotNumber || '-'}</strong></td>
        <td><span class="badge badge-amber">${c.issueCategory || 'General'}</span></td>
        <td>${c.reporterName || 'Staff'}</td>
        <td>${c.supervisorName || '-'}</td>
        <td>${createdDate}</td>
        <td><span class="badge ${statusBadge.cls}">${statusBadge.label}</span></td>
        <td style="color: #1E293B;">${c.comment || '-'}</td>
      </tr>
    `;
    })
    .join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${title}</title>
        <style>${BASE_CSS}</style>
      </head>
      <body>
        <div class="report-container">
          <!-- Header -->
          <div class="header">
            <div>
              <div class="brand-title">MaterialScan Enterprise</div>
              <div class="report-title">${title}</div>
              <div class="report-sub">${subtitle}</div>
            </div>
            <div class="meta-box">
              <div><strong>Generated:</strong> ${now}</div>
              <div><strong>Generated By:</strong> ${user}</div>
              <div><strong>Total Queries:</strong> ${total}</div>
            </div>
          </div>

          <!-- KPI Summary -->
          <div class="kpi-row">
            <div class="kpi-card blue">
              <div class="kpi-num">${total}</div>
              <div class="kpi-label">Total Queries</div>
            </div>
            <div class="kpi-card red">
              <div class="kpi-num">${openCount}</div>
              <div class="kpi-label">Open Issues</div>
            </div>
            <div class="kpi-card amber">
              <div class="kpi-num">${inReviewCount}</div>
              <div class="kpi-label">In Review</div>
            </div>
            <div class="kpi-card green">
              <div class="kpi-num">${resolvedCount}</div>
              <div class="kpi-label">Resolved Issues</div>
            </div>
          </div>

          <!-- Table -->
          <table>
            <thead>
              <tr>
                <th style="width: 25px; text-align: center;">#</th>
                <th style="width: 85px;">Query ID</th>
                <th style="width: 90px;">PO / Lot #</th>
                <th style="width: 100px;">Category</th>
                <th style="width: 100px;">Reported By</th>
                <th style="width: 95px;">Supervisor</th>
                <th style="width: 95px;">Reported At</th>
                <th style="width: 90px;">Status</th>
                <th>Comments / Description</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="9" style="text-align: center; padding: 20px; color: #94A3B8;">No complaints or queries logged.</td></tr>'}
            </tbody>
          </table>

          <!-- Footer -->
          <div class="footer">
            <div>MaterialScan Query Tracking System • Quality & Verification Audit</div>
            <div>Generated automatically • Official record for production disputes</div>
          </div>
        </div>
      </body>
    </html>
  `;
}

// ---------------------------------------------------------------------------
// PDF Download & Share Execution
// ---------------------------------------------------------------------------

/**
 * Generates and downloads/shares a formatted PDF document.
 * - On Native (Android / iOS): Converts HTML to .pdf file and opens system share / save sheet
 * - On Web: Triggers system print & save as PDF dialog
 */
export async function downloadPdfReport(
  htmlContent: string,
  fileName = 'MaterialScan_Report'
): Promise<void> {
  try {
    // 1. Web Execution
    if (Platform.OS === 'web') {
      try {
        await Print.printAsync({ html: htmlContent });
        return;
      } catch {
        // Fallback: Open printable window
        const win = window.open('', '_blank');
        if (win) {
          win.document.write(htmlContent);
          win.document.close();
          win.focus();
          win.print();
        }
        return;
      }
    }

    // 2. Native Execution (Android & iOS)
    const { uri } = await Print.printToFileAsync({
      html: htmlContent,
      base64: false,
    });

    const isAvailable = await Sharing.isAvailableAsync();
    if (isAvailable) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Download / Save ${fileName}.pdf`,
        UTI: 'com.adobe.pdf',
      });
    } else {
      Alert.alert(
        'PDF Generated',
        `PDF saved at: ${uri}\nYou can view it in your file manager.`
      );
    }
  } catch (err: any) {
    console.error('[PDFExport] Error generating PDF:', err);
    Alert.alert(
      'Export Failed',
      err.message || 'Unable to generate PDF document. Please try again.'
    );
  }
}
