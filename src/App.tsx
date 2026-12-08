import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import AppLayout from '@/layouts/AppLayout';
import Discover from '@/pages/Discover';
import EventDetail from '@/pages/EventDetail';
import Login from '@/pages/Login';
import StudentSignup from '@/pages/StudentSignup';
import OrganizerSignup from '@/pages/OrganizerSignup';
import VerificationPending from '@/pages/VerificationPending';
import MyTickets from '@/pages/MyTickets';
import Transactions from '@/pages/Transactions';
import GateScanner from '@/pages/GateScanner';
import Feedback from '@/pages/Feedback';
import OrganizerDashboard from '@/pages/OrganizerDashboard';
import AdminPanel from '@/pages/AdminPanel';
import { Spinner } from '@/components/ui';
import type { Role } from '@/lib/types';

function Protected({ children, roles }: { children: React.ReactNode; roles?: Role[] }) {
  const { sessionReady, profile } = useAuth();
  const location = useLocation();

  if (!sessionReady) return <Spinner label="Checking your session…" />;
  if (!profile) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (roles && !roles.includes(profile.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<Discover />} />
            <Route path="/events/:id" element={<EventDetail />} />
            <Route path="/events/:eventId/feedback" element={<Feedback />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup/student" element={<StudentSignup />} />
            <Route path="/signup/organizer" element={<OrganizerSignup />} />
            <Route path="/verification-pending" element={
              <Protected><VerificationPending /></Protected>
            } />
            <Route path="/tickets" element={<Protected roles={['student']}><MyTickets /></Protected>} />
            <Route path="/transactions" element={<Protected roles={['student']}><Transactions /></Protected>} />
            <Route path="/organizer" element={<Protected roles={['organizer']}><OrganizerDashboard /></Protected>} />
            <Route path="/organizer/scanner" element={<Protected roles={['organizer']}><GateScanner /></Protected>} />
            <Route path="/admin" element={<Protected roles={['super_admin']}><AdminPanel /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
