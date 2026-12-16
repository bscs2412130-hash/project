import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Button, Input, Alert } from '@/components/ui';
import { Ticket, ShieldCheck, QrCode, ArrowRight, Eye, EyeOff } from 'lucide-react';

export default function Login() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
      <div className="w-full max-w-4xl grid lg:grid-cols-2 rounded-3xl overflow-hidden shadow-pop border border-surface-200/70 dark:border-navy-700 bg-white dark:bg-navy-800 animate-fade-up">
        {/* branded panel */}
        <div className="hidden lg:flex relative flex-col justify-between p-10 bg-gradient-to-br from-navy-700 via-navy-600 to-teal-700 text-white">
          <div className="absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_25%_15%,#0E8A8A_0%,transparent_50%),radial-gradient(circle_at_85%_85%,#f95a16_0%,transparent_45%)]" />
          <div className="relative">
            <img src="/logo.svg" alt="" className="h-11 w-11" />
            <h2 className="font-display text-3xl font-bold leading-tight mt-8">Your campus events,<br />one ticket away.</h2>
            <p className="text-surface-200 text-sm mt-3 max-w-xs leading-relaxed">Book seats at university events across Pakistan and walk in with nothing but your phone.</p>
          </div>
          <ul className="relative space-y-4 text-sm">
            {[
              { icon: Ticket, text: 'Instant booking with live seat counts' },
              { icon: QrCode, text: 'QR ticket scanned at the gate in seconds' },
              { icon: ShieldCheck, text: 'Verified students only — safe and official' },
            ].map((f) => (
              <li key={f.text} className="flex items-center gap-3">
                <span className="h-9 w-9 shrink-0 rounded-xl bg-white/10 border border-white/15 grid place-items-center">
                  <f.icon size={16} className="text-teal-200" />
                </span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>

        {/* form panel */}
        <div className="p-7 sm:p-10">
          <div className="lg:hidden flex items-center gap-2 mb-6">
            <img src="/logo.svg" alt="" className="h-9 w-9" />
            <span className="font-display text-lg font-bold text-navy-900 dark:text-white">UniPass</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-white">Welcome back</h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1 mb-6">Sign in to your UniPass account</p>

          {err && <div className="mb-4"><Alert kind="error">{err}</Alert></div>}
          {resetSent && <div className="mb-4"><Alert kind="success">Password reset email sent. Check your inbox.</Alert></div>}

          <form onSubmit={submit} className="space-y-4">
            <Input label="Email" type="email" value={email} onChange={setEmail} required placeholder="you@university.edu.pk" />
            <div className="relative">
              <Input label="Password" type={showPassword ? 'text' : 'password'} value={password} onChange={setPassword} required placeholder="••••••••" />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 bottom-2.5 p-1 text-surface-400 hover:text-navy-700 dark:hover:text-white transition"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <Button type="submit" loading={busy} className="w-full" disabled={busy}>
              Sign in <ArrowRight size={16} />
            </Button>
          </form>

          <div className="mt-4 flex items-center justify-between text-sm">
            <button onClick={resetPassword} className="text-teal-600 dark:text-teal-400 hover:underline">Forgot password?</button>
            <Link to="/signup/student" className="text-teal-600 dark:text-teal-400 hover:underline">Create account</Link>
          </div>

          <div className="mt-6 pt-4 border-t border-surface-200 dark:border-navy-600 text-center text-sm text-surface-500 dark:text-surface-400">
            Organizing events? <Link to="/signup/organizer" className="font-semibold text-navy-700 dark:text-white hover:underline">Register as an organizer</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
