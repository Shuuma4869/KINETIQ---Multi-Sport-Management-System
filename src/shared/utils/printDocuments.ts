import { formatVnd } from '../../domains/shared/time';
import { SystemGovernanceConfig } from '../../domains/shared/types';

export const KINETIQ_COMPANY_INFO = {
  legalName: 'CÔNG TY TNHH THỂ THAO & SỨC KHỎE KINETIQ VIỆT NAM',
  branchName: 'KINETIQ FLAGSHIP — QUẬN 1',
  address: '88 Nguyễn Đình Chiểu, Phường Đa Kao, Quận 1, TP. Hồ Chí Minh',
  taxCode: '0318945612',
  hotline: '028 3822 8899',
  bankAccount: 'MB Bank · 8888 6868 9999 · CT TNHH THE THAO KINETIQ',
};

const VI_DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const VI_SCALES = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

function readThreeDigitsVi(num: number, isHighestGroup: boolean): string {
  const hundreds = Math.floor(num / 100);
  const tens = Math.floor((num % 100) / 10);
  const ones = num % 10;
  const parts: string[] = [];

  if (hundreds > 0 || !isHighestGroup) {
    parts.push(`${VI_DIGITS[hundreds]} trăm`);
  }

  if (tens > 1) {
    parts.push(`${VI_DIGITS[tens]} mươi`);
    if (ones === 1) parts.push('mốt');
    else if (ones === 4) parts.push('tư');
    else if (ones === 5) parts.push('lăm');
    else if (ones > 0) parts.push(VI_DIGITS[ones]);
  } else if (tens === 1) {
    parts.push('mười');
    if (ones === 5) parts.push('lăm');
    else if (ones > 0) parts.push(VI_DIGITS[ones]);
  } else if (ones > 0) {
    if (hundreds > 0 || !isHighestGroup) {
      parts.push('lẻ');
    }
    parts.push(VI_DIGITS[ones]);
  }

  return parts.join(' ');
}

/**
 * Converts a VND integer amount into official Vietnamese accounting text (TT200).
 * Example: 1799000 -> "Một triệu bảy trăm chín mươi chín nghìn đồng chẵn./."
 */
export function numberToVietnameseWords(amountVnd: number): string {
  const rounded = Math.round(amountVnd);
  if (!Number.isFinite(rounded) || rounded === 0) {
    return 'Không đồng./.';
  }
  const isNegative = rounded < 0;
  let remaining = Math.abs(rounded);
  const groups: number[] = [];
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const val = groups[i];
    if (val === 0) continue;
    const isHighest = i === groups.length - 1;
    const chunk = readThreeDigitsVi(val, isHighest);
    const scale = VI_SCALES[i] ?? '';
    words.push(scale ? `${chunk} ${scale}` : chunk);
  }

  const prefix = isNegative ? 'Âm ' : '';
  const body = words.join(' ').trim();
  const sentence = `${prefix}${body} đồng chẵn./.`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Downloads UTF-8 with BOM CSV so Vietnamese diacritics open cleanly in Microsoft Excel.
 */
