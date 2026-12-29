import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Download, Eye, Printer, RefreshCcw, ShieldCheck } from 'lucide-react';
import {
  computeDisciplineRevenueBreakdown,
  computeOperationalKpis,
} from '../../domains/reporting/analytics';
import { computeDeferredRevenueSchedule } from '../../domains/reporting/enterpriseAnalytics';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { formatDisplayDateTime, formatVnd } from '../../domains/shared/time';
import { Invoice } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import {
  formatActorDisplay,
  formatAuditAction,
  formatEntityType,
  formatGatewayNote,
  formatNotificationCategory,
  formatPaymentMethod,
} from '../../shared/i18n/displayFormatters';
import { translateRole, translateStatus } from '../../shared/i18n/translations';
import {
  buildCashReceiptHtml,
  buildRefundVoucherHtml,
  downloadCsvUtf8,
  openPrintableHtmlDocument,
} from '../../shared/utils/printDocuments';
import { FilterBar, PageHeader, SelectField } from '../../shared/ui/Controls';
import { MembershipTierBadge } from '../../shared/ui/MembershipIdentityBadges';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  SearchField,
  StatusBadge,
  Surface,
  Tabs,
  useToastStore,
} from '../../shared/ui/Primitives';

export const FinanceDashboardPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const kpis = computeOperationalKpis(db);
  const byPlan = computeDisciplineRevenueBreakdown(db);
  const deferred = useMemo(() => computeDeferredRevenueSchedule(db), [db]);

  const methodTotals = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    db.payments.forEach((p) => {
      if (p.status === 'FAILED') return;
      const cur = map.get(p.method) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += p.amountVnd;
      map.set(p.method, cur);
    });
    return Array.from(map.entries());
  }, [db.payments]);

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-tabular text-xs uppercase text-[#686D76]">
          {locale === 'vi' ? 'TÀI CHÍNH & ĐỐI SOÁT' : 'BILLING & FINANCE'}
        </p>
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Tổng quan Doanh thu & Thực thu' : 'Revenue & Cash Reconciliation'}
        </h1>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tổng giá trị hóa đơn' : 'Gross Invoiced'}</p>
          <p className="font-mono-tabular text-xl font-extrabold mt-1">{formatVnd(kpis.grossInvoicedVnd, locale)}</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tổng thực thu' : 'Gross Collected'}</p>
          <p className="font-mono-tabular text-xl font-extrabold mt-1">{formatVnd(kpis.grossCollectedVnd, locale)}</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tổng hoàn tiền' : 'Total Refunded'}</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#B42318] mt-1">{formatVnd(kpis.totalRefundedVnd, locale)}</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Thực thu ròng' : 'Net Collected'}</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#15803D] mt-1">{formatVnd(kpis.netCollectedVnd, locale)}</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Giao dịch thất bại' : 'Failed Payments'}</p>
          <p className="font-mono-tabular text-xl font-extrabold mt-1">{kpis.failedPaymentsCount}</p>
        </Surface>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Surface className="lg:col-span-8 p-5 space-y-4">
          <h2 className="font-display font-bold text-base text-[#17181C]">
            {locale === 'vi' ? 'Doanh thu ròng theo Gói hội viên' : 'Net Revenue by Plan'}
          </h2>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byPlan}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E9EAEE" />
                <XAxis dataKey={locale === 'vi' ? 'nameVi' : 'nameEn'} tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="netCollectedVnd" name={locale === 'vi' ? 'Thực thu thuần (VND)' : 'Net Collected (VND)'} fill="#17181C" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface className="lg:col-span-4 p-5 space-y-3">
          <h2 className="font-display font-bold text-base text-[#17181C]">
            {locale === 'vi' ? 'Cơ cấu theo kênh thanh toán' : 'Breakdown by Channel'}
          </h2>
          <div className="divide-y divide-[#E9EAEE]">
            {methodTotals.map(([method, stats]) => (
              <div key={method} className="py-3 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-[#17181C]">{formatPaymentMethod(method, locale)}</p>
                  <p className="text-[#686D76] font-mono-tabular">
                    {stats.count} {locale === 'vi' ? 'giao dịch' : 'tx'}
                  </p>
                </div>
                <span className="font-mono-tabular font-bold text-[#17181C] shrink-0">
                  {formatVnd(stats.total, locale)}
                </span>
              </div>
            ))}
          </div>
          <div className="pt-3 border-t border-[#E9EAEE] space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#686D76]">{locale === 'vi' ? 'Đã ghi nhận (TK 5113):' : 'Recognized (5113):'}</span>
              <span className="font-mono-tabular font-bold text-[#15803D]">{formatVnd(deferred.totalRecognizedVnd, locale)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#686D76]">{locale === 'vi' ? 'Chờ phân bổ (TK 3387):' : 'Deferred (3387):'}</span>
              <span className="font-mono-tabular font-bold text-[#92400E]">{formatVnd(deferred.totalDeferredVnd, locale)}</span>
            </div>
          </div>
        </Surface>
      </div>
    </div>
  );
};

