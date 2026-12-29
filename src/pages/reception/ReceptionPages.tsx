import React, { useMemo, useState } from 'react';
import { QrCode, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getClassArrivalWindowMinutes } from '../../domains/bookings/specifications';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { evaluateMemberIdentity } from '../../domains/membership/tierDomain';
import { deriveEffectiveGuestPassStatus } from '../../domains/scheduling/allocation';
import { formatDisplayDateTime, parseMs } from '../../domains/shared/time';
import { CheckoutGatewayPanel } from '../../features/checkout/CheckoutGatewayPanel';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { LiveClockBadge } from '../../shared/ui/LiveClockBadge';
import {
  MembershipStandingBadge,
  MembershipStandingPanel,
  MembershipTierBadge,
} from '../../shared/ui/MembershipIdentityBadges';
import {
  formatCheckInMethod,
  formatEquipmentLabel,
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

export const ReceptionHomePage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const inFacility = db.visits.filter((v) => v.status === 'IN_FACILITY');
  const openLeads = db.leads.filter((l) => l.status === 'NEW' || l.status === 'CONTACTED');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Bàn Lễ tân Nhanh — Front Desk' : 'Reception Front Desk'}
        </h1>
        <LiveClockBadge locale={locale} compact />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Link to="/reception/check-in">
          <Surface className="p-5 hover:border-[#17181C] transition-colors h-full">
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Đang trong trung tâm' : 'In Facility Now'}</p>
            <p className="font-mono-tabular text-3xl font-extrabold mt-1">{inFacility.length}</p>
            <p className="text-xs font-semibold text-[#17181C] underline mt-2">
              {locale === 'vi' ? 'Mở máy quét QR →' : 'Open QR Check-in →'}
            </p>
          </Surface>
        </Link>
        <Link to="/reception/leads">
          <Surface className="p-5 hover:border-[#17181C] transition-colors h-full">
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Khách tập thử cần liên hệ' : 'Trial Leads'}</p>
            <p className="font-mono-tabular text-3xl font-extrabold mt-1">{openLeads.length}</p>
            <p className="text-xs font-semibold text-[#17181C] underline mt-2">
              {locale === 'vi' ? `Xem ${db.leads.length} hồ sơ →` : 'Manage Leads →'}
            </p>
          </Surface>
        </Link>
        <Link to="/reception/documents">
          <Surface className="p-5 hover:border-[#17181C] transition-colors h-full">
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tủ đồ đang sử dụng' : 'Active Lockers'}</p>
            <p className="font-mono-tabular text-3xl font-extrabold mt-1">
              {(db.lockerAssignments ?? []).filter((l) => l.status === 'IN_USE').length} / 40
            </p>
            <p className="text-xs font-semibold text-[#17181C] underline mt-2">
              {locale === 'vi' ? 'Hợp đồng & Tủ đồ →' : 'Contracts & Lockers →'}
            </p>
          </Surface>
        </Link>
        <Link to="/reception/shift-handover">
          <Surface className="p-5 hover:border-[#17181C] transition-colors h-full">
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Biên bản bàn giao ca' : 'Shift Handovers'}</p>
            <p className="font-mono-tabular text-3xl font-extrabold mt-1">{(db.shiftHandovers ?? []).length}</p>
            <p className="text-xs font-semibold text-[#17181C] underline mt-2">
              {locale === 'vi' ? 'Kiểm quỹ & Giao ca →' : 'Cash Drawer →'}
            </p>
          </Surface>
        </Link>
        <Link to="/reception/sales">
          <Surface className="p-5 hover:border-[#17181C] transition-colors h-full">
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Bán gói & Thu ngân POS' : 'Membership POS'}</p>
            <p className="font-mono-tabular text-3xl font-extrabold mt-1">{db.plans.filter((p) => p.isActive).length}</p>
            <p className="text-xs font-semibold text-[#17181C] underline mt-2">
              {locale === 'vi' ? 'Mở Cổng Thu Ngân →' : 'Open POS Checkout →'}
            </p>
          </Surface>
        </Link>
      </div>
    </div>
  );
};

