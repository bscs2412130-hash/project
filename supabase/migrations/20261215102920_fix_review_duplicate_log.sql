/*
# Fix admin_review_student crash on re-review

1. Problem
`admin_review_student` ends with a plain INSERT into `admin_approvals`, but that
table has a UNIQUE constraint on `profile_id`. Every student gets a row at signup
('pending'), and any prior review leaves a row behind — so a SECOND review of the
same student crashed with a duplicate-key error and the whole approval rolled
back. The admin saw "Could not update the account" and the student stayed
'pending'. The very first approval of a fresh signup worked, which is why the
bug appeared inconsistent.

2. Fix
Replace the final INSERT with an upsert (ON CONFLICT (profile_id) DO UPDATE),
so re-reviewing any student simply updates the existing log row. Same for the
grace-mode branch.

3. Security
No grant/policy changes; function signature unchanged.
*/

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

      INSERT INTO public.admin_approvals (profile_id, decision, decided_by, decided_at, notes)
      VALUES (p_profile_id, 'pending', v_admin, now(), p_notes)
      ON CONFLICT (profile_id) DO UPDATE SET
        decision = 'pending', decided_by = EXCLUDED.decided_by, decided_at = EXCLUDED.decided_at, notes = EXCLUDED.notes;

      RETURN json_build_object('success', true, 'grace_mode', true, 'deadline', v_deadline);
    END IF;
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
      suspension_reason = NULL,
      rejected_at = NULL,
      rejection_deadline = NULL
    WHERE id = p_profile_id;
  END IF;

  IF p_status = 'rejected' THEN
    UPDATE public.profiles SET
      pending_avatar_path = NULL,
      pending_student_document_path = NULL,
      pending_identity_document_type = NULL,
      rejected_at = now(),
      rejection_deadline = NULL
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
    decision = EXCLUDED.decision, decided_by = EXCLUDED.decided_by, decided_at = EXCLUDED.decided_at, notes = EXCLUDED.notes;

  RETURN json_build_object('success', true);
END $$;

REVOKE EXECUTE ON FUNCTION public.admin_review_student(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_student(uuid, text, text) TO authenticated;