export function downloadCsvUtf8(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): void {
  const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openPrintableHtmlDocument(
  title: string,
  bodyHtml: string,
  governanceConfig?: SystemGovernanceConfig,
): void {
  const legalName = governanceConfig?.legalEntityName || KINETIQ_COMPANY_INFO.legalName;
  const address = governanceConfig?.legalAddressVi || KINETIQ_COMPANY_INFO.address;
  const taxCode = governanceConfig?.taxCode || KINETIQ_COMPANY_INFO.taxCode;
  const fullHtml = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #17181C; margin: 0; padding: 24px; background: #fff; font-size: 13px; line-height: 1.5; }
  .sheet { max-width: 780px; margin: 0 auto; border: 1px solid #D8DBE2; border-radius: 10px; padding: 28px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #17181C; padding-bottom: 14px; margin-bottom: 18px; gap: 16px; }
  .brand { font-weight: 800; font-size: 18px; letter-spacing: 0.04em; }
  .muted { color: #565B64; font-size: 11.5px; }
  .title { text-align: center; margin: 16px 0 6px; font-size: 20px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; }
  .subtitle { text-align: center; font-size: 12px; color: #565B64; margin-bottom: 18px; }
  .badge { display: inline-block; background: #FFF7D6; border: 1px solid #F5B700; color: #17181C; font-weight: 700; font-size: 11px; padding: 2px 8px; border-radius: 4px; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12px; }
  th, td { border: 1px solid #E2E4E8; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #F7F8FA; font-weight: 700; }
  .right { text-align: right; font-variant-numeric: tabular-nums; }
  .kv { width: 100%; margin: 10px 0; }
  .kv td { border: none; border-bottom: 1px dashed #E2E4E8; padding: 6px 4px; }
  .kv td:first-child { color: #565B64; width: 38%; }
  .kv td:last-child { font-weight: 600; }
  .sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 32px; text-align: center; font-size: 12px; }
  .sig-box { min-height: 82px; }
  .notice { margin-top: 18px; padding: 10px 12px; background: #F7F8FA; border-radius: 6px; font-size: 11px; color: #565B64; border: 1px solid #E9EAEE; }
  .print-btn { display: inline-block; margin-bottom: 16px; padding: 8px 14px; background: #17181C; color: #FFD43B; font-weight: 700; border: none; border-radius: 6px; cursor: pointer; }
  @media print { .print-btn { display: none; } body { padding: 0; } .sheet { border: none; padding: 0; } }
</style>
</head>
<body>
  <div style="text-align:right; max-width:780px; margin:0 auto;">
    <button class="print-btn" onclick="window.print()">In chứng từ / Lưu PDF</button>
  </div>
  <div class="sheet">
    <div class="head">
      <div style="display:flex; align-items:flex-start; gap:12px;">
        <svg width="36" height="36" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="flex-shrink:0; margin-top:2px;">
          <rect width="36" height="36" rx="9" fill="#17181C"/>
          <path d="M11 9.5H15.2V16.8L22.2 9.5H27.2L19.6 17.6L27.8 26.5H22.4L16.3 19.6L15.2 20.8V26.5H11V9.5Z" fill="#FFD43B"/>
        </svg>
        <div>
          <div class="brand">KINETIQ · ${escapeHtml(KINETIQ_COMPANY_INFO.branchName)}</div>
          <div class="muted">${escapeHtml(legalName)}</div>
          <div class="muted">${escapeHtml(address)}</div>
          <div class="muted">MST: <strong>${escapeHtml(taxCode)}</strong> · Hotline: ${KINETIQ_COMPANY_INFO.hotline}</div>
        </div>
      </div>
      <div style="text-align:right;">
        <span class="badge">BẢN GỐC · CHỨNG TỪ ĐIỆN TỬ</span>
      </div>
    </div>
    ${bodyHtml}
    <div class="notice">
      Chứng từ điện tử được phát hành, định danh và lưu vết đối soát bởi Hệ thống Quản trị KINETIQ Flagship — Quận 1.
    </div>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=900,height=780');
  if (win) {
    win.document.open();
    win.document.write(fullHtml);
    win.document.close();
    return;
  }
  // Safe fallback if popup blocker prevents window.open
  const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[^\w\d-]+/g, '-').toLowerCase()}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildCashReceiptHtml(params: {
  voucherNo: string;
  issuedAt: string;
  payerName: string;
  memberCode: string;
  reason: string;
  methodLabel: string;
  amountVnd: number;
  cashierName: string;
}): string {
  return `
    <div class="muted" style="text-align:right;">Mẫu số 01-TT (Thông tư 200/2014/TT-BTC)</div>
    <div class="title">PHIẾU THU</div>
    <div class="subtitle">Số chứng từ: <strong>${escapeHtml(params.voucherNo)}</strong> · Ngày lập: ${escapeHtml(params.issuedAt)}</div>
    <table class="kv">
      <tr><td>Họ và tên người nộp tiền</td><td>${escapeHtml(params.payerName)} (${escapeHtml(params.memberCode)})</td></tr>
      <tr><td>Lý do thu</td><td>${escapeHtml(params.reason)}</td></tr>
      <tr><td>Hình thức thanh toán</td><td>${escapeHtml(params.methodLabel)}</td></tr>
      <tr><td>Số tiền thực thu</td><td style="font-size:15px;">${escapeHtml(formatVnd(params.amountVnd, 'vi'))}</td></tr>
      <tr><td>Viết bằng chữ</td><td style="font-style:italic;">${escapeHtml(numberToVietnameseWords(params.amountVnd))}</td></tr>
    </table>
    <div class="sigs">
      <div><div class="sig-box"><strong>Người nộp tiền</strong><br/><span class="muted">(Ký, ghi rõ họ tên)</span></div><div>${escapeHtml(params.payerName)}</div></div>
      <div><div class="sig-box"><strong>Thủ quỹ / Thu ngân</strong><br/><span class="muted">(Ký, ghi rõ họ tên)</span></div><div>${escapeHtml(params.cashierName)}</div></div>
      <div><div class="sig-box"><strong>Kế toán trưởng</strong><br/><span class="muted">(Ký, đóng dấu)</span></div><div>Phòng Tài chính</div></div>
    </div>`;
}

export function buildRefundVoucherHtml(params: {
  voucherNo: string;
  issuedAt: string;
  recipientName: string;
  memberCode: string;
  invoiceNumber: string;
  reason: string;
  amountVnd: number;
  approverName: string;
}): string {
  return `
    <div class="muted" style="text-align:right;">Mẫu số 02-TT (Thông tư 200/2014/TT-BTC)</div>
    <div class="title">PHIẾU CHI HOÀN TIỀN</div>
    <div class="subtitle">Số phiếu: <strong>${escapeHtml(params.voucherNo)}</strong> · Ngày lập: ${escapeHtml(params.issuedAt)}</div>
    <table class="kv">
      <tr><td>Người nhận tiền</td><td>${escapeHtml(params.recipientName)} (${escapeHtml(params.memberCode)})</td></tr>
      <tr><td>Chứng từ gốc liên quan</td><td>Hóa đơn ${escapeHtml(params.invoiceNumber)}</td></tr>
      <tr><td>Lý do hoàn tiền</td><td>${escapeHtml(params.reason)}</td></tr>
      <tr><td>Số tiền chi hoàn</td><td style="font-size:15px; color:#B42318;">${escapeHtml(formatVnd(params.amountVnd, 'vi'))}</td></tr>
      <tr><td>Viết bằng chữ</td><td style="font-style:italic;">${escapeHtml(numberToVietnameseWords(params.amountVnd))}</td></tr>
      <tr><td>Người phê duyệt</td><td>${escapeHtml(params.approverName)}</td></tr>
    </table>
    <div class="sigs">
      <div><div class="sig-box"><strong>Người nhận tiền</strong></div><div>${escapeHtml(params.recipientName)}</div></div>
      <div><div class="sig-box"><strong>Kế toán lập phiếu</strong></div><div>Phòng Kế toán</div></div>
      <div><div class="sig-box"><strong>Người phê duyệt</strong></div><div>${escapeHtml(params.approverName)}</div></div>
    </div>`;
}

export function buildVatInvoiceHtml(params: {
  serial: string;
  invoiceNo: string;
  issuedAt: string;
  buyerCompany: string;
  taxCode: string;
  buyerAddress: string;
  buyerEmail: string;
  description: string;
  preTaxAmountVnd: number;
  vatRatePercent: number;
  vatAmountVnd: number;
  totalAmountVnd: number;
}): string {
  return `
    <div class="title">HÓA ĐƠN GIÁ TRỊ GIA TĂNG</div>
    <div class="subtitle">Ký hiệu: <strong>${escapeHtml(params.serial)}</strong> · Số: <strong>${escapeHtml(params.invoiceNo)}</strong> · Ngày: ${escapeHtml(params.issuedAt)}</div>
    <table class="kv">
      <tr><td>Đơn vị mua hàng</td><td>${escapeHtml(params.buyerCompany)}</td></tr>
      <tr><td>Mã số thuế</td><td>${escapeHtml(params.taxCode)}</td></tr>
      <tr><td>Địa chỉ</td><td>${escapeHtml(params.buyerAddress)}</td></tr>
      <tr><td>Email nhận hóa đơn</td><td>${escapeHtml(params.buyerEmail)}</td></tr>
    </table>
    <table>
      <thead><tr><th>STT</th><th>Tên hàng hóa, dịch vụ</th><th class="right">Tiền trước thuế</th><th class="right">Thuế suất</th><th class="right">Tiền thuế GTGT</th><th class="right">Tổng thanh toán</th></tr></thead>
      <tbody>
        <tr>
          <td>1</td>
          <td>${escapeHtml(params.description)}</td>
          <td class="right">${escapeHtml(formatVnd(params.preTaxAmountVnd, 'vi'))}</td>
          <td class="right">${params.vatRatePercent}%</td>
          <td class="right">${escapeHtml(formatVnd(params.vatAmountVnd, 'vi'))}</td>
          <td class="right"><strong>${escapeHtml(formatVnd(params.totalAmountVnd, 'vi'))}</strong></td>
        </tr>
      </tbody>
    </table>
    <p style="font-size:12px; margin-top:8px;"><strong>Số tiền viết bằng chữ:</strong> <em>${escapeHtml(numberToVietnameseWords(params.totalAmountVnd))}</em></p>
    <div class="sigs">
      <div><div class="sig-box"><strong>Người mua hàng</strong></div><div>${escapeHtml(params.buyerCompany)}</div></div>
      <div><div class="sig-box"><strong>Người lập hóa đơn</strong></div><div>Kế toán KINETIQ</div></div>
      <div><div class="sig-box"><strong>Đơn vị bán hàng</strong></div><div>KINETIQ Việt Nam</div></div>
    </div>`;
}

export function buildMemberContractHtml(params: {
  contractCode: string;
  memberName: string;
  memberCode: string;
  phone: string;
  email: string;
  address: string;
  idCardLast4?: string;
  planName: string;
  period: string;
  pricePaidVnd: number;
  parqCompleted: boolean;
  medicalNotes?: string;
}): string {
  return `
    <div class="title">HỢP ĐỒNG CUNG CẤP DỊCH VỤ HỘI VIÊN</div>
    <div class="subtitle">Số hợp đồng: <strong>${escapeHtml(params.contractCode)}</strong></div>
    <table class="kv">
      <tr><td>Họ và tên hội viên</td><td>${escapeHtml(params.memberName)} (${escapeHtml(params.memberCode)})</td></tr>
      <tr><td>Số điện thoại / Email</td><td>${escapeHtml(params.phone)} · ${escapeHtml(params.email)}</td></tr>
      <tr><td>Địa chỉ liên hệ</td><td>${escapeHtml(params.address)}</td></tr>
      <tr><td>CCCD đối chiếu (4 số cuối)</td><td>${escapeHtml(params.idCardLast4 ? `****${params.idCardLast4}` : 'Chưa bổ sung')}</td></tr>
      <tr><td>Gói dịch vụ đăng ký</td><td>${escapeHtml(params.planName)}</td></tr>
      <tr><td>Thời hạn hiệu lực</td><td>${escapeHtml(params.period)}</td></tr>
      <tr><td>Giá trị hợp đồng</td><td>${escapeHtml(formatVnd(params.pricePaidVnd, 'vi'))}</td></tr>
      <tr><td>Cam kết sức khỏe PAR-Q</td><td>${params.parqCompleted ? 'Đã hoàn tất và ký cam kết' : 'Chưa hoàn tất'}</td></tr>
      <tr><td>Lưu ý y tế / Chấn thương</td><td>${escapeHtml(params.medicalNotes || 'Không có ghi nhận đặc biệt')}</td></tr>
    </table>
    <p style="font-size:12px;">Hội viên cam kết tuân thủ nội quy an toàn tập luyện, quy định đặt/hủy lịch trước giờ học và sử dụng đúng thẻ/mã định danh cá nhân tại KINETIQ Flagship Quận 1.</p>
    <div class="sigs">
      <div><div class="sig-box"><strong>Hội viên ký xác nhận</strong></div><div>${escapeHtml(params.memberName)}</div></div>
      <div><div class="sig-box"><strong>Lễ tân tiếp nhận hồ sơ</strong></div><div>Quầy Lễ tân</div></div>
      <div><div class="sig-box"><strong>Đại diện trung tâm</strong></div><div>Ban Quản lý KINETIQ</div></div>
    </div>`;
}

export function buildTrialPassHtml(params: {
  guestName: string;
  phone: string;
  disciplineName: string;
  sessionTitle: string;
  scheduleTime: string;
  areaName: string;
  trainerName: string;
  equipmentLabel: string;
  statusLabel: string;
}): string {
  return `
    <div class="title">PHIẾU MỜI TRẢI NGHIỆM TẬP THỬ</div>
    <div class="subtitle">KINETIQ Flagship Quận 1 · Vui lòng đến trước 15 phút để nhận khăn và tủ đồ</div>
    <table class="kv">
      <tr><td>Khách hàng</td><td>${escapeHtml(params.guestName)} · ${escapeHtml(params.phone)}</td></tr>
      <tr><td>Bộ môn trải nghiệm</td><td>${escapeHtml(params.disciplineName)}</td></tr>
      <tr><td>Buổi tập / Hình thức</td><td>${escapeHtml(params.sessionTitle)}</td></tr>
      <tr><td>Ngày & Khung giờ</td><td>${escapeHtml(params.scheduleTime)}</td></tr>
      <tr><td>Phòng / Phân khu</td><td>${escapeHtml(params.areaName)}</td></tr>
      <tr><td>Huấn luyện viên hướng dẫn</td><td>${escapeHtml(params.trainerName)}</td></tr>
      <tr><td>Thiết bị giữ chỗ</td><td>${escapeHtml(params.equipmentLabel)}</td></tr>
      <tr><td>Trạng thái lịch hẹn</td><td>${escapeHtml(params.statusLabel)}</td></tr>
    </table>
    <div class="sigs">
      <div><div class="sig-box"><strong>Khách trải nghiệm</strong></div><div>${escapeHtml(params.guestName)}</div></div>
      <div><div class="sig-box"><strong>Tư vấn viên Lễ tân</strong></div><div>Phòng Lễ tân</div></div>
      <div><div class="sig-box"><strong>HLV phụ trách</strong></div><div>${escapeHtml(params.trainerName)}</div></div>
    </div>`;
}

export function buildShiftHandoverHtml(params: {
  shiftDate: string;
  shiftLabel: string;
  handedBy: string;
  receivedBy: string;
  openingCashVnd: number;
  systemCashCollectedVnd: number;
  actualCashCountedVnd: number;
  varianceVnd: number;
  bankTransferTotalVnd: number;
  onlineTotalVnd: number;
  notes?: string;
}): string {
  return `
    <div class="title">BIÊN BẢN BÀN GIAO CA TRỰC & KIỂM QUỸ</div>
    <div class="subtitle">Ngày: <strong>${escapeHtml(params.shiftDate)}</strong> · Ca trực: <strong>${escapeHtml(params.shiftLabel)}</strong></div>
    <table class="kv">
      <tr><td>Nhân viên giao ca</td><td>${escapeHtml(params.handedBy)}</td></tr>
      <tr><td>Nhân viên / Quản lý nhận ca</td><td>${escapeHtml(params.receivedBy)}</td></tr>
      <tr><td>Tiền quỹ đầu ca</td><td>${escapeHtml(formatVnd(params.openingCashVnd, 'vi'))}</td></tr>
      <tr><td>Tiền mặt thu trong ca (theo hệ thống)</td><td>${escapeHtml(formatVnd(params.systemCashCollectedVnd, 'vi'))}</td></tr>
      <tr><td>Tiền mặt kiểm đếm thực tế</td><td>${escapeHtml(formatVnd(params.actualCashCountedVnd, 'vi'))}</td></tr>
      <tr><td>Chênh lệch quỹ</td><td style="color:${params.varianceVnd === 0 ? '#15803D' : '#B42318'};">${escapeHtml(formatVnd(params.varianceVnd, 'vi'))}</td></tr>
      <tr><td>Đối chiếu Chuyển khoản VietQR</td><td>${escapeHtml(formatVnd(params.bankTransferTotalVnd, 'vi'))}</td></tr>
      <tr><td>Đối chiếu Cổng thanh toán trực tuyến</td><td>${escapeHtml(formatVnd(params.onlineTotalVnd, 'vi'))}</td></tr>
      <tr><td>Ghi chú bàn giao</td><td>${escapeHtml(params.notes || 'Không có sự cố bất thường trong ca trực.')}</td></tr>
    </table>
    <div class="sigs">
      <div><div class="sig-box"><strong>Người giao ca</strong></div><div>${escapeHtml(params.handedBy)}</div></div>
      <div><div class="sig-box"><strong>Người nhận ca</strong></div><div>${escapeHtml(params.receivedBy)}</div></div>
      <div><div class="sig-box"><strong>Kế toán đối soát</strong></div><div>Phòng Kế toán</div></div>
    </div>`;
}

export function buildAccountingBookHtml(params: {
  bookTitle: string;
  bookCode: string;
  periodLabel: string;
  rows: Array<{
    date: string;
    refNo: string;
    description: string;
    inVnd: number;
    outVnd: number;
    balanceVnd: number;
  }>;
}): string {
  const trs = params.rows
    .map(
      (r) => `<tr>
        <td>${escapeHtml(r.date)}</td>
        <td>${escapeHtml(r.refNo)}</td>
        <td>${escapeHtml(r.description)}</td>
        <td class="right">${r.inVnd > 0 ? escapeHtml(formatVnd(r.inVnd, 'vi')) : '—'}</td>
        <td class="right">${r.outVnd > 0 ? escapeHtml(formatVnd(r.outVnd, 'vi')) : '—'}</td>
        <td class="right"><strong>${escapeHtml(formatVnd(r.balanceVnd, 'vi'))}</strong></td>
      </tr>`,
    )
    .join('');
  return `
    <div class="muted" style="text-align:right;">${escapeHtml(params.bookCode)}</div>
    <div class="title">${escapeHtml(params.bookTitle)}</div>
    <div class="subtitle">Kỳ báo cáo: ${escapeHtml(params.periodLabel)}</div>
    <table>
      <thead><tr><th>Ngày ghi sổ</th><th>Số chứng từ</th><th>Diễn giải nghiệp vụ</th><th class="right">Thu vào</th><th class="right">Chi ra</th><th class="right">Tồn lũy kế</th></tr></thead>
      <tbody>${trs || '<tr><td colspan="6" style="text-align:center;">Không có phát sinh trong kỳ</td></tr>'}</tbody>
    </table>
    <div class="sigs">
      <div><div class="sig-box"><strong>Người ghi sổ</strong></div><div>Kế toán viên</div></div>
      <div><div class="sig-box"><strong>Kế toán trưởng</strong></div><div>Phòng Tài chính</div></div>
      <div><div class="sig-box"><strong>Giám đốc trung tâm</strong></div><div>Ban Quản lý</div></div>
    </div>`;
}

export function buildOperatingExpenseVoucherHtml(params: {
  voucherNumber: string;
  expenseDate: string;
  vendorName: string;
  categoryLabel: string;
  methodLabel: string;
  description: string;
  amountVnd: number;
  statusLabel: string;
}): string {
  return `
    <div class="muted" style="text-align:right;">Mẫu số 02-TT (Thông tư 200/2014/TT-BTC)</div>
    <div class="title">PHIẾU CHI VẬN HÀNH</div>
    <div class="subtitle">Số phiếu: <strong>${escapeHtml(params.voucherNumber)}</strong> · Ngày chi: ${escapeHtml(params.expenseDate)}</div>
    <table class="kv">
      <tr><td>Đơn vị / Người nhận tiền</td><td>${escapeHtml(params.vendorName)}</td></tr>
      <tr><td>Khoản mục chi phí</td><td>${escapeHtml(params.categoryLabel)}</td></tr>
      <tr><td>Hình thức chi trả</td><td>${escapeHtml(params.methodLabel)}</td></tr>
      <tr><td>Nội dung diễn giải</td><td>${escapeHtml(params.description)}</td></tr>
      <tr><td>Số tiền chi</td><td style="font-size:15px; color:#B42318;">${escapeHtml(formatVnd(params.amountVnd, 'vi'))}</td></tr>
      <tr><td>Viết bằng chữ</td><td style="font-style:italic;">${escapeHtml(numberToVietnameseWords(params.amountVnd))}</td></tr>
      <tr><td>Trạng thái chứng từ</td><td>${escapeHtml(params.statusLabel)}</td></tr>
    </table>
    <div class="sigs">
      <div><div class="sig-box"><strong>Người nhận tiền</strong></div><div>${escapeHtml(params.vendorName)}</div></div>
      <div><div class="sig-box"><strong>Kế toán lập phiếu</strong></div><div>Phòng Tài chính</div></div>
      <div><div class="sig-box"><strong>Giám đốc phê duyệt</strong></div><div>Ban Quản lý KINETIQ</div></div>
    </div>`;
}

export function buildIncomeStatementPnlHtml(params: {
  periodLabel: string;
  grossCollectedVnd: number;
  refundsVnd: number;
  netCollectedVnd: number;
  recognizedTk5113Vnd: number;
  deferredTk3387Vnd: number;
  expensesByCategory: Array<{ label: string; amountVnd: number }>;
  totalExpensesVnd: number;
  operatingProfitVnd: number;
  marginPercent: number;
}): string {
  const expRows = params.expensesByCategory
    .map(
      (c) =>
        `<tr><td>— ${escapeHtml(c.label)}</td><td class="right">${escapeHtml(formatVnd(c.amountVnd, 'vi'))}</td></tr>`,
    )
    .join('');
  return `
    <div class="muted" style="text-align:right;">Mẫu số B02-DN (Rút gọn nội bộ)</div>
    <div class="title">BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH (P&amp;L)</div>
    <div class="subtitle">Kỳ báo cáo: ${escapeHtml(params.periodLabel)}</div>
    <table>
      <thead><tr><th>Chỉ tiêu tài chính</th><th class="right">Giá trị (VND)</th></tr></thead>
      <tbody>
        <tr><td><strong>1. Tổng thu gộp gói hội viên &amp; dịch vụ</strong></td><td class="right">${escapeHtml(formatVnd(params.grossCollectedVnd, 'vi'))}</td></tr>
        <tr><td>2. Các khoản giảm trừ doanh thu (Hoàn tiền)</td><td class="right" style="color:#B42318;">-${escapeHtml(formatVnd(params.refundsVnd, 'vi'))}</td></tr>
        <tr><td><strong>3. Doanh thu thực thu thuần (Dòng tiền thu ròng)</strong></td><td class="right"><strong>${escapeHtml(formatVnd(params.netCollectedVnd, 'vi'))}</strong></td></tr>
        <tr><td>&nbsp;&nbsp;&nbsp;• Doanh thu đã phân bổ (TK 5113)</td><td class="right">${escapeHtml(formatVnd(params.recognizedTk5113Vnd, 'vi'))}</td></tr>
        <tr><td>&nbsp;&nbsp;&nbsp;• Doanh thu chưa thực hiện (TK 3387)</td><td class="right">${escapeHtml(formatVnd(params.deferredTk3387Vnd, 'vi'))}</td></tr>
        <tr><td><strong>4. Tổng chi phí vận hành đã chi trả</strong></td><td class="right" style="color:#B42318;">-${escapeHtml(formatVnd(params.totalExpensesVnd, 'vi'))}</td></tr>
        ${expRows}
        <tr style="background:#FFF7D6;"><td><strong>5. Lợi nhuận hoạt động ròng (EBITDA nội bộ)</strong></td><td class="right"><strong>${escapeHtml(formatVnd(params.operatingProfitVnd, 'vi'))} (${params.marginPercent}%)</strong></td></tr>
      </tbody>
    </table>
    <p style="font-size:12px; margin-top:8px;"><strong>Bằng chữ (Lợi nhuận hoạt động):</strong> <em>${escapeHtml(numberToVietnameseWords(params.operatingProfitVnd))}</em></p>
    <div class="sigs">
      <div><div class="sig-box"><strong>Người lập biểu</strong></div><div>Kế toán tổng hợp</div></div>
      <div><div class="sig-box"><strong>Kế toán trưởng</strong></div><div>Phòng Tài chính</div></div>
      <div><div class="sig-box"><strong>Giám đốc điều hành</strong></div><div>Ban Quản lý KINETIQ</div></div>
    </div>`;
}
