import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { assertTrainerSessionScope } from '../../domains/identity/rbac';
import { evaluateMemberIdentity } from '../../domains/membership/tierDomain';
import { computeEffectiveSessionCapacity } from '../../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { formatDisplayDate, formatDisplayDateTime, formatDisplayTime, parseMs } from '../../domains/shared/time';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import {
  MembershipStandingBadge,
  MembershipTierBadge,
} from '../../shared/ui/MembershipIdentityBadges';
import {
  formatEquipmentLabel,
  formatWeekday,
} from '../../shared/i18n/displayFormatters';
import { translateStatus } from '../../shared/i18n/translations';
import { FilterBar, PageHeader, SelectField } from '../../shared/ui/Controls';
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  SearchField,
  StatusBadge,
  Surface,
  useToastStore,
} from '../../shared/ui/Primitives';

export const TrainerDashboardPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const navigate = useNavigate();
  const { db } = useKinetiqStore();
  const [search, setSearch] = useState('');
  const [timeScope, setTimeScope] = useState<'UPCOMING' | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const myTrainerId = account?.trainerId ?? 'trn_01';
  const nowMs = parseMs(db.demoClockIso);

  const mySessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.sessions
      .filter((s) => {
        if (s.trainerId !== myTrainerId || s.status === 'CANCELLED') return false;
        if (timeScope === 'UPCOMING' && parseMs(s.endTime) < nowMs) return false;
        if (!q) return true;
        return s.titleVi.toLowerCase().includes(q) || s.titleEn.toLowerCase().includes(q);
      })
      .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime));
  }, [db.sessions, myTrainerId, timeScope, nowMs, search]);

  const totalPages = Math.max(1, Math.ceil(mySessions.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = mySessions.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'KHÔNG GIAN HUẤN LUYỆN VIÊN' : 'TRAINER WORKSPACE'}
        title={
          locale === 'vi' ? `Lịch giảng dạy — ${account?.displayName}` : `Coach Roster — ${account?.displayName}`
        }
      />

      <FilterBar
        activeFilterCount={(search.trim() ? 1 : 0) + (timeScope !== 'ALL' ? 1 : 0)}
        onResetFilters={() => {
          setSearch('');
          setTimeScope('ALL');
          setPage(1);
        }}
        resetLabel={locale === 'vi' ? 'Đặt lại' : 'Reset'}
        resultText={locale === 'vi' ? `${mySessions.length} buổi giảng dạy` : `${mySessions.length} sessions`}
      >
        <SearchField
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm lớp...' : 'Search class...'}
          className="flex-1 min-w-[200px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Phạm vi thời gian' : 'Time scope'}
          value={timeScope}
          onChange={(val) => {
            setTimeScope(val as 'UPCOMING' | 'ALL');
            setPage(1);
          }}
          className="w-full sm:w-52"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả buổi dạy' : 'All sessions' },
            { value: 'UPCOMING', label: locale === 'vi' ? 'Sắp / Đang diễn ra' : 'Upcoming / Live' },
          ]}
        />
      </FilterBar>

      {paged.length === 0 ? (
        <EmptyState title={locale === 'vi' ? 'Không có lớp giảng dạy nào khớp' : 'No matching sessions'} />
      ) : (
        <Surface className="p-4 space-y-2">
          <div className="divide-y divide-[#E9EAEE]">
            {paged.map((s) => {
              const cap = computeEffectiveSessionCapacity(db, s);
              const area = db.areas.find((a) => a.id === s.areaId);
              return (
                <div key={s.id} className="py-4 first:pt-1 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={s.status} locale={locale} />
                      <span className="font-mono-tabular text-xs font-bold">
                        {formatDisplayDateTime(s.startTime, locale)} – {formatDisplayTime(s.endTime)}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-[#17181C] mt-1">
                      {locale === 'vi' ? s.titleVi : s.titleEn}
                    </p>
                    <p className="text-xs text-[#686D76]">
                      {locale === 'vi' ? area?.nameVi : area?.nameEn} · {cap.confirmedBookings}/{cap.effectiveCapacity}
                    </p>
                  </div>
                  <Button size="sm" variant="solar" onClick={() => navigate(`/trainer/classes/${s.id}`)}>
                    {locale === 'vi' ? 'Điểm danh lớp' : 'Open Roster'}
                  </Button>
                </div>
              );
            })}
          </div>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={mySessions.length}
            pageSize={pageSize}
          />
        </Surface>
      )}
    </div>
  );
};

