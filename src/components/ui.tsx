import { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`bg-white dark:bg-navy-800 rounded-2xl shadow-card border border-surface-200/80 dark:border-navy-700 transition-shadow duration-300 ${className}`}>
      {children}
    </div>
  );
}

export function Button({
  children, onClick, variant = 'primary', type = 'button', disabled, className = '', loading,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
  loading?: boolean;
}) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 focus-visible:ring-offset-2 active:scale-[0.97]';
  const styles = {
    primary: 'bg-gradient-to-br from-teal-400 to-teal-600 hover:from-teal-500 hover:to-teal-700 text-white shadow-sm hover:shadow-md',
    secondary: 'bg-white dark:bg-navy-700 text-navy-700 dark:text-white border border-surface-300 dark:border-navy-600 hover:bg-surface-100 dark:hover:bg-navy-600 hover:border-surface-400',
    ghost: 'text-navy-600 dark:text-surface-200 hover:bg-surface-100 dark:hover:bg-navy-700',
    danger: 'bg-red-500 hover:bg-red-600 text-white shadow-sm hover:shadow-md',
    accent: 'bg-gradient-to-br from-accent-400 to-accent-600 hover:from-accent-500 hover:to-accent-700 text-white shadow-sm hover:shadow-md',
  } as const;
  return (
    <button type={type} onClick={onClick} disabled={disabled || loading} className={`${base} ${styles[variant]} ${className}`}>
      {loading && <Loader2 size={16} className="animate-spin" />}
      {children}
    </button>
  );
}

export function Input({
  label, value, onChange, type = 'text', placeholder, required, disabled, hint, onBlur,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  onBlur?: () => void;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-navy-800 dark:text-surface-100 mb-1.5">
        {label} {required && <span className="text-accent-500">*</span>}
      </span>
      <input
        type={type}
        value={value}
        required={required}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm text-navy-900 dark:text-white placeholder:text-surface-400 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-teal-400 transition disabled:opacity-60"
      />
      {hint && <span className="block mt-1 text-xs text-surface-500 dark:text-surface-400">{hint}</span>}
    </label>
  );
}

export function Select({
  label, value, onChange, options, required, disabled, hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  required?: boolean;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-navy-800 dark:text-surface-100 mb-1.5">
        {label} {required && <span className="text-accent-500">*</span>}
      </span>
      <select
        value={value}
        required={required}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3.5 py-2.5 text-sm text-navy-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-teal-400 transition disabled:opacity-60"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      {hint && <span className="text-[11px] text-surface-400 mt-1 block">{hint}</span>}
    </label>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'success' | 'warning' | 'error' | 'info' }) {
  const tones = {
    neutral: 'bg-surface-200 text-navy-700 dark:bg-navy-700 dark:text-surface-200',
    success: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300',
    warning: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
    error: 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300',
    info: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-300',
  } as const;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'success' | 'error' | 'warning'; children: ReactNode }) {
  const styles = {
    info: 'bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-900/30 dark:text-sky-200 dark:border-sky-800',
    success: 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-200 dark:border-emerald-800',
    error: 'bg-red-50 text-red-900 border-red-200 dark:bg-red-900/30 dark:text-red-200 dark:border-red-800',
    warning: 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-900/30 dark:text-amber-200 dark:border-amber-800',
  } as const;
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${styles[kind]}`} role="alert">
      {children}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-navy-500 dark:text-surface-300">
      <Loader2 size={32} className="animate-spin text-teal-500" />
      {label && <p className="text-sm">{label}</p>}
    </div>
  );
}

export function EmptyState({ icon, title, subtitle, action }: { icon: ReactNode; title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-surface-300 dark:border-navy-600 py-14 px-6 text-center bg-white/50 dark:bg-navy-800/40">
      <div className="h-16 w-16 rounded-2xl bg-surface-100 dark:bg-navy-700 grid place-items-center text-surface-400 dark:text-navy-400 mb-1">{icon}</div>
      <h3 className="text-base font-semibold text-navy-800 dark:text-white">{title}</h3>
      {subtitle && <p className="text-sm text-surface-500 dark:text-surface-400 max-w-sm">{subtitle}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function StatCard({ icon, label, value, tone = 'teal' }: { icon: ReactNode; label: string; value: string | number; tone?: 'teal' | 'navy' | 'accent' | 'emerald' | 'amber' }) {
  const tones = {
    teal: 'bg-teal-50 text-teal-600 dark:bg-teal-900/40 dark:text-teal-300',
    navy: 'bg-navy-50 text-navy-600 dark:bg-navy-700/60 dark:text-surface-200',
    accent: 'bg-accent-50 text-accent-600 dark:bg-accent-900/40 dark:text-accent-300',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300',
  } as const;
  return (
    <Card className="p-4 flex items-center gap-3">
      <div className={`shrink-0 h-10 w-10 rounded-xl grid place-items-center ${tones[tone]}`}>{icon}</div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-surface-500 dark:text-surface-400 truncate">{label}</p>
        <p className="text-lg font-bold text-navy-900 dark:text-white leading-tight">{value}</p>
      </div>
    </Card>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-white">{title}</h1>
        {subtitle && <p className="text-sm text-surface-500 dark:text-surface-400 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-navy-900/55 backdrop-blur-sm animate-in fade-in duration-200" onClick={onClose} />
      <div className="relative w-full sm:max-w-lg bg-white dark:bg-navy-800 rounded-t-3xl sm:rounded-3xl shadow-pop max-h-[90vh] overflow-y-auto animate-fade-up">
        <div className="sticky top-0 flex items-center justify-between px-5 py-4 border-b border-surface-200 dark:border-navy-700 bg-white/95 dark:bg-navy-800/95 backdrop-blur rounded-t-3xl z-10">
          <h2 className="font-display font-bold text-navy-900 dark:text-white">{title}</h2>
          <button onClick={onClose} className="p-2 rounded-lg text-surface-500 hover:bg-surface-100 dark:hover:bg-navy-700 transition" aria-label="Close">✕</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function formatPKR(n: number): string {
  return `PKR ${Number(n).toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-PK', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
}
