import React, { useState } from 'react';
import {
  Building2,
  Megaphone,
  Save,
  ShieldCheck,
  ToggleRight,
} from 'lucide-react';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { formatDisplayDateTime } from '../../domains/shared/time';
import { NotificationItem, Role, SystemFeatureFlags } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { translateRole } from '../../shared/i18n/translations';
import { PageHeader, SelectField } from '../../shared/ui/Controls';
import {
  Button,
  ErrorState,
  Input,
  Surface,
  Tabs,
  useToastStore,
} from '../../shared/ui/Primitives';

const FLAG_LABELS: Array<{ key: keyof SystemFeatureFlags; labelVi: string; descVi: string }> = [
  { key: 'selfRegistration', labelVi: 'Cổng tự đăng ký Hội viên công khai', descVi: 'Cho phép khách mới tạo tài khoản hội viên trực tiếp tại trang /register.' },
  { key: 'memberCardSelfService', labelVi: 'Hội viên tự quản lý Thẻ (Mở / Khóa / Cấp lại / Hủy)', descVi: 'Bật nút thao tác thẻ trực tiếp trong cổng hội viên và Card Studio.' },
  { key: 'cardStudio3D', labelVi: 'Card Studio 3D xoay 360°', descVi: 'Hiển thị mô hình thẻ kim loại 3D tương tác trong bộ sưu tập hạng.' },
  { key: 'guestPasses', labelVi: 'Phát hành & Quét Vé khách mời (Guest Pass)', descVi: 'Cho phép hội viên PRO/ELITE/APEX phát hành vé mời theo hạn mức.' },
  { key: 'memberSelfFreeze', labelVi: 'Hội viên tự gửi bảo lưu gói (Freeze)', descVi: 'Cho phép hội viên chủ động tạm dừng/mở lại gói đủ điều kiện.' },
  { key: 'trialLeadPortal', labelVi: 'Cổng đăng ký tập thử công khai', descVi: 'Tiếp nhận đăng ký tập thử mới từ website thương mại vào CRM.' },
];

