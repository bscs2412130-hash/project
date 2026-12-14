/*
# Trust, enforcement and communication layer (retry after dropping old signatures)

1. New columns
- `profiles.gender` ('male'|'female'), `profiles.suspended_until`, `profiles.suspension_reason`,
  `profiles.pending_avatar_path`, `profiles.pending_student_document_path`, `profiles.pending_identity_document_type`.
- `events.gender_restriction` ('all'|'female', default 'all').
- `attendance_scans.gate_label`.

2. Constraint change
- `tickets.status` now also allows 'revoked'.

3. New table
- `student_reports` (complaint/suggestion from ticket buyers). RLS read; inserts via RPC only.

4. Function changes
- `create_booking`: blocks suspended/unapproved accounts and males on females-only events.
- `cancel_booking_with_refund`: <24h before start → 50% penalty; <6h → blocked; admin cancels always full.
- `scan_ticket`: gate label param, returns gender/university/photo path, blocks check-in >30min before start, rejects revoked.
- `submit_student_verification`: + gender param.
- `admin_review_student`: approve promotes pending docs; reject cancels future bookings with full refunds.
- New: `admin_delete_student`, `suspend_student`, `revoke_ticket`, `submit_avatar_update`, `submit_report`.

5. Security
- RLS on student_reports; new RPCs revoked from PUBLIC/anon, granted to authenticated with in-function checks.
*/

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS gender text CHECK (gender IN ('male','female'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspended_until timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspension_reason text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS pending_avatar_path text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS pending_student_document_path text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS pending_identity_document_type text CHECK (pending_identity_document_type IN ('student_id_card','cnic'));
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS gender_restriction text NOT NULL DEFAULT 'all' CHECK (gender_restriction IN ('all','female'));
ALTER TABLE public.attendance_scans ADD COLUMN IF NOT EXISTS gate_label text;

ALTER TABLE public.tickets DROP CONSTRAINT IF EXISTS tickets_status_check;
ALTER TABLE public.tickets ADD CONSTRAINT tickets_status_check CHECK (status IN ('valid','used','cancelled','refunded','revoked'));

CREATE TABLE IF NOT EXISTS public.student_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid REFERENCES public.events(id),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('complaint','suggestion')),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reports_event ON public.student_reports(event_id);
CREATE INDEX IF NOT EXISTS idx_reports_student ON public.student_reports(student_id);

ALTER TABLE public.student_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reports read stakeholder" ON public.student_reports;
CREATE POLICY "reports read stakeholder" ON public.student_reports
FOR SELECT TO authenticated
USING (
  student_id = auth.uid()
  OR (event_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.events e WHERE e.id = student_reports.event_id AND e.organizer_id = auth.uid()))
  OR public.my_role() = 'super_admin'
);

GRANT SELECT ON public.student_reports TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.student_reports FROM authenticated;

CREATE OR REPLACE FUNCTION public.create_booking(p_event_id uuid, p_quantity integer)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student uuid := auth.uid();
  v_event public.events;
  v_booking public.bookings;
  v_profile public.profiles;
  v_code text;
  i integer;
  v_price numeric;
  v_total numeric;
