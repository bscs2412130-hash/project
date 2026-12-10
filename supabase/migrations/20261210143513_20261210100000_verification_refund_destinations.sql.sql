/*
# Add document review and refund destination support

1. Modified Tables
- `public.profiles`
  - `avatar_path`: private storage path for the profile photo.
  - `student_document_path`: private storage path for the submitted identity document.
  - `identity_document_type`: submitted document category, limited to student ID card or CNIC.
- `public.refunds`
  - `refund_method`: JazzCash, Easypaisa, or bank transfer destination.
  - `refund_account_last4`: masked account ending used for transaction history without storing the full destination.

2. New Functions
- `public.submit_student_verification(...)`: validates the authenticated student's document metadata and stores only private storage paths.
- `public.admin_review_student(...)`: lets a super admin approve or reject a student and records the review reason atomically.
- `public.cancel_booking_with_refund(...)`: cancels a booking and, for paid bookings, records the selected refund destination before processing the sandbox refund.

3. Security
- Student profile updates move through an authenticated, ownership-checked function instead of direct profile updates.
- Refund inserts and updates are server-controlled; students retain read access to their own refunds.
- Student documents remain in the private `student-docs` bucket. Owners, super admins, and organizers connected to an attendee's event may read the relevant private object.
- Storage limits are restricted to 5 MB and JPEG, PNG, or PDF uploads.
- Super-admin review notes are written server-side and can never be forged by a student.

4. Important Notes
- Full refund account numbers and card security codes are never stored.
- Card expiry and CVC are collected only for the sandbox payment screen and are not sent to the database.
- Existing profiles and refunds remain valid; their new fields stay null until the next relevant action.
*/

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_path text,
  ADD COLUMN IF NOT EXISTS student_document_path text,
  ADD COLUMN IF NOT EXISTS identity_document_type text;

ALTER TABLE public.refunds
  ADD COLUMN IF NOT EXISTS refund_method text,
  ADD COLUMN IF NOT EXISTS refund_account_last4 text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_identity_document_type_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_identity_document_type_check
      CHECK (identity_document_type IS NULL OR identity_document_type IN ('student_id_card', 'cnic'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'refunds_refund_method_check'
  ) THEN
    ALTER TABLE public.refunds
      ADD CONSTRAINT refunds_refund_method_check
      CHECK (refund_method IS NULL OR refund_method IN ('jazzcash', 'easypaisa', 'bank'));
  END IF;
END $$;

UPDATE storage.buckets
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'application/pdf']::text[]
WHERE id = 'student-docs';

DROP POLICY IF EXISTS "authenticated read student-docs" ON storage.objects;
CREATE POLICY "owner admin or event organizer read student-docs"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'student-docs'
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR public.my_role() = 'super_admin'
    OR EXISTS (
      SELECT 1
      FROM public.bookings b
      JOIN public.events e ON e.id = b.event_id
      WHERE b.student_id::text = (storage.foldername(name))[1]
        AND e.organizer_id = auth.uid()
    )
  )
);

