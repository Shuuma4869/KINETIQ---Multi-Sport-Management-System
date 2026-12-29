import React, { useMemo, useState } from 'react';
import { AlertTriangle, Megaphone, X } from 'lucide-react';
import { Role } from '../../domains/shared/types';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../api/clientStore';

interface SystemAnnouncementBannerProps {
  audience: 'PUBLIC' | 'MEMBER' | 'STAFF';
}

function matchesBroadcastScope(
  scope: 'ALL' | 'MEMBERS' | 'ALL_STAFF' | Role,
  audience: 'PUBLIC' | 'MEMBER' | 'STAFF',
  role?: Role,
): boolean {
  if (scope === 'ALL') return true;
  if (scope === 'MEMBERS') return audience === 'MEMBER' || role === 'MEMBER';
  if (scope === 'ALL_STAFF') return audience === 'STAFF' && Boolean(role && role !== 'MEMBER');
  return role === scope;
}

export const SystemAnnouncementBanner: React.FC<SystemAnnouncementBannerProps> = ({ audience }) => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const account = useCurrentAccount();
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const maintenanceActive = Boolean(db.governanceConfig?.maintenanceModeEnabled);
  const maintenanceText =
    db.governanceConfig?.maintenanceBannerVi?.trim() ||
    (locale === 'vi'
      ? 'Hệ thống đang bảo trì định kỳ một số tiện ích. Vui lòng liên hệ Quầy Lễ tân nếu cần hỗ trợ.'
      : 'Scheduled system maintenance is currently active. Please contact Front Desk for assistance.');

  const latestBroadcast = useMemo(() => {
    if (audience === 'PUBLIC') return null;
    const list = db.broadcastHistory ?? [];
    return (
      list.find(
        (b) =>
          !dismissedIds.includes(b.id) &&
          matchesBroadcastScope(b.targetScope, audience, account?.role),
      ) ?? null
    );
  }, [db.broadcastHistory, dismissedIds, audience, account?.role]);

  if (!maintenanceActive && !latestBroadcast) return null;

  return (
    <div className="space-y-0">
      {maintenanceActive && (
        <div
          role="status"
          className="bg-[#FFF7D6] border-b border-[#F5B700]/60 px-4 py-2 text-xs text-[#17181C]"
        >
          <div className="kinetiq-container-editorial flex items-center justify-center gap-2 text-center font-medium">
            <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
            <span>{maintenanceText}</span>
          </div>
        </div>
      )}

      {latestBroadcast && (
        <div
          role="status"
          className="bg-[#17181C] text-white border-b border-[#2D3038] px-4 py-2 text-xs"
        >
          <div className="kinetiq-container-workspace flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="w-3.5 h-3.5 text-[#FFD43B] shrink-0" />
              <span className="font-semibold text-[#FFD43B] shrink-0">
                {locale === 'vi' ? latestBroadcast.titleVi : latestBroadcast.titleEn || latestBroadcast.titleVi}:
              </span>
              <span className="text-[#E4E6EB] truncate">
                {locale === 'vi' ? latestBroadcast.bodyVi : latestBroadcast.bodyEn || latestBroadcast.bodyVi}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedIds((prev) => [...prev, latestBroadcast.id])}
              aria-label={locale === 'vi' ? 'Ẩn thông báo' : 'Dismiss announcement'}
              className="p-1 rounded hover:bg-white/10 text-[#C4C8D0] hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
