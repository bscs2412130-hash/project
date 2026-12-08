/*
# UniPass core tables

1. New Tables
- `universities`, `event_categories`, `profiles`, `events`, `bookings`, `tickets`,
  `payments`, `refunds`, `complimentary_tickets`, `attendance_scans`, `feedback`,
  `notifications`, `admin_approvals`

2. Security
- RLS on every table; public read for universities/categories/published events;
  owner-scoped policies elsewhere; organizer management of own events;
  explicit grants for anon/authenticated.

3. Notes
- tickets.qr_token unique random token for QR payloads.
- handle_new_user trigger auto-creates a pending student profile on signup.
- my_role() is a SECURITY DEFINER helper to avoid recursive RLS on profiles.
*/

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ========= universities =========
CREATE TABLE IF NOT EXISTS public.universities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  email_domains text[] NOT NULL DEFAULT '{}',
  logo_url text,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ========= event categories =========
CREATE TABLE IF NOT EXISTS public.event_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ========= profiles =========
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.user_role NOT NULL DEFAULT 'student',
  status public.profile_status NOT NULL DEFAULT 'pending',
  full_name text,
  student_id text,
  university_id uuid REFERENCES public.universities(id),
  society_name text,
  contact_person text,
  avatar_url text,
  student_card_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_university ON public.profiles(university_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, role, status, full_name)
  VALUES (NEW.id, 'student', 'pending', COALESCE(NEW.raw_user_meta_data->>'full_name', ''));
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ========= events =========
CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id uuid NOT NULL REFERENCES public.profiles(id),
  university_id uuid NOT NULL REFERENCES public.universities(id),
  category_id uuid REFERENCES public.event_categories(id),
  name text NOT NULL,
  description text,
  cover_url text,
  event_type public.event_type NOT NULL DEFAULT 'university_hosted',
  status public.event_status NOT NULL DEFAULT 'draft',
  venue text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  ticket_price numeric(12,2) NOT NULL DEFAULT 0 CHECK (ticket_price >= 0),
  total_capacity integer NOT NULL CHECK (total_capacity > 0),
  booked_seats integer NOT NULL DEFAULT 0 CHECK (booked_seats >= 0),
  scanned_seats integer NOT NULL DEFAULT 0 CHECK (scanned_seats >= 0),
  booking_deadline timestamptz NOT NULL,
  cancellation_cutoff timestamptz NOT NULL,
  entry_sop text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT booking_deadline_before_start CHECK (booking_deadline <= starts_at),
  CONSTRAINT cancellation_cutoff_before_start CHECK (cancellation_cutoff <= starts_at)
);

CREATE INDEX IF NOT EXISTS idx_events_university ON public.events(university_id);
CREATE INDEX IF NOT EXISTS idx_events_starts_at ON public.events(starts_at);
CREATE INDEX IF NOT EXISTS idx_events_status ON public.events(status);
CREATE INDEX IF NOT EXISTS idx_events_organizer ON public.events(organizer_id);

-- ========= bookings =========
CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code text NOT NULL UNIQUE,
  student_id uuid NOT NULL REFERENCES public.profiles(id),
  event_id uuid NOT NULL REFERENCES public.events(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  total_amount numeric(12,2) NOT NULL CHECK (total_amount >= 0),
  status public.booking_status NOT NULL DEFAULT 'pending_payment',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bookings_student ON public.bookings(student_id);
CREATE INDEX IF NOT EXISTS idx_bookings_event ON public.bookings(event_id);

-- ========= tickets =========
CREATE TABLE IF NOT EXISTS public.tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code text NOT NULL UNIQUE,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id),
  attendee_id uuid REFERENCES public.profiles(id),
  qr_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(24), 'hex'),
  seat_number integer,
  is_complimentary boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','used','cancelled','refunded')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tickets_booking ON public.tickets(booking_id);
CREATE INDEX IF NOT EXISTS idx_tickets_event ON public.tickets(event_id);

-- ========= payments =========
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id),
  student_id uuid NOT NULL REFERENCES public.profiles(id),
  transaction_id text NOT NULL UNIQUE,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  method text NOT NULL CHECK (method IN ('jazzcash','easypaisa','card')),
  status public.payment_status NOT NULL DEFAULT 'pending',
  gateway_ref text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_student ON public.payments(student_id);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON public.payments(booking_id);

