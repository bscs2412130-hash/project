/*
# 30-minute payment expiry + organizer identity documents

1. Purpose
- Unpaid bookings ("pending payment") hold seats for 30 minutes. If the student
  does not complete payment in that window, the booking and its tickets are
  cancelled automatically and the seats are released. No refund is created
  because no payment was made. A notification is queued for the student.
- Organizer signups must now attach proof of identity: a university ID card for
  campus societies, or a CNIC for external/outside event companies. The admin
  panel can view this document when reviewing organizers.

2. New columns (profiles)
- `organizer_type` text: 'university_society' or 'external_company' (NULL for students).
- `identity_document_path` text: storage path of the uploaded ID card / CNIC.

3. New functions
- `register_organizer(p_society_name, p_contact_person, p_university_id, p_organizer_type, p_identity_document_path)`
  (replaces the 3-argument version): validates the organizer type, requires the
  identity document to exist in the private `student-docs` bucket under the
  caller's own folder (`<uid>/organizer-id.<ext>`), and stores the type + path.
- `expire_stale_pending_bookings_impl()`: cancels pending_payment bookings older
  than 30 minutes (seats released, valid tickets cancelled, 'payment_expired'
  notification, NO refund).
- `expire_stale_pending_bookings_cron()`: wrapper for pg_cron (no auth check).
- `admin_delete_organizer(p_profile_id)`: super-admin-only. Cancels the
  organizer's future bookings (full refunds to students), unpublishes their
  events, then deletes the auth user (profile cascades).

4. Scheduled job
- pg_cron job "pending-payment-expiry" every 5 minutes. Idempotent reschedule.

5. Security
- `register_organizer` and `admin_delete_organizer`: EXECUTE revoked from
  PUBLIC/anon, granted to authenticated with in-function role checks.
- `expire_stale_pending_bookings_cron`: granted to postgres only.
- No RLS changes; notifications and email outbox keep existing policies.
*/

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS organizer_type text CHECK (organizer_type IN ('university_society','external_company'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS identity_document_path text;

DROP FUNCTION IF EXISTS public.register_organizer(text, text, uuid);
CREATE OR REPLACE FUNCTION public.register_organizer(
  p_society_name text, p_contact_person text, p_university_id uuid,
  p_organizer_type text, p_identity_document_path text
)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;
  IF p_society_name IS NULL OR btrim(p_society_name) = '' THEN RETURN json_build_object('error','missing_society'); END IF;
  IF p_contact_person IS NULL OR btrim(p_contact_person) = '' THEN RETURN json_build_object('error','missing_contact'); END IF;
  IF p_university_id IS NULL THEN RETURN json_build_object('error','missing_university'); END IF;
  IF p_organizer_type NOT IN ('university_society','external_company') THEN
    RETURN json_build_object('error','invalid_organizer_type');
  END IF;
  IF p_identity_document_path IS NULL
     OR p_identity_document_path NOT LIKE v_uid::text || '/organizer-id.%' THEN
    RETURN json_build_object('error','invalid_identity_path');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'student-docs' AND name = p_identity_document_path) THEN
    RETURN json_build_object('error','upload_missing');
  END IF;

  UPDATE public.profiles
  SET role = 'organizer',
      status = 'pending',
      society_name = btrim(p_society_name),
      contact_person = btrim(p_contact_person),
      full_name = btrim(p_contact_person),
      university_id = p_university_id,
      organizer_type = p_organizer_type,
      identity_document_path = p_identity_document_path
  WHERE id = v_uid;

  RETURN json_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.expire_stale_pending_bookings_impl()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_count integer := 0;
  v_booking public.bookings;
BEGIN
  FOR v_booking IN
    SELECT * FROM public.bookings
    WHERE status = 'pending_payment' AND created_at < now() - interval '30 minutes'
  LOOP
    UPDATE public.bookings SET status = 'cancelled' WHERE id = v_booking.id;
    UPDATE public.tickets SET status = 'cancelled' WHERE booking_id = v_booking.id AND status = 'valid';
    UPDATE public.events SET booked_seats = GREATEST(booked_seats - v_booking.quantity, 0) WHERE id = v_booking.event_id;

    INSERT INTO public.notifications (user_id, kind, channel, recipient, event_id, payload)
    VALUES (v_booking.student_id, 'payment_expired', 'email', v_booking.id::text, v_booking.event_id,
            json_build_object('booking_code', v_booking.booking_code,
                              'reason', 'Your unpaid booking was cancelled because payment was not completed within 30 minutes. No refund was needed since no payment was made.'))
    ON CONFLICT DO NOTHING;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END $$;

CREATE OR REPLACE FUNCTION public.expire_stale_pending_bookings_cron()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN public.expire_stale_pending_bookings_impl();
END $$;

CREATE OR REPLACE FUNCTION public.admin_delete_organizer(p_profile_id uuid)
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
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_profile_id AND role = 'organizer') THEN
    RETURN json_build_object('error','not_found');
  END IF;

  FOR v_booking IN
    SELECT b.* FROM public.bookings b
    JOIN public.events e ON e.id = b.event_id
    WHERE e.organizer_id = p_profile_id
      AND b.status IN ('confirmed','pending_payment')
      AND e.starts_at > now()
  LOOP
    UPDATE public.bookings SET status = 'cancelled' WHERE id = v_booking.id;
    UPDATE public.tickets SET status = 'cancelled' WHERE booking_id = v_booking.id AND status = 'valid';

    SELECT * INTO v_payment FROM public.payments
    WHERE booking_id = v_booking.id AND status = 'success'
    ORDER BY created_at DESC LIMIT 1;
    IF FOUND AND v_payment.amount > 0 THEN
      INSERT INTO public.refunds (booking_id, payment_id, student_id, amount, status)
      VALUES (v_booking.id, v_payment.id, v_booking.student_id, v_payment.amount, 'pending')
      RETURNING id INTO v_refund_id;
      PERFORM public.process_refund(v_refund_id);
    END IF;

    INSERT INTO public.notifications (user_id, kind, channel, recipient, event_id, payload)
    VALUES (v_booking.student_id, 'organizer_removed', 'email', v_booking.id::text, v_booking.event_id,
            json_build_object('reason', 'The organizer account was removed by the admin, so your ticket was cancelled with a full refund.'))
    ON CONFLICT DO NOTHING;
  END LOOP;

  UPDATE public.events SET status = 'cancelled'
  WHERE organizer_id = p_profile_id AND status IN ('draft','published','compound');

  DELETE FROM auth.users WHERE id = p_profile_id;
  IF NOT FOUND THEN RETURN json_build_object('error','delete_failed'); END IF;

  RETURN json_build_object('success', true);
END $$;

REVOKE EXECUTE ON FUNCTION public.register_organizer(text, text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_organizer(text, text, uuid, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.expire_stale_pending_bookings_cron() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_stale_pending_bookings_cron() TO postgres;
REVOKE EXECUTE ON FUNCTION public.expire_stale_pending_bookings_impl() FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.admin_delete_organizer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_organizer(uuid) TO authenticated;

DO $$ DECLARE jid bigint; BEGIN
  FOR jid IN SELECT jobid FROM cron.job WHERE jobname = 'pending-payment-expiry' LOOP
    PERFORM cron.unschedule(jid);
  END LOOP;
END $$;

SELECT cron.schedule('pending-payment-expiry', '*/5 * * * *', 'SELECT public.expire_stale_pending_bookings_cron();');
