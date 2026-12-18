import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { CalendarDays, MapPin, Building2, Users, Ticket as TicketIcon, Clock3, ArrowLeft, Minus, Plus, ShieldCheck, AlertTriangle, MailCheck } from 'lucide-react';
import { Card, Badge, Button, Spinner, Alert, Modal, formatPKR, formatDateTime } from '@/components/ui';
import type { EventRow } from '@/lib/types';
import { resolveCoverUrl } from '@/lib/media';

export default function EventDetail() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [event, setEvent] = useState<EventRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState(1);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [freeConfirmed, setFreeConfirmed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data } = await supabase.from('events').select('*, universities(name), event_categories(name), profiles(society_name, full_name)').eq('id', id).maybeSingle();
      if (!active) return;
      setEvent((data as EventRow) ?? null);
      setLoading(false);
    }
    load();
    const channel = supabase.channel(`event-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'events', filter: `id=eq.${id}` }, () => load())
      .subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
  }, [id]);

  if (loading) return <Spinner label="Loading event…" />;
  if (!event) {
    return (
      <div className="py-16 text-center">
        <p className="text-surface-500 dark:text-surface-400 mb-4">Event not found.</p>
        <Link to="/"><Button variant="secondary">Back to events</Button></Link>
      </div>
    );
  }

  const remaining = event.total_capacity - event.booked_seats;
  const soldOut = remaining <= 0;
  const deadlinePassed = new Date(event.booking_deadline) < new Date();
  const canBook = event.status === 'published' && !soldOut && !deadlinePassed && new Date(event.starts_at) > new Date();
  const coverUrl = resolveCoverUrl(event.cover_url);

  async function startBooking() {
    if (!profile) { navigate('/login'); return; }
    if (profile.role !== 'student') { setErr('Only student accounts can book tickets.'); return; }
    if (profile.status !== 'active') { navigate('/verification-pending'); return; }
    setErr(null);
    setBusy(true);
    const { data, error } = await supabase.rpc('create_booking', { p_event_id: event!.id, p_quantity: qty });
    setBusy(false);
    if (error || !data || data.error) {
      const reason = data?.error;
      setErr(reason === 'sold_out' ? 'Not enough seats remaining.'
        : reason === 'booking_deadline_passed' ? 'Booking deadline has passed.'
        : reason === 'gender_restricted' ? 'This event is for female students only.'
        : reason === 'account_suspended' ? 'Your account is suspended. Contact your university office.'
        : reason === 'account_not_approved' ? 'Your account is not approved yet — check your verification status.'
        : 'Could not start the booking. Try again.');
      return;
    }
    if (data.confirmed) {
      setFreeConfirmed(true);
      return;
    }
    setBookingId(data.booking_id);
    setBookingOpen(true);
  }

  return (
    <div className="animate-fade-up">
      <button onClick={() => navigate(-1)} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-navy-600 dark:text-surface-300 hover:underline">
        <ArrowLeft size={16} /> Back
      </button>

      <div className="relative h-56 sm:h-72 rounded-3xl overflow-hidden bg-navy-100 dark:bg-navy-700 mb-6">
        {coverUrl ? (
          <img src={coverUrl} alt={event.name} className="h-full w-full object-cover" />
        ) : (
          <div className="h-full grid place-items-center text-navy-300 dark:text-navy-500"><TicketIcon size={56} /></div>
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div>
            <div className="flex flex-wrap gap-2 mb-3">
              <Badge tone="info">{event.event_type.replace('_', ' ')}</Badge>
              {event.event_categories?.name && <Badge>{event.event_categories.name}</Badge>}
              {event.status === 'completed' && <Badge tone="warning">Completed</Badge>}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-navy-900 dark:text-white">{event.name}</h1>
            <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
              Organized by {event.profiles?.society_name || event.profiles?.full_name || 'Campus organizer'} · {event.universities?.name}
            </p>
            {event.gender_restriction === 'female' && (
              <div className="mt-3 inline-flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 px-3 py-1.5">
                <AlertTriangle size={14} className="text-amber-600" />
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300">Females only — this event is restricted to female students.</span>
              </div>
            )}
          </div>

          <Card className="p-5">
            <h2 className="font-semibold text-navy-900 dark:text-white mb-3">About this event</h2>
            <p className="text-sm text-navy-700 dark:text-surface-300 leading-relaxed whitespace-pre-line">{event.description || 'Details to be announced.'}</p>
          </Card>

          {event.entry_sop && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-900 dark:text-white mb-3 flex items-center gap-2"><ShieldCheck size={17} className="text-teal-500" /> Entry instructions</h2>
              <p className="text-sm text-navy-700 dark:text-surface-300 leading-relaxed whitespace-pre-line">{event.entry_sop}</p>
            </Card>
          )}
        </div>

        <div>
          <Card className="p-5 sticky top-20">
            <p className="font-display text-2xl font-bold text-navy-900 dark:text-white">{event.ticket_price > 0 ? formatPKR(event.ticket_price) : 'Free'}</p>
            <p className="text-xs text-surface-500 dark:text-surface-400">per ticket</p>

            <div className="mt-4 space-y-2.5 text-sm text-navy-700 dark:text-surface-300">
              <p className="flex items-center gap-2"><CalendarDays size={15} className="text-teal-500 shrink-0" />{formatDateTime(event.starts_at)}</p>
              <p className="flex items-center gap-2"><Clock3 size={15} className="text-teal-500 shrink-0" />Ends {formatDateTime(event.ends_at)}</p>
              <p className="flex items-center gap-2"><MapPin size={15} className="text-teal-500 shrink-0" />{event.venue}</p>
              <p className="flex items-center gap-2"><Building2 size={15} className="text-teal-500 shrink-0" />{event.universities?.name}</p>
              <p className="flex items-center gap-2"><Users size={15} className="text-teal-500 shrink-0" />{remaining} of {event.total_capacity} seats left</p>
            </div>

            <div className="h-2 rounded-full bg-surface-200 dark:bg-navy-600 overflow-hidden mt-4">
              <div className="h-full bg-teal-500 transition-all duration-500" style={{ width: `${Math.min(100, (event.booked_seats / event.total_capacity) * 100)}%` }} />
            </div>

            <div className="mt-4">
              <label className="block text-xs font-medium text-surface-500 dark:text-surface-400 mb-1.5">Quantity</label>
              <div className="flex items-center gap-3">
                <button onClick={() => setQty(Math.max(1, qty - 1))} className="h-9 w-9 rounded-lg border border-surface-300 dark:border-navy-600 grid place-items-center hover:bg-surface-100 dark:hover:bg-navy-600 disabled:opacity-40" disabled={qty <= 1} aria-label="Decrease quantity"><Minus size={14} /></button>
                <span className="font-bold text-lg w-6 text-center">{qty}</span>
                <button onClick={() => setQty(Math.min(10, remaining, qty + 1))} className="h-9 w-9 rounded-lg border border-surface-300 dark:border-navy-600 grid place-items-center hover:bg-surface-100 dark:hover:bg-navy-600 disabled:opacity-40" disabled={qty >= Math.min(10, remaining)} aria-label="Increase quantity"><Plus size={14} /></button>
              </div>
            </div>

            {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
            {deadlinePassed && event.status === 'published' && <div className="mt-3"><Alert kind="warning">Booking closed — the deadline has passed.</Alert></div>}
            {soldOut && <div className="mt-3"><Alert kind="warning">This event is sold out.</Alert></div>}

            <Button
              className="w-full mt-4"
              disabled={!canBook || busy}
              loading={busy}
              onClick={startBooking}
            >
              {canBook ? (event.ticket_price > 0 ? `Book ${qty} ticket${qty > 1 ? 's' : ''} — ${formatPKR(event.ticket_price * qty)}` : `Book ${qty} free ticket${qty > 1 ? 's' : ''}`) : 'Unavailable'}
            </Button>
            <p className="mt-2 text-[11px] text-center text-surface-400">Booking deadline: {formatDateTime(event.booking_deadline)}</p>
          </Card>
        </div>
      </div>

      {bookingOpen && bookingId && (
        <Modal open onClose={() => setBookingOpen(false)} title="Complete your booking">
          <Checkout bookingId={bookingId} eventId={event.id} quantity={qty} amount={event.ticket_price * qty} sop={event.entry_sop} eventName={event.name} />
        </Modal>
      )}

      {freeConfirmed && (
        <Modal open onClose={() => setFreeConfirmed(false)} title="Booking confirmed">
          <div className="text-center py-4">
            <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-emerald-50 dark:bg-emerald-900/40 grid place-items-center text-emerald-500 text-2xl">✓</div>
            <h3 className="font-display font-bold text-lg text-navy-900 dark:text-white">You're going!</h3>
            <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
              {qty} ticket{qty > 1 ? 's' : ''} for {(event as EventRow).name} — this event is free, so no payment is needed.
            </p>
            <Button className="mt-6 w-full" onClick={() => navigate('/tickets')}>View my tickets</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Checkout({ bookingId, eventId, quantity, amount, sop, eventName }: { bookingId: string; eventId: string; quantity: number; amount: number; sop: string | null; eventName: string }) {
  const navigate = useNavigate();
  const [method, setMethod] = useState<'jazzcash' | 'easypaisa' | 'card'>('jazzcash');
  const [mobile, setMobile] = useState('');
  const [cardNo, setCardNo] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [otp, setOtp] = useState('');
  const [stage, setStage] = useState<'details' | 'otp' | 'processing' | 'success' | 'failed'>('details');
  const [err, setErr] = useState<string | null>(null);
  const [txnId, setTxnId] = useState('');
  const [emailStatus, setEmailStatus] = useState<'sending' | 'sent' | 'queued'>('sending');

  function initiate() {
    setErr(null);
    if (method === 'card') {
      if (cardNo.replace(/\s/g, '').length < 12) { setErr('Enter a valid card number.'); return; }
      const m = cardExpiry.match(/^(\d{2})\s*\/\s*(\d{2})$/);
      if (!m) { setErr('Enter the expiry as MM/YY.'); return; }
      const mm = Number(m[1]);
      const yy = 2000 + Number(m[2]);
      if (mm < 1 || mm > 12) { setErr('Expiry month must be between 01 and 12.'); return; }
      const expiryEnd = new Date(yy, mm, 1);
      if (expiryEnd <= new Date()) { setErr('This card has expired — check the expiry date.'); return; }
      if (!/^\d{3,4}$/.test(cardCvc)) { setErr('Enter the 3 or 4 digit CVC from the back of the card.'); return; }
    } else {
      const normalizedMobile = mobile.replace(/\D/g, '');
      if (normalizedMobile.length !== 11 || !normalizedMobile.startsWith('03')) {
        setErr('Enter a valid mobile number, e.g. 03001234567.');
        return;
      }
    }
    setStage('otp');
  }

  async function verify() {
    if (otp !== '1234') { setErr('Incorrect OTP. Sandbox hint: use 1234.'); return; }
    setErr(null);
    setStage('processing');
    // simulate gateway latency
    await new Promise((r) => setTimeout(r, 1600));
    const { data, error } = await supabase.rpc('confirm_payment', {
      p_booking_id: bookingId,
      p_txn_id: `sandbox-${Date.now()}`,
      p_method: method,
      p_amount: amount,
      p_gateway_ref: `SBX-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
    });
    if (error || !data || data.error) {
      setStage('failed');
      return;
    }
    setTxnId(data.transaction_id);
    if (data.email_queued) {
      const { error: emailError } = await supabase.functions.invoke('email-outbox', {
        body: { booking_id: bookingId },
      });
      setEmailStatus(emailError ? 'queued' : 'sent');
    } else {
      setEmailStatus('queued');
    }
    setStage('success');
  }

  if (stage === 'success') {
    return (
      <div className="text-center py-4">
        <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-emerald-50 dark:bg-emerald-900/40 grid place-items-center text-emerald-500 text-2xl">✓</div>
        <h3 className="font-display font-bold text-lg text-navy-900 dark:text-white">Booking confirmed</h3>
        <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">{quantity} ticket{quantity > 1 ? 's' : ''} · {formatPKR(amount)}</p>
        <p className="mt-3 text-xs text-surface-500 dark:text-surface-400">Transaction: <span className="font-mono">{txnId}</span></p>
        <div className="mt-4 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-900/20 px-3 py-2.5 text-left flex items-start gap-2">
          <MailCheck size={16} className="text-teal-600 dark:text-teal-300 mt-0.5 shrink-0" />
          <p className="text-xs text-teal-800 dark:text-teal-200">
            {emailStatus === 'sent'
              ? 'Your digital ticket with QR code has been emailed to your account email.'
              : emailStatus === 'queued'
              ? 'Your ticket is confirmed and safely available in My Tickets. Email delivery is queued.'
              : 'Preparing your digital ticket email…'}
          </p>
        </div>
        <Button className="mt-6 w-full" onClick={() => navigate('/tickets')}>View my tickets</Button>
      </div>
    );
  }

  if (stage === 'failed') {
    return (
      <div className="text-center py-4">
        <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-red-50 dark:bg-red-900/40 grid place-items-center text-red-500 text-2xl">✕</div>
        <h3 className="font-display font-bold text-lg text-navy-900 dark:text-white">Payment failed</h3>
        <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">The payment could not be processed. Your seats are still reserved for a short time — please try again.</p>
        <Button className="mt-6 w-full" onClick={() => { setStage('details'); setOtp(''); }}>Retry payment</Button>
      </div>
    );
  }

  if (stage === 'processing') {
    return (
      <div className="text-center py-10">
        <div className="mx-auto h-12 w-12 rounded-full border-4 border-teal-100 border-t-teal-500 animate-spin" />
        <p className="mt-4 text-sm text-surface-500 dark:text-surface-400">Processing payment securely…</p>
      </div>
    );
  }

  return (
    <div>
      <div className="rounded-xl bg-surface-100 dark:bg-navy-700 p-3 text-sm flex justify-between mb-4">
        <span className="text-surface-500 dark:text-surface-400">{quantity} × ticket</span>
        <span className="font-bold text-navy-900 dark:text-white">{formatPKR(amount)}</span>
      </div>

      {amount > 0 && (
        <div className="mb-4 rounded-xl border border-surface-200 dark:border-navy-600 p-3 text-[11px] text-surface-500 dark:text-surface-400 leading-relaxed">
          <span className="font-semibold text-navy-800 dark:text-surface-100">Refund eligibility:</span> cancel 24+ hours before start → 100% refund; within 24 hours → 50% penalty deducted; within 6 hours of start → cancellation closed, no refund.
        </div>
      )}
      {sop && (
        <div className="mb-4 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-900/20 p-3">
          <p className="text-xs font-semibold text-teal-700 dark:text-teal-300 flex items-center gap-1.5 mb-1"><ShieldCheck size={13} /> Entry SOP — {eventName}</p>
          <p className="text-[11px] text-teal-800 dark:text-teal-200 whitespace-pre-line leading-relaxed">{sop}</p>
          <p className="text-[11px] text-teal-700 dark:text-teal-300 mt-1.5">By paying you agree to follow this SOP. Violations can lead to your ticket being revoked without refund.</p>
        </div>
      )}

      {stage === 'details' && (
        <>
          <p className="text-xs font-semibold uppercase tracking-wide text-surface-500 dark:text-surface-400 mb-2">Payment method</p>
          <div className="grid grid-cols-3 gap-2 mb-4">
            {(['jazzcash', 'easypaisa', 'card'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMethod(m)}
                className={`rounded-xl border-2 px-2 py-3 text-xs font-semibold capitalize transition ${method === m ? 'border-teal-500 bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300' : 'border-surface-200 dark:border-navy-600 text-surface-500 hover:border-teal-300'}`}
              >
                {m === 'jazzcash' ? 'JazzCash' : m === 'easypaisa' ? 'Easypaisa' : 'Card'}
              </button>
            ))}
          </div>

          {method === 'card' ? (
            <div className="space-y-3">
              <label className="block">
                <span className="text-sm font-medium text-navy-800 dark:text-surface-100 block mb-1.5">Card number</span>
                <input
                  value={cardNo}
                  onChange={(e) => { setCardNo(e.target.value.replace(/[^\d]/g, '').replace(/(.{4})/g, '$1 ').trim().slice(0, 19)); setErr(null); }}
                  placeholder="4111 1111 1111 1111"
                  inputMode="numeric"
                  className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm dark:text-white focus:ring-2 focus:ring-teal-400"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-sm font-medium text-navy-800 dark:text-surface-100 block mb-1.5">Expiry</span>
                  <input
                    value={cardExpiry}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                      setCardExpiry(digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits);
                      setErr(null);
                    }}
                    placeholder="MM/YY"
                    inputMode="numeric"
                    className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm dark:text-white focus:ring-2 focus:ring-teal-400"
                  />
                </label>
                <label className="block">
                  <span className="text-sm font-medium text-navy-800 dark:text-surface-100 block mb-1.5">CVC</span>
                  <input
                    value={cardCvc}
                    onChange={(e) => { setCardCvc(e.target.value.replace(/\D/g, '').slice(0, 4)); setErr(null); }}
                    placeholder="123"
                    inputMode="numeric"
                    className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm dark:text-white focus:ring-2 focus:ring-teal-400"
                  />
                </label>
              </div>
              <p className="text-[11px] text-surface-400">Card details are processed by a tokenized sandbox gateway — UniPass never stores your card number, expiry or CVC.</p>
            </div>
          ) : (
            <label className="block">
              <span className="text-sm font-medium text-navy-800 dark:text-surface-100 block mb-1.5">{method === 'jazzcash' ? 'JazzCash' : 'Easypaisa'} mobile number</span>
              <input
                value={mobile}
                onChange={(e) => {
                  setMobile(e.target.value.replace(/\D/g, '').slice(0, 11));
                  setErr(null);
                }}
                placeholder="03001234567"
                inputMode="numeric"
                className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm dark:text-white focus:ring-2 focus:ring-teal-400"
              />
            </label>
          )}
          {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
          <Button className="w-full mt-4" onClick={initiate}>Initiate payment</Button>
        </>
      )}

      {stage === 'otp' && (
        <>
          <p className="text-sm text-surface-500 dark:text-surface-400 mb-3">
            {method === 'card' ? 'Enter the OTP sent by your bank.' : `Enter the OTP sent to ${mobile}.`} <span className="text-teal-600 dark:text-teal-400 font-semibold">Sandbox OTP: 1234</span>
          </p>
          <input
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="1 2 3 4"
            inputMode="numeric"
            className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-3 text-center text-2xl font-bold tracking-[0.5em] dark:text-white focus:ring-2 focus:ring-teal-400"
          />
          {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
          <Button className="w-full mt-4" onClick={() => { setOtp(''); verify(); }}>Verify & pay {formatPKR(amount)}</Button>
        </>
      )}
    </div>
  );
}
