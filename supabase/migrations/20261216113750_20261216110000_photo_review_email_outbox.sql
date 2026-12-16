/*
# Automated emails for photo / document review decisions

1. Purpose
Students who submit a passport-photo (and ID document) change currently get no
message when an admin approves or rejects the request. This migration makes the
review flow automatically queue an email to the student at decision time.

2. New Table
- `email_outbox` — queue of emails to deliver through a provider:
  - `id` (uuid, primary key)
  - `to_email` (text, recipient address)
  - `subject` (text)
  - `body_html` (text, email body)
  - `status` (text: pending | sent | failed, default pending)
  - `attempts` (integer, default 0), `last_error` (text), `sent_at` (timestamptz)
  - `created_at` (timestamptz, default now())

3. Modified Function
- `admin_review_student(uuid, text, text)` now also:
  - looks up the student's email address,
  - APPROVAL: records a bell notification ('photo_approved') and queues an
    email confirming the new photo/document is now live (only when something
    was actually pending),
  - REJECTION (grace mode): queues the "re-upload within 48 hours" email with
    the exact deadline,
  - REJECTION (immediate): queues a rejection email with the admin's reason.

4. Security
- RLS enabled on `email_outbox` with NO policies: students cannot read other
  people's emails; only the service role (sender job) and the definer function
  touch it.
- Explicit grants: SELECT/INSERT/UPDATE for `service_role` only.
- Function signature, EXECUTE grants unchanged.
*/

CREATE TABLE IF NOT EXISTS public.email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  to_email text NOT NULL,
  subject text NOT NULL,
  body_html text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.email_outbox TO service_role;

CREATE OR REPLACE FUNCTION public.admin_review_student(p_profile_id uuid, p_status text, p_notes text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_booking public.bookings;
  v_payment public.payments;
  v_refund_id uuid;
  v_deadline timestamptz;
  v_has_upcoming boolean;
  v_email text;
  v_had_pending_photo boolean;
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

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = p_profile_id;

  IF p_status = 'rejected' THEN
    SELECT EXISTS(
      SELECT 1 FROM public.bookings b JOIN public.events e ON e.id = b.event_id
      WHERE b.student_id = p_profile_id
        AND b.status IN ('confirmed','pending_payment')
        AND e.starts_at > now()
    ) INTO v_has_upcoming;

    IF v_has_upcoming THEN
      SELECT min(e.starts_at) - interval '72 hours'
      INTO v_deadline
      FROM public.bookings b JOIN public.events e ON e.id = b.event_id
      WHERE b.student_id = p_profile_id
        AND b.status IN ('confirmed','pending_payment')
        AND e.starts_at > now();

      v_deadline := least(v_deadline, now() + interval '48 hours');

      UPDATE public.profiles SET
        status = 'pending',
        rejected_at = now(),
        rejection_deadline = v_deadline,
        pending_avatar_path = NULL,
        pending_student_document_path = NULL,
        pending_identity_document_type = NULL
      WHERE id = p_profile_id;

      INSERT INTO public.notifications (user_id, kind, channel, recipient, payload)
      VALUES (p_profile_id, 'rejection_grace_period', 'email', p_profile_id, json_build_object(
        'reason', p_notes,
        'deadline', v_deadline,
        'message', 'Please upload your new document within 48 hours, or your tickets will be cancelled.'
      ));

      IF v_email IS NOT NULL THEN
        INSERT INTO public.email_outbox (to_email, subject, body_html) VALUES (
          v_email,
          'UniPass — Action required: re-upload your document',
          '<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1e293b">'
          '<h2 style="color:#0f172a;margin-top:0">Document re-upload required</h2>'
          '<p>Your verification document was rejected by the review team for this reason:</p>'
          '<p style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px;color:#b91c1c">' || quote_nullable(p_notes) || '</p>'
          '<p><strong>Your tickets stay valid until ' || to_char(v_deadline AT TIME ZONE 'Asia/Karachi', 'DD Mon YYYY, HH24:MI') || ' (Pakistan time).</strong>'
          ' Please sign in to UniPass and re-upload your document before this deadline. After it passes, any booked tickets will be cancelled with a full refund.</p>'
          '<p style="color:#64748b;font-size:12px">UniPass — your campus events, one ticket away.</p>'
          '</div>'
        );
      END IF;

      INSERT INTO public.admin_approvals (profile_id, decision, decided_by, decided_at, notes)
      VALUES (p_profile_id, 'pending', v_admin, now(), p_notes)
      ON CONFLICT (profile_id) DO UPDATE SET
        decision = 'pending', decided_by = EXCLUDED.decided_by, decided_at = EXCLUDED.decided_at, notes = EXCLUDED.notes;

      RETURN json_build_object('success', true, 'grace_mode', true, 'deadline', v_deadline);
    END IF;
  END IF;

  SELECT (pending_avatar_path IS NOT NULL OR pending_student_document_path IS NOT NULL)
  INTO v_had_pending_photo
  FROM public.profiles WHERE id = p_profile_id;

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
      suspension_reason = NULL,
      rejected_at = NULL,
      rejection_deadline = NULL
    WHERE id = p_profile_id;

    IF v_had_pending_photo AND v_email IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, kind, channel, recipient, payload)
      VALUES (p_profile_id, 'photo_approved', 'email', p_profile_id, json_build_object(
        'message', 'Your new profile photo / document has been approved and is now displayed.'
      ));

      INSERT INTO public.email_outbox (to_email, subject, body_html) VALUES (
        v_email,
        'UniPass — Your new photo has been approved',
        '<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1e293b">'
        '<h2 style="color:#0f172a;margin-top:0">Photo update approved</h2>'
        '<p>Good news! Your newly uploaded profile photo / document has been reviewed and approved.</p>'
        '<p>Your new photo is now displayed on your profile and will be shown at the gate when your ticket is scanned.</p>'
        '<p style="color:#64748b;font-size:12px">UniPass — your campus events, one ticket away.</p>'
        '</div>'
      );
    END IF;
  END IF;

  IF p_status = 'rejected' THEN
    UPDATE public.profiles SET
      pending_avatar_path = NULL,
      pending_student_document_path = NULL,
      pending_identity_document_type = NULL,
      rejected_at = now(),
      rejection_deadline = NULL
    WHERE id = p_profile_id;

    INSERT INTO public.notifications (user_id, kind, channel, recipient, payload)
    VALUES (p_profile_id,
            CASE WHEN v_had_pending_photo THEN 'photo_rejected' ELSE 'verification_rejected' END,
            'email', p_profile_id, json_build_object('reason', p_notes));

    IF v_email IS NOT NULL THEN
      INSERT INTO public.email_outbox (to_email, subject, body_html) VALUES (
        v_email,
        'UniPass — Your verification was not approved',
        '<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1e293b">'
        '<h2 style="color:#0f172a;margin-top:0">Verification update</h2>'
        '<p>Your uploaded photo / document was not approved. Reason given by the review team:</p>'
        '<p style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px;color:#b91c1c">' || quote_nullable(p_notes) || '</p>'
        '<p>You can sign in to UniPass and submit your documents again at any time.</p>'
        '<p style="color:#64748b;font-size:12px">UniPass — your campus events, one ticket away.</p>'
        '</div>'
      );
    END IF;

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
    decision = EXCLUDED.decision, decided_by = EXCLUDED.decided_by, decided_at = EXCLUDED.decided_at, notes = EXCLUDED.notes;

  RETURN json_build_object('success', true);
END $$;

REVOKE EXECUTE ON FUNCTION public.admin_review_student(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_student(uuid, text, text) TO authenticated;