BEGIN
  IF v_student IS NULL THEN
    RETURN json_build_object('error', 'not_authenticated');
  END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 10 THEN
    RETURN json_build_object('error', 'invalid_quantity');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_student;
  IF v_profile.status <> 'active' THEN RETURN json_build_object('error','account_not_approved'); END IF;
  IF v_profile.suspended_until IS NOT NULL AND v_profile.suspended_until > now() THEN
    RETURN json_build_object('error','account_suspended', 'until', v_profile.suspended_until);
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RETURN json_build_object('error','event_not_found'); END IF;
  IF v_event.status <> 'published' THEN RETURN json_build_object('error','event_not_available'); END IF;
  IF now() > v_event.booking_deadline THEN RETURN json_build_object('error','booking_deadline_passed'); END IF;
  IF v_event.starts_at < now() THEN RETURN json_build_object('error','event_started'); END IF;
  IF v_event.gender_restriction = 'female' AND v_profile.gender IS DISTINCT FROM 'female' THEN
    RETURN json_build_object('error','gender_restricted');
  END IF;

  v_price := v_event.ticket_price;
  v_total := v_price * p_quantity;

  UPDATE public.events
  SET booked_seats = booked_seats + p_quantity
  WHERE id = p_event_id
    AND status = 'published'
    AND (booked_seats + p_quantity) <= total_capacity;
  IF NOT FOUND THEN RETURN json_build_object('error','sold_out'); END IF;

  v_code := 'BK-' || upper(substr(md5(random()::text), 1, 8));
  INSERT INTO public.bookings (booking_code, student_id, event_id, quantity, total_amount, status)
  VALUES (v_code, v_student, p_event_id, p_quantity, v_total,
          CASE WHEN v_total = 0 THEN 'confirmed'::public.booking_status ELSE 'pending_payment'::public.booking_status END)
  RETURNING * INTO v_booking;

  FOR i IN 1..p_quantity LOOP
    INSERT INTO public.tickets (ticket_code, booking_id, event_id, attendee_id, seat_number, is_complimentary, status)
    VALUES (
      'TK-' || upper(substr(md5(random()::text || i::text), 1, 8)),
      v_booking.id, p_event_id, v_student, i, false, 'valid'
    );
  END LOOP;

  RETURN json_build_object(
    'booking_id', v_booking.id,
    'booking_code', v_booking.booking_code,
    'amount', v_booking.total_amount,
    'confirmed', v_booking.status = 'confirmed'
  );
END $$;

