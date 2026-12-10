import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { Receipt, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { Card, Badge, Button, Spinner, EmptyState, PageHeader, formatPKR, formatDateTime } from '@/components/ui';
import type { Payment, Refund } from '@/lib/types';

type PaymentRow = Payment & { bookings?: { booking_code: string; events?: { name: string } } | null };
type RefundRow = Refund & { bookings?: { booking_code: string; events?: { name: string } } | null };

const refundMethodNames: Record<string, string> = { jazzcash: 'JazzCash', easypaisa: 'Easypaisa', bank: 'Bank account' };

export default function Transactions() {
  const { profile } = useAuth();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile) return;
    (async () => {
      const [p, r] = await Promise.all([
        supabase.from('payments').select('*, bookings(booking_code, events(name))').eq('student_id', profile.id).order('created_at', { ascending: false }),
        supabase.from('refunds').select('*, bookings(booking_code, events(name))').eq('student_id', profile.id).order('created_at', { ascending: false }),
      ]);
      setPayments((p.data as unknown as PaymentRow[]) ?? []);
      setRefunds((r.data as unknown as RefundRow[]) ?? []);
      setLoading(false);
    })();
  }, [profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <Spinner label="Loading transactions…" />;

  const payTone: Record<string, 'success' | 'warning' | 'error'> = { success: 'success', pending: 'warning', failed: 'error' };
  const refundTone: Record<string, 'success' | 'warning' | 'error' | 'info'> = { completed: 'success', pending: 'warning', processing: 'info', failed: 'error' };

  const rows: { key: string; kind: 'payment' | 'refund'; when: string; node: React.ReactNode }[] = [
    ...payments.map((p: PaymentRow) => ({
      key: 'p-' + p.id,
      kind: 'payment' as const,
      when: p.created_at,
      node: (
        <Card key={p.id} className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`shrink-0 h-9 w-9 rounded-full grid place-items-center ${p.status === 'success' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40' : p.status === 'failed' ? 'bg-red-50 text-red-500 dark:bg-red-900/40' : 'bg-amber-50 text-amber-600 dark:bg-amber-900/40'}`}>
              <ArrowUpRight size={16} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy-900 dark:text-white truncate">
                {p.bookings?.events?.name ?? 'Event booking'}
              </p>
              <p className="text-xs text-surface-500 dark:text-surface-400">
                {formatDateTime(p.created_at)} · {p.method === 'card' ? 'Card' : p.method === 'jazzcash' ? 'JazzCash' : 'Easypaisa'} · {p.transaction_id}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="text-sm font-bold text-navy-900 dark:text-white">{p.status === 'success' ? '−' : ''}{formatPKR(p.amount)}</p>
            <Badge tone={payTone[p.status]}>{p.status}</Badge>
          </div>
        </Card>
      ),
    })),
    ...refunds.map((r: RefundRow) => ({
      key: 'r-' + r.id,
      kind: 'refund' as const,
      when: r.created_at,
      node: (
        <Card key={r.id} className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="shrink-0 h-9 w-9 rounded-full grid place-items-center bg-sky-50 text-sky-600 dark:bg-sky-900/40">
              <ArrowDownLeft size={16} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy-900 dark:text-white truncate">Refund — {r.bookings?.events?.name ?? 'Booking'}</p>
              <p className="text-xs text-surface-500 dark:text-surface-400">
                {formatDateTime(r.created_at)} · {r.refund_method ? `${refundMethodNames[r.refund_method]} ••${r.refund_account_last4 ?? '····'}` : 'payout details pending'}{r.gateway_ref ? ` · ${r.gateway_ref}` : ''}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">+{formatPKR(r.amount)}</p>
            <Badge tone={refundTone[r.status]}>{r.status}</Badge>
          </div>
        </Card>
      ),
    })),
  ].sort((a, b) => +new Date(b.when) - +new Date(a.when));

  return (
    <div className="animate-fade-up">
      <PageHeader title="Transaction History" subtitle="Payments and refunds across all your bookings" />
      {rows.length === 0 ? (
        <EmptyState
          icon={<Receipt size={40} />}
          title="No transactions yet"
          subtitle="Your successful, pending and failed payments and refunds will appear here."
          action={<Link to="/"><Button>Browse events</Button></Link>}
        />
      ) : (
        <div className="space-y-3">{rows.map((r) => <div key={r.key}>{r.node}</div>)}</div>
      )}
    </div>
  );
}
