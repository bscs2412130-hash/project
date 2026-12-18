import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Search, CalendarDays, MapPin, Ticket, Filter, Compass } from 'lucide-react';
import { Card, Badge, Spinner, EmptyState, formatPKR, formatDateTime } from '@/components/ui';
import type { Category, EventRow, University } from '@/lib/types';
import { resolveCoverUrl } from '@/lib/media';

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
      {/* hero with embedded search */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-800 via-navy-600 to-teal-700 text-white mb-6 shadow-pop">
        <div className="absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_25%_15%,#0E8A8A_0%,transparent_50%),radial-gradient(circle_at_85%_85%,#f95a16_0%,transparent_45%)]" />
        <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-teal-400/10 blur-3xl" />
        <div className="absolute -left-10 bottom-0 h-40 w-40 rounded-full bg-accent-400/10 blur-2xl" />
        <div className="relative px-6 py-10 sm:px-10 sm:py-14">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-teal-100 font-semibold text-xs mb-3 backdrop-blur-sm">
            <Compass size={13} /> Pakistan's campus event passport
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight max-w-xl">Discover events across your universities</h1>
          <p className="text-surface-200 text-sm sm:text-base mt-3 max-w-lg">Find something happening on campus, reserve your spot, and show your QR ticket at the gate.</p>
          <div className="relative mt-6 max-w-md">
            <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-surface-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search events, venues…"
              className="w-full rounded-2xl bg-white/95 dark:bg-navy-800/90 backdrop-blur border border-white/20 pl-11 pr-4 py-3 text-sm text-navy-900 dark:text-white placeholder:text-surface-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-teal-300 transition"
            />
          </div>
        </div>
      </div>

      {/* filters row */}
      <div className="flex items-center justify-between gap-2 mb-4">
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`shrink-0 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold border transition ${showFilters ? 'bg-teal-500 text-white border-teal-500 shadow-sm' : 'bg-white dark:bg-navy-700 text-navy-700 dark:text-white border-surface-300 dark:border-navy-600 hover:border-surface-400'}`}
        >
          <Filter size={16} /> Filters {showFilters ? '▲' : '▼'}
        </button>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-xl border border-surface-300 dark:border-navy-600 bg-white dark:bg-navy-700 px-3 py-2.5 text-sm dark:text-white">
          <option value="soonest">Soonest first</option>
          <option value="price_low">Price: low to high</option>
          <option value="price_high">Price: high to low</option>
          <option value="name">Name A–Z</option>
        </select>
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

      <div className="flex items-center mb-3">
        <p className="text-sm text-surface-500 dark:text-surface-400">{filtered.length} event{filtered.length !== 1 ? 's' : ''} found</p>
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
            const coverUrl = resolveCoverUrl(e.cover_url);
            return (
              <Link key={e.id} to={`/events/${e.id}`} className="group">
                <Card className="card-shine overflow-hidden h-full transition-all duration-300 group-hover:shadow-pop group-hover:-translate-y-1">
                  <div className="relative h-44 bg-gradient-to-br from-navy-600 to-teal-700">
                    {coverUrl ? (
                      <img src={coverUrl} alt={e.name} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />
                    ) : (
                      <div className="h-full grid place-items-center text-white/30"><Ticket size={44} /></div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-navy-900/60 to-transparent" />
                    {/* date chip */}
                    <div className="absolute top-3 right-3 rounded-xl bg-white/95 dark:bg-navy-900/90 backdrop-blur px-2.5 py-1.5 text-center shadow-md">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-accent-500 leading-none">{new Date(e.starts_at).toLocaleDateString('en-PK', { month: 'short' })}</p>
                      <p className="text-sm font-extrabold text-navy-900 dark:text-white leading-tight">{new Date(e.starts_at).getDate()}</p>
                    </div>
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 max-w-[60%]">
                      {e.gender_restriction === 'female' && (
                        <Badge tone="warning"> Females only</Badge>
                      )}
                      {!past && !soldOut && remaining <= 10 && <Badge tone="warning">{remaining} left</Badge>}
                    </div>
                    <div className="absolute bottom-3 left-3">
                      <span className="rounded-full bg-white/95 dark:bg-navy-900/90 px-3 py-1 text-xs font-bold text-navy-900 dark:text-white shadow-sm">
                        {e.ticket_price > 0 ? formatPKR(e.ticket_price) : 'Free'}
                      </span>
                    </div>
                    {soldOut && (
                      <div className="absolute inset-0 grid place-items-center bg-navy-900/50 backdrop-blur-[2px]">
                        <span className="rounded-full bg-red-500 px-4 py-1.5 text-xs font-bold text-white shadow-lg">Sold out</span>
                      </div>
                    )}
                  </div>
                  <div className="p-4">
                    <h3 className="font-display font-bold text-navy-900 dark:text-white leading-snug line-clamp-2 group-hover:text-teal-600 dark:group-hover:text-teal-300 transition-colors">{e.name}</h3>
                    <div className="mt-2 space-y-1 text-xs text-surface-500 dark:text-surface-400">
                      <p className="flex items-center gap-1.5"><CalendarDays size={13} className="shrink-0 text-teal-500" />{formatDateTime(e.starts_at)}</p>
                      <p className="flex items-center gap-1.5 truncate"><MapPin size={13} className="shrink-0 text-teal-500" />{e.venue} · {e.universities?.name}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <Badge tone="info" >{typeLabels[e.event_type] ?? e.event_type}</Badge>
                      <span className="text-xs font-semibold text-teal-600 dark:text-teal-400 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">View details →</span>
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
