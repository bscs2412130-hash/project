/*
# Queue digital ticket emails after payment

1. Purpose
- After a sandbox payment succeeds, UniPass queues one digital-ticket email for
  the purchasing student.
- The email sender will load the booking's tickets server-side, generate QR
  images from their private QR tokens, and send them as inline images.
- A failed email does not undo a successful payment; the booking and the QR
  tickets remain available in My Tickets.

2. Modified table
- `email_outbox`
  - `email_type` identifies ticket emails separately from verification emails.
  - `booking_id` links a ticket email to the booking it contains.
  - `student_id` identifies the only authenticated student allowed to request
    delivery for that booking.
- A partial unique index prevents duplicate ticket-email rows per booking.

3. Modified function
- `confirm_payment(uuid, text, text, numeric, text)` now queues one ticket
  email after it marks the payment and booking as successful.
- The function uses the server-verified payment amount and the authenticated
  student's account; the browser cannot choose the recipient or QR data.

4. Security
- Ticket-email queue rows remain inaccessible to browser roles.
- The sender uses service-role access, while its request must also identify the
  authenticated purchaser and matching booking.
- QR tokens are never placed in the browser request or in a public URL.
*/

ALTER TABLE public.email_outbox
  ADD COLUMN IF NOT EXISTS email_type text NOT NULL DEFAULT 'notification';

ALTER TABLE public.email_outbox
  ADD COLUMN IF NOT EXISTS booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL;

ALTER TABLE public.email_outbox
  ADD COLUMN IF NOT EXISTS student_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS email_outbox_ticket_booking_idx
  ON public.email_outbox (booking_id)
  WHERE email_type = 'ticket' AND booking_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE ON public.email_outbox TO service_role;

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
  IF v_email IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.email_outbox
    WHERE booking_id = v_booking.id AND email_type = 'ticket'
  ) THEN
    INSERT INTO public.email_outbox (
      to_email, subject, body_html, email_type, booking_id, student_id
    ) VALUES (
      v_email,
      'UniPass — Your digital ticket is ready',
      '<p>Your UniPass digital ticket is ready. Each ticket QR code is included below.</p>',
      'ticket',
      v_booking.id,
      v_student
    );
  END IF;

  RETURN json_build_object('success', true, 'transaction_id', v_txn, 'email_queued', v_email IS NOT NULL);
END $$;

REVOKE EXECUTE ON FUNCTION public.confirm_payment(uuid, text, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_payment(uuid, text, text, numeric, text) TO authenticated, service_role;
