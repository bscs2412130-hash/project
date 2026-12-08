import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Button, Input, Alert, Card } from '@/components/ui';

export default function Login() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (user && !ran.current) {
      ran.current = true;
      navigate('/', { replace: true });
    }
  }, [user, navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setErr(error.message);
      setBusy(false);
      return;
    }
    navigate('/', { replace: true });
  }

  async function resetPassword() {
    if (!email.trim()) {
      setErr('Enter your email above first, then tap reset.');
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    if (!error) setResetSent(true);
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md p-7 animate-fade-up">
        <img src="/logo.svg" alt="" className="h-12 w-12 mb-4" />
        <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-white">Welcome back</h1>
        <p className="text-sm text-surface-500 dark:text-surface-400 mt-1 mb-6">Sign in to your UniPass account</p>

        {err && <div className="mb-4"><Alert kind="error">{err}</Alert></div>}
        {resetSent && <div className="mb-4"><Alert kind="success">Password reset email sent. Check your inbox.</Alert></div>}

        <form onSubmit={submit} className="space-y-4">
          <Input label="Email" type="email" value={email} onChange={setEmail} required placeholder="you@university.edu.pk" />
          <Input label="Password" type="password" value={password} onChange={setPassword} required placeholder="••••••••" />
          <Button type="submit" loading={busy} className="w-full" disabled={busy}>Sign in</Button>
        </form>

        <div className="mt-4 flex items-center justify-between text-sm">
          <button onClick={resetPassword} className="text-teal-600 dark:text-teal-400 hover:underline">Forgot password?</button>
          <Link to="/signup/student" className="text-teal-600 dark:text-teal-400 hover:underline">Create account</Link>
        </div>

        <div className="mt-6 pt-4 border-t border-surface-200 dark:border-navy-600 text-center text-sm text-surface-500 dark:text-surface-400">
          Organizing events? <Link to="/signup/organizer" className="font-semibold text-navy-700 dark:text-white hover:underline">Register as an organizer</Link>
        </div>
      </Card>
    </div>
  );
}