CREATE OR REPLACE FUNCTION public.cancel_booking_with_refund(p_booking_id uuid, p_refund_method text, p_refund_account text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student uuid := auth.uid();
  v_booking public.bookings;
  v_event public.events;
  v_payment public.payments;
  v_refund_id uuid;
  v_hours numeric;
  v_ratio numeric;
  v_amount numeric;
  v_is_admin boolean;
BEGIN
  IF v_student IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id AND student_id = v_student;
  IF NOT FOUND THEN RETURN json_build_object('error','booking_not_found'); END IF;
  IF v_booking.status NOT IN ('pending_payment','confirmed') THEN
    RETURN json_build_object('error','not_cancellable');
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = v_booking.event_id;
  SELECT public.my_role() = 'super_admin' INTO v_is_admin;

  IF NOT v_is_admin THEN
    IF v_event.cancellation_cutoff < now() THEN
      RETURN json_build_object('error','cancellation_cutoff_passed');
    END IF;
    v_hours := EXTRACT(EPOCH FROM (v_event.starts_at - now())) / 3600.0;
    IF v_hours < 6 THEN
      RETURN json_build_object('error','cancellation_window_closed');
    END IF;
    v_ratio := CASE WHEN v_hours < 24 THEN 0.5 ELSE 1.0 END;
  ELSE
    v_ratio := 1.0;
  END IF;

  UPDATE public.bookings SET status = 'cancelled' WHERE id = v_booking.id;
  UPDATE public.tickets SET status = 'cancelled' WHERE booking_id = v_booking.id AND status = 'valid';
  UPDATE public.events SET booked_seats = GREATEST(booked_seats - v_booking.quantity, 0) WHERE id = v_booking.event_id;

  SELECT * INTO v_payment FROM public.payments
  WHERE booking_id = v_booking.id AND status = 'success'
  ORDER BY created_at DESC LIMIT 1;

  IF FOUND AND v_payment.amount > 0 THEN
    IF p_refund_method IS NULL OR p_refund_account IS NULL OR btrim(p_refund_account) = '' THEN
      RETURN json_build_object('error','refund_destination_required');
    END IF;
    IF p_refund_method NOT IN ('jazzcash','easypaisa','bank') THEN
      RETURN json_build_object('error','invalid_refund_method');
    END IF;
    IF p_refund_method IN ('jazzcash','easypaisa') AND p_refund_account !~ '^03[0-9]{9}$' THEN
      RETURN json_build_object('error','invalid_refund_account');
    END IF;
    IF p_refund_method = 'bank' AND p_refund_account !~ '^[A-Za-z0-9]{6,34}$' THEN
      RETURN json_build_object('error','invalid_refund_account');
    END IF;

    v_amount := round(v_payment.amount * v_ratio, 2);
    INSERT INTO public.refunds (booking_id, payment_id, student_id, amount, status, refund_method, refund_account_last4)
    VALUES (v_booking.id, v_payment.id, v_student, v_amount, 'pending', p_refund_method, right(p_refund_account, 4))
    RETURNING id INTO v_refund_id;

    PERFORM public.process_refund(v_refund_id);
    RETURN json_build_object('success', true, 'refund_initiated', true, 'refund_amount', v_amount);
  END IF;

  RETURN json_build_object('success', true, 'refund_initiated', false, 'refund_amount', 0);
END $$;

CREATE OR REPLACE FUNCTION public.cancel_booking(p_booking_id uuid)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN public.cancel_booking_with_refund(p_booking_id, NULL, NULL);
END $$;

CREATE OR REPLACE FUNCTION public.scan_ticket(p_event_id uuid, p_qr_token text, p_scanned_by uuid, p_gate_label text DEFAULT NULL)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ticket public.tickets;
  v_booking public.bookings;
  v_profile public.profiles;
  v_event public.events;
  v_already boolean;
BEGIN
  IF p_event_id IS NULL OR p_qr_token IS NULL THEN
    RETURN json_build_object('ok', false, 'reason', 'invalid_payload');
  END IF;

  SELECT * INTO v_ticket FROM public.tickets WHERE qr_token = p_qr_token;
  IF NOT FOUND THEN RETURN json_build_object('ok', false, 'reason', 'ticket_not_found'); END IF;

  IF v_ticket.event_id <> p_event_id THEN RETURN json_build_object('ok', false, 'reason', 'wrong_event'); END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;

  IF now() < v_event.starts_at - interval '30 minutes' THEN
    RETURN json_build_object('ok', false, 'reason', 'checkin_not_open', 'event_starts_at', v_event.starts_at);
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.attendance_scans WHERE ticket_id = v_ticket.id
  ) INTO v_already;
  IF v_already THEN RETURN json_build_object('ok', false, 'reason', 'duplicate_scan'); END IF;

  IF v_ticket.status = 'cancelled' THEN RETURN json_build_object('ok', false, 'reason', 'ticket_cancelled'); END IF;
  IF v_ticket.status = 'revoked' THEN RETURN json_build_object('ok', false, 'reason', 'ticket_revoked'); END IF;
  IF v_ticket.status = 'refunded' THEN RETURN json_build_object('ok', false, 'reason', 'ticket_refunded'); END IF;
  IF v_ticket.status = 'used' THEN RETURN json_build_object('ok', false, 'reason', 'duplicate_scan'); END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = v_ticket.booking_id;
  IF v_booking.status IN ('cancelled','refunded') THEN
    RETURN json_build_object('ok', false, 'reason', 'booking_cancelled');
  END IF;

  BEGIN
    INSERT INTO public.attendance_scans (ticket_id, event_id, scanned_by, gate_label)
    VALUES (v_ticket.id, p_event_id, p_scanned_by, p_gate_label);
  EXCEPTION WHEN unique_violation THEN
    RETURN json_build_object('ok', false, 'reason', 'duplicate_scan');
  END;

  UPDATE public.tickets SET status = 'used' WHERE id = v_ticket.id;
  UPDATE public.events SET scanned_seats = scanned_seats + 1 WHERE id = p_event_id;

  SELECT * INTO v_profile FROM public.profiles WHERE id = COALESCE(v_ticket.attendee_id, v_booking.student_id);

  RETURN json_build_object(
    'ok', true,
    'ticket_code', v_ticket.ticket_code,
    'seat', v_ticket.seat_number,
    'is_complimentary', v_ticket.is_complimentary,
    'student_name', v_profile.full_name,
    'student_photo_path', v_profile.avatar_path,
    'student_code', v_profile.student_id,
    'student_gender', v_profile.gender,
    'university', (SELECT u.name FROM public.universities u WHERE u.id = v_profile.university_id),
    'event_starts_at', v_event.starts_at
  );