export const TrainerSchedulePage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const myTrainerId = account?.trainerId ?? 'trn_01';
  const sessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.sessions
      .filter((s) => {
        if (s.trainerId !== myTrainerId) return false;
        if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
        if (!q) return true;
        return s.titleVi.toLowerCase().includes(q) || s.titleEn.toLowerCase().includes(q);
      })
      .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime));
  }, [db.sessions, myTrainerId, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(sessions.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = sessions.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Lịch dạy toàn phần của tôi' : 'My Assigned Teaching Schedule'}
        </h1>
        <div className="flex flex-wrap gap-2">
          <SearchField
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder={locale === 'vi' ? 'Tìm lớp...' : 'Search session...'}
            className="w-52"
          />
          <SelectField
            ariaLabel={locale === 'vi' ? 'Lọc trạng thái lớp' : 'Filter session status'}
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            className="w-44"
            options={[
              { value: 'ALL', label: locale === 'vi' ? 'Tất cả trạng thái' : 'All statuses' },
              { value: 'PUBLISHED', label: translateStatus('PUBLISHED', locale) },
              { value: 'COMPLETED', label: translateStatus('COMPLETED', locale) },
              { value: 'CANCELLED', label: translateStatus('CANCELLED', locale) },
            ]}
          />
        </div>
      </div>

      {paged.length === 0 ? (
        <EmptyState title={locale === 'vi' ? 'Không tìm thấy lịch dạy' : 'No assigned sessions match'} />
      ) : (
        <Surface className="p-4 space-y-2">
          <div className="divide-y divide-[#E9EAEE]">
            {paged.map((s) => (
              <Link
                key={s.id}
                to={`/trainer/classes/${s.id}`}
                className="py-3.5 px-2 flex items-center justify-between hover:bg-[#F7F8FA] rounded-[8px] text-xs"
              >
                <div>
                  <p className="font-mono-tabular font-bold">
                    {formatDisplayDate(s.startTime, locale)} · {formatDisplayTime(s.startTime)}
                  </p>
                  <p className="text-sm font-semibold text-[#17181C]">
                    {locale === 'vi' ? s.titleVi : s.titleEn}
                  </p>
                </div>
                <StatusBadge status={s.status} locale={locale} />
              </Link>
            ))}
          </div>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={sessions.length}
            pageSize={pageSize}
          />
        </Surface>
      )}
    </div>
  );
};