export const InvoicesPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [detailInvoice, setDetailInvoice] = useState<Invoice | null>(null);

  const memberMap = useMemo(
    () => new Map(db.members.map((m) => [m.id, m])),
    [db.members],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.invoices.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (!q) return true;
      const m = memberMap.get(inv.memberId);
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.descriptionVi.toLowerCase().includes(q) ||
        (m?.fullName.toLowerCase().includes(q) ?? false) ||
        (m?.memberCode.toLowerCase().includes(q) ?? false)
      );
    });
  }, [db.invoices, search, statusFilter, memberMap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-5">
      <PageHeader
        overline={locale === 'vi' ? 'HÓA ĐƠN & CHỨNG TỪ THU' : 'BILLING & INVOICES'}
        title={locale === 'vi' ? `Danh sách Hóa đơn (${filtered.length})` : `Invoices (${filtered.length})`}
        subtitle={
          locale === 'vi'
            ? 'Tra cứu hóa đơn theo số chứng từ, mã hội viên và trạng thái thu / hoàn tiền.'
            : 'Filter and paginate across all issued invoices and settlement balances.'
        }
      />

      <FilterBar
        activeFilterCount={(search.trim() ? 1 : 0) + (statusFilter !== 'ALL' ? 1 : 0)}
        onResetFilters={() => {
          setSearch('');
          setStatusFilter('ALL');
          setPage(1);
        }}
        resetLabel={locale === 'vi' ? 'Đặt lại' : 'Reset'}
        resultText={
          locale === 'vi' ? `${filtered.length} / ${db.invoices.length} hóa đơn` : `${filtered.length} / ${db.invoices.length}`
        }
      >
        <SearchField
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm số hóa đơn, tên hội viên, KNTQ-...' : 'Search invoice #, member name...'}
          className="flex-1 min-w-[220px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Trạng thái hóa đơn' : 'Invoice Status'}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-52"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả trạng thái' : 'All Statuses' },
            { value: 'PAID', label: translateStatus('PAID', locale) },
            { value: 'PARTIALLY_REFUNDED', label: translateStatus('PARTIALLY_REFUNDED', locale) },
            { value: 'REFUNDED', label: translateStatus('REFUNDED', locale) },
            { value: 'FAILED', label: translateStatus('FAILED', locale) },
          ]}
        />
      </FilterBar>

      <Surface className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
            <tr>
              <th className="py-3 px-4">{locale === 'vi' ? 'Số hóa đơn' : 'Invoice #'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Hội viên' : 'Member'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Mô tả' : 'Description'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Giá trị' : 'Amount'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Đã hoàn' : 'Refunded'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Ngày phát hành' : 'Issued'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Trạng thái' : 'Status'}</th>
              <th className="py-3 px-4 text-right">{locale === 'vi' ? 'Chi tiết' : 'Detail'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9EAEE]">
            {paged.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-6">
                  <EmptyState
                    title={locale === 'vi' ? 'Không có hóa đơn phù hợp bộ lọc' : 'No invoices match current filters'}
                    description={locale === 'vi' ? 'Thử thay đổi trạng thái hoặc từ khóa tìm kiếm.' : 'Try adjusting status or search filters.'}
                  />
                </td>
              </tr>
            ) : (
            paged.map((inv) => {
              const m = memberMap.get(inv.memberId);
              return (
                <tr key={inv.id} className="hover:bg-[#F7F8FA]">
                  <td className="py-3 px-4 font-mono-tabular font-bold">{inv.invoiceNumber}</td>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#17181C]">{m?.fullName ?? inv.memberId}</p>
                    <p className="font-mono-tabular text-[11px] text-[#565B64]">{m?.memberCode}</p>
                  </td>
                  <td className="py-3 px-4">{locale === 'vi' ? inv.descriptionVi : inv.descriptionEn}</td>
                  <td className="py-3 px-4 font-mono-tabular font-bold">
                    <div>{formatVnd(inv.amountVnd, locale)}</div>
                    {(inv.discountAmountVnd ?? 0) > 0 && (
                      <div className="text-[11px] text-[#15803D] font-normal">
                        -{formatVnd(inv.discountAmountVnd!, locale)}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-[#B42318]">
                    {inv.refundedAmountVnd > 0 ? `-${formatVnd(inv.refundedAmountVnd, locale)}` : '—'}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-[#565B64]">
                    {formatDisplayDateTime(inv.issuedAt, locale)}
                  </td>
                  <td className="py-3 px-4"><StatusBadge status={inv.status} locale={locale} /></td>
                  <td className="py-3 px-4 text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={locale === 'vi' ? `Xem chi tiết hóa đơn ${inv.invoiceNumber}` : `Inspect invoice ${inv.invoiceNumber}`}
                      onClick={() => setDetailInvoice(inv)}
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </Button>
                  </td>
                </tr>
              );
            })
            )}
          </tbody>
        </table>
      </Surface>

      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={filtered.length}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
      />

      <Dialog
        open={Boolean(detailInvoice)}
        onClose={() => setDetailInvoice(null)}
        title={detailInvoice?.invoiceNumber ?? 'Invoice'}
      >
        {detailInvoice && (
          <div className="space-y-3 text-xs">
            <div className="flex justify-between">
              <span className="text-[#686D76]">{locale === 'vi' ? 'Hội viên' : 'Member'}</span>
              <span className="font-semibold">{memberMap.get(detailInvoice.memberId)?.fullName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#686D76]">{locale === 'vi' ? 'Mã đơn hàng' : 'Order ID'}</span>
              <span className="font-mono-tabular">{detailInvoice.orderId}</span>
            </div>
            {detailInvoice.memberTierSnapshot && (
              <div className="flex justify-between items-center">
                <span className="text-[#686D76]">{locale === 'vi' ? 'Hạng thẻ tại thời điểm xuất' : 'Tier Snapshot'}</span>
                <MembershipTierBadge tierCode={detailInvoice.memberTierSnapshot} locale={locale} />
              </div>
            )}
            {detailInvoice.originalAmountVnd !== undefined && (detailInvoice.discountAmountVnd ?? 0) > 0 && (
              <>
                <div className="flex justify-between">
                  <span className="text-[#686D76]">{locale === 'vi' ? 'Giá niêm yết gốc' : 'Original Price'}</span>
                  <span className="font-mono-tabular">{formatVnd(detailInvoice.originalAmountVnd, locale)}</span>
                </div>
                <div className="flex justify-between text-[#15803D]">
                  <span>
                    {locale === 'vi' ? 'Chiết khấu đặc quyền' : 'Privilege Discount'}{' '}
                    {detailInvoice.appliedOfferId
                      ? `(${detailInvoice.appliedOfferId})`
                      : detailInvoice.appliedTierPolicyVersionId
                        ? `(${detailInvoice.appliedTierPolicyVersionId})`
                        : ''}
                  </span>
                  <span className="font-mono-tabular font-bold">
                    -{formatVnd(detailInvoice.discountAmountVnd!, locale)}
                  </span>
                </div>
              </>
            )}
            <div className="flex justify-between">
              <span className="text-[#686D76]">{locale === 'vi' ? 'Tổng hóa đơn' : 'Invoiced'}</span>
              <span className="font-mono-tabular font-bold">{formatVnd(detailInvoice.amountVnd, locale)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#686D76]">{locale === 'vi' ? 'Đã thu' : 'Collected'}</span>
              <span className="font-mono-tabular font-bold text-[#15803D]">
                {formatVnd(detailInvoice.collectedAmountVnd, locale)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#686D76]">{locale === 'vi' ? 'Đã hoàn' : 'Refunded'}</span>
              <span className="font-mono-tabular font-bold text-[#B42318]">
                {formatVnd(detailInvoice.refundedAmountVnd, locale)}
              </span>
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-[#E9EAEE]">
              <span className="text-[#686D76]">{locale === 'vi' ? 'Trạng thái' : 'Status'}</span>
              <StatusBadge status={detailInvoice.status} locale={locale} />
            </div>
            {detailInvoice.collectedAmountVnd > 0 && (
              <div className="pt-3 flex justify-end">
                <Button
                  size="sm"
                  variant="solar"
                  onClick={() => {
                    const m = memberMap.get(detailInvoice.memberId);
                    const p = db.payments.find((pay) => pay.invoiceId === detailInvoice.id && pay.status !== 'FAILED');
                    openPrintableHtmlDocument(
                      `Phieu-thu-${detailInvoice.invoiceNumber}`,
                      buildCashReceiptHtml({
                        voucherNo: `PT-${detailInvoice.invoiceNumber}`,
                        issuedAt: formatDisplayDateTime(detailInvoice.issuedAt, 'vi'),
                        payerName: m?.fullName ?? detailInvoice.memberId,
                        memberCode: m?.memberCode ?? '',
                        reason: detailInvoice.descriptionVi,
                        methodLabel: p ? formatPaymentMethod(p.method, 'vi') : 'Chuyển khoản / Tiền mặt',
                        amountVnd: detailInvoice.collectedAmountVnd,
                        cashierName: 'Thu ngân KINETIQ',
                      }),
                      db.governanceConfig,
                    );
                  }}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{locale === 'vi' ? 'In Phiếu thu (Mẫu 01-TT)' : 'Print Receipt (01-TT)'}</span>
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
};

// ============================================================================
// DISTINCT VIEW 1 (/finance/payments): INCOMING PAYMENT COLLECTIONS & GATEWAY LOGS
// ============================================================================
export const PaymentsCollectionPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const memberMap = useMemo(() => new Map(db.members.map((m) => [m.id, m])), [db.members]);
  const invoiceMap = useMemo(() => new Map(db.invoices.map((i) => [i.id, i])), [db.invoices]);

  const counts = useMemo(
    () => ({
      ALL: db.payments.length,
      SUCCEEDED: db.payments.filter((p) => p.status === 'SUCCEEDED').length,
      PARTIALLY_REFUNDED: db.payments.filter((p) => p.status === 'PARTIALLY_REFUNDED').length,
      REFUNDED: db.payments.filter((p) => p.status === 'REFUNDED').length,
      FAILED: db.payments.filter((p) => p.status === 'FAILED').length,
    }),
    [db.payments],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.payments.filter((p) => {
      if (statusTab !== 'ALL' && p.status !== statusTab) return false;
      if (methodFilter !== 'ALL' && p.method !== methodFilter) return false;
      if (!q) return true;
      const m = memberMap.get(p.memberId);
      const inv = invoiceMap.get(p.invoiceId);
      return (
        p.id.toLowerCase().includes(q) ||
        (inv?.invoiceNumber.toLowerCase().includes(q) ?? false) ||
        (m?.fullName.toLowerCase().includes(q) ?? false) ||
        (m?.memberCode.toLowerCase().includes(q) ?? false)
      );
    });
  }, [db.payments, statusTab, methodFilter, search, memberMap, invoiceMap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const totalGrossFiltered = filtered
    .filter((p) => p.status !== 'FAILED')
    .reduce((sum, p) => sum + p.amountVnd, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono-tabular text-xs uppercase text-[#686D76]">
            {locale === 'vi' ? 'CỔNG THU & ĐỐI SOÁT THANH TOÁN' : 'PAYMENT COLLECTIONS & GATEWAY LOG'}
          </p>
          <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
            {locale === 'vi' ? 'Giao dịch Thu tiền Hội viên' : 'Payment Collections'}
          </h1>
        </div>
        <div className="px-4 py-2 rounded-[10px] bg-white border border-[#E2E4E8] text-xs">
          <span className="text-[#686D76] mr-2">
            {locale === 'vi' ? 'Tổng giá trị tập lọc thành công:' : 'Filtered Successful Total:'}
          </span>
          <span className="font-mono-tabular font-extrabold text-[#17181C]">
            {formatVnd(totalGrossFiltered, locale)}
          </span>
        </div>
      </div>

      <Tabs
        activeId={statusTab}
        onChange={(id) => {
          setStatusTab(id);
          setPage(1);
        }}
        items={[
          { id: 'ALL', label: locale === 'vi' ? 'Tất cả' : 'All', count: counts.ALL },
          { id: 'SUCCEEDED', label: locale === 'vi' ? 'Thành công' : 'Succeeded', count: counts.SUCCEEDED },
          { id: 'PARTIALLY_REFUNDED', label: locale === 'vi' ? 'Hoàn một phần' : 'Partial Refund', count: counts.PARTIALLY_REFUNDED },
          { id: 'REFUNDED', label: locale === 'vi' ? 'Đã hoàn toàn bộ' : 'Refunded', count: counts.REFUNDED },
          { id: 'FAILED', label: locale === 'vi' ? 'Thất bại / Từ chối' : 'Failed / Declined', count: counts.FAILED },
        ]}
      />

      <FilterBar
        activeFilterCount={(search.trim() ? 1 : 0) + (methodFilter !== 'ALL' ? 1 : 0)}
        onResetFilters={() => {
          setSearch('');
          setMethodFilter('ALL');
          setPage(1);
        }}
        resetLabel={locale === 'vi' ? 'Đặt lại' : 'Reset'}
        resultText={
          locale === 'vi' ? `${filtered.length} / ${db.payments.length} giao dịch` : `${filtered.length} / ${db.payments.length}`
        }
      >
        <SearchField
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm mã GD, số hóa đơn, tên hội viên...' : 'Search tx ID, invoice #, member...'}
          className="flex-1 min-w-[220px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Kênh thanh toán' : 'Payment Channel'}
          value={methodFilter}
          onChange={(v) => {
            setMethodFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-56"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả phương thức' : 'All Payment Channels' },
            { value: 'ONLINE_DEMO_SUCCESS', label: formatPaymentMethod('ONLINE_DEMO_SUCCESS', locale) },
            { value: 'BANK_TRANSFER', label: formatPaymentMethod('BANK_TRANSFER', locale) },
            { value: 'CASH', label: formatPaymentMethod('CASH', locale) },
            { value: 'ONLINE_DEMO_FAIL', label: formatPaymentMethod('ONLINE_DEMO_FAIL', locale) },
          ]}
        />
      </FilterBar>

      {paged.length === 0 ? (
        <EmptyState title={locale === 'vi' ? 'Không có giao dịch khớp bộ lọc' : 'No matching payment records'} />
      ) : (
        <Surface className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">{locale === 'vi' ? 'Mã GD / Hóa đơn' : 'Tx / Invoice'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Thời gian' : 'Timestamp'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Hội viên' : 'Member'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Kênh thanh toán' : 'Channel'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Số tiền' : 'Amount'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Trạng thái' : 'Status'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Ghi chú cổng' : 'Gateway Note'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {paged.map((p) => {
                const m = memberMap.get(p.memberId);
                const inv = invoiceMap.get(p.invoiceId);
                return (
                  <tr key={p.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-3 px-4">
                      <p className="font-mono-tabular font-bold text-[#17181C]">{inv?.invoiceNumber ?? p.invoiceId}</p>
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">{p.id}</p>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-[#686D76]">
                      {formatDisplayDateTime(p.createdAt, locale)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#17181C]">{m?.fullName ?? p.memberId}</p>
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">{m?.memberCode}</p>
                    </td>
                    <td className="py-3 px-4 font-medium text-[#17181C]">{formatPaymentMethod(p.method, locale)}</td>
                    <td className="py-3 px-4 font-mono-tabular font-bold">{formatVnd(p.amountVnd, locale)}</td>
                    <td className="py-3 px-4"><StatusBadge status={p.status} locale={locale} /></td>
                    <td className="py-3 px-4 text-[11px] text-[#565B64]">
                      {formatGatewayNote(p.failureReason, p.status, locale)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Surface>
      )}

      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={filtered.length}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
      />
    </div>
  );
};

// ============================================================================
// DISTINCT VIEW 2 (/finance/refunds): REFUND EXECUTION QUEUE & IMMUTABLE LEDGER
// ============================================================================
export const RefundManagementPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [tab, setTab] = useState<'ELIGIBLE' | 'HISTORY'>('ELIGIBLE');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const [refundTarget, setRefundTarget] = useState<{
    paymentId: string;
    invoiceNumber: string;
    memberName: string;
    maxAmount: number;
  } | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const memberMap = useMemo(() => new Map(db.members.map((m) => [m.id, m])), [db.members]);
  const invoiceMap = useMemo(() => new Map(db.invoices.map((i) => [i.id, i])), [db.invoices]);
  const approvalMap = useMemo(() => new Map(db.refundApprovals.map((a) => [a.id, a])), [db.refundApprovals]);

  const eligiblePayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.payments
      .map((p) => {
        const refunded = db.refunds
          .filter((r) => r.paymentId === p.id)
          .reduce((a, b) => a + b.amountVnd, 0);
        return { payment: p, alreadyRefunded: refunded, remaining: p.amountVnd - refunded };
      })
      .filter((row) => {
        if (row.payment.status !== 'SUCCEEDED' && row.payment.status !== 'PARTIALLY_REFUNDED') return false;
        if (row.remaining <= 0) return false;
        if (!q) return true;
        const m = memberMap.get(row.payment.memberId);
        const inv = invoiceMap.get(row.payment.invoiceId);
        return (
          row.payment.id.toLowerCase().includes(q) ||
          (inv?.invoiceNumber.toLowerCase().includes(q) ?? false) ||
          (m?.fullName.toLowerCase().includes(q) ?? false)
        );
      });
  }, [db.payments, db.refunds, search, memberMap, invoiceMap]);

  const refundHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.refunds.filter((r) => {
      if (!q) return true;
      const m = memberMap.get(r.memberId);
      const inv = invoiceMap.get(r.invoiceId);
      return (
        r.id.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        (inv?.invoiceNumber.toLowerCase().includes(q) ?? false) ||
        (m?.fullName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [db.refunds, search, memberMap, invoiceMap]);

  const activeListLength = tab === 'ELIGIBLE' ? eligiblePayments.length : refundHistory.length;
  const totalPages = Math.max(1, Math.ceil(activeListLength / pageSize));
  const pagedEligible = eligiblePayments.slice((page - 1) * pageSize, page * pageSize);
  const pagedHistory = refundHistory.slice((page - 1) * pageSize, page * pageSize);

  const totalRefundedSum = db.refunds.reduce((a, b) => a + b.amountVnd, 0);

  const handleRefund = (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setErrMsg(null);
    try {
      serviceGateway.processRefund(account, {
        paymentId: refundTarget.paymentId,
        amountVnd: Number(amount),
        reason,
      });
      soundEngine.play('payment.success');
      setRefundTarget(null);
      setReason('');
      setTab('HISTORY');
      setPage(1);
      pushToast({
        kind: 'success',
        silent: true,
        title: locale === 'vi' ? 'Đã duyệt & thực hiện hoàn tiền' : 'Refund approved & executed',
      });
    } catch (err) {
      soundEngine.play('action.error');
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        overline={locale === 'vi' ? 'KIỂM SOÁT HOÀN TIỀN & SỔ CÁI TÀI CHÍNH' : 'REFUND CONTROL & IMMUTABLE LEDGER'}
        title={locale === 'vi' ? 'Quản lý Hoàn tiền' : 'Refund Management'}
        subtitle={
          locale === 'vi'
            ? 'Hoàn tiền giới hạn theo số tiền thực thu còn lại; hoàn 100% sẽ chấm dứt gói hội viên tương ứng và giải phóng lịch đặt.'
            : 'Refunds are strictly capped at remaining collected balance; a 100% refund terminates the linked membership.'
        }
        actions={
          <Surface className="px-4 py-2.5 text-xs">
            <span className="text-[#686D76] mr-2">{locale === 'vi' ? 'Tổng tiền đã hoàn:' : 'Total Refunded:'}</span>
            <span className="font-mono-tabular font-extrabold text-[#B42318]">
              -{formatVnd(totalRefundedSum, locale)}
            </span>
          </Surface>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          activeId={tab}
          onChange={(id) => {
            setTab(id as 'ELIGIBLE' | 'HISTORY');
            setPage(1);
          }}
          items={[
            {
              id: 'ELIGIBLE',
              label: locale === 'vi' ? 'Giao dịch đủ điều kiện hoàn' : 'Refundable Payments',
              count: eligiblePayments.length,
            },
            {
              id: 'HISTORY',
              label: locale === 'vi' ? 'Sổ cái hoàn tiền bất biến' : 'Immutable Refund Ledger',
              count: refundHistory.length,
            },
          ]}
        />

        <SearchField
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm hóa đơn, hội viên, lý do hoàn...' : 'Search invoice #, member, reason...'}
          className="w-full sm:w-80"
        />
      </div>

      {tab === 'ELIGIBLE' ? (
        <Surface className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">{locale === 'vi' ? 'Hóa đơn / Kênh' : 'Invoice / Method'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Hội viên' : 'Member'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Thực thu ban đầu' : 'Original Collected'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Đã hoàn trước đó' : 'Prior Refunds'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Hạn mức còn lại' : 'Remaining Cap'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Trạng thái' : 'Status'}</th>
                <th className="py-3 px-4 text-right">{locale === 'vi' ? 'Thao tác' : 'Execute'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {pagedEligible.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6">
                    <EmptyState
                      title={locale === 'vi' ? 'Không có giao dịch đủ điều kiện hoàn tiền' : 'No eligible payments for refund'}
                      description={locale === 'vi' ? 'Mọi giao dịch phù hợp bộ lọc đã được hoàn hết hoặc không có kết quả.' : 'All matching payments are refunded or no filter match.'}
                    />
                  </td>
                </tr>
              ) : (
              pagedEligible.map(({ payment: p, alreadyRefunded, remaining }) => {
                const m = memberMap.get(p.memberId);
                const inv = invoiceMap.get(p.invoiceId);
                return (
                  <tr key={p.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-3 px-4">
                      <p className="font-mono-tabular font-bold">{inv?.invoiceNumber ?? p.invoiceId}</p>
                      <p className="text-[11px] text-[#565B64]">{formatPaymentMethod(p.method, locale)}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#17181C]">{m?.fullName ?? p.memberId}</p>
                      <p className="font-mono-tabular text-[11px] text-[#565B64]">{m?.memberCode}</p>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular">{formatVnd(p.amountVnd, locale)}</td>
                    <td className="py-3 px-4 font-mono-tabular text-[#B42318]">
                      {alreadyRefunded > 0 ? `-${formatVnd(alreadyRefunded, locale)}` : formatVnd(0, locale)}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-bold text-[#15803D]">
                      {formatVnd(remaining, locale)}
                    </td>
                    <td className="py-3 px-4"><StatusBadge status={p.status} locale={locale} /></td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRefundTarget({
                            paymentId: p.id,
                            invoiceNumber: inv?.invoiceNumber ?? p.invoiceId,
                            memberName: m?.fullName ?? p.memberId,
                            maxAmount: remaining,
                          });
                          setAmount(String(remaining));
                          setReason('');
                          setErrMsg(null);
                        }}
                      >
                        <RefreshCcw className="w-3.5 h-3.5" />
                        <span>{locale === 'vi' ? 'Lập phiếu hoàn' : 'Refund'}</span>
                      </Button>
                    </td>
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </Surface>
      ) : (
        <Surface className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">{locale === 'vi' ? 'Mã phiếu hoàn' : 'Refund ID'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Thời gian' : 'Timestamp'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Hội viên / Hóa đơn' : 'Member / Invoice'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Số tiền hoàn' : 'Refund Amount'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Lý do & Phê duyệt' : 'Reason & Approval'}</th>
                <th className="py-3 px-4 text-right">{locale === 'vi' ? 'Chứng từ' : 'Voucher'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {pagedHistory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6">
                    <EmptyState
                      title={locale === 'vi' ? 'Chưa có giao dịch hoàn tiền nào được ghi nhận' : 'No refund transactions recorded yet'}
                      description={locale === 'vi' ? 'Mọi phiếu hoàn tiền đã phê duyệt sẽ xuất hiện bất biến tại sổ cái này.' : 'Approved refunds will appear permanently in this immutable ledger.'}
                    />
                  </td>
                </tr>
              ) : (
              pagedHistory.map((r) => {
                const m = memberMap.get(r.memberId);
                const inv = invoiceMap.get(r.invoiceId);
                const app = approvalMap.get(r.approvalId);
                return (
                  <tr key={r.id}>
                    <td className="py-3 px-4 font-mono-tabular font-bold">{r.id}</td>
                    <td className="py-3 px-4 font-mono-tabular text-[#565B64]">
                      {formatDisplayDateTime(r.createdAt, locale)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#17181C]">{m?.fullName ?? r.memberId}</p>
                      <p className="font-mono-tabular text-[11px] text-[#565B64]">{inv?.invoiceNumber}</p>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-extrabold text-[#B42318]">
                      -{formatVnd(r.amountVnd, locale)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-[#17181C]">{r.reason}</p>
                      {app && (
                        <p className="text-[11px] text-[#15803D] inline-flex items-center gap-1 mt-0.5">
                          <ShieldCheck className="w-3 h-3" />
                          <span>
                            {locale === 'vi' ? 'Đã duyệt:' : 'Approved by:'} {formatActorDisplay(db, app.approvedByStaffId, 'ACCOUNTANT', locale)}
                          </span>
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          openPrintableHtmlDocument(
                            `Phieu-chi-${r.id}`,
                            buildRefundVoucherHtml({
                              voucherNo: r.id,
                              issuedAt: formatDisplayDateTime(r.createdAt, 'vi'),
                              recipientName: m?.fullName ?? r.memberId,
                              memberCode: m?.memberCode ?? '',
                              invoiceNumber: inv?.invoiceNumber ?? r.invoiceId,
                              reason: r.reason,
                              amountVnd: r.amountVnd,
                              approverName: app ? formatActorDisplay(db, app.approvedByStaffId, 'ACCOUNTANT', 'vi') : 'Kế toán trưởng',
                            }),
                            db.governanceConfig,
                          )
                        }
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{locale === 'vi' ? 'In 02-TT' : 'Print'}</span>
                      </Button>
                    </td>
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </Surface>
      )}

      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={activeListLength}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
      />

      <Dialog
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title={locale === 'vi' ? 'Phê duyệt Hoàn tiền (Giới hạn thực thu)' : 'Process Capped Refund'}
        subtitle={refundTarget ? `${refundTarget.invoiceNumber} · ${refundTarget.memberName}` : undefined}
      >
        <form onSubmit={handleRefund} className="space-y-4">
          {errMsg && <ErrorState message={errMsg} />}
          <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8] text-xs space-y-1">
            <p className="text-[#686D76]">
              {locale === 'vi' ? 'Hạn mức hoàn tối đa còn lại:' : 'Remaining Refundable Cap:'}{' '}
              <span className="font-mono-tabular font-bold text-[#17181C]">
                {refundTarget ? formatVnd(refundTarget.maxAmount, locale) : ''}
              </span>
            </p>
            <p className="text-[11px] text-[#686D76]">
              {locale === 'vi'
                ? 'Lưu ý nghiệp vụ: Hoàn tiền mặt được ghi nhận bất biến; hoàn lượt tập không tự động ghi nhận thành hoàn tiền.'
                : 'Rule: Cash refunds create immutable records and are strictly capped by net collected value.'}
            </p>
          </div>
          <Input
            label={locale === 'vi' ? 'Số tiền hoàn (VND)' : 'Refund Amount (VND)'}
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <Input
            label={locale === 'vi' ? 'Lý do hoàn tiền bắt buộc' : 'Required Refund Reason'}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={locale === 'vi' ? 'Ví dụ: Chuyển công tác / Lỗi thu trùng...' : 'e.g., Relocation / Duplicate charge'}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRefundTarget(null)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="danger">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{locale === 'vi' ? 'Duyệt & Thực hiện Hoàn tiền' : 'Approve & Process Refund'}</span>
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

export const ReportsExportPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const kpis = computeOperationalKpis(db);
  const byPlan = computeDisciplineRevenueBreakdown(db);

  const exportCsv = () => {
    downloadCsvUtf8(
      `kinetiq-doi-soat-hoa-don-${db.demoClockIso.slice(0, 10)}.csv`,
      ['Số hóa đơn', 'Mã hội viên', 'Hội viên', 'Giá trị hóa đơn (VND)', 'Đã thu (VND)', 'Đã hoàn (VND)', 'Trạng thái', 'Ngày phát hành'],
      db.invoices.map((i) => {
        const mem = db.members.find((m) => m.id === i.memberId);
        return [
          i.invoiceNumber,
          mem?.memberCode ?? i.memberId,
          mem?.fullName ?? '',
          i.amountVnd,
          i.collectedAmountVnd,
          i.refundedAmountVnd,
          translateStatus(i.status, 'vi'),
          i.issuedAt,
        ];
      }),
    );
    soundEngine.play('action.success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
            {locale === 'vi' ? 'Báo cáo Vận hành & Tài chính Tổng hợp' : 'Live Operational & Financial Reports'}
          </h1>
          <p className="text-xs text-[#686D76]">
            {locale === 'vi'
              ? 'Mọi số liệu được tính trực tiếp từ danh sách hội viên, đặt chỗ, điểm danh, hóa đơn và hoàn tiền.'
              : 'All metrics strictly derived from live records in the shared store.'}
          </p>
        </div>
        <Button variant="solar" onClick={exportCsv}>
          <Download className="w-4 h-4" />
          <span>{locale === 'vi' ? `Xuất toàn bộ ${db.invoices.length} hóa đơn (CSV)` : `Export All ${db.invoices.length} Invoices (CSV)`}</span>
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Hội viên đang hoạt động' : 'Active Members'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold mt-1">{kpis.activeMembersCount}</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tỷ lệ lấp đầy lớp học' : 'Class Fill Rate'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold mt-1">{kpis.classFillRatePercent}%</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tỷ lệ tham gia / Vắng mặt' : 'Attendance vs No-Show'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold mt-1">
            {kpis.attendanceRatePercent}% / {kpis.noShowRatePercent}%
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Doanh thu thực thu ròng' : 'Net Collected Revenue'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold mt-1">{formatVnd(kpis.netCollectedVnd, locale)}</p>
        </Surface>
      </div>

      <Surface className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
            <tr>
              <th className="py-3 px-4">{locale === 'vi' ? 'Gói hội viên' : 'Plan'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Số thẻ phát hành' : 'Memberships Sold'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Doanh thu ròng' : 'Net Collected'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9EAEE]">
            {byPlan.map((row) => {
              const soldCount = db.memberships.filter(
                (ms) => ms.planId === row.planId && ms.status !== 'CANCELLED' && ms.status !== 'PENDING_PAYMENT',
              ).length;
              return (
                <tr key={row.planId}>
                  <td className="py-3 px-4 font-semibold text-[#17181C]">
                    {locale === 'vi' ? row.nameVi : row.nameEn}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular">{soldCount}</td>
                  <td className="py-3 px-4 font-mono-tabular font-bold text-[#15803D]">
                    {formatVnd(row.netCollectedVnd, locale)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Surface>
    </div>
  );
};

export const ManagementAuditPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.auditLogs.filter((a) => {
      if (roleFilter !== 'ALL' && a.actorRole !== roleFilter) return false;
      if (!q) return true;
      return (
        a.action.toLowerCase().includes(q) ||
        a.actorId.toLowerCase().includes(q) ||
        a.entityType.toLowerCase().includes(q) ||
        a.entityId.toLowerCase().includes(q) ||
        (a.reason?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [db.auditLogs, search, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? `Nhật ký Kiểm toán Hệ thống (${filtered.length})` : `System Audit Trail (${filtered.length})`}
        </h1>
        <p className="text-xs text-[#686D76]">
          {locale === 'vi'
            ? 'Lưu vết mọi thao tác thay đổi trạng thái, phân quyền, bảo trì, hoàn tiền và DemoClock.'
            : 'Immutable event log across state transitions, RBAC checks, maintenance, refunds, and DemoClock.'}
        </p>
      </div>

      <Surface className="p-4 flex flex-wrap items-center gap-3">
        <SearchField
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm action, entity, actor, lý do...' : 'Search action, entity, actor...'}
          className="flex-1 min-w-[220px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc theo vai trò' : 'Filter by role'}
          value={roleFilter}
          onChange={(v) => {
            setRoleFilter(v);
            setPage(1);
          }}
          className="w-48"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả vai trò' : 'All Roles' },
            { value: 'MANAGER', label: translateRole('MANAGER', locale) },
            { value: 'RECEPTIONIST', label: translateRole('RECEPTIONIST', locale) },
            { value: 'TRAINER', label: translateRole('TRAINER', locale) },
            { value: 'ACCOUNTANT', label: translateRole('ACCOUNTANT', locale) },
            { value: 'MEMBER', label: translateRole('MEMBER', locale) },
            { value: 'SYSTEM_ADMIN', label: translateRole('SYSTEM_ADMIN', locale) },
            { value: 'PUBLIC', label: translateRole('PUBLIC', locale) },
          ]}
        />
      </Surface>

      <Surface className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
            <tr>
              <th className="py-3 px-4">{locale === 'vi' ? 'Thời gian' : 'Timestamp'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Người thực hiện' : 'Actor'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Thao tác nghiệp vụ' : 'Action'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Đối tượng' : 'Entity'}</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Chi tiết / Lý do' : 'Details / Reason'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9EAEE]">
            {paged.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6">
                  <EmptyState
                    title={locale === 'vi' ? 'Không có bản ghi nhật ký kiểm toán phù hợp' : 'No matching audit log entries'}
                  />
                </td>
              </tr>
            ) : (
            paged.map((a) => (
              <tr key={a.id} className="hover:bg-[#F7F8FA]">
                <td className="py-2.5 px-4 font-mono-tabular whitespace-nowrap">{formatDisplayDateTime(a.timestamp, locale)}</td>
                <td className="py-2.5 px-4">{formatActorDisplay(db, a.actorId, a.actorRole, locale)}</td>
                <td className="py-2.5 px-4 font-semibold text-[#17181C]">{formatAuditAction(a.action, locale)}</td>
                <td className="py-2.5 px-4 text-[#494D56]">{formatEntityType(a.entityType, locale)}</td>
                <td className="py-2.5 px-4 text-[#565B64]">
                  {a.reason ??
                    (a.previousState || a.newState
                      ? `${a.previousState ? translateStatus(a.previousState, locale) : '—'} → ${a.newState ? translateStatus(a.newState, locale) : '—'}`
                      : '—')}
                </td>
              </tr>
            ))
            )}
          </tbody>
        </table>
      </Surface>

      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={filtered.length}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
      />
    </div>
  );
};

export const ManagementNotificationsPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.notifications.filter((n) => {
      if (catFilter !== 'ALL' && n.category !== catFilter) return false;
      if (!q) return true;
      return (
        n.titleVi.toLowerCase().includes(q) ||
        n.bodyVi.toLowerCase().includes(q) ||
        n.recipientActorId.toLowerCase().includes(q)
      );
    });
  }, [db.notifications, search, catFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
        {locale === 'vi' ? `Nhật ký Thông báo Vận hành (${filtered.length})` : `Operational Notifications Log (${filtered.length})`}
      </h1>
      <Surface className="p-4 flex flex-wrap items-center gap-3">
        <SearchField
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm tiêu đề, nội dung, người nhận...' : 'Search notification...'}
          className="flex-1 min-w-[220px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc theo nhóm thông báo' : 'Filter by category'}
          value={catFilter}
          onChange={(v) => {
            setCatFilter(v);
            setPage(1);
          }}
          className="w-48"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả nhóm' : 'All Categories' },
            { value: 'BOOKING', label: formatNotificationCategory('BOOKING', locale) },
            { value: 'WAITLIST', label: formatNotificationCategory('WAITLIST', locale) },
            { value: 'MEMBERSHIP', label: formatNotificationCategory('MEMBERSHIP', locale) },
            { value: 'SCHEDULE', label: formatNotificationCategory('SCHEDULE', locale) },
            { value: 'MAINTENANCE', label: formatNotificationCategory('MAINTENANCE', locale) },
            { value: 'BILLING', label: formatNotificationCategory('BILLING', locale) },
            { value: 'SYSTEM', label: formatNotificationCategory('SYSTEM', locale) },
          ]}
        />
      </Surface>

      <Surface className="divide-y divide-[#E9EAEE]">
        {paged.map((n) => (
          <div key={n.id} className="p-4 flex items-center justify-between gap-4 text-xs">
            <div>
              <p className="text-[11px] font-semibold text-[#686D76]">
                {formatNotificationCategory(n.category, locale)} · {formatActorDisplay(db, n.recipientActorId, undefined, locale)}
              </p>
              <p className="font-semibold text-[#17181C] mt-0.5">{locale === 'vi' ? n.titleVi : n.titleEn}</p>
              <p className="text-[#686D76]">{locale === 'vi' ? n.bodyVi : n.bodyEn}</p>
            </div>
            <span className="font-mono-tabular text-[#686D76] shrink-0">
              {formatDisplayDateTime(n.createdAt, locale)}
            </span>
          </div>
        ))}
      </Surface>

      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={filtered.length}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
      />
    </div>
  );
};
