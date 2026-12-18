import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import {
  LayoutDashboard, Ticket, Users, Banknote, Clock, PlusCircle, Pencil, QrCode, Download,
  Gift, BarChart3, MessageSquare, CalendarDays, Search, Ban, ShieldOff, ScanLine,
} from 'lucide-react';
import { Card, Badge, Button, Spinner, EmptyState, Modal, Input, Select, StatCard, PageHeader, Alert, formatPKR, formatDateTime } from '@/components/ui';
import SalesInsights from '@/components/SalesInsights';
import type { EventRow, Category, Booking, ComplimentaryTicket, FeedbackRow, StudentReport, Ticket as TicketT } from '@/lib/types';

export default function OrganizerDashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [comps, setComps] = useState<ComplimentaryTicket[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [showEditor, setShowEditor] = useState(false);
  const [showComps, setShowComps] = useState(false);
  const [unauthorized, setUnauthorized] = useState(false);
  const [bookingSearch, setBookingSearch] = useState('');
  const [revoking, setRevoking] = useState<{ ticketId: string; student: string } | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [suspending, setSuspending] = useState<{ id: string; name: string } | null>(null);
  const [scans, setScans] = useState<{ id: string; gate_label: string | null; created_at: string; scanned_by_name: string | null; ticket_code: string | null; attendee: string | null }[]>([]);
  const [reports, setReports] = useState<StudentReport[]>([]);

  useEffect(() => {
    if (!profile) return;
    if (profile.role !== 'organizer' || profile.status !== 'active') { setUnauthorized(true); setLoading(false); return; }
    (async () => {
      const [ev, cats] = await Promise.all([
        supabase.from('events').select('*, universities(name), event_categories(name)').eq('organizer_id', profile.id).order('starts_at', { ascending: false }),
        supabase.from('event_categories').select('*').order('name'),
      ]);
      const evList = ((ev.data as EventRow[]) ?? []);
      setEvents(evList);
      setCategories((cats.data as Category[]) ?? []);
      if (evList.length && !selected) setSelected(evList[0].id);
      setLoading(false);
    })();
  }, [profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selected) return;
    (async () => {
      const [b, c, f] = await Promise.all([
        supabase.from('bookings').select('*, profiles(id, full_name, student_id, gender), events(name), tickets(*)').eq('event_id', selected).order('created_at', { ascending: false }),
        supabase.from('complimentary_tickets').select('*, tickets(qr_token, ticket_code, status)').eq('event_id', selected).order('created_at', { ascending: false }),
        supabase.from('feedback').select('*').eq('event_id', selected),
      ]);
      setBookings((b.data as unknown as Booking[]) ?? []);
      setComps((c.data as ComplimentaryTicket[]) ?? []);
      setFeedback((f.data as FeedbackRow[]) ?? []);
      const [sc, reps] = await Promise.all([
        supabase.from('attendance_scans').select('id, gate_label, created_at, ticket_id, scanned_by, tickets(ticket_code), profiles!attendance_scans_scanned_by_fkey(full_name)').eq('event_id', selected).order('created_at', { ascending: false }).limit(200),
        supabase.from('student_reports').select('*, profiles(full_name), events(name)').eq('event_id', selected).order('created_at', { ascending: false }).limit(100),
      ]);
      const scRows = (sc.data as unknown as Record<string, unknown>[]) ?? [];
      setScans(scRows.map((s) => ({
        id: s.id as string,
        gate_label: (s.gate_label as string | null) ?? null,
        created_at: s.created_at as string,
        scanned_by_name: ((s.profiles as Record<string, string> | null)?.full_name) ?? null,
        ticket_code: ((s.tickets as Record<string, string> | null)?.ticket_code) ?? null,
        attendee: null,
      })));
      setReports((reps.data as unknown as StudentReport[]) ?? []);
    })();
  }, [selected, showComps]);

  const ev = events.find((e) => e.id === selected);

  const stats = useMemo(() => {
    const paidTickets = bookings.flatMap((b) => (b.tickets as unknown as TicketT[]) ?? []).filter((t) => !t.is_complimentary);
    const activePaidTickets = paidTickets.filter((t) => t.status === 'valid' || t.status === 'used');
    const scannedPaidTickets = activePaidTickets.filter((t) => t.status === 'used');
    const activeComplimentary = comps.filter((c) => c.tickets?.status === 'valid' || c.tickets?.status === 'used');
    const scannedComplimentary = activeComplimentary.filter((c) => c.tickets?.status === 'used');
    const revenue = bookings.filter((b) => b.status === 'confirmed' || b.status === 'checked_in').reduce((s, b) => s + Number(b.total_amount), 0);
    return {
      totalTickets: activePaidTickets.length,
      comps: activeComplimentary.length,
      bookedSeats: activePaidTickets.length + activeComplimentary.length,
      revenue,
      validBooked: activePaidTickets.length + activeComplimentary.length,
      scanned: scannedPaidTickets.length + scannedComplimentary.length,
    };
  }, [bookings, comps]);

  const genderSplit = useMemo(() => {
    let male = 0, female = 0, unspecified = 0;
    for (const b of bookings) {
      const g = (b.profiles as unknown as { gender?: 'male' | 'female' | null } | null)?.gender ?? null;
      const n = ((b.tickets as unknown as TicketT[]) ?? []).filter((t) => t.status === 'valid' || t.status === 'used').length;
      if (n === 0) continue;
      if (g === 'male') male += n;
      else if (g === 'female') female += n;
      else unspecified += n;
    }
    const total = male + female + unspecified;
    const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);
    return { male, female, unspecified, total, malePct: pct(male), femalePct: pct(female) };
  }, [bookings]);

  if (loading) return <Spinner label="Loading dashboard…" />;
  if (unauthorized) {
    return (
      <div className="max-w-lg mx-auto py-10">
        <Card className="p-8 text-center">
          <h1 className="font-display text-xl font-bold text-navy-900 dark:text-white">Organizer access required</h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-2">
            Your organizer account must be approved by a UniPass administrator before you can manage events.
          </p>
          <Link to="/verification-pending" className="mt-4 inline-block"><Button variant="secondary">Check status</Button></Link>
        </Card>
      </div>
    );
  }

  const attendancePct = stats.validBooked > 0 ? Math.round((stats.scanned / stats.validBooked) * 100) : 0;

  const fbAvg = (k: 'vibe_rating' | 'ambience_rating' | 'overall_rating') =>
    feedback.length ? (feedback.reduce((s, f) => s + f[k], 0) / feedback.length).toFixed(1) : '—';

  function exportCsv() {
    if (!ev) return;
    const rows = [
      ['Booking Code', 'Student', 'Student ID', 'Quantity', 'Amount (PKR)', 'Status', 'Booked At'],
      ...bookings.map((b) => [
        b.booking_code,
        ((b.profiles as unknown as { full_name: string })?.full_name) ?? '',
        ((b.profiles as unknown as { student_id: string })?.student_id) ?? '',
        String(b.quantity),
        String(b.total_amount),
        b.status,
        new Date(b.created_at).toISOString(),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ev.name.replace(/\s+/g, '-')}-bookings.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (events.length === 0) {
    return (
      <div>
        <PageHeader title="Organizer Dashboard" subtitle="Create your first event to get started" action={<Button onClick={() => setShowEditor(true)}><PlusCircle size={16} /> New event</Button>} />
        <EmptyState icon={<CalendarDays size={40} />} title="No events yet" subtitle="Create an event, publish it, and start receiving bookings." action={<Button onClick={() => setShowEditor(true)}><PlusCircle size={16} /> Create event</Button>} />
        {showEditor && <EventEditor open onClose={() => setShowEditor(false)} categories={categories} organizerId={profile!.id} universityId={profile!.university_id!} onSaved={() => window.location.reload()} />}
      </div>
    );
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Organizer Dashboard"
        subtitle="Event performance, ticketing and attendance"
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={exportCsv}><Download size={15} /> Export CSV</Button>
            <Button onClick={() => navigate('/organizer/scanner')}><QrCode size={15} /> Scan</Button>
            <Button onClick={() => setShowEditor(true)}><PlusCircle size={15} /> New event</Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-5">
        <select value={selected} onChange={(e) => setSelected(e.target.value)} className="rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3 py-2 text-sm font-semibold dark:text-white max-w-xs">
          {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        {ev && <Badge tone={ev.status === 'published' ? 'success' : ev.status === 'completed' ? 'info' : 'warning'}>{ev.status}</Badge>}
        {ev && <Button variant="ghost" onClick={() => setShowEditor(true)}><Pencil size={14} /> Edit</Button>}
        {ev && <Button variant="ghost" onClick={() => navigate(`/events/${ev.id}`)}>View public page</Button>}
      </div>

      {/* stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <StatCard icon={<Ticket size={18} />} label="Paid tickets sold" value={stats.totalTickets} tone="teal" />
        <StatCard icon={<Gift size={18} />} label="Complimentary issued" value={stats.comps} tone="accent" />
        <StatCard icon={<Banknote size={18} />} label="Revenue" value={formatPKR(stats.revenue)} tone="emerald" />
        <StatCard icon={<Users size={18} />} label="Attendance" value={`${attendancePct}%`} tone="navy" />
      </div>

      {/* sales insights */}
      <SalesInsights bookings={bookings} capacity={ev?.total_capacity ?? 0} />

      {/* capacity + attendance */}
      {ev && (
        <div className="grid lg:grid-cols-2 gap-4 mb-6">
          <Card className="p-5">
            <h3 className="font-semibold text-navy-900 dark:text-white mb-3 flex items-center gap-2"><Users size={16} className="text-teal-500" />Capacity & attendance</h3>
            <div className="space-y-3 text-sm">
              <Row label="Total capacity" value={String(ev.total_capacity)} />
              <Row label="Seats booked (paid + comp)" value={String(stats.bookedSeats)} />
              <Row label="Paid tickets" value={String(stats.totalTickets)} />
              <Row label="Complimentary tickets" value={String(stats.comps)} />
              <Row label="Successfully scanned" value={String(stats.scanned)} />
              <Row label="No-shows (not yet scanned)" value={String(Math.max(0, stats.validBooked - stats.scanned))} />
              <div>
                <div className="flex justify-between mb-1"><span>Attendance</span><span className="font-bold">{attendancePct}%</span></div>
                <div className="h-2 rounded-full bg-surface-200 dark:bg-navy-600 overflow-hidden">
                  <div className="h-full bg-teal-500 transition-all duration-500" style={{ width: `${attendancePct}%` }} />
                </div>
              </div>
              <div className="pt-2 border-t border-surface-200 dark:border-navy-600">
                <p className="text-xs font-semibold text-surface-500 dark:text-surface-400 mb-2">Gender split (tickets booked) — plan secure arrangements</p>
                {genderSplit.total === 0 ? (
                  <p className="text-xs text-surface-400">No active tickets yet.</p>
                ) : (
                  <>
                    <div className="h-2.5 rounded-full overflow-hidden flex mb-2">
                      <div className="bg-teal-500 transition-all duration-500" style={{ width: `${genderSplit.malePct}%` }} title={`${genderSplit.male} male tickets`} />
                      <div className="bg-rose-400 transition-all duration-500" style={{ width: `${genderSplit.femalePct}%` }} title={`${genderSplit.female} female tickets`} />
                      <div className="bg-surface-300 dark:bg-navy-500 transition-all duration-500" style={{ width: `${100 - genderSplit.malePct - genderSplit.femalePct}%` }} title={`${genderSplit.unspecified} unspecified`} />
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-teal-500 inline-block" />Male <b className="text-navy-900 dark:text-white">{genderSplit.male}</b></span>
                      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-400 inline-block" />Female <b className="text-navy-900 dark:text-white">{genderSplit.female}</b></span>
                      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-surface-300 dark:bg-navy-500 inline-block" />Not set <b className="text-navy-900 dark:text-white">{genderSplit.unspecified}</b></span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-semibold text-navy-900 dark:text-white mb-3 flex items-center gap-2"><BarChart3 size={16} className="text-teal-500" />Feedback analytics</h3>
            {feedback.length === 0 ? (
              <p className="text-sm text-surface-500 dark:text-surface-400 flex items-center gap-2"><MessageSquare size={15} /> No feedback yet. Attendees are notified after events they attended.</p>
            ) : (
              <div className="space-y-3 text-sm">
                <Row label="Responses" value={String(feedback.length)} />
                <RatingRow label="Event vibe" value={fbAvg('vibe_rating')} />
                <RatingRow label="Ambience" value={fbAvg('ambience_rating')} />
                <RatingRow label="Overall experience" value={fbAvg('overall_rating')} />
                {feedback.filter((f) => f.suggestion).length > 0 && (
                  <div className="pt-2">
                    <p className="text-xs font-semibold text-surface-500 dark:text-surface-400 mb-1.5">Suggestions</p>
                    <ul className="space-y-1.5 max-h-32 overflow-y-auto">
                      {feedback.filter((f) => f.suggestion).map((f) => (
                        <li key={f.id} className="text-xs bg-surface-100 dark:bg-navy-700 rounded-lg px-3 py-2 text-navy-700 dark:text-surface-300">"{f.suggestion}"</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* bookings */}
      <Card className="p-5 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h3 className="font-semibold text-navy-900 dark:text-white flex items-center gap-2"><Ticket size={16} className="text-teal-500" />Bookings</h3>
          <div className="flex flex-wrap gap-2">
            <div className="relative w-full sm:w-56">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400" />
              <input
                value={bookingSearch}
                onChange={(e) => setBookingSearch(e.target.value)}
                placeholder="Search student, ID, code…"
                className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 pl-9 pr-3 py-2 text-sm text-navy-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-400"
              />
            </div>
            <Button variant="secondary" onClick={() => setShowComps(true)}><Gift size={15} /> Issue complimentary</Button>
          </div>
        </div>
        {bookings.length === 0 ? (
          <p className="text-sm text-surface-500 dark:text-surface-400">No bookings yet for this event.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-surface-500 dark:text-surface-400 border-b border-surface-200 dark:border-navy-600">
                  <th className="pb-2 pr-4">Code</th><th className="pb-2 pr-4">Student</th><th className="pb-2 pr-4">Booked at</th><th className="pb-2 pr-4">Qty</th><th className="pb-2 pr-4">Amount</th><th className="pb-2 pr-4">Status</th><th className="pb-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {bookings.filter((b) => {
                  const q = bookingSearch.trim().toLowerCase();
                  if (!q) return true;
                  const p = b.profiles as unknown as { full_name: string; student_id: string } | null;
                  return [b.booking_code, p?.full_name, p?.student_id].some((v) => (v ?? '').toLowerCase().includes(q));
                }).map((b) => {
                  const p = b.profiles as unknown as { id: string; full_name: string; student_id: string } | null;
                  const paid = (b.tickets as unknown as TicketT[] | null)?.find((t) => !t.is_complimentary);
                  return (
                    <tr key={b.id} className="border-b border-surface-100 dark:border-navy-700 last:border-0">
                      <td className="py-2.5 pr-4 font-mono text-xs">{b.booking_code}</td>
                      <td className="py-2.5 pr-4">{p?.full_name ?? '—'}</td>
                      <td className="py-2.5 pr-4 text-xs text-surface-500 dark:text-surface-400">{formatDateTime(b.created_at)}</td>
                      <td className="py-2.5 pr-4">{b.quantity}</td>
                      <td className="py-2.5 pr-4">{formatPKR(b.total_amount)}</td>
                      <td className="py-2.5 pr-4"><Badge tone={b.status === 'confirmed' ? 'success' : b.status === 'cancelled' || b.status === 'refunded' ? 'error' : 'warning'}>{b.status.replace('_', ' ')}</Badge></td>
                      <td className="py-2.5">
                        <div className="flex gap-1.5">
                          {paid && (paid.status === 'valid' || paid.status === 'used') && (
                            <Button variant="secondary" className="!py-1.5 !px-2.5 text-xs text-amber-600" onClick={() => setRevoking({ ticketId: paid.id, student: p?.full_name ?? 'this student' })}><ShieldOff size={13} /> Revoke</Button>
                          )}
                          {b.status === 'confirmed' && p?.id && (
                            <Button variant="secondary" className="!py-1.5 !px-2.5 text-xs text-amber-600" onClick={() => setSuspending({ id: p.id, name: p.full_name ?? 'student' })}><Ban size={13} /> Suspend</Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* scan log */}
      <Card className="p-5 mb-6">
        <h3 className="font-semibold text-navy-900 dark:text-white mb-3 flex items-center gap-2"><ScanLine size={16} className="text-teal-500" />Recent gate scans</h3>
        {scans.length === 0 ? (
          <p className="text-sm text-surface-500 dark:text-surface-400">No scans yet for this event.</p>
        ) : (
          <ul className="space-y-2 max-h-64 overflow-y-auto">
            {scans.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 text-sm bg-surface-100 dark:bg-navy-700 rounded-xl px-4 py-2.5">
                <span className="font-mono text-xs text-surface-500 dark:text-surface-400">{s.ticket_code ?? '—'}</span>
                <span className="font-semibold text-navy-900 dark:text-white">{s.gate_label ? `Scanned at ${s.gate_label}` : 'Scanned'}</span>
                <span className="text-xs text-surface-500 dark:text-surface-400">by {s.scanned_by_name ?? 'staff'} · {formatDateTime(s.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* reports for their events */}
      {reports.length > 0 && (
        <Card className="p-5 mb-6">
          <h3 className="font-semibold text-navy-900 dark:text-white mb-3 flex items-center gap-2"><MessageSquare size={16} className="text-teal-500" />Student reports for this event</h3>
          <ul className="space-y-3">
            {reports.map((r) => (
              <li key={r.id} className="rounded-xl bg-surface-100 dark:bg-navy-700 px-4 py-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge tone={r.kind === 'complaint' ? 'error' : 'info'}>{r.kind}</Badge>
                  <p className="text-xs text-surface-500 dark:text-surface-400">{r.profiles?.full_name ?? 'Student'} · {formatDateTime(r.created_at)}</p>
                </div>
                <p className="text-sm text-navy-900 dark:text-white mt-1.5">{r.body}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* comps list */}
      {comps.length > 0 && (
        <Card className="p-5 mb-6">
          <h3 className="font-semibold text-navy-900 dark:text-white mb-3 flex items-center gap-2"><Gift size={16} className="text-accent-500" />Complimentary tickets</h3>
          <ul className="space-y-2">
            {comps.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 text-sm bg-surface-100 dark:bg-navy-700 rounded-xl px-4 py-2.5">
                <div>
                  <p className="font-semibold text-navy-900 dark:text-white">{c.guest_name}</p>
                  <p className="text-xs text-surface-500 dark:text-surface-400 capitalize">{c.reason.replace('_', ' ')} · {formatDateTime(c.created_at)}</p>
                </div>
                <Badge tone="info">{c.tickets?.ticket_code ?? '—'}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {showEditor && ev && (
        <EventEditor open onClose={() => setShowEditor(false)} categories={categories} organizerId={profile!.id} universityId={ev.university_id} existing={ev} onSaved={() => window.location.reload()} />
      )}
      {showEditor && !ev && (
        <EventEditor open onClose={() => setShowEditor(false)} categories={categories} organizerId={profile!.id} universityId={profile!.university_id!} onSaved={() => window.location.reload()} />
      )}
      {showComps && ev && (
        <CompIssuer open event={ev} onClose={() => setShowComps(false)} onIssued={() => { setShowComps(false); setSelected(''); setSelected(ev.id); }} />
      )}
      {revoking && (
        <Modal open onClose={() => setRevoking(null)} title="Revoke ticket — no refund">
          <div className="space-y-4">
            <Alert kind="warning">
              <span className="font-semibold">{revoking.student}&apos;s ticket will be revoked.</span> Revocation is for SOP violations only, the student is notified, and <span className="font-semibold">no refund is issued</span>.
            </Alert>
            <Input label="Reason (notified to the student)" value={revokeReason} onChange={setRevokeReason} placeholder="e.g. Attempted entry with someone else's ID" />
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setRevoking(null)}>Cancel</Button>
              <Button variant="danger" className="flex-1" onClick={async () => {
                const e = await supabase.rpc('revoke_ticket', { p_ticket_id: revoking.ticketId, p_reason: revokeReason.trim() || 'SOP violation' });
                if (e.error) { alert('Could not revoke the ticket. Please try again.'); return; }
                setRevoking(null); setRevokeReason(''); setSelected('');
                setSelected(ev?.id ?? '');
              }}><ShieldOff size={15} /> Revoke ticket</Button>
            </div>
          </div>
        </Modal>
      )}
      {suspending && (
        <SuspendStudentModal
          studentId={suspending.id}
          studentName={suspending.name}
          onClose={() => setSuspending(null)}
        />
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-surface-500 dark:text-surface-400">{label}</span>
      <span className="font-semibold text-navy-900 dark:text-white">{value}</span>
    </div>
  );
}

function RatingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 items-center">
      <span className="text-surface-500 dark:text-surface-400">{label}</span>
      <span className="font-bold text-amber-500">{value} / 5</span>
    </div>
  );
}

function EventEditor({ open, onClose, categories, organizerId, universityId, existing, onSaved }: {
  open: boolean; onClose: () => void; categories: Category[]; organizerId: string; universityId: string;
  existing?: EventRow; onSaved: () => void;
}) {
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [venue, setVenue] = useState(existing?.venue ?? '');
  const [coverUrl, setCoverUrl] = useState(existing?.cover_url ?? '');
  const [categoryId, setCategoryId] = useState(existing?.category_id ?? '');
  const [eventType, setEventType] = useState(existing?.event_type ?? 'university_hosted');
  const [price, setPrice] = useState(existing ? String(existing.ticket_price) : '0');
  const [capacity, setCapacity] = useState(existing ? String(existing.total_capacity) : '100');
  const [startsAt, setStartsAt] = useState(existing ? existing.starts_at.slice(0, 16) : '');
  const [endsAt, setEndsAt] = useState(existing ? existing.ends_at.slice(0, 16) : '');
  const [deadline, setDeadline] = useState(existing ? existing.booking_deadline.slice(0, 16) : '');
  const [cutoff, setCutoff] = useState(existing ? existing.cancellation_cutoff.slice(0, 16) : '');
  const [sop, setSop] = useState(existing?.entry_sop ?? '');
  const [genderRestriction, setGenderRestriction] = useState<'all' | 'female'>(existing?.gender_restriction ?? 'all');
  const [publish, setPublish] = useState(existing ? existing.status === 'published' : true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setErr(null);
    if (!name || !venue || !startsAt || !endsAt || !deadline || !cutoff) { setErr('Fill in all required fields.'); return; }
    if (new Date(deadline) > new Date(startsAt) || new Date(cutoff) > new Date(startsAt)) { setErr('Booking deadline and cancellation cutoff must be before the event start.'); return; }
    setBusy(true);
    const payload = {
      name, description: description || null, venue, cover_url: coverUrl || null,
      category_id: categoryId || null, event_type: eventType,
      ticket_price: Number(price) || 0, total_capacity: Number(capacity),
      starts_at: new Date(startsAt).toISOString(), ends_at: new Date(endsAt).toISOString(),
      booking_deadline: new Date(deadline).toISOString(), cancellation_cutoff: new Date(cutoff).toISOString(),
      entry_sop: sop || null, gender_restriction: genderRestriction, status: (publish ? 'published' : 'draft') as 'published' | 'draft',
      organizer_id: organizerId, university_id: universityId,
    };
    const { error } = existing
      ? await supabase.from('events').update(payload).eq('id', existing.id)
      : await supabase.from('events').insert(payload);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onSaved();
  }

  return (
    <Modal open={open} onClose={onClose} title={existing ? 'Edit event' : 'Create event'}>
      <div className="space-y-4">
        <Input label="Event name" value={name} onChange={setName} required />
        <label className="block">
          <span className="text-sm font-medium text-navy-800 dark:text-surface-100 block mb-1.5">Description</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm dark:text-white focus:ring-2 focus:ring-teal-400" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Venue" value={venue} onChange={setVenue} required />
          <Input label="Cover image URL" value={coverUrl} onChange={setCoverUrl} placeholder="https://…" hint="Optional" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Select label="Category" value={categoryId} onChange={setCategoryId} options={[{ value: '', label: 'None' }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
          <Select label="Event type" value={eventType} onChange={(v) => setEventType(v as typeof eventType)} options={[
            { value: 'university_hosted', label: 'University hosted' }, { value: 'society', label: 'Society' },
            { value: 'sponsored', label: 'Sponsored' }, { value: 'external', label: 'External' },
          ]} />
          <Select label="Gender restriction" value={genderRestriction} onChange={(v) => setGenderRestriction(v as 'all' | 'female')} options={[
            { value: 'all', label: 'Open to everyone' },
            { value: 'female', label: 'Females only' },
          ]} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Ticket price (PKR)" value={price} onChange={setPrice} type="number" hint="0 = free" />
          <Input label="Capacity" value={capacity} onChange={setCapacity} type="number" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Starts at" value={startsAt} onChange={setStartsAt} type="datetime-local" required />
          <Input label="Ends at" value={endsAt} onChange={setEndsAt} type="datetime-local" required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Booking deadline" value={deadline} onChange={setDeadline} type="datetime-local" required />
          <Input label="Cancellation cutoff" value={cutoff} onChange={setCutoff} type="datetime-local" required />
        </div>
        <label className="block">
          <span className="text-sm font-medium text-navy-800 dark:text-surface-100 block mb-1.5">Entry SOP / instructions</span>
          <textarea value={sop} onChange={(e) => setSop(e.target.value)} rows={2} className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm dark:text-white focus:ring-2 focus:ring-teal-400" />
        </label>
        <label className="flex items-center gap-2 text-sm text-navy-800 dark:text-surface-100">
          <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="h-4 w-4 rounded accent-teal-500" />
          Publish immediately (unchecked saves as draft)
        </label>
        {err && <Alert kind="error">{err}</Alert>}
        <div className="flex gap-3 pt-1">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button className="flex-1" loading={busy} disabled={busy} onClick={save}>{existing ? 'Save changes' : 'Create event'}</Button>
        </div>
      </div>
    </Modal>
  );
}

function SuspendStudentModal({ studentId, studentName, onClose }: { studentId: string; studentName: string; onClose: () => void }) {
  const [hours, setHours] = useState('24');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function suspend() {
    setErr(null);
    const h = parseInt(hours, 10);
    if (!Number.isFinite(h) || h < 1) { setErr('Enter a duration of at least 1 hour.'); return; }
    if (!reason.trim()) { setErr('A reason is required — the student is notified of it.'); return; }
    setBusy(true);
    const { error } = await supabase.rpc('suspend_student', { p_profile_id: studentId, p_hours: h, p_reason: reason.trim() });
    setBusy(false);
    if (error) { setErr('Could not suspend the account. Try again.'); return; }
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={`Suspend ${studentName}`}>
      <div className="space-y-4">
        <Input label="Duration (hours)" value={hours} onChange={setHours} required placeholder="e.g. 24" hint="The student cannot book tickets until it expires." />
        <Input label="Reason" value={reason} onChange={setReason} required placeholder="e.g. SOP violation at gate" />
        {err && <Alert kind="error">{err}</Alert>}
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button variant="danger" className="flex-1" loading={busy} disabled={busy} onClick={suspend}><Ban size={15} /> Suspend</Button>
        </div>
      </div>
    </Modal>
  );
}

function CompIssuer({ open, event, onClose, onIssued }: { open: boolean; event: EventRow; onClose: () => void; onIssued: () => void }) {
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestSid, setGuestSid] = useState('');
  const [reason, setReason] = useState<'faculty' | 'vip' | 'sponsor' | 'special_invitation'>('faculty');
  const [qty, setQty] = useState(1);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function issue() {
    setErr(null);
    if (!guestName.trim()) { setErr('Guest name is required.'); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc('issue_complimentary', {
      p_event_id: event.id, p_guest_name: guestName.trim(), p_reason: reason,
      p_guest_phone: guestPhone.trim() || null, p_guest_student_id: guestSid.trim() || null, p_quantity: qty,
    });
    setBusy(false);
    if (error || !data || data.error) { setErr(data?.error === 'sold_out' ? 'Not enough capacity remaining.' : 'Could not issue. Try again.'); return; }
    onIssued();
  }

  return (
    <Modal open={open} onClose={onClose} title="Issue complimentary tickets">
      <div className="space-y-4">
        <p className="text-sm text-surface-500 dark:text-surface-400">{event.name} — {Math.max(0, event.total_capacity - event.booked_seats)} seats free</p>
        <Input label="Guest name" value={guestName} onChange={setGuestName} required />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Phone (optional)" value={guestPhone} onChange={setGuestPhone} />
          <Input label="Student ID (optional)" value={guestSid} onChange={setGuestSid} />
        </div>
        <Select label="Reason" value={reason} onChange={(v) => setReason(v as typeof reason)} options={[
          { value: 'faculty', label: 'Faculty' }, { value: 'vip', label: 'VIP' },
          { value: 'sponsor', label: 'Sponsor' }, { value: 'special_invitation', label: 'Special invitation' },
        ]} />
        <Input label="Quantity" value={String(qty)} onChange={(v) => setQty(Math.max(1, Math.min(20, Number(v) || 1)))} type="number" />
        {err && <Alert kind="error">{err}</Alert>}
        <Button className="w-full" loading={busy} disabled={busy} onClick={issue}>Issue {qty} ticket{qty > 1 ? 's' : ''}</Button>
      </div>
    </Modal>
  );
}