REVOKE UPDATE ON public.profiles FROM authenticated;
REVOKE INSERT, UPDATE ON public.refunds FROM authenticated;
GRANT SELECT, INSERT ON public.profiles TO authenticated;
GRANT SELECT ON public.refunds TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_student_verification(
  p_full_name text,
  p_student_id text,
  p_university_id uuid,
  p_avatar_path text,
  p_student_document_path text,
  p_identity_document_type text
)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN json_build_object('error', 'not_authenticated');
  END IF;

  IF NULLIF(trim(p_full_name), '') IS NULL OR NULLIF(trim(p_student_id), '') IS NULL THEN
    RETURN json_build_object('error', 'required_fields');
  END IF;

  IF p_identity_document_type NOT IN ('student_id_card', 'cnic') THEN
    RETURN json_build_object('error', 'invalid_document_type');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.universities
    WHERE id = p_university_id AND is_active = true
  ) THEN
    RETURN json_build_object('error', 'invalid_university');
  END IF;

  IF p_avatar_path <> v_uid::text || '/avatar.jpg'
     AND p_avatar_path <> v_uid::text || '/avatar.png' THEN
    RETURN json_build_object('error', 'invalid_avatar_path');
  END IF;

  IF p_student_document_path <> v_uid::text || '/student-card.jpg'
     AND p_student_document_path <> v_uid::text || '/student-card.png'
     AND p_student_document_path <> v_uid::text || '/student-card.pdf' THEN
    RETURN json_build_object('error', 'invalid_document_path');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = 'student-docs'
      AND name = p_avatar_path
  ) OR NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = 'student-docs'
      AND name = p_student_document_path
  ) THEN
    RETURN json_build_object('error', 'documents_not_uploaded');
  END IF;

  UPDATE public.profiles
  SET full_name = trim(p_full_name),
      student_id = trim(p_student_id),
      university_id = p_university_id,
      avatar_path = p_avatar_path,
      student_document_path = p_student_document_path,
      identity_document_type = p_identity_document_type,
      avatar_url = NULL,
      student_card_url = NULL,
      status = 'pending'
  WHERE id = v_uid;

  RETURN json_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_review_student(
  p_profile_id uuid,
  p_status text,
  p_notes text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_notes text := NULLIF(trim(COALESCE(p_notes, '')), '');
BEGIN
  IF v_uid IS NULL OR public.my_role() <> 'super_admin' THEN
    RETURN json_build_object('error', 'not_authorized');
  END IF;

  IF p_status NOT IN ('active', 'rejected') THEN
    RETURN json_build_object('error', 'invalid_status');
  END IF;

  IF p_status = 'rejected' AND v_notes IS NULL THEN
    RETURN json_build_object('error', 'rejection_reason_required');
  END IF;

  UPDATE public.profiles
  SET status = p_status::public.profile_status
  WHERE id = p_profile_id AND role = 'student';

  IF NOT FOUND THEN
    RETURN json_build_object('error', 'student_not_found');
  END IF;

  INSERT INTO public.admin_approvals (profile_id, decision, decided_by, decided_at, notes)
  VALUES (p_profile_id, CASE WHEN p_status = 'active' THEN 'approved' ELSE 'rejected' END, v_uid, now(), v_notes)
  ON CONFLICT (profile_id) DO UPDATE SET
    decision = EXCLUDED.decision,
    decided_by = EXCLUDED.decided_by,
    decided_at = EXCLUDED.decided_at,
    notes = EXCLUDED.notes;

  RETURN json_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.cancel_booking_with_refund(
  p_booking_id uuid,
  p_refund_method text DEFAULT NULL,
  p_refund_account text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student uuid := auth.uid();
  v_booking public.bookings;
  v_event public.events;
  v_payment public.payments;
  v_refund_id uuid;
  v_account text;
  v_refund_initiated boolean := false;
BEGIN
  IF v_student IS NULL THEN
    RETURN json_build_object('error', 'not_authenticated');
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id AND student_id = v_student;
  IF NOT FOUND THEN
    RETURN json_build_object('error', 'booking_not_found');
  END IF;

  IF v_booking.status NOT IN ('pending_payment', 'confirmed') THEN
    RETURN json_build_object('error', 'not_cancellable');
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = v_booking.event_id;
  IF v_event.cancellation_cutoff < now() THEN
    RETURN json_build_object('error', 'cancellation_cutoff_passed');
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE booking_id = v_booking.id AND status = 'success'
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND AND v_payment.amount > 0 THEN
    IF p_refund_method NOT IN ('jazzcash', 'easypaisa', 'bank')
       OR NULLIF(trim(COALESCE(p_refund_account, '')), '') IS NULL THEN
      RETURN json_build_object('error', 'refund_destination_required');
    END IF;

    v_account := regexp_replace(p_refund_account, '[^0-9A-Za-z]', '', 'g');
    IF p_refund_method IN ('jazzcash', 'easypaisa')
       AND v_account !~ '^03[0-9]{9}$' THEN
      RETURN json_build_object('error', 'invalid_refund_account');
    END IF;
    IF p_refund_method = 'bank' AND (length(v_account) < 6 OR length(v_account) > 34) THEN
      RETURN json_build_object('error', 'invalid_refund_account');
    END IF;
  END IF;

  UPDATE public.bookings SET status = 'cancelled' WHERE id = v_booking.id;
  UPDATE public.tickets SET status = 'cancelled' WHERE booking_id = v_booking.id AND status = 'valid';
  UPDATE public.events SET booked_seats = GREATEST(booked_seats - v_booking.quantity, 0) WHERE id = v_booking.event_id;

  IF FOUND AND v_payment.amount > 0 THEN
    INSERT INTO public.refunds (
      booking_id, payment_id, student_id, amount, status, refund_method, refund_account_last4
    )
    VALUES (
      v_booking.id, v_payment.id, v_student, v_payment.amount, 'pending', p_refund_method, right(v_account, 4)
    )
    RETURNING id INTO v_refund_id;

    PERFORM public.process_refund(v_refund_id);
    v_refund_initiated := true;
  END IF;

  RETURN json_build_object('success', true, 'refund_initiated', v_refund_initiated);
END $$;

CREATE OR REPLACE FUNCTION public.cancel_booking(p_booking_id uuid)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN public.cancel_booking_with_refund(p_booking_id, NULL, NULL);
END $$;

CREATE OR REPLACE FUNCTION public.scan_ticket(p_event_id uuid, p_qr_token text, p_scanned_by uuid)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ticket public.tickets;
  v_booking public.bookings;
  v_profile public.profiles;
  v_already boolean;
BEGIN
  IF p_event_id IS NULL OR p_qr_token IS NULL THEN
    RETURN json_build_object('ok', false, 'reason', 'invalid_payload');
  END IF;

  SELECT * INTO v_ticket FROM public.tickets WHERE qr_token = p_qr_token;
  IF NOT FOUND THEN RETURN json_build_object('ok', false, 'reason', 'ticket_not_found'); END IF;
  IF v_ticket.event_id <> p_event_id THEN RETURN json_build_object('ok', false, 'reason', 'wrong_event'); END IF;

  SELECT EXISTS (SELECT 1 FROM public.attendance_scans WHERE ticket_id = v_ticket.id) INTO v_already;
  IF v_already THEN RETURN json_build_object('ok', false, 'reason', 'duplicate_scan'); END IF;
  IF v_ticket.status = 'cancelled' THEN RETURN json_build_object('ok', false, 'reason', 'ticket_cancelled'); END IF;
  IF v_ticket.status = 'refunded' THEN RETURN json_build_object('ok', false, 'reason', 'ticket_refunded'); END IF;
  IF v_ticket.status = 'used' THEN RETURN json_build_object('ok', false, 'reason', 'duplicate_scan'); END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = v_ticket.booking_id;
  IF v_booking.status IN ('cancelled', 'refunded') THEN
    RETURN json_build_object('ok', false, 'reason', 'booking_cancelled');
  END IF;

  BEGIN
    INSERT INTO public.attendance_scans (ticket_id, event_id, scanned_by)
    VALUES (v_ticket.id, p_event_id, p_scanned_by);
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
    'student_photo', v_profile.avatar_url,
    'student_photo_path', v_profile.avatar_path,
    'student_code', v_profile.student_id
  );
END $$;

REVOKE EXECUTE ON FUNCTION public.submit_student_verification(text, text, uuid, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_review_student(uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cancel_booking_with_refund(uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cancel_booking(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.scan_ticket(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_student_verification(text, text, uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_student(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_booking_with_refund(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.scan_ticket(uuid, text, uuid) TO authenticated, service_role;