-- ========= refunds =========
CREATE TABLE IF NOT EXISTS public.refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id),
  payment_id uuid NOT NULL REFERENCES public.payments(id),
  student_id uuid NOT NULL REFERENCES public.profiles(id),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status public.refund_status NOT NULL DEFAULT 'pending',
  gateway_ref text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_refunds_student ON public.refunds(student_id);
CREATE INDEX IF NOT EXISTS idx_refunds_booking ON public.refunds(booking_id);

-- ========= complimentary tickets =========
CREATE TABLE IF NOT EXISTS public.complimentary_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id),
  issued_by uuid NOT NULL REFERENCES public.profiles(id),
  guest_name text NOT NULL,
  guest_phone text,
  guest_student_id text,
  guest_photo_url text,
  reason text NOT NULL CHECK (reason IN ('faculty','vip','sponsor','special_invitation')),
  ticket_id uuid REFERENCES public.tickets(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comp_event ON public.complimentary_tickets(event_id);

-- ========= attendance scans =========
CREATE TABLE IF NOT EXISTS public.attendance_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL UNIQUE REFERENCES public.tickets(id),
  event_id uuid NOT NULL REFERENCES public.events(id),
  scanned_by uuid REFERENCES public.profiles(id),
  scanned_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scans_event ON public.attendance_scans(event_id);

-- ========= feedback =========
CREATE TABLE IF NOT EXISTS public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id),
  student_id uuid NOT NULL REFERENCES public.profiles(id),
  vibe_rating integer NOT NULL CHECK (vibe_rating BETWEEN 1 AND 5),
  ambience_rating integer NOT NULL CHECK (ambience_rating BETWEEN 1 AND 5),
  overall_rating integer NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
  suggestion text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_feedback_event ON public.feedback(event_id);

-- ========= notifications (log-based, idempotent sends) =========
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id),
  event_id uuid REFERENCES public.events(id),
  kind text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('email','whatsapp')),
  recipient text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe
ON public.notifications (kind, channel, recipient, COALESCE(event_id::text, 'none'));

-- ========= admin approvals =========
CREATE TABLE IF NOT EXISTS public.admin_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('pending','approved','rejected')),
  decided_by uuid REFERENCES public.profiles(id),
  decided_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ========= updated_at trigger =========
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_profiles_updated ON public.profiles;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_events_updated ON public.events;
CREATE TRIGGER trg_events_updated BEFORE UPDATE ON public.events
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_bookings_updated ON public.bookings;
CREATE TRIGGER trg_bookings_updated BEFORE UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ========= helper: caller role (SECURITY DEFINER avoids RLS recursion) =========
CREATE OR REPLACE FUNCTION public.my_role() RETURNS public.user_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

-- ========= RLS =========
ALTER TABLE public.universities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complimentary_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_approvals ENABLE ROW LEVEL SECURITY;

-- universities
DROP POLICY IF EXISTS "public read universities" ON public.universities;
CREATE POLICY "public read universities" ON public.universities
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin insert universities" ON public.universities;
CREATE POLICY "admin insert universities" ON public.universities
FOR INSERT TO authenticated
WITH CHECK (public.my_role() = 'super_admin');

DROP POLICY IF EXISTS "admin update universities" ON public.universities;
CREATE POLICY "admin update universities" ON public.universities
FOR UPDATE TO authenticated
USING (public.my_role() = 'super_admin')
WITH CHECK (public.my_role() = 'super_admin');

-- categories
DROP POLICY IF EXISTS "public read categories" ON public.event_categories;
CREATE POLICY "public read categories" ON public.event_categories
FOR SELECT TO anon, authenticated USING (true);

-- profiles
DROP POLICY IF EXISTS "profiles read" ON public.profiles;
CREATE POLICY "profiles read" ON public.profiles
FOR SELECT TO authenticated
USING (
  id = auth.uid()
  OR public.my_role() IN ('super_admin','organizer')
);

