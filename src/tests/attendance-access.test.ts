import { describe, expect, it } from 'vitest';
import { KinetiqBusinessError } from '../domains/shared/errors';
import { KinetiqServiceGateway } from '../mocks/handlers/serviceGateway';

function actor(gw: KinetiqServiceGateway, email: string) {
  return gw.getState().accounts.find((a) => a.email === email) ?? null;
}

describe('Access Control, Check-In & Attendance Integrity', () => {
  it('blocks suspended members from facility check-in and membership purchase', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');

    const suspendedMember = gw.getState().members.find((m) => m.status === 'SUSPENDED')!;
    expect(suspendedMember).toBeDefined();

    expect(() =>
      gw.checkInMember(rec, { memberIdOrQr: suspendedMember.qrToken, method: 'QR_SCAN' }),
    ).toThrowError(KinetiqBusinessError);

    expect(() =>
      gw.purchaseMembership(mgr, {
        memberId: suspendedMember.id,
        planId: 'plan_gym_essential',
        paymentMethod: 'CASH',
      }),
    ).toThrowError(KinetiqBusinessError);
  });

  it('rejects duplicate check-out on an already checked-out visit', () => {
    const gw = new KinetiqServiceGateway();
    const rec = actor(gw, 'reception@kinetiq.demo');

    const visit = gw.checkInMember(rec, { memberIdOrQr: 'QR-KNTQ-0001', method: 'QR_SCAN' });
    const out = gw.checkOutMember(rec, visit.id);
    expect(out.status).toBe('CHECKED_OUT');

    expect(() => gw.checkOutMember(rec, visit.id)).toThrowError(KinetiqBusinessError);
  });

  it('enforces attendance idempotency and rejects invalid state transitions', () => {
    const gw = new KinetiqServiceGateway();
    const trn = actor(gw, 'trainer@kinetiq.demo');
    const mgr = actor(gw, 'manager@kinetiq.demo');

    const bks = gw
      .getState()
      .bookings.filter((b) => b.sessionId === 'ses_pilates_demo13' && b.status === 'CONFIRMED');
    const bk1 = bks[0];
    const bk2 = bks[1];

    // Mark PRESENT once
    const first = gw.markBookingAttendance(trn, bk1.id, 'PRESENT');
    expect(first.status).toBe('ATTENDED');
    const attCountAfterFirst = gw.getState().attendanceRecords.length;

    // Idempotent repeat of PRESENT does not duplicate attendanceRecords or consume twice
    const repeat = gw.markBookingAttendance(trn, bk1.id, 'PRESENT');
    expect(repeat.status).toBe('ATTENDED');
    expect(gw.getState().attendanceRecords.length).toBe(attCountAfterFirst);

    // Conflicting transition ATTENDED -> NO_SHOW is blocked
    expect(() => gw.markBookingAttendance(trn, bk1.id, 'NO_SHOW')).toThrowError(KinetiqBusinessError);

    // Cancelled booking cannot be marked PRESENT
    gw.cancelBooking(mgr, bk2.id, 'Cancelled before attendance');
    expect(() => gw.markBookingAttendance(trn, bk2.id, 'PRESENT')).toThrowError(KinetiqBusinessError);
  });
});
