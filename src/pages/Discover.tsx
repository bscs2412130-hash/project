import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Search, CalendarDays, MapPin, Ticket, Filter, Compass } from 'lucide-react';
import { Card, Badge, Spinner, EmptyState, formatPKR, formatDateTime } from '@/components/ui';
import type { Category, EventRow, University } from '@/lib/types';

export default function Discover() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [universities, setUniversities] = useState<University[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [uni, setUni] = useState('');
  const [type, setType] = useState('');
  const [dateRange, setDateRange] = useState('');
  const [sort, setSort] = useState('soonest');
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    (async () => {
      const [ev, cats, unis] = await Promise.all([
        supabase.from('events').select('*, universities(name), event_categories(name), profiles(society_name, full_name)').eq('status', 'published').order('starts_at'),
        supabase.from('event_categories').select('*').order('name'),
        supabase.from('universities').select('*').eq('is_active', true).order('name'),
      ]);
      setEvents((ev.data as EventRow[]) ?? []);
      setCategories((cats.data as Category[]) ?? []);
      setUniversities((unis.data as University[]) ?? []);
      setLoading(false);
    })();
  }, []);

  const filtered = useMemo(() => {
    let list = events.filter((e) => {
      if (q && !`${e.name} ${e.venue} ${e.description ?? ''}`.toLowerCase().includes(q.toLowerCase())) return false;
      if (cat && e.category_id !== cat) return false;
      if (uni && e.university_id !== uni) return false;
      if (type && e.event_type !== type) return false;
      const now = new Date();
      if (dateRange === 'today') {
        const d = new Date(e.starts_at);
        if (d.toDateString() !== now.toDateString()) return false;
      } else if (dateRange === 'week') {
        const in7 = new Date(now.getTime() + 7 * 864e5);
        if (new Date(e.starts_at) > in7) return false;
      } else if (dateRange === 'month') {
        const in30 = new Date(now.getTime() + 30 * 864e5);
        if (new Date(e.starts_at) > in30) return false;
      }
      return true;
    });
    if (sort === 'soonest') list.sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
    if (sort === 'price_low') list.sort((a, b) => a.ticket_price - b.ticket_price);
    if (sort === 'price_high') list.sort((a, b) => b.ticket_price - a.ticket_price);
    if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [events, q, cat, uni, type, dateRange, sort]);

  const typeLabels: Record<string, string> = {
    university_hosted: 'University',
    society: 'Society',
    sponsored: 'Sponsored',
    external: 'External',
  };

  if (loading) return <Spinner label="Loading events…" />;

  return (
    <div>
      {/* hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-700 via-navy-600 to-teal-700 text-white mb-6 shadow-pop">
        <div className="absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_25%_15%,#0E8A8A_0%,transparent_50%),radial-gradient(circle_at_85%_85%,#f95a16_0%,transparent_45%)]" />
        <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-teal-400/10 blur-2xl" />
        <div className="relative px-6 py-10 sm:px-10 sm:py-14">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-teal-100 font-semibold text-xs mb-3">
            <Compass size={13} /> Pakistan's campus event passport
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight">Discover events across your universities</h1>
          <p className="text-surface-200 text-sm sm:text-base mt-3 max-w-lg">Find something happening on campus, reserve your spot, and show your QR ticket at the gate.</p>
        </div>
      </div>

      {/* search + filters */}
      <div className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search events, venues…"
            className="w-full rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 pl-10 pr-4 py-2.5 text-sm text-navy-900 dark:text-white placeholder:text-surface-400 focus:outline-none focus:ring-2 focus:ring-teal-400"
          />
        </div>
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`shrink-0 inline-flex items-center gap-2 rounded-xl px-4 text-sm font-semibold border transition ${showFilters ? 'bg-teal-500 text-white border-teal-500' : 'bg-white dark:bg-navy-700 text-navy-700 dark:text-white border-surface-300 dark:border-navy-600'}`}
        >
          <Filter size={16} /> Filters
        </button>
      </div>

      {showFilters && (
        <Card className="p-4 mb-4 grid grid-cols-2 sm:grid-cols-4 gap-3 animate-fade-up">
          <label className="block">
            <span className="text-xs font-medium text-surface-500 dark:text-surface-400 block mb-1">Category</span>
            <select value={cat} onChange={(e) => setCat(e.target.value)} className="w-full rounded-lg border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-2.5 py-2 text-sm dark:text-white">
              <option value="">All</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-surface-500 dark:text-surface-400 block mb-1">University</span>
            <select value={uni} onChange={(e) => setUni(e.target.value)} className="w-full rounded-lg border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-2.5 py-2 text-sm dark:text-white">
              <option value="">All</option>
              {universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-surface-500 dark:text-surface-400 block mb-1">Type</span>
            <select value={type} onChange={(e) => setType(e.target.value)} className="w-full rounded-lg border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-2.5 py-2 text-sm dark:text-white">
              <option value="">All</option>
              {Object.entries(typeLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-surface-500 dark:text-surface-400 block mb-1">Date</span>
            <select value={dateRange} onChange={(e) => setDateRange(e.target.value)} className="w-full rounded-lg border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-2.5 py-2 text-sm dark:text-white">
              <option value="">Anytime</option>
              <option value="today">Today</option>
              <option value="week">Next 7 days</option>
              <option value="month">Next 30 days</option>
            </select>
          </label>
        </Card>
      )}

      <div className="flex items-center justify-between mb-3">
        <p className="text-sm text-surface-500 dark:text-surface-400">{filtered.length} event{filtered.length !== 1 ? 's' : ''}</p>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-lg border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-2.5 py-1.5 text-xs dark:text-white">
          <option value="soonest">Soonest first</option>
          <option value="price_low">Price: low to high</option>
          <option value="price_high">Price: high to low</option>
          <option value="name">Name A–Z</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Compass size={40} />}
          title="No events match"
          subtitle="Try adjusting your search or clearing filters to see more events."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((e) => {
            const remaining = e.total_capacity - e.booked_seats;
            const soldOut = remaining <= 0;
            const past = new Date(e.starts_at) < new Date();
            return (
              <Link key={e.id} to={`/events/${e.id}`} className="group">
                <Card className="overflow-hidden h-full transition-all duration-200 group-hover:shadow-pop group-hover:-translate-y-0.5">
                  <div className="relative h-40 bg-navy-100 dark:bg-navy-700">
                    {e.cover_url ? (
                      <img src={e.cover_url} alt={e.name} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="h-full grid place-items-center text-navy-300 dark:text-navy-500"><Ticket size={40} /></div>
                    )}
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 max-w-[80%]">
                      {e.gender_restriction === 'female' && (
                        <Badge tone="warning"> Females only</Badge>
                      )}
                      <Badge tone="info">{typeLabels[e.event_type] ?? e.event_type}</Badge>
                      {!past && !soldOut && remaining <= 10 && <Badge tone="warning">{remaining} left</Badge>}
                    </div>
                    <div className="absolute bottom-3 right-3">
                      <span className="rounded-full bg-white/95 dark:bg-navy-900/90 px-3 py-1 text-xs font-bold text-navy-900 dark:text-white shadow-sm">
                        {e.ticket_price > 0 ? formatPKR(e.ticket_price) : 'Free'}
                      </span>
                    </div>
                  </div>
                  <div className="p-4">
                    <h3 className="font-display font-bold text-navy-900 dark:text-white leading-snug line-clamp-2 group-hover:text-teal-600 dark:group-hover:text-teal-300 transition-colors">{e.name}</h3>
                    <div className="mt-2 space-y-1 text-xs text-surface-500 dark:text-surface-400">
                      <p className="flex items-center gap-1.5"><CalendarDays size={13} className="shrink-0" />{formatDateTime(e.starts_at)}</p>
                      <p className="flex items-center gap-1.5"><MapPin size={13} className="shrink-0" />{e.venue} · {e.universities?.name}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-xs font-medium text-surface-500 dark:text-surface-400">{e.universities?.name}</span>
                      {soldOut ? <Badge tone="error">Sold out</Badge> : past ? <Badge>Scheduled</Badge> : <Badge tone="success">Book now</Badge>}
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
