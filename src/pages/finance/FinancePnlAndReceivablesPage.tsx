import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Download,
  Plus,
  Printer,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  computeAccountsReceivableAging,
  computeIncomeStatementPnL,
  EXPENSE_CATEGORY_LABELS_VI,
} from '../../domains/reporting/enterpriseAnalytics';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  formatDisplayDate,
  formatVnd,
  getVnDateKey,
} from '../../domains/shared/time';
import { OperatingExpenseCategory, PaymentMethod } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { formatPaymentMethod } from '../../shared/i18n/displayFormatters';
import {
  buildIncomeStatementPnlHtml,
  buildOperatingExpenseVoucherHtml,
  downloadCsvUtf8,
  openPrintableHtmlDocument,
} from '../../shared/utils/printDocuments';
import { PageHeader, SelectField } from '../../shared/ui/Controls';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  StatusBadge,
  Surface,
  Tabs,
  useToastStore,
} from '../../shared/ui/Primitives';

const EXPENSE_STATUS_LABEL_VI: Record<string, string> = {
  PENDING_APPROVAL: 'Chờ phê duyệt',
  APPROVED: 'Đã duyệt chi',
  PAID: 'Đã giải ngân',
  REJECTED: 'Từ chối',
};

export const FinancePnlAndReceivablesPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [tab, setTab] = useState<'PNL' | 'EXPENSES' | 'AR'>('PNL');
  const [expenseStatusFilter, setExpenseStatusFilter] = useState('ALL');

  // New Expense Voucher Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [expDate, setExpDate] = useState(getVnDateKey(db.demoClockIso));
  const [expCat, setExpCat] = useState<OperatingExpenseCategory>('UTILITIES');
  const [expMethod, setExpMethod] = useState<'CASH' | 'BANK_TRANSFER'>('BANK_TRANSFER');
  const [expVendor, setExpVendor] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expErr, setExpErr] = useState<string | null>(null);

  // Collect Receivable Dialog
  const [collectTarget, setCollectTarget] = useState<{
    invoiceId: string;
    invoiceNumber: string;
    memberName: string;
    outstandingVnd: number;
  } | null>(null);
  const [collectMethod, setCollectMethod] = useState<Exclude<PaymentMethod, 'ONLINE_DEMO_FAIL'>>('BANK_TRANSFER');
  const [collectNote, setCollectNote] = useState('');
  const [collectErr, setCollectErr] = useState<string | null>(null);

  // Void / Cancel Unpaid AR Invoice Dialog
  const [cancelInvTarget, setCancelInvTarget] = useState<{
    invoiceId: string;
    invoiceNumber: string;
    memberName: string;
  } | null>(null);
  const [cancelInvReason, setCancelInvReason] = useState('');
  const [cancelInvErr, setCancelInvErr] = useState<string | null>(null);

  const canApproveVouchers = account?.role === 'MANAGER' || account?.role === 'SYSTEM_ADMIN';

  const pnl = useMemo(() => computeIncomeStatementPnL(db), [db]);
  const ar = useMemo(() => computeAccountsReceivableAging(db), [db]);
  const expenses = useMemo(
    () =>
      (db.operatingExpenses ?? []).filter(
        (e) => expenseStatusFilter === 'ALL' || e.status === expenseStatusFilter,
      ),
    [db.operatingExpenses, expenseStatusFilter],
  );

  const exportPnlCsv = () => {
    downloadCsvUtf8(
      `bao-cao-pnl-${getVnDateKey(db.demoClockIso)}.csv`,
      ['Chỉ tiêu tài chính', 'Số tiền (VND)'],
      [
        ['Tổng thu gộp gói hội viên & dịch vụ', pnl.grossCollectedVnd],
        ['Giảm trừ doanh thu (Hoàn tiền)', -pnl.refundsVnd],
        ['Thực thu thuần', pnl.netCollectedVnd],
        ['Doanh thu đã phân bổ (TK 5113)', pnl.recognizedRevenueTk5113Vnd],
        ['Doanh thu chưa thực hiện (TK 3387)', pnl.deferredRevenueTk3387Vnd],
        ['Tổng chi phí vận hành đã chi trả', -pnl.paidExpensesVnd],
        ...pnl.expensesByCategory.map((c) => [`Chi phí — ${c.labelVi}`, -c.amountVnd]),
        ['Lợi nhuận hoạt động ròng (EBITDA nội bộ)', pnl.operatingProfitEbitdaVnd],
        ['Biên lợi nhuận hoạt động (%)', pnl.operatingMarginPercent],
      ],
    );
    soundEngine.play('action.success');
    pushToast({ kind: 'success', title: 'Đã xuất Báo cáo P&L (CSV UTF-8)' });
  };

  const printPnl = () => {
    openPrintableHtmlDocument(
      'Bao-cao-P&L-B02-DN',
      buildIncomeStatementPnlHtml({
        periodLabel: `Lũy kế đến ${formatDisplayDate(db.demoClockIso, 'vi')}`,
        grossCollectedVnd: pnl.grossCollectedVnd,
        refundsVnd: pnl.refundsVnd,
        netCollectedVnd: pnl.netCollectedVnd,
        recognizedTk5113Vnd: pnl.recognizedRevenueTk5113Vnd,
        deferredTk3387Vnd: pnl.deferredRevenueTk3387Vnd,
        expensesByCategory: pnl.expensesByCategory.map((c) => ({
          label: c.labelVi,
          amountVnd: c.amountVnd,
        })),
        totalExpensesVnd: pnl.paidExpensesVnd,
        operatingProfitVnd: pnl.operatingProfitEbitdaVnd,
        marginPercent: pnl.operatingMarginPercent,
      }),
      db.governanceConfig,
    );
  };

  const submitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    setExpErr(null);
    const amountNum = Number(String(expAmount).replace(/[^\d]/g, ''));
    try {
      const created = serviceGateway.recordOperatingExpense(account, {
        expenseDate: expDate,
        category: expCat,
        paymentMethod: expMethod,
        vendorName: expVendor,
        description: expDesc,
        amountVnd: amountNum,
      });
      soundEngine.play('action.success');
      pushToast({
        kind: 'success',
        title: `Đã lập phiếu chi ${created.voucherNumber}`,
        detail: `${formatVnd(created.amountVnd, locale)} · ${EXPENSE_STATUS_LABEL_VI[created.status]}`,
      });
      setExpVendor('');
      setExpDesc('');
      setExpAmount('');
      setCreateOpen(false);
    } catch (err) {
      soundEngine.play('action.error');
      setExpErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const handleExpenseAction = (id: string, action: 'APPROVE' | 'PAY' | 'REJECT') => {
    try {
      const next = serviceGateway.transitionOperatingExpense(account, id, action);
      soundEngine.play('action.success');
      pushToast({
        kind: 'success',
        title: `${next.voucherNumber}: ${EXPENSE_STATUS_LABEL_VI[next.status]}`,
      });
    } catch (err) {
      soundEngine.play('action.error');
      pushToast({
        kind: 'error',
        title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
      });
    }
  };

  const submitCollectAr = (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectTarget) return;
    setCollectErr(null);
    try {
      const res = serviceGateway.collectOutstandingInvoice(account, {
        invoiceId: collectTarget.invoiceId,
        method: collectMethod,
        note: collectNote,
      });
      soundEngine.play('payment.success');
      pushToast({
        kind: 'success',
        title: `Đã thu công nợ ${collectTarget.invoiceNumber}`,
        detail: res.activatedMembershipId
          ? 'Đã tự động kích hoạt gói hội viên & cấp lượt tập!'
          : formatVnd(res.payment.amountVnd, locale),
      });
      setCollectTarget(null);
      setCollectNote('');
    } catch (err) {
      soundEngine.play('action.error');
      setCollectErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const submitCancelArInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelInvTarget) return;
    setCancelInvErr(null);
    try {
      serviceGateway.cancelPendingInvoice(account, {
        invoiceId: cancelInvTarget.invoiceId,
        reason: cancelInvReason,
      });
      soundEngine.play('action.success');
      pushToast({
        kind: 'success',
        title:
          locale === 'vi'
            ? `Đã hủy hóa đơn công nợ ${cancelInvTarget.invoiceNumber}`
            : `Voided unpaid invoice ${cancelInvTarget.invoiceNumber}`,
      });
      setCancelInvTarget(null);
      setCancelInvReason('');
    } catch (err) {
      soundEngine.play('action.error');
      setCancelInvErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'KẾ TOÁN QUẢN TRỊ DOANH NGHIỆP' : 'CORPORATE FINANCIAL MANAGEMENT'}
        title={locale === 'vi' ? 'Báo cáo Lãi/Lỗ (P&L), Phiếu chi & Công nợ Phải thu' : 'P&L Statement, Operating Expenses & AR Aging'}
        subtitle={
          locale === 'vi'
            ? 'Theo dõi lợi nhuận hoạt động thực tế sau chi phí vận hành, quản lý phiếu chi Mẫu 02-TT và đối trừ công nợ quá hạn.'
            : 'Track operating profit after operating expenses, process 02-TT payment vouchers, and settle overdue receivables.'
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={printPnl}>
              <Printer className="w-3.5 h-3.5" />
              <span>In P&amp;L A4</span>
            </Button>
            <Button size="sm" variant="outline" onClick={exportPnlCsv}>
              <Download className="w-3.5 h-3.5" />
              <span>Xuất P&amp;L CSV</span>
            </Button>
            <Button size="sm" variant="solar" onClick={() => setCreateOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              <span>Lập phiếu chi mới</span>
            </Button>
          </div>
        }
      />

      {/* Executive KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">
            {locale === 'vi' ? 'Thực thu thuần (Dòng tiền)' : 'Net Cash Collected'}
          </p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-1">
            {formatVnd(pnl.netCollectedVnd, locale)}
          </p>
          <p className="text-[11px] font-mono-tabular text-[#565B64] mt-1">
            {locale === 'vi' ? 'Hoàn tiền:' : 'Refunds:'} -{formatVnd(pnl.refundsVnd, locale)}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">
            {locale === 'vi' ? 'Thặng dư dòng tiền vận hành' : 'Cash Operating Surplus'}
          </p>
          <p className={`font-mono-tabular text-xl font-extrabold mt-1 ${pnl.cashOperatingSurplusVnd >= 0 ? 'text-[#15803D]' : 'text-[#B42318]'}`}>
            {formatVnd(pnl.cashOperatingSurplusVnd, locale)}
          </p>
          <p className="text-[11px] font-mono-tabular text-[#565B64] mt-1">
            {locale === 'vi' ? 'Chi phí đã giải ngân:' : 'Paid OPEX:'} -{formatVnd(pnl.paidExpensesVnd, locale)}
          </p>
        </Surface>
        <Surface className="p-4 bg-[#FFF7D6]/40 border-[#F5B700]/40">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#17181C]">
              {locale === 'vi' ? 'Lợi nhuận dồn tích VAS (B02-DN)' : 'VAS Accrual Operating Profit'}
            </p>
            <TrendingUp className="w-4 h-4 text-[#15803D]" />
          </div>
          <p className={`font-mono-tabular text-xl font-extrabold mt-1 ${pnl.vasAccrualOperatingProfitVnd >= 0 ? 'text-[#15803D]' : 'text-[#B42318]'}`}>
            {formatVnd(pnl.vasAccrualOperatingProfitVnd, locale)}
          </p>
          <p className="text-[11px] font-mono-tabular font-semibold text-[#494D56] mt-1">
            {locale === 'vi' ? 'Biên lợi nhuận VAS:' : 'VAS Margin:'} {pnl.vasAccrualMarginPercent}% · TK 5113
          </p>
        </Surface>
        <Surface className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#686D76]">
              {locale === 'vi' ? 'Công nợ phải thu (AR)' : 'Accounts Receivable'}
            </p>
            <AlertCircle className="w-4 h-4 text-[#92400E]" />
          </div>
          <p className="font-mono-tabular text-xl font-extrabold text-[#92400E] mt-1">
            {formatVnd(ar.totalOutstandingVnd, locale)}
          </p>
          <p className="text-[11px] font-mono-tabular text-[#565B64] mt-1">
            {ar.rows.length} {locale === 'vi' ? 'hóa đơn cần theo dõi' : 'invoices pending'}
          </p>
        </Surface>
      </div>

      <Tabs
        activeId={tab}
        onChange={(id) => setTab(id as 'PNL' | 'EXPENSES' | 'AR')}
        items={[
          { id: 'PNL', label: 'Báo cáo Lãi/Lỗ (P&L · B02-DN)' },
          { id: 'EXPENSES', label: 'Chi phí & Phiếu chi (02-TT)', count: (db.operatingExpenses ?? []).length },
          { id: 'AR', label: 'Công nợ Phải thu & Tuổi nợ', count: ar.rows.length },
        ]}
      />

      {tab === 'PNL' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Surface className="lg:col-span-8 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
                <tr>
                  <th className="py-3 px-4">Chỉ tiêu báo cáo kết quả kinh doanh</th>
                  <th className="py-3 px-4 text-right">Số tiền (VND)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAEE]">
                <tr>
                  <td className="py-3 px-4 font-semibold text-[#17181C]">1. Tổng thu gộp gói hội viên &amp; dịch vụ</td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-semibold">{formatVnd(pnl.grossCollectedVnd, locale)}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 text-[#565B64] pl-8">Giảm trừ doanh thu (Phiếu hoàn tiền)</td>
                  <td className="py-3 px-4 text-right font-mono-tabular text-[#B42318]">-{formatVnd(pnl.refundsVnd, locale)}</td>
                </tr>
                <tr className="bg-[#F8F7F4]">
                  <td className="py-3 px-4 font-bold text-[#17181C]">
                    {locale === 'vi' ? '2. Thực thu thuần (Cơ sở Dòng tiền · Cash Basis)' : '2. Net Cash Collected (Cash Basis)'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#17181C]">{formatVnd(pnl.netCollectedVnd, locale)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 text-[#565B64] pl-8">
                    • {locale === 'vi' ? 'Doanh thu đã phân bổ bao gồm VAT (TK 5113 + 33311)' : 'Recognized Revenue incl. VAT'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular text-[#15803D]">{formatVnd(pnl.recognizedRevenueTk5113Vnd, locale)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 text-[#565B64] pl-8">
                    • {locale === 'vi' ? 'Trong đó: Doanh thu thuần trước thuế (TK 5113 chuẩn VAS)' : 'Pre-Tax Recognized Revenue (TK 5113)'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-[#15803D]">{formatVnd(pnl.recognizedPreTaxTk5113Vnd, locale)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 text-[#565B64] pl-8">
                    • {locale === 'vi' ? 'Thuế GTGT đầu ra ước tính trích nộp (TK 33311 · 8%)' : 'Estimated Output VAT Liability (TK 33311 · 8%)'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular text-[#565B64]">{formatVnd(pnl.estimatedVatLiabilityTk33311Vnd, locale)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 text-[#565B64] pl-8">
                    • {locale === 'vi' ? 'Doanh thu chưa thực hiện chờ phân bổ (TK 3387)' : 'Deferred Revenue Unearned (TK 3387)'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular text-[#92400E]">{formatVnd(pnl.deferredRevenueTk3387Vnd, locale)}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-[#17181C]">
                    {locale === 'vi' ? '3. Chi phí vận hành đã giải ngân (Mẫu 02-TT)' : '3. Paid Operating Expenses (02-TT)'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#B42318]">-{formatVnd(pnl.paidExpensesVnd, locale)}</td>
                </tr>
                {pnl.expensesByCategory.map((c) => (
                  <tr key={c.category}>
                    <td className="py-2 px-4 text-[#565B64] pl-8">• {c.labelVi}</td>
                    <td className="py-2 px-4 text-right font-mono-tabular text-[#565B64]">-{formatVnd(c.amountVnd, locale)}</td>
                  </tr>
                ))}
                <tr>
                  <td className="py-2.5 px-4 text-[#565B64] pl-8">
                    • {locale === 'vi' ? 'Trích trước lương & hoa hồng HLV chưa giải ngân (TK 334)' : 'Accrued Trainer Payroll Remaining (TK 334)'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular text-[#92400E]">-{formatVnd(pnl.accruedTrainerPayrollRemainingVnd, locale)}</td>
                </tr>
                <tr className="bg-[#F0F1F3]/70">
                  <td className="py-3 px-4 font-bold text-[#17181C]">
                    {locale === 'vi' ? '4A. Thặng dư Dòng tiền Vận hành (Cash Basis = Thực thu − Đã chi)' : '4A. Cash Operating Surplus (Cash Basis)'}
                  </td>
                  <td className={`py-3 px-4 text-right font-mono-tabular font-bold ${pnl.cashOperatingSurplusVnd >= 0 ? 'text-[#15803D]' : 'text-[#B42318]'}`}>
                    {formatVnd(pnl.cashOperatingSurplusVnd, locale)} ({pnl.operatingMarginPercent}%)
                  </td>
                </tr>
                <tr className="bg-[#FFF7D6]">
                  <td className="py-3.5 px-4 font-extrabold text-[#17181C]">
                    {locale === 'vi' ? '4B. Lợi nhuận hoạt động Dồn tích chuẩn VAS B02-DN (TK 5113 − OPEX − TK 334)' : '4B. VAS B02-DN Accrual Operating Profit'}
                  </td>
                  <td className={`py-3.5 px-4 text-right font-mono-tabular font-extrabold text-base ${pnl.vasAccrualOperatingProfitVnd >= 0 ? 'text-[#15803D]' : 'text-[#B42318]'}`}>
                    {formatVnd(pnl.vasAccrualOperatingProfitVnd, locale)} ({pnl.vasAccrualMarginPercent}%)
                  </td>
                </tr>
              </tbody>
            </table>
          </Surface>

          <Surface className="lg:col-span-4 p-5 space-y-4 text-xs">
            <h3 className="font-display font-bold text-sm text-[#17181C]">
              Cân đối Quỹ &amp; Nghĩa vụ Lương ước tính
            </h3>
            <div className="space-y-2.5">
              <div className="p-3 rounded-[10px] bg-[#F8F7F4] border border-[#E5E3DD]">
                <p className="text-[#565B64]">Số dư Sổ Quỹ Tiền mặt (S07-DN)</p>
                <p className="font-mono-tabular font-bold text-sm text-[#17181C] mt-0.5">
                  {formatVnd(pnl.cashBookClosingVnd, locale)}
                </p>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F8F7F4] border border-[#E5E3DD]">
                <p className="text-[#565B64]">Số dư Sổ Ngân hàng &amp; Cổng ĐT (S08-DN)</p>
                <p className="font-mono-tabular font-bold text-sm text-[#17181C] mt-0.5">
                  {formatVnd(pnl.bankBookClosingVnd, locale)}
                </p>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F8F7F4] border border-[#E5E3DD]">
                <p className="text-[#565B64]">
                  {locale === 'vi' ? 'Ước tính quỹ lương & hoa hồng HLV (18 HLV)' : 'Estimated Trainer Payroll (18 Coaches)'}
                </p>
                <p className="font-mono-tabular font-bold text-sm text-[#17181C] mt-0.5">
                  {formatVnd(pnl.estimatedTrainerPayrollVnd, locale)}
                </p>
              </div>
              <div
                className={`p-3 rounded-[10px] border ${
                  pnl.deferredReconciliationGapVnd === 0
                    ? 'bg-[#E8F5EB]/70 border-[#15803D]/25'
                    : 'bg-[#FFF7D6]/70 border-[#F5B700]/50'
                }`}
              >
                <p className="text-[#565B64]">
                  {locale === 'vi' ? 'Đối soát TK 5113 + TK 3387 vs Thực thu' : 'TK 5113 + TK 3387 Reconciliation'}
                </p>
                <p className="font-mono-tabular font-bold text-sm text-[#15803D] mt-0.5">
                  {pnl.deferredReconciliationGapVnd === 0
                    ? locale === 'vi'
                      ? 'Khớp 100% (Chênh lệch 0 ₫)'
                      : '100% Reconciled (0 ₫ Gap)'
                    : formatVnd(pnl.deferredReconciliationGapVnd, locale)}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-[#565B64] leading-relaxed">
              Số dư S07-DN và S08-DN tự động khấu trừ toàn bộ phiếu chi vận hành ở trạng thái Đã giải ngân.
            </p>
          </Surface>
        </div>
      )}

      {tab === 'EXPENSES' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SelectField
              ariaLabel="Lọc trạng thái phiếu chi"
              value={expenseStatusFilter}
              onChange={setExpenseStatusFilter}
              className="w-56"
              options={[
                { value: 'ALL', label: 'Tất cả trạng thái phiếu chi' },
                { value: 'PENDING_APPROVAL', label: 'Chờ phê duyệt' },
                { value: 'APPROVED', label: 'Đã duyệt chi (chờ giải ngân)' },
                { value: 'PAID', label: 'Đã giải ngân' },
                { value: 'REJECTED', label: 'Từ chối' },
              ]}
            />
            <Button size="sm" variant="solar" onClick={() => setCreateOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              <span>Lập phiếu chi mới</span>
            </Button>
          </div>

          <Surface className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
                <tr>
                  <th className="py-3 px-4">Số phiếu / Ngày</th>
                  <th className="py-3 px-4">Khoản mục &amp; Diễn giải</th>
                  <th className="py-3 px-4">Nhà cung cấp / Người nhận</th>
                  <th className="py-3 px-4">Kênh chi</th>
                  <th className="py-3 px-4 text-right">Số tiền</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAEE]">
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6">
                      <EmptyState title="Không có phiếu chi phù hợp bộ lọc" />
                    </td>
                  </tr>
                ) : (
                  expenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-[#F7F8FA]">
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                        <p className="font-bold text-[#17181C]">{exp.voucherNumber}</p>
                        <p className="text-[11px] text-[#686D76]">{exp.expenseDate}</p>
                      </td>
                      <td className="py-3 px-4 min-w-[220px]">
                        <p className="font-semibold text-[#17181C]">{EXPENSE_CATEGORY_LABELS_VI[exp.category]}</p>
                        <p className="text-[11px] text-[#565B64]">{exp.description}</p>
                      </td>
                      <td className="py-3 px-4">{exp.vendorName}</td>
                      <td className="py-3 px-4 whitespace-nowrap">{formatPaymentMethod(exp.paymentMethod, locale)}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#B42318] whitespace-nowrap">
                        {formatVnd(exp.amountVnd, locale)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          exp.status === 'PAID'
                            ? 'bg-[#E8F5EB] text-[#15803D]'
                            : exp.status === 'APPROVED'
                              ? 'bg-[#FFF7D6] text-[#92400E]'
                              : exp.status === 'REJECTED'
                                ? 'bg-[#FDECE9] text-[#B42318]'
                                : 'bg-[#F0F1F3] text-[#494D56]'
                        }`}>
                          {EXPENSE_STATUS_LABEL_VI[exp.status]}
                        </span>
                      </td>
                      <td className="py-3 px-3 sticky right-0 bg-white">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {exp.status === 'PENDING_APPROVAL' && (
                            canApproveVouchers && account?.id !== exp.createdByActorId ? (
                              <>
                                <Button size="sm" variant="solar" onClick={() => handleExpenseAction(exp.id, 'APPROVE')}>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{locale === 'vi' ? 'Duyệt' : 'Approve'}</span>
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => handleExpenseAction(exp.id, 'REJECT')}>
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>{locale === 'vi' ? 'Từ chối' : 'Reject'}</span>
                                </Button>
                              </>
                            ) : (
                              <span className="px-2 py-1 rounded-[8px] bg-[#FFF7D6] border border-[#F5B700]/45 text-[10.5px] font-semibold text-[#92400E] whitespace-nowrap">
                                {locale === 'vi' ? 'Chờ QL/Admin duyệt (2 bước)' : 'Awaiting 2nd Approver'}
                              </span>
                            )
                          )}
                          {exp.status === 'APPROVED' && (
                            <Button size="sm" variant="carbon" onClick={() => handleExpenseAction(exp.id, 'PAY')}>
                              <Banknote className="w-3.5 h-3.5 text-[#FFD43B]" />
                              <span>{locale === 'vi' ? 'Giải ngân' : 'Mark Paid'}</span>
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              openPrintableHtmlDocument(
                                `Phieu-chi-${exp.voucherNumber}`,
                                buildOperatingExpenseVoucherHtml({
                                  voucherNumber: exp.voucherNumber,
                                  expenseDate: exp.expenseDate,
                                  vendorName: exp.vendorName,
                                  categoryLabel: EXPENSE_CATEGORY_LABELS_VI[exp.category],
                                  methodLabel: formatPaymentMethod(exp.paymentMethod, 'vi'),
                                  description: exp.description,
                                  amountVnd: exp.amountVnd,
                                  statusLabel: EXPENSE_STATUS_LABEL_VI[exp.status],
                                }),
                                db.governanceConfig,
                              )
                            }
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>In</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Surface>
        </div>
      )}

      {tab === 'AR' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <Surface className="p-4">
              <p className="text-[#686D76]">Tuổi nợ 0–7 ngày</p>
              <p className="font-mono-tabular text-lg font-extrabold text-[#17181C] mt-1">
                {formatVnd(ar.bucket0to7Vnd, locale)}
              </p>
            </Surface>
            <Surface className="p-4">
              <p className="text-[#686D76]">Tuổi nợ 8–30 ngày</p>
              <p className="font-mono-tabular text-lg font-extrabold text-[#92400E] mt-1">
                {formatVnd(ar.bucket8to30Vnd, locale)}
              </p>
            </Surface>
            <Surface className="p-4">
              <p className="text-[#686D76]">Quá hạn trên 30 ngày</p>
              <p className="font-mono-tabular text-lg font-extrabold text-[#B42318] mt-1">
                {formatVnd(ar.bucketOver30Vnd, locale)}
              </p>
            </Surface>
          </div>

          <Surface className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
                <tr>
                  <th className="py-3 px-4">Số hóa đơn</th>
                  <th className="py-3 px-4">Hội viên &amp; Liên hệ</th>
                  <th className="py-3 px-4">Nội dung</th>
                  <th className="py-3 px-4 text-center">Số ngày nợ</th>
                  <th className="py-3 px-4 text-right">Còn phải thu</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4 text-right">Xử lý</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAEE]">
                {ar.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6">
                      <EmptyState title="Không còn hóa đơn công nợ chưa thanh toán!" />
                    </td>
                  </tr>
                ) : (
                  ar.rows.map((row) => (
                    <tr key={row.invoiceId} className="hover:bg-[#F7F8FA]">
                      <td className="py-3 px-4 font-mono-tabular font-bold">{row.invoiceNumber}</td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#17181C]">{row.memberName}</p>
                        <p className="font-mono-tabular text-[11px] text-[#686D76]">{row.memberCode} · {row.memberPhone}</p>
                      </td>
                      <td className="py-3 px-4">{row.descriptionVi}</td>
                      <td className="py-3 px-4 text-center font-mono-tabular font-bold">
                        <span className={row.bucket === 'OVER_30_DAYS' ? 'text-[#B42318]' : row.bucket === '8_30_DAYS' ? 'text-[#92400E]' : 'text-[#17181C]'}>
                          {row.daysOutstanding} ngày
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#92400E]">
                        {formatVnd(row.outstandingVnd, locale)}
                      </td>
                      <td className="py-3 px-4"><StatusBadge status={row.status} locale={locale} /></td>
                      <td className="py-3 px-3 text-right whitespace-nowrap sticky right-0 bg-white">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="solar"
                            onClick={() => {
                              setCollectErr(null);
                              setCollectNote('');
                              setCollectTarget({
                                invoiceId: row.invoiceId,
                                invoiceNumber: row.invoiceNumber,
                                memberName: row.memberName,
                                outstandingVnd: row.outstandingVnd,
                              });
                            }}
                          >
                            {locale === 'vi' ? 'Thu công nợ' : 'Collect'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setCancelInvErr(null);
                              setCancelInvReason('');
                              setCancelInvTarget({
                                invoiceId: row.invoiceId,
                                invoiceNumber: row.invoiceNumber,
                                memberName: row.memberName,
                              });
                            }}
                          >
                            {locale === 'vi' ? 'Hủy HĐ' : 'Void'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Surface>
        </div>
      )}

      {/* New Operating Expense Voucher Dialog */}
      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="Lập Phiếu Chi Vận Hành (Mẫu 02-TT)">
        <form onSubmit={submitExpense} className="space-y-3.5 text-xs">
          {expErr && <ErrorState message={expErr} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Ngày chứng từ" type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} required />
            <SelectField
              label="Kênh chi trả"
              value={expMethod}
              onChange={(v) => setExpMethod(v as 'CASH' | 'BANK_TRANSFER')}
              options={[
                { value: 'BANK_TRANSFER', label: 'Chuyển khoản ngân hàng (S08-DN)' },
                { value: 'CASH', label: 'Tiền mặt tại quỹ (S07-DN)' },
              ]}
            />
          </div>
          <SelectField
            label="Khoản mục chi phí"
            value={expCat}
            onChange={(v) => setExpCat(v as OperatingExpenseCategory)}
            options={(Object.keys(EXPENSE_CATEGORY_LABELS_VI) as OperatingExpenseCategory[]).map((k) => ({
              value: k,
              label: EXPENSE_CATEGORY_LABELS_VI[k],
            }))}
          />
          <Input label="Đơn vị / Nhà cung cấp nhận tiền" value={expVendor} onChange={(e) => setExpVendor(e.target.value)} required />
          <Input label="Diễn giải chi tiết khoản chi" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} required />
          <Input label="Số tiền chi (VND)" type="number" min={1000} step={1000} value={expAmount} onChange={(e) => setExpAmount(e.target.value)} required />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Hủy</Button>
            <Button type="submit" variant="solar">Lưu phiếu chi</Button>
          </div>
        </form>
      </Dialog>

      {/* Collect Outstanding Receivable Dialog */}
      <Dialog
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        title={`Gạch nợ hóa đơn ${collectTarget?.invoiceNumber ?? ''}`}
        subtitle={collectTarget ? `${collectTarget.memberName} · Cần thu: ${formatVnd(collectTarget.outstandingVnd, locale)}` : undefined}
      >
        <form onSubmit={submitCollectAr} className="space-y-4 text-xs">
          {collectErr && <ErrorState message={collectErr} />}
          <SelectField
            label="Hình thức thu bổ sung"
            value={collectMethod}
            onChange={(v) => setCollectMethod(v as Exclude<PaymentMethod, 'ONLINE_DEMO_FAIL'>)}
            options={[
              { value: 'BANK_TRANSFER', label: 'Chuyển khoản VietQR / Ngân hàng' },
              { value: 'CASH', label: 'Thu tiền mặt tại quầy' },
              { value: 'ONLINE_DEMO_SUCCESS', label: 'Cổng thanh toán trực tuyến' },
            ]}
          />
          <Input label="Ghi chú đối soát" value={collectNote} onChange={(e) => setCollectNote(e.target.value)} placeholder="Mã giao dịch ngân hàng hoặc người nộp thay..." />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCollectTarget(null)}>Đóng</Button>
            <Button type="submit" variant="solar">Xác nhận đã thu tiền</Button>
          </div>
        </form>
      </Dialog>
      {/* Cancel / Void Unpaid AR Invoice Dialog */}
      <Dialog
        open={Boolean(cancelInvTarget)}
        onClose={() => setCancelInvTarget(null)}
        title={
          locale === 'vi'
            ? `Hủy hóa đơn chưa thanh toán ${cancelInvTarget?.invoiceNumber ?? ''}`
            : `Void Unpaid Invoice ${cancelInvTarget?.invoiceNumber ?? ''}`
        }
        subtitle={cancelInvTarget?.memberName}
      >
        <form onSubmit={submitCancelArInvoice} className="space-y-4 text-xs">
          {cancelInvErr && <ErrorState message={cancelInvErr} />}
          <p className="text-[#565B64]">
            {locale === 'vi'
              ? 'Hóa đơn chưa thu tiền và hợp đồng ở trạng thái Chờ thanh toán liên kết sẽ chuyển sang Đã hủy chứng từ.'
              : 'This unpaid invoice and any linked PENDING_PAYMENT contract will be voided cleanly.'}
          </p>
          <Input
            label={locale === 'vi' ? 'Lý do hủy hóa đơn (bắt buộc)' : 'Void reason (required)'}
            value={cancelInvReason}
            onChange={(e) => setCancelInvReason(e.target.value)}
            placeholder={locale === 'vi' ? 'VD: Khách hàng đổi gói khác / hết hạn giữ đơn...' : 'e.g. Member switched plan / order expired'}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCancelInvTarget(null)}>
              {locale === 'vi' ? 'Đóng' : 'Close'}
            </Button>
            <Button type="submit" variant="danger">
              {locale === 'vi' ? 'Xác nhận hủy chứng từ' : 'Confirm Void'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
