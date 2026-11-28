// Booking helpers shared by "My bookings" and the booking page.
import { fmt, t, U } from '../shared';
import { api } from '../api';
import { confirmDialog, errorText, toast } from '../ui';

export const endTime = (b) => U.fromMin((U.toMin(b.time) + b.durationMin) % 1440);
export const paidDeposit = (b) => (b.deposit && b.deposit.status === 'paid' ? b.deposit.amount : 0);

// What a deposit looks like for the customer, e.g. "5 000 ֏ · paid" or "3 500 ֏ refunded, 1 500 ֏ kept"
export function depositText(d) {
  if (d.status === 'partially_refunded') return t('deposit.partlyRefunded', { refunded: fmt.money(d.refunded), kept: fmt.money(d.kept) });
  return t('deposit.state.' + d.status, { v: fmt.money(d.amount) });
}

// `keep`: part of the paid deposit the venue keeps if cancelled now (late); `paid`: the paid deposit
export async function cancelFlow(id, after, keep = 0, paid = 0) {
  keep = Number(keep) || 0; paid = Number(paid) || 0;
  const text = keep
    ? t('deposit.cancelLate', { h: api.LATE_CANCEL_HOURS, pct: api.LATE_CANCEL_KEEP_PCT, kept: fmt.money(keep), refund: fmt.money(paid - keep) })
    : paid ? t('deposit.cancelFull', { v: fmt.money(paid) }) : t('booking.cancelText');
  const ok = await confirmDialog({ title: t('booking.cancelTitle'), text, confirm: t('booking.cancelConfirm'), danger: true });
  if (!ok) return;
  try {
    const b = await api.cancelBooking(id);
    const d = b.deposit;
    toast(d && d.refunded !== undefined ? t('deposit.cancelledRefund', { v: fmt.money(d.refunded) }) : t('booking.cancelled'), 'success', 5000);
    after();
  } catch (err) { toast(errorText(err), 'error'); }
}
