/*
# UniPass atomic operations — booking, check-in, refunds, complimentary tickets

1. New Functions (SECURITY DEFINER, callable only by authenticated)
- `create_booking(p_event_id, p_quantity)`:
    Atomically reserves seats using UPDATE ... WHERE free seats >= qty, creates
    booking + tickets, returns booking id. Prevents overselling under concurrency.
- `confirm_payment(p_booking_id, p_txn_id, p_method, p_amount, p_gateway_ref)`:
    Marks payment success + booking confirmed in one atomic step; rejects if
    already processed (idempotent by unique transaction_id).
- `cancel_booking(p_booking_id)`:
    Student cancels before cancellation cutoff; marks booking cancelled,
    tickets cancelled, releases seats, creates pending refund if paid.
- `process_refund(p_refund_id)`:
    Sandbox refund processing: pending -> completed (or failed), sets booking
    refunded and tickets refunded when all processing done.
- `scan_ticket(p_event_id, p_qr_token, p_scanned_by)`:
    Validates ticket for event, checks status, rejects duplicates/cancelled/
    refunded/wrong event, records scan, increments scanned_seats atomically.
    Returns structured result JSON.
- `issue_complimentary(p_event_id, p_guest_name, p_reason, ...)`:
    Organizer issues free ticket(s) with reason; consumes capacity atomically;
    creates ticket with is_complimentary=true.

2. Security
- All functions run as definer with fixed search_path.
- EXECUTE revoked from PUBLIC/anon; granted to authenticated only.
- Service role also allowed for edge functions.

3. Notes
- All capacity changes happen in single UPDATE statements with WHERE guards
  so concurrent calls can never oversell.
*/

-- ========= create_booking =========
CREATE OR REPLACE FUNCTION public.create_booking(p_event_id uuid, p_quantity integer)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student uuid := auth.uid();
  v_event public.events;
  v_booking public.bookings;
  v_code text;
  i integer;
  v_price numeric;
BEGIN
  IF v_student IS NULL THEN
    RETURN json_build_object('error', 'not_authenticated');
  END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 10 THEN
    RETURN json_build_object('error', 'invalid_quantity');
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RETURN json_build_object('error','event_not_found'); END IF;
  IF v_event.status <> 'published' THEN RETURN json_build_object('error','event_not_available'); END IF;
  IF now() > v_event.booking_deadline THEN RETURN json_build_object('error','booking_deadline_passed'); END IF;
  IF v_event.starts_at < now() THEN RETURN json_build_object('error','event_started'); END IF;

  v_price := v_event.ticket_price;

  -- atomic seat reservation
  UPDATE public.events
  SET booked_seats = booked_seats + p_quantity
  WHERE id = p_event_id
    AND status = 'published'
    AND (booked_seats + p_quantity) <= total_capacity;
  IF NOT FOUND THEN RETURN json_build_object('error','sold_out'); END IF;

  v_code := 'BK-' || upper(substr(md5(random()::text), 1, 8));
  INSERT INTO public.bookings (booking_code, student_id, event_id, quantity, total_amount, status)
  VALUES (v_code, v_student, p_event_id, p_quantity, v_price * p_quantity, 'pending_payment')
  RETURNING * INTO v_booking;

  FOR i IN 1..p_quantity LOOP
    INSERT INTO public.tickets (ticket_code, booking_id, event_id, attendee_id, seat_number, is_complimentary, status)
    VALUES (
      'TK-' || upper(substr(md5(random()::text || i::text), 1, 8)),
      v_booking.id, p_event_id, v_student, i, false, 'valid'
    );
  END LOOP;

  RETURN json_build_object('booking_id', v_booking.id, 'booking_code', v_booking.booking_code, 'amount', v_booking.total_amount);
END $$;

