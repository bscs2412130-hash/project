import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Upload, CheckCircle2, Camera } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Button, Input, Alert, Card, Select } from '@/components/ui';
import type { University } from '@/lib/types';

const PHOTO_GUIDE = [
  'Plain white background, facing the camera',
  'Good lighting, no sunglasses or hat',
  'Recent photo, face clearly visible',
  'JPEG or PNG, at least 300x300 pixels',
];

export default function StudentSignup() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [universityId, setUniversityId] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [universities, setUniversities] = useState<University[]>([]);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [cardFile, setCardFile] = useState<File | null>(null);
  const [documentType, setDocumentType] = useState<'student_id_card' | 'cnic'>('student_id_card');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    supabase.from('universities').select('*').eq('is_active', true).then(({ data }) => setUniversities((data as University[]) ?? []));
  }, []);

  useEffect(() => {
    if (user) navigate('/', { replace: true });
  }, [user, navigate]);

  const uni = universities.find((u) => u.id === universityId);
  const emailDomain = email.split('@')[1]?.toLowerCase() ?? '';

  function pickPhoto(f: File | null) {
    setErr(null);
    if (!f) return;
    if (!['image/jpeg', 'image/png'].includes(f.type)) {
      setErr('Photo must be a JPEG or PNG image.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setErr('Photo must be under 5 MB.');
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(f);
    img.onload = () => {
      if (img.width < 300 || img.height < 300) {
        setErr('Image is too small. Minimum 300x300 pixels.');
        URL.revokeObjectURL(url);
        return;
      }
      setPhotoPreview(url);
      setPhotoFile(f);
    };
    img.onerror = () => {
      setErr('Could not read that image file.');
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  function pickCard(f: File | null) {
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(f.type)) {
      setErr('Student ID must be a JPEG, PNG or PDF.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setErr('Student ID file must be under 5 MB.');
      return;
    }
    setErr(null);
    setCardFile(f);
  }

  async function submit() {
    setErr(null);
    if (!uni) { setErr('Select your university.'); return; }
    if (!emailDomain || !uni.email_domains.includes(emailDomain)) {
      setErr(`Email must end with an approved domain for ${uni.name}: ${uni.email_domains.map((d) => '@' + d).join(', ')}`);
      return;
    }
    if (password.length < 8) { setErr('Password must be at least 8 characters.'); return; }
    if (!photoFile || !cardFile) { setErr('Both a profile photo and your student ID document are required.'); return; }
    if (!gender) { setErr('Select your gender — it is verified from your documents and used for females-only events.'); return; }

    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: fullName.trim() } },
      });
      if (error) throw error;
      const uid = data.user!.id;

      const avatarPath = `${uid}/avatar.${photoFile.type === 'image/png' ? 'png' : 'jpg'}`;
      const cardPath = `${uid}/student-card.${cardFile.type === 'application/pdf' ? 'pdf' : cardFile.type === 'image/png' ? 'png' : 'jpg'}`;
      const up1 = await supabase.storage.from('student-docs').upload(avatarPath, photoFile, { upsert: true, contentType: photoFile.type });
      if (up1.error) throw up1.error;
      const up2 = await supabase.storage.from('student-docs').upload(cardPath, cardFile, { upsert: true, contentType: cardFile.type });
      if (up2.error) throw up2.error;

      const { data: submission, error: submissionError } = await supabase.rpc('submit_student_verification', {
        p_full_name: fullName.trim(),
        p_student_id: studentId.trim(),
        p_university_id: uni.id,
        p_avatar_path: avatarPath,
        p_student_document_path: cardPath,
        p_identity_document_type: documentType,
        p_gender: gender,
      });
      if (submissionError || submission?.error) throw new Error('We could not submit your documents. Please try again.');

      navigate('/verification-pending');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Signup failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-[80vh] flex items-start justify-center px-4 py-10">
      <Card className="w-full max-w-lg p-7 animate-fade-up">
        <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-white">Student registration</h1>
        <p className="text-sm text-surface-500 dark:text-surface-400 mt-1 mb-6">
          Step {step} of 2 — {step === 1 ? 'your details' : 'photos & documents'}
        </p>

        {err && <div className="mb-4"><Alert kind="error">{err}</Alert></div>}

        {step === 1 ? (
          <form onSubmit={(e) => { e.preventDefault(); setStep(2); }} className="space-y-4">
            <Input label="Full name" value={fullName} onChange={setFullName} required placeholder="Ayesha Khan" />
            <Input label="Student ID" value={studentId} onChange={setStudentId} required placeholder="e.g. 21K-1234" />
            <Select
              label="University"
              value={universityId}
              onChange={setUniversityId}
              required
              options={[{ value: '', label: 'Select your university' }, ...universities.map((u) => ({ value: u.id, label: u.name }))]}
            />
            <Select
              label="Gender"
              value={gender}
              onChange={(v) => { setGender(v as 'male' | 'female' | ''); setErr(null); }}
              required
              options={[
                { value: '', label: 'Select gender' },
                { value: 'female', label: 'Female' },
                { value: 'male', label: 'Male' },
              ]}
              hint="Shown at gate scanning; verified by the admin from your documents."
            />
            <Input
              label="University email"
              type="email"
              value={email}
              onChange={setEmail}
              required
              placeholder={uni ? `you@${uni.email_domains[0]}` : 'you@university.edu.pk'}
              hint={uni ? `Must end with: ${uni.email_domains.map((d) => '@' + d).join(' or ')}` : 'Validated against your university domain'}
            />
            <Input label="Password" type="password" value={password} onChange={setPassword} required placeholder="At least 8 characters" />
            <Button type="submit" className="w-full">Continue</Button>
            <p className="text-center text-sm text-surface-500 dark:text-surface-400">
              Already registered? <Link to="/login" className="font-semibold text-teal-600 dark:text-teal-400 hover:underline">Sign in</Link>
            </p>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="rounded-xl border border-surface-200 dark:border-navy-600 p-4">
              <p className="text-sm font-semibold text-navy-800 dark:text-white mb-2 flex items-center gap-2"><Camera size={16} /> Profile photo guidelines</p>
              <ul className="text-xs text-surface-500 dark:text-surface-400 space-y-1">
                {PHOTO_GUIDE.map((g) => (
                  <li key={g} className="flex items-start gap-1.5"><CheckCircle2 size={13} className="mt-0.5 text-teal-500 shrink-0" />{g}</li>
                ))}
              </ul>
            </div>

            <div>
              <p className="block text-sm font-medium text-navy-800 dark:text-surface-100 mb-1.5">Profile photo <span className="text-accent-500">*</span></p>
              <button
                type="button"
                onClick={() => photoRef.current?.click()}
                className="w-full border-2 border-dashed border-surface-300 dark:border-navy-600 rounded-xl p-5 flex flex-col items-center gap-2 hover:border-teal-400 transition"
              >
                {photoPreview ? (
                  <img src={photoPreview} alt="Profile preview" className="h-28 w-28 rounded-full object-cover ring-4 ring-teal-100" />
                ) : (
                  <Upload size={24} className="text-surface-400" />
                )}
                <span className="text-xs text-surface-500 dark:text-surface-400">{photoFile ? photoFile.name : 'Tap to upload (white background required)'}</span>
              </button>
              <input ref={photoRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => pickPhoto(e.target.files?.[0] ?? null)} />
            </div>

            <div className="space-y-3">
              <Select
                label="Document type"
                value={documentType}
                onChange={(value) => setDocumentType(value as 'student_id_card' | 'cnic')}
                options={[
                  { value: 'student_id_card', label: 'University student ID card' },
                  { value: 'cnic', label: 'CNIC' },
                ]}
              />
              <p className="text-xs text-surface-500 dark:text-surface-400">Passports and unrelated documents are not accepted. Your administrator will inspect the document before approval.</p>
              <p className="block text-sm font-medium text-navy-800 dark:text-surface-100 mb-1.5">Identity document <span className="text-accent-500">*</span></p>
              <button
                type="button"
                onClick={() => cardRef.current?.click()}
                className="w-full border-2 border-dashed border-surface-300 dark:border-navy-600 rounded-xl p-5 flex flex-col items-center gap-2 hover:border-teal-400 transition"
              >
                <Upload size={24} className="text-surface-400" />
                <span className="text-xs text-surface-500 dark:text-surface-400">{cardFile ? cardFile.name : 'Tap to upload a clear photo or PDF'}</span>
              </button>
              <input ref={cardRef} type="file" accept="image/jpeg,image/png,application/pdf" className="hidden" onChange={(e) => pickCard(e.target.files?.[0] ?? null)} />
            </div>

            <div className="flex gap-3">
              <Button variant="secondary" onClick={() => setStep(1)} disabled={busy}>Back</Button>
              <Button onClick={() => submit()} loading={busy} disabled={busy} className="flex-1">Create account</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
