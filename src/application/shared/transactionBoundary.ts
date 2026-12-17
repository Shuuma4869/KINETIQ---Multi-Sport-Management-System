import {
  AuditLogEntry,
  KinetiqDatabaseState,
  NotificationItem,
  UserAccount,
} from '../../domains/shared/types';

export function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function cloneState(s: KinetiqDatabaseState): KinetiqDatabaseState {
  return structuredClone(s);
}

export interface MutationContext {
  commit(draft: KinetiqDatabaseState): KinetiqDatabaseState;
  getState(): KinetiqDatabaseState;
}

export function addAudit(
  draft: KinetiqDatabaseState,
  actor: UserAccount | null,
  action: string,
  entityType: string,
  entityId: string,
  previousState?: string,
  newState?: string,
  reason?: string,
): void {
  const entry: AuditLogEntry = {
    id: uid('aud'),
    actorId: actor?.id ?? 'PUBLIC',
    actorRole: actor?.role ?? 'PUBLIC',
    action,
    entityType,
    entityId,
    previousState,
    newState,
    reason,
    timestamp: draft.demoClockIso,
  };
  draft.auditLogs.unshift(entry);
}

export function addNotification(
  draft: KinetiqDatabaseState,
  params: Omit<NotificationItem, 'id' | 'isRead' | 'createdAt'>,
): void {
  draft.notifications.unshift({
    ...params,
    id: uid('noti'),
    isRead: false,
    createdAt: draft.demoClockIso,
  });
}

export function findMemberAccountId(draft: KinetiqDatabaseState, memberId: string): string {
  return draft.accounts.find((a) => a.memberId === memberId)?.id ?? memberId;
}
