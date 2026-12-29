import React, { useMemo, useState } from 'react';
import {
  ClipboardCheck,
  FileText,
  KeyRound,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatVnd,
  getVnDateKey,
} from '../../domains/shared/time';
import { MemberDossierRecord, ShiftSlot } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import {
  buildMemberContractHtml,
  buildShiftHandoverHtml,
  openPrintableHtmlDocument,
} from '../../shared/utils/printDocuments';
import { FilterBar, PageHeader, SelectField } from '../../shared/ui/Controls';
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

const TOTAL_LOCKERS = Array.from({ length: 40 }, (_, i) => `L-${String(i + 1).padStart(2, '0')}`);

const SHIFT_LABELS: Record<ShiftSlot, { vi: string; en: string }> = {
  MORNING: { vi: 'Ca Sáng (06:00 – 14:00)', en: 'Morning Shift (06:00 – 14:00)' },
  AFTERNOON: { vi: 'Ca Chiều (14:00 – 18:00)', en: 'Afternoon Shift (14:00 – 18:00)' },
  EVENING: { vi: 'Ca Tối (18:00 – 22:00)', en: 'Evening Shift (18:00 – 22:00)' },
};

function isInShiftSlot(iso: string, slot: ShiftSlot): boolean {
  const hm = formatDisplayDateTime(iso, 'vi').split(' ')[0] ?? '12:00';
  const hour = Number(hm.split(':')[0] ?? '12');
  if (slot === 'MORNING') return hour < 14;
  if (slot === 'AFTERNOON') return hour >= 14 && hour < 18;
  return hour >= 18;
}

export const ReceptionDocumentsAndLockersPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [tab, setTab] = useState<'DOSSIERS' | 'LOCKERS'>('DOSSIERS');
  const [search, setSearch] = useState('');
  const [complianceFilter, setComplianceFilter] = useState<'ALL' | 'COMPLETE' | 'MISSING'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  // Dossier editor modal
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [contractSigned, setContractSigned] = useState(false);
  const [idCardVerified, setIdCardVerified] = useState(false);
  const [idCardLast4, setIdCardLast4] = useState('');
  const [parqCompleted, setParqCompleted] = useState(false);
  const [medicalNotes, setMedicalNotes] = useState('');
  const [physicalCardIssued, setPhysicalCardIssued] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Locker assignment modal
  const [lockerModalCode, setLockerModalCode] = useState<string | null>(null);
  const [lockerMemberId, setLockerMemberId] = useState('mem_001');
  const [towelsCount, setTowelsCount] = useState('1');
  const [lockerErr, setLockerErr] = useState<string | null>(null);

  const dossierMap = useMemo(
    () => new Map((db.memberDossiers ?? []).map((d) => [d.memberId, d])),
    [db.memberDossiers],
  );
  const memberMap = useMemo(() => new Map(db.members.map((m) => [m.id, m])), [db.members]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.members.filter((m) => {
      const dos = dossierMap.get(m.id);
      const isComplete = Boolean(dos?.contractSigned && dos?.parqCompleted && dos?.idCardVerified);
      if (complianceFilter === 'COMPLETE' && !isComplete) return false;
      if (complianceFilter === 'MISSING' && isComplete) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.phone.includes(q) ||
        (dos?.contractCode.toLowerCase().includes(q) ?? false)
      );
    });
  }, [db.members, dossierMap, search, complianceFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedMembers = filteredMembers.slice((safePage - 1) * pageSize, safePage * pageSize);

  const activeLockers = useMemo(() => {
    const map = new Map<string, NonNullable<typeof db.lockerAssignments>[number]>();
    for (const l of db.lockerAssignments ?? []) {
      if (l.status === 'IN_USE') map.set(l.lockerCode, l);
    }
    return map;
  }, [db]);

  const openEdit = (memberId: string, existing?: MemberDossierRecord) => {
    setEditingMemberId(memberId);
    setContractSigned(existing?.contractSigned ?? false);
    setIdCardVerified(existing?.idCardVerified ?? false);
    setIdCardLast4(existing?.idCardLast4 ?? '');
    setParqCompleted(existing?.parqCompleted ?? false);
    setMedicalNotes(existing?.medicalNotes ?? '');
    setPhysicalCardIssued(existing?.physicalCardIssued ?? false);
    setErrMsg(null);
  };

  const saveDossier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMemberId) return;
    setErrMsg(null);
    try {
      serviceGateway.upsertMemberDossier(account, {
        memberId: editingMemberId,
        contractSigned,
        idCardVerified,
        idCardLast4: idCardLast4 || undefined,
        parqCompleted,
        medicalNotes: medicalNotes || undefined,
        physicalCardIssued,
      });
      soundEngine.play('action.success');
      setEditingMemberId(null);
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã lưu hồ sơ hợp đồng & cam kết sức khỏe' : 'Member dossier updated',
      });
    } catch (err) {
      soundEngine.play('action.error');
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const printContract = (memberId: string) => {
    const member = memberMap.get(memberId);
    if (!member) return;
    const dos = dossierMap.get(memberId);
    const ms = db.memberships.find((x) => x.memberId === memberId && x.status === 'ACTIVE') ?? db.memberships.find((x) => x.memberId === memberId);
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
        planName: ms ? ms.planNameSnapshotVi : 'Chưa kích hoạt gói tập',
        period: ms ? `${formatDisplayDate(ms.startsAt, 'vi')} – ${formatDisplayDate(ms.endsAt, 'vi')}` : '—',
        pricePaidVnd: ms?.pricePaidSnapshotVnd ?? 0,
        parqCompleted: dos?.parqCompleted ?? false,
        medicalNotes: dos?.medicalNotes,
      }),
      db.governanceConfig,
    );
  };

  const activeLockerCount = activeLockers.size;
  const completeDossiersCount = (db.memberDossiers ?? []).filter(
    (d) => d.contractSigned && d.parqCompleted && d.idCardVerified,
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'NGHIỆP VỤ QUẦY LỄ TÂN' : 'FRONT-DESK OPERATIONS'}
        title={
          locale === 'vi'
            ? 'Hồ sơ Hợp đồng, Cam kết Sức khỏe & Tủ đồ'
            : 'Member Contracts, PAR-Q & Locker Control'
        }
        subtitle={
          locale === 'vi'
            ? 'Quản lý tính đầy đủ của hợp đồng hội viên, cam kết an toàn PAR-Q, đối chiếu CCCD, thẻ cứng và sơ đồ 40 tủ đồ cá nhân.'
            : 'Track signed contracts, PAR-Q health forms, ID verification, physical cards, and 40 locker keys.'
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Hồ sơ đầy đủ thủ tục' : 'Complete Dossiers'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#15803D] mt-1">
            {completeDossiersCount} / {(db.memberDossiers ?? []).length}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tủ đồ đang sử dụng' : 'Occupied Lockers'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#17181C] mt-1">
            {activeLockerCount} / {TOTAL_LOCKERS.length}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tủ đồ đang trống' : 'Available Lockers'}</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#17181C] mt-1">
            {TOTAL_LOCKERS.length - activeLockerCount}
          </p>
        </Surface>
      </div>

      <Tabs
        activeId={tab}
        onChange={(id) => setTab(id as 'DOSSIERS' | 'LOCKERS')}
        items={[
          {
            id: 'DOSSIERS',
            label: locale === 'vi' ? 'Hợp đồng & Giấy tờ hội viên' : 'Contracts & PAR-Q',
            count: db.members.length,
          },
          {
            id: 'LOCKERS',
            label: locale === 'vi' ? 'Sơ đồ 40 Tủ đồ & Khăn tập' : '40 Lockers & Towels',
            count: activeLockerCount,
          },
        ]}
      />

      {tab === 'DOSSIERS' ? (
        <div className="space-y-4">
          <FilterBar
            activeFilterCount={(search.trim() ? 1 : 0) + (complianceFilter !== 'ALL' ? 1 : 0)}
            onResetFilters={() => {
              setSearch('');
              setComplianceFilter('ALL');
              setPage(1);
            }}
            resetLabel={locale === 'vi' ? 'Đặt lại' : 'Reset'}
            resultText={
              locale === 'vi'
                ? `${filteredMembers.length} / ${db.members.length} hồ sơ`
                : `${filteredMembers.length} records`
            }
          >
            <SearchField
              value={search}
              onChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              placeholder={locale === 'vi' ? 'Tìm tên, mã hội viên, số hợp đồng...' : 'Search member, code, contract...'}
              className="flex-1 min-w-[240px]"
            />
            <SelectField
              ariaLabel={locale === 'vi' ? 'Lọc tình trạng hồ sơ' : 'Filter dossier status'}
              value={complianceFilter}
              onChange={(v) => {
                setComplianceFilter(v as 'ALL' | 'COMPLETE' | 'MISSING');
                setPage(1);
              }}
              className="w-full sm:w-56"
              options={[
                { value: 'ALL', label: locale === 'vi' ? 'Tất cả hồ sơ' : 'All dossiers' },
                { value: 'COMPLETE', label: locale === 'vi' ? 'Đã hoàn thiện đủ giấy tờ' : 'Complete' },
                { value: 'MISSING', label: locale === 'vi' ? 'Thiếu hợp đồng / PAR-Q / CCCD' : 'Missing documents' },
              ]}
            />
          </FilterBar>

          <Surface className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
                <tr>
                  <th className="py-3 px-4">{locale === 'vi' ? 'Hội viên' : 'Member'}</th>
                  <th className="py-3 px-4">{locale === 'vi' ? 'Mã hợp đồng' : 'Contract'}</th>
                  <th className="py-3 px-4">{locale === 'vi' ? 'Hợp đồng' : 'Signed'}</th>
                  <th className="py-3 px-4">{locale === 'vi' ? 'Đối chiếu CCCD' : 'ID Check'}</th>
                  <th className="py-3 px-4">{locale === 'vi' ? 'Cam kết PAR-Q' : 'PAR-Q'}</th>
                  <th className="py-3 px-4">{locale === 'vi' ? 'Thẻ cứng' : 'Physical Card'}</th>
                  <th className="py-3 px-4 text-right">{locale === 'vi' ? 'Thao tác' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAEE]">
                {pagedMembers.map((m) => {
                  const dos = dossierMap.get(m.id);
                  return (
                    <tr key={m.id} className="hover:bg-[#F7F8FA]">
                      <td className="py-3 px-4">
                        <Link to={`/reception/members/${m.id}`} className="font-semibold text-[#17181C] hover:underline">
                          {m.fullName}
                        </Link>
                        <div className="font-mono-tabular text-[11px] text-[#686D76]">
                          {m.memberCode} · {m.phone}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#494D56]">
                        {dos?.contractCode ?? 'Chưa tạo mã'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            dos?.contractSigned ? 'bg-[#E8F5EB] text-[#15803D]' : 'bg-[#FFF7D6] text-[#92400E]'
                          }`}
                        >
                          {dos?.contractSigned ? (locale === 'vi' ? 'Đã ký' : 'Signed') : (locale === 'vi' ? 'Chưa ký' : 'Pending')}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            dos?.idCardVerified ? 'bg-[#E8F5EB] text-[#15803D]' : 'bg-[#F0F1F3] text-[#565B64]'
                          }`}
                        >
                          {dos?.idCardVerified ? `Đã xác minh (${dos.idCardLast4 ?? '••••'})` : 'Chưa đối chiếu'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            dos?.parqCompleted ? 'bg-[#E8F5EB] text-[#15803D]' : 'bg-[#FDECE9] text-[#B42318]'
                          }`}
                        >
                          {dos?.parqCompleted ? 'Đã hoàn tất' : 'Chưa ký PAR-Q'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-[11px] text-[#494D56]">
                          {dos?.physicalCardIssued ? 'Đã bàn giao' : 'Chưa cấp'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => openEdit(m.id, dos)}>
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span>{locale === 'vi' ? 'Cập nhật' : 'Edit'}</span>
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => printContract(m.id)}>
                            <Printer className="w-3.5 h-3.5" />
                            <span>{locale === 'vi' ? 'In HĐ' : 'Print'}</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Surface>

          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalItems={filteredMembers.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      ) : (
        <div className="space-y-4">
          <Surface className="p-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-8 gap-3">
              {TOTAL_LOCKERS.map((code) => {
                const occ = activeLockers.get(code);
                const member = occ ? memberMap.get(occ.memberId) : undefined;
                return (
                  <div
                    key={code}
                    className={`p-3 rounded-[12px] border text-xs flex flex-col justify-between gap-2 min-h-[108px] ${
                      occ
                        ? 'bg-[#FFF7D6]/65 border-[#F5B700]/60'
                        : 'bg-[#F7F8FA] border-[#E2E4E8]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular font-extrabold text-[#17181C] flex items-center gap-1">
                        <KeyRound className="w-3 h-3" />
                        {code}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          occ ? 'bg-[#17181C] text-[#FFD43B]' : 'bg-white text-[#15803D] border border-[#E2E4E8]'
                        }`}
                      >
                        {occ ? 'Đang dùng' : 'Trống'}
                      </span>
                    </div>
                    {occ ? (
                      <>
                        <div>
                          <p className="font-semibold text-[#17181C] truncate">{member?.fullName ?? occ.memberId}</p>
                          <p className="text-[10.5px] text-[#565B64]">
                            {occ.towelsIssued} khăn tập
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            try {
                              serviceGateway.returnLocker(account, occ.id);
                              soundEngine.play('action.success');
                              pushToast({
                                kind: 'success',
                                title: `Đã thu hồi chìa khóa tủ ${code}`,
                              });
                            } catch (err) {
                              pushToast({
                                kind: 'error',
                                title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                              });
                            }
                          }}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Thu hồi</span>
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="carbon"
                        onClick={() => {
                          setLockerModalCode(code);
                          setLockerErr(null);
                          setTowelsCount('1');
                        }}
                      >
                        Cấp tủ
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </Surface>
        </div>
      )}

      <Dialog
        open={Boolean(editingMemberId)}
        onClose={() => setEditingMemberId(null)}
        title={locale === 'vi' ? 'Cập nhật hồ sơ & Giấy tờ hội viên' : 'Update Member Dossier'}
        subtitle={editingMemberId ? memberMap.get(editingMemberId)?.fullName : undefined}
      >
        <form onSubmit={saveDossier} className="space-y-3.5 text-xs">
          {errMsg && <ErrorState message={errMsg} />}
          <label className="flex items-center gap-2.5 p-2.5 rounded-[10px] bg-[#F7F8FA] cursor-pointer">
            <input type="checkbox" checked={contractSigned} onChange={(e) => setContractSigned(e.target.checked)} className="w-4 h-4 accent-[#17181C]" />
            <span className="font-semibold text-[#17181C]">Đã ký Hợp đồng dịch vụ hội viên</span>
          </label>
          <label className="flex items-center gap-2.5 p-2.5 rounded-[10px] bg-[#F7F8FA] cursor-pointer">
            <input type="checkbox" checked={idCardVerified} onChange={(e) => setIdCardVerified(e.target.checked)} className="w-4 h-4 accent-[#17181C]" />
            <span className="font-semibold text-[#17181C]">Đã đối chiếu CCCD / Giấy tờ tùy thân</span>
          </label>
          <Input
            label="4 số cuối CCCD (chỉ lưu ẩn danh)"
            value={idCardLast4}
            onChange={(e) => setIdCardLast4(e.target.value)}
            maxLength={4}
            placeholder="VD: 4821"
          />
          <label className="flex items-center gap-2.5 p-2.5 rounded-[10px] bg-[#F7F8FA] cursor-pointer">
            <input type="checkbox" checked={parqCompleted} onChange={(e) => setParqCompleted(e.target.checked)} className="w-4 h-4 accent-[#17181C]" />
            <span className="font-semibold text-[#17181C]">Đã hoàn tất phiếu cam kết sức khỏe (PAR-Q)</span>
          </label>
          <label className="flex items-center gap-2.5 p-2.5 rounded-[10px] bg-[#F7F8FA] cursor-pointer">
            <input type="checkbox" checked={physicalCardIssued} onChange={(e) => setPhysicalCardIssued(e.target.checked)} className="w-4 h-4 accent-[#17181C]" />
            <span className="font-semibold text-[#17181C]">Đã bàn giao thẻ hội viên vật lý</span>
          </label>
          <Input
            label="Ghi chú y tế / Chấn thương cần lưu ý HLV"
            value={medicalNotes}
            onChange={(e) => setMedicalNotes(e.target.value)}
            placeholder="VD: Hạn chế gập lưng dưới với tạ nặng..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingMemberId(null)}>Hủy</Button>
            <Button type="submit" variant="solar">Lưu hồ sơ</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(lockerModalCode)}
        onClose={() => setLockerModalCode(null)}
        title={lockerModalCode ? `Cấp phát tủ đồ ${lockerModalCode}` : 'Cấp phát tủ đồ'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!lockerModalCode) return;
            setLockerErr(null);
            try {
              serviceGateway.assignLocker(account, {
                lockerCode: lockerModalCode,
                memberId: lockerMemberId,
                towelsIssued: Number(towelsCount),
              });
              soundEngine.play('action.success');
              setLockerModalCode(null);
              pushToast({ kind: 'success', title: `Đã cấp tủ ${lockerModalCode} thành công` });
            } catch (err) {
              setLockerErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
            }
          }}
          className="space-y-4 text-xs"
        >
          {lockerErr && <ErrorState message={lockerErr} />}
          <SelectField
            label={locale === 'vi' ? 'Chọn hội viên (600+ hồ sơ)' : 'Select Member (600+ records)'}
            value={lockerMemberId}
            onChange={setLockerMemberId}
            searchable
            options={db.members.map((m) => ({
              value: m.id,
              label: `${m.memberCode} — ${m.fullName}`,
              description: m.phone,
            }))}
          />
          <Input
            label="Số lượng khăn tập cấp kèm"
            type="number"
            min={0}
            max={5}
            value={towelsCount}
            onChange={(e) => setTowelsCount(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setLockerModalCode(null)}>Hủy</Button>
            <Button type="submit" variant="solar">Xác nhận cấp tủ</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

export const ReceptionShiftHandoverPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [shiftDate, setShiftDate] = useState(getVnDateKey(db.demoClockIso));
  const [shiftSlot, setShiftSlot] = useState<ShiftSlot>('AFTERNOON');
  const [receivedByName, setReceivedByName] = useState('Nguyễn Minh Khoa (Quản lý)');
  const [openingCash, setOpeningCash] = useState('2000000');
  const [actualCash, setActualCash] = useState('2000000');
  const [actualCashTouched, setActualCashTouched] = useState(false);
  const [notes, setNotes] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const shiftPayments = useMemo(
    () =>
      db.payments.filter(
        (p) => p.status !== 'FAILED' && getVnDateKey(p.createdAt) === shiftDate && isInShiftSlot(p.createdAt, shiftSlot),
      ),
    [db.payments, shiftDate, shiftSlot],
  );
  const shiftCashRefunds = useMemo(() => {
    const cashPayIds = new Set(db.payments.filter((p) => p.method === 'CASH').map((p) => p.id));
    return db.refunds
      .filter(
        (r) =>
          cashPayIds.has(r.paymentId) &&
          getVnDateKey(r.createdAt) === shiftDate &&
          isInShiftSlot(r.createdAt, shiftSlot),
      )
      .reduce((s, r) => s + r.amountVnd, 0);
  }, [db.refunds, db.payments, shiftDate, shiftSlot]);
  const shiftCashExpenses = useMemo(
    () =>
      (db.operatingExpenses ?? [])
        .filter(
          (e) =>
            e.status === 'PAID' &&
            e.paymentMethod === 'CASH' &&
            e.expenseDate === shiftDate &&
            (!e.paidAt || isInShiftSlot(e.paidAt, shiftSlot)),
        )
        .reduce((s, e) => s + e.amountVnd, 0),
    [db.operatingExpenses, shiftDate, shiftSlot],
  );
  const sysCash = shiftPayments.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.amountVnd, 0) - shiftCashRefunds - shiftCashExpenses;
  const sysBank = shiftPayments.filter((p) => p.method === 'BANK_TRANSFER').reduce((s, p) => s + p.amountVnd, 0);
  const sysOnline = shiftPayments.filter((p) => p.method === 'ONLINE_DEMO_SUCCESS').reduce((s, p) => s + p.amountVnd, 0);
  const expectedCash = Number(openingCash || 0) + sysCash;
  const effectiveActualCash = actualCashTouched ? actualCash : String(expectedCash);
  const variance = Number(effectiveActualCash || 0) - expectedCash;

  const submitHandover = (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      const rec = serviceGateway.logShiftHandover(account, {
        shiftDate,
        shiftSlot,
        receivedByName,
        openingCashVnd: Number(openingCash || 0),
        actualCashCountedVnd: Number(effectiveActualCash || 0),
        notes,
      });
      soundEngine.play(rec.varianceVnd === 0 ? 'action.success' : 'action.warning');
      setNotes('');
      pushToast({
        kind: rec.varianceVnd === 0 ? 'success' : 'warning',
        title:
          rec.varianceVnd === 0
            ? 'Đã lập biên bản bàn giao ca — Quỹ tiền mặt khớp 100%'
            : `Đã lập biên bản bàn giao ca — Chênh lệch ${formatVnd(rec.varianceVnd, 'vi')}`,
      });
    } catch (err) {
      soundEngine.play('action.error');
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'QUẢN LÝ CA TRỰC & QUỸ QUẦY' : 'SHIFT & CASH DRAWER'}
        title={locale === 'vi' ? 'Bàn giao Ca trực & Kiểm quỹ Tiền mặt' : 'Shift Handover & Cash Reconciliation'}
        subtitle={
          locale === 'vi'
            ? 'Đối chiếu số tiền mặt thực tế trong két với tổng giao dịch thu tại quầy trước khi giao ca và nộp về phòng Kế toán.'
            : 'Reconcile physical cash drawer counts against system collections before handing over the desk.'
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Surface className="lg:col-span-5 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#17181C]" />
            <h2 className="font-bold text-sm text-[#17181C]">Lập Biên bản Bàn giao Ca mới</h2>
          </div>
          {errMsg && <ErrorState message={errMsg} />}
          <form onSubmit={submitHandover} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={locale === 'vi' ? 'Ngày trực' : 'Shift Date'}
                type="date"
                value={shiftDate}
                onChange={(e) => {
                  setShiftDate(e.target.value);
                  setActualCashTouched(false);
                }}
                required
              />
              <SelectField
                label={locale === 'vi' ? 'Ca làm việc' : 'Shift Slot'}
                value={shiftSlot}
                onChange={(v) => {
                  setShiftSlot(v as ShiftSlot);
                  setActualCashTouched(false);
                }}
                options={[
                  { value: 'MORNING', label: SHIFT_LABELS.MORNING[locale] },
                  { value: 'AFTERNOON', label: SHIFT_LABELS.AFTERNOON[locale] },
                  { value: 'EVENING', label: SHIFT_LABELS.EVENING[locale] },
                ]}
              />
            </div>

            <div className="p-3.5 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#565B64]">
                  {locale === 'vi' ? 'Tiền mặt ròng trong ca (sau hoàn/chi TM):' : 'Shift Net Cash (after refunds/outflows):'}
                </span>
                <span className="font-mono-tabular font-bold">{formatVnd(sysCash, locale)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#565B64]">{locale === 'vi' ? 'Chuyển khoản VietQR trong ca:' : 'Shift VietQR Transfer:'}</span>
                <span className="font-mono-tabular font-semibold">{formatVnd(sysBank, locale)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#565B64]">{locale === 'vi' ? 'Thanh toán trực tuyến trong ca:' : 'Shift Online Gateway:'}</span>
                <span className="font-mono-tabular font-semibold">{formatVnd(sysOnline, locale)}</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[#E2E4E8]">
                <span className="font-semibold text-[#17181C]">
                  {locale === 'vi' ? 'Tồn quỹ lý thuyết cuối ca (Đầu ca + Ròng ca):' : 'Expected Closing Drawer:'}
                </span>
                <span className="font-mono-tabular font-extrabold text-[#17181C]">{formatVnd(expectedCash, locale)}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={locale === 'vi' ? 'Quỹ tiền mặt đầu ca (VND)' : 'Opening Cash (VND)'}
                type="number"
                value={openingCash}
                onChange={(e) => {
                  setOpeningCash(e.target.value);
                  setActualCashTouched(false);
                }}
                required
              />
              <Input
                label={locale === 'vi' ? 'Kiểm đếm thực tế cuối ca (VND)' : 'Actual Cash Counted (VND)'}
                type="number"
                value={effectiveActualCash}
                onChange={(e) => {
                  setActualCashTouched(true);
                  setActualCash(e.target.value);
                }}
                required
              />
            </div>

            <div
              className={`p-3 rounded-[10px] border flex justify-between items-center font-semibold ${
                variance === 0
                  ? 'bg-[#E8F5EB] border-[#15803D]/25 text-[#15803D]'
                  : 'bg-[#FDECE9] border-[#B42318]/25 text-[#B42318]'
              }`}
            >
              <span>Chênh lệch quỹ hiện tại:</span>
              <span className="font-mono-tabular">{formatVnd(variance, locale)}</span>
            </div>

            <Input
              label="Người nhận bàn giao ca"
              value={receivedByName}
              onChange={(e) => setReceivedByName(e.target.value)}
              required
            />
            <Input
              label="Ghi chú bàn giao (chìa khóa tủ, vật tư, phản ánh khách)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="VD: Đủ 40 chìa tủ, khăn tập còn 25 bộ..."
            />
            <Button type="submit" variant="solar" className="w-full">
              Xác nhận & Lưu Biên bản Bàn giao Ca
            </Button>
          </form>
        </Surface>

        <Surface className="lg:col-span-7 overflow-hidden">
          <div className="p-5 border-b border-[#E9EAEE]">
            <h2 className="font-bold text-sm text-[#17181C]">
              Lịch sử Biên bản Bàn giao Ca ({(db.shiftHandovers ?? []).length})
            </h2>
          </div>
          {(db.shiftHandovers ?? []).length === 0 ? (
            <div className="p-6">
              <EmptyState title="Chưa có biên bản bàn giao ca nào" />
            </div>
          ) : (
            <div className="divide-y divide-[#E9EAEE]">
              {(db.shiftHandovers ?? []).map((sh) => (
                <div key={sh.id} className="p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#17181C]">
                        {sh.shiftDate} · {SHIFT_LABELS[sh.shiftSlot][locale]}
                      </span>
                      <StatusBadge status={sh.status} locale={locale} />
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        openPrintableHtmlDocument(
                          `Bien-ban-giao-ca-${sh.shiftDate}`,
                          buildShiftHandoverHtml({
                            shiftDate: sh.shiftDate,
                            shiftLabel: SHIFT_LABELS[sh.shiftSlot].vi,
                            handedBy: sh.handedByName,
                            receivedBy: sh.receivedByName,
                            openingCashVnd: sh.openingCashVnd,
                            systemCashCollectedVnd: sh.systemCashCollectedVnd,
                            actualCashCountedVnd: sh.actualCashCountedVnd,
                            varianceVnd: sh.varianceVnd,
                            bankTransferTotalVnd: sh.bankTransferTotalVnd,
                            onlineTotalVnd: sh.onlineTotalVnd,
                            notes: sh.notes,
                          }),
                          db.governanceConfig,
                        )
                      }
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>In biên bản</span>
                    </Button>
                  </div>
                  <p className="text-[#565B64]">
                    Giao ca: <strong>{sh.handedByName}</strong> → Nhận ca: <strong>{sh.receivedByName}</strong> ·{' '}
                    {formatDisplayDateTime(sh.createdAt, locale)}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono-tabular">
                    <div className="p-2 rounded bg-[#F7F8FA]">
                      <div className="text-[10px] text-[#686D76]">Đầu ca</div>
                      <div className="font-bold">{formatVnd(sh.openingCashVnd, locale)}</div>
                    </div>
                    <div className="p-2 rounded bg-[#F7F8FA]">
                      <div className="text-[10px] text-[#686D76]">Thu tiền mặt</div>
                      <div className="font-bold">{formatVnd(sh.systemCashCollectedVnd, locale)}</div>
                    </div>
                    <div className="p-2 rounded bg-[#F7F8FA]">
                      <div className="text-[10px] text-[#686D76]">Kiểm đếm thực</div>
                      <div className="font-bold">{formatVnd(sh.actualCashCountedVnd, locale)}</div>
                    </div>
                    <div className="p-2 rounded bg-[#F7F8FA]">
                      <div className="text-[10px] text-[#686D76]">Chênh lệch</div>
                      <div className={`font-bold ${sh.varianceVnd === 0 ? 'text-[#15803D]' : 'text-[#B42318]'}`}>
                        {formatVnd(sh.varianceVnd, locale)}
                      </div>
                    </div>
                  </div>
                  {sh.notes && <p className="text-[#565B64] italic">“{sh.notes}”</p>}
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
};
