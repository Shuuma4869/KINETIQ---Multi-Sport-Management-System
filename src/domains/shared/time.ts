import { AccessWindowRule, Locale } from './types';

export const BUSINESS_TIMEZONE = 'Asia/Ho_Chi_Minh';
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function isValidIso(iso: string): boolean {
  return typeof iso === 'string' && !Number.isNaN(Date.parse(iso));
}

export function isWithinAccessWindow(
  startIso: string,
  endIso: string,
  accessWindow?: AccessWindowRule,
): boolean {
  if (!accessWindow) return true;
  const startDow = getVnDayOfWeek(startIso);
  if (
    accessWindow.allowedWeekdays &&
    accessWindow.allowedWeekdays.length > 0 &&
    !accessWindow.allowedWeekdays.includes(startDow)
  ) {
    return false;
  }
  const startDate = getVnDateKey(startIso);
  const endDate = getVnDateKey(endIso);
  if (startDate !== endDate) return false;
  const startHm = getVnTimeHm(startIso);
  const endHm = getVnTimeHm(endIso);
  return startHm >= accessWindow.allowedStartHm && endHm <= accessWindow.allowedEndHm;
}

export function parseMs(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid ISO timestamp: ${iso}`);
  }
  return ms;
}

export function addMinutesIso(iso: string, minutes: number): string {
  return formatVnIso(parseMs(iso) + minutes * 60_000);
}

export function addHoursIso(iso: string, hours: number): string {
  return formatVnIso(parseMs(iso) + hours * 3_600_000);
}

export function addDaysIso(iso: string, days: number): string {
  return formatVnIso(parseMs(iso) + days * 86_400_000);
}

/**
 * Formats an epoch ms timestamp as an explicit +07:00 ISO string
 * so all persisted timestamps remain deterministic in Asia/Ho_Chi_Minh.
 */
export function formatVnIso(epochMs: number): string {
  const shifted = new Date(epochMs + VN_OFFSET_MS);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ss = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}+07:00`;
}

/**
 * Builds an explicit +07:00 ISO timestamp from local date & HH:mm in Ho Chi Minh time.
 */
export function buildVnIso(dateYmd: string, timeHm: string): string {
  return `${dateYmd}T${timeHm}:00+07:00`;
}

export function getVnDateKey(iso: string): string {
  const shifted = new Date(parseMs(iso) + VN_OFFSET_MS);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getVnDayOfWeek(iso: string): number {
  const shifted = new Date(parseMs(iso) + VN_OFFSET_MS);
  return shifted.getUTCDay();
}

export function getVnTimeHm(iso: string): string {
  const shifted = new Date(parseMs(iso) + VN_OFFSET_MS);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mi}`;
}

/**
 * Half-open interval [start, end) overlap check.
 * Back-to-back sessions like [09:00, 10:00) and [10:00, 11:00) do NOT overlap.
 */
export function intervalsOverlap(
  aStartIso: string,
  aEndIso: string,
  bStartIso: string,
  bEndIso: string,
): boolean {
  const aStart = parseMs(aStartIso);
  const aEnd = parseMs(aEndIso);
  const bStart = parseMs(bStartIso);
  const bEnd = parseMs(bEndIso);
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Half-open point containment [start, end):
 * returns true at exact startTime (start <= point) and false at exact endTime (point < end).
 * Fixes 0-length interval checks where intervalsOverlap(t, t, start, end) fails at exact startTime.
 */
export function isPointInHalfOpenInterval(
  pointIso: string,
  startIso: string,
  endIso: string,
): boolean {
  const point = parseMs(pointIso);
  const start = parseMs(startIso);
  const end = parseMs(endIso);
  return point >= start && point < end;
}

export function formatDisplayDate(iso: string, locale: Locale): string {
  const d = new Date(parseMs(iso));
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
    timeZone: BUSINESS_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDisplayDateTime(iso: string, locale: Locale): string {
  const d = new Date(parseMs(iso));
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
    timeZone: BUSINESS_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export function formatDisplayTime(iso: string): string {
  return getVnTimeHm(iso);
}

export function formatVnd(amount: number, locale: Locale = 'vi'): string {
  return new Intl.NumberFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
}
