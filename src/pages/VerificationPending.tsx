import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Card, Button, Spinner, Alert } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { Link } from 'react-router-dom';
import { Clock, ShieldCheck, XCircle } from 'lucide-react';

export default function VerificationPending() {
  const { profile } = useAuth();
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.status !== 'rejected') return;
    supabase
      .from('admin_approvals')
      .select('notes')
      .eq('profile_id', profile.id)
      .order('decided_at', { ascending: false })
      .limit(1)
      .then(({ data }) => setRejectionReason(data?.[0]?.notes ?? null));
  }, [profile?.id, profile?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!profile) return <Spinner label="Loading your account…" />;

  const messages: Record<string, { icon: typeof Clock; title: string; body: string; tone: string }> = {
    pending: {
      icon: Clock,
      title: 'Verification in progress',
      body: 'Your documents have been submitted. A UniPass administrator will review your student ID and profile photo shortly. You can browse events meanwhile, but you will need an approved account to book tickets.',
      tone: 'text-amber-500 bg-amber-50 dark:bg-amber-900/30',
    },
    rejected: {
      icon: XCircle,
      title: 'Verification not approved',
      body: 'Unfortunately your verification was not approved, usually because the student ID or photo could not be validated. Please contact your university\'s UniPass office.',
      tone: 'text-red-500 bg-red-50 dark:bg-red-900/30',
    },
    suspended: {
      icon: ShieldCheck,
      title: 'Account suspended',
      body: 'Your account has been suspended. Contact your university\'s UniPass office for assistance.',
      tone: 'text-red-500 bg-red-50 dark:bg-red-900/30',
    },
  };

  const m = messages[profile.status] ?? messages.pending;
  const Icon = m.icon;

  if (profile.status === 'active') {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <Card className="w-full max-w-md p-8 text-center animate-fade-up">
          <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-emerald-50 dark:bg-emerald-900/40 grid place-items-center text-emerald-500 text-2xl">✓</div>
          <h1 className="font-display text-xl font-bold text-navy-900 dark:text-white">You're verified!</h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-2">Your student account is approved. You can now book and manage tickets.</p>
          <Link to="/"><Button className="mt-6 w-full">Browse events</Button></Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4">
      <Card className="w-full max-w-md p-8 text-center animate-fade-up">
        <div className={`mx-auto mb-4 h-14 w-14 rounded-full grid place-items-center ${m.tone}`}>
          <Icon size={26} />
        </div>
        <h1 className="font-display text-xl font-bold text-navy-900 dark:text-white">{m.title}</h1>
        <p className="text-sm text-surface-500 dark:text-surface-400 mt-2">{m.body}</p>
        {profile.status === 'rejected' && rejectionReason && (
          <div className="mt-4 text-left">
            <Alert kind="error">
              <span className="font-semibold">Reason: </span>{rejectionReason}
            </Alert>
          </div>
        )}
        <div className="mt-6 flex gap-3 justify-center">
          <Link to="/"><Button variant="secondary">Browse events</Button></Link>
        </div>
      </Card>
    </div>
  );
}
