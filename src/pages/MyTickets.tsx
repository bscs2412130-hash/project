import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeCanvas } from 'qrcode.react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Ticket as TicketIcon, CalendarDays, MapPin, XCircle, Download, Clock3, UserCircle2, MessageSquareHeart } from 'lucide-react';
import { Card, Badge, Button, Spinner, EmptyState, Modal, Alert, formatPKR, formatDateTime, PageHeader } from '@/components/ui';
import type { Booking, Ticket, EventRow } from '@/lib/types';

export default function MyTickets() {
  const { profile } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<{ booking: Booking; tickets: Ticket[] } | null>(null);
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  const [refundMethod, setRefundMethod] = useState<'jazzcash' | 'easypaisa' | 'bank'>('jazzcash');
  const [refundAccount, setRefundAccount] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!bookings.some((b) => b.status === 'pending_payment')) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [bookings]);

  async function load() {
    if (!profile) return;
    const { data } = await supabase
      .from('bookings')
      .select('*, events(*, universities(name), event_categories(name)), tickets(*)')
      .eq('student_id', profile.id)
      .order('created_at', { ascending: false });
    setBookings((data as unknown as Booking[]) ?? []);
    setLoading(false);
  }

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [profile?.id]);

  function openCancel(b: Booking) {
    setErr(null);
    setRefundMethod('jazzcash');
    setRefundAccount('');
    setCancelling(b);
  }

  async function cancelBooking() {
    if (!cancelling) return;
    setErr(null);
    // pending_payment means no successful payment exists, so there is nothing to refund
    const paid = cancelling.status !== 'pending_payment' && cancelling.total_amount > 0;
    const account = refundAccount.trim();
    if (paid) {
      if (refundMethod === 'bank') {
        if (!/^[A-Za-z0-9]{6,34}$/.test(account.replace(/\s/g, ''))) { setErr('Enter a valid bank account number (6–34 letters or digits).'); return; }
      } else if (!/^03\d{9}$/.test(account.replace(/\D/g, ''))) {
        setErr(`Enter the 11-digit ${refundMethod === 'jazzcash' ? 'JazzCash' : 'Easypaisa'} mobile number, e.g. 03001234567.`);
        return;
      }
    }
    const { data, error } = await supabase.rpc('cancel_booking_with_refund', {
      p_booking_id: cancelling.id,
      p_refund_method: paid ? refundMethod : null,
      p_refund_account: paid ? account.replace(/\s/g, '') : null,
    });
    if (error || !data || data.error) {
      const reason = data?.error;
      setErr(reason === 'cancellation_cutoff_passed'
        ? 'The cancellation cutoff for this event has passed.'
        : reason === 'cancellation_window_closed'
        ? 'Cancellation is closed — this event starts in less than 6 hours, so the ticket can no longer be cancelled.'
        : reason === 'not_cancellable'
        ? 'This booking can no longer be cancelled.'
        : reason === 'refund_destination_required'
        ? 'Choose where the refund should be sent.'
        : reason === 'invalid_refund_account'
        ? 'The account you entered is not valid. Check it and try again.'
        : 'Could not cancel the booking. Try again.');
      return;
    }
    setCancelling(null);
    let emailNote = '';
    if (data.email_queued) {
      const { error: emailError } = await supabase.functions.invoke('email-outbox', {
        body: { booking_id: cancelling.id, email_type: 'cancellation' },
      });
      emailNote = emailError
        ? ' A cancellation confirmation email is queued and will arrive shortly.'
        : ' A cancellation confirmation email has been sent to your account email.';
    }
    setMsg(data.refund_initiated
      ? `Booking cancelled. Your refund of ${formatPKR(data.refund_amount ?? cancelling.total_amount)} has been initiated and will appear in your transaction history.${emailNote}`
      : `Booking cancelled. Seats released.${emailNote}`);
    await load();
  }

  if (loading) return <Spinner label="Loading your tickets…" />;

  const statusTone: Record<string, 'success' | 'warning' | 'error' | 'neutral' | 'info'> = {
    confirmed: 'success', pending_payment: 'warning', cancelled: 'error', refunded: 'neutral', checked_in: 'info',
  };

  return (
    <div className="animate-fade-up">
      <PageHeader title="My Tickets" subtitle="Your booked tickets and their QR codes" />
      {profile?.role === 'student' && profile.status === 'active' && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-900/20 px-4 py-3 animate-fade-up">
          <p className="text-xs text-teal-800 dark:text-teal-200">
            Need a newer passport-size photo? You can update it any time — it goes to the admin for a quick approval.
          </p>
          <Link to="/verification-pending">
            <Button variant="secondary" className="!py-1.5 !px-3 text-xs"><UserCircle2 size={14} /> Update photo / ID</Button>
          </Link>
        </div>
      )}
      {msg && <div className="mb-4"><Alert kind="success">{msg}</Alert></div>}

      {bookings.length === 0 ? (
        <EmptyState
          icon={<TicketIcon size={40} />}
          title="No tickets yet"
          subtitle="Browse the event marketplace and book your first ticket."
          action={<Link to="/"><Button>Browse events</Button></Link>}
        />
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => {
            const ev = b.events as unknown as EventRow;
            const tickets = (b.tickets ?? []) as Ticket[];
            const minsLeft = b.status === 'pending_payment'
              ? Math.max(0, 30 - (now - new Date(b.created_at).getTime()) / 60000)
              : null;
            const ended = ev ? new Date(ev.ends_at).getTime() < Date.now() : false;
            const canRate = ended && (b.status === 'confirmed' || b.status === 'checked_in');
            return (
              <Card key={b.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display font-bold text-navy-900 dark:text-white">{ev?.name}</h3>
                      <Badge tone={statusTone[b.status] ?? 'neutral'}>{b.status.replace('_', ' ')}</Badge>
                    </div>
                    <div className="mt-1.5 space-y-1 text-xs text-surface-500 dark:text-surface-400">
                      <p className="flex items-center gap-1.5"><CalendarDays size={13} />{ev && formatDateTime(ev.starts_at)}</p>
                      <p className="flex items-center gap-1.5"><MapPin size={13} />{ev?.venue} · {ev?.universities?.name}</p>
                    </div>
                    {minsLeft !== null && (
                      <div className={`mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold ${minsLeft > 5 ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300' : 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300'}`}>
                        <Clock3 size={12} />
                        {minsLeft > 0
                          ? `Complete payment within ${Math.floor(minsLeft)}:${String(Math.floor((minsLeft % 1) * 60)).padStart(2, '0')} or this booking is cancelled`
                          : 'Payment window expired — this booking will be cancelled automatically'}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-navy-900 dark:text-white">{formatPKR(b.total_amount)}</p>
                    <p className="text-xs text-surface-500 dark:text-surface-400">{b.quantity} ticket{b.quantity > 1 ? 's' : ''} · {b.booking_code}</p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => setViewing({ booking: b, tickets })}>
                    <TicketIcon size={15} /> View QR ticket{tickets.length > 1 ? 's' : ''}
                  </Button>
                  {(b.status === 'confirmed' || b.status === 'pending_payment') && cancelling?.id !== b.id && (
                    <Button variant="ghost" onClick={() => openCancel(b)}>
                      <XCircle size={15} /> Cancel booking
                    </Button>
                  )}
                  {canRate && ev && (
                    <Link to={`/events/${ev.id}/feedback`}>
                      <Button variant="secondary" className="!text-teal-600 dark:!text-teal-300">
                        <MessageSquareHeart size={15} /> {b.status === 'checked_in' ? 'Give feedback' : 'Share feedback / report'}
                      </Button>
                    </Link>
                  )}
                </div>

                {cancelling?.id === b.id && (
                  <div className="mt-4 rounded-xl border-2 border-red-200 dark:border-red-900/50 bg-red-50/60 dark:bg-red-900/10 p-4 animate-fade-up">
                    {err && <div className="mb-3"><Alert kind="error">{err}</Alert></div>}
                    <p className="text-sm text-surface-500 dark:text-surface-400">
                      This will release {cancelling.quantity} seat{cancelling.quantity > 1 ? 's' : ''} for {(cancelling.events as unknown as EventRow)?.name}
                      {cancelling.status === 'pending_payment'
                        ? '. No payment was taken yet, so nothing will be refunded.'
                        : cancelling.total_amount > 0 && ` and start a refund of ${formatPKR(cancelling.total_amount)}`}. This cannot be undone.
                    </p>
                    {cancelling.status !== 'pending_payment' && cancelling.total_amount > 0 && ev && (() => {
                      const hours = (new Date(ev.starts_at).getTime() - Date.now()) / 36e5;
                      const note = hours < 6
                        ? 'Cancellation is closed — under 6 hours to start. No refund is possible.'
                        : hours < 24
                        ? 'Under 24 hours to start — a 50% penalty applies, so about half the amount will be refunded.'
                        : 'More than 24 hours to start — you will receive a 100% refund.';
                      return <p className="mt-2 text-xs font-semibold text-navy-800 dark:text-surface-100">{note}</p>;
                    })()}
                    {cancelling.status !== 'pending_payment' && cancelling.total_amount > 0 && (
                      <div className="mt-3 space-y-3">
                        <p className="text-sm font-semibold text-navy-800 dark:text-white">Where should we send your refund?</p>
                        <div className="grid grid-cols-3 gap-2">
                          {(['jazzcash', 'easypaisa', 'bank'] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => { setRefundMethod(m); setErr(null); }}
                              className={`rounded-xl border-2 px-2 py-2.5 text-xs font-semibold transition ${refundMethod === m ? 'border-teal-500 bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300' : 'border-surface-200 dark:border-navy-600 text-surface-500 hover:border-teal-300'}`}
                            >
                              {m === 'jazzcash' ? 'JazzCash' : m === 'easypaisa' ? 'Easypaisa' : 'Bank account'}
                            </button>
                          ))}
                        </div>
                        <label className="block">
                          <span className="text-sm font-medium text-navy-800 dark:text-surface-100 block mb-1.5">
                            {refundMethod === 'bank' ? 'Bank account number / IBAN' : `${refundMethod === 'jazzcash' ? 'JazzCash' : 'Easypaisa'} mobile number`}
                          </span>
                          <input
                            value={refundAccount}
                            onChange={(e) => { setRefundAccount(e.target.value); setErr(null); }}
                            placeholder={refundMethod === 'bank' ? 'e.g. PK36SCBL0000001123456702' : '03001234567'}
                            inputMode={refundMethod === 'bank' ? 'text' : 'numeric'}
                            className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm dark:text-white focus:ring-2 focus:ring-teal-400"
                          />
                          <span className="text-[11px] text-surface-400 mt-1 block">The refund is sent to this account — only the last digits are stored for reference.</span>
                        </label>
                      </div>
                    )}
                    <div className="mt-4 flex gap-3">
                      <Button variant="secondary" className="flex-1" onClick={() => setCancelling(null)}>Keep booking</Button>
                      <Button variant="danger" className="flex-1" onClick={cancelBooking}>{cancelling.status !== 'pending_payment' && cancelling.total_amount > 0 ? 'Confirm cancel & refund' : 'Confirm cancel'}</Button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* QR viewer */}
      <Modal open={!!viewing} onClose={() => setViewing(null)} title="Digital ticket">
        {viewing && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-navy-600 dark:bg-navy-700 text-white p-5 text-center">
              <p className="text-xs uppercase tracking-wide text-teal-200 font-semibold">{(viewing.booking.events as unknown as EventRow)?.universities?.name}</p>
              <h3 className="font-display font-bold text-lg mt-1">{(viewing.booking.events as unknown as EventRow)?.name}</h3>
              <p className="text-xs text-surface-300 mt-1">{formatDateTime((viewing.booking.events as unknown as EventRow).starts_at)}</p>
            </div>
            {viewing.tickets.filter((t) => t.status !== 'cancelled' && t.status !== 'refunded').map((t) => (
              <div key={t.id} className="rounded-2xl border border-surface-200 dark:border-navy-600 p-4 text-center">
                <div className="inline-block bg-white p-3 rounded-xl">
                  <QRCodeCanvas value={`unipass://ticket/${t.qr_token}`} size={168} includeMargin={false} />
                </div>
                <p className="mt-2 text-xs font-mono text-surface-500 dark:text-surface-400">{t.ticket_code} · Seat {t.seat_number}</p>
                <Badge tone={t.status === 'used' ? 'info' : 'success'}>
                  {t.status === 'used' ? 'Checked in' : 'Valid — present at gate'}
                </Badge>
              </div>
            ))}
            {viewing.tickets.every((t) => t.status === 'cancelled' || t.status === 'refunded') && (
              <Alert kind="warning">All tickets on this booking have been cancelled or refunded and can no longer be used for entry.</Alert>
            )}
            <p className="text-[11px] text-center text-surface-400">Each QR code is unique and single-use. Screenshots are accepted at the gate.</p>
          </div>
        )}
      </Modal>

    </div>
  );
}

