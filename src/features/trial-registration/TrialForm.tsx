import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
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
  const [createdLeadId, setCreatedLeadId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
        const lead = serviceGateway.submitTrialLead({
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          email: parsed.data.email,
          interestedDisciplineId: parsed.data.interestedDisciplineId,
          preferredTimeSlot: parsed.data.preferredTimeSlot,
          message: parsed.data.message,
          consentAccepted: true,
        });
        soundEngine.play('action.success');
        setCreatedLeadId(lead.id);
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

  if (createdLeadId) {
    return (
      <div className="bg-white border border-[#E2E4E8] rounded-[16px] p-6 sm:p-8 space-y-4">
        <div className="w-11 h-11 rounded-[10px] bg-[#E8F5EB] text-[#15803D] flex items-center justify-center">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h3 className="text-xl font-bold text-[#17181C]">
          {locale === 'vi' ? 'Đã tiếp nhận yêu cầu tập thử!' : 'Trial Request Registered!'}
        </h3>
        <p className="text-sm text-[#686D76]">
          {locale === 'vi'
            ? `Hồ sơ khách hàng tiềm năng (${createdLeadId}) đã được ghi nhận trực tiếp vào hệ thống CRM Lễ tân & Quản lý.`
            : `Your prospective record (${createdLeadId}) has been created directly in the shared Reception & Management CRM.`}
        </p>
        <Button variant="outline" size="sm" onClick={() => setCreatedLeadId(null)}>
          {locale === 'vi' ? 'Đăng ký thêm lượt khác' : 'Submit another request'}
        </Button>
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
              ? 'Tôi đồng ý cho KINETIQ lưu thông tin đăng ký tập thử vào hệ thống CRM mô phỏng để lễ tân liên hệ xếp lịch.'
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