DROP POLICY IF EXISTS "profiles insert self" ON public.profiles;
CREATE POLICY "profiles insert self" ON public.profiles
FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "profiles update self" ON public.profiles;
CREATE POLICY "profiles update self" ON public.profiles
FOR UPDATE TO authenticated
USING (id = auth.uid())
WITH CHECK (
  id = auth.uid()
  AND role = (SELECT p2.role FROM public.profiles p2 WHERE p2.id = auth.uid())
  AND status = (SELECT p3.status FROM public.profiles p3 WHERE p3.id = auth.uid())
);

-- events
DROP POLICY IF EXISTS "events read" ON public.events;
CREATE POLICY "events read" ON public.events
FOR SELECT TO anon, authenticated
USING (
  status IN ('published','completed')
  OR organizer_id = auth.uid()
  OR public.my_role() = 'super_admin'
);

DROP POLICY IF EXISTS "organizer insert own events" ON public.events;
CREATE POLICY "organizer insert own events" ON public.events
FOR INSERT TO authenticated
WITH CHECK (
  organizer_id = auth.uid()
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'organizer' AND p.status = 'active')
);

DROP POLICY IF EXISTS "organizer update own events" ON public.events;
CREATE POLICY "organizer update own events" ON public.events
FOR UPDATE TO authenticated
USING (organizer_id = auth.uid())
WITH CHECK (organizer_id = auth.uid());

-- bookings
DROP POLICY IF EXISTS "bookings read" ON public.bookings;
CREATE POLICY "bookings read" ON public.bookings
FOR SELECT TO authenticated
USING (
  student_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.events e WHERE e.id = bookings.event_id AND e.organizer_id = auth.uid())
  OR public.my_role() = 'super_admin'
);

DROP POLICY IF EXISTS "bookings insert own" ON public.bookings;
CREATE POLICY "bookings insert own" ON public.bookings
FOR INSERT TO authenticated
WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "bookings update own" ON public.bookings;
CREATE POLICY "bookings update own" ON public.bookings
FOR UPDATE TO authenticated
USING (student_id = auth.uid())
WITH CHECK (student_id = auth.uid());

-- tickets
DROP POLICY IF EXISTS "tickets read" ON public.tickets;
CREATE POLICY "tickets read" ON public.tickets
FOR SELECT TO authenticated
USING (
  attendee_id = auth.uid()
  OR booking_id IN (SELECT id FROM public.bookings WHERE student_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.events e WHERE e.id = tickets.event_id AND e.organizer_id = auth.uid())
  OR public.my_role() = 'super_admin'
);

DROP POLICY IF EXISTS "tickets insert" ON public.tickets;
CREATE POLICY "tickets insert" ON public.tickets
FOR INSERT TO authenticated
WITH CHECK (
  booking_id IN (SELECT id FROM public.bookings WHERE student_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.events e WHERE e.id = tickets.event_id AND e.organizer_id = auth.uid())
);

DROP POLICY IF EXISTS "organizer update own event tickets" ON public.tickets;
CREATE POLICY "organizer update own event tickets" ON public.tickets
FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.events e WHERE e.id = tickets.event_id AND e.organizer_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.events e WHERE e.id = tickets.event_id AND e.organizer_id = auth.uid()));

-- payments
DROP POLICY IF EXISTS "payments read" ON public.payments;
CREATE POLICY "payments read" ON public.payments
FOR SELECT TO authenticated
USING (
  student_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.bookings b
    JOIN public.events e ON e.id = b.event_id
    WHERE b.id = payments.booking_id AND e.organizer_id = auth.uid()
  )
  OR public.my_role() = 'super_admin'
);

DROP POLICY IF EXISTS "payments insert own" ON public.payments;
CREATE POLICY "payments insert own" ON public.payments
FOR INSERT TO authenticated
WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "payments update own" ON public.payments;
CREATE POLICY "payments update own" ON public.payments
FOR UPDATE TO authenticated
USING (student_id = auth.uid())
WITH CHECK (student_id = auth.uid());

-- refunds
DROP POLICY IF EXISTS "refunds read" ON public.refunds;
CREATE POLICY "refunds read" ON public.refunds
FOR SELECT TO authenticated
USING (
  student_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.bookings b
    JOIN public.events e ON e.id = b.event_id
    WHERE b.id = refunds.booking_id AND e.organizer_id = auth.uid()
  )
  OR public.my_role() = 'super_admin'
);

