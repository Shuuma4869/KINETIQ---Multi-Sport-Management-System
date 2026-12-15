import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { formatDisplayDate, formatDisplayDateTime, formatVnd } from '../../domains/shared/time';
import { AccountStatus, LeadStatus } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  SearchField,
  Select,
  StatusBadge,
  Surface,
  Tabs,
  useToastStore,
} from '../../shared/ui/Primitives';

// ===========================================================================
// 1. MEMBERS LIST PAGE (600+ seeded members with search/filter/sort/paging)
// ===========================================================================
export const MembersListPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AccountStatus>('ALL');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);

  // Create form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return db.members.filter((m) => {
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.phone.includes(q) ||
        m.email.toLowerCase().includes(q)
      );
    });
  }, [db.members, query, statusFilter]);

  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const slice = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      const m = serviceGateway.createMember(account, {
        fullName,
        phone,
        email,
        gender: 'OTHER',
        dateOfBirth: '1996-01-01',
        address: 'TP. Hồ Chí Minh',
        preferredDisciplineIds: ['disc_gym'],
      });
      setCreateOpen(false);
      setFullName('');
      setPhone('');
      setEmail('');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã tạo hội viên mới' : 'Member created',
        detail: m.memberCode,
      });
      navigate(`/management/members/${m.id}`);
    } catch (err) {
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
            {locale === 'vi' ? 'Quản lý Hội viên (360°)' : 'Members Directory (360°)'}
          </h1>
          <p className="text-xs text-[#686D76] font-mono-tabular">
            {db.members.length} {locale === 'vi' ? 'hồ sơ trong cơ sở dữ liệu dùng chung' : 'records in shared store'}
          </p>
        </div>
        <Button variant="solar" onClick={() => setCreateOpen(true)}>
          {locale === 'vi' ? '+ Tạo hội viên mới' : '+ Create Member'}
        </Button>
      </div>

      <Surface className="p-4 flex flex-col sm:flex-row gap-3">
        <SearchField
          value={query}
          onChange={(v) => {
            setQuery(v);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm theo tên, mã KNTQ, SĐT hoặc email...' : 'Search name, KNTQ code, phone, email...'}
          className="flex-1"
        />
        <Select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'ALL' | AccountStatus);
            setPage(1);
          }}
          className="sm:w-48"
        >
          <option value="ALL">{locale === 'vi' ? 'Tất cả trạng thái' : 'All statuses'}</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="SUSPENDED">SUSPENDED</option>
        </Select>
      </Surface>

      <Surface className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Họ tên' : 'Member'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Liên hệ' : 'Contact'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Trạng thái' : 'Status'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Gói hiện có' : 'Memberships'}</th>
                <th className="py-3 px-4 text-right">{locale === 'vi' ? 'Thao tác' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {slice.map((m) => {
                const activeMs = db.memberships.filter(
                  (ms) => ms.memberId === m.id && ms.status === 'ACTIVE',
                );
                return (
                  <tr key={m.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-3 px-4 font-mono-tabular font-bold">{m.memberCode}</td>
                    <td className="py-3 px-4 font-semibold text-[#17181C]">{m.fullName}</td>
                    <td className="py-3 px-4 text-[#686D76]">
                      <div className="font-mono-tabular">{m.phone}</div>
                      <div className="text-[11px]">{m.email}</div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={m.status} locale={locale} />
                    </td>
                    <td className="py-3 px-4 font-mono-tabular">
                      {activeMs.length > 0
                        ? activeMs.map((ms) => (locale === 'vi' ? ms.planNameSnapshotVi : ms.planNameSnapshotEn)).join(', ')
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        to={`/management/members/${m.id}`}
                        className="font-semibold text-[#17181C] hover:underline"
                      >
                        360° →
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-[#E9EAEE]">
          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      </Surface>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={locale === 'vi' ? 'Tạo hồ sơ hội viên mới' : 'Create Member Profile'}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {errMsg && <ErrorState message={errMsg} />}
          <Input label={locale === 'vi' ? 'Họ và tên' : 'Full name'} value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          <Input label={locale === 'vi' ? 'Số điện thoại' : 'Phone'} value={phone} onChange={(e) => setPhone(e.target.value)} required />
          <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setCreateOpen(false)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button variant="solar" type="submit">
              {locale === 'vi' ? 'Tạo hội viên' : 'Create'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

// ===========================================================================
// 2. MEMBER 360 DETAIL PAGE
// ===========================================================================
export const MemberDetailPage: React.FC = () => {
  const { id } = useParams();
  const location = useLocation();
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  const portalBase = location.pathname.startsWith('/reception') ? '/reception' : '/management';
  const [tab, setTab] = useState('overview');
  const [adjustOpen, setAdjustOpen] = useState<{ bucketId: string } | null>(null);
  const [delta, setDelta] = useState('1');
  const [reason, setReason] = useState('');
  const [noteInput, setNoteInput] = useState('');

  const member = db.members.find((m) => m.id === id);
  if (!member) return <EmptyState title="Member not found" />;

  const overview = serviceGateway.getMemberOverview(account, member.id);

  const handleFreeze = (msId: string) => {
    try {
      const res = serviceGateway.freezeMembership(account, msId, 'Manager initiated freeze');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã bảo lưu gói hội viên' : 'Membership frozen',
        detail: `${res.affectedBookingIds.length} ${locale === 'vi' ? 'lịch đã được giải phóng' : 'upcoming bookings released'}`,
      });
    } catch (err) {
      pushToast({ kind: 'error', title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err) });
    }
  };

  const handleResume = (msId: string) => {
    try {
      serviceGateway.resumeMembership(account, msId);
      pushToast({ kind: 'success', title: locale === 'vi' ? 'Đã kích hoạt lại gói & cộng bù ngày' : 'Membership resumed & extended' });
    } catch (err) {
      pushToast({ kind: 'error', title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err) });
    }
  };

  const handleAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustOpen) return;
    try {
      serviceGateway.adjustEntitlementBalance(account, adjustOpen.bucketId, Number(delta), reason);
      setAdjustOpen(null);
      setReason('');
      pushToast({ kind: 'success', title: locale === 'vi' ? 'Đã điều chỉnh lượt tập trên sổ cái' : 'Credits adjusted on ledger' });
    } catch (err) {
      pushToast({ kind: 'error', title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err) });
    }
  };

  return (
    <div className="space-y-6">
      <Link to={`${portalBase}/members`} className="text-xs font-semibold text-[#686D76] hover:text-[#17181C]">
        ← {locale === 'vi' ? 'Danh sách hội viên' : 'Members list'}
      </Link>

      <Surface className="p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-xs font-bold text-[#17181C]">{member.memberCode}</span>
            <StatusBadge status={member.status} locale={locale} />
          </div>
          <h1 className="font-display font-extrabold text-2xl text-[#17181C] mt-1">{member.fullName}</h1>
          <p className="text-xs text-[#686D76] font-mono-tabular">
            {member.phone} · {member.email} · QR: {member.qrToken}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              serviceGateway.updateMemberProfile(account, member.id, {
                status: member.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
              })
            }
          >
            {member.status === 'ACTIVE'
              ? locale === 'vi'
                ? 'Tạm khóa tài khoản'
                : 'Suspend'
              : locale === 'vi'
                ? 'Mở khóa tài khoản'
                : 'Activate'}
          </Button>
        </div>
      </Surface>

      <Tabs
        activeId={tab}
        onChange={setTab}
        items={[
          { id: 'overview', label: locale === 'vi' ? 'Tổng quan' : 'Overview' },
          { id: 'memberships', label: locale === 'vi' ? 'Gói & Sổ cái' : 'Memberships', count: overview.memberships.length },
          { id: 'bookings', label: locale === 'vi' ? 'Đặt chỗ' : 'Bookings', count: overview.bookings.length },
          { id: 'attendance', label: locale === 'vi' ? 'Ra vào & Điểm danh' : 'Visits', count: overview.visits.length },
          { id: 'payments', label: locale === 'vi' ? 'Hóa đơn' : 'Invoices', count: overview.invoices.length },
          { id: 'activity', label: locale === 'vi' ? 'Ghi chú & Ledger' : 'Notes & Ledger', count: overview.transactions.length },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Surface className="p-5 space-y-3">
            <h2 className="font-bold text-sm text-[#17181C]">
              {locale === 'vi' ? 'Thông tin hồ sơ' : 'Profile Metadata'}
            </h2>
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Địa chỉ:' : 'Address:'} {member.address}</p>
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Ngày tham gia:' : 'Joined:'} {formatDisplayDate(member.joinedAt, locale)}</p>
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Liên hệ khẩn cấp:' : 'Emergency:'} {member.emergencyContact}</p>
          </Surface>
          <Surface className="p-5 space-y-3">
            <h2 className="font-bold text-sm text-[#17181C]">
              {locale === 'vi' ? 'Thêm ghi chú nhân sự' : 'Add Staff Note'}
            </h2>
            <div className="flex gap-2">
              <Input
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder={locale === 'vi' ? 'Nhập ghi chú tư vấn / y tế...' : 'Consultation note...'}
              />
              <Button
                variant="carbon"
                onClick={() => {
                  if (!noteInput.trim()) return;
                  serviceGateway.addMemberNote(account, member.id, noteInput);
                  setNoteInput('');
                }}
              >
                {locale === 'vi' ? 'Lưu' : 'Add'}
              </Button>
            </div>
            <div className="space-y-2 pt-2">
              {member.notes.map((n) => (
                <div key={n.id} className="p-2.5 rounded-[8px] bg-[#F7F8FA] text-xs">
                  <p className="text-[#17181C]">{n.content}</p>
                  <p className="font-mono-tabular text-[10px] text-[#686D76] mt-0.5">
                    {formatDisplayDateTime(n.createdAt, locale)}
                  </p>
                </div>
              ))}
            </div>
          </Surface>
        </div>
      )}

      {tab === 'memberships' && (
        <div className="space-y-4">
          {overview.memberships.map((ms) => {
            const buckets = overview.buckets.filter((b) => b.membershipId === ms.id);
            return (
              <Surface key={ms.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={ms.status} locale={locale} />
                      <span className="font-mono-tabular text-xs text-[#686D76]">{ms.planVersionId}</span>
                    </div>
                    <p className="text-base font-bold text-[#17181C] mt-1">
                      {locale === 'vi' ? ms.planNameSnapshotVi : ms.planNameSnapshotEn}
                    </p>
                    <p className="font-mono-tabular text-xs text-[#686D76]">
                      {formatDisplayDate(ms.startsAt, locale)} → {formatDisplayDate(ms.endsAt, locale)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {ms.status === 'ACTIVE' && (
                      <Button size="sm" variant="outline" onClick={() => handleFreeze(ms.id)}>
                        {locale === 'vi' ? 'Bảo lưu gói' : 'Freeze'}
                      </Button>
                    )}
                    {ms.status === 'FROZEN' && (
                      <Button size="sm" variant="solar" onClick={() => handleResume(ms.id)}>
                        {locale === 'vi' ? 'Kích hoạt lại' : 'Resume'}
                      </Button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {buckets.map((b) => (
                    <div key={b.id} className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8] flex items-center justify-between gap-2">
                      <div className="text-xs">
                        <p className="font-mono-tabular font-bold">
                          {b.model === 'UNLIMITED' ? 'UNLIMITED' : `${b.availableCredits}/${b.initialCredits} avail`}
                        </p>
                        <p className="font-mono-tabular text-[11px] text-[#686D76]">
                          {b.disciplineIds.join(', ')}
                        </p>
                      </div>
                      {b.model !== 'UNLIMITED' && (
                        <Button size="sm" variant="outline" onClick={() => setAdjustOpen({ bucketId: b.id })}>
                          {locale === 'vi' ? 'Điều chỉnh' : 'Adjust'}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      {tab === 'bookings' && (
        <Surface className="divide-y divide-[#E9EAEE]">
          {overview.bookings.map((bk) => {
            const ses = db.sessions.find((s) => s.id === bk.sessionId);
            return (
              <div key={bk.id} className="p-4 flex items-center justify-between text-xs">
                <div>
                  <p className="font-semibold text-[#17181C]">
                    {ses ? (locale === 'vi' ? ses.titleVi : ses.titleEn) : bk.sessionId}
                  </p>
                  <p className="font-mono-tabular text-[#686D76]">
                    {ses ? formatDisplayDateTime(ses.startTime, locale) : ''}
                  </p>
                </div>
                <StatusBadge status={bk.status} locale={locale} />
              </div>
            );
          })}
        </Surface>
      )}

      {tab === 'attendance' && (
        <Surface className="divide-y divide-[#E9EAEE]">
          {overview.visits.map((v) => (
            <div key={v.id} className="p-4 flex items-center justify-between text-xs">
              <span className="font-mono-tabular">{formatDisplayDateTime(v.checkedInAt, locale)} · {v.method}</span>
              <StatusBadge status={v.status} locale={locale} />
            </div>
          ))}
        </Surface>
      )}

      {tab === 'payments' && (
        <Surface className="divide-y divide-[#E9EAEE]">
          {overview.invoices.map((inv) => (
            <div key={inv.id} className="p-4 flex items-center justify-between text-xs">
              <div>
                <p className="font-mono-tabular font-bold">{inv.invoiceNumber}</p>
                <p className="text-[#686D76]">{locale === 'vi' ? inv.descriptionVi : inv.descriptionEn}</p>
              </div>
              <div className="text-right">
                <p className="font-mono-tabular font-bold">{formatVnd(inv.amountVnd, locale)}</p>
                <StatusBadge status={inv.status} locale={locale} />
              </div>
            </div>
          ))}
        </Surface>
      )}

      {tab === 'activity' && (
        <Surface className="divide-y divide-[#E9EAEE]">
          {overview.transactions.map((tx) => (
            <div key={tx.id} className="p-3.5 flex items-center justify-between text-xs">
              <div>
                <span className="font-mono-tabular font-bold mr-2">{tx.type}</span>
                <span className="text-[#686D76]">{tx.reason}</span>
              </div>
              <span className="font-mono-tabular font-bold">{tx.amount}</span>
            </div>
          ))}
        </Surface>
      )}

      <Dialog
        open={Boolean(adjustOpen)}
        onClose={() => setAdjustOpen(null)}
        title={locale === 'vi' ? 'Điều chỉnh số dư lượt tập (CreditBucket)' : 'Adjust Entitlement Credits'}
      >
        <form onSubmit={handleAdjust} className="space-y-4">
          <Input
            label={locale === 'vi' ? 'Số lượt điều chỉnh (+/-)' : 'Delta (+/-)'}
            type="number"
            value={delta}
            onChange={(e) => setDelta(e.target.value)}
            required
          />
          <Input
            label={locale === 'vi' ? 'Lý do bắt buộc (ghi vào Audit & Ledger)' : 'Required audit reason'}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAdjustOpen(null)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="solar">
              {locale === 'vi' ? 'Xác nhận điều chỉnh' : 'Apply Adjustment'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

// ===========================================================================
// 3. LEADS & TRIAL CRM PAGE (DEMO-01 & DEMO-02)
// ===========================================================================
export const LeadsCrmPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const location = useLocation();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  const portalBase = location.pathname.startsWith('/reception') ? '/reception' : '/management';

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [dupPrompt, setDupPrompt] = useState<{ leadId: string; existingMemberId: string; msg: string } | null>(null);

  const leads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.leads.filter((l) => {
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (!q) return true;
      return (
        l.fullName.toLowerCase().includes(q) ||
        l.phone.includes(q) ||
        l.email.toLowerCase().includes(q)
      );
    });
  }, [db.leads, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(leads.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedLeads = leads.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleConvert = (leadId: string, linkExistingMemberId?: string) => {
    try {
      const res = serviceGateway.convertLeadToMember(account, leadId, { linkExistingMemberId });
      setDupPrompt(null);
      pushToast({
        kind: 'success',
        title: res.linkedExisting
          ? locale === 'vi'
            ? `Đã liên kết với hội viên ${res.member.memberCode}`
            : `Linked to ${res.member.memberCode}`
          : locale === 'vi'
            ? `Đã chuyển đổi thành hội viên ${res.member.memberCode}`
            : `Converted to ${res.member.memberCode}`,
      });
      navigate(`${portalBase}/members/${res.member.id}`);
    } catch (err) {
      if (err instanceof KinetiqBusinessError && err.details?.existingMemberId) {
        setDupPrompt({
          leadId,
          existingMemberId: String(err.details.existingMemberId),
          msg: err.getLocalized(locale),
        });
      } else {
        pushToast({
          kind: 'error',
          title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
        });
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
            {locale === 'vi' ? 'CRM Khách tập thử & Chuyển đổi' : 'Trial Leads & CRM Pipeline'}
          </h1>
          <p className="text-xs text-[#686D76]">
            {locale === 'vi'
              ? 'Liên thông trực tiếp với form Đăng ký tập thử Public · Chống trùng lặp hồ sơ hội viên.'
              : 'Connected live to the public trial funnel with duplicate-profile protection.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SearchField
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder={locale === 'vi' ? 'Tìm tên, SĐT, email...' : 'Search lead name, phone, email...'}
            className="w-56"
          />
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-48"
          >
            <option value="ALL">{locale === 'vi' ? 'Tất cả giai đoạn' : 'All stages'}</option>
            {(['NEW', 'CONTACTED', 'TRIAL_SCHEDULED', 'TRIAL_COMPLETED', 'CONVERTED'] as LeadStatus[]).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {dupPrompt && (
        <div className="p-4 rounded-[12px] bg-[#FFF7D6] border border-[#F5B700] flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-medium text-[#17181C]">{dupPrompt.msg}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setDupPrompt(null)}>
              {locale === 'vi' ? 'Đóng' : 'Cancel'}
            </Button>
            <Button
              size="sm"
              variant="carbon"
              onClick={() => handleConvert(dupPrompt.leadId, dupPrompt.existingMemberId)}
            >
              {locale === 'vi' ? 'Liên kết vào hội viên hiện có' : 'Link Existing Member'}
            </Button>
          </div>
        </div>
      )}

      {pagedLeads.length === 0 ? (
        <EmptyState title={locale === 'vi' ? 'Không có Lead tập thử phù hợp' : 'No matching trial leads'} />
      ) : (
        <Surface className="p-4 space-y-2">
          <div className="divide-y divide-[#E9EAEE]">
            {pagedLeads.map((lead) => {
              const disc = db.disciplines.find((d) => d.id === lead.interestedDisciplineId);
              return (
                <div key={lead.id} className="py-4 first:pt-1 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={lead.status} locale={locale} />
                      <span className="font-mono-tabular text-[11px] text-[#686D76]">
                        {lead.source} · {formatDisplayDateTime(lead.createdAt, locale)}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-[#17181C]">
                      {lead.fullName} · <span className="font-mono-tabular">{lead.phone}</span>
                    </p>
                    <p className="text-xs text-[#686D76]">
                      {locale === 'vi' ? disc?.nameVi : disc?.nameEn} · {lead.preferredTimeSlot} · {lead.email}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {lead.status === 'NEW' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          serviceGateway.updateLeadStatus(account, lead.id, 'CONTACTED', 'Đã gọi tư vấn')
                        }
                      >
                        {locale === 'vi' ? 'Đánh dấu Đã liên hệ' : 'Mark Contacted'}
                      </Button>
                    )}
                    {(lead.status === 'NEW' || lead.status === 'CONTACTED') && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          serviceGateway.updateLeadStatus(
                            account,
                            lead.id,
                            'TRIAL_SCHEDULED',
                            'Xếp lịch tập thử tại quầy',
                          )
                        }
                      >
                        {locale === 'vi' ? 'Hẹn tập thử' : 'Schedule Trial'}
                      </Button>
                    )}
                    {lead.status !== 'CONVERTED' && (
                      <Button size="sm" variant="solar" onClick={() => handleConvert(lead.id)}>
                        {locale === 'vi' ? 'Chuyển đổi thành Hội viên' : 'Convert to Member'}
                      </Button>
                    )}
                    {lead.convertedMemberId && (
                      <Link
                        to={`${portalBase}/members/${lead.convertedMemberId}`}
                        className="text-xs font-semibold text-[#17181C] underline"
                      >
                        {locale === 'vi' ? 'Xem hồ sơ hội viên' : 'Open Member'} →
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={leads.length}
            pageSize={pageSize}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
          />
        </Surface>
      )}
    </div>
  );
};