export const AdminGovernancePage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const cfg = db.governanceConfig;
  const [tab, setTab] = useState<'SECURITY' | 'LEGAL' | 'FLAGS' | 'BROADCAST'>('SECURITY');

  // Security & Password Policy
  const [pwMinLen, setPwMinLen] = useState(String(cfg?.passwordMinLength ?? 8));
  const [pwUpper, setPwUpper] = useState(cfg?.passwordRequireUppercase ?? true);
  const [pwNum, setPwNum] = useState(cfg?.passwordRequireNumber ?? true);
  const [pwSpecial, setPwSpecial] = useState(cfg?.passwordRequireSpecial ?? true);
  const [maxFails, setMaxFails] = useState(String(cfg?.maxFailedLoginAttempts ?? 5));
  const [sessionTimeout, setSessionTimeout] = useState(String(cfg?.sessionTimeoutMinutes ?? 120));

  // Legal Entity & Tax Issuer
  const [legalName, setLegalName] = useState(cfg?.legalEntityName ?? '');
  const [taxCode, setTaxCode] = useState(cfg?.taxCode ?? '');
  const [legalAddress, setLegalAddress] = useState(cfg?.legalAddressVi ?? '');
  const [bankName, setBankName] = useState(cfg?.bankName ?? '');
  const [bankAccountNumber, setBankAccountNumber] = useState(cfg?.bankAccountNumber ?? '');
  const [vatPrefix, setVatPrefix] = useState(cfg?.vatInvoiceSerialPrefix ?? '1C26TKN');

  // Feature Flags & Maintenance
  const [flags, setFlags] = useState<SystemFeatureFlags>(
    cfg?.featureFlags ?? {
      selfRegistration: true,
      memberCardSelfService: true,
      cardStudio3D: true,
      guestPasses: true,
      memberSelfFreeze: true,
      trialLeadPortal: true,
    },
  );
  const [maintMode, setMaintMode] = useState(cfg?.maintenanceModeEnabled ?? false);
  const [maintBanner, setMaintBanner] = useState(cfg?.maintenanceBannerVi ?? '');

  const [cfgReason, setCfgReason] = useState('');
  const [cfgErr, setCfgErr] = useState<string | null>(null);

  // Broadcast Announcement Form
  const [brdScope, setBrdScope] = useState<'ALL' | 'MEMBERS' | 'ALL_STAFF' | Role>('ALL_STAFF');
  const [brdCat, setBrdCat] = useState<NotificationItem['category']>('SYSTEM');
  const [brdTitle, setBrdTitle] = useState('');
  const [brdBody, setBrdBody] = useState('');
  const [brdErr, setBrdErr] = useState<string | null>(null);

  const saveConfig = (reasonFallback: string) => {
    setCfgErr(null);
    try {
      serviceGateway.updateSystemGovernanceConfig(
        account,
        {
          passwordMinLength: Number(pwMinLen),
          passwordRequireUppercase: pwUpper,
          passwordRequireNumber: pwNum,
          passwordRequireSpecial: pwSpecial,
          maxFailedLoginAttempts: Number(maxFails),
          sessionTimeoutMinutes: Number(sessionTimeout),
          legalEntityName: legalName,
          taxCode,
          legalAddressVi: legalAddress,
          bankName,
          bankAccountNumber,
          vatInvoiceSerialPrefix: vatPrefix,
          maintenanceModeEnabled: maintMode,
          maintenanceBannerVi: maintBanner,
          featureFlags: flags,
        },
        cfgReason.trim() || reasonFallback,
      );
      soundEngine.play('action.success');
      setCfgReason('');
      pushToast({
        kind: 'success',
        title: 'Đã lưu cấu hình quản trị hệ thống & ghi nhận Kiểm toán',
      });
    } catch (err) {
      soundEngine.play('action.error');
      setCfgErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const sendBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    setBrdErr(null);
    try {
      const sent = serviceGateway.broadcastSystemAnnouncement(account, {
        targetScope: brdScope,
        category: brdCat,
        titleVi: brdTitle,
        bodyVi: brdBody,
      });
      soundEngine.play('action.success');
      setBrdTitle('');
      setBrdBody('');
      pushToast({
        kind: 'success',
        title: `Đã gửi thông báo tới ${sent.recipientCount} tài khoản hoạt động`,
      });
    } catch (err) {
      soundEngine.play('action.error');
      setBrdErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader
        overline="QUẢN TRỊ CNTT & BẢO MẬT DOANH NGHIỆP"
        title="Bảo mật, Pháp nhân, Cờ Tính năng & Thông báo Hệ thống"
        subtitle="Thiết lập chính sách mật khẩu toàn cục, thông tin pháp nhân xuất chứng từ/HĐ VAT, bật-tắt phân hệ và phát thông báo tức thì."
      />

      <Tabs
        activeId={tab}
        onChange={(id) => {
          setTab(id as typeof tab);
          setCfgErr(null);
        }}
        items={[
          { id: 'SECURITY', label: 'Chính sách Bảo mật & Nhật ký', count: (db.securityEvents ?? []).length },
          { id: 'LEGAL', label: 'Pháp nhân & Hóa đơn VAT' },
          { id: 'FLAGS', label: 'Cờ Tính năng & Bảo trì' },
          { id: 'BROADCAST', label: 'Phát Thông báo Toàn hệ thống', count: (db.broadcastHistory ?? []).length },
        ]}
      />

      {cfgErr && tab !== 'BROADCAST' && <ErrorState message={cfgErr} />}

      {tab === 'SECURITY' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Surface className="lg:col-span-5 p-6 space-y-4 text-xs">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E9EAEE]">
              <ShieldCheck className="w-4 h-4 text-[#17181C]" />
              <h2 className="font-display font-bold text-sm text-[#17181C]">Chính sách Mật khẩu &amp; Phiên Đăng nhập</h2>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <Input label="Độ dài tối thiểu" type="number" min={6} max={24} value={pwMinLen} onChange={(e) => setPwMinLen(e.target.value)} />
              <Input label="Sai tối đa (lần)" type="number" min={3} max={10} value={maxFails} onChange={(e) => setMaxFails(e.target.value)} />
              <Input label="Timeout (phút)" type="number" min={15} max={480} value={sessionTimeout} onChange={(e) => setSessionTimeout(e.target.value)} />
            </div>
            <div className="space-y-2 pt-1">
              {[
                { label: 'Bắt buộc có chữ in hoa (A–Z)', checked: pwUpper, onChange: setPwUpper },
                { label: 'Bắt buộc có chữ số (0–9)', checked: pwNum, onChange: setPwNum },
                { label: 'Bắt buộc có ký tự đặc biệt (!@#$...)', checked: pwSpecial, onChange: setPwSpecial },
              ].map((item) => (
                <label key={item.label} className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.onChange(e.target.checked)}
                    className="w-4 h-4 accent-[#17181C]"
                  />
                  <span className="text-[#17181C] font-medium">{item.label}</span>
                </label>
              ))}
            </div>
            <Input label="Lý do điều chỉnh (Audit)" value={cfgReason} onChange={(e) => setCfgReason(e.target.value)} placeholder="VD: Siết tiêu chuẩn bảo mật quý IV" />
            <Button variant="solar" className="w-full" onClick={() => saveConfig('Cập nhật chính sách bảo mật mật khẩu')}>
              <Save className="w-4 h-4" />
              <span>Lưu chính sách bảo mật</span>
            </Button>
          </Surface>

          <Surface className="lg:col-span-7 p-5 space-y-3 text-xs">
            <h2 className="font-display font-bold text-sm text-[#17181C]">
              Nhật ký Truy cập &amp; Bảo mật Toàn Hệ thống ({(db.securityEvents ?? []).length})
            </h2>
            <div className="divide-y divide-[#E9EAEE] max-h-[420px] overflow-y-auto">
              {(db.securityEvents ?? []).slice(0, 40).map((ev) => (
                <div key={ev.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular font-bold text-[#17181C]">{ev.actorEmail}</span>
                      {ev.actorRole && (
                        <span className="px-2 py-0.5 rounded bg-[#F0F1F3] text-[10px] font-semibold">
                          {translateRole(ev.actorRole, locale)}
                        </span>
                      )}
                    </div>
                    <p className="text-[#494D56]">{ev.summaryVi}</p>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-[#686D76] shrink-0">
                    {formatDisplayDateTime(ev.createdAt, locale)}
                  </span>
                </div>
              ))}
            </div>
          </Surface>
        </div>
      )}

      {tab === 'LEGAL' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Surface className="lg:col-span-7 p-6 space-y-4 text-xs">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E9EAEE]">
              <Building2 className="w-4 h-4 text-[#17181C]" />
              <h2 className="font-display font-bold text-sm text-[#17181C]">Thông tin Pháp nhân &amp; Tài khoản Doanh nghiệp</h2>
            </div>
            <Input label="Tên pháp nhân xuất chứng từ / hóa đơn" value={legalName} onChange={(e) => setLegalName(e.target.value)} required />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Mã số thuế (MST)" value={taxCode} onChange={(e) => setTaxCode(e.target.value)} required />
              <Input label="Ký hiệu mẫu hóa đơn GTGT" value={vatPrefix} onChange={(e) => setVatPrefix(e.target.value)} required />
            </div>
            <Input label="Địa chỉ trụ sở đăng ký" value={legalAddress} onChange={(e) => setLegalAddress(e.target.value)} required />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Ngân hàng thụ hưởng" value={bankName} onChange={(e) => setBankName(e.target.value)} />
              <Input label="Số tài khoản doanh nghiệp" value={bankAccountNumber} onChange={(e) => setBankAccountNumber(e.target.value)} />
            </div>
            <Input label="Lý do cập nhật (Audit)" value={cfgReason} onChange={(e) => setCfgReason(e.target.value)} placeholder="VD: Cập nhật chi nhánh ngân hàng thanh toán" />
            <Button variant="solar" onClick={() => saveConfig('Cập nhật thông tin pháp nhân xuất chứng từ')}>
              <Save className="w-4 h-4" />
              <span>Lưu thông tin pháp nhân</span>
            </Button>
          </Surface>

          <Surface className="lg:col-span-5 p-6 space-y-3 bg-[#F8F7F4] text-xs">
            <p className="font-mono-tabular text-[11px] font-bold uppercase text-[#565B64]">
              Xem trước tiêu đề chứng từ A4 / HĐ VAT
            </p>
            <div className="p-4 rounded-[12px] bg-white border border-[#D8DBE2] space-y-1">
              <p className="font-display font-black text-sm text-[#17181C]">KINETIQ · FLAGSHIP QUẬN 1</p>
              <p className="text-[#494D56] font-semibold">{legalName || '—'}</p>
              <p className="text-[#686D76]">{legalAddress || '—'}</p>
              <p className="font-mono-tabular text-[#17181C]">
                MST: <strong>{taxCode || '—'}</strong> · Ký hiệu HĐ: <strong>{vatPrefix || '—'}</strong>
              </p>
              <p className="font-mono-tabular text-[#565B64]">
                {bankName} · {bankAccountNumber}
              </p>
            </div>
          </Surface>
        </div>
      )}

      {tab === 'FLAGS' && (
        <Surface className="p-6 space-y-5 text-xs">
          <div className="flex items-center gap-2 pb-2 border-b border-[#E9EAEE]">
            <ToggleRight className="w-4 h-4 text-[#17181C]" />
            <h2 className="font-display font-bold text-sm text-[#17181C]">Quản lý Cờ Tính năng (Feature Flags) &amp; Bảo trì</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {FLAG_LABELS.map((item) => {
              const enabled = flags[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={enabled}
                  onClick={() => setFlags((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                  className={`p-4 rounded-[12px] border text-left transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                    enabled ? 'bg-white border-[#17181C]/30' : 'bg-[#F8F7F4] border-[#E2E4E8]'
                  }`}
                >
                  <div className="space-y-0.5">
                    <p className="font-bold text-[#17181C]">{item.labelVi}</p>
                    <p className="text-[11px] text-[#565B64]">{item.descVi}</p>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                      enabled ? 'bg-[#E8F5EB] text-[#15803D]' : 'bg-[#FDECE9] text-[#B42318]'
                    }`}
                  >
                    {enabled ? 'ĐANG BẬT' : 'ĐÃ TẮT'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[#E9EAEE] space-y-3">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={maintMode}
                onChange={(e) => setMaintMode(e.target.checked)}
                className="w-4 h-4 accent-[#B42318]"
              />
              <span className="font-bold text-[#17181C]">Kích hoạt Thông báo Bảo trì Hệ thống</span>
            </label>
            <Input label="Nội dung thông báo bảo trì" value={maintBanner} onChange={(e) => setMaintBanner(e.target.value)} />
            <Input label="Lý do thay đổi (Audit)" value={cfgReason} onChange={(e) => setCfgReason(e.target.value)} placeholder="VD: Bật tính năng tự quản lý thẻ cho hội viên" />
            <Button variant="solar" onClick={() => saveConfig('Cập nhật cờ tính năng hệ thống')}>
              <Save className="w-4 h-4" />
              <span>Áp dụng cấu hình tính năng</span>
            </Button>
          </div>
        </Surface>
      )}

      {tab === 'BROADCAST' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Surface className="lg:col-span-5 p-6 space-y-4 text-xs">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E9EAEE]">
              <Megaphone className="w-4 h-4 text-[#9A6700]" />
              <h2 className="font-display font-bold text-sm text-[#17181C]">Phát Thông báo Toàn Hệ thống</h2>
            </div>
            {brdErr && <ErrorState message={brdErr} />}
            <form onSubmit={sendBroadcast} className="space-y-3.5">
              <SelectField
                label="Nhóm tài khoản nhận thông báo"
                value={brdScope}
                onChange={(v) => setBrdScope(v as typeof brdScope)}
                options={[
                  { value: 'ALL', label: 'Tất cả tài khoản hoạt động' },
                  { value: 'MEMBERS', label: 'Toàn bộ Hội viên' },
                  { value: 'ALL_STAFF', label: 'Toàn bộ Nhân sự nội bộ' },
                  { value: 'RECEPTIONIST', label: 'Riêng bộ phận Lễ tân' },
                  { value: 'TRAINER', label: 'Riêng đội ngũ Huấn luyện viên' },
                  { value: 'ACCOUNTANT', label: 'Riêng phòng Kế toán — Tài chính' },
                  { value: 'MANAGER', label: 'Riêng Ban Quản lý' },
                ]}
              />
              <SelectField
                label="Phân loại thông báo"
                value={brdCat}
                onChange={(v) => setBrdCat(v as NotificationItem['category'])}
                options={[
                  { value: 'SYSTEM', label: 'Hệ thống & Bảo mật' },
                  { value: 'SCHEDULE', label: 'Lịch hoạt động & Vận hành' },
                  { value: 'MAINTENANCE', label: 'Bảo trì thiết bị' },
                  { value: 'MEMBERSHIP', label: 'Chính sách Hội viên' },
                ]}
              />
              <Input label="Tiêu đề thông báo" value={brdTitle} onChange={(e) => setBrdTitle(e.target.value)} required />
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#17181C]">Nội dung chi tiết</label>
                <textarea
                  rows={4}
                  required
                  value={brdBody}
                  onChange={(e) => setBrdBody(e.target.value)}
                  className="w-full rounded-[10px] border border-[#D8DBE2] bg-white px-3 py-2 text-xs focus:border-[#17181C] focus:outline-none"
                />
              </div>
              <Button type="submit" variant="carbon" className="w-full">
                <Megaphone className="w-4 h-4 text-[#FFD43B]" />
                <span>Gửi thông báo ngay</span>
              </Button>
            </form>
          </Surface>

          <Surface className="lg:col-span-7 p-5 space-y-3 text-xs">
            <h2 className="font-display font-bold text-sm text-[#17181C]">
              Lịch sử Thông báo Đã phát ({(db.broadcastHistory ?? []).length})
            </h2>
            <div className="divide-y divide-[#E9EAEE]">
              {(db.broadcastHistory ?? []).map((b) => (
                <div key={b.id} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#17181C]">{b.titleVi}</span>
                    <span className="font-mono-tabular text-[11px] px-2 py-0.5 rounded bg-[#FFF7D6] text-[#92400E] font-semibold">
                      {b.recipientCount} người nhận · {formatDisplayDateTime(b.sentAt, locale)}
                    </span>
                  </div>
                  <p className="text-[#494D56]">{b.bodyVi}</p>
                </div>
              ))}
            </div>
          </Surface>
        </div>
      )}
    </div>
  );
};
