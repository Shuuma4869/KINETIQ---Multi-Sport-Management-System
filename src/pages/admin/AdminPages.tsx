import React, { useMemo, useState } from 'react';
import { Clock, Play, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROLE_CAPABILITIES } from '../../domains/identity/rbac';
import { computeSystemIntegrityReport } from '../../domains/reporting/enterpriseAnalytics';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { formatDisplayDateTime } from '../../domains/shared/time';
import { Role } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { DEMO_SCENARIOS, ScenarioCategory } from '../../mocks/scenarios/scenarios';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { formatCapability } from '../../shared/i18n/displayFormatters';
import { translateRole } from '../../shared/i18n/translations';
import { LiveClockBadge } from '../../shared/ui/LiveClockBadge';
import {
  Button,
  Dialog,
  Pagination,
  SearchField,
  Surface,
  Tabs,
  useToastStore,
} from '../../shared/ui/Primitives';
import { getHomeRouteForRole } from '../auth/AuthPages';

function getAccountIdForRole(role: Role): string {
  switch (role) {
    case 'MEMBER':
      return 'acc_member_01';
    case 'RECEPTIONIST':
      return 'acc_reception';
    case 'TRAINER':
      return 'acc_trainer_01';
    case 'ACCOUNTANT':
      return 'acc_finance';
    case 'MANAGER':
      return 'acc_manager';
    case 'SYSTEM_ADMIN':
      return 'acc_admin';
    default:
      return 'acc_member_01';
  }
}

