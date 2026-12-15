/*
# Scheduled rejection-grace sweep (pg_cron)

1. Purpose
Automatically cancel tickets (with full refunds) of students whose 48-hour
rejection grace window expired, without any admin clicking anything.

2. Changes
- Enables the `pg_cron` extension (schema pg_catalog) for background scheduling.
- Extracts the sweep logic into `rejection_sweep_impl()` (SECURITY DEFINER, no caller check).
- `rejection_sweep()` (admin-invoked from the panel) now calls the impl after its admin check.
- New `rejection_sweep_cron()` for the scheduled job: same impl, no auth.uid() check
  because pg_cron runs without a user session.
- Registers a cron job "rejection-grace-sweep" running every 5 minutes.
  Re-running the migration replaces the existing job (idempotent).

3. Security
- `rejection_sweep_cron`: EXECUTE revoked from PUBLIC/anon; granted to postgres
  (the role pg_cron jobs run as). It performs no authorization check by design,
  but is unreachable from the browser Data API.
- No RLS changes.
*/

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

CREATE OR REPLACE FUNCTION public.rejection_sweep_impl()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_count integer := 0;
  v_booking public.bookings;
  v_payment public.payments;
  v_refund_id uuid;
  v_sid uuid;
BEGIN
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

CREATE OR REPLACE FUNCTION public.rejection_sweep_cron()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN public.rejection_sweep_impl();
END $$;

CREATE OR REPLACE FUNCTION public.rejection_sweep()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.my_role() <> 'super_admin' THEN
    RETURN -1;
  END IF;
  RETURN public.rejection_sweep_impl();
END $$;

REVOKE EXECUTE ON FUNCTION public.rejection_sweep_cron() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rejection_sweep_cron() TO postgres;
REVOKE EXECUTE ON FUNCTION public.rejection_sweep_impl() FROM PUBLIC, anon;

DO $$ DECLARE jid bigint; BEGIN
  FOR jid IN SELECT jobid FROM cron.job WHERE jobname = 'rejection-grace-sweep' LOOP
    PERFORM cron.unschedule(jid);
  END LOOP;
END $$;

SELECT cron.schedule('rejection-grace-sweep', '*/5 * * * *', 'SELECT public.rejection_sweep_cron();');