END $$;

DROP FUNCTION IF EXISTS public.submit_student_verification(text, text, uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.submit_student_verification(
  p_full_name text, p_student_id text, p_university_id uuid,
  p_avatar_path text, p_student_document_path text, p_identity_document_type text,
  p_gender text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_doc text := COALESCE(p_identity_document_type, 'student_id_card');
BEGIN
  IF v_uid IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;
  IF p_avatar_path IS NULL OR p_avatar_path NOT LIKE v_uid::text || '/avatar.%' THEN
    RETURN json_build_object('error','invalid_avatar_path');
  END IF;
  IF p_student_document_path IS NULL OR p_student_document_path NOT LIKE v_uid::text || '/student-card.%' THEN
    RETURN json_build_object('error','invalid_document_path');
  END IF;
  IF v_doc NOT IN ('student_id_card','cnic') THEN RETURN json_build_object('error','invalid_document_type'); END IF;
  IF p_gender IS NOT NULL AND p_gender NOT IN ('male','female') THEN RETURN json_build_object('error','invalid_gender'); END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'student-docs' AND name = p_avatar_path)
     OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'student-docs' AND name = p_student_document_path) THEN
    RETURN json_build_object('error','upload_missing');
  END IF;

  UPDATE public.profiles SET
    full_name = p_full_name,
    student_id = p_student_id,
    university_id = p_university_id,
    gender = COALESCE(p_gender, gender),
    avatar_path = p_avatar_path,
    student_document_path = p_student_document_path,
    identity_document_type = v_doc,
    pending_avatar_path = NULL,
    pending_student_document_path = NULL,
    pending_identity_document_type = NULL,
    status = 'pending'
  WHERE id = v_uid;

  INSERT INTO public.admin_approvals (profile_id, decision)
  VALUES (v_uid, 'pending')
  ON CONFLICT (profile_id) DO UPDATE SET decision = 'pending', decided_at = NULL, notes = NULL;

  RETURN json_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.submit_avatar_update(p_avatar_path text, p_student_document_path text, p_identity_document_type text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;
  IF p_avatar_path IS NULL OR p_avatar_path NOT LIKE v_uid::text || '/avatar.%' THEN
    RETURN json_build_object('error','invalid_avatar_path');
  END IF;
  IF p_student_document_path IS NULL OR p_student_document_path NOT LIKE v_uid::text || '/student-card.%' THEN
    RETURN json_build_object('error','invalid_document_path');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'student-docs' AND name = p_avatar_path)
     OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'student-docs' AND name = p_student_document_path) THEN
    RETURN json_build_object('error','upload_missing');
  END IF;

  UPDATE public.profiles SET
    pending_avatar_path = p_avatar_path,
    pending_student_document_path = p_student_document_path,
    pending_identity_document_type = COALESCE(p_identity_document_type, 'student_id_card')
  WHERE id = v_uid;

  RETURN json_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_review_student(p_profile_id uuid, p_status text, p_notes text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_booking public.bookings;
  v_payment public.payments;
  v_refund_id uuid;
BEGIN
  IF v_admin IS NULL OR public.my_role() <> 'super_admin' THEN
    RETURN json_build_object('error','not_authorized');
  END IF;
  IF p_status NOT IN ('active','rejected','suspended','pending') THEN
    RETURN json_build_object('error','invalid_status');
  END IF;
  IF p_status = 'rejected' AND (p_notes IS NULL OR btrim(p_notes) = '') THEN
    RETURN json_build_object('error','notes_required');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_profile_id) THEN
    RETURN json_build_object('error','not_found');
  END IF;

  UPDATE public.profiles SET status = p_status::public.profile_status WHERE id = p_profile_id;

  IF p_status = 'active' THEN
    UPDATE public.profiles SET
      avatar_path = COALESCE(pending_avatar_path, avatar_path),
      student_document_path = COALESCE(pending_student_document_path, student_document_path),
      identity_document_type = COALESCE(pending_identity_document_type, identity_document_type),
      pending_avatar_path = NULL,
      pending_student_document_path = NULL,
      pending_identity_document_type = NULL,
      suspended_until = NULL,
      suspension_reason = NULL
    WHERE id = p_profile_id;
  END IF;

  IF p_status = 'rejected' THEN
    UPDATE public.profiles SET
      pending_avatar_path = NULL,
      pending_student_document_path = NULL,
      pending_identity_document_type = NULL
    WHERE id = p_profile_id;

    FOR v_booking IN
      SELECT b.* FROM public.bookings b
      JOIN public.events e ON e.id = b.event_id
      WHERE b.student_id = p_profile_id
        AND b.status IN ('confirmed','pending_payment')
        AND e.starts_at > now()
    LOOP
      UPDATE public.bookings SET status = 'cancelled' WHERE id = v_booking.id;
      UPDATE public.tickets SET status = 'cancelled' WHERE booking_id = v_booking.id AND status = 'valid';
      UPDATE public.events SET booked_seats = GREATEST(booked_seats - v_booking.quantity, 0) WHERE id = v_booking.event_id;

      SELECT * INTO v_payment FROM public.payments
      WHERE booking_id = v_booking.id AND status = 'success'
      ORDER BY created_at DESC LIMIT 1;
      IF FOUND AND v_payment.amount > 0 THEN
        INSERT INTO public.refunds (booking_id, payment_id, student_id, amount, status)
        VALUES (v_booking.id, v_payment.id, p_profile_id, v_payment.amount, 'pending')
        RETURNING id INTO v_refund_id;
        PERFORM public.process_refund(v_refund_id);
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.admin_approvals (profile_id, decision, decided_by, decided_at, notes)
  VALUES (p_profile_id, CASE WHEN p_status = 'active' THEN 'approved' WHEN p_status = 'rejected' THEN 'rejected' ELSE 'pending' END, v_admin, now(), p_notes)
  ON CONFLICT (profile_id) DO UPDATE SET
    decision = EXCLUDED.decision, decided_by = EXCLUDED.decided_by, decided_at = now(), notes = EXCLUDED.notes;

  RETURN json_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_delete_student(p_profile_id uuid)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.my_role() <> 'super_admin' THEN
    RETURN json_build_object('error','not_authorized');
  END IF;

  DELETE FROM public.attendance_scans
  WHERE ticket_id IN (
    SELECT t.id FROM public.tickets t JOIN public.bookings b ON b.id = t.booking_id WHERE b.student_id = p_profile_id
  );
  DELETE FROM public.refunds WHERE student_id = p_profile_id;
  DELETE FROM public.payments WHERE student_id = p_profile_id;
  DELETE FROM public.feedback WHERE student_id = p_profile_id;
  DELETE FROM public.notifications WHERE user_id = p_profile_id;
  DELETE FROM public.tickets WHERE booking_id IN (SELECT id FROM public.bookings WHERE student_id = p_profile_id);
  DELETE FROM public.bookings WHERE student_id = p_profile_id;
  DELETE FROM public.complimentary_tickets WHERE issued_by = p_profile_id;

  DELETE FROM auth.users WHERE id = p_profile_id;
  IF NOT FOUND THEN RETURN json_build_object('error','not_found'); END IF;

  RETURN json_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.suspend_student(p_profile_id uuid, p_hours integer, p_reason text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_role public.user_role;
BEGIN
  IF v_caller IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;
  SELECT role INTO v_role FROM public.profiles WHERE id = v_caller;
  IF v_role NOT IN ('super_admin','organizer') THEN RETURN json_build_object('error','not_authorized'); END IF;
  IF p_hours IS NULL OR p_hours < 1 OR p_hours > 8760 THEN RETURN json_build_object('error','invalid_duration'); END IF;
  IF v_role = 'organizer' AND NOT EXISTS (
    SELECT 1 FROM public.bookings b JOIN public.events e ON e.id = b.event_id
    WHERE b.student_id = p_profile_id AND e.organizer_id = v_caller
  ) THEN
    RETURN json_build_object('error','not_authorized');
  END IF;

  UPDATE public.profiles
  SET suspended_until = now() + make_interval(hours => p_hours),
      suspension_reason = NULLIF(btrim(COALESCE(p_reason, '')), '')
  WHERE id = p_profile_id;
  IF NOT FOUND THEN RETURN json_build_object('error','not_found'); END IF;

  INSERT INTO public.notifications (user_id, kind, channel, recipient, payload)
  VALUES (p_profile_id, 'student_suspended', 'email', p_profile_id::text,
          json_build_object('hours', p_hours, 'reason', p_reason))
  ON CONFLICT DO NOTHING;

  RETURN json_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.revoke_ticket(p_ticket_id uuid, p_reason text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_ticket public.tickets;
  v_role public.user_role;
  v_student uuid;
BEGIN
  IF v_caller IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;
  SELECT role INTO v_role FROM public.profiles WHERE id = v_caller;
  IF v_role NOT IN ('super_admin','organizer') THEN RETURN json_build_object('error','not_authorized'); END IF;

  SELECT * INTO v_ticket FROM public.tickets WHERE id = p_ticket_id;
  IF NOT FOUND THEN RETURN json_build_object('error','not_found'); END IF;

  IF v_role = 'organizer' AND NOT EXISTS (
    SELECT 1 FROM public.events WHERE id = v_ticket.event_id AND organizer_id = v_caller
  ) THEN
    RETURN json_build_object('error','not_authorized');
  END IF;

  UPDATE public.tickets SET status = 'revoked' WHERE id = p_ticket_id AND status IN ('valid','used');

  SELECT student_id INTO v_student FROM public.bookings WHERE id = v_ticket.booking_id;

  INSERT INTO public.notifications (user_id, kind, channel, recipient, payload)
  VALUES (COALESCE(v_ticket.attendee_id, v_student),
          'ticket_revoked', 'email', v_ticket.id::text,
          json_build_object('reason', p_reason, 'ticket_code', v_ticket.ticket_code))
  ON CONFLICT DO NOTHING;

  RETURN json_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.submit_report(p_event_id uuid, p_kind text, p_body text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;
  IF p_kind NOT IN ('complaint','suggestion') THEN RETURN json_build_object('error','invalid_kind'); END IF;
  IF p_body IS NULL OR btrim(p_body) = '' THEN RETURN json_build_object('error','empty_body'); END IF;
  IF p_event_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.student_id = v_uid AND b.event_id = p_event_id
      AND EXISTS (SELECT 1 FROM public.tickets t WHERE t.booking_id = b.id AND t.status IN ('valid','used','revoked'))
  ) THEN
    RETURN json_build_object('error','ticket_required');
  END IF;

  INSERT INTO public.student_reports (event_id, student_id, kind, body)
  VALUES (p_event_id, v_uid, p_kind, btrim(p_body));

  RETURN json_build_object('success', true);
END $$;

REVOKE EXECUTE ON FUNCTION public.create_booking(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking(uuid, integer) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.cancel_booking_with_refund(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_booking_with_refund(uuid, text, text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.cancel_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.scan_ticket(uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scan_ticket(uuid, text, uuid, text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.submit_student_verification(text, text, uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_student_verification(text, text, uuid, text, text, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.submit_avatar_update(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_avatar_update(text, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.admin_review_student(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_student(uuid, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.admin_delete_student(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_student(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.suspend_student(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.suspend_student(uuid, integer, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.revoke_ticket(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_ticket(uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.submit_report(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_report(uuid, text, text) TO authenticated;
