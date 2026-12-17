import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckoutGatewayPanel } from '../../features/checkout/CheckoutGatewayPanel';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { Button, EmptyState } from '../../shared/ui/Primitives';

export const CheckoutPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const planId = searchParams.get('plan') ?? searchParams.get('planId') ?? undefined;
  const initialOfferId = searchParams.get('offerId') ?? undefined;
  const currentAccount = useCurrentAccount();
  const { db } = useKinetiqStore();

  const member =
    db.members.find((m) => m.id === currentAccount?.memberId) ?? db.members[0];

  if (!member) {
    return (
      <EmptyState
        title={locale === 'vi' ? 'Không tìm thấy hồ sơ hội viên' : 'Member profile not found'}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/member/memberships"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#686D76] hover:text-[#17181C]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{locale === 'vi' ? 'Quay lại Gói hội viên' : 'Back to Memberships'}</span>
          </Link>
          <h1 className="font-display font-extrabold text-2xl text-[#17181C] mt-1">
            {locale === 'vi' ? 'Thanh toán & Kích hoạt Gói Hội viên' : 'Membership Checkout & Gateway'}
          </h1>
          <p className="text-xs text-[#686D76] mt-0.5">
            {locale === 'vi'
              ? 'Kiểm tra quyền lợi phiên bản gói, chọn phương thức thanh toán và nhận hóa đơn kích hoạt tức thì.'
              : 'Review locked plan version terms, authorize via gateway channel, and activate your entitlement bucket.'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => navigate('/member/payments')}>
          {locale === 'vi' ? 'Lịch sử giao dịch' : 'Payment History'}
        </Button>
      </div>

      <CheckoutGatewayPanel
        memberId={member.id}
        initialPlanId={planId}
        initialOfferId={initialOfferId}
        allowPlanSwitch
        onDoneNavigate={(ms) => navigate(`/member/memberships/${ms.id}`)}
        onCancel={() => navigate('/member/memberships')}
      />
    </div>
  );
};
