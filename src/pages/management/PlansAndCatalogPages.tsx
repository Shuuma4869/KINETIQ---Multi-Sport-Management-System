import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { formatDisplayDate, formatVnd, parseMs } from '../../domains/shared/time';
import { Role } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import {
  formatDeliveryModes,
  formatPlanVersionLabel,
} from '../../shared/i18n/displayFormatters';
import { translateRole, translateStatus } from '../../shared/i18n/translations';
import { ConfirmDialog, FilterBar, PageHeader, SelectField } from '../../shared/ui/Controls';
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
  useToastStore,
} from '../../shared/ui/Primitives';
import { TrainerAvatar } from '../../shared/ui/TrainerAvatar';

// ===========================================================================
// 1. PLANS LIST & VERSIONING DETAIL (DEMO-16)
// ===========================================================================
export const PlansListPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  return (
    <div className="space-y-6">
      <PageHeader
        overline="MEMBERSHIP CATALOG"
        title={locale === 'vi' ? 'Gói hội viên & Quản lý Phiên bản' : 'Membership Plans & Versioning'}
        subtitle={
          locale === 'vi'
            ? 'Xuất bản phiên bản mới mà không làm thay đổi quyền lợi của hội viên đang sử dụng phiên bản cũ.'
            : 'Publish new plan versions while existing active holders retain their original contract terms.'
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {db.plans.map((p) => {
          const cur = p.versions.find((v) => v.id === p.currentVersionId) ?? p.versions[0];
          const activeHolders = db.memberships.filter(
            (ms) => ms.planId === p.id && ms.status === 'ACTIVE',
          ).length;
          return (
            <Surface key={p.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono-tabular text-[#686D76]">
                  <span>{p.code} · v{cur.versionNumber}</span>
                  <StatusBadge status={p.isActive ? 'ACTIVE' : 'INACTIVE'} locale={locale} />
                </div>
                <h2 className="font-display font-bold text-lg text-[#17181C]">
                  {locale === 'vi' ? p.nameVi : p.nameEn}
                </h2>
                <p className="font-mono-tabular text-xl font-extrabold text-[#17181C]">
                  {formatVnd(cur.priceVnd, locale)}
                </p>
                <p className="text-xs text-[#686D76]">
                  {cur.durationDays} {locale === 'vi' ? 'ngày' : 'days'} · {activeHolders}{' '}
                  {locale === 'vi' ? 'hội viên đang giữ' : 'active holders'}
                </p>
              </div>
              <div className="pt-3 border-t border-[#E9EAEE] flex flex-wrap items-center justify-between gap-2">
                <Link
                  to={`/management/plans/${p.id}`}
                  className="text-xs font-semibold text-[#17181C] underline"
                >
                  {locale === 'vi' ? 'Phiên bản & chính sách' : 'Versions & Policy'} →
                </Link>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    try {
                      serviceGateway.updatePlanStatus(account, p.id, !p.isActive);
                      pushToast({
                        kind: 'success',
                        title: `${p.code}: ${!p.isActive ? 'ACTIVE' : 'INACTIVE'}`,
                      });
                    } catch (err) {
                      pushToast({
                        kind: 'error',
                        title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                      });
                    }
                  }}
                >
                  {p.isActive
                    ? locale === 'vi'
                      ? 'Ngừng mở bán'
                      : 'Deactivate'
                    : locale === 'vi'
                      ? 'Mở bán lại'
                      : 'Activate'}
                </Button>
              </div>
            </Surface>
          );
        })}
      </div>
    </div>
  );
};

