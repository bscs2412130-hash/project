/*
# UniPass storage + feedback/offline-scan support

1. Storage
- Private bucket `student-docs` for profile photos and student ID documents.
- Read access only for authenticated users (gate staff verify photos after sign-in);
  each user can upload/update only inside their own `<user-id>/` folder.

2. New Functions
- `can_give_feedback(p_event_id)`: SECURITY DEFINER — true when the caller was
  scanned into the event (avoids RLS recursion on attendance_scans).
- `record_offline_scan(p_event_id, p_qr_token, p_scanned_at)`: replays queued
  offline scans; no-ops on duplicates (unique ticket), updates ticket status and
  scanned_seats only when the scan is newly inserted.

3. Policy changes
- feedback insert policy now uses can_give_feedback().
*/

-- ===== storage bucket =====
INSERT INTO storage.buckets (id, name, public)
VALUES ('student-docs', 'student-docs', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "authenticated read student-docs" ON storage.objects;
CREATE POLICY "authenticated read student-docs"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'student-docs');

DROP POLICY IF EXISTS "user uploads own folder" ON storage.objects;
CREATE POLICY "user uploads own folder"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'student-docs'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "user updates own folder" ON storage.objects;
CREATE POLICY "user updates own folder"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'student-docs'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- ===== can_give_feedback =====
CREATE OR REPLACE FUNCTION public.can_give_feedback(p_event_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.attendance_scans s
    JOIN public.tickets t ON t.id = s.ticket_id
    JOIN public.bookings b ON b.id = t.booking_id
    WHERE b.event_id = p_event_id AND b.student_id = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION public.can_give_feedback(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_give_feedback(uuid) TO authenticated;

DROP POLICY IF EXISTS "feedback insert own" ON public.feedback;
CREATE POLICY "feedback insert own" ON public.feedback
FOR INSERT TO authenticated
WITH CHECK (
  student_id = auth.uid()
  AND public.can_give_feedback(event_id)
);

-- ===== record_offline_scan =====
CREATE OR REPLACE FUNCTION public.record_offline_scan(p_event_id uuid, p_qr_token text, p_scanned_at timestamptz, p_scanned_by uuid)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ticket public.tickets;
  v_inserted boolean := false;
BEGIN
  SELECT * INTO v_ticket FROM public.tickets WHERE qr_token = p_qr_token;
  IF NOT FOUND OR v_ticket.event_id <> p_event_id THEN
    RETURN json_build_object('ok', false, 'reason', 'ticket_not_found');
  END IF;

  BEGIN
    INSERT INTO public.attendance_scans (ticket_id, event_id, scanned_by, scanned_at)
    VALUES (v_ticket.id, p_event_id, p_scanned_by, p_scanned_at);
    v_inserted := true;
  EXCEPTION WHEN unique_violation THEN
    v_inserted := false;
  END;

  IF v_inserted THEN
    UPDATE public.tickets SET status = 'used' WHERE id = v_ticket.id AND status = 'valid';
    UPDATE public.events SET scanned_seats = scanned_seats + 1 WHERE id = p_event_id;
  END IF;

  RETURN json_build_object('ok', true, 'new_scan', v_inserted);
END $$;

REVOKE EXECUTE ON FUNCTION public.record_offline_scan(uuid, text, timestamptz, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_offline_scan(uuid, text, timestamptz, uuid) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.my_role() TO authenticated;