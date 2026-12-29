import { Printer } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { computeEffectiveSessionCapacity } from '../../domains/scheduling/conflicts';
import { evaluateMemberIdentity } from '../../domains/membership/tierDomain';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  buildVnIso,
  formatDisplayDate,
  formatDisplayDateTime,
  formatDisplayTime,
  formatVnd,
  getVnDateKey,
  parseMs,
} from '../../domains/shared/time';
import { AccountStatus, Lead, LeadStatus, TrialAppointment } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import {
  formatCheckInMethod,
  formatDisciplineNames,
  formatEntitlementModel,
  formatEquipmentLabel,
  formatLeadSource,
  formatLedgerTxType,
  formatPlanVersionLabel,
} from '../../shared/i18n/displayFormatters';
import { translateStatus } from '../../shared/i18n/translations';
import {
  buildMemberContractHtml,
  buildTrialPassHtml,
  openPrintableHtmlDocument,
} from '../../shared/utils/printDocuments';
import { ConfirmDialog, FilterBar, PageHeader, SelectField } from '../../shared/ui/Controls';
import {
  MembershipStandingBadge,
  MembershipStandingPanel,
  MembershipTierBadge,
} from '../../shared/ui/MembershipIdentityBadges';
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
  const safePage = Math.min(page, totalPages);
  const slice = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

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

  const totalMembersCount = db.members.length;
  const activeMembersCount = db.members.filter((m) => m.status === 'ACTIVE').length;
  const nowMs = parseMs(db.demoClockIso);
  const validContractMemberCount = new Set(
    db.memberships
      .filter((ms) => ms.status === 'ACTIVE' && parseMs(ms.startsAt) <= nowMs && nowMs <= parseMs(ms.endsAt))
      .map((ms) => ms.memberId),
  ).size;
  const suspendedOrFrozenCount = db.members.filter((m) => m.status === 'SUSPENDED').length;

  return (
    <div className="space-y-5">
      <PageHeader
        overline={locale === 'vi' ? 'QUẢN LÝ HỒ SƠ HỘI VIÊN' : 'MEMBER DIRECTORY'}
        title={locale === 'vi' ? `Quản lý Hội viên (${totalMembersCount})` : `Members Directory (${totalMembersCount})`}
        subtitle={
          locale === 'vi'
            ? `Số liệu cập nhật trực tiếp từ hệ thống: ${totalMembersCount} hội viên đồng bộ xuyên suốt Lễ tân, Đặt lịch và Thanh toán.`
            : `Live count: ${totalMembersCount} profiles synchronized across Reception, Bookings, and Billing.`
        }
        actions={
          <Button variant="solar" onClick={() => setCreateOpen(true)}>
            {locale === 'vi' ? '+ Tạo hội viên mới' : '+ Create Member'}
          </Button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tổng số hội viên' : 'Total Members'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#17181C] mt-1">{totalMembersCount}</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tài khoản đang hoạt động' : 'Active Accounts'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#15803D] mt-1">{activeMembersCount}</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Đang giữ gói còn hiệu lực' : 'Valid Active Plans'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#17181C] mt-1">{validContractMemberCount}</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tài khoản đang tạm khóa' : 'Suspended Accounts'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#B42318] mt-1">{suspendedOrFrozenCount}</p>
        </Surface>
      </div>

      <FilterBar
        activeFilterCount={(query.trim() ? 1 : 0) + (statusFilter !== 'ALL' ? 1 : 0)}
        onResetFilters={() => {
          setQuery('');
          setStatusFilter('ALL');
          setPage(1);
        }}
        resetLabel={locale === 'vi' ? 'Đặt lại' : 'Reset'}
        resultText={
          locale === 'vi'
            ? `Hiển thị ${filtered.length} / ${db.members.length} hồ sơ`
            : `${filtered.length} of ${db.members.length} members`
        }
      >
        <SearchField
          value={query}
          onChange={(v) => {
            setQuery(v);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm theo tên, mã KNTQ, SĐT hoặc email...' : 'Search name, KNTQ code, phone, email...'}
          className="flex-1 min-w-[240px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc trạng thái hội viên' : 'Filter member status'}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v as 'ALL' | AccountStatus);
            setPage(1);
          }}
          className="w-full sm:w-48"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả trạng thái' : 'All statuses' },
            { value: 'ACTIVE', label: translateStatus('ACTIVE', locale) },
            { value: 'SUSPENDED', label: translateStatus('SUSPENDED', locale) },
          ]}
        />
      </FilterBar>

      <Surface className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-3">{locale === 'vi' ? 'Hội viên & Mã' : 'Member & Code'}</th>
                <th className="py-3 px-3">{locale === 'vi' ? 'Liên hệ' : 'Contact'}</th>
                <th className="py-3 px-3">{locale === 'vi' ? 'Hạng thẻ & Trạng thái' : 'Tier & Standing'}</th>
                <th className="py-3 px-3">{locale === 'vi' ? 'Gói đang hoạt động' : 'Active Plans'}</th>
                <th className="py-3 px-3 text-right sticky right-0 bg-[#F7F8FA]">{locale === 'vi' ? 'Thao tác' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {slice.map((m) => {
                const activeMs = db.memberships.filter(
                  (ms) => ms.memberId === m.id && ms.status === 'ACTIVE',
                );
                const identity = evaluateMemberIdentity(db, m.id);
                const plansSummary =
                  activeMs.length > 0
                    ? activeMs.map((ms) => (locale === 'vi' ? ms.planNameSnapshotVi : ms.planNameSnapshotEn)).join(', ')
                    : '—';
                return (
                  <tr key={m.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-3 px-3 whitespace-nowrap">
                      <p className="font-semibold text-[#17181C]">{m.fullName}</p>
                      <p className="font-mono-tabular text-[11px] text-[#565B64]">{m.memberCode}</p>
                    </td>
                    <td className="py-3 px-3 text-[#686D76] max-w-[200px]">
                      <div className="font-mono-tabular text-[#17181C]">{m.phone}</div>
                      <div className="text-[11px] truncate" title={m.email}>{m.email}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <MembershipTierBadge tierCode={identity.effectiveTier?.code} locale={locale} />
                        <MembershipStandingBadge
                          standing={identity.standing}
                          daysRemaining={identity.daysRemaining}
                          locale={locale}
                        />
                        {m.status !== 'ACTIVE' && <StatusBadge status={m.status} locale={locale} />}
                      </div>
                    </td>
                    <td className="py-3 px-3 max-w-[220px]">
                      <p className="truncate font-medium text-[#17181C]" title={plansSummary}>
                        {plansSummary}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap sticky right-0 bg-white">
                      <Link
                        to={`/management/members/${m.id}`}
                        className="inline-flex items-center px-3 py-1.5 rounded-[8px] border border-[#D8DBE2] bg-white hover:bg-[#17181C] hover:text-[#FFD43B] hover:border-[#17181C] font-semibold text-[#17181C] transition-colors"
                      >
                        {locale === 'vi' ? 'Xem' : 'View'}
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

  const navigate = useNavigate();
  const member = db.members.find((m) => m.id === id);
  if (!member) return <EmptyState title="Member not found" />;

  const overview = serviceGateway.getMemberOverview(account, member.id);
  const memberIdentity = evaluateMemberIdentity(db, member.id);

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
            onClick={() => {
              try {
                serviceGateway.updateMemberProfile(account, member.id, {
                  status: member.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                });
                pushToast({
                  kind: 'success',
                  title:
                    member.status === 'ACTIVE'
                      ? locale === 'vi'
                        ? 'Đã tạm khóa tài khoản hội viên'
                        : 'Member suspended'
                      : locale === 'vi'
                        ? 'Đã mở khóa tài khoản hội viên'
                        : 'Member reactivated',
                });
              } catch (err) {
                pushToast({
                  kind: 'error',
                  title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                });
              }
            }}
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

      <MembershipStandingPanel
        memberName={member.fullName}
        memberCode={member.memberCode}
        joinedAt={member.joinedAt}
        identity={memberIdentity}
        locale={locale}
        onInspectCard={
          portalBase === '/management'
            ? () => navigate('/management/membership-identity')
            : undefined
        }
      />

      <Tabs
        activeId={tab}
        onChange={setTab}
        items={[
          { id: 'overview', label: locale === 'vi' ? 'Tổng quan' : 'Overview' },
          { id: 'memberships', label: locale === 'vi' ? 'Gói & Quyền lợi' : 'Memberships', count: overview.memberships.length },
          { id: 'documents', label: locale === 'vi' ? 'Hồ sơ & Hợp đồng' : 'Documents & Contract' },
          { id: 'bookings', label: locale === 'vi' ? 'Đặt chỗ' : 'Bookings', count: overview.bookings.length },
          { id: 'attendance', label: locale === 'vi' ? 'Ra vào & Điểm danh' : 'Visits', count: overview.visits.length },
          { id: 'payments', label: locale === 'vi' ? 'Hóa đơn' : 'Invoices', count: overview.invoices.length },
          { id: 'activity', label: locale === 'vi' ? 'Ghi chú & Lịch sử lượt' : 'Notes & History', count: overview.transactions.length },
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
                  try {
                    serviceGateway.addMemberNote(account, member.id, noteInput);
                    setNoteInput('');
                    pushToast({
                      kind: 'success',
                      title: locale === 'vi' ? 'Đã lưu ghi chú nhân sự' : 'Staff note saved',
                    });
                  } catch (err) {
                    pushToast({
                      kind: 'error',
                      title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                    });
                  }
                }}
              >
                {locale === 'vi' ? 'Lưu' : 'Add'}
              </Button>
            </div>
            <div className="space-y-2 pt-2">
              {member.notes.length === 0 ? (
                <p className="text-xs text-[#565B64] py-2">
                  {locale === 'vi' ? 'Chưa có ghi chú nhân sự nào cho hội viên này.' : 'No staff notes recorded yet.'}
                </p>
              ) : (
                member.notes.map((n) => (
                  <div key={n.id} className="p-2.5 rounded-[8px] bg-[#F7F8FA] text-xs">
                    <p className="text-[#17181C]">{n.content}</p>
                    <p className="font-mono-tabular text-[10px] text-[#565B64] mt-0.5">
                      {formatDisplayDateTime(n.createdAt, locale)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </Surface>
        </div>
      )}

      {tab === 'documents' && (() => {
        const dos = (db.memberDossiers ?? []).find((d) => d.memberId === member.id);
        const activeMs = overview.memberships.find((x) => x.status === 'ACTIVE') ?? overview.memberships[0];
        return (
          <Surface className="p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-sm text-[#17181C]">
                  {locale === 'vi' ? 'Hồ sơ Hợp đồng & Cam kết Sức khỏe PAR-Q' : 'Member Contract & PAR-Q Dossier'}
                </h2>
                <p className="text-[#686D76]">
                  {dos ? `Số hợp đồng: ${dos.contractCode}` : 'Chưa phát hành mã hợp đồng lưu trữ'}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  openPrintableHtmlDocument(
                    `Hop-dong-${member.memberCode}`,
                    buildMemberContractHtml({
                      contractCode: dos?.contractCode ?? `HD-KNTQ-2026-${member.memberCode.replace(/\D/g, '').padStart(4, '0')}`,
                      memberName: member.fullName,
                      memberCode: member.memberCode,
                      phone: member.phone,
                      email: member.email,
                      address: member.address,
                      idCardLast4: dos?.idCardLast4,
                      planName: activeMs?.planNameSnapshotVi ?? 'Chưa kích hoạt gói tập',
                      period: activeMs ? `${formatDisplayDate(activeMs.startsAt, 'vi')} – ${formatDisplayDate(activeMs.endsAt, 'vi')}` : '—',
                      pricePaidVnd: activeMs?.pricePaidSnapshotVnd ?? 0,
                      parqCompleted: dos?.parqCompleted ?? false,
                      medicalNotes: dos?.medicalNotes,
                    }),
                    db.governanceConfig,
                  )
                }
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{locale === 'vi' ? 'In Hợp đồng Hội viên' : 'Print Contract'}</span>
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E9EAEE]">
                <p className="text-[#686D76]">Hợp đồng dịch vụ</p>
                <p className={`font-bold mt-1 ${dos?.contractSigned ? 'text-[#15803D]' : 'text-[#92400E]'}`}>
                  {dos?.contractSigned ? 'Đã ký đầy đủ' : 'Chưa ký'}
                </p>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E9EAEE]">
                <p className="text-[#686D76]">Đối chiếu CCCD</p>
                <p className="font-bold text-[#17181C] mt-1">
                  {dos?.idCardVerified ? `Đã xác minh (••••${dos.idCardLast4 ?? ''})` : 'Chưa đối chiếu'}
                </p>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E9EAEE]">
                <p className="text-[#686D76]">Cam kết sức khỏe PAR-Q</p>
                <p className={`font-bold mt-1 ${dos?.parqCompleted ? 'text-[#15803D]' : 'text-[#B42318]'}`}>
                  {dos?.parqCompleted ? 'Đã hoàn tất' : 'Chưa hoàn tất'}
                </p>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E9EAEE]">
                <p className="text-[#686D76]">Thẻ cứng hội viên</p>
                <p className="font-bold text-[#17181C] mt-1">
                  {dos?.physicalCardIssued ? 'Đã bàn giao' : 'Chưa cấp phát'}
                </p>
              </div>
            </div>
            {dos?.medicalNotes && (
              <div className="p-3 rounded-[10px] bg-[#FFF7D6]/60 border border-[#F5B700]/45 text-[#17181C]">
                <strong>Ghi chú y tế / Chấn thương:</strong> {dos.medicalNotes}
              </div>
            )}
          </Surface>
        );
      })()}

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
                      <span className="text-xs font-medium text-[#686D76]">
                        {formatPlanVersionLabel(db, ms.planId, ms.planVersionId, locale)}
                      </span>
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
                      <div className="text-xs space-y-0.5">
                        <p className="font-bold text-[#17181C]">
                          {formatEntitlementModel(b.model, locale)} ·{' '}
                          {b.model === 'UNLIMITED'
                            ? locale === 'vi' ? 'Không giới hạn' : 'Unlimited'
                            : locale === 'vi'
                              ? `Còn ${b.availableCredits}/${b.initialCredits} lượt`
                              : `${b.availableCredits}/${b.initialCredits} left`}
                        </p>
                        <p className="text-[11px] text-[#686D76]">
                          {formatDisciplineNames(db, b.disciplineIds, locale)}
                        </p>
                        {b.model !== 'UNLIMITED' && (
                          <p className="text-[11px] text-[#565B64]">
                            {locale === 'vi'
                              ? `Đang giữ chỗ: ${b.reservedCredits} · Đã sử dụng: ${b.consumedCredits}`
                              : `Reserved: ${b.reservedCredits} · Used: ${b.consumedCredits}`}
                          </p>
                        )}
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
              <span>{formatDisplayDateTime(v.checkedInAt, locale)} · {formatCheckInMethod(v.method, locale)}</span>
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
                <span className="font-semibold text-[#17181C] mr-2">{formatLedgerTxType(tx.type, locale)}</span>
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
        title={locale === 'vi' ? 'Điều chỉnh số dư lượt tập' : 'Adjust Entitlement Credits'}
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
  const [scheduleLeadTarget, setScheduleLeadTarget] = useState<Lead | null>(null);
  const [trialMode, setTrialMode] = useState<'CLASS' | 'CUSTOM'>('CLASS');
  const [trialSessionId, setTrialSessionId] = useState('');
  const [trialDate, setTrialDate] = useState(getVnDateKey(db.demoClockIso));
  const [trialTime, setTrialTime] = useState('10:00');
  const [trialTrainerId, setTrialTrainerId] = useState(db.trainers[0]?.id ?? 'trn_01');
  const [trialNote, setTrialNote] = useState('');
  const [trialErr, setTrialErr] = useState<string | null>(null);
  const [rescheduleTargetAppt, setRescheduleTargetAppt] = useState<TrialAppointment | null>(null);
  const [cancelTrialTarget, setCancelTrialTarget] = useState<TrialAppointment | null>(null);
  const [cancelTrialReason, setCancelTrialReason] = useState('');
  const [editLeadTarget, setEditLeadTarget] = useState<Lead | null>(null);
  const [editLeadName, setEditLeadName] = useState('');
  const [editLeadPhone, setEditLeadPhone] = useState('');
  const [editLeadSlot, setEditLeadSlot] = useState('');
  const [editLeadNote, setEditLeadNote] = useState('');
  const [editLeadErr, setEditLeadErr] = useState<string | null>(null);
  const [correctNoShowTrial, setCorrectNoShowTrial] = useState<TrialAppointment | null>(null);
  const [correctTrialReason, setCorrectTrialReason] = useState('');
  const [correctTrialErr, setCorrectTrialErr] = useState<string | null>(null);
  const [expandedLeadId, setExpandedLeadId] = useState<string | null>(null);

  const trialCandidateSessions = useMemo(() => {
    if (!scheduleLeadTarget) return [];
    const nowMs = parseMs(db.demoClockIso);
    return db.sessions
      .filter((s) => {
        if (s.status !== 'PUBLISHED' || !s.isTrialEligible || parseMs(s.startTime) <= nowMs) return false;
        const cap = computeEffectiveSessionCapacity(db, s);
        return cap.remainingSpots > 0;
      })
      .sort((a, b) => {
        const aMatch = a.disciplineId === scheduleLeadTarget.interestedDisciplineId ? 0 : 1;
        const bMatch = b.disciplineId === scheduleLeadTarget.interestedDisciplineId ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
        return parseMs(a.startTime) - parseMs(b.startTime);
      })
      .slice(0, 12);
  }, [db, scheduleLeadTarget]);

  const openScheduleTrial = (lead: Lead, existingAppt?: TrialAppointment) => {
    setScheduleLeadTarget(lead);
    setRescheduleTargetAppt(existingAppt ?? null);
    setTrialErr(null);
    setTrialNote('');
    setTrialDate(getVnDateKey(db.demoClockIso));
    const firstSes = db.sessions.find(
      (s) =>
        s.status === 'PUBLISHED' &&
        s.isTrialEligible &&
        s.disciplineId === lead.interestedDisciplineId &&
        parseMs(s.startTime) > parseMs(db.demoClockIso) &&
        computeEffectiveSessionCapacity(db, s).remainingSpots > 0,
    );
    if (firstSes) {
      setTrialMode('CLASS');
      setTrialSessionId(firstSes.id);
    } else {
      setTrialMode('CUSTOM');
      setTrialSessionId('');
    }
    const matchingTrainer =
      db.trainers.find((t) => t.qualifiedDisciplineIds.includes(lead.interestedDisciplineId)) ?? db.trainers[0];
    if (matchingTrainer) setTrialTrainerId(matchingTrainer.id);
  };

  const submitScheduleTrial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleLeadTarget) return;
    setTrialErr(null);
    try {
      const payload = {
        sessionId: trialMode === 'CLASS' ? trialSessionId : undefined,
        startTime: trialMode === 'CUSTOM' ? buildVnIso(trialDate, trialTime) : undefined,
        trainerId: trialMode === 'CUSTOM' ? trialTrainerId : undefined,
        note: trialNote.trim() || (locale === 'vi' ? 'Đã xác nhận lịch tập thử' : 'Trial session scheduled'),
      };
      if (rescheduleTargetAppt) {
        serviceGateway.rescheduleTrialAppointment(account, rescheduleTargetAppt.id, payload);
      } else {
        serviceGateway.scheduleTrialAppointment(account, {
          leadId: scheduleLeadTarget.id,
          ...payload,
        });
      }
      setScheduleLeadTarget(null);
      setRescheduleTargetAppt(null);
      pushToast({
        kind: 'success',
        title: rescheduleTargetAppt
          ? locale === 'vi'
            ? 'Đã đổi lịch hẹn tập thử'
            : 'Trial appointment rescheduled'
          : locale === 'vi'
            ? 'Đã lên lịch tập thử cho khách hàng'
            : 'Trial visit scheduled',
      });
    } catch (err) {
      setTrialErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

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
      <PageHeader
        overline={locale === 'vi' ? 'CRM & KHÁCH TẬP THỬ' : 'CRM & TRIAL PIPELINE'}
        title={locale === 'vi' ? 'Khách tập thử & Chuyển đổi hội viên' : 'Trial Leads & CRM Pipeline'}
        subtitle={
          locale === 'vi'
            ? 'Liên thông trực tiếp với form Đăng ký tập thử Website · Xếp lịch trải nghiệm & chống trùng hồ sơ.'
            : 'Connected live to Website Trial registrations with real slot scheduling and duplicate detection.'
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
          locale === 'vi'
            ? `${leads.length} / ${db.leads.length} hồ sơ`
            : `${leads.length} of ${db.leads.length} leads`
        }
      >
        <SearchField
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm tên, SĐT, email...' : 'Search lead name, phone, email...'}
          className="flex-1 min-w-[220px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc giai đoạn Lead' : 'Filter lead stage'}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-52"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả giai đoạn' : 'All stages' },
            ...(
              [
                'NEW',
                'CONTACTED',
                'TRIAL_SCHEDULED',
                'TRIAL_COMPLETED',
                'CONVERTED',
                'NOT_INTERESTED',
                'CLOSED',
                'CANCELLED',
              ] as LeadStatus[]
            ).map((s) => ({
              value: s,
              label: translateStatus(s, locale),
            })),
          ]}
        />
      </FilterBar>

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
              const activeTrial = (db.trialAppointments ?? []).find(
                (t) => t.leadId === lead.id && (t.status === 'SCHEDULED' || t.status === 'ARRIVED'),
              );
              const latestTrial = activeTrial
                ?? (db.trialAppointments ?? []).find((t) => t.leadId === lead.id && t.status === 'COMPLETED')
                ?? (db.trialAppointments ?? []).find((t) => t.leadId === lead.id && t.status === 'NO_SHOW');
              const latestNoShowTrial = !activeTrial
                ? (db.trialAppointments ?? []).find((t) => t.leadId === lead.id && t.status === 'NO_SHOW')
                : undefined;
              const isLockedLead =
                lead.status === 'CONVERTED' || lead.status === 'CLOSED' || lead.status === 'CANCELLED';
              const linkedTrialSession = latestTrial?.sessionId
                ? db.sessions.find((s) => s.id === latestTrial.sessionId)
                : lead.trialSessionId
                  ? db.sessions.find((s) => s.id === lead.trialSessionId)
                  : undefined;
              const trialArea = latestTrial?.areaId
                ? db.areas.find((a) => a.id === latestTrial.areaId)
                : linkedTrialSession
                  ? db.areas.find((a) => a.id === linkedTrialSession.areaId)
                  : undefined;
              const trialTrainer = latestTrial?.trainerId
                ? db.trainers.find((tr) => tr.id === latestTrial.trainerId)
                : linkedTrialSession
                  ? db.trainers.find((tr) => tr.id === linkedTrialSession.trainerId)
                  : lead.trialAssignedTrainerId
                    ? db.trainers.find((tr) => tr.id === lead.trialAssignedTrainerId)
                    : undefined;
              const trialEqLabel = latestTrial?.allocatedEquipmentId
                ? formatEquipmentLabel(db, latestTrial.allocatedEquipmentId, locale)
                : undefined;
              const trialStartIso = latestTrial?.startTime ?? linkedTrialSession?.startTime ?? lead.trialScheduledAt;
              const trialEndIso = latestTrial?.endTime ?? linkedTrialSession?.endTime;
              const trialSessionTitle = linkedTrialSession
                ? locale === 'vi' ? linkedTrialSession.titleVi : linkedTrialSession.titleEn
                : locale === 'vi'
                  ? `Tập thử 1-1 riêng — ${disc?.nameVi ?? 'Tư vấn chuyên sâu'}`
                  : `Private 1-on-1 Trial — ${disc?.nameEn ?? 'Consultation'}`;
              return (
                <div key={lead.id} className="py-4 first:pt-1 space-y-2.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={lead.status} locale={locale} />
                      {activeTrial && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FFF7D6] border border-[#F5B700]/45 text-[11px] font-semibold text-[#17181C]">
                          {translateStatus(activeTrial.status, locale)}
                          {trialEqLabel ? ` · ${trialEqLabel}` : ''}
                        </span>
                      )}
                      {latestNoShowTrial && (
                        <StatusBadge status="NO_SHOW" locale={locale} />
                      )}
                      <span className="text-[11px] text-[#565B64]">
                        {formatLeadSource(lead.source, locale)} · {formatDisplayDateTime(lead.createdAt, locale)}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-[#17181C]">
                      {lead.fullName} · <span className="font-mono-tabular">{lead.phone}</span>
                    </p>
                    <p className="text-xs text-[#565B64]">
                      {locale === 'vi' ? disc?.nameVi : disc?.nameEn} · {locale === 'vi' ? 'Khung giờ mong muốn:' : 'Preferred:'} {lead.preferredTimeSlot} · {lead.email}
                    </p>
                    {lead.message && (
                      <p className="text-xs text-[#17181C] bg-[#F8F7F4] border border-[#ECEAE4] rounded-[8px] px-2.5 py-1.5 max-w-xl">
                        “{lead.message}”
                      </p>
                    )}
                    {latestTrial && trialStartIso && (
                      <div className="p-3 rounded-[10px] bg-[#E8F5EB]/70 border border-[#15803D]/25 text-xs space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#15803D]">
                            {locale === 'vi' ? 'Lịch hẹn tập thử:' : 'Trial Appointment:'} {trialSessionTitle}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              openPrintableHtmlDocument(
                                `Phieu-tap-thu-${lead.id}`,
                                buildTrialPassHtml({
                                  guestName: lead.fullName,
                                  phone: lead.phone,
                                  disciplineName: disc?.nameVi ?? '—',
                                  sessionTitle: trialSessionTitle,
                                  scheduleTime: trialEndIso
                                    ? `${formatDisplayDate(trialStartIso, 'vi')} · ${formatDisplayTime(trialStartIso)} – ${formatDisplayTime(trialEndIso)}`
                                    : formatDisplayDateTime(trialStartIso, 'vi'),
                                  areaName: trialArea?.nameVi ?? 'Quầy Lễ tân KINETIQ Quận 1',
                                  trainerName: trialTrainer?.fullName ?? 'HLV trực ca phân công',
                                  equipmentLabel: trialEqLabel ?? 'Không yêu cầu cố định',
                                  statusLabel: translateStatus(latestTrial.status, 'vi'),
                                }),
                                db.governanceConfig,
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#17181C] underline cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>{locale === 'vi' ? 'In phiếu mời' : 'Print Pass'}</span>
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11.5px] text-[#17181C]">
                          <span>
                            <strong>{locale === 'vi' ? 'Thời gian:' : 'Time:'}</strong>{' '}
                            {trialEndIso
                              ? `${formatDisplayDate(trialStartIso, locale)} · ${formatDisplayTime(trialStartIso)} – ${formatDisplayTime(trialEndIso)}`
                              : formatDisplayDateTime(trialStartIso, locale)}
                          </span>
                          {trialArea && (
                            <span>
                              <strong>{locale === 'vi' ? 'Phòng / Khu:' : 'Room:'}</strong> {locale === 'vi' ? trialArea.nameVi : trialArea.nameEn}
                            </span>
                          )}
                          {trialTrainer && (
                            <span>
                              <strong>{locale === 'vi' ? 'HLV:' : 'Coach:'}</strong> {trialTrainer.fullName}
                            </span>
                          )}
                          {trialEqLabel && (
                            <span>
                              <strong>{locale === 'vi' ? 'Thiết bị:' : 'Station:'}</strong> {trialEqLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                    {lead.activities.length > 0 && (
                      <button
                        type="button"
                        aria-expanded={expandedLeadId === lead.id}
                        onClick={() => setExpandedLeadId(expandedLeadId === lead.id ? null : lead.id)}
                        className="text-[11px] font-semibold text-[#17181C] underline cursor-pointer"
                      >
                        {expandedLeadId === lead.id
                          ? locale === 'vi'
                            ? `Ẩn nhật ký tư vấn (${lead.activities.length})`
                            : `Hide consultation log (${lead.activities.length})`
                          : locale === 'vi'
                            ? `Xem nhật ký tư vấn (${lead.activities.length})`
                            : `View consultation log (${lead.activities.length})`}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 min-w-0 w-full xl:max-w-[540px] xl:justify-end">
                    {!isLockedLead && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditLeadTarget(lead);
                          setEditLeadName(lead.fullName);
                          setEditLeadPhone(lead.phone);
                          setEditLeadSlot(lead.preferredTimeSlot);
                          setEditLeadNote('');
                          setEditLeadErr(null);
                        }}
                      >
                        {locale === 'vi' ? 'Ghi chú / Sửa' : 'Edit / Note'}
                      </Button>
                    )}
                    {lead.status === 'NEW' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          try {
                            serviceGateway.updateLeadStatus(account, lead.id, 'CONTACTED', 'Đã gọi tư vấn');
                            pushToast({ kind: 'success', title: locale === 'vi' ? 'Đã chuyển sang Đã liên hệ' : 'Marked Contacted' });
                          } catch (err) {
                            pushToast({ kind: 'error', title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err) });
                          }
                        }}
                      >
                        {locale === 'vi' ? 'Đánh dấu Đã liên hệ' : 'Mark Contacted'}
                      </Button>
                    )}
                    {(lead.status === 'NEW' || lead.status === 'CONTACTED' || lead.status === 'NOT_INTERESTED') && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openScheduleTrial(lead)}
                      >
                        {locale === 'vi' ? 'Hẹn lịch tập thử' : 'Schedule Trial'}
                      </Button>
                    )}
                    {lead.status === 'TRIAL_SCHEDULED' && activeTrial && (
                      <>
                        {activeTrial.status === 'SCHEDULED' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                try {
                                  serviceGateway.markTrialAttendance(account, activeTrial.id, 'ARRIVED');
                                  pushToast({
                                    kind: 'success',
                                    title: locale === 'vi' ? 'Khách đã đến trung tâm' : 'Trial visitor arrived',
                                  });
                                } catch (err) {
                                  pushToast({
                                    kind: 'error',
                                    title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                                  });
                                }
                              }}
                            >
                              {locale === 'vi' ? 'Đã đến' : 'Mark Arrived'}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openScheduleTrial(lead, activeTrial)}
                            >
                              {locale === 'vi' ? 'Đổi lịch thử' : 'Reschedule'}
                            </Button>
                          </>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            try {
                              serviceGateway.markTrialAttendance(
                                account,
                                activeTrial.id,
                                'COMPLETED',
                                locale === 'vi' ? 'Hoàn tất buổi trải nghiệm' : 'Completed trial visit',
                              );
                              pushToast({
                                kind: 'success',
                                title: locale === 'vi' ? 'Đã hoàn tất tập thử' : 'Trial completed',
                              });
                            } catch (err) {
                              pushToast({
                                kind: 'error',
                                title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                              });
                            }
                          }}
                        >
                          {locale === 'vi' ? 'Hoàn tất tập thử' : 'Complete Trial'}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            try {
                              serviceGateway.markTrialAttendance(account, activeTrial.id, 'NO_SHOW');
                              pushToast({
                                kind: 'info',
                                title: locale === 'vi' ? 'Đã ghi nhận vắng mặt (giải phóng chỗ)' : 'Marked no-show (slot released)',
                              });
                            } catch (err) {
                              pushToast({
                                kind: 'error',
                                title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                              });
                            }
                          }}
                        >
                          No-Show
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setCancelTrialReason('');
                            setCancelTrialTarget(activeTrial);
                          }}
                        >
                          {locale === 'vi' ? 'Hủy hẹn' : 'Cancel Trial'}
                        </Button>
                      </>
                    )}
                    {lead.status === 'TRIAL_SCHEDULED' && !activeTrial && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => openScheduleTrial(lead)}>
                          {locale === 'vi' ? 'Hẹn lại buổi thử mới' : 'Schedule New Trial'}
                        </Button>
                        {latestNoShowTrial && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setCorrectNoShowTrial(latestNoShowTrial);
                              setCorrectTrialReason('');
                              setCorrectTrialErr(null);
                            }}
                          >
                            {locale === 'vi' ? 'Hiệu chỉnh NO_SHOW' : 'Correct NO_SHOW'}
                          </Button>
                        )}
                      </>
                    )}
                    {!isLockedLead && lead.status !== 'NOT_INTERESTED' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          try {
                            serviceGateway.updateLeadStatus(
                              account,
                              lead.id,
                              'NOT_INTERESTED',
                              locale === 'vi' ? 'Khách tạm chưa có nhu cầu đăng ký' : 'Prospect deferred interest',
                            );
                            pushToast({ kind: 'info', title: locale === 'vi' ? 'Đã chuyển sang Chưa có nhu cầu' : 'Marked Not Interested' });
                          } catch (err) {
                            pushToast({ kind: 'error', title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err) });
                          }
                        }}
                      >
                        {locale === 'vi' ? 'Chưa có nhu cầu' : 'Not Interested'}
                      </Button>
                    )}
                    {!isLockedLead && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          try {
                            serviceGateway.updateLeadStatus(
                              account,
                              lead.id,
                              'CLOSED',
                              locale === 'vi' ? 'Đóng hồ sơ tư vấn' : 'Closed consultation lead',
                            );
                            pushToast({ kind: 'info', title: locale === 'vi' ? 'Đã đóng hồ sơ Lead' : 'Lead Closed' });
                          } catch (err) {
                            pushToast({ kind: 'error', title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err) });
                          }
                        }}
                      >
                        {locale === 'vi' ? 'Đóng' : 'Close'}
                      </Button>
                    )}
                    {!isLockedLead && (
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
                {expandedLeadId === lead.id && (
                  <div className="p-3 rounded-[10px] bg-[#F8F7F4] border border-[#ECEAE4] space-y-1.5 text-xs">
                    {lead.activities.map((act) => (
                      <div key={act.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEAE4] last:border-0 pb-1.5 last:pb-0">
                        <span className="text-[#17181C]">{act.note}</span>
                        <span className="text-[11px] text-[#565B64]">
                          {act.fromStatus ? `${translateStatus(act.fromStatus, locale)} → ` : ''}{translateStatus(act.toStatus, locale)} · {formatDisplayDateTime(act.createdAt, locale)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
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
      <Dialog
        open={Boolean(scheduleLeadTarget)}
        onClose={() => {
          setScheduleLeadTarget(null);
          setRescheduleTargetAppt(null);
        }}
        title={
          rescheduleTargetAppt
            ? locale === 'vi'
              ? 'Đổi lịch hẹn tập thử'
              : 'Reschedule Trial Appointment'
            : locale === 'vi'
              ? 'Xếp lịch buổi tập thử'
              : 'Schedule Trial Session'
        }
        subtitle={scheduleLeadTarget ? `${scheduleLeadTarget.fullName} · ${scheduleLeadTarget.phone}` : undefined}
      >
        <form onSubmit={submitScheduleTrial} className="space-y-4 text-xs">
          {trialErr && <ErrorState message={trialErr} />}
          <div className="inline-flex p-1 bg-[#F0F1F3] rounded-[10px]">
            <button
              type="button"
              onClick={() => setTrialMode('CLASS')}
              className={`h-8 px-3 rounded-[7px] font-semibold cursor-pointer ${
                trialMode === 'CLASS' ? 'bg-white text-[#17181C]' : 'text-[#686D76]'
              }`}
            >
              {locale === 'vi' ? 'Ghép lớp nhóm sắp mở' : 'Join Published Trial Class'}
            </button>
            <button
              type="button"
              onClick={() => setTrialMode('CUSTOM')}
              className={`h-8 px-3 rounded-[7px] font-semibold cursor-pointer ${
                trialMode === 'CUSTOM' ? 'bg-white text-[#17181C]' : 'text-[#686D76]'
              }`}
            >
              {locale === 'vi' ? 'Hẹn tư vấn / Tập thử riêng' : 'Custom Trial Slot'}
            </button>
          </div>

          {trialMode === 'CLASS' ? (
            trialCandidateSessions.length === 0 ? (
              <EmptyState
                title={locale === 'vi' ? 'Chưa có lớp nhóm còn chỗ cho buổi tập thử' : 'No trial-eligible group classes open'}
                description={locale === 'vi' ? 'Hãy chuyển sang tab "Hẹn tư vấn / Tập thử riêng" để chọn khung giờ khác.' : 'Switch to Custom Trial Slot.'}
              />
            ) : (
              <SelectField
                label={locale === 'vi' ? 'Chọn buổi tập thử còn chỗ' : 'Available Trial Session'}
                value={trialSessionId}
                onChange={setTrialSessionId}
                searchable
                options={trialCandidateSessions.map((s) => {
                  const cap = computeEffectiveSessionCapacity(db, s);
                  const tr = db.trainers.find((t) => t.id === s.trainerId);
                  return {
                    value: s.id,
                    label: `${locale === 'vi' ? s.titleVi : s.titleEn} · ${formatDisplayDateTime(s.startTime, locale)}`,
                    description: `${tr?.fullName ?? s.trainerId} · ${locale === 'vi' ? 'Còn' : 'Open'}: ${cap.remainingSpots}`,
                    badge: `${cap.remainingSpots} chỗ`,
                  };
                })}
              />
            )
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Input
                  type="date"
                  label={locale === 'vi' ? 'Ngày hẹn' : 'Date'}
                  value={trialDate}
                  onChange={(e) => setTrialDate(e.target.value)}
                  required
                />
                <Input
                  label={locale === 'vi' ? 'Giờ bắt đầu (HH:mm)' : 'Time (HH:mm)'}
                  value={trialTime}
                  onChange={(e) => setTrialTime(e.target.value)}
                  required
                />
              </div>
              <SelectField
                label={locale === 'vi' ? 'Huấn luyện viên tiếp đón' : 'Assigned Coach'}
                value={trialTrainerId}
                onChange={setTrialTrainerId}
                options={db.trainers.map((t) => ({
                  value: t.id,
                  label: t.fullName,
                  description: t.specialtiesVi.slice(0, 2).join(', '),
                }))}
              />
            </div>
          )}

          <Input
            label={locale === 'vi' ? 'Ghi chú lịch hẹn' : 'Schedule Note'}
            value={trialNote}
            onChange={(e) => setTrialNote(e.target.value)}
            placeholder={locale === 'vi' ? 'VD: Khách đến trước 15 phút đo InBody' : 'e.g., Arrive 15 min early for onboarding'}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => { setScheduleLeadTarget(null); setRescheduleTargetAppt(null); }}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="solar" disabled={trialMode === 'CLASS' && !trialSessionId}>
              {locale === 'vi' ? 'Xác nhận lịch tập thử' : 'Confirm Trial Schedule'}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(cancelTrialTarget)}
        onClose={() => setCancelTrialTarget(null)}
        title={locale === 'vi' ? 'Hủy lịch hẹn tập thử' : 'Cancel Trial Appointment'}
        description={
          locale === 'vi'
            ? 'Hủy lịch hẹn sẽ giải phóng chỗ & thiết bị đã giữ cho buổi tập này và chuyển Lead về trạng thái Đã liên hệ.'
            : 'Cancelling frees the reserved seat/equipment and returns the lead to Contacted.'
        }
        variant="danger"
        confirmLabel={locale === 'vi' ? 'Xác nhận hủy lịch thử' : 'Cancel Appointment'}
        onConfirm={() => {
          if (!cancelTrialTarget) return;
          try {
            serviceGateway.cancelTrialAppointment(
              account,
              cancelTrialTarget.id,
              cancelTrialReason.trim() || (locale === 'vi' ? 'Khách báo dời lịch' : 'Cancelled by staff'),
            );
            setCancelTrialTarget(null);
            pushToast({
              kind: 'info',
              title: locale === 'vi' ? 'Đã hủy lịch tập thử & giải phóng tài nguyên' : 'Trial cancelled & capacity released',
            });
          } catch (err) {
            pushToast({
              kind: 'error',
              title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
            });
          }
        }}
      >
        <Input
          label={locale === 'vi' ? 'Lý do hủy lịch hẹn' : 'Cancellation Reason'}
          value={cancelTrialReason}
          onChange={(e) => setCancelTrialReason(e.target.value)}
          placeholder={locale === 'vi' ? 'VD: Khách bận đột xuất' : 'e.g., Visitor requested reschedule'}
        />
      </ConfirmDialog>

      {/* Edit Lead Profile & Add Consultation Note Dialog */}
      <Dialog
        open={Boolean(editLeadTarget)}
        onClose={() => setEditLeadTarget(null)}
        title={locale === 'vi' ? 'Cập nhật hồ sơ & Ghi chú tư vấn CRM' : 'Update Lead & Consultation Note'}
        subtitle={editLeadTarget?.email}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!editLeadTarget) return;
            setEditLeadErr(null);
            try {
              serviceGateway.updateLeadConsultation(account, {
                leadId: editLeadTarget.id,
                fullName: editLeadName,
                phone: editLeadPhone,
                preferredTimeSlot: editLeadSlot,
                note: editLeadNote,
              });
              setEditLeadTarget(null);
              pushToast({
                kind: 'success',
                title: locale === 'vi' ? 'Đã cập nhật hồ sơ & nhật ký tư vấn' : 'Lead consultation updated',
              });
            } catch (err) {
              setEditLeadErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
            }
          }}
          className="space-y-4"
        >
          {editLeadErr && <ErrorState message={editLeadErr} />}
          <Input
            label={locale === 'vi' ? 'Họ tên khách tiềm năng' : 'Lead Full Name'}
            value={editLeadName}
            onChange={(e) => setEditLeadName(e.target.value)}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={locale === 'vi' ? 'Số điện thoại' : 'Phone'}
              value={editLeadPhone}
              onChange={(e) => setEditLeadPhone(e.target.value)}
              required
            />
            <Input
              label={locale === 'vi' ? 'Khung giờ mong muốn' : 'Preferred Slot'}
              value={editLeadSlot}
              onChange={(e) => setEditLeadSlot(e.target.value)}
            />
          </div>
          <Input
            label={locale === 'vi' ? 'Ghi chú tư vấn (bắt buộc)' : 'Consultation Note (Required)'}
            value={editLeadNote}
            onChange={(e) => setEditLeadNote(e.target.value)}
            placeholder={locale === 'vi' ? 'VD: Đã trao đổi mục tiêu tập Reformer 2 buổi/tuần' : 'e.g., Discussed 2x/week Reformer goal'}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditLeadTarget(null)}>
              {locale === 'vi' ? 'Đóng' : 'Cancel'}
            </Button>
            <Button type="submit" variant="solar">
              {locale === 'vi' ? 'Lưu cập nhật' : 'Save Update'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Audited Trial NO_SHOW Correction Dialog */}
      <Dialog
        open={Boolean(correctNoShowTrial)}
        onClose={() => setCorrectNoShowTrial(null)}
        title={locale === 'vi' ? 'Hiệu chỉnh lịch tập thử NO_SHOW có kiểm toán' : 'Audited Trial NO_SHOW Correction'}
        subtitle={
          locale === 'vi'
            ? 'Tự động kiểm tra lại sức chứa phòng & thiết bị khả dụng trước khi phục hồi.'
            : 'Revalidates studio capacity & operational equipment before restoring arrival.'
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!correctNoShowTrial) return;
            setCorrectTrialErr(null);
            try {
              serviceGateway.correctTrialAttendance(account, {
                trialAppointmentId: correctNoShowTrial.id,
                targetOutcome: 'ARRIVED',
                reason: correctTrialReason,
              });
              setCorrectNoShowTrial(null);
              pushToast({
                kind: 'success',
                title: locale === 'vi' ? 'Đã phục hồi trạng thái ARRIVED có kiểm toán' : 'Trial restored to ARRIVED',
              });
            } catch (err) {
              setCorrectTrialErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
            }
          }}
          className="space-y-4"
        >
          {correctTrialErr && <ErrorState message={correctTrialErr} />}
          <Input
            label={locale === 'vi' ? 'Lý do hiệu chỉnh (bắt buộc lưu kiểm toán)' : 'Correction Audit Reason (Required)'}
            value={correctTrialReason}
            onChange={(e) => setCorrectTrialReason(e.target.value)}
            placeholder={locale === 'vi' ? 'VD: Khách đến muộn do kẹt xe, quản lý duyệt bổ sung' : 'e.g., Visitor arrived late; approved by desk manager'}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCorrectNoShowTrial(null)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="carbon">
              {locale === 'vi' ? 'Phục hồi ARRIVED' : 'Restore to ARRIVED'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