export const TrainerClassAttendancePage: React.FC = () => {
  const { id } = useParams();
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const session = db.sessions.find((s) => s.id === id);
  if (!session) return <EmptyState title="Session not found" />;

  let scopeDenied = false;
  try {
    if (account) assertTrainerSessionScope(account, session, { state: db });
  } catch {
    scopeDenied = true;
  }

  if (scopeDenied) {
    return (
      <ErrorState
        message={
          locale === 'vi'
            ? 'Không có quyền truy cập: Bạn không được phân công phụ trách lớp học này nên không thể truy cập danh sách điểm danh.'
            : 'Access denied: You are not assigned to this session and cannot access its attendance roster.'
        }
      />
    );
  }

  const roster = db.bookings.filter((b) => {
    if (b.sessionId !== session.id) return false;
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return true;
    const m = db.members.find((mem) => mem.id === b.memberId);
    return (
      (m?.fullName.toLowerCase().includes(q) ?? false) ||
      (m?.memberCode.toLowerCase().includes(q) ?? false)
    );
  });

  const totalPages = Math.max(1, Math.ceil(roster.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRoster = roster.slice((safePage - 1) * pageSize, safePage * pageSize);

  const mark = (bookingId: string, status: 'PRESENT' | 'NO_SHOW' | 'EXCUSED_ABSENCE') => {
    setErrMsg(null);
    try {
      serviceGateway.markBookingAttendance(account, bookingId, status);
      soundEngine.play(status === 'PRESENT' ? 'attendance.marked' : 'action.warning');
      pushToast({
        kind: status === 'PRESENT' ? 'success' : 'warning',
        silent: true,
        title: locale === 'vi' ? `Đã cập nhật: ${translateStatus(status, locale)}` : `Marked ${translateStatus(status, locale)}`,
      });
    } catch (err) {
      soundEngine.play('action.error');
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const sessionTrials = (db.trialAppointments ?? []).filter((t) => t.sessionId === session.id);

  return (
    <div className="space-y-5">
      <Link to="/trainer" className="text-xs font-semibold text-[#686D76] hover:text-[#17181C]">
        ← {locale === 'vi' ? 'Quay lại Lịch dạy' : 'Back to Roster'}
      </Link>

      <Surface className="p-5 space-y-2">
        <div className="flex items-center justify-between">
          <h1 className="font-display font-extrabold text-xl text-[#17181C]">
            {locale === 'vi' ? session.titleVi : session.titleEn}
          </h1>
          <StatusBadge status={session.status} locale={locale} />
        </div>
        <p className="font-mono-tabular text-xs text-[#686D76]">
          {formatDisplayDateTime(session.startTime, locale)} – {formatDisplayTime(session.endTime)} ·{' '}
          {locale === 'vi' ? 'Giờ trung tâm:' : 'Center Clock:'} {formatDisplayDateTime(db.demoClockIso, locale)}
        </p>
      </Surface>

      {errMsg && <ErrorState message={errMsg} />}

      <div className="flex justify-between items-center gap-3">
        <SearchField
          value={rosterSearch}
          onChange={(val) => {
            setRosterSearch(val);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm học viên trong lớp...' : 'Filter roster...'}
          className="w-64"
        />
        <span className="font-mono-tabular text-xs text-[#686D76]">{roster.length} records</span>
      </div>

      <Surface className="p-4 space-y-2">
        {pagedRoster.length === 0 ? (
          <EmptyState
            title={locale === 'vi' ? 'Chưa có học viên hội viên nào đặt buổi tập này' : 'No member bookings on this roster'}
            description={
              locale === 'vi'
                ? 'Kiểm tra danh sách Khách tập thử hoặc Khách mời Guest Pass bên dưới nếu có.'
                : 'Check Trial Visitors or Sponsored Guest Passes below if applicable.'
            }
          />
        ) : (
        <div className="divide-y divide-[#E9EAEE]">
          {pagedRoster.map((bk) => {
            const m = db.members.find((mem) => mem.id === bk.memberId);
            const rosterIdentity = m ? evaluateMemberIdentity(db, m.id) : null;
            const dossier = m ? (db.memberDossiers ?? []).find((d) => d.memberId === m.id) : undefined;
            const latestAssess = m
              ? (db.fitnessAssessments ?? [])
                  .filter((a) => a.memberId === m.id && a.injuryPrecautions)
                  .sort((a, b) => parseMs(b.recordedAt) - parseMs(a.recordedAt))[0]
              : undefined;
            const medicalWarning = latestAssess?.injuryPrecautions || dossier?.medicalNotes;
            const missingParq = Boolean(dossier && !dossier.parqCompleted);
            return (
              <div key={bk.id} className="py-3.5 first:pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-[#17181C]">{m?.fullName ?? bk.memberId}</p>
                    {rosterIdentity && (
                      <>
                        <MembershipTierBadge tierCode={rosterIdentity.effectiveTier?.code} locale={locale} />
                        <MembershipStandingBadge
                          standing={rosterIdentity.standing}
                          daysRemaining={rosterIdentity.daysRemaining}
                          locale={locale}
                        />
                      </>
                    )}
                    {missingParq && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FFF7D6] border border-[#F5B700]/50 text-[10.5px] font-semibold text-[#92400E]">
                        {locale === 'vi' ? 'Chưa ký PAR-Q' : 'PAR-Q Pending'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#686D76]">
                    {m?.memberCode} {bk.allocatedEquipmentId ? `· ${formatEquipmentLabel(db, bk.allocatedEquipmentId, locale)}` : ''} ·{' '}
                    {translateStatus(bk.status, locale)}
                  </p>
                  {medicalWarning && (
                    <p className="text-[11px] font-medium text-[#B42318] bg-[#FDECE9]/80 border border-[#B42318]/20 rounded-[8px] px-2.5 py-1 inline-block">
                      {locale === 'vi' ? 'Lưu ý y tế / Chấn thương:' : 'Medical / Injury Alert:'} {medicalWarning}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {bk.status === 'CONFIRMED' ? (
                    <>
                      <Button size="sm" variant="solar" onClick={() => mark(bk.id, 'PRESENT')}>
                        {locale === 'vi' ? 'Có mặt (Trừ 1 lượt)' : 'Present'}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => mark(bk.id, 'NO_SHOW')}>
                        {locale === 'vi' ? 'Vắng mặt (No-show)' : 'No-show'}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => mark(bk.id, 'EXCUSED_ABSENCE')}>
                        {locale === 'vi' ? 'Có phép (Hoàn)' : 'Excused'}
                      </Button>
                    </>
                  ) : (
                    <StatusBadge status={bk.status} locale={locale} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )}
        <Pagination
          page={safePage}
          totalPages={totalPages}
          onPageChange={setPage}
          totalItems={roster.length}
          pageSize={pageSize}
        />
      </Surface>

      {/* Trial Visitors Roster for this Session (Phase 9 §5.2 — resource & attendance visibility) */}
      {sessionTrials.length > 0 && (
        <Surface className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-[#17181C]">
              {locale === 'vi' ? 'Khách tập thử (Trial Appointment) trong lớp' : 'Trial Visitors in Session'}
            </h2>
            <span className="font-mono-tabular text-xs text-[#565B64]">
              {sessionTrials.length} {locale === 'vi' ? 'lịch thử' : 'trials'}
            </span>
          </div>
          <div className="divide-y divide-[#E9EAEE]">
            {sessionTrials.map((trl) => {
              const lead = db.leads.find((l) => l.id === trl.leadId);
              const eq = trl.allocatedEquipmentId ?? trl.historicalEquipmentId;
              return (
                <div key={trl.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-[#17181C]">{lead?.fullName ?? trl.leadId}</span>
                      <StatusBadge status={trl.status} locale={locale} />
                    </div>
                    <p className="font-mono-tabular text-[11px] text-[#565B64]">
                      {lead?.phone ?? ''}
                      {eq ? ` · ${formatEquipmentLabel(db, eq, locale)}` : ''}
                    </p>
                  </div>
                  {(trl.status === 'SCHEDULED' || trl.status === 'ARRIVED') && (
                    <div className="flex flex-wrap gap-2">
                      {trl.status === 'SCHEDULED' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setErrMsg(null);
                            try {
                              serviceGateway.markTrialAttendance(account, trl.id, 'ARRIVED');
                              soundEngine.play('attendance.marked');
                              pushToast({
                                kind: 'success',
                                title: `${lead?.fullName ?? trl.id}: ${translateStatus('ARRIVED', locale)}`,
                                silent: true,
                              });
                            } catch (err) {
                              soundEngine.play('action.error');
                              setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
                            }
                          }}
                        >
                          {locale === 'vi' ? 'Đã đến lớp' : 'Arrived'}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="solar"
                        onClick={() => {
                          setErrMsg(null);
                          try {
                            serviceGateway.markTrialAttendance(account, trl.id, 'COMPLETED');
                            soundEngine.play('attendance.marked');
                            pushToast({
                              kind: 'success',
                              title: `${lead?.fullName ?? trl.id}: ${translateStatus('COMPLETED', locale)}`,
                              silent: true,
                            });
                          } catch (err) {
                            soundEngine.play('action.error');
                            setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
                          }
                        }}
                      >
                        {locale === 'vi' ? 'Hoàn tất tập thử' : 'Complete Trial'}
                      </Button>
                      {trl.status === 'SCHEDULED' && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setErrMsg(null);
                            try {
                              serviceGateway.markTrialAttendance(account, trl.id, 'NO_SHOW');
                              soundEngine.play('action.warning');
                              pushToast({
                                kind: 'warning',
                                title: `${lead?.fullName ?? trl.id}: ${translateStatus('NO_SHOW', locale)}`,
                                silent: true,
                              });
                            } catch (err) {
                              soundEngine.play('action.error');
                              setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
                            }
                          }}
                        >
                          {locale === 'vi' ? 'Vắng mặt' : 'No-show'}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Surface>
      )}

      {/* Sponsored Guest Passes Roster for this Session (R7-03 / R7-17) */}
      {(db.guestPasses ?? []).filter((gp) => gp.sessionId === session.id).length > 0 && (
        <Surface className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-[#17181C]">
              {locale === 'vi' ? 'Khách mời Hạng thẻ (Guest Pass) trong lớp' : 'Sponsored Guest Passes in Session'}
            </h2>
            <span className="font-mono-tabular text-xs text-[#686D76]">
              {(db.guestPasses ?? []).filter((gp) => gp.sessionId === session.id).length} guests
            </span>
          </div>
          <div className="divide-y divide-[#E9EAEE]">
            {(db.guestPasses ?? [])
              .filter((gp) => gp.sessionId === session.id)
              .map((gp) => {
                const sponsor = db.members.find((m) => m.id === gp.sponsorMemberId);
                return (
                  <div key={gp.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#17181C]">{gp.guestFullName}</span>
                        <MembershipTierBadge tierCode={gp.tierCodeAtIssue} locale={locale} />
                        <StatusBadge status={gp.status} locale={locale} />
                      </div>
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">
                        {gp.passCode} · {locale === 'vi' ? 'Bảo lãnh:' : 'Sponsor:'} {sponsor?.fullName ?? gp.sponsorMemberId}
                        {(gp.allocatedEquipmentId || gp.historicalEquipmentId)
                          ? ` · ${formatEquipmentLabel(db, gp.allocatedEquipmentId ?? gp.historicalEquipmentId, locale)}`
                          : ''}
                      </p>
                    </div>
                    {(gp.status === 'RESERVED' || gp.status === 'ARRIVED') && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="solar"
                          onClick={() => {
                            setErrMsg(null);
                            try {
                              serviceGateway.markGuestPassAttendance(account, gp.id, 'COMPLETED');
                              soundEngine.play('attendance.marked');
                              pushToast({ kind: 'success', title: `${gp.passCode} -> COMPLETED`, silent: true });
                            } catch (err) {
                              soundEngine.play('action.error');
                              setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
                            }
                          }}
                        >
                          {locale === 'vi' ? 'Hoàn tất tham gia' : 'Complete'}
                        </Button>
                        {gp.status === 'RESERVED' && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setErrMsg(null);
                              try {
                                serviceGateway.markGuestPassAttendance(account, gp.id, 'NO_SHOW');
                                soundEngine.play('action.warning');
                                pushToast({ kind: 'warning', title: `${gp.passCode} -> NO_SHOW`, silent: true });
                              } catch (err) {
                                soundEngine.play('action.error');
                                setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
                              }
                            }}
                          >
                            {locale === 'vi' ? 'Vắng mặt' : 'No-show'}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </Surface>
      )}
    </div>
  );
};

export const TrainerAppointmentsPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const myTrainerId = account?.trainerId ?? 'trn_01';
  const ptSessions = db.sessions
    .filter((s) => s.trainerId === myTrainerId && s.deliveryMode === 'APPOINTMENT')
    .sort((a, b) => parseMs(b.startTime) - parseMs(a.startTime));

  const totalPages = Math.max(1, Math.ceil(ptSessions.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = ptSessions.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-5">
      <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
        {locale === 'vi' ? 'Lịch hẹn 1-1 PT của tôi' : 'My 1-on-1 PT Appointments'}
      </h1>
      {paged.length === 0 ? (
        <EmptyState title={locale === 'vi' ? 'Chưa có lịch hẹn 1-1' : 'No 1-on-1 appointments'} />
      ) : (
        <Surface className="p-4 space-y-2">
          <div className="divide-y divide-[#E9EAEE]">
            {paged.map((s) => (
              <Link key={s.id} to={`/trainer/classes/${s.id}`} className="py-3.5 px-2 flex items-center justify-between text-xs hover:bg-[#F7F8FA] rounded-[8px]">
                <span className="font-semibold">{locale === 'vi' ? s.titleVi : s.titleEn}</span>
                <span className="font-mono-tabular">{formatDisplayDateTime(s.startTime, locale)}</span>
              </Link>
            ))}
          </div>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={ptSessions.length}
            pageSize={pageSize}
          />
        </Surface>
      )}
    </div>
  );
};

export const TrainerProfileIssuePage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  const [eqId, setEqId] = useState('eq_ref_01');
  const [desc, setDesc] = useState('Cần kiểm tra dây lò xo máy tập');

  const trainer = db.trainers.find((t) => t.id === (account?.trainerId ?? 'trn_01'));
  const avails = db.trainerAvailabilities.filter((a) => a.trainerId === trainer?.id);

  return (
    <div className="space-y-6">
      <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
        {locale === 'vi' ? 'Hồ sơ & Báo hỏng Thiết bị' : 'Coach Profile & Equipment Issue Report'}
      </h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Surface className="p-5 space-y-3">
          <h2 className="font-bold text-sm text-[#17181C]">{trainer?.fullName}</h2>
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? trainer?.bioVi : trainer?.bioEn}</p>
          <div className="pt-2 border-t border-[#E9EAEE] space-y-1 text-xs">
            {avails.map((a) => (
              <div key={a.id}>
                {formatWeekday(a.dayOfWeek, locale)}: <span className="font-mono-tabular">{a.startHour} – {a.endHour}</span>
              </div>
            ))}
          </div>
        </Surface>

        <Surface className="p-5 space-y-4">
          <h2 className="font-bold text-sm text-[#17181C]">
            {locale === 'vi' ? 'Báo hỏng thiết bị nhanh' : 'Report Equipment Issue'}
          </h2>
          <SelectField
            label={locale === 'vi' ? 'Thiết bị' : 'Equipment'}
            value={eqId}
            onChange={setEqId}
            searchable
            options={db.equipment
              .filter((e) => e.technicalStatus === 'OPERATIONAL')
              .map((e) => ({
                value: e.id,
                label: `${e.code} — ${locale === 'vi' ? e.nameVi : e.nameEn}`,
                badge: e.equipmentType,
              }))}
          />
          <Input label={locale === 'vi' ? 'Mô tả' : 'Description'} value={desc} onChange={(e) => setDesc(e.target.value)} />
          <Button
            variant="carbon"
            onClick={() => {
              try {
                serviceGateway.setEquipmentMaintenance(
                  account,
                  eqId,
                  'UNDER_MAINTENANCE',
                  `Báo hỏng từ HLV: ${eqId}`,
                  desc,
                );
                pushToast({
                  kind: 'warning',
                  title: locale === 'vi' ? 'Đã gửi phiếu báo hỏng thiết bị cho Quản lý' : 'Reported equipment issue to Management',
                });
              } catch (err) {
                pushToast({
                  kind: 'error',
                  title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                });
              }
            }}
          >
            {locale === 'vi' ? 'Gửi báo cáo bảo trì' : 'Submit Issue Report'}
          </Button>
        </Surface>
      </div>
    </div>
  );
};