-- ========= confirm_payment =========
CREATE OR REPLACE FUNCTION public.confirm_payment(
  p_booking_id uuid, p_txn_id text, p_method text, p_amount numeric, p_gateway_ref text
)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student uuid := auth.uid();
  v_booking public.bookings;
  v_txn text;
BEGIN
  IF v_student IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id AND student_id = v_student;
  IF NOT FOUND THEN RETURN json_build_object('error','booking_not_found'); END IF;
  IF v_booking.status <> 'pending_payment' THEN
    RETURN json_build_object('error','already_processed', 'status', v_booking.status);
  END IF;
  IF p_amount <> v_booking.total_amount THEN RETURN json_build_object('error','amount_mismatch'); END IF;

  v_txn := 'TXN-' || upper(substr(md5(p_txn_id::text || clock_timestamp()::text), 1, 12));

  INSERT INTO public.payments (booking_id, student_id, transaction_id, amount, method, status, gateway_ref)
  VALUES (v_booking.id, v_student, v_txn, p_amount, p_method, 'success', p_gateway_ref);

  UPDATE public.bookings SET status = 'confirmed' WHERE id = v_booking.id;

  RETURN json_build_object('success', true, 'transaction_id', v_txn);
END $$;

-- ========= cancel_booking =========
CREATE OR REPLACE FUNCTION public.cancel_booking(p_booking_id uuid)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student uuid := auth.uid();
  v_booking public.bookings;
  v_event public.events;
  v_payment public.payments;
  v_refund_id uuid;
BEGIN
  IF v_student IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id AND student_id = v_student;
  IF NOT FOUND THEN RETURN json_build_object('error','booking_not_found'); END IF;
  IF v_booking.status NOT IN ('pending_payment','confirmed') THEN
    RETURN json_build_object('error','not_cancellable');
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = v_booking.event_id;
  IF v_event.cancellation_cutoff < now() THEN
    RETURN json_build_object('error','cancellation_cutoff_passed');
  END IF;

  UPDATE public.bookings SET status = 'cancelled' WHERE id = v_booking.id;
  UPDATE public.tickets SET status = 'cancelled' WHERE booking_id = v_booking.id AND status = 'valid';
  UPDATE public.events SET booked_seats = GREATEST(booked_seats - v_booking.quantity, 0) WHERE id = v_booking.event_id;

  -- create pending refund if paid
  SELECT * INTO v_payment FROM public.payments
  WHERE booking_id = v_booking.id AND status = 'success'
  ORDER BY created_at DESC LIMIT 1;

  IF FOUND THEN
    INSERT INTO public.refunds (booking_id, payment_id, student_id, amount, status)
    VALUES (v_booking.id, v_payment.id, v_student, v_payment.amount, 'pending')
    RETURNING id INTO v_refund_id;

    PERFORM public.process_refund(v_refund_id);
  END IF;

  RETURN json_build_object('success', true, 'refund_initiated', FOUND);
END $$;

-- ========= process_refund =========
CREATE OR REPLACE FUNCTION public.process_refund(p_refund_id uuid)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_refund public.refunds;
  v_ok boolean;
BEGIN
  SELECT * INTO v_refund FROM public.refunds WHERE id = p_refund_id;
  IF NOT FOUND THEN RETURN json_build_object('error','refund_not_found'); END IF;
  IF v_refund.status <> 'pending' THEN RETURN json_build_object('error','already_processed'); END IF;

  UPDATE public.refunds SET status = 'processing' WHERE id = p_refund_id;

  -- sandbox: succeed unless amount is exactly 0.01 (simulated gateway failure)
  v_ok := v_refund.amount <> 0.01;

  IF v_ok THEN
    UPDATE public.refunds SET status = 'completed', gateway_ref = 'RFND-' || upper(substr(md5(random()::text),1,10)) WHERE id = p_refund_id;
    -- mark booking refunded only if ALL its tickets refunded/cancelled
    UPDATE public.bookings SET status = 'refunded'
    WHERE id = v_refund.booking_id
      AND NOT EXISTS (
        SELECT 1 FROM public.tickets WHERE booking_id = v_refund.booking_id AND status IN ('valid','used')
      );
    UPDATE public.tickets SET status = 'refunded'
    WHERE booking_id = v_refund.booking_id AND status IN ('valid','cancelled');
  ELSE
    UPDATE public.refunds SET status = 'failed' WHERE id = p_refund_id;
  END IF;

  RETURN json_build_object('success', v_ok);
