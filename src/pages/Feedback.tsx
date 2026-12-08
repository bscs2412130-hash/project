import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Star } from 'lucide-react';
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

  if (loading) return <Spinner label="Checking eligibility…" />;

  if (done || already) {
    return (
      <div className="max-w-lg mx-auto py-10">
        <Card className="p-8 text-center animate-fade-up">
          <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-emerald-50 dark:bg-emerald-900/40 grid place-items-center text-emerald-500 text-2xl">✓</div>
          <h1 className="font-display text-xl font-bold text-navy-900 dark:text-white">Feedback {already ? 'already submitted' : 'submitted'}</h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-2">Thank you for helping organizers improve future events.</p>
          <Button className="mt-6" onClick={() => navigate('/')}>Back to events</Button>
        </Card>
      </div>
    );
  }

  if (!eligible) {
    return (
      <div className="max-w-lg mx-auto py-10">
        <Card className="p-8 text-center animate-fade-up">
          <h1 className="font-display text-xl font-bold text-navy-900 dark:text-white">Feedback unavailable</h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-2">
            Only students who were scanned into the event with a valid ticket can submit feedback.
          </p>
        </Card>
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
    </div>
  );
}
