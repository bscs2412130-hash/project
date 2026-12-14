import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { BrowserMultiFormatReader } from '@zxing/library';
import { QrCode, WifiOff, CloudUpload, CheckCircle2, XCircle, ShieldAlert } from 'lucide-react';
import { Card, Badge, Button, Select, Alert, Input } from '@/components/ui';
import type { EventRow } from '@/lib/types';

type ScanResult = {
  ok: boolean;
  reason?: string;
  ticket_code?: string;
  seat?: number;
  is_complimentary?: boolean;
  student_name?: string;
  student_photo?: string;
  student_code?: string;
  student_gender?: string;
  university?: string;
  event_starts_at?: string;
  student_photo_path?: string | null;
  offline?: boolean;
};

const OFFLINE_KEY = 'unipass_offline_cache';
const QUEUE_KEY = 'unipass_offline_queue';

interface CachedTicket { qr_token: string; ticket_status: string; booking_status: string; attendee_photo: string | null; attendee_name: string | null; attendee_sid: string | null; scanned: boolean }

export default function GateScanner() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [eventId, setEventId] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [pendingSync, setPendingSync] = useState(0);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [gateLabel, setGateLabel] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const codeReader = useRef<BrowserMultiFormatReader | null>(null);
  const lastToken = useRef('');
  const busy = useRef(false);

  useEffect(() => {
    supabase.from('events').select('*, universities(name)').in('status', ['published', 'completed']).gte('ends_at', new Date(Date.now() - 864e5).toISOString())
      .then(({ data }) => setEvents((data as EventRow[]) ?? []));
    setPendingSync(readQueue().length);
    const on = () => { setOnline(true); syncQueue(); };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  function readQueue(): { event_id: string; qr_token: string; scanned_at: string }[] {
    try { return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]'); } catch { return []; }
  }
  function writeQueue(q: { event_id: string; qr_token: string; scanned_at: string }[]) {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
    setPendingSync(q.length);
  }

  async function cacheTickets() {
    if (!eventId) return;
    const { data: tickets } = await supabase
      .from('tickets')
      .select('qr_token, status, booking_id, attendee_id')
      .eq('event_id', eventId);
    const bookingIds = [...new Set((tickets ?? []).map((t: Record<string, unknown>) => t.booking_id as string))];
    const { data: bookings } = await supabase.from('bookings').select('id, status, student_id').in('id', bookingIds);
    const profileIds = [...new Set((bookings ?? []).map((b: Record<string, unknown>) => b.student_id as string))];
    const { data: profiles } = await supabase.from('profiles').select('id, full_name, student_id, avatar_url').in('id', profileIds);
    const { data: scans } = await supabase.from('attendance_scans').select('ticket_id').eq('event_id', eventId);

    const bMap = new Map((bookings ?? []).map((b: Record<string, unknown>) => [b.id, b]));
    const pMap = new Map((profiles ?? []).map((p: Record<string, unknown>) => [p.id, p]));
    const scannedIds = new Set((scans ?? []).map((s: Record<string, unknown>) => s.ticket_id));

    const cache: CachedTicket[] = (tickets ?? []).map((t: Record<string, unknown>) => {
      const b = bMap.get(t.booking_id) ?? {};
      const p = pMap.get(b.student_id) ?? {};
      return {
        qr_token: t.qr_token as string,
        ticket_status: t.status as string,
        booking_status: (b.status as string) ?? 'unknown',
        attendee_photo: (p.avatar_url as string) ?? null,
        attendee_name: (p.full_name as string) ?? null,
        attendee_sid: (p.student_id as string) ?? null,
        scanned: scannedIds.has(t.id as string),
      };
    });
    localStorage.setItem(`${OFFLINE_KEY}:${eventId}`, JSON.stringify(cache));
    setErr(null);
  }

  async function syncQueue() {
    const q = readQueue();
    if (q.length === 0) return;
    const remaining: typeof q = [];
    for (const item of q) {
      const { error } = await supabase.rpc('record_offline_scan', {
        p_event_id: item.event_id, p_qr_token: item.qr_token, p_scanned_at: item.scanned_at, p_scanned_by: (await supabase.auth.getUser()).data.user?.id,
      });
      if (error) remaining.push(item);
    }
    writeQueue(remaining);
  }

  useEffect(() => {
    let active = true;
    (async () => {
      if (result?.student_photo_path) {
        const { data } = await supabase.storage.from('student-docs').createSignedUrl(result.student_photo_path, 300);
        if (active) setPhotoUrl(data?.signedUrl ?? null);
      } else if (active) setPhotoUrl(null);
    })();
    return () => { active = false; };
  }, [result?.student_photo_path]);

  async function handleToken(rawToken: string) {
    if (busy.current) return;
    const token = rawToken.replace('unipass://ticket/', '').trim();
    if (!token || !eventId || token === lastToken.current) return;
    lastToken.current = token;
    busy.current = true;

    try {
      if (!navigator.onLine) {
        const cache: CachedTicket[] = JSON.parse(localStorage.getItem(`${OFFLINE_KEY}:${eventId}`) ?? '[]');
        const t = cache.find((c) => c.qr_token === token);
        if (!t) {
          setResult({ ok: false, reason: 'ticket_not_found', offline: true });
        } else if (t.scanned || t.ticket_status === 'used') {
          setResult({ ok: false, reason: 'duplicate_scan', offline: true, student_name: t.attendee_name ?? undefined, student_photo: t.attendee_photo ?? undefined, student_code: t.attendee_sid ?? undefined });
        } else if (t.ticket_status === 'cancelled' || t.booking_status === 'cancelled') {
          setResult({ ok: false, reason: 'ticket_cancelled', offline: true });
        } else if (t.ticket_status === 'refunded' || t.booking_status === 'refunded') {
          setResult({ ok: false, reason: 'ticket_refunded', offline: true });
        } else {
          setResult({ ok: true, offline: true, ticket_code: 'OFFLINE', student_name: t.attendee_name ?? undefined, student_photo: t.attendee_photo ?? undefined, student_code: t.attendee_sid ?? undefined });
          const q = readQueue();
          q.push({ event_id: eventId, qr_token: token, scanned_at: new Date().toISOString() });
          writeQueue(q);
        }
        busy.current = false;
        return;
      }

      const { data, error } = await supabase.rpc('scan_ticket', { p_event_id: eventId, p_qr_token: token, p_scanned_by: (await supabase.auth.getUser()).data.user?.id, p_gate_label: gateLabel.trim() || null });
      if (error) { setErr(error.message); busy.current = false; return; }
      setResult({ ...data, offline: false });
    } finally {
      setTimeout(() => { lastToken.current = ''; }, 1200);
      setTimeout(() => { busy.current = false; }, 600);
    }
  }

  function startCamera() {
    setResult(null);
    setScanning(true);
    if (!codeReader.current) codeReader.current = new BrowserMultiFormatReader();
    codeReader.current.decodeFromVideoDevice(null, 'scanner-video', (text) => {
      if (text) handleToken(text.toString());
    }).catch(() => setErr('Could not access the camera. Check permissions or use manual entry below.'));
  }

  function stopCamera() {
    codeReader.current?.reset();
    codeReader.current = null;
    setScanning(false);
  }

  const reasonText: Record<string, string> = {
    ticket_not_found: 'Ticket not recognized. This QR is not valid for entry.',
    duplicate_scan: 'Duplicate scan — this ticket was already checked in.',
    ticket_cancelled: 'Rejected — ticket has been cancelled.',
    ticket_refunded: 'Rejected — ticket was refunded.',
    wrong_event: 'Rejected — ticket belongs to a different event.',
    booking_cancelled: 'Rejected — the booking was cancelled.',
    invalid_payload: 'Invalid QR payload.',
    checkin_not_open: 'Too early — check-in opens 30 minutes before the event starts.',
    ticket_revoked: 'Rejected — this ticket was revoked by the organizer.',
  };

  return (
    <div className="animate-fade-up max-w-xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-white">Gate Scanner</h1>
        <div className="flex items-center gap-2">
          {pendingSync > 0 && <Badge tone="warning"><CloudUpload size={12} className="inline mr-1" />{pendingSync} queued</Badge>}
          <Badge tone={online ? 'success' : 'warning'}>{online ? 'Online' : <><WifiOff size={12} className="inline mr-1" />Offline</>}</Badge>
        </div>
      </div>

      {!online && (
        <div className="mb-4"><Alert kind="warning">
          Offline mode: scans are checked against the locally cached ticket list and queued for sync. Cross-device duplicate checks resume once you're back online.
        </Alert></div>
      )}

      <Card className="p-5 space-y-4">
        <Select
          label="Event"
          value={eventId}
          onChange={(v) => { setEventId(v); stopCamera(); setResult(null); }}
          options={[{ value: '', label: 'Select event to scan' }, ...events.map((e) => ({ value: e.id, label: `${e.name} — ${formatDate(e.starts_at)}` }))]}
        />

        {eventId && (
          <div className="flex flex-wrap gap-2">
            {!scanning ? (
              <Button onClick={startCamera}><QrCode size={16} /> Start camera</Button>
            ) : (
              <Button variant="danger" onClick={stopCamera}>Stop camera</Button>
            )}
            <Button variant="secondary" onClick={online ? cacheTickets : undefined} disabled={online}>
              {online ? 'Cache tickets (offline use)' : 'Tickets cached for offline'}
            </Button>
            {online && pendingSync > 0 && <Button variant="accent" onClick={syncQueue}><CloudUpload size={15} /> Sync {pendingSync} queued scan{pendingSync > 1 ? 's' : ''}</Button>}
          </div>
        )}

        <div className="relative rounded-2xl overflow-hidden bg-navy-900 aspect-[4/3] grid place-items-center">
          <video id="scanner-video" className={`w-full h-full object-cover ${scanning ? '' : 'hidden'}`} muted playsInline />
          {!scanning && (
            <div className="text-center text-navy-300 p-6">
              <QrCode size={48} className="mx-auto mb-2 opacity-60" />
              <p className="text-sm">Camera preview appears here</p>
            </div>
          )}
          {scanning && (
            <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 border-t-2 border-teal-400 animate-scan-line shadow-[0_0_16px_rgba(15,183,183,0.7)]" />
          )}
        </div>

        <Input label="Gate label" value={gateLabel} onChange={setGateLabel} placeholder="e.g. Gate 3" hint="Recorded with every scan so the organizer knows who scanned where." />

        <label className="block">
          <span className="text-sm font-medium text-navy-800 dark:text-surface-100 block mb-1.5">Manual entry (backup)</span>
          <div className="flex gap-2">
            <input
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Paste ticket code or QR token"
              className="flex-1 rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm dark:text-white focus:ring-2 focus:ring-teal-400"
            />
            <Button variant="secondary" onClick={() => { handleToken(manualToken); setManualToken(''); }}>Check</Button>
          </div>
        </label>

        {err && <Alert kind="error">{err}</Alert>}
      </Card>

      {result && (
        <Card className={`mt-4 p-6 animate-fade-up border-2 ${result.ok ? 'border-emerald-400' : 'border-red-400'}`}>
          <div className="flex items-start gap-4">
            <div className={`shrink-0 h-12 w-12 rounded-full grid place-items-center ${result.ok ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50' : 'bg-red-100 text-red-600 dark:bg-red-900/50'}`}>
              {result.ok ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className={`font-display font-bold ${result.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
                  {result.ok ? 'Valid ticket — entry granted' : 'Entry denied'}
                </h3>
                {result.offline && <Badge tone="warning">offline check</Badge>}
              </div>
              {!result.ok && <p className="text-sm text-red-600 dark:text-red-300 mt-1 flex items-center gap-1.5"><ShieldAlert size={14} />{reasonText[result.reason ?? ''] ?? 'Ticket could not be verified.'}</p>}

              {(result.student_name || result.student_photo || photoUrl) && (
                <div className="mt-4 flex items-center gap-4 rounded-xl bg-surface-100 dark:bg-navy-700 p-3">
                  {result.student_photo || photoUrl ? (
                    <img src={result.student_photo || photoUrl || ''} alt="Attendee" className="h-16 w-16 rounded-xl object-cover" />
                  ) : (
                    <div className="h-16 w-16 rounded-xl bg-surface-300 dark:bg-navy-600 grid place-items-center text-xs text-surface-500">No photo</div>
                  )}
                  <div className="text-sm">
                    <p className="font-bold text-navy-900 dark:text-white">{result.student_name ?? 'Unknown'}</p>
                    <p className="text-surface-500 dark:text-surface-400">ID: {result.student_code ?? '—'}{result.ticket_code ? ` · ${result.ticket_code}` : ''}{result.seat ? ` · Seat ${result.seat}` : ''}</p>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {result.student_gender && <Badge tone={result.student_gender === 'female' ? 'warning' : 'info'}>{result.student_gender === 'female' ? 'Female' : 'Male'}</Badge>}
                      {result.university && <Badge tone="neutral">{result.university}</Badge>}
                      {result.is_complimentary && <Badge tone="info">complimentary</Badge>}
                    </div>
                    {gateLabel.trim() && <p className="text-[11px] text-surface-400 mt-1">Scanned at {gateLabel.trim()} · {new Date().toLocaleTimeString()} — compare photo with attendee.</p>}
                  </div>
                </div>
              )}
              {!result.ok && result.reason === 'checkin_not_open' && result.event_starts_at && (
                <p className="text-xs text-surface-500 dark:text-surface-400 mt-2">Event starts at {new Date(result.event_starts_at).toLocaleTimeString()}.</p>
              )}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' });
}