END $$;

-- ========= scan_ticket =========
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

  SELECT EXISTS(
    SELECT 1 FROM public.attendance_scans WHERE ticket_id = v_ticket.id
  ) INTO v_already;
  IF v_already THEN RETURN json_build_object('ok', false, 'reason', 'duplicate_scan'); END IF;

  IF v_ticket.status = 'cancelled' THEN RETURN json_build_object('ok', false, 'reason', 'ticket_cancelled'); END IF;
  IF v_ticket.status = 'refunded' THEN RETURN json_build_object('ok', false, 'reason', 'ticket_refunded'); END IF;
  IF v_ticket.status = 'used' THEN RETURN json_build_object('ok', false, 'reason', 'duplicate_scan'); END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = v_ticket.booking_id;
  IF v_booking.status IN ('cancelled','refunded') THEN
    RETURN json_build_object('ok', false, 'reason', 'booking_cancelled');
  END IF;

  -- record scan atomically (unique ticket_id prevents races)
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
    'student_code', v_profile.student_id
  );
END $$;

-- ========= issue_complimentary =========
CREATE OR REPLACE FUNCTION public.issue_complimentary(
  p_event_id uuid, p_guest_name text, p_reason text,
  p_guest_phone text DEFAULT NULL, p_guest_student_id text DEFAULT NULL,
  p_quantity integer DEFAULT 1
)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_organizer uuid := auth.uid();
  v_event public.events;
  v_ticket public.tickets;
  v_comp public.complimentary_tickets;
  v_comp_id uuid;
  i integer;
BEGIN
  IF v_organizer IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id AND organizer_id = v_organizer;
  IF NOT FOUND THEN RETURN json_build_object('error','not_authorized'); END IF;

  IF p_quantity < 1 OR p_quantity > 20 THEN RETURN json_build_object('error','invalid_quantity'); END IF;

  UPDATE public.events
  SET booked_seats = booked_seats + p_quantity
  WHERE id = p_event_id AND (booked_seats + p_quantity) <= total_capacity;
  IF NOT FOUND THEN RETURN json_build_object('error','sold_out'); END IF;

  FOR i IN 1..p_quantity LOOP
    INSERT INTO public.tickets (ticket_code, booking_id, event_id, attendee_id, seat_number, is_complimentary, status)
    VALUES (
      'TKC-' || upper(substr(md5(random()::text || i::text), 1, 8)),
      NULL, p_event_id, NULL, i, true, 'valid'
    ) RETURNING * INTO v_ticket;

    INSERT INTO public.complimentary_tickets (event_id, issued_by, guest_name, guest_phone, guest_student_id, reason, ticket_id)
    VALUES (p_event_id, v_organizer, p_guest_name, p_guest_phone, p_guest_student_id, p_reason, v_ticket.id)
    RETURNING * INTO v_comp;
    v_comp_id := v_comp.id;
  END LOOP;

  RETURN json_build_object('success', true, 'ticket_ids', v_comp_id);
END $$;

-- ========= grants =========
REVOKE EXECUTE ON FUNCTION public.create_booking(uuid, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.confirm_payment(uuid, text, text, numeric, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cancel_booking(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.process_refund(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.scan_ticket(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.issue_complimentary(uuid, text, text, text, text, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_booking(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_payment(uuid, text, text, numeric, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.process_refund(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.scan_ticket(uuid, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.issue_complimentary(uuid, text, text, text, text, integer) TO authenticated, service_role;