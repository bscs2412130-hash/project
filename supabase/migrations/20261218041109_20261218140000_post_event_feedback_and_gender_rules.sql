/*
# Post-event feedback rules and gender planning support

1. Purpose
- Students who have booked an event can send a suggestion while planning for it
  or after attending it.
- Complaints can be submitted only after the event has ended, so the feedback
  reflects the complete event experience.
- Star ratings are accepted only after the event has ended and only from a
  student whose ticket was scanned at the gate.

2. Modified functions
- `can_give_feedback(p_event_id)` now requires the event's `ends_at` to be in
  the past as well as a matching attendance scan.
- `submit_report(p_event_id, p_kind, p_body)` now checks that the caller owns
  a confirmed/checked-in booking. Suggestions are available before or after
  the event; complaints require the event to have ended.

3. Security
- All checks run inside SECURITY DEFINER functions, so the browser cannot
  bypass the event-ending or booking-ownership rules.
- Existing authenticated-only EXECUTE grants are retained and explicitly
  re-applied.
- No tables, columns, or existing user data are removed.
*/

CREATE OR REPLACE FUNCTION public.can_give_feedback(p_event_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.attendance_scans s
    JOIN public.tickets t ON t.id = s.ticket_id
    JOIN public.bookings b ON b.id = t.booking_id
    JOIN public.events e ON e.id = b.event_id
    WHERE b.event_id = p_event_id
      AND b.student_id = auth.uid()
      AND e.ends_at < now()
  );
$$;

CREATE OR REPLACE FUNCTION public.submit_report(p_event_id uuid, p_kind text, p_body text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events;
BEGIN
  IF v_uid IS NULL THEN RETURN json_build_object('error','not_authenticated'); END IF;
  IF p_kind NOT IN ('complaint','suggestion') THEN RETURN json_build_object('error','invalid_kind'); END IF;
  IF p_body IS NULL OR char_length(btrim(p_body)) < 3 THEN RETURN json_build_object('error','empty_body'); END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RETURN json_build_object('error','event_not_found'); END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.event_id = p_event_id
      AND b.student_id = v_uid
      AND b.status IN ('confirmed','checked_in')
      AND EXISTS (SELECT 1 FROM public.tickets t WHERE t.booking_id = b.id AND t.status IN ('valid','used','revoked'))
  ) THEN
    RETURN json_build_object('error','ticket_required');
  END IF;

  IF p_kind = 'complaint' AND v_event.ends_at >= now() THEN
    RETURN json_build_object('error','event_not_finished');
  END IF;

  INSERT INTO public.student_reports (event_id, student_id, kind, body)
  VALUES (p_event_id, v_uid, p_kind, btrim(p_body));

  RETURN json_build_object('success', true);
END $$;

REVOKE EXECUTE ON FUNCTION public.can_give_feedback(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_give_feedback(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_report(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_report(uuid, text, text) TO authenticated;