export const ReceptionCheckInPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [codeInput, setCodeInput] = useState('QR-KNTQ-0001');
  const [bookingIdToArrive, setBookingIdToArrive] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [arrivalBanner, setArrivalBanner] = useState<{
    status: 'ARRIVED' | 'REJECTED';
    text: string;
  } | null>(null);
  const [zoneSelections, setZoneSelections] = useState<Record<string, string>>({});
  const [guestPassCodeInput, setGuestPassCodeInput] = useState('');
  const [visitSearch, setVisitSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const activeVisits = useMemo(() => {
    const q = visitSearch.trim().toLowerCase();
    return db.visits
      .filter((v) => v.status === 'IN_FACILITY')
      .filter((v) => {
        if (!q) return true;
        const m = db.members.find((mem) => mem.id === v.memberId);
        return (
          (m?.fullName.toLowerCase().includes(q) ?? false) ||
          (m?.memberCode.toLowerCase().includes(q) ?? false) ||
          v.memberId.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => parseMs(b.checkedInAt) - parseMs(a.checkedInAt));
  }, [db.visits, db.members, visitSearch]);

  const totalPages = Math.max(1, Math.ceil(activeVisits.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedVisits = activeVisits.slice((safePage - 1) * pageSize, safePage * pageSize);

  const matchedMember = useMemo(() => {
    const key = codeInput.trim().toLowerCase();
    if (!key) return undefined;
    const byCard = (db.membershipCards ?? []).find((c) => c.cardNumber.toLowerCase() === key);
    return db.members.find(
      (m) =>
        m.id === byCard?.memberId ||
        m.id.toLowerCase() === key ||
        m.memberCode.toLowerCase() === key ||
        m.qrToken.toLowerCase() === key ||
        m.phone === codeInput.trim(),
    );
  }, [db.members, db.membershipCards, codeInput]);

  const matchedMemberIdentity = useMemo(
    () => (matchedMember ? evaluateMemberIdentity(db, matchedMember.id) : null),
    [db, matchedMember],
  );

  const upcomingArrivalBookings = useMemo(() => {
    if (!matchedMember) return [];
    const nowMs = parseMs(db.demoClockIso);
    const arrivalWindowMs = getClassArrivalWindowMinutes(db) * 60_000;
    return db.bookings
      .filter((b) => b.memberId === matchedMember.id && b.status === 'CONFIRMED')
      .map((b) => ({ booking: b, session: db.sessions.find((s) => s.id === b.sessionId) }))
      .filter(
        (x) =>
          x.session &&
          x.session.status === 'PUBLISHED' &&
          nowMs >= parseMs(x.session.startTime) - arrivalWindowMs &&
          nowMs < parseMs(x.session.endTime),
      );
  }, [db, matchedMember]);

  const handleCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setArrivalBanner(null);
    try {
      const visit = serviceGateway.checkInMember(account, {
        memberIdOrQr: codeInput,
        method: codeInput.toUpperCase().startsWith('QR-') ? 'QR_SCAN' : 'MANUAL_CODE',
        bookingIdToArrive: bookingIdToArrive || undefined,
      });
      const member = db.members.find((m) => m.id === visit.memberId);
      setBookingIdToArrive('');
      soundEngine.play(visit.classArrivalResult?.status === 'REJECTED' ? 'action.warning' : 'scanner.valid');
      if (visit.classArrivalResult) {
        setArrivalBanner({
          status: visit.classArrivalResult.status,
          text:
            locale === 'vi'
              ? visit.classArrivalResult.messageVi
              : visit.classArrivalResult.messageEn,
        });
      }
      pushToast({
        kind: visit.classArrivalResult?.status === 'REJECTED' ? 'warning' : 'success',
        silent: true,
        title: locale === 'vi' ? `Check-in vào cổng hợp lệ: ${member?.fullName}` : `Facility entry valid: ${member?.fullName}`,
        detail: visit.classArrivalResult
          ? locale === 'vi'
            ? visit.classArrivalResult.messageVi
            : visit.classArrivalResult.messageEn
          : locale === 'vi'
            ? '0 lượt lớp nhóm bị trừ.'
            : '0 class credits deducted.',
      });
    } catch (err) {
      soundEngine.play('scanner.invalid');
      const msg = err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err);
      setErrMsg(msg);
      pushToast({ kind: 'error', silent: true, title: msg });
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="kinetiq-page-title font-display font-extrabold text-[#17181C]">
        {locale === 'vi' ? 'Check-in Cổng & Phân khu Tập luyện' : 'QR & Facility Zone Access Control'}
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Surface className="lg:col-span-5 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-[#17181C]" />
            <h2 className="font-bold text-base text-[#17181C]">
              {locale === 'vi' ? 'Quét mã QR hoặc Nhập mã KNTQ' : 'Scan QR or Enter Member Code'}
            </h2>
          </div>

          {errMsg && <ErrorState message={errMsg} />}
          {arrivalBanner && (
            <div
              className={`p-3 rounded-[10px] border text-xs font-medium ${
                arrivalBanner.status === 'ARRIVED'
                  ? 'bg-[#E8F5EB] border-[#15803D]/30 text-[#15803D]'
                  : 'bg-[#FFF7D6] border-[#F5B700]/45 text-[#92400E]'
              }`}
            >
              {arrivalBanner.text}
            </div>
          )}

          <form onSubmit={handleCheckIn} className="space-y-3">
            <Input
              label={locale === 'vi' ? 'Mã QR / Số thẻ KNTQ / Mã hội viên / SĐT' : 'QR Token / Card Serial / Member Code / Phone'}
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value);
                setBookingIdToArrive('');
              }}
              placeholder="QR-KNTQ-0001"
              required
            />
            {matchedMember && matchedMemberIdentity && (
              <MembershipStandingPanel
                memberName={matchedMember.fullName}
                memberCode={matchedMember.memberCode}
                joinedAt={matchedMember.joinedAt}
                identity={matchedMemberIdentity}
                locale={locale}
                compact
              />
            )}
            {upcomingArrivalBookings.length > 0 && (
              <SelectField
                label={locale === 'vi' ? 'Ghi nhận đến lớp (tùy chọn — không trừ lượt)' : 'Mark Class Arrival (Optional)'}
                value={bookingIdToArrive}
                onChange={setBookingIdToArrive}
                options={[
                  { value: '', label: locale === 'vi' ? 'Chỉ vào cửa / tập Gym' : 'Facility Entry Only' },
                  ...upcomingArrivalBookings.map(({ booking, session }) => ({
                    value: booking.id,
                    label: `${locale === 'vi' ? session!.titleVi : session!.titleEn} (${formatDisplayDateTime(session!.startTime, locale)})`,
                  })),
                ]}
              />
            )}
            <Button type="submit" variant="solar" className="w-full">
              {locale === 'vi' ? 'Xác nhận Check-in vào trung tâm' : 'Validate & Check In'}
            </Button>
          </form>

          <div className="pt-3 border-t border-[#E9EAEE] space-y-3">
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[#686D76]">
                {locale === 'vi' ? 'Mã thử nhanh:' : 'Quick Test Tokens:'}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {['QR-KNTQ-0001', 'QR-KNTQ-0002', 'QR-KNTQ-0003', 'QR-KNTQ-0004'].map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => setCodeInput(tok)}
                    className="px-2 py-1 rounded bg-[#F0F1F3] font-mono-tabular text-[11px] hover:bg-[#FFD43B] cursor-pointer"
                  >
                    {tok}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setErrMsg(null);
                try {
                  const redeemed = serviceGateway.redeemGuestPass(account, guestPassCodeInput);
                  soundEngine.play('scanner.valid');
                  setGuestPassCodeInput('');
                  pushToast({
                    kind: 'success',
                    silent: true,
                    title:
                      locale === 'vi'
                        ? `Xác thực Vé Khách mời hợp lệ: ${redeemed.guestFullName}`
                        : `Guest Pass Redeemed: ${redeemed.guestFullName}`,
                    detail: redeemed.passCode,
                  });
                } catch (err) {
                  soundEngine.play('scanner.invalid');
                  const msg = err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err);
                  setErrMsg(msg);
                  pushToast({ kind: 'error', silent: true, title: msg });
                }
              }}
              className="pt-3 border-t border-[#E9EAEE] space-y-2"
            >
              <Input
                label={locale === 'vi' ? 'Soát Vé Khách mời Hạng thẻ (Guest Pass)' : 'Redeem Tier Guest Pass'}
                value={guestPassCodeInput}
                onChange={(e) => setGuestPassCodeInput(e.target.value)}
                placeholder="GP-APEX-..."
                required
              />
              <Button type="submit" size="sm" variant="outline" className="w-full">
                {locale === 'vi' ? 'Xác nhận khách mời vào cửa (1 lần)' : 'Validate & Redeem Guest Pass'}
              </Button>
            </form>

            {/* Open Guest Passes Queue for Reception Front-Desk Redemption */}
            {(db.guestPasses ?? []).filter((g) => {
              const eff = deriveEffectiveGuestPassStatus(db, g);
              return eff === 'ISSUED' || eff === 'RESERVED' || eff === 'ARRIVED' || eff === 'PARTIALLY_USED';
            }).length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-semibold text-[#565B64]">
                  {locale === 'vi' ? 'Guest Pass đang chờ / vừa đến:' : 'Active / Pending Guest Passes:'}
                </p>
                {(db.guestPasses ?? [])
                  .filter((g) => {
                    const eff = deriveEffectiveGuestPassStatus(db, g);
                    return eff === 'ISSUED' || eff === 'RESERVED' || eff === 'ARRIVED' || eff === 'PARTIALLY_USED';
                  })
                  .slice(0, 8)
                  .map((gp) => {
                    const effStatus = deriveEffectiveGuestPassStatus(db, gp);
                    const gpSes = gp.sessionId ? db.sessions.find((s) => s.id === gp.sessionId) : null;
                    return (
                      <div
                        key={gp.id}
                        className="p-2 rounded-[8px] bg-[#F7F8FA] border border-[#E9EAEE] flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-semibold text-[#17181C] truncate">
                              {gp.passCode} · {gp.guestFullName}
                            </p>
                            <StatusBadge status={effStatus} locale={locale} />
                          </div>
                          <p className="font-mono-tabular text-[#565B64] truncate">
                            {gpSes ? `${locale === 'vi' ? gpSes.titleVi : gpSes.titleEn}` : locale === 'vi' ? 'Sàn Gym mở' : 'Open Floor'}
                            {gp.allocatedEquipmentId ? ` · ${formatEquipmentLabel(db, gp.allocatedEquipmentId, locale)}` : ''}
                          </p>
                        </div>
                        {(effStatus === 'ISSUED' || effStatus === 'RESERVED' || effStatus === 'PARTIALLY_USED') && (
                          <Button
                            type="button"
                            size="sm"
                            variant="carbon"
                            onClick={() => {
                              setErrMsg(null);
                              try {
                                const res = serviceGateway.redeemGuestPass(account, gp.passCode);
                                soundEngine.play('scanner.valid');
                                pushToast({
                                  kind: 'success',
                                  title: `${res.passCode} -> ${res.status}`,
                                  detail: res.guestFullName,
                                  silent: true,
                                });
                              } catch (err) {
                                soundEngine.play('scanner.invalid');
                                setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
                              }
                            }}
                          >
                            {locale === 'vi' ? 'Soát vé' : 'Admit'}
                          </Button>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </Surface>

        <Surface className="lg:col-span-7 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-sm text-[#17181C]">
              {locale === 'vi'
                ? `Đang hiện diện trong trung tâm (${activeVisits.length})`
                : `Active In-Facility Visits (${activeVisits.length})`}
            </h2>
            <SearchField
              value={visitSearch}
              onChange={(val) => {
                setVisitSearch(val);
                setPage(1);
              }}
              placeholder={locale === 'vi' ? 'Lọc hội viên...' : 'Filter active visits...'}
              className="w-48"
            />
          </div>

          {pagedVisits.length === 0 ? (
            <EmptyState title={locale === 'vi' ? 'Không có lượt check-in phù hợp' : 'No active visits match'} />
          ) : (
            <>
              <div className="divide-y divide-[#E9EAEE]">
                {pagedVisits.map((v) => {
                  const m = db.members.find((mem) => mem.id === v.memberId);
                  const visitIdentity = m ? evaluateMemberIdentity(db, m.id) : null;
                  const activeZones = db.zoneAccesses.filter(
                    (z) => z.visitId === v.id && z.status !== 'EXITED',
                  );
                  const chosenAreaId = zoneSelections[v.id] ?? db.areas[0]?.id ?? 'area_gym';
                  return (
                    <div key={v.id} className="py-3.5 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              to={`/reception/members/${v.memberId}`}
                              className="font-semibold text-[#17181C] hover:underline"
                            >
                              {m?.fullName ?? v.memberId}{' '}
                              <span className="font-mono-tabular text-[#686D76]">({m?.memberCode})</span>
                            </Link>
                            {visitIdentity && (
                              <>
                                <MembershipTierBadge tierCode={visitIdentity.effectiveTier?.code} locale={locale} />
                                <MembershipStandingBadge
                                  standing={visitIdentity.standing}
                                  daysRemaining={visitIdentity.daysRemaining}
                                  locale={locale}
                                />
                              </>
                            )}
                          </div>
                          <p className="text-[11px] text-[#686D76]">
                            {locale === 'vi' ? 'Vào lúc:' : 'In:'} {formatDisplayDateTime(v.checkedInAt, locale)} · {formatCheckInMethod(v.method, locale)}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            try {
                              serviceGateway.checkOutMember(account, v.id);
                              pushToast({ kind: 'info', title: `${m?.memberCode} Checked Out` });
                            } catch (err) {
                              pushToast({
                                kind: 'error',
                                title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                              });
                            }
                          }}
                        >
                          Check-out
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <SelectField
                          ariaLabel={locale === 'vi' ? 'Chọn phân khu vào tập' : 'Zone selection'}
                          value={chosenAreaId}
                          onChange={(val) =>
                            setZoneSelections((prev) => ({ ...prev, [v.id]: val }))
                          }
                          className="w-52"
                          triggerClassName="h-9 text-xs"
                          options={db.areas.map((a) => ({
                            value: a.id,
                            label: locale === 'vi' ? a.nameVi : a.nameEn,
                            badge: a.code,
                          }))}
                        />
                        <Button
                          size="sm"
                          variant="carbon"
                          onClick={() => {
                            try {
                              const za = serviceGateway.enterZone(account, {
                                visitId: v.id,
                                areaId: chosenAreaId,
                              });
                              soundEngine.play('scanner.valid');
                              const area = db.areas.find((a) => a.id === za.areaId);
                              pushToast({
                                kind: 'success',
                                silent: true,
                                title:
                                  locale === 'vi'
                                    ? `Đã mở quyền vào khu: ${area?.nameVi ?? za.areaId}`
                                    : `Zone granted: ${area?.nameEn ?? za.areaId}`,
                              });
                            } catch (err) {
                              soundEngine.play('scanner.invalid');
                              pushToast({
                                kind: 'error',
                                silent: true,
                                title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                              });
                            }
                          }}
                        >
                          {locale === 'vi' ? 'Vào khu' : 'Enter Zone'}
                        </Button>

                        {activeZones.map((za) => {
                          const area = db.areas.find((a) => a.id === za.areaId);
                          return (
                            <span
                              key={za.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFF7D6] border border-[#F5B700]/40 text-[11px] font-medium text-[#17181C]"
                            >
                              <span>{locale === 'vi' ? area?.nameVi ?? za.areaId : area?.nameEn ?? za.areaId}</span>
                              <button
                                type="button"
                                aria-label={
                                  locale === 'vi'
                                    ? `Ghi nhận rời khỏi khu ${area?.nameVi ?? za.areaId}`
                                    : `Record exit from ${area?.nameEn ?? za.areaId}`
                                }
                                onClick={() => {
                                  try {
                                    serviceGateway.exitZone(account, za.id);
                                    pushToast({ kind: 'info', title: locale === 'vi' ? 'Đã rời khu vực' : 'Exited zone' });
                                  } catch (err) {
                                    pushToast({
                                      kind: 'error',
                                      title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                                    });
                                  }
                                }}
                                className="inline-flex items-center justify-center min-w-[22px] min-h-[22px] rounded-full font-bold text-[#B42318] hover:bg-[#B42318]/10 cursor-pointer"
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              <Pagination
                page={safePage}
                totalPages={totalPages}
                onPageChange={setPage}
                totalItems={activeVisits.length}
                pageSize={pageSize}
              />
            </>
          )}
        </Surface>
      </div>
    </div>
  );
};

export const ReceptionMembersPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const matches = useMemo(() => {
    const query = q.trim().toLowerCase();
    return db.members.filter((m) => {
      if (statusFilter === 'FROZEN') {
        const hasFrozenContract = db.memberships.some((ms) => ms.memberId === m.id && ms.status === 'FROZEN');
        if (!hasFrozenContract) return false;
      } else if (statusFilter !== 'ALL' && m.status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      return (
        m.fullName.toLowerCase().includes(query) ||
        m.memberCode.toLowerCase().includes(query) ||
        m.phone.includes(query) ||
        m.qrToken.toLowerCase().includes(query)
      );
    });
  }, [db.members, db.memberships, q, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = matches.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-5">
      <PageHeader
        overline={locale === 'vi' ? 'TRA CỨU LỄ TÂN' : 'FRONT DESK DIRECTORY'}
        title={locale === 'vi' ? 'Tra cứu nhanh Hội viên' : 'Front-Desk Member Lookup'}
      />
      <FilterBar
        activeFilterCount={(q.trim() ? 1 : 0) + (statusFilter !== 'ALL' ? 1 : 0)}
        onResetFilters={() => {
          setQ('');
          setStatusFilter('ALL');
          setPage(1);
        }}
        resetLabel={locale === 'vi' ? 'Đặt lại' : 'Reset'}
        resultText={locale === 'vi' ? `${matches.length} hồ sơ` : `${matches.length} records`}
      >
        <SearchField
          value={q}
          onChange={(val) => {
            setQ(val);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tên, mã KNTQ, SĐT, QR...' : 'Name, KNTQ code, phone, QR...'}
          className="flex-1 min-w-[220px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc trạng thái' : 'Filter status'}
          value={statusFilter}
          onChange={(val) => {
            setStatusFilter(val);
            setPage(1);
          }}
          className="w-full sm:w-48"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả trạng thái' : 'All statuses' },
            { value: 'ACTIVE', label: translateStatus('ACTIVE', locale) },
            { value: 'FROZEN', label: translateStatus('FROZEN', locale) },
            { value: 'SUSPENDED', label: translateStatus('SUSPENDED', locale) },
          ]}
        />
      </FilterBar>

      {paged.length === 0 ? (
        <EmptyState title={locale === 'vi' ? 'Không tìm thấy hội viên nào' : 'No members match query'} />
      ) : (
        <Surface className="p-4 space-y-2">
          <div className="divide-y divide-[#E9EAEE]">
            {paged.map((m) => (
              <Link
                key={m.id}
                to={`/reception/members/${m.id}`}
                className="py-3.5 px-2 flex items-center justify-between text-xs hover:bg-[#F7F8FA] rounded-[8px]"
              >
                <div>
                  <p className="font-bold text-[#17181C]">{m.fullName}</p>
                  <p className="font-mono-tabular text-[#686D76]">
                    {m.memberCode} · {m.phone} · {m.qrToken}
                  </p>
                </div>
                <StatusBadge status={m.status} locale={locale} />
              </Link>
            ))}
          </div>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={matches.length}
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

// Shared searchable member selector across all 600+ seeded members
const SearchableMemberPicker: React.FC<{
  selectedMemberId: string;
  onSelect: (id: string) => void;
}> = ({ selectedMemberId, onSelect }) => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = db.members.filter(
      (m) =>
        !q ||
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.phone.includes(q),
    );
    return list;
  }, [db.members, query]);

  const selected = db.members.find((m) => m.id === selectedMemberId);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[#17181C] flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-[#686D76]" />
          <span>
            {locale === 'vi'
              ? `Chọn hội viên (${db.members.length} hồ sơ)`
              : `Search Member (${db.members.length} records)`}
          </span>
        </span>
        {selected && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E8F5EB] border border-[#15803D]/25 font-mono-tabular font-semibold text-[#15803D]">
            {selected.memberCode} · {selected.fullName}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[#565B64]">
            {locale === 'vi' ? 'Tìm nhanh theo mã, tên hoặc SĐT' : 'Search by code, name, or phone'}
          </label>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={locale === 'vi' ? 'Nhập mã KNTQ, tên hoặc SĐT...' : 'Search KNTQ code, name, or phone...'}
            className="w-full"
          />
          <p className="text-[11px] text-[#686D76]">
            {filtered.length > 80
              ? locale === 'vi'
                ? `Hiển thị 80/${filtered.length} hồ sơ khớp — gõ thêm để thu hẹp.`
                : `Showing top 80 of ${filtered.length} matches.`
              : locale === 'vi'
                ? `Tìm thấy ${filtered.length} hội viên phù hợp.`
                : `${filtered.length} matching member(s).`}
          </p>
        </div>

        <div className="space-y-1.5">
          <SelectField
            label={locale === 'vi' ? 'Hồ sơ hội viên đã chọn' : 'Selected member profile'}
            ariaLabel={locale === 'vi' ? 'Chọn hội viên' : 'Select member'}
            value={selectedMemberId}
            onChange={onSelect}
            searchable
            options={filtered.slice(0, 100).map((m) => ({
              value: m.id,
              label: `${m.memberCode} — ${m.fullName}`,
              description: m.phone,
            }))}
          />
        </div>
      </div>
    </div>
  );
};

export const ReceptionSalesPage: React.FC = () => {
  const locale = useLocale();
  const [memberId, setMemberId] = useState('mem_001');
  const [customStartDate, setCustomStartDate] = useState('');

  const startsAtIso = customStartDate ? `${customStartDate}T00:00:00+07:00` : undefined;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Bán gói Hội viên & Thu ngân Quầy (POS)' : 'Counter Membership Sales & POS'}
        </h1>
        <p className="text-xs text-[#686D76]">
          {locale === 'vi'
            ? 'Chọn hội viên bất kỳ, kiểm tra tóm tắt VAT & chính sách, sau đó thu tiền mặt / VietQR / Thẻ tại cổng POS.'
            : 'Select any member, verify VAT & policy snapshot, and collect Cash POS, VietQR, or Card payment.'}
        </p>
      </div>

      <Surface className="p-5">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className="xl:col-span-9">
            <SearchableMemberPicker selectedMemberId={memberId} onSelect={setMemberId} />
          </div>
          <div className="xl:col-span-3 xl:pt-[26px] space-y-1.5">
            <Input
              label={locale === 'vi' ? 'Ngày bắt đầu hiệu lực (tùy chọn)' : 'Effective Start Date (Optional)'}
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
            />
            <p className="text-[11px] text-[#686D76]">
              {locale === 'vi' ? 'Để trống nếu kích hoạt ngay hôm nay.' : 'Leave blank to activate today.'}
            </p>
          </div>
        </div>
      </Surface>

      <CheckoutGatewayPanel
        key={memberId}
        memberId={memberId}
        startsAt={startsAtIso}
        posMode
        initialPlanId="plan_pilates_8"
      />
    </div>
  );
};

export const ReceptionBookingsPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [memberId, setMemberId] = useState('mem_001');
  const [sessionSearch, setSessionSearch] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const upcoming = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    return db.sessions
      .filter(
        (s) =>
          s.status === 'PUBLISHED' &&
          s.deliveryMode === 'GROUP_CLASS' &&
          parseMs(s.startTime) > parseMs(db.demoClockIso) &&
          (!q || s.titleVi.toLowerCase().includes(q) || s.titleEn.toLowerCase().includes(q)),
      )
      .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime));
  }, [db.sessions, db.demoClockIso, sessionSearch]);

  const [sessionId, setSessionId] = useState(upcoming[0]?.id ?? 'ses_pilates_demo04');

  const resolvedSessionId = upcoming.some((s) => s.id === sessionId)
    ? sessionId
    : upcoming[0]?.id ?? '';

  const selectedMember = db.members.find((m) => m.id === memberId);
  const selectedMemberIdentity = useMemo(
    () => (selectedMember ? evaluateMemberIdentity(db, selectedMember.id) : null),
    [db, selectedMember],
  );
  const memberUpcomingBookings = useMemo(() => {
    if (!selectedMember) return [];
    const nowMs = parseMs(db.demoClockIso);
    return db.bookings
      .filter((b) => b.memberId === selectedMember.id && b.status === 'CONFIRMED')
      .map((b) => ({ booking: b, session: db.sessions.find((s) => s.id === b.sessionId) }))
      .filter((x) => x.session && parseMs(x.session.startTime) >= nowMs)
      .sort((a, b) => parseMs(a.session!.startTime) - parseMs(b.session!.startTime));
  }, [db.bookings, db.sessions, db.demoClockIso, selectedMember]);

  return (
    <div className="space-y-6">
      <PageHeader
        overline="FRONT DESK ASSISTED BOOKING"
        title={locale === 'vi' ? 'Đặt hộ lịch tập cho Hội viên' : 'Assisted Member Booking'}
        subtitle={
          locale === 'vi'
            ? 'Kiểm tra hạng thẻ, quyền lợi gói và lịch tập sắp tới của hội viên trước khi xác nhận giữ chỗ.'
            : 'Verify live membership standing, entitlements, and upcoming schedule before reserving.'
        }
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Surface className="lg:col-span-6 p-6 space-y-4">
          {errMsg && <ErrorState message={errMsg} />}
          <SearchableMemberPicker selectedMemberId={memberId} onSelect={setMemberId} />

          <div className="space-y-2 pt-2 border-t border-[#E9EAEE]">
            <SearchField
              value={sessionSearch}
              onChange={setSessionSearch}
              placeholder={locale === 'vi' ? 'Lọc buổi tập theo tên...' : 'Filter classes by name...'}
            />
            <SelectField
              label={locale === 'vi' ? `Buổi tập (${upcoming.length} khả dụng)` : `Session (${upcoming.length} upcoming)`}
              value={resolvedSessionId}
              onChange={setSessionId}
              searchable
              options={upcoming.slice(0, 80).map((s) => ({
                value: s.id,
                label: `${locale === 'vi' ? s.titleVi : s.titleEn} · ${formatDisplayDateTime(s.startTime, locale)}`,
                badge: s.disciplineId.replace('disc_', '').toUpperCase(),
              }))}
            />
          </div>

          <Button
            variant="solar"
            className="w-full"
            disabled={!resolvedSessionId}
            onClick={() => {
              setErrMsg(null);
              try {
                serviceGateway.createBooking(account, { memberId, sessionId: resolvedSessionId });
                soundEngine.play('booking.confirmed');
                pushToast({
                  kind: 'success',
                  silent: true,
                  title: locale === 'vi' ? 'Đã đặt chỗ hộ hội viên' : 'Assisted booking confirmed',
                });
              } catch (err) {
                soundEngine.play('action.error');
                setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
              }
            }}
          >
            {locale === 'vi' ? 'Đặt chỗ ngay' : 'Reserve Spot'}
          </Button>
        </Surface>

        <div className="lg:col-span-6 space-y-4">
          {selectedMember && selectedMemberIdentity && (
            <MembershipStandingPanel
              memberName={selectedMember.fullName}
              memberCode={selectedMember.memberCode}
              joinedAt={selectedMember.joinedAt}
              identity={selectedMemberIdentity}
              locale={locale}
              compact
            />
          )}
          <Surface className="p-5 space-y-3">
            <h2 className="font-display font-bold text-sm text-[#17181C]">
              {locale === 'vi'
                ? `Lịch đã đặt sắp tới (${memberUpcomingBookings.length})`
                : `Upcoming Confirmed Bookings (${memberUpcomingBookings.length})`}
            </h2>
            {memberUpcomingBookings.length === 0 ? (
              <EmptyState
                title={locale === 'vi' ? 'Hội viên chưa có lịch đặt sắp tới' : 'No upcoming bookings for this member'}
              />
            ) : (
              <div className="divide-y divide-[#E9EAEE]">
                {memberUpcomingBookings.slice(0, 6).map(({ booking, session }) => (
                  <div key={booking.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#17181C] truncate">
                        {locale === 'vi' ? session!.titleVi : session!.titleEn}
                      </p>
                      <p className="font-mono-tabular text-[#565B64]">
                        {formatDisplayDateTime(session!.startTime, locale)}
                        {booking.allocatedEquipmentId ? ` · ${booking.allocatedEquipmentId.toUpperCase()}` : ''}
                      </p>
                    </div>
                    <StatusBadge status={booking.status} locale={locale} />
                  </div>
                ))}
              </div>
            )}
          </Surface>
        </div>
      </div>
    </div>
  );
};
