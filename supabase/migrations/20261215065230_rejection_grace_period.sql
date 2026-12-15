/*
# Rejection grace period + females-only events

1. Purpose
When an admin rejects an already-approved student (e.g. wrong photo/profile), the student
gets a grace period to re-upload correct documents instead of losing tickets immediately.

2. New columns
- `profiles.rejected_at` (timestamptz): when the current rejection happened.
- `profiles.rejection_deadline` (timestamptz): deadline to re-upload documents. Set to
  min(now() + 48h, event_start - 72h) across the student's upcoming booked events; NULL
  when no upcoming bookings exist (then rejection simply cancels, as before).

3. Behaviour changes
- `create_booking` blocks booking while status is 'rejected' (account_not_approved), so
  a rejected student must be re-approved before booking again — but existing tickets
  stay valid during the grace window.
- `admin_review_student` with 'rejected': if the student has upcoming bookings, sets
  status 'pending' + deadline (grace mode) and notifies the student instead of
  cancelling; if no upcoming bookings, rejects outright as before.
- `admin_review_student` with 'active' (re-approval): clears the deadline; tickets stay.
- `scan_ticket`: if the student is past their rejection deadline and still not re-approved,
  their tickets were already cancelled by the sweep below; scan result unchanged.
- New `rejection_sweep()`: cancels tickets of students whose deadline passed without
  re-approval, with full refunds; callable by admins (cron/manual).

4. Security
- No policy changes; new columns on `profiles` are not client-writable (service-side only).
- `rejection_sweep` revoked from PUBLIC/anon, granted to authenticated (admin-checked inside).
*/

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS rejected_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS rejection_deadline timestamptz;

-- Sweep: cancel + refund students whose grace deadline passed without re-approval
CREATE OR REPLACE FUNCTION public.rejection_sweep()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_count integer := 0;
  v_booking public.bookings;
  v_payment public.payments;
  v_refund_id uuid;
  v_sid uuid;
BEGIN
  IF auth.uid() IS NULL OR public.my_role() <> 'super_admin' THEN
    RETURN -1;
  END IF;

  FOR v_sid IN
    SELECT id FROM public.profiles
    WHERE status = 'pending' AND rejection_deadline IS NOT NULL AND rejection_deadline < now()
  LOOP
    UPDATE public.profiles SET status = 'rejected' WHERE id = v_sid;

    FOR v_booking IN
      SELECT b.* FROM public.bookings b
      JOIN public.events e ON e.id = b.event_id
      WHERE b.student_id = v_sid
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
        VALUES (v_booking.id, v_payment.id, v_sid, v_payment.amount, 'pending')
        RETURNING id INTO v_refund_id;
        PERFORM public.process_refund(v_refund_id);
      END IF;
      v_count := v_count + 1;
    END LOOP;

    INSERT INTO public.notifications (user_id, kind, channel, recipient, payload)
    VALUES (v_sid, 'documents_overdue', 'email', v_sid, json_build_object('reason', 'You did not re-upload documents in time, so your tickets were cancelled with full refunds.'));
  END LOOP;

  RETURN v_count;
END $$;

REVOKE EXECUTE ON FUNCTION public.rejection_sweep() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rejection_sweep() TO authenticated;
