/*
# Fix free booking cancellation and payment number validation support

1. Modified Functions
- `public.cancel_booking(p_booking_id)` now skips refund creation when the successful payment amount is zero.
- Paid bookings continue to create and process a refund exactly as before.
- Free bookings still become cancelled, their tickets are cancelled, and their reserved seats are released.

2. Security
- The function remains `SECURITY DEFINER` with a fixed `public` search path.
- Execution remains limited to authenticated users and service role.
- Ownership, booking status, and cancellation cutoff checks are unchanged.

3. Important Notes
- This prevents the `refunds.amount > 0` constraint from rejecting cancellation of free bookings.
- No booking, ticket, payment, or refund records are deleted.
*/

CREATE OR REPLACE FUNCTION public.cancel_booking(p_booking_id uuid)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student uuid := auth.uid();
  v_booking public.bookings;
  v_event public.events;
  v_payment public.payments;
  v_refund_id uuid;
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

  SELECT * INTO v_event
  FROM public.events
  WHERE id = v_booking.event_id;
  IF v_event.cancellation_cutoff < now() THEN
    RETURN json_build_object('error', 'cancellation_cutoff_passed');
  END IF;

  UPDATE public.bookings
  SET status = 'cancelled'
  WHERE id = v_booking.id;

  UPDATE public.tickets
  SET status = 'cancelled'
  WHERE booking_id = v_booking.id AND status = 'valid';

  UPDATE public.events
  SET booked_seats = GREATEST(booked_seats - v_booking.quantity, 0)
  WHERE id = v_booking.event_id;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE booking_id = v_booking.id AND status = 'success'
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND AND v_payment.amount > 0 THEN
    INSERT INTO public.refunds (booking_id, payment_id, student_id, amount, status)
    VALUES (v_booking.id, v_payment.id, v_student, v_payment.amount, 'pending')
    RETURNING id INTO v_refund_id;

    PERFORM public.process_refund(v_refund_id);
    v_refund_initiated := true;
  END IF;

  RETURN json_build_object(
    'success', true,
    'refund_initiated', v_refund_initiated
  );
END $$;

REVOKE EXECUTE ON FUNCTION public.cancel_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid) TO authenticated, service_role;