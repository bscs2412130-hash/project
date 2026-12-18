/*
# Make ticket-email queueing race-safe

1. Purpose
- Keep a successful payment from failing if two confirmation requests reach
  the database at the same time.
- The ticket email remains one row per booking because the existing partial
  unique index handles the duplicate safely.

2. Modified function
- `confirm_payment(uuid, text, text, numeric, text)` now uses a conflict-safe
  insert for the ticket email queue.

3. Security
- No access rules are widened. The function remains authenticated-only and
  continues to derive the recipient from the signed-in student account.
*/

CREATE OR REPLACE FUNCTION public.confirm_payment(
  p_booking_id uuid, p_txn_id text, p_method text, p_amount numeric, p_gateway_ref text
)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student uuid := auth.uid();
  v_booking public.bookings;
  v_txn text;
  v_email text;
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

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = v_student;
  IF v_email IS NOT NULL THEN
    INSERT INTO public.email_outbox (
      to_email, subject, body_html, email_type, booking_id, student_id
    ) VALUES (
      v_email,
      'UniPass — Your digital ticket is ready',
      '<p>Your UniPass digital ticket is ready. Each ticket QR code is included below.</p>',
      'ticket',
      v_booking.id,
      v_student
    )
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN json_build_object('success', true, 'transaction_id', v_txn, 'email_queued', v_email IS NOT NULL);
END $$;

REVOKE EXECUTE ON FUNCTION public.confirm_payment(uuid, text, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_payment(uuid, text, text, numeric, text) TO authenticated, service_role;
