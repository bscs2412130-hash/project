import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Star, Lightbulb, MessageSquareWarning } from 'lucide-react';
import { Card, Button, Spinner, Alert, PageHeader } from '@/components/ui';
import type { EventRow } from '@/lib/types';

function Stars({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div>
      <p className="text-sm font-medium text-navy-800 dark:text-surface-100 mb-1.5">{label}</p>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => onChange(n)} aria-label={`${n} star${n > 1 ? 's' : ''}`} className="transition hover:scale-110">
            <Star size={28} className={n <= value ? 'fill-amber-400 text-amber-400' : 'text-surface-300 dark:text-navy-600'} />
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Feedback() {
  const { eventId } = useParams<{ eventId: string }>();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [event, setEvent] = useState<EventRow | null>(null);
  const [eligible, setEligible] = useState<boolean | null>(null);
  const [already, setAlready] = useState(false);
  const [vibe, setVibe] = useState(0);
  const [ambience, setAmbience] = useState(0);
  const [overall, setOverall] = useState(0);
  const [suggestion, setSuggestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [reportKind, setReportKind] = useState<'suggestion' | 'complaint'>('suggestion');
  const [reportBody, setReportBody] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [reportErr, setReportErr] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile || !eventId) return;
    (async () => {
      const { data: ev } = await supabase.from('events').select('*, universities(name)').eq('id', eventId).maybeSingle();
      setEvent((ev as EventRow) ?? null);

      const { data: ok } = await supabase.rpc('can_give_feedback', { p_event_id: eventId });
      setEligible(!!ok);

      const { data: existing } = await supabase.from('feedback').select('id').eq('event_id', eventId).eq('student_id', profile.id).maybeSingle();
      setAlready(!!existing);
      setLoading(false);
    })();
  }, [profile?.id, eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    setErr(null);
    if (!vibe || !ambience || !overall) { setErr('Please rate all three categories.'); return; }
    setBusy(true);
    const { error } = await supabase.from('feedback').insert({
      event_id: eventId,
      student_id: profile!.id,
      vibe_rating: vibe,
      ambience_rating: ambience,
      overall_rating: overall,
      suggestion: suggestion.trim() || null,
    });
    setBusy(false);
    if (error) {
      if (error.code === '23505') setAlready(true);
      else setErr('Could not submit feedback. Try again.');
      return;
    }
    setDone(true);
  }

  async function submitReport() {
    if (!eventId || !profile) return;
    setReportErr(null);
    if (reportBody.trim().length < 3) { setReportErr('Please write at least a few words.'); return; }
    setReportBusy(true);
    const { data, error } = await supabase.rpc('submit_report', {
      p_event_id: eventId,
      p_kind: reportKind,
      p_body: reportBody.trim(),
    });
    setReportBusy(false);
    if (error || !data || data.error) {
      const reason = data?.error;
      setReportErr(
        reason === 'ticket_required'
          ? 'Only ticket holders can send suggestions or complaints.'
          : reason === 'event_not_finished'
          ? 'Complaints can be sent only after the event has ended. You can still send a suggestion.'
          : 'Could not send it. Try again.'
      );
      return;
    }
    setReportSent(true);
    setReportBody('');
  }

  if (loading) return <Spinner label="Checking eligibility…" />;

  const reportCard = (
    <Card className="p-6 mt-5">
      <h2 className="font-semibold text-navy-900 dark:text-white mb-1 flex items-center gap-2">
        {reportKind === 'complaint'
          ? <><MessageSquareWarning size={17} className="text-red-500" /> Make a complaint</>
          : <><Lightbulb size={17} className="text-amber-500" /> Suggest an improvement</>}
      </h2>
      <p className="text-xs text-surface-500 dark:text-surface-400 mb-4">
        {reportKind === 'complaint'
          ? 'Something went wrong at the event? Tell the organizer so it is fixed next time.'
          : 'Ideas to make the next event even better — seating, food, security, sound, anything.'}
      </p>
      <div className="grid grid-cols-2 gap-2 mb-3">
        {(['suggestion', 'complaint'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => { setReportKind(k); setReportErr(null); }}
            className={`rounded-xl border-2 px-3 py-2.5 text-sm font-semibold transition flex items-center justify-center gap-2 ${reportKind === k
              ? k === 'complaint'
                ? 'border-red-400 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-300'
                : 'border-amber-400 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-300'
              : 'border-surface-200 dark:border-navy-600 text-surface-500 hover:border-teal-300'}`}
          >
            {k === 'suggestion' ? <Lightbulb size={15} /> : <MessageSquareWarning size={15} />}
            {k === 'suggestion' ? 'Suggestion' : 'Complaint'}
          </button>
        ))}
      </div>
      <textarea
        value={reportBody}
        onChange={(e) => { setReportBody(e.target.value); setReportErr(null); }}
        rows={4}
        maxLength={1000}
        placeholder={reportKind === 'complaint' ? 'Describe the problem…' : 'Share your idea…'}
        className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm dark:text-white focus:ring-2 focus:ring-teal-400"
      />
      {reportErr && <div className="mt-3"><Alert kind="error">{reportErr}</Alert></div>}
      {reportSent && <div className="mt-3"><Alert kind="success">Sent — the organizer can see it on their dashboard. Thank you!</Alert></div>}
      <Button variant="secondary" className="w-full mt-3" loading={reportBusy} disabled={reportBusy} onClick={submitReport}>
        Send {reportKind}
      </Button>
    </Card>
  );

  if (done || already) {
    return (
      <div className="max-w-lg mx-auto py-10">
        <Card className="p-8 text-center animate-fade-up">
          <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-emerald-50 dark:bg-emerald-900/40 grid place-items-center text-emerald-500 text-2xl">✓</div>
          <h1 className="font-display text-xl font-bold text-navy-900 dark:text-white">Feedback {already ? 'already submitted' : 'submitted'}</h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-2">Thank you for helping organizers improve future events.</p>
          <Button className="mt-6" onClick={() => navigate('/')}>Back to events</Button>
        </Card>
        {reportCard}
      </div>
    );
  }

  if (!eligible) {
    return (
      <div className="max-w-lg mx-auto py-10">
        <Card className="p-8 text-center animate-fade-up">
          <h1 className="font-display text-xl font-bold text-navy-900 dark:text-white">Star ratings unavailable</h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-2">
            Only students who were scanned into the event with a valid ticket can leave star ratings.
          </p>
        </Card>
        {reportCard}
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto animate-fade-up">
      <PageHeader title="Event feedback" subtitle={event?.name ?? ''} />
      <Card className="p-6 space-y-6">
        <Stars label="Event vibe" value={vibe} onChange={setVibe} />
        <Stars label="Ambience" value={ambience} onChange={setAmbience} />
        <Stars label="Overall experience" value={overall} onChange={setOverall} />
        <label className="block">
          <span className="text-sm font-medium text-navy-800 dark:text-surface-100 block mb-1.5">Suggestions for improvement <span className="text-surface-400 font-normal">(optional)</span></span>
          <textarea
            value={suggestion}
            onChange={(e) => setSuggestion(e.target.value)}
            rows={4}
            maxLength={1000}
            className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm dark:text-white focus:ring-2 focus:ring-teal-400"
          />
        </label>
        {err && <Alert kind="error">{err}</Alert>}
        <Button className="w-full" loading={busy} disabled={busy} onClick={submit}>Submit feedback</Button>
      </Card>
      {reportCard}
    </div>
  );
}
