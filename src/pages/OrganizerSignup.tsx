import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Button, Input, Alert, Card, Select } from '@/components/ui';
import { Eye, EyeOff, Check, X } from 'lucide-react';
import type { University } from '@/lib/types';

export default function OrganizerSignup() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [societyName, setSocietyName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [universityId, setUniversityId] = useState('');
  const [universities, setUniversities] = useState<University[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    supabase.from('universities').select('*').eq('is_active', true).then(({ data }) => setUniversities((data as University[]) ?? []));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!universityId) { setErr('Select your university.'); return; }
    if (password.length < 8) { setErr('Password must be at least 8 characters.'); return; }
    const domain = email.split('@')[1]?.toLowerCase() ?? '';
    const uni = universities.find((u) => u.id === universityId);
    if (uni && uni.email_domains.length > 0 && domain && !uni.email_domains.includes(domain)) {
      const other = universities.find((u) => u.email_domains.includes(domain));
      setErr(other
        ? `That email belongs to ${other.name}. Please use your ${uni.name} email (${uni.email_domains.map((d) => '@' + d).join(' or ')}).`
        : `Email must end with an approved domain for ${uni.name}: ${uni.email_domains.map((d) => '@' + d).join(', ')}`);
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
      if (error) throw error;
      const rpc = await supabase.rpc('register_organizer', {
        p_society_name: societyName.trim(),
        p_contact_person: contactPerson.trim(),
        p_university_id: universityId,
      });
      if (rpc.error) throw rpc.error;
      if (rpc.data?.error) throw new Error(rpc.data.error);
      setDone(true);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Registration failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <Card className="w-full max-w-md p-8 text-center animate-fade-up">
          <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-teal-50 dark:bg-teal-900/40 grid place-items-center text-teal-600 dark:text-teal-300 text-2xl">✓</div>
          <h1 className="font-display text-xl font-bold text-navy-900 dark:text-white">Application submitted</h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-2">
            Your society "{societyName}" is now pending approval from your university's UniPass administrator. You'll be able to sign in and create events once approved.
          </p>
          <Link to="/"><Button className="mt-6 w-full">Back to events</Button></Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-[80vh] flex items-start justify-center px-4 py-10">
      <Card className="w-full max-w-lg p-7 animate-fade-up">
        <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-white">Organizer registration</h1>
        <p className="text-sm text-surface-500 dark:text-surface-400 mt-1 mb-6">Register your society to host events on UniPass</p>

        {err && <div className="mb-4"><Alert kind="error">{err}</Alert></div>}

        <form onSubmit={submit} className="space-y-4">
          <Input label="Society name" value={societyName} onChange={setSocietyName} required placeholder="e.g. SZABIST Media Society" />
          <Input label="Contact person" value={contactPerson} onChange={setContactPerson} required placeholder="Full name" />
          <Select
            label="University"
            value={universityId}
            onChange={setUniversityId}
            required
            options={[{ value: '', label: 'Select university' }, ...universities.map((u) => ({ value: u.id, label: u.name }))]}
          />
          <Input label="Email" type="email" value={email} onChange={setEmail} required placeholder="society@university.edu.pk" />
          <div className="relative">
            <Input label="Password" type={showPassword ? 'text' : 'password'} value={password} onChange={setPassword} required placeholder="At least 8 characters" />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 bottom-2.5 p-1 text-surface-400 hover:text-navy-700 dark:hover:text-white transition"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <Button type="submit" loading={busy} disabled={busy} className="w-full">Submit application</Button>
          <p className="text-center text-sm text-surface-500 dark:text-surface-400">
            Already have an account? <Link to="/login" className="font-semibold text-teal-600 dark:text-teal-400 hover:underline">Sign in</Link>
          </p>
        </form>
      </Card>
    </div>
  );
}
