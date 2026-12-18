import { useMemo, useState } from 'react';
import { TrendingUp, BarChart3, CalendarClock, Trophy, Banknote, ReceiptText } from 'lucide-react';
import { Card, Badge, formatPKR } from '@/components/ui';
import type { Booking } from '@/lib/types';

const DAY_FMT = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const HOUR_FMT = (h: number) => {
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${h < 12 ? ' AM' : ' PM'}`;
};

function dateKey(d: Date) {
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${`${d.getDate()}`.padStart(2, '0')}`;
}

function compactDayLabel(label: string) {
  return label.replace(',', '').split(' ').slice(0, 2).join(' ');
}

export default function SalesInsights({ bookings, capacity }: { bookings: Booking[]; capacity: number }) {
  const data = useMemo(() => {
    // a ticket is "sold" once its booking is confirmed (paid) or checked in
    const sales = bookings
      .filter((b) => b.status === 'confirmed' || b.status === 'checked_in')
      .map((b) => ({ at: new Date(b.created_at), qty: b.quantity, amount: Number(b.total_amount) }));

    const total = sales.reduce((s, x) => s + x.qty, 0);
    const revenue = sales.reduce((s, x) => s + x.amount, 0);

    const daily = new Map<string, number>();
    const revenueDaily = new Map<string, number>();
    const hourly = new Array<number>(24).fill(0);
    const revenueHourly = new Array<number>(24).fill(0);
    for (const s of sales) {
      const k = dateKey(s.at);
      daily.set(k, (daily.get(k) ?? 0) + s.qty);
      revenueDaily.set(k, (revenueDaily.get(k) ?? 0) + s.amount);
      hourly[s.at.getHours()] += s.qty;
      revenueHourly[s.at.getHours()] += s.amount;
    }

    // fill every day from first sale to today so quiet days still appear
    const days: { key: string; label: string; qty: number; amount: number }[] = [];
    if (sales.length > 0) {
      const first = new Date(Math.min(...sales.map((s) => s.at.getTime())));
      const last = new Date(Math.max(new Date().getTime(), ...sales.map((s) => s.at.getTime())));
      for (const d = new Date(first.getFullYear(), first.getMonth(), first.getDate()); d <= last; d.setDate(d.getDate() + 1)) {
        const key = dateKey(d);
        days.push({ key, label: DAY_FMT.format(d), qty: daily.get(key) ?? 0, amount: revenueDaily.get(key) ?? 0 });
      }
    }

    let cumulative = 0;
    const cumPoints = days.map((d) => {
      cumulative += d.qty;
      return { ...d, cum: cumulative };
    });

    const bestDay = days.reduce<{ key: string; label: string; qty: number; amount: number } | null>(
      (best, d) => (!best || d.qty > best.qty ? d : best), null);
    const bestRevenueDay = days.reduce<{ key: string; label: string; qty: number; amount: number } | null>(
      (best, d) => (!best || d.amount > best.amount ? d : best), null);
    const bestHour = hourly.reduce((bi, q, i) => (q > hourly[bi] ? i : bi), 0);
    const bestRevenueHour = revenueHourly.reduce((bi, q, i) => (q > revenueHourly[bi] ? i : bi), 0);

    const activeDays = days.filter((d) => d.qty > 0).length;
    return {
      total, revenue, days, cumPoints, hourly,
      bestDay: bestDay && bestDay.qty > 0 ? bestDay : null,
      bestRevenueDay: bestRevenueDay && bestRevenueDay.amount > 0 ? bestRevenueDay : null,
      bestHour: hourly[bestHour] > 0 ? { hour: bestHour, qty: hourly[bestHour] } : null,
      bestRevenueHour: revenueHourly[bestRevenueHour] > 0 ? { hour: bestRevenueHour, amount: revenueHourly[bestRevenueHour] } : null,
      avgPerDay: activeDays > 0 ? total / activeDays : 0,
      avgTicket: total > 0 ? revenue / total : 0,
    };
  }, [bookings]);

  const { days, cumPoints, hourly, total, revenue, bestDay, bestRevenueDay, bestHour, bestRevenueHour, avgPerDay, avgTicket } = data;
  const maxDay = Math.max(1, ...days.map((d) => d.qty));
  const maxAmount = Math.max(1, ...days.map((d) => d.amount));
  const maxHour = Math.max(1, ...hourly);
  const [selectedDay, setSelectedDay] = useState<typeof days[number] | null>(null);

  if (total === 0) {
    return (
      <Card className="min-w-0 overflow-hidden p-5 mb-6">
        <h3 className="font-semibold text-navy-900 dark:text-white mb-2 flex items-center gap-2"><BarChart3 size={16} className="text-teal-500" />Sales timeline</h3>
        <p className="text-sm text-surface-500 dark:text-surface-400">
          No confirmed sales yet. Once tickets sell, this shows exactly which days and times your tickets and earnings peak.
        </p>
      </Card>
    );
  }

  return (
    <Card className="min-w-0 overflow-hidden p-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h3 className="font-semibold text-navy-900 dark:text-white flex items-center gap-2"><BarChart3 size={16} className="text-teal-500" />Sales timeline</h3>
        <div className="flex gap-2">
          <Badge tone="success">{total} of {capacity} tickets sold</Badge>
          <Badge tone="info">{formatPKR(revenue)} earned</Badge>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <MiniStat icon={<Banknote size={14} className="text-emerald-500" />} label="Total earnings" value={formatPKR(revenue)} sub={`${total} tickets × ${formatPKR(avgTicket)} avg`} />
        <MiniStat icon={<ReceiptText size={14} className="text-teal-500" />} label="Average ticket price" value={formatPKR(avgTicket)} sub="Across all sold tickets" />
        <MiniStat icon={<Trophy size={14} className="text-amber-500" />} label="Best selling day" value={bestDay ? `${bestDay.qty} tickets` : '—'} sub={bestDay ? `${bestDay.label} · ${formatPKR(bestDay.amount)}` : undefined} />
        <MiniStat icon={<CalendarClock size={14} className="text-teal-500" />} label="Busiest hour" value={bestHour ? `${bestHour.qty} tickets` : '—'} sub={bestHour ? `Between ${HOUR_FMT(bestHour.hour)} and ${HOUR_FMT((bestHour.hour + 1) % 24)}` : undefined} />
        <MiniStat icon={<Banknote size={14} className="text-amber-500" />} label="Best earning day" value={bestRevenueDay ? formatPKR(bestRevenueDay.amount) : '—'} sub={bestRevenueDay?.label} />
        <MiniStat icon={<CalendarClock size={14} className="text-amber-500" />} label="Best earning hour" value={bestRevenueHour ? formatPKR(bestRevenueHour.amount) : '—'} sub={bestRevenueHour ? `Between ${HOUR_FMT(bestRevenueHour.hour)} and ${HOUR_FMT((bestRevenueHour.hour + 1) % 24)}` : undefined} />
        <MiniStat icon={<TrendingUp size={14} className="text-emerald-500" />} label="Avg per active day" value={avgPerDay ? `${avgPerDay.toFixed(1)} tickets` : '—'} sub={avgPerDay ? `${formatPKR(revenue / Math.max(1, days.filter((d) => d.qty > 0).length))} per day` : undefined} />
        <MiniStat icon={<BarChart3 size={14} className="text-navy-400" />} label="Selling days" value={String(days.filter((d) => d.qty > 0).length)} sub={`Since ${days[0]?.label ?? ''}`} />
      </div>

      {/* tickets sold per day */}
      <div>
        <p className="text-xs font-semibold text-navy-900 dark:text-white mb-2">Tickets sold per day <span className="font-normal text-surface-500 dark:text-surface-400">(select a bar for details)</span></p>
        <div className="w-full overflow-hidden pb-1">
          <div className="grid grid-flow-col auto-cols-fr gap-1 h-36 w-full min-w-0 px-1">
            {days.map((d) => (
              <button
                key={d.key}
                type="button"
                onClick={() => setSelectedDay(d)}
                aria-label={`${d.label}: ${d.qty} tickets sold, ${formatPKR(d.amount)} earned`}
                className="group relative h-full min-w-0 flex flex-col justify-end rounded-t-md focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                title={`${d.label}: ${d.qty} ticket${d.qty === 1 ? '' : 's'} sold · ${formatPKR(d.amount)} earned`}
              >
                <span className="sr-only">{d.label}: {d.qty} tickets, {formatPKR(d.amount)}</span>
                <span className={`h-full w-full rounded-t-md transition-all duration-500 ${selectedDay?.key === d.key ? 'ring-2 ring-teal-500 ring-offset-2 dark:ring-offset-navy-800' : ''} ${d.key === bestDay?.key ? 'bg-amber-400 group-hover:bg-amber-500' : d.qty > 0 ? 'bg-teal-500 group-hover:bg-teal-600' : 'bg-surface-200 dark:bg-navy-600'}`} style={{ height: `${Math.max(d.qty > 0 ? 6 : 2, (d.qty / maxDay) * 100)}%` }} />
              </button>
            ))}
          </div>
          <div className="grid grid-flow-col auto-cols-fr gap-1 w-full min-w-0 mt-2 px-1">
            {days.map((d) => <span key={d.key} className="min-w-0 text-center text-[9px] leading-tight tracking-tight text-surface-600 dark:text-surface-300 whitespace-nowrap overflow-hidden">{compactDayLabel(d.label)}</span>)}
          </div>
        </div>
        {selectedDay && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-900/20 px-4 py-3">
            <div><p className="text-xs font-semibold text-teal-800 dark:text-teal-200">{selectedDay.label}</p><p className="text-[11px] text-teal-700 dark:text-teal-300">Selected sales day</p></div>
            <div className="flex gap-5 text-right"><div><p className="text-lg font-bold text-navy-900 dark:text-white">{selectedDay.qty}</p><p className="text-[10px] text-surface-500 dark:text-surface-400">tickets sold</p></div><div><p className="text-lg font-bold text-navy-900 dark:text-white">{formatPKR(selectedDay.amount)}</p><p className="text-[10px] text-surface-500 dark:text-surface-400">earnings</p></div></div>
          </div>
        )}
      </div>

      {/* earnings per day + cumulative + time of day */}
      <div className="grid min-w-0 lg:grid-cols-3 gap-6 mt-5">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-surface-500 dark:text-surface-400 mb-2">Earnings per day (PKR)</p>
          <div className="w-full overflow-hidden pb-1">
            <div className="grid grid-flow-col auto-cols-fr gap-1 h-28 w-full min-w-0 px-1">
              {days.map((d) => (
                <div key={d.key} className="group relative h-full min-w-0 flex flex-col justify-end" title={`${d.label}: ${formatPKR(d.amount)} earned from ${d.qty} ticket${d.qty === 1 ? '' : 's'}`}>
                  <div className={`rounded-t-md transition-all duration-500 ${d.key === bestRevenueDay?.key ? 'bg-amber-400 group-hover:bg-amber-500' : d.amount > 0 ? 'bg-emerald-400 group-hover:bg-emerald-500' : 'bg-surface-200 dark:bg-navy-600'}`} style={{ height: `${Math.max(d.amount > 0 ? 6 : 2, (d.amount / maxAmount) * 100)}%` }} />
                </div>
              ))}
            </div>
            <div className="grid grid-flow-col auto-cols-fr gap-1 w-full min-w-0 mt-2 px-1">
              {days.map((d) => <span key={d.key} className="min-w-0 text-center text-[9px] leading-tight tracking-tight text-surface-600 dark:text-surface-300 whitespace-nowrap overflow-hidden">{compactDayLabel(d.label)}</span>)}
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <p className="text-xs font-semibold text-surface-500 dark:text-surface-400 mb-2">Total sold over time</p>
          <CumulativeChart points={cumPoints} total={total} />
        </div>

        <div className="min-w-0">
          <p className="text-xs font-semibold text-surface-500 dark:text-surface-400 mb-2">Which time of day tickets sell</p>
          <div className="flex items-end gap-[3px] h-28">
            {hourly.map((q, h) => (
              <div key={h} className="group relative flex-1 h-full flex flex-col justify-end min-w-0" title={`${q} ticket${q === 1 ? '' : 's'} sold between ${HOUR_FMT(h)} and ${HOUR_FMT((h + 1) % 24)}`}>
                <span className={`absolute -top-4 left-1/2 -translate-x-1/2 text-[10px] font-bold whitespace-nowrap transition-opacity ${q > 0 ? 'opacity-0 group-hover:opacity-100 text-teal-600 dark:text-teal-300' : 'opacity-0'}`}>{q}</span>
                <div
                  className={`rounded-t-sm transition-all duration-500 ${h === bestHour?.hour ? 'bg-amber-400' : q > 0 ? 'bg-navy-500 group-hover:bg-navy-600 dark:bg-teal-600 dark:hover:bg-teal-500' : 'bg-surface-200 dark:bg-navy-600'}`}
                  style={{ height: `${Math.max(q > 0 ? 6 : 2, (q / maxHour) * 100)}%` }}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-between mt-1.5 text-[9px] text-surface-400">
            <span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>11 PM</span>
          </div>
        </div>
      </div>

      {bestDay && bestHour && (
        <div className="mt-5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-900/20 px-4 py-3">
          <p className="text-xs text-teal-800 dark:text-teal-200 leading-relaxed">
            <span className="font-bold">Insight:</span> tickets sold fastest on <span className="font-semibold">{bestDay.label}</span> ({bestDay.qty} tickets), mostly between <span className="font-semibold">{HOUR_FMT(bestHour.hour)} and {HOUR_FMT((bestHour.hour + 1) % 24)}</span>.
            {bestRevenueDay && <> You earned the most on <span className="font-semibold">{bestRevenueDay.label}</span> — {formatPKR(bestRevenueDay.amount)}{bestRevenueHour ? `, mainly between ${HOUR_FMT(bestRevenueHour.hour)} and ${HOUR_FMT((bestRevenueHour.hour + 1) % 24)}` : ''} — that is your peak selling window.</>}
          </p>
        </div>
      )}
    </Card>
  );
}

function MiniStat({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-surface-100 dark:bg-navy-700 px-3 py-2.5">
      <p className="text-[11px] font-medium text-surface-500 dark:text-surface-400 flex items-center gap-1.5">{icon}{label}</p>
      <p className="font-display font-bold text-navy-900 dark:text-white mt-0.5 truncate">{value}</p>
      {sub && <p className="text-[10px] text-surface-400">{sub}</p>}
    </div>
  );
}

function CumulativeChart({ points, total }: { points: { key: string; qty: number; cum: number }[]; total: number }) {
  if (points.length === 1) {
    return (
      <div className="h-28 flex items-center justify-center rounded-xl bg-surface-100 dark:bg-navy-700">
        <p className="text-xs text-surface-500 dark:text-surface-400">All {total} sold on the first day.</p>
      </div>
    );
  }
  const w = 100, h = 100, pad = 4;
  const step = (w - pad * 2) / (points.length - 1);
  const path = points.map((p, i) => `${pad + i * step},${h - pad - (p.cum / total) * (h - pad * 2)}`);
  const area = `M ${path[0]} L ${path.join(' L ')} L ${pad + (points.length - 1) * step},${h - pad} L ${pad},${h - pad} Z`;

  return (
    <div className="h-28 relative" title={`${total} tickets sold in total`}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-full w-full overflow-visible">
        <defs>
          <linearGradient id="cumFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgb(20 184 166)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="rgb(20 184 166)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#cumFill)" />
        <path d={`M ${path.join(' L ')}`} fill="none" stroke="rgb(13 148 136)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute right-0 -top-1 text-[10px] font-bold text-teal-600 dark:text-teal-300">{total}</span>
      <span className="absolute left-0 top-1/2 text-[10px] text-surface-400">0</span>
    </div>
  );
}
