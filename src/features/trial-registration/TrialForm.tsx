import React, { useState } from 'react';
import { Calendar, CheckCircle2, Clock, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { getErrorMessage } from '../../domains/shared/errors';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { SelectField } from '../../shared/ui/Controls';
import { Button, ErrorState, Input } from '../../shared/ui/Primitives';

const trialSchema = z.object({
  fullName: z.string().trim().min(2),
  phone: z.string().trim().regex(/^0\d{8,10}$/),
  email: z.string().trim().email(),
  interestedDisciplineId: z.string().min(1),
  preferredTimeSlot: z.string().min(1),
  message: z.string().optional(),
  consentAccepted: z.literal(true),
});

export const TrialForm: React.FC<{ defaultDisciplineId?: string }> = ({
  defaultDisciplineId = 'disc_pilates_reformer',
}) => {
  const locale = useLocale();
  const { db } = useKinetiqStore();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [disciplineId, setDisciplineId] = useState(defaultDisciplineId);
  const [preferredTimeSlot, setPreferredTimeSlot] = useState('18:00 - 20:00');
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdReceipt, setCreatedReceipt] = useState<{
    refCode: string;
    disciplineLabel: string;
    timeSlot: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const trialPortalEnabled = db.governanceConfig?.featureFlags?.trialLeadPortal !== false;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const parsed = trialSchema.safeParse({
      fullName,
      phone,
      email,
      interestedDisciplineId: disciplineId,
      preferredTimeSlot,
      message,
      consentAccepted: consent,
    });

    if (!parsed.success) {
      soundEngine.play('action.error');
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (key === 'fullName') {
          errs.fullName = locale === 'vi' ? 'Vui lòng nhập họ tên hợp lệ.' : 'Please enter your full name.';
        } else if (key === 'phone') {
          errs.phone = locale === 'vi' ? 'Số điện thoại cần 9–11 chữ số bắt đầu bằng 0.' : 'Phone must start with 0 (9–11 digits).';
        } else if (key === 'email') {
          errs.email = locale === 'vi' ? 'Email chưa đúng định dạng.' : 'Invalid email format.';
        } else if (key === 'consentAccepted') {
          errs.consent = locale === 'vi' ? 'Vui lòng xác nhận đồng ý liên hệ.' : 'Consent is required.';
        }
      }
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    setTimeout(() => {
      try {
        serviceGateway.submitTrialLead({
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          email: parsed.data.email,
          interestedDisciplineId: parsed.data.interestedDisciplineId,
          preferredTimeSlot: parsed.data.preferredTimeSlot,
          message: parsed.data.message,
          consentAccepted: true,
        });
        soundEngine.play('action.success');
        const chosenDisc = db.disciplines.find((d) => d.id === parsed.data.interestedDisciplineId);
        const refNum = String(db.leads.length + 1).padStart(3, '0');
        setCreatedReceipt({
          refCode: `KNTQ-TRIAL-${refNum}`,
          disciplineLabel: chosenDisc ? (locale === 'vi' ? chosenDisc.nameVi : chosenDisc.nameEn) : '',
          timeSlot: parsed.data.preferredTimeSlot,
        });
        setFullName('');
        setPhone('');
        setEmail('');
        setMessage('');
        setConsent(false);
      } catch (err) {
        soundEngine.play('action.error');
        setSubmitError(getErrorMessage(err, locale));
      } finally {
        setSubmitting(false);
      }
    }, 180);
  };

  if (!trialPortalEnabled) {
    return (
      <div className="bg-white border border-[#E2E4E8] rounded-[16px] p-6 sm:p-8 space-y-3">
        <ErrorState
          message={
            locale === 'vi'
              ? 'Cổng đăng ký tập thử trực tuyến hiện đang tạm dừng tiếp nhận theo cấu hình quản trị. Quý khách vui lòng gọi Hotline 1900 6868 hoặc ghé trực tiếp Quầy Lễ tân KINETIQ Quận 1.'
              : 'Online trial registration is currently paused. Please call 1900 6868 or visit KINETIQ Flagship Front Desk.'
          }
        />
      </div>
    );
  }

  if (createdReceipt) {
    return (
      <div className="bg-white border border-[#E2E4E8] rounded-[16px] p-6 sm:p-8 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="w-11 h-11 rounded-[10px] bg-[#E8F5EB] text-[#15803D] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <span className="font-mono-tabular text-xs font-bold px-2.5 py-1 rounded-full bg-[#17181C] text-[#FFD43B]">
            {createdReceipt.refCode}
          </span>
        </div>
        <div className="space-y-1.5">
          <h3 className="text-xl font-bold text-[#17181C]">
            {locale === 'vi' ? 'Đã tiếp nhận yêu cầu trải nghiệm!' : 'Trial Experience Request Received!'}
          </h3>
          <p className="text-sm text-[#565B64]">
            {locale === 'vi'
              ? 'Bộ phận Lễ tân & Chăm sóc Hội viên KINETIQ sẽ liên hệ xác nhận suất tập phù hợp trong vòng 30 phút (khung giờ 06:00 – 22:00).'
              : 'KINETIQ Concierge will reach out within 30 minutes (06:00 – 22:00) to confirm your studio session.'}
          </p>
        </div>

        <div className="p-4 rounded-[12px] bg-[#F8F7F4] border border-[#E5E3DD] space-y-2 text-xs text-[#17181C]">
          <div className="flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-[#9A6700] shrink-0" />
            <span>
              <strong>{locale === 'vi' ? 'Bộ môn quan tâm:' : 'Discipline:'}</strong> {createdReceipt.disciplineLabel}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-[#9A6700] shrink-0" />
            <span>
              <strong>{locale === 'vi' ? 'Khung giờ mong muốn:' : 'Preferred slot:'}</strong> {createdReceipt.timeSlot}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="w-3.5 h-3.5 text-[#9A6700] shrink-0" />
            <span>
              <strong>{locale === 'vi' ? 'Địa điểm:' : 'Studio:'}</strong>{' '}
              {locale === 'vi' ? db.settings.addressVi : db.settings.addressEn}
            </span>
          </div>
          <p className="pt-2 border-t border-[#E5E3DD] text-[#565B64]">
            {locale === 'vi'
              ? 'Chuẩn bị trước buổi tập: Trang phục thể thao thoải mái. Khăn tập, tủ đồ thông minh & nước điện giải được chuẩn bị miễn phí tại sảnh.'
              : 'What to bring: Comfortable athletic wear. Towels, smart lockers & hydration are complimentary at reception.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/facility">
            <Button variant="solar" size="sm">
              {locale === 'vi' ? 'Khám phá không gian 3D' : 'Explore 3D Studio'}
            </Button>
          </Link>
          <Link to="/timetable">
            <Button variant="outline" size="sm">
              {locale === 'vi' ? 'Xem lịch lớp hôm nay' : 'View Today’s Timetable'}
            </Button>
          </Link>
          <Button variant="ghost" size="sm" onClick={() => setCreatedReceipt(null)}>
            {locale === 'vi' ? 'Đăng ký thêm lượt khác' : 'Submit another request'}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="bg-white border border-[#E2E4E8] rounded-[16px] p-6 sm:p-8 space-y-4"
    >
      {submitError && <ErrorState message={submitError} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label={locale === 'vi' ? 'Họ và tên *' : 'Full name *'}
          placeholder={locale === 'vi' ? 'Nguyễn Văn A' : 'Nguyen Van A'}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          error={fieldErrors.fullName}
        />
        <Input
          label={locale === 'vi' ? 'Số điện thoại *' : 'Phone number *'}
          placeholder="0901234567"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={fieldErrors.phone}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="Email *"
          type="email"
          placeholder="ban@example.kinetiq.vn"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
        />
        <SelectField
          label={locale === 'vi' ? 'Bộ môn quan tâm *' : 'Discipline of interest *'}
          value={disciplineId}
          onChange={setDisciplineId}
          options={db.disciplines
            .filter((d) => d.isActive)
            .map((d) => ({
              value: d.id,
              label: locale === 'vi' ? d.nameVi : d.nameEn,
            }))}
        />
      </div>

      <SelectField
        label={locale === 'vi' ? 'Khung giờ mong muốn *' : 'Preferred time slot *'}
        value={preferredTimeSlot}
        onChange={setPreferredTimeSlot}
        options={[
          { value: '06:30 - 09:00', label: `06:30 – 09:00 (${locale === 'vi' ? 'Sáng sớm' : 'Early Morning'})` },
          { value: '11:30 - 13:30', label: `11:30 – 13:30 (${locale === 'vi' ? 'Buổi trưa' : 'Midday'})` },
          { value: '18:00 - 20:00', label: `18:00 – 20:00 (${locale === 'vi' ? 'Chiều tối' : 'Evening Peak'})` },
          { value: 'Cuối tuần', label: `08:00 – 17:00 (${locale === 'vi' ? 'Cuối tuần' : 'Weekend'})` },
        ]}
      />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="trial_msg" className="text-xs font-medium text-[#17181C]">
          {locale === 'vi' ? 'Ghi chú mục tiêu tập luyện (tùy chọn)' : 'Training goals / notes (optional)'}
        </label>
        <textarea
          id="trial_msg"
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={
            locale === 'vi'
              ? 'Ví dụ: Muốn trải nghiệm máy Pilates Reformer hoặc tư vấn gói All Access...'
              : 'E.g. Interested in trying Pilates Reformer or All Access...'
          }
          className="px-3 py-2 rounded-[10px] border border-[#E2E4E8] bg-white text-sm text-[#17181C] placeholder:text-[#858A93] focus:border-[#17181C]"
        />
      </div>

      <div className="space-y-1">
        <label className="flex items-start gap-2.5 text-xs text-[#686D76] cursor-pointer">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-[#17181C]"
          />
          <span>
            {locale === 'vi'
              ? 'Tôi đồng ý để KINETIQ liên hệ xác nhận lịch hẹn tập thử và lưu thông tin đăng ký theo Chính sách bảo mật.'
              : 'I consent to KINETIQ storing this trial request in the simulated CRM so reception can schedule my visit.'}
          </span>
        </label>
        {fieldErrors.consent && <p className="text-xs text-[#B42318]">{fieldErrors.consent}</p>}
      </div>

      <Button type="submit" variant="solar" size="lg" className="w-full" disabled={submitting}>
        {submitting
          ? locale === 'vi'
            ? 'Đang gửi yêu cầu...'
            : 'Submitting...'
          : locale === 'vi'
            ? 'Xác nhận đăng ký tập thử miễn phí'
            : 'Submit Free Trial Request'}
      </Button>
    </form>
  );
};
