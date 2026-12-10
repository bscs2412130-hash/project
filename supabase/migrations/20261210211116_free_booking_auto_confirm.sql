-- Free events confirm instantly: no payment row, no gateway, no OTP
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
  v_total numeric;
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
  v_total := v_price * p_quantity;

  -- atomic seat reservation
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

REVOKE EXECUTE ON FUNCTION public.create_booking(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking(uuid, integer) TO authenticated, service_role;
