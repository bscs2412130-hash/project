import { useState, useRef, useEffect } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Home, Ticket, Compass, LayoutDashboard, ShieldCheck, Menu, X, LogOut, QrCode, Receipt, ChevronDown, Bell, UserCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';

export default function AppLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [notifs, setNotifs] = useState<{ id: string; kind: string; created_at: string; payload: Record<string, unknown> }[]>([]);

  useEffect(() => { setMenuOpen(false); setOpen(false); }, [profile?.id]);

  useEffect(() => {
    if (!profile) return;
    supabase.from('notifications').select('id, kind, created_at, payload').eq('user_id', profile.id).order('created_at', { ascending: false }).limit(10)
      .then(({ data }) => setNotifs((data as typeof notifs) ?? []));
  }, [profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const greeting = profile ? (new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening') : null;

  const role = profile?.role;
  const isStudent = role === 'student';
  const isOrganizer = role === 'organizer';
  const isAdmin = role === 'super_admin';

  const links: { to: string; label: string; icon: typeof Home }[] = [];
  if (!role) {
    links.push(
      { to: '/', label: 'Discover', icon: Compass },
    );
  } else if (isStudent) {
    links.push(
      { to: '/', label: 'Discover', icon: Compass },
      { to: '/tickets', label: 'My Tickets', icon: Ticket },
      { to: '/transactions', label: 'Transactions', icon: Receipt },
    );
  } else if (isOrganizer) {
    links.push(
      { to: '/', label: 'Discover', icon: Compass },
      { to: '/organizer', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/organizer/scanner', label: 'Gate Scanner', icon: QrCode },
    );
  } else if (isAdmin) {
    links.push(
      { to: '/', label: 'Discover', icon: Compass },
      { to: '/admin', label: 'Admin Panel', icon: ShieldCheck },
    );
  }

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition after:absolute after:left-3 after:right-3 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-teal-400 after:transition-all after:duration-300 ${
      isActive
        ? 'text-teal-600 dark:text-teal-300 after:opacity-100 after:w-auto'
        : 'text-navy-600 dark:text-surface-200 hover:bg-surface-100 dark:hover:bg-navy-700 after:opacity-0'
    }`;

  return (
    <div className="min-h-screen bg-surface-100 dark:bg-navy-900 text-navy-900 dark:text-white">
      {/* top bar */}
      <header className="sticky top-0 z-40 bg-white/80 dark:bg-navy-800/80 glass-header border-b border-surface-200/70 dark:border-navy-700/70">
        <div className="mx-auto max-w-6xl px-4 h-16 flex items-center justify-between">
          <NavLink to="/" className="flex items-center gap-2">
            <img src="/logo.svg" alt="" className="h-8 w-8" />
            <span className="font-display text-xl font-bold tracking-tight text-navy-600 dark:text-white">UniPass</span>
          </NavLink>

          <nav className="hidden md:flex items-center gap-1">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} className={linkCls} end={l.to === '/'}>
                <l.icon size={17} />
                {l.label}
              </NavLink>
            ))}
            {profile ? (
              <div className="flex items-center gap-2 ml-3 pl-3 border-l border-surface-200 dark:border-navy-600">
                <div className="relative">
                  <button
                    onClick={async () => { setShowNotifs(!showNotifs); if (!showNotifs && notifs.length > 0) { await supabase.from('notifications').update({ payload: { ...(notifs[0].payload ?? {}), seen: true } }).eq('id', notifs[0].id); } }}
                    className="relative p-2 rounded-xl text-navy-600 dark:text-surface-200 hover:bg-surface-100 dark:hover:bg-navy-700 transition"
                    aria-label="Notifications"
                  >
                    <Bell size={18} />
                    {unread > 0 && <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-accent-500" />}
                  </button>
                  {showNotifs && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowNotifs(false)} />
                      <div className="absolute right-0 top-full mt-2 w-72 z-50 rounded-2xl bg-white dark:bg-navy-800 border border-surface-200 dark:border-navy-700 shadow-pop p-2 animate-fade-up max-h-80 overflow-y-auto">
                        <p className="text-xs font-semibold text-surface-500 dark:text-surface-400 px-3 py-2">Notifications</p>
                        {notifs.length === 0 ? (
                          <p className="text-xs text-surface-400 px-3 py-3">Nothing yet.</p>
                        ) : notifs.map((n) => (
                          <div key={n.id} className="px-3 py-2 rounded-lg hover:bg-surface-100 dark:hover:bg-navy-700">
                            <p className="text-xs font-semibold text-navy-900 dark:text-white capitalize">{n.kind.replace(/_/g, ' ')}</p>
                            {typeof n.payload?.reason === 'string' && <p className="text-[11px] text-surface-500 dark:text-surface-400">{n.payload.reason}</p>}
                            <p className="text-[10px] text-surface-400">{new Date(n.created_at).toLocaleString()}</p>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                <div className="relative">
                  <button
                    onClick={() => setMenuOpen(!menuOpen)}
                    className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-surface-100 dark:hover:bg-navy-700 transition"
                  >
                    {profile.avatar_url ? (
                      <img src={profile.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover ring-2 ring-teal-400/40" />
                    ) : (
                      <span className="h-8 w-8 rounded-full bg-gradient-to-br from-teal-400 to-navy-600 grid place-items-center text-white text-xs font-bold">
                        {(profile.full_name || profile.society_name || 'U').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="text-sm font-semibold text-navy-800 dark:text-surface-100 hidden sm:block max-w-[10rem] truncate">
                      {profile.role === 'organizer' ? profile.society_name || 'Organizer' : profile.full_name || 'Account'}
                    </span>
                    <ChevronDown size={14} className="text-surface-400" />
                  </button>
                  {menuOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                      <div className="absolute right-0 top-full mt-2 w-56 z-50 rounded-2xl bg-white dark:bg-navy-800 border border-surface-200 dark:border-navy-700 shadow-pop p-2 animate-fade-up">
                        <div className="px-3 py-2 border-b border-surface-100 dark:border-navy-700 mb-1">
                          <p className="text-sm font-semibold text-navy-900 dark:text-white truncate">{profile.full_name || profile.society_name}</p>
                          <p className="text-xs text-surface-500 dark:text-surface-400 capitalize">{profile.role.replace('_', ' ')}</p>
                        </div>
                        {profile.role === 'student' && (
                          <button
                            onClick={() => { setMenuOpen(false); navigate('/verification-pending'); }}
                            className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-navy-700 dark:text-surface-100 hover:bg-surface-100 dark:hover:bg-navy-700 transition"
                          >
                            <UserCircle2 size={16} /> Update photo / ID
                          </button>
                        )}
                        <button
                          onClick={async () => { setMenuOpen(false); await signOut(); navigate('/'); }}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition"
                        >
                          <LogOut size={16} /> Log out
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 ml-3">
                <button onClick={() => navigate('/login')} className="rounded-xl px-4 py-2 text-sm font-semibold text-navy-700 dark:text-white hover:bg-surface-100 dark:hover:bg-navy-700">Sign in</button>
                <button onClick={() => navigate('/signup/student')} className="rounded-xl bg-teal-500 hover:bg-teal-600 text-white px-4 py-2 text-sm font-semibold shadow-sm transition">Get started</button>
              </div>
            )}
          </nav>

          <button className="md:hidden p-2 rounded-lg text-navy-700 dark:text-white" onClick={() => setOpen(!open)} aria-label="Menu">
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>

      {/* mobile nav */}
      {open && (
        <div className="md:hidden fixed inset-x-0 top-16 z-40 bg-white dark:bg-navy-800 border-b border-surface-200 dark:border-navy-700 shadow-pop animate-fade-up">
          <nav className="p-3 flex flex-col gap-1">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} onClick={() => setOpen(false)} className={linkCls} end={l.to === '/'}>
                <l.icon size={17} /> {l.label}
              </NavLink>
            ))}
            {profile ? (
              <button
                onClick={async () => { await signOut(); navigate('/'); setOpen(false); }}
                className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
              >
                <LogOut size={17} /> Log out
              </button>
            ) : (
              <>
                <NavLink to="/login" onClick={() => setOpen(false)} className={linkCls}>Sign in</NavLink>
                <NavLink to="/signup/student" onClick={() => setOpen(false)} className={linkCls}>Get started</NavLink>
              </>
            )}
          </nav>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-8 pb-24 animate-page-enter" key={location.pathname}>
        {profile && greeting && (
          <div className="mb-5 animate-fade-up">
            <p className="font-display text-lg font-bold text-navy-900 dark:text-white">{greeting}, {profile.full_name?.split(' ')[0] || profile.society_name || 'there'}! 👋</p>
            <p className="text-xs text-surface-500 dark:text-surface-400">Glad to see you back on UniPass.</p>
          </div>
        )}
        <Outlet />
      </main>

      <footer className="border-t border-surface-200 dark:border-navy-700 mt-8">
        <div className="mx-auto max-w-6xl px-4 py-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <img src="/logo.svg" alt="" className="h-5 w-5 opacity-70" />
            <span className="text-xs text-surface-500 dark:text-surface-400">UniPass — digital event ticketing for universities in Pakistan</span>
          </div>
          <p className="text-[11px] text-surface-400 dark:text-navy-500">Secure bookings · QR gate entry · Instant refunds</p>
        </div>
      </footer>
    </div>
  );
}
