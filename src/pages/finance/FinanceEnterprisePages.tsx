import React, { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Download, FileSpreadsheet, Printer, Receipt } from 'lucide-react';
import {
  computeCashAndBankBooks,
  computeDeferredRevenueSchedule,
  computeVatTaxDeclarationSummary,
} from '../../domains/reporting/enterpriseAnalytics';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatVnd,
  getVnDateKey,
} from '../../domains/shared/time';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { formatActorDisplay, formatPaymentMethod } from '../../shared/i18n/displayFormatters';
import {
  buildAccountingBookHtml,
  buildVatInvoiceHtml,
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
  Pagination,
  StatusBadge,
  Surface,
  Tabs,
  useToastStore,
} from '../../shared/ui/Primitives';

export const FinanceAccountingBooksPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [tab, setTab] = useState<'CASH' | 'BANK' | 'CLOSING'>('CASH');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 18;

  // Closing modal
  const [closeLabel, setCloseLabel] = useState(`Chốt sổ đối soát kỳ đến ${getVnDateKey(db.demoClockIso)}`);
  const [closeFrom, setCloseFrom] = useState(getVnDateKey(db.demoClockIso));
  const [closeTo, setCloseTo] = useState(getVnDateKey(db.demoClockIso));
  const [closeNote, setCloseNote] = useState('');
  const [closeErr, setCloseErr] = useState<string | null>(null);

  const books = useMemo(
    () => computeCashAndBankBooks(db, { dateFrom: dateFrom || undefined, dateTo: dateTo || undefined }),
    [db, dateFrom, dateTo],
  );

  const activeRows = tab === 'CASH' ? books.cashRows : books.bankRows;
  const totalPages = Math.max(1, Math.ceil(activeRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = activeRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const exportBookCsv = () => {
    const isCash = tab === 'CASH';
    downloadCsvUtf8(
      isCash ? 'so-quy-tien-mat-S07-DN.csv' : 'so-tien-gui-ngan-hang-S08-DN.csv',
      ['Ngày ghi sổ', 'Số chứng từ', 'Diễn giải nghiệp vụ', 'Hình thức', 'Khách hàng', 'Thu vào (VND)', 'Chi ra (VND)', 'Tồn lũy kế (VND)'],
      activeRows.map((r) => [
        r.date,
        r.refNo,
        r.description,
        formatPaymentMethod(r.method, 'vi'),
        r.memberName,
        r.inVnd,
        r.outVnd,
        r.balanceVnd,
      ]),
    );
    soundEngine.play('action.success');
    pushToast({ kind: 'success', title: 'Đã xuất sổ kế toán (UTF-8 Excel)' });
  };

  const printBook = () => {
    const isCash = tab === 'CASH';
    openPrintableHtmlDocument(
      isCash ? 'So-Quy-Tien-Mat-S07-DN' : 'So-Tien-Gui-Ngan-Hang-S08-DN',
      buildAccountingBookHtml({
        bookTitle: isCash ? 'SỔ QUỸ TIỀN MẶT' : 'SỔ TIỀN GỬI NGÂN HÀNG & CỔNG THANH TOÁN',
        bookCode: isCash ? 'Mẫu số S07-DN (Thông tư 200/2014/TT-BTC)' : 'Mẫu số S08-DN (Thông tư 200/2014/TT-BTC)',
        periodLabel: dateFrom || dateTo ? `${dateFrom || 'Đầu kỳ'} đến ${dateTo || 'Hiện tại'}` : 'Toàn bộ phát sinh',
        rows: activeRows.slice(0, 120),
      }),
    );
  };

  const submitClosing = (e: React.FormEvent) => {
    e.preventDefault();
    setCloseErr(null);
    try {
      serviceGateway.closeAccountingPeriod(account, {
        periodLabel: closeLabel,
        dateFrom: closeFrom,
        dateTo: closeTo,
        note: closeNote,
      });
      soundEngine.play('action.success');
      setCloseNote('');
      pushToast({ kind: 'success', title: 'Đã chốt sổ và đối soát kỳ kế toán thành công' });
    } catch (err) {
      soundEngine.play('action.error');
      setCloseErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'SỔ SÁCH KẾ TOÁN DOANH NGHIỆP' : 'CORPORATE ACCOUNTING BOOKS'}
        title={locale === 'vi' ? 'Sổ Quỹ Tiền mặt (S07-DN), Ngân hàng (S08-DN) & Chốt sổ' : 'Cash Book, Bank Book & Period Closing'}
        subtitle={
          locale === 'vi'
            ? 'Tổng hợp tự động toàn bộ chứng từ thu và phiếu chi hoàn tiền theo đúng chuẩn mẫu biểu Thông tư 200/2014/TT-BTC.'
            : 'Automated chronological cash and bank ledgers linked directly to invoices and refunds.'
        }
        actions={
          tab !== 'CLOSING' ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={printBook}>
                <Printer className="w-3.5 h-3.5" />
                <span>In sổ A4</span>
              </Button>
              <Button size="sm" variant="solar" onClick={exportBookCsv}>
                <Download className="w-3.5 h-3.5" />
                <span>Xuất Excel (CSV)</span>
              </Button>
            </div>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">Tồn quỹ tiền mặt (S07-DN)</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-1">
            {formatVnd(books.cashTotals.closingVnd, locale)}
          </p>
          <p className="text-[11px] font-mono-tabular text-[#565B64] mt-1">
            Thu: {formatVnd(books.cashTotals.inVnd, locale)} · Chi: {formatVnd(books.cashTotals.outVnd, locale)}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">Tồn tiền gửi & Cổng ĐT (S08-DN)</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-1">
            {formatVnd(books.bankTotals.closingVnd, locale)}
          </p>
          <p className="text-[11px] font-mono-tabular text-[#565B64] mt-1">
            Thu: {formatVnd(books.bankTotals.inVnd, locale)} · Chi: {formatVnd(books.bankTotals.outVnd, locale)}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">Tổng dòng tiền ròng hợp nhất</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#15803D] mt-1">
            {formatVnd(books.cashTotals.closingVnd + books.bankTotals.closingVnd, locale)}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">Số kỳ đã chốt sổ đối soát</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-1">
            {(db.accountingClosings ?? []).length}
          </p>
        </Surface>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <Tabs
          activeId={tab}
          onChange={(id) => {
            setTab(id as 'CASH' | 'BANK' | 'CLOSING');
            setPage(1);
          }}
          items={[
            { id: 'CASH', label: 'Sổ Quỹ Tiền mặt (S07-DN)', count: books.cashRows.length },
            { id: 'BANK', label: 'Sổ Ngân hàng & VietQR (S08-DN)', count: books.bankRows.length },
            { id: 'CLOSING', label: 'Chốt sổ & Đối soát kỳ', count: (db.accountingClosings ?? []).length },
          ]}
        />
        {tab !== 'CLOSING' && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-40">
              <Input label="Từ ngày" type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} />
            </div>
            <div className="w-40">
              <Input label="Đến ngày" type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} />
            </div>
            {(dateFrom || dateTo) && (
              <Button size="sm" variant="ghost" onClick={() => { setDateFrom(''); setDateTo(''); setPage(1); }}>
                Xóa lọc
              </Button>
            )}
          </div>
        )}
      </div>

      {tab !== 'CLOSING' ? (
        <div className="space-y-4">
          <Surface className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
                <tr>
                  <th className="py-3 px-4">Ngày ghi sổ</th>
                  <th className="py-3 px-4">Số chứng từ</th>
                  <th className="py-3 px-4">Diễn giải nghiệp vụ</th>
                  <th className="py-3 px-4">Hình thức</th>
                  <th className="py-3 px-4 text-right">Thu vào</th>
                  <th className="py-3 px-4 text-right">Chi hoàn</th>
                  <th className="py-3 px-4 text-right">Tồn lũy kế</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAEE]">
                {pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6">
                      <EmptyState title="Không có phát sinh trong khoảng ngày đã chọn" />
                    </td>
                  </tr>
                ) : (
                  pagedRows.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F7F8FA]">
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">{r.date}</td>
                      <td className="py-3 px-4 font-mono-tabular font-bold">{r.refNo}</td>
                      <td className="py-3 px-4">{r.description}</td>
                      <td className="py-3 px-4 text-[#565B64]">{formatPaymentMethod(r.method, locale)}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-[#15803D] font-semibold">
                        {r.inVnd > 0 ? formatVnd(r.inVnd, locale) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-[#B42318] font-semibold">
                        {r.outVnd > 0 ? `-${formatVnd(r.outVnd, locale)}` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#17181C]">
                        {formatVnd(r.balanceVnd, locale)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Surface>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalItems={activeRows.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Surface className="lg:col-span-5 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#17181C]" />
              <h2 className="font-bold text-sm text-[#17181C]">Chốt sổ & Khóa đối soát kỳ kế toán mới</h2>
            </div>
            {closeErr && <ErrorState message={closeErr} />}
            <form onSubmit={submitClosing} className="space-y-3.5 text-xs">
              <Input label="Tên kỳ đối soát" value={closeLabel} onChange={(e) => setCloseLabel(e.target.value)} required />
              <div className="grid grid-cols-2 gap-3">
                <Input label="Từ ngày" type="date" value={closeFrom} onChange={(e) => setCloseFrom(e.target.value)} required />
                <Input label="Đến ngày" type="date" value={closeTo} onChange={(e) => setCloseTo(e.target.value)} required />
              </div>
              <Input
                label="Ghi chú biên bản đối soát"
                value={closeNote}
                onChange={(e) => setCloseNote(e.target.value)}
                placeholder="VD: Đã khớp sao kê ngân hàng và quỹ quầy lễ tân..."
              />
              <Button type="submit" variant="solar" className="w-full">
                <CheckCircle2 className="w-4 h-4" />
                <span>Xác nhận Chốt sổ Kỳ Kế toán</span>
              </Button>
            </form>
          </Surface>

          <Surface className="lg:col-span-7 divide-y divide-[#E9EAEE]">
            <div className="p-4 border-b border-[#E9EAEE] font-bold text-sm text-[#17181C]">
              Lịch sử Kỳ đã chốt sổ ({(db.accountingClosings ?? []).length})
            </div>
            {(db.accountingClosings ?? []).map((cls) => (
              <div key={cls.id} className="p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#17181C]">{cls.periodLabel}</span>
                  <span className="font-mono-tabular text-[11px] text-[#565B64]">
                    {formatDisplayDateTime(cls.closedAt, locale)}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-tabular">
                  <div className="p-2 rounded bg-[#F7F8FA]">
                    <div className="text-[10px] text-[#686D76]">Tiền mặt</div>
                    <div className="font-bold">{formatVnd(cls.cashCollectedVnd, locale)}</div>
                  </div>
                  <div className="p-2 rounded bg-[#F7F8FA]">
                    <div className="text-[10px] text-[#686D76]">VietQR</div>
                    <div className="font-bold">{formatVnd(cls.bankTransferCollectedVnd, locale)}</div>
                  </div>
                  <div className="p-2 rounded bg-[#F7F8FA]">
                    <div className="text-[10px] text-[#686D76]">Cổng điện tử</div>
                    <div className="font-bold">{formatVnd(cls.onlineCollectedVnd, locale)}</div>
                  </div>
                  <div className="p-2 rounded bg-[#E8F5EB]">
                    <div className="text-[10px] text-[#15803D]">Thực thu ròng</div>
                    <div className="font-bold text-[#15803D]">{formatVnd(cls.netCollectedVnd, locale)}</div>
                  </div>
                </div>
                <p className="text-[#565B64]">
                  {cls.note} · Người chốt: {formatActorDisplay(db, cls.closedByActorId, 'ACCOUNTANT', locale)} ({cls.transactionCount} giao dịch)
                </p>
              </div>
            ))}
          </Surface>
        </div>
      )}
    </div>
  );
};

export const FinanceTaxAndDeferredPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [tab, setTab] = useState<'VAT' | 'DEFERRED'>('VAT');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [issueOpen, setIssueOpen] = useState(false);
  const [invoiceId, setInvoiceId] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [taxCode, setTaxCode] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [vatRate, setVatRate] = useState<'8' | '10'>('8');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const deferred = useMemo(() => computeDeferredRevenueSchedule(db), [db]);
  const vatList = useMemo(() => db.vatInvoices ?? [], [db.vatInvoices]);
  const issuedInvoiceIds = useMemo(
    () => new Set(vatList.filter((v) => v.status === 'ISSUED').map((v) => v.invoiceId)),
    [vatList],
  );
  const eligibleInvoices = useMemo(
    () =>
      db.invoices
        .filter((i) => (i.status === 'PAID' || i.status === 'PARTIALLY_REFUNDED') && !issuedInvoiceIds.has(i.id))
        .slice(0, 80),
    [db.invoices, issuedInvoiceIds],
  );

  const invMap = useMemo(() => new Map(db.invoices.map((i) => [i.id, i])), [db.invoices]);

  const totalPages = Math.max(1, Math.ceil(deferred.rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedDeferred = deferred.rows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const submitVat = (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      const rec = serviceGateway.issueVatInvoice(account, {
        invoiceId,
        buyerCompanyName: companyName,
        taxCode,
        buyerAddress,
        buyerEmail,
        vatRatePercent: Number(vatRate) as 8 | 10,
      });
      soundEngine.play('action.success');
      setIssueOpen(false);
      setCompanyName('');
      setTaxCode('');
      setBuyerAddress('');
      setBuyerEmail('');
      pushToast({
        kind: 'success',
        title: `Đã xuất Hóa đơn GTGT số ${rec.vatInvoiceNumber}`,
        detail: rec.buyerCompanyName,
      });
    } catch (err) {
      soundEngine.play('action.error');
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const exportVatCsv = () => {
    downloadCsvUtf8(
      'bang-ke-hoa-don-VAT-dau-ra.csv',
      ['Ký hiệu', 'Số hóa đơn GTGT', 'Ngày lập', 'Tên đơn vị mua hàng', 'Mã số thuế', 'Tiền trước thuế', 'Thuế suất (%)', 'Tiền thuế GTGT', 'Tổng thanh toán'],
      vatList.map((v) => [
        v.serial,
        v.vatInvoiceNumber,
        v.issuedAt.slice(0, 10),
        v.buyerCompanyName,
        v.taxCode,
        v.preTaxAmountVnd,
        v.vatRatePercent,
        v.vatAmountVnd,
        v.totalAmountVnd,
      ]),
    );
    soundEngine.play('action.success');
    pushToast({ kind: 'success', title: 'Đã xuất bảng kê hóa đơn GTGT (CSV)' });
  };

  const exportDeferredCsv = () => {
    downloadCsvUtf8(
      'phan-bo-doanh-thu-TK3387-TK5113.csv',
      ['Mã hội viên', 'Hội viên', 'Gói tập', 'Ngày bắt đầu', 'Ngày kết thúc', 'Thực thu ròng', 'Tiến độ (%)', 'Đã ghi nhận TK 5113', 'Chờ phân bổ TK 3387'],
      deferred.rows.map((r) => [
        r.memberCode,
        r.memberName,
        r.planNameVi,
        r.startsAt.slice(0, 10),
        r.endsAt.slice(0, 10),
        r.collectedAmountVnd,
        r.elapsedPercent,
        r.recognizedRevenueVnd,
        r.deferredRevenueVnd,
      ]),
    );
    soundEngine.play('action.success');
    pushToast({ kind: 'success', title: 'Đã xuất bảng phân bổ doanh thu TK 3387/5113 (CSV)' });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'THUẾ GTGT & DOANH THU CHỜ PHÂN BỔ' : 'TAX & DEFERRED REVENUE'}
        title={
          locale === 'vi'
            ? 'Hóa đơn GTGT Đầu ra (VAT) & Phân bổ Doanh thu (TK 3387 / 5113)'
            : 'VAT E-Invoices & Deferred Revenue Schedule'
        }
        subtitle={
          locale === 'vi'
            ? 'Quản lý hóa đơn đỏ cho khách doanh nghiệp (thuế suất 8%/10%) và theo dõi doanh thu thực hiện vs chưa thực hiện của từng gói hội viên.'
            : 'Manage corporate VAT e-invoices and recognize membership revenue over contract duration.'
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {tab === 'VAT' ? (
              <>
                <Button size="sm" variant="outline" onClick={exportVatCsv}>
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Xuất bảng kê VAT</span>
                </Button>
                <Button
                  size="sm"
                  variant="solar"
                  onClick={() => {
                    setInvoiceId(eligibleInvoices[0]?.id ?? '');
                    setErrMsg(null);
                    setIssueOpen(true);
                  }}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>+ Xuất Hóa đơn GTGT mới</span>
                </Button>
              </>
            ) : (
              <Button size="sm" variant="solar" onClick={exportDeferredCsv}>
                <Download className="w-3.5 h-3.5" />
                <span>Xuất bảng phân bổ CSV</span>
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">Doanh thu đã ghi nhận (TK 5113)</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#15803D] mt-1">
            {formatVnd(deferred.totalRecognizedVnd, locale)}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">Doanh thu chưa thực hiện (TK 3387)</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#92400E] mt-1">
            {formatVnd(deferred.totalDeferredVnd, locale)}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">Tổng thuế GTGT đầu ra đã xuất</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-1">
            {formatVnd(vatList.reduce((s, v) => s + v.vatAmountVnd, 0), locale)}
          </p>
        </Surface>
      </div>

      <Tabs
        activeId={tab}
        onChange={(id) => {
          setTab(id as 'VAT' | 'DEFERRED');
          setPage(1);
        }}
        items={[
          { id: 'VAT', label: 'Bảng kê Hóa đơn GTGT Đầu ra', count: vatList.length },
          { id: 'DEFERRED', label: 'Phân bổ Doanh thu (TK 3387 → 5113)', count: deferred.rows.length },
        ]}
      />

      {tab === 'VAT' ? (
        <div className="space-y-4">
          {(() => {
            const vatSum = computeVatTaxDeclarationSummary(db);
            return (
              <Surface className="p-4 bg-[#F8F7F4] border-[#E5E3DD] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <p className="text-[#565B64]">Nhóm thuế suất 8% (01/GTGT)</p>
                  <p className="font-mono-tabular font-bold text-[#17181C] mt-0.5">
                    DT: {formatVnd(vatSum.rate8PreTaxVnd, locale)}
                  </p>
                  <p className="font-mono-tabular text-[11px] text-[#15803D]">
                    Thuế GTGT: {formatVnd(vatSum.rate8VatVnd, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-[#565B64]">Nhóm thuế suất 10% (01/GTGT)</p>
                  <p className="font-mono-tabular font-bold text-[#17181C] mt-0.5">
                    DT: {formatVnd(vatSum.rate10PreTaxVnd, locale)}
                  </p>
                  <p className="font-mono-tabular text-[11px] text-[#15803D]">
                    Thuế GTGT: {formatVnd(vatSum.rate10VatVnd, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-[#565B64]">Tổng thuế đầu ra phải kê khai</p>
                  <p className="font-mono-tabular font-extrabold text-sm text-[#17181C] mt-0.5">
                    {formatVnd(vatSum.totalOutputVatVnd, locale)}
                  </p>
                  <p className="text-[11px] text-[#565B64]">{vatSum.issuedCount} HĐ hợp lệ</p>
                </div>
                <div>
                  <p className="text-[#565B64]">Hóa đơn đã thu chưa xuất VAT</p>
                  <p className="font-mono-tabular font-extrabold text-sm text-[#92400E] mt-0.5">
                    {vatSum.pendingInvoicesCount} hóa đơn
                  </p>
                  <p className="text-[11px] text-[#565B64]">Sẵn sàng phát hành 01/GTGT</p>
                </div>
              </Surface>
            );
          })()}
          <Surface className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">Ký hiệu / Số HĐ</th>
                <th className="py-3 px-4">Đơn vị mua hàng & MST</th>
                <th className="py-3 px-4 text-right">Trước thuế</th>
                <th className="py-3 px-4 text-center">Thuế suất</th>
                <th className="py-3 px-4 text-right">Tiền thuế GTGT</th>
                <th className="py-3 px-4 text-right">Tổng tiền</th>
                <th className="py-3 px-4">Trạng thái</th>
                <th className="py-3 px-4 text-right">In HĐ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {vatList.map((v) => {
                const srcInv = invMap.get(v.invoiceId);
                return (
                  <tr key={v.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-3 px-4 font-mono-tabular">
                      <p className="font-bold text-[#17181C]">{v.vatInvoiceNumber}</p>
                      <p className="text-[11px] text-[#686D76]">{v.serial} · {formatDisplayDate(v.issuedAt, locale)}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#17181C]">{v.buyerCompanyName}</p>
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">MST: {v.taxCode} · {v.buyerEmail}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{formatVnd(v.preTaxAmountVnd, locale)}</td>
                    <td className="py-3 px-4 text-center font-mono-tabular">{v.vatRatePercent}%</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{formatVnd(v.vatAmountVnd, locale)}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-bold">{formatVnd(v.totalAmountVnd, locale)}</td>
                    <td className="py-3 px-4"><StatusBadge status={v.status} locale={locale} /></td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          openPrintableHtmlDocument(
                            `HD-GTGT-${v.vatInvoiceNumber}`,
                            buildVatInvoiceHtml({
                              serial: v.serial,
                              invoiceNo: v.vatInvoiceNumber,
                              issuedAt: formatDisplayDate(v.issuedAt, 'vi'),
                              buyerCompany: v.buyerCompanyName,
                              taxCode: v.taxCode,
                              buyerAddress: v.buyerAddress,
                              buyerEmail: v.buyerEmail,
                              description: srcInv?.descriptionVi ?? 'Dịch vụ tập luyện thể thao KINETIQ',
                              preTaxAmountVnd: v.preTaxAmountVnd,
                              vatRatePercent: v.vatRatePercent,
                              vatAmountVnd: v.vatAmountVnd,
                              totalAmountVnd: v.totalAmountVnd,
                            }),
                          )
                        }
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>In</span>
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </Surface>
        </div>
      ) : (
        <div className="space-y-4">
          <Surface className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
                <tr>
                  <th className="py-3 px-4">Hội viên</th>
                  <th className="py-3 px-4">Gói dịch vụ</th>
                  <th className="py-3 px-4">Thời hạn hợp đồng</th>
                  <th className="py-3 px-4 text-center">Tiến độ</th>
                  <th className="py-3 px-4 text-right">Thực thu ròng</th>
                  <th className="py-3 px-4 text-right">Đã ghi nhận (5113)</th>
                  <th className="py-3 px-4 text-right">Chờ phân bổ (3387)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAEE]">
                {pagedDeferred.map((r) => (
                  <tr key={r.membershipId} className="hover:bg-[#F7F8FA]">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#17181C]">{r.memberName}</p>
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">{r.memberCode}</p>
                    </td>
                    <td className="py-3 px-4">{r.planNameVi}</td>
                    <td className="py-3 px-4 font-mono-tabular text-[#565B64]">
                      {formatDisplayDate(r.startsAt, locale)} → {formatDisplayDate(r.endsAt, locale)}
                    </td>
                    <td className="py-3 px-4 text-center font-mono-tabular">{r.elapsedPercent}%</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{formatVnd(r.collectedAmountVnd, locale)}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#15803D]">
                      {formatVnd(r.recognizedRevenueVnd, locale)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#92400E]">
                      {formatVnd(r.deferredRevenueVnd, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Surface>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalItems={deferred.rows.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      )}

      <Dialog
        open={issueOpen}
        onClose={() => setIssueOpen(false)}
        title="Phát hành Hóa đơn Giá trị Gia tăng (VAT)"
      >
        <form onSubmit={submitVat} className="space-y-3.5 text-xs">
          {errMsg && <ErrorState message={errMsg} />}
          <SelectField
            label="Chọn hóa đơn gốc đã thanh toán"
            value={invoiceId}
            onChange={setInvoiceId}
            searchable
            options={eligibleInvoices.map((inv) => ({
              value: inv.id,
              label: `${inv.invoiceNumber} — ${formatVnd(inv.collectedAmountVnd, 'vi')}`,
              description: inv.descriptionVi,
            }))}
          />
          <Input label="Tên đơn vị mua hàng" value={companyName} onChange={(e) => setCompanyName(e.target.value)} required placeholder="Công ty TNHH..." />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Mã số thuế" value={taxCode} onChange={(e) => setTaxCode(e.target.value)} required placeholder="0314567891" />
            <SelectField
              label="Thuế suất GTGT"
              value={vatRate}
              onChange={(v) => setVatRate(v as '8' | '10')}
              options={[
                { value: '8', label: '8% (Mức thuế ưu đãi)' },
                { value: '10', label: '10% (Mức thuế tiêu chuẩn)' },
              ]}
            />
          </div>
          <Input label="Địa chỉ xuất hóa đơn" value={buyerAddress} onChange={(e) => setBuyerAddress(e.target.value)} required />
          <Input label="Email nhận hóa đơn điện tử" type="email" value={buyerEmail} onChange={(e) => setBuyerEmail(e.target.value)} required />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setIssueOpen(false)}>Hủy</Button>
            <Button type="submit" variant="solar">Xuất Hóa đơn GTGT</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