export const AdminAndDemoControlPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const account = useCurrentAccount();
  const {
    db,
    driver,
    persistenceStatus,
    persistenceError,
    recoveredFromCorruption,
    recoveryReason,
    hasBackupSnapshot,
    resetAllDemoData,
    loginAsDemoAccount,
    importSnapshot,
    restoreBackupSnapshot,
  } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ScenarioCategory>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [lastResult, setLastResult] = useState<{
    id: string;
    ok: boolean;
    msg: string;
    targetRoute?: string;
    verifyRole?: Role;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const filteredScenarios = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DEMO_SCENARIOS.filter((sc) => {
      if (categoryFilter !== 'ALL' && sc.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        sc.code.toLowerCase().includes(q) ||
        sc.titleVi.toLowerCase().includes(q) ||
        sc.titleEn.toLowerCase().includes(q) ||
        sc.summaryVi.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredScenarios.length / pageSize));
  const pagedScenarios = filteredScenarios.slice((page - 1) * pageSize, page * pageSize);

  const advanceClock = (minutes: number, label: string) => {
    try {
      const next = serviceGateway.advanceDemoClock(account, minutes);
      soundEngine.play('clock.tick');
      pushToast({
        kind: 'info',
        silent: true,
        title: `DemoClock ${label}`,
        detail: formatDisplayDateTime(next.demoClockIso, locale),
      });
    } catch (err) {
      const msg = err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err);
      pushToast({ kind: 'error', title: msg });
    }
  };

  const syncClockNow = () => {
    try {
      const next = serviceGateway.syncDemoClockToNow(account);
      soundEngine.play('clock.tick');
      pushToast({
        kind: 'success',
        silent: true,
        title: locale === 'vi' ? 'Đã đồng bộ DemoClock theo giờ thực' : 'DemoClock synced to real time',
        detail: formatDisplayDateTime(next.demoClockIso, locale),
      });
    } catch (err) {
      const msg = err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err);
      pushToast({ kind: 'error', title: msg });
    }
  };

  const inspectWithRole = (targetRoute: string, role?: Role) => {
    if (role && account?.role !== role) {
      const accId = getAccountIdForRole(role);
      const switched = loginAsDemoAccount(accId);
      pushToast({
        kind: 'info',
        title:
          locale === 'vi'
            ? `Đã chuyển vai trò → ${translateRole(switched.role, locale)}`
            : `Switched role → ${translateRole(switched.role, locale)}`,
        detail: targetRoute,
      });
      navigate(targetRoute);
      return;
    }
    navigate(targetRoute);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono-tabular text-xs uppercase tracking-wider text-[#686D76]">
            {locale === 'vi' ? 'QUẢN TRỊ & TRÌNH DIỄN HỆ THỐNG' : 'ADMINISTRATION & DEMO ENGINE'}
          </p>
          <h1 className="kinetiq-page-title font-display font-extrabold text-[#17181C]">
            {locale === 'vi'
              ? `Demo Clock, ${DEMO_SCENARIOS.length} Kịch bản & Phân quyền RBAC`
              : `Demo Clock, ${DEMO_SCENARIOS.length} Scenarios & RBAC`}
          </h1>
        </div>
        <Button variant="danger" size="sm" onClick={() => setConfirmReset(true)}>
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{locale === 'vi' ? 'Khôi phục dữ liệu gốc' : 'Reset Demo Data'}</span>
        </Button>
      </div>

      {/* Live Real-Time Wall Clock + Deterministic DemoClock */}
      <Surface className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-[#17181C]" />
            <div>
              <h2 className="font-display font-bold text-base text-[#17181C]">
                {locale === 'vi'
                  ? 'Đồng hồ Thời gian Thực & Bộ điều khiển Demo Clock'
                  : 'Live Wall Clock & Deterministic Demo Clock'}
              </h2>
              <p className="text-xs text-[#686D76]">
                {locale === 'vi'
                  ? 'Tua Demo Clock để kích hoạt hết hạn Offer 30 phút, mốc hủy 4 giờ, điểm danh No-show và hết hạn gói — hoặc đồng bộ giờ thực.'
                  : 'Advance DemoClock deterministically for 30m offer expiry, 4h cutoff, no-show & plan expiry — or sync to current wall clock.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LiveClockBadge locale={locale} />
            <span className="px-3 py-1.5 rounded-[8px] bg-[#17181C] text-[#FFD43B] font-mono-tabular text-xs font-bold">
              DemoClock: {db.demoClockIso}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => advanceClock(15, '+15m')}>
            +15m
          </Button>
          <Button size="sm" variant="outline" onClick={() => advanceClock(35, '+35m')}>
            +35m (Offer Expiry)
          </Button>
          <Button size="sm" variant="outline" onClick={() => advanceClock(240, '+4h')}>
            +4h (Cancel Cutoff)
          </Button>
          <Button size="sm" variant="outline" onClick={() => advanceClock(1440, '+1d')}>
            +1 day
          </Button>
          <Button size="sm" variant="outline" onClick={() => advanceClock(66240, '+46d')}>
            +46 days (Plan Expiry)
          </Button>
          <Button size="sm" variant="carbon" onClick={syncClockNow}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{locale === 'vi' ? 'Đồng bộ theo giờ thực' : 'Sync to Real Time'}</span>
          </Button>
        </div>
      </Surface>

      {/* Browser Persistence & Validated Snapshot Export/Import */}
      <Surface className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-[#17181C]">
              {locale === 'vi' ? 'Lưu trữ Trình duyệt & Quản lý Snapshot' : 'Browser Persistence & Snapshot Recovery'}
            </h2>
            <p className="text-xs text-[#686D76]">
              Driver: <span className="font-mono-tabular font-bold text-[#17181C]">{driver}</span> · Status:{' '}
              <span className="font-mono-tabular font-bold text-[#17181C]">{persistenceStatus}</span>
              {persistenceError ? ` · Error: ${persistenceError}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const json = JSON.stringify(db, null, 2);
                const blob = new Blob([json], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `kinetiq-snapshot-${db.demoClockIso.slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                pushToast({ kind: 'success', title: locale === 'vi' ? 'Đã xuất snapshot JSON' : 'Snapshot JSON exported' });
              }}
            >
              {locale === 'vi' ? 'Xuất Snapshot JSON' : 'Export JSON'}
            </Button>
            <label className="inline-flex items-center h-9 px-3 rounded-[10px] border border-[#D8DBE2] bg-white text-xs font-semibold text-[#17181C] hover:bg-[#F7F8FA] cursor-pointer">
              <span>{locale === 'vi' ? 'Nhập Snapshot JSON' : 'Import JSON'}</span>
              <input
                type="file"
                accept="application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const text = await file.text();
                    await importSnapshot(text);
                    soundEngine.play('action.success');
                    pushToast({ kind: 'success', title: locale === 'vi' ? 'Đã khôi phục Snapshot hợp lệ' : 'Validated snapshot imported' });
                  } catch (err) {
                    soundEngine.play('action.error');
                    pushToast({ kind: 'error', title: err instanceof Error ? err.message : String(err) });
                  } finally {
                    e.target.value = '';
                  }
                }}
              />
            </label>
            {hasBackupSnapshot && (
              <Button
                size="sm"
                variant="carbon"
                onClick={async () => {
                  try {
                    await restoreBackupSnapshot();
                    soundEngine.play('action.success');
                    pushToast({ kind: 'success', title: locale === 'vi' ? 'Đã khôi phục bản sao lưu' : 'Pre-recovery backup restored' });
                  } catch (err) {
                    pushToast({ kind: 'error', title: err instanceof Error ? err.message : String(err) });
                  }
                }}
              >
                {locale === 'vi' ? 'Khôi phục Backup' : 'Restore Backup'}
              </Button>
            )}
          </div>
        </div>
        {recoveredFromCorruption && (
          <div className="p-3 rounded-[10px] bg-[#FFF7D6] border border-[#F5B700]/40 text-xs text-[#92400E]">
            {locale === 'vi'
              ? `Phát hiện dữ liệu lưu trước đó không hợp lệ nên hệ thống đã phục hồi an toàn (${recoveryReason ?? 'corrupt snapshot'}).`
              : `Corrupted persisted data was detected and safely recovered (${recoveryReason ?? 'corrupt snapshot'}).`}
          </div>
        )}
      </Surface>

      {/* 24 Executable Demo Scenarios with Filter + Pagination */}
      <Surface className="p-5 space-y-4">
        <div>
          <h2 className="font-display font-bold text-base text-[#17181C]">
            {locale === 'vi'
              ? `Trình chạy ${DEMO_SCENARIOS.length} Kịch bản Kiểm chứng Nghiệp vụ (DEMO-01..DEMO-24)`
              : `${DEMO_SCENARIOS.length} Executable Verification Scenarios`}
          </h2>
          <p className="text-xs text-[#686D76]">
            {locale === 'vi'
              ? 'Hỗ trợ tự động chuyển sang đúng vai trò được phân quyền khi mở trang kiểm chứng.'
              : 'Includes automatic role-matched switch when inspecting protected routes.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            activeId={categoryFilter}
            onChange={(id) => {
              setCategoryFilter(id as 'ALL' | ScenarioCategory);
              setPage(1);
            }}
            items={[
              { id: 'ALL', label: locale === 'vi' ? 'Tất cả' : 'All', count: DEMO_SCENARIOS.length },
              { id: 'CRM', label: 'CRM' },
              { id: 'MEMBERSHIP', label: 'Membership' },
              { id: 'BOOKING', label: 'Booking' },
              { id: 'OPERATIONS', label: 'Operations' },
              { id: 'FINANCE', label: 'Finance' },
              { id: 'SECURITY', label: 'RBAC' },
            ]}
          />
          <SearchField
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder={locale === 'vi' ? 'Tìm mã DEMO-..., tiêu đề...' : 'Search DEMO code or title...'}
            className="w-full sm:w-64"
          />
        </div>

        {lastResult && (
          <div
            className={`p-3.5 rounded-[10px] border flex flex-wrap items-center justify-between gap-3 text-xs ${
              lastResult.ok
                ? 'bg-[#E8F5EB] border-[#15803D]/30 text-[#15803D]'
                : 'bg-[#FDECE9] border-[#B42318]/30 text-[#B42318]'
            }`}
          >
            <span>
              <strong className="font-mono-tabular mr-2">{lastResult.id}:</strong>
              {lastResult.msg}
            </span>
            {lastResult.targetRoute && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => inspectWithRole(lastResult.targetRoute!, lastResult.verifyRole)}
              >
                {lastResult.verifyRole
                  ? locale === 'vi'
                    ? `Chuyển sang ${translateRole(lastResult.verifyRole, locale)} & Mở trang →`
                    : `Switch to ${translateRole(lastResult.verifyRole, locale)} & Inspect →`
                  : locale === 'vi'
                    ? 'Mở trang kiểm chứng →'
                    : 'Inspect Route →'}
              </Button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {pagedScenarios.map((sc) => (
            <div
              key={sc.id}
              className="p-4 rounded-[12px] border border-[#E2E4E8] bg-[#F7F8FA] flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-[11px] font-bold text-[#17181C]">
                    {sc.code} · {sc.category}
                  </span>
                  <span className="font-mono-tabular text-[10px] px-2 py-0.5 rounded bg-white border border-[#E2E4E8] text-[#494D56]">
                    {translateRole(sc.verifyRole, locale)}
                  </span>
                </div>
                <p className="text-sm font-bold text-[#17181C] mt-1">
                  {locale === 'vi' ? sc.titleVi : sc.titleEn}
                </p>
                <p className="text-xs text-[#686D76] mt-1">
                  {locale === 'vi' ? sc.summaryVi : sc.summaryEn}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E4E8]">
                <Button
                  size="sm"
                  variant="solar"
                  onClick={() => {
                    const out = sc.run(serviceGateway);
                    setLastResult({
                      id: sc.code,
                      ok: out.success,
                      msg: locale === 'vi' ? out.messageVi : out.messageEn,
                      targetRoute: out.targetRoute ?? sc.suggestedRoute,
                      verifyRole: out.verifyRole ?? sc.verifyRole,
                    });
                    pushToast({
                      kind: out.success ? 'success' : 'error',
                      title: sc.code,
                      detail: locale === 'vi' ? out.messageVi : out.messageEn,
                    });
                  }}
                >
                  <Play className="w-3 h-3" />
                  <span>{locale === 'vi' ? 'Chạy kịch bản' : 'Run Scenario'}</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => inspectWithRole(sc.suggestedRoute, sc.verifyRole)}
                >
                  {locale === 'vi'
                    ? `Mở (${translateRole(sc.verifyRole, locale)}) →`
                    : `Open (${translateRole(sc.verifyRole, locale)}) →`}
                </Button>
              </div>
            </div>
          ))}
        </div>

        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={filteredScenarios.length}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </Surface>

      {/* System Integrity & Enterprise Compliance Monitor */}
      {(() => {
        const integrity = computeSystemIntegrityReport(db);
        return (
          <Surface className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-base text-[#17181C]">
                  {locale === 'vi' ? 'Giám sát Toàn vẹn Dữ liệu & Tuân thủ Vận hành' : 'System Integrity & Compliance Monitor'}
                </h2>
                <p className="text-xs text-[#686D76]">
                  {locale === 'vi'
                    ? 'Kiểm tra tự động định luật bảo toàn lượt tập, tính toàn vẹn tham chiếu giữa các bảng và tiến độ hồ sơ các phòng ban.'
                    : 'Real-time checks across ledger conservation, referential integrity, and department compliance.'}
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  integrity.overallHealthy ? 'bg-[#E8F5EB] text-[#15803D]' : 'bg-[#FDECE9] text-[#B42318]'
                }`}
              >
                {integrity.overallHealthy ? 'Hệ thống an toàn & toàn vẹn' : 'Phát hiện sai lệch cần kiểm tra'}
              </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8]">
                <p className="text-[#686D76]">Bảo toàn sổ cái lượt tập</p>
                <p className={`font-bold mt-1 ${integrity.bucketConservationPassed ? 'text-[#15803D]' : 'text-[#B42318]'}`}>
                  {integrity.bucketConservationPassed ? 'Khớp 100% (0 lỗi)' : `${integrity.bucketViolationCount} sai lệch`}
                </p>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8]">
                <p className="text-[#686D76]">Dữ liệu mồ côi / Số dư âm</p>
                <p className="font-mono-tabular font-bold text-[#17181C] mt-1">
                  {integrity.orphanedBookingsCount + integrity.orphanedMembershipsCount + integrity.negativeCreditBucketsCount} lỗi
                </p>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8]">
                <p className="text-[#686D76]">Hoàn thiện hợp đồng & PAR-Q</p>
                <p className="font-mono-tabular font-bold text-[#17181C] mt-1">
                  {integrity.dossierCompletionPercent}% · {integrity.activeLockersCount} tủ đang dùng
                </p>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8]">
                <p className="text-[#686D76]">Hồ sơ CRM / HĐ VAT / Chốt sổ</p>
                <p className="font-mono-tabular font-bold text-[#17181C] mt-1">
                  {integrity.totalLeadsCount} · {integrity.vatIssuedCount} · {integrity.accountingClosingsCount}
                </p>
              </div>
            </div>
          </Surface>
        );
      })()}

      {/* RBAC Matrix + Strict Portal Scope */}
      <Surface className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#17181C]" />
          <h2 className="font-display font-bold text-base text-[#17181C]">
            {locale === 'vi'
              ? 'Ma trận Phân quyền Dịch vụ & Cổng truy cập tách biệt (7 Vai trò)'
              : '7-Role Service RBAC & Isolated Portal Matrix'}
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {Object.entries(ROLE_CAPABILITIES).map(([role, caps]) => (
            <div key={role} className="p-3.5 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-[#17181C]">{translateRole(role as Role, locale)}</p>
                <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-white border border-[#E2E4E8]">
                  {getHomeRouteForRole(role)}
                </span>
              </div>
              <ul className="space-y-0.5 text-[11px] text-[#494D56] list-disc list-inside">
                {caps.length > 0 ? (
                  caps.slice(0, 8).map((c) => <li key={c}>{formatCapability(c, locale)}</li>)
                ) : (
                  <li>{locale === 'vi' ? 'Chỉ xem công khai & gửi đăng ký tập thử' : 'Public read-only + trial submit'}</li>
                )}
                {caps.length > 8 && (
                  <li className="text-[#686D76] italic">
                    {locale === 'vi' ? `...và ${caps.length - 8} quyền nghiệp vụ khác` : `...and ${caps.length - 8} more`}
                  </li>
                )}
              </ul>
            </div>
          ))}
        </div>
      </Surface>

      <Dialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title={locale === 'vi' ? 'Xác nhận khôi phục dữ liệu mẫu?' : 'Confirm Reset Demo Database?'}
      >
        <div className="space-y-4">
          <p className="text-xs text-[#686D76]">
            {locale === 'vi'
              ? `Toàn bộ thay đổi cục bộ trong IndexedDB/localStorage sẽ được đặt lại về bộ dữ liệu chuẩn ban đầu (${db.members.length} hội viên, ${db.sessions.length} buổi tập, ${db.plans.length} gói hội viên, REF-08 bảo trì).`
              : 'All local persisted mutations will be wiped and restored to deterministic seed state.'}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmReset(false)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await resetAllDemoData();
                soundEngine.play('action.success');
                setConfirmReset(false);
                setLastResult(null);
                pushToast({
                  kind: 'success',
                  title: locale === 'vi' ? 'Đã khôi phục dữ liệu demo gốc' : 'Demo data reset complete',
                });
              }}
            >
              {locale === 'vi' ? 'Xác nhận Khôi phục' : 'Confirm Reset'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};