export const PlanDetailPage: React.FC = () => {
  const { id } = useParams();
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const plan = db.plans.find((p) => p.id === id) ?? db.plans[0];
  const currentVer = plan.versions.find((v) => v.id === plan.currentVersionId) ?? plan.versions[0];

  const [priceVnd, setPriceVnd] = useState(String(currentVer.priceVnd));
  const [durationDays, setDurationDays] = useState(String(currentVer.durationDays));
  const [bucketCredits, setBucketCredits] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      currentVer.entitlements
        .filter((e) => e.totalCredits !== null)
        .map((e) => [e.id, String(e.totalCredits)]),
    ),
  );
  const [cancelHours, setCancelHours] = useState(String(currentVer.policy.cancellationDeadlineHours));
  const [maxFreezeDays, setMaxFreezeDays] = useState(String(currentVer.policy.maxFreezeDays));
  const [changeNote, setChangeNote] = useState('Cập nhật quyền lợi & chính sách gói tập');

  const handlePublishVersion = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const nextNum = plan.versions.length + 1;
      const nextEnts = currentVer.entitlements.map((ent) => {
        if (ent.totalCredits === null) return ent;
        const nextQty = Number(bucketCredits[ent.id] ?? ent.totalCredits);
        return {
          ...ent,
          id: `${ent.id}_v${nextNum}`,
          totalCredits: nextQty,
          labelVi: ent.labelVi.replace(/^\d+/, String(nextQty)),
          labelEn: ent.labelEn.replace(/^\d+/, String(nextQty)),
        };
      });
      const pv = serviceGateway.publishNewPlanVersion(account, plan.id, {
        priceVnd: Number(priceVnd),
        durationDays: Number(durationDays),
        entitlements: nextEnts,
        policy: {
          ...currentVer.policy,
          id: `${currentVer.policy.id}_v${nextNum}`,
          cancellationDeadlineHours: Number(cancelHours),
          maxFreezeDays: Number(maxFreezeDays),
        },
        changeNote,
      });
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? `Đã phát hành phiên bản v${pv.versionNumber}` : `Published v${pv.versionNumber}`,
        detail:
          locale === 'vi'
            ? 'Các gói v cũ đã bán vẫn giữ nguyên quyền lợi gốc.'
            : 'Existing memberships retain original version terms.',
      });
    } catch (err) {
      pushToast({ kind: 'error', title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err) });
    }
  };

  const holdersByVersion = plan.versions.map((v) => ({
    version: v,
    count: db.memberships.filter((ms) => ms.planVersionId === v.id).length,
  }));

  return (
    <div className="space-y-6">
      <Link to="/management/plans" className="text-xs font-semibold text-[#686D76] hover:text-[#17181C]">
        ← {locale === 'vi' ? 'Danh sách gói hội viên' : 'Membership plans'}
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Surface className="lg:col-span-6 p-6 space-y-4">
          <h1 className="font-display font-extrabold text-xl text-[#17181C]">
            {locale === 'vi' ? plan.nameVi : plan.nameEn} · {plan.code}
          </h1>
          <p className="text-xs text-[#686D76]">
            {locale === 'vi'
              ? 'Phát hành phiên bản mới (bất biến) — hội viên mua trước đó vẫn giữ nguyên số buổi đã ký.'
              : 'Publishing a new immutable version never retro-edits previously purchased memberships.'}
          </p>

          <form onSubmit={handlePublishVersion} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={locale === 'vi' ? 'Giá mới (VND)' : 'New Price (VND)'}
                type="number"
                value={priceVnd}
                onChange={(e) => setPriceVnd(e.target.value)}
              />
              <Input
                label={locale === 'vi' ? 'Thời hạn (ngày)' : 'Duration (days)'}
                type="number"
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
              />
            </div>
            {currentVer.entitlements
              .filter((ent) => ent.totalCredits !== null)
              .map((ent) => (
                <Input
                  key={ent.id}
                  label={
                    locale === 'vi'
                      ? `Số lượt — ${ent.labelVi}`
                      : `Credits — ${ent.labelEn}`
                  }
                  type="number"
                  min={1}
                  value={bucketCredits[ent.id] ?? String(ent.totalCredits)}
                  onChange={(e) =>
                    setBucketCredits((prev) => ({ ...prev, [ent.id]: e.target.value }))
                  }
                />
              ))}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={locale === 'vi' ? 'Hạn hủy miễn phí (giờ)' : 'Free Cancel Cutoff (hrs)'}
                type="number"
                min={0}
                max={72}
                value={cancelHours}
                onChange={(e) => setCancelHours(e.target.value)}
              />
              <Input
                label={locale === 'vi' ? 'Bảo lưu tối đa (ngày)' : 'Max Freeze Days'}
                type="number"
                min={0}
                max={90}
                value={maxFreezeDays}
                onChange={(e) => setMaxFreezeDays(e.target.value)}
              />
            </div>
            <Input
              label={locale === 'vi' ? 'Ghi chú thay đổi phiên bản' : 'Version Change Note'}
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              required
            />
            <Button type="submit" variant="solar" className="w-full">
              {locale === 'vi' ? 'Phát hành phiên bản gói mới' : 'Publish New Plan Version'}
            </Button>
          </form>
        </Surface>

        <Surface className="lg:col-span-6 p-6 space-y-4">
          <h2 className="font-display font-bold text-base text-[#17181C]">
            {locale === 'vi' ? 'Lịch sử phiên bản & Số hội viên đang giữ' : 'Version History & Active Snapshots'}
          </h2>
          <div className="space-y-3">
            {holdersByVersion.map(({ version, count }) => (
              <div
                key={version.id}
                className={`p-4 rounded-[12px] border ${
                  version.isCurrent ? 'bg-[#FFFDF5] border-[#FFD43B]' : 'bg-[#F7F8FA] border-[#E2E4E8]'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-tabular font-bold">
                    {locale === 'vi'
                      ? `Phiên bản v${version.versionNumber} ${version.isCurrent ? '(HIỆN HÀNH)' : '(LƯU TRỮ CŨ)'}`
                      : `v${version.versionNumber} ${version.isCurrent ? '(CURRENT)' : '(LEGACY)'}`}
                  </span>
                  <span className="font-mono-tabular font-semibold">
                    {count} {locale === 'vi' ? 'hợp đồng' : 'contracts'}
                  </span>
                </div>
                <p className="font-mono-tabular text-sm font-bold text-[#17181C] mt-1">
                  {formatVnd(version.priceVnd, locale)} · {version.durationDays} {locale === 'vi' ? 'ngày' : 'days'}
                </p>
                <ul className="text-xs text-[#686D76] mt-1">
                  {version.entitlements.map((e) => (
                    <li key={e.id}>• {locale === 'vi' ? e.labelVi : e.labelEn}</li>
                  ))}
                </ul>
                {version.changeNote && (
                  <p className="text-[11px] text-[#686D76] mt-1 italic">{version.changeNote}</p>
                )}
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
};

// ===========================================================================
// 2. MEMBERSHIPS LIST, DISCIPLINES, SERVICES, TRAINERS, STAFF
// ===========================================================================
export const MembershipsListPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.memberships
      .filter((ms) => {
        if (statusFilter !== 'ALL' && ms.status !== statusFilter) return false;
        if (!q) return true;
        const member = db.members.find((m) => m.id === ms.memberId);
        return (
          (member?.fullName.toLowerCase().includes(q) ?? false) ||
          (member?.memberCode.toLowerCase().includes(q) ?? false) ||
          ms.planNameSnapshotVi.toLowerCase().includes(q) ||
          ms.planNameSnapshotEn.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => parseMs(b.startsAt) - parseMs(a.startsAt));
  }, [db.memberships, db.members, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-5">
      <PageHeader
        overline={locale === 'vi' ? 'DANH SÁCH THẺ HỘI VIÊN' : 'MEMBERSHIPS REGISTRY'}
        title={
          locale === 'vi'
            ? `Danh sách Thẻ hội viên (${db.memberships.length})`
            : `Memberships Registry (${db.memberships.length})`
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
          locale === 'vi' ? `${rows.length} / ${db.memberships.length} gói` : `${rows.length} / ${db.memberships.length}`
        }
      >
        <SearchField
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm hội viên, mã KNTQ, gói...' : 'Search member, code, plan...'}
          className="flex-1 min-w-[220px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc trạng thái thẻ' : 'Filter membership status'}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-48"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả trạng thái' : 'All statuses' },
            { value: 'ACTIVE', label: translateStatus('ACTIVE', locale) },
            { value: 'FROZEN', label: translateStatus('FROZEN', locale) },
            { value: 'EXPIRED', label: translateStatus('EXPIRED', locale) },
            { value: 'PENDING_PAYMENT', label: translateStatus('PENDING_PAYMENT', locale) },
          ]}
        />
      </FilterBar>

      <Surface className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">{locale === 'vi' ? 'Hội viên' : 'Member'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Gói & Phiên bản' : 'Plan Snapshot'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Thời hạn' : 'Window'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Trạng thái' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-6">
                    <EmptyState
                      title={locale === 'vi' ? 'Không có thẻ hội viên phù hợp' : 'No matching memberships'}
                      description={
                        locale === 'vi'
                          ? 'Thử xóa từ khóa hoặc chọn lại bộ lọc trạng thái.'
                          : 'Try clearing the search query or changing the status filter.'
                      }
                    />
                  </td>
                </tr>
              ) : (
                paged.map((ms) => {
                  const member = db.members.find((m) => m.id === ms.memberId);
                  return (
                    <tr key={ms.id}>
                      <td className="py-3 px-4 font-semibold">
                        <Link to={`/management/members/${ms.memberId}`} className="hover:underline">
                          {member?.fullName ?? ms.memberId}
                        </Link>
                        <div className="font-mono-tabular text-[11px] text-[#686D76]">{member?.memberCode}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div>{locale === 'vi' ? ms.planNameSnapshotVi : ms.planNameSnapshotEn}</div>
                        <div className="text-[11px] text-[#686D76]">{formatPlanVersionLabel(db, ms.planId, ms.planVersionId, locale)}</div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular">
                        {formatDisplayDate(ms.startsAt, locale)} → {formatDisplayDate(ms.endsAt, locale)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={ms.status} locale={locale} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-[#E9EAEE]">
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={rows.length}
            pageSize={pageSize}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
          />
        </div>
      </Surface>
    </div>
  );
};

export const DisciplinesAdminPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  return (
    <div className="space-y-5">
      <h1 className="kinetiq-page-title font-display font-extrabold text-[#17181C]">
        {locale === 'vi' ? 'Danh mục 5 Bộ môn' : 'Disciplines Catalog'}
      </h1>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {db.disciplines.map((d) => (
          <Surface key={d.id} className="p-5 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono-tabular text-[#686D76]">
              <span>{formatDeliveryModes(d.supportedModes, locale)}</span>
              <StatusBadge status={d.isActive ? 'ACTIVE' : 'INACTIVE'} locale={locale} />
            </div>
            <h2 className="font-display font-bold text-lg text-[#17181C]">
              {locale === 'vi' ? d.nameVi : d.nameEn}
            </h2>
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? d.descriptionVi : d.descriptionEn}</p>
            <div className="pt-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  try {
                    serviceGateway.updateDiscipline(account, d.id, { isActive: !d.isActive });
                    pushToast({ kind: 'success', title: `${d.slug}: ${!d.isActive ? 'ACTIVE' : 'INACTIVE'}` });
                  } catch (err) {
                    pushToast({
                      kind: 'error',
                      title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                    });
                  }
                }}
              >
                {d.isActive ? (locale === 'vi' ? 'Tạm ngưng bộ môn' : 'Deactivate') : (locale === 'vi' ? 'Kích hoạt lại' : 'Activate')}
              </Button>
            </div>
          </Surface>
        ))}
      </div>
    </div>
  );
};

export const ServicesAdminPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  return (
    <div className="space-y-5">
      <h1 className="kinetiq-page-title font-display font-extrabold text-[#17181C]">
        {locale === 'vi' ? 'Danh mục Dịch vụ & Định mức thời gian' : 'Service Offerings'}
      </h1>
      <Surface className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
            <tr>
              <th className="py-3 px-4">Code</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Tên dịch vụ' : 'Service'}</th>
              <th className="py-3 px-4">Mode</th>
              <th className="py-3 px-4">Duration / Buffer</th>
              <th className="py-3 px-4">Default Cap</th>
              <th className="py-3 px-4">{locale === 'vi' ? 'Trạng thái' : 'Status'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9EAEE]">
            {db.services.map((s) => (
              <tr key={s.id}>
                <td className="py-3 px-4 font-mono-tabular font-bold">{s.code}</td>
                <td className="py-3 px-4 font-semibold">{locale === 'vi' ? s.nameVi : s.nameEn}</td>
                <td className="py-3 px-4"><StatusBadge status={s.deliveryMode} locale={locale} /></td>
                <td className="py-3 px-4 font-mono-tabular">{s.durationMinutes}m (+{s.cleaningBufferMinutes}m)</td>
                <td className="py-3 px-4 font-mono-tabular">{s.defaultCapacity}</td>
                <td className="py-3 px-4">
                  <Button
                    size="sm"
                    variant={s.isActive ? 'outline' : 'carbon'}
                    onClick={() => {
                      try {
                        serviceGateway.updateServiceOffering(account, s.id, { isActive: !s.isActive });
                        pushToast({ kind: 'success', title: `${s.code}: ${!s.isActive ? 'ACTIVE' : 'INACTIVE'}` });
                      } catch (err) {
                        pushToast({
                          kind: 'error',
                          title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                        });
                      }
                    }}
                  >
                    {s.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>
    </div>
  );
};

export const TrainersAdminPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const [search, setSearch] = useState('');
  const [discFilter, setDiscFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 9;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.trainers.filter((t) => {
      if (discFilter !== 'ALL' && !t.qualifiedDisciplineIds.includes(discFilter)) return false;
      if (!q) return true;
      return (
        t.fullName.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.certifications.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [db.trainers, search, discFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? `Huấn luyện viên (${db.trainers.length})` : `Trainers (${db.trainers.length})`}
        </h1>
        <div className="flex flex-wrap gap-2">
          <SearchField
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder={locale === 'vi' ? 'Tìm HLV, chứng chỉ...' : 'Search coach, cert...'}
            className="w-56"
          />
          <SelectField
            ariaLabel={locale === 'vi' ? 'Lọc theo bộ môn' : 'Filter by discipline'}
            value={discFilter}
            onChange={(v) => {
              setDiscFilter(v);
              setPage(1);
            }}
            className="w-48"
            options={[
              { value: 'ALL', label: locale === 'vi' ? 'Tất cả bộ môn' : 'All disciplines' },
              ...db.disciplines.map((d) => ({
                value: d.id,
                label: locale === 'vi' ? d.nameVi : d.nameEn,
              })),
            ]}
          />
        </div>
      </div>

      {paged.length === 0 ? (
        <EmptyState
          title={locale === 'vi' ? 'Không tìm thấy huấn luyện viên' : 'No matching trainers'}
          description={
            locale === 'vi'
              ? 'Thử đặt lại từ khóa tìm kiếm hoặc chọn tất cả bộ môn.'
              : 'Try clearing the search query or selecting all disciplines.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {paged.map((t) => (
            <Surface key={t.id} className="p-4 flex items-start gap-3">
              <TrainerAvatar fullName={t.fullName} avatarCode={t.avatarCode} />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#17181C] truncate">{t.fullName}</p>
                <p className="font-mono-tabular text-[11px] text-[#686D76]">{t.email}</p>
                <p className="text-[11px] text-[#17181C] mt-1">{t.certifications.join(', ')}</p>
              </div>
            </Surface>
          ))}
        </div>
      )}
      <Pagination
        page={safePage}
        totalPages={totalPages}
        onPageChange={setPage}
        totalItems={filtered.length}
        pageSize={pageSize}
      />
    </div>
  );
};

export const StaffAdminPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  const [activeTab, setActiveTab] = useState<'STAFF' | 'ALL_ACCOUNTS'>('STAFF');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    accountId: string;
    email: string;
    displayName: string;
    currentRole: Role;
    targetRole: Role;
  } | null>(null);
  const [roleReason, setRoleReason] = useState('');
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    accountId: string;
    email: string;
    nextStatus: 'ACTIVE' | 'SUSPENDED';
  } | null>(null);
  const [resetPwTarget, setResetPwTarget] = useState<{
    accountId: string;
    email: string;
  } | null>(null);
  const [tempPassword, setTempPassword] = useState('');
  const [resetReason, setResetReason] = useState('');
  const [resetErr, setResetErr] = useState<string | null>(null);

  const rolePreview = useMemo(() => {
    if (!pendingRoleChange || !account) return null;
    try {
      return serviceGateway.previewAccountRoleChangeImpact(
        account,
        pendingRoleChange.accountId,
        pendingRoleChange.targetRole,
      );
    } catch {
      return null;
    }
  }, [account, pendingRoleChange]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.staff.filter((st) => {
      const acc = db.accounts.find((a) => a.id === st.accountId);
      const effectiveRole = acc?.role ?? st.role;
      if (roleFilter !== 'ALL' && effectiveRole !== roleFilter) return false;
      if (!q) return true;
      return (
        st.fullName.toLowerCase().includes(q) ||
        st.email.toLowerCase().includes(q) ||
        st.departmentVi.toLowerCase().includes(q)
      );
    });
  }, [db.staff, db.accounts, search, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.accounts.filter((a) => {
      if (roleFilter !== 'ALL' && a.role !== roleFilter) return false;
      if (!q) return true;
      return (
        a.displayName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        translateRole(a.role, locale).toLowerCase().includes(q)
      );
    });
  }, [db.accounts, search, roleFilter, locale]);

  const roleSelectOptions = [
    { value: 'RECEPTIONIST', label: translateRole('RECEPTIONIST', locale) },
    { value: 'TRAINER', label: translateRole('TRAINER', locale) },
    { value: 'ACCOUNTANT', label: translateRole('ACCOUNTANT', locale) },
    { value: 'MANAGER', label: translateRole('MANAGER', locale) },
    { value: 'SYSTEM_ADMIN', label: translateRole('SYSTEM_ADMIN', locale) },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        overline={locale === 'vi' ? 'NHÂN SỰ & PHÂN QUYỀN' : 'STAFF & ACCESS'}
        title={locale === 'vi' ? 'Nhân sự & Phân quyền tài khoản' : 'Staff & Role Access'}
      />

      {account?.role === 'SYSTEM_ADMIN' && (
        <div className="inline-flex rounded-[10px] border border-[#E2E4E8] bg-[#F7F8FA] p-1 gap-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setActiveTab('STAFF');
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-[7px] cursor-pointer transition-colors ${
              activeTab === 'STAFF' ? 'bg-[#17181C] text-white' : 'text-[#565B64] hover:text-[#17181C]'
            }`}
          >
            {locale === 'vi' ? `Nhân sự nội bộ (${db.staff.length})` : `Internal Staff (${db.staff.length})`}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('ALL_ACCOUNTS');
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-[7px] cursor-pointer transition-colors ${
              activeTab === 'ALL_ACCOUNTS' ? 'bg-[#17181C] text-white' : 'text-[#565B64] hover:text-[#17181C]'
            }`}
          >
            {locale === 'vi'
              ? `Tài khoản đăng nhập (${db.accounts.length})`
              : `All Login Accounts (${db.accounts.length})`}
          </button>
        </div>
      )}

      <FilterBar
        activeFilterCount={(search.trim() ? 1 : 0) + (roleFilter !== 'ALL' ? 1 : 0)}
        onResetFilters={() => {
          setSearch('');
          setRoleFilter('ALL');
          setPage(1);
        }}
        resetLabel={locale === 'vi' ? 'Đặt lại' : 'Reset'}
        resultText={
          activeTab === 'STAFF'
            ? locale === 'vi'
              ? `${filtered.length} / ${db.staff.length} nhân sự`
              : `${filtered.length} / ${db.staff.length}`
            : locale === 'vi'
              ? `${filteredAccounts.length} / ${db.accounts.length} tài khoản`
              : `${filteredAccounts.length} / ${db.accounts.length}`
        }
      >
        <SearchField
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm nhân sự, email...' : 'Search staff, email...'}
          className="flex-1 min-w-[220px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc theo vai trò' : 'Filter by role'}
          value={roleFilter}
          onChange={(v) => {
            setRoleFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-52"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả vai trò' : 'All roles' },
            ...(activeTab === 'ALL_ACCOUNTS'
              ? [{ value: 'MEMBER', label: translateRole('MEMBER', locale) }]
              : []),
            ...roleSelectOptions,
          ]}
        />
      </FilterBar>

      {activeTab === 'ALL_ACCOUNTS' && account?.role === 'SYSTEM_ADMIN' ? (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
                <tr>
                  <th className="py-3 px-3">{locale === 'vi' ? 'Tài khoản' : 'Account'}</th>
                  <th className="py-3 px-3">{locale === 'vi' ? 'Vai trò' : 'Role'}</th>
                  <th className="py-3 px-3">{locale === 'vi' ? 'Trạng thái & Bảo mật' : 'Status & Security'}</th>
                  <th className="py-3 px-3 text-right">{locale === 'vi' ? 'Thao tác quản trị' : 'Admin Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAEE]">
                {filteredAccounts.map((acc) => {
                  const isLocked = Boolean(acc.lockedUntil && acc.lockedUntil > db.demoClockIso);
                  return (
                    <tr key={acc.id} className="hover:bg-[#F8F7F4]/60">
                      <td className="py-3 px-3">
                        <p className="font-semibold text-[#17181C]">{acc.displayName}</p>
                        <p className="font-mono-tabular text-[11px] text-[#686D76]">{acc.email}</p>
                      </td>
                      <td className="py-3 px-3 font-medium text-[#17181C]">
                        {translateRole(acc.role, locale)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={acc.status} locale={locale} />
                          {isLocked && (
                            <span className="px-2 py-0.5 rounded-full bg-[#FEE4E2] text-[#B42318] font-semibold text-[11px]">
                              {locale === 'vi'
                                ? `Tạm khóa (${acc.failedLoginAttempts ?? 0} lần sai)`
                                : `Locked (${acc.failedLoginAttempts ?? 0} fails)`}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {(isLocked || acc.status === 'SUSPENDED') && (
                            <Button
                              size="sm"
                              variant="solar"
                              onClick={() => {
                                try {
                                  serviceGateway.unlockAccountByAdmin(account, {
                                    accountId: acc.id,
                                    reason: 'Quản trị viên mở khóa bảo mật tài khoản',
                                  });
                                  pushToast({
                                    kind: 'success',
                                    title:
                                      locale === 'vi'
                                        ? `Đã mở khóa tài khoản ${acc.email}`
                                        : `Unlocked ${acc.email}`,
                                  });
                                } catch (err) {
                                  pushToast({
                                    kind: 'error',
                                    title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                                  });
                                }
                              }}
                            >
                              {locale === 'vi' ? 'Mở khóa' : 'Unlock'}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant={acc.status === 'ACTIVE' ? 'outline' : 'danger'}
                            disabled={acc.id === account.id}
                            onClick={() => {
                              const nextSt = acc.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
                              setPendingStatusChange({
                                accountId: acc.id,
                                email: acc.email,
                                nextStatus: nextSt,
                              });
                            }}
                          >
                            {acc.status === 'ACTIVE'
                              ? locale === 'vi'
                                ? 'Đang hoạt động'
                                : 'Active'
                              : locale === 'vi'
                                ? 'Tạm khóa'
                                : 'Suspended'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setResetPwTarget({ accountId: acc.id, email: acc.email });
                              setTempPassword('');
                              setResetReason('');
                              setResetErr(null);
                            }}
                          >
                            {locale === 'vi' ? 'Đặt lại MK' : 'Reset PW'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>
      ) : (
      <Surface className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">{locale === 'vi' ? 'Họ tên' : 'Name'}</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Phòng ban' : 'Department'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Vai trò phân quyền' : 'Access Role'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-6">
                    <EmptyState
                      title={locale === 'vi' ? 'Không có nhân sự phù hợp' : 'No matching staff'}
                      description={
                        locale === 'vi'
                          ? 'Thử đặt lại bộ lọc vai trò hoặc từ khóa tìm kiếm.'
                          : 'Try clearing the role filter or search query.'
                      }
                    />
                  </td>
                </tr>
              ) : (
                paged.map((st) => {
                  const acc = db.accounts.find((a) => a.id === st.accountId);
                  return (
                    <tr key={st.id}>
                      <td className="py-3 px-4 font-semibold">{st.fullName}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[#686D76]">{st.email}</td>
                      <td className="py-3 px-4">{locale === 'vi' ? st.departmentVi : st.departmentEn}</td>
                      <td className="py-3 px-4">
                        {account?.role === 'SYSTEM_ADMIN' && acc ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <SelectField
                              ariaLabel={locale === 'vi' ? `Vai trò tài khoản ${acc.email}` : `Role for ${acc.email}`}
                              value={acc.role}
                              onChange={(nextVal) => {
                                const nextRole = nextVal as Role;
                                if (nextRole === acc.role) return;
                                setRoleReason('');
                                setPendingRoleChange({
                                  accountId: acc.id,
                                  email: acc.email,
                                  displayName: acc.displayName,
                                  currentRole: acc.role,
                                  targetRole: nextRole,
                                });
                              }}
                              className="w-44"
                              triggerClassName="h-9 text-xs"
                              options={roleSelectOptions}
                            />
                            <Button
                              size="sm"
                              variant={acc.status === 'ACTIVE' ? 'outline' : 'danger'}
                              disabled={acc.id === account.id}
                              onClick={() => {
                                const nextSt = acc.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
                                setPendingStatusChange({
                                  accountId: acc.id,
                                  email: acc.email,
                                  nextStatus: nextSt,
                                });
                              }}
                            >
                              {acc.status === 'ACTIVE'
                                ? locale === 'vi'
                                  ? 'Đang hoạt động'
                                  : 'Active'
                                : locale === 'vi'
                                  ? 'Tạm khóa'
                                  : 'Suspended'}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setResetPwTarget({ accountId: acc.id, email: acc.email });
                                setTempPassword('');
                                setResetReason('');
                                setResetErr(null);
                              }}
                            >
                              {locale === 'vi' ? 'Đặt lại MK' : 'Reset PW'}
                            </Button>
                          </div>
                        ) : (
                          <span>{translateRole(st.role, locale)}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-[#E9EAEE]">
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={filtered.length}
            pageSize={pageSize}
          />
        </div>
      </Surface>
      )}

      <ConfirmDialog
        open={Boolean(pendingRoleChange)}
        onClose={() => setPendingRoleChange(null)}
        title={locale === 'vi' ? 'Xác nhận thay đổi vai trò RBAC' : 'Confirm RBAC Role Change'}
        description={
          pendingRoleChange
            ? rolePreview && !rolePreview.allowed
              ? (locale === 'vi' ? rolePreview.blockingReasonVi : rolePreview.blockingReasonEn) ?? ''
              : locale === 'vi'
                ? `Chuyển quyền tài khoản ${pendingRoleChange.displayName} (${pendingRoleChange.email}) từ ${translateRole(pendingRoleChange.currentRole, locale)} sang ${translateRole(pendingRoleChange.targetRole, locale)}. Thay đổi sẽ được ghi nhận vào Nhật ký kiểm toán.`
                : `Change ${pendingRoleChange.displayName} (${pendingRoleChange.email}) from ${translateRole(pendingRoleChange.currentRole, locale)} to ${translateRole(pendingRoleChange.targetRole, locale)}. Logged in Audit Trail.`
            : ''
        }
        confirmLabel={locale === 'vi' ? 'Xác nhận đổi quyền' : 'Confirm Role Change'}
        confirmDisabled={Boolean(rolePreview && !rolePreview.allowed)}
        onConfirm={() => {
          if (!pendingRoleChange) return;
          try {
            serviceGateway.updateAccountRole(
              account,
              pendingRoleChange.accountId,
              pendingRoleChange.targetRole,
              roleReason.trim() || undefined,
            );
            pushToast({
              kind: 'success',
              title: locale === 'vi' ? 'Đã cập nhật vai trò tài khoản' : 'Updated RBAC role',
              detail: `${pendingRoleChange.email} → ${translateRole(pendingRoleChange.targetRole, locale)}`,
            });
            setPendingRoleChange(null);
          } catch (err) {
            pushToast({
              kind: 'error',
              title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
            });
          }
        }}
      >
        <div className="space-y-2 pt-1">
          {rolePreview && rolePreview.activeTrainerSessionsCount > 0 && (
            <p className="text-xs px-3 py-2 rounded-[8px] bg-[#FFF7D6] border border-[#F5B700]/50 text-[#17181C]">
              {locale === 'vi'
                ? `Hồ sơ HLV liên kết đang có ${rolePreview.activeTrainerSessionsCount} buổi dạy mở lịch.`
                : `Linked coach has ${rolePreview.activeTrainerSessionsCount} upcoming published session(s).`}
            </p>
          )}
          <Input
            label={locale === 'vi' ? 'Lý do thay đổi quyền (Audit)' : 'Audit Reason (Optional)'}
            value={roleReason}
            onChange={(e) => setRoleReason(e.target.value)}
            placeholder={locale === 'vi' ? 'VD: Bổ nhiệm quản lý ca tối' : 'e.g., Shift supervisor promotion'}
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(pendingStatusChange)}
        onClose={() => setPendingStatusChange(null)}
        title={
          pendingStatusChange?.nextStatus === 'SUSPENDED'
            ? locale === 'vi'
              ? 'Tạm khóa tài khoản nhân sự'
              : 'Suspend Staff Account'
            : locale === 'vi'
              ? 'Mở khóa tài khoản nhân sự'
              : 'Reactivate Staff Account'
        }
        description={
          pendingStatusChange
            ? locale === 'vi'
              ? `Xác nhận chuyển trạng thái tài khoản ${pendingStatusChange.email} sang ${pendingStatusChange.nextStatus === 'ACTIVE' ? 'Đang hoạt động' : 'Tạm khóa'}?`
              : `Confirm changing account ${pendingStatusChange.email} status to ${pendingStatusChange.nextStatus === 'ACTIVE' ? 'Active' : 'Suspended'}?`
            : ''
        }
        variant={pendingStatusChange?.nextStatus === 'SUSPENDED' ? 'danger' : 'solar'}
        confirmLabel={locale === 'vi' ? 'Xác nhận' : 'Confirm'}
        onConfirm={() => {
          if (!pendingStatusChange) return;
          try {
            serviceGateway.updateAccountStatus(
              account,
              pendingStatusChange.accountId,
              pendingStatusChange.nextStatus,
            );
            pushToast({
              kind: 'success',
              title: `${pendingStatusChange.email}: ${pendingStatusChange.nextStatus === 'ACTIVE' ? (locale === 'vi' ? 'Đang hoạt động' : 'Active') : (locale === 'vi' ? 'Tạm khóa' : 'Suspended')}`,
            });
            setPendingStatusChange(null);
          } catch (err) {
            pushToast({
              kind: 'error',
              title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
            });
          }
        }}
      />

      <Dialog
        open={Boolean(resetPwTarget)}
        onClose={() => setResetPwTarget(null)}
        title={locale === 'vi' ? 'Cấp lại mật khẩu tạm thời (Quản trị viên)' : 'Admin Password Reset'}
        subtitle={resetPwTarget?.email}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!resetPwTarget) return;
            setResetErr(null);
            try {
              serviceGateway.resetAccountPasswordByAdmin(account, {
                accountId: resetPwTarget.accountId,
                newTemporaryPassword: tempPassword,
                reason: resetReason,
              });
              pushToast({
                kind: 'success',
                title: locale === 'vi' ? `Đã đặt lại mật khẩu cho ${resetPwTarget.email}` : 'Password reset complete',
              });
              setResetPwTarget(null);
            } catch (err) {
              setResetErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
            }
          }}
          className="space-y-3.5 text-xs"
        >
          {resetErr && <ErrorState message={resetErr} />}
          <Input
            label={locale === 'vi' ? 'Mật khẩu tạm thời (đạt chuẩn chính sách)' : 'Temporary Password'}
            type="text"
            value={tempPassword}
            onChange={(e) => setTempPassword(e.target.value)}
            placeholder="Ví dụ: KinetiqTemp#2026"
            required
          />
          <Input
            label={locale === 'vi' ? 'Lý do cấp lại mật khẩu (bắt buộc)' : 'Audit Reason (required)'}
            value={resetReason}
            onChange={(e) => setResetReason(e.target.value)}
            placeholder="Ví dụ: Nhân sự quên mật khẩu, xác nhận trực tiếp"
            required
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setResetPwTarget(null)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="solar">
              {locale === 'vi' ? 'Xác nhận đặt lại' : 'Reset Password'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