DROP POLICY IF EXISTS "refunds insert own" ON public.refunds;
CREATE POLICY "refunds insert own" ON public.refunds
FOR INSERT TO authenticated
WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "refunds update own" ON public.refunds;
CREATE POLICY "refunds update own" ON public.refunds
FOR UPDATE TO authenticated
USING (student_id = auth.uid())
WITH CHECK (student_id = auth.uid());

-- complimentary tickets
DROP POLICY IF EXISTS "comp read" ON public.complimentary_tickets;
CREATE POLICY "comp read" ON public.complimentary_tickets
FOR SELECT TO authenticated
USING (
  issued_by = auth.uid()
  OR EXISTS (SELECT 1 FROM public.events e WHERE e.id = complimentary_tickets.event_id AND e.organizer_id = auth.uid())
  OR public.my_role() = 'super_admin'
);

DROP POLICY IF EXISTS "comp insert" ON public.complimentary_tickets;
CREATE POLICY "comp insert" ON public.complimentary_tickets
FOR INSERT TO authenticated
WITH CHECK (
  issued_by = auth.uid()
  AND EXISTS (SELECT 1 FROM public.events e WHERE e.id = complimentary_tickets.event_id AND e.organizer_id = auth.uid())
);

-- scans
DROP POLICY IF EXISTS "scans read" ON public.attendance_scans;
CREATE POLICY "scans read" ON public.attendance_scans
FOR SELECT TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.events e WHERE e.id = attendance_scans.event_id AND e.organizer_id = auth.uid())
  OR public.my_role() = 'super_admin'
);

DROP POLICY IF EXISTS "scans insert" ON public.attendance_scans;
CREATE POLICY "scans insert" ON public.attendance_scans
FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM public.events e WHERE e.id = attendance_scans.event_id AND e.organizer_id = auth.uid())
);

-- feedback
DROP POLICY IF EXISTS "feedback read" ON public.feedback;
CREATE POLICY "feedback read" ON public.feedback
FOR SELECT TO authenticated
USING (
  student_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.events e WHERE e.id = feedback.event_id AND e.organizer_id = auth.uid())
  OR public.my_role() = 'super_admin'
);

DROP POLICY IF EXISTS "feedback insert own" ON public.feedback;
CREATE POLICY "feedback insert own" ON public.feedback
FOR INSERT TO authenticated
WITH CHECK (
  student_id = auth.uid()
  AND EXISTS (
    SELECT 1
    FROM public.attendance_scans s
    JOIN public.tickets t ON t.id = s.ticket_id
    JOIN public.bookings b ON b.id = t.booking_id
    WHERE b.event_id = feedback.event_id AND b.student_id = auth.uid()
  )
);

-- notifications
DROP POLICY IF EXISTS "notifications read own" ON public.notifications;
CREATE POLICY "notifications read own" ON public.notifications
FOR SELECT TO authenticated USING (user_id = auth.uid());

-- admin approvals
DROP POLICY IF EXISTS "approvals read" ON public.admin_approvals;
CREATE POLICY "approvals read" ON public.admin_approvals
FOR SELECT TO authenticated
USING (profile_id = auth.uid() OR public.my_role() = 'super_admin');

DROP POLICY IF EXISTS "approvals admin insert" ON public.admin_approvals;
CREATE POLICY "approvals admin insert" ON public.admin_approvals
FOR INSERT TO authenticated
WITH CHECK (public.my_role() = 'super_admin');

DROP POLICY IF EXISTS "approvals admin update" ON public.admin_approvals;
CREATE POLICY "approvals admin update" ON public.admin_approvals
FOR UPDATE TO authenticated
USING (public.my_role() = 'super_admin')
WITH CHECK (public.my_role() = 'super_admin');

-- ========= grants =========
GRANT SELECT ON public.universities, public.event_categories TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.tickets TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.payments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.refunds TO authenticated;
GRANT SELECT, INSERT ON public.complimentary_tickets TO authenticated;
GRANT SELECT, INSERT ON public.attendance_scans TO authenticated;
GRANT SELECT, INSERT ON public.feedback TO authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.admin_approvals TO authenticated;