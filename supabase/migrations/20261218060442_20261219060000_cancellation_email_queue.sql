/*
# Queue a cancellation confirmation email when a student cancels

1. Purpose
- Students currently receive an on-screen confirmation when they cancel a
  booking, but no email. This migration makes the cancel flow queue a
  "booking cancelled" confirmation email to the student's account email,
  mirroring how the purchase flow queues the digital-ticket email.

2. Modified functions
- `cancel_booking_with_refund(uuid, text, text)`: unchanged authorization,
  cutoff, refund-destination validation, ticket cancellation, seat release,
  and refund processing. After a successful cancellation it now:
  - looks up the student's email address from the auth account (server-side,
    never from the browser request),
  - inserts one `email_outbox` row with `email_type = 'cancellation'`,
    linked to the booking and student,
  - returns `email_queued` in the JSON result so the app knows an email was
    queued and can trigger delivery.
- `cancel_booking(uuid)` wrapper is unchanged (it delegates to the function
  above and now benefits from the email queueing).

3. New index
- Partial unique index `email_outbox_cancellation_booking_idx` on
  `email_outbox(booking_id)` where `email_type = 'cancellation'`, preventing
  duplicate cancellation-email rows per booking if the cancel request is
  retried. The insert uses `ON CONFLICT DO NOTHING` so a duplicate cancel
  never fails.

4. Security
- No access rules are widened. `email_outbox` stays locked (RLS on, no
  policies, service_role grants only).
- The recipient is derived from `auth.users` for `auth.uid()`; the browser
  cannot choose the recipient or email content.
- Function signatures and EXECUTE grants are unchanged.
*/

CREATE UNIQUE INDEX IF NOT EXISTS email_outbox_cancellation_booking_idx
  ON public.email_outbox (booking_id)
  WHERE email_type = 'cancellation' AND booking_id IS NOT NULL;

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
  v_email text;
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

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = v_student;
  IF v_email IS NOT NULL THEN
    INSERT INTO public.email_outbox (
      to_email, subject, body_html, email_type, booking_id, student_id
    ) VALUES (
      v_email,
      'UniPass — Your booking has been cancelled',
      '<p>Your UniPass booking has been cancelled and the seats released.</p>',
      'cancellation',
      v_booking.id,
      v_student
    )
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN json_build_object(
    'success', true,
    'refund_initiated', v_refund_initiated,
    'email_queued', v_email IS NOT NULL
  );
END $$;

REVOKE EXECUTE ON FUNCTION public.cancel_booking_with_refund(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_booking_with_refund(uuid, text, text) TO authenticated, service_role;