import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Home, Ticket, Compass, LayoutDashboard, ShieldCheck, Menu, X, LogOut, QrCode, CalendarClock, Receipt } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export default function AppLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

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
    `flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
      isActive
        ? 'bg-teal-500 text-white shadow-sm'
        : 'text-navy-600 dark:text-surface-200 hover:bg-surface-100 dark:hover:bg-navy-700'
    }`;

  return (
    <div className="min-h-screen bg-surface-100 dark:bg-navy-900 text-navy-900 dark:text-white">
      {/* top bar */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-navy-800/90 backdrop-blur border-b border-surface-200 dark:border-navy-700">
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
                <span className="text-sm font-semibold text-navy-800 dark:text-surface-100 hidden sm:block">
                  {profile.role === 'organizer' ? profile.society_name || 'Organizer' : profile.full_name || 'Account'}
                </span>
                <button
                  onClick={async () => { await signOut(); navigate('/'); }}
                  className="p-2.5 rounded-xl text-surface-500 hover:bg-surface-100 dark:hover:bg-navy-700 transition"
                  aria-label="Log out"
                >
                  <LogOut size={18} />
                </button>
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

      <main className="mx-auto max-w-6xl px-4 py-6 pb-24">
        <Outlet />
      </main>

      <footer className="border-t border-surface-200 dark:border-navy-700 py-6 text-center text-xs text-surface-500 dark:text-surface-400">
        UniPass — digital event ticketing for universities in Pakistan
      </footer>
    </div>
  );
}
