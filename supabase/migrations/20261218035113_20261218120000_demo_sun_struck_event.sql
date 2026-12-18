/*
# Demo "Sun Struck" event by SZABIST Student Council + rich sales history

1. Purpose
Give the organizer analytics a realistic dataset:
- New published event "Sun Struck — Winter Music Fest" on Dec 20, 2026 at
  SZABIST, organized by the SZABIST Student Council (the existing demo
  organizer account, renamed from "SZABIST Media Society").
- 20 paid tickets sold across 10 student accounts with realistic timing:
  spread over 8 days with two clear peak days and strong evening peaks
  (7-9 PM), so the sales-timeline charts show meaningful shapes.

2. Data
- Event: capacity 150, PKR 1200, published, cover photo, entry SOP.
- Organizer profile: society_name renamed to 'SZABIST Student Council' (no
  other field changes, no other organizer affected).
- Bookings: status 'confirmed', created_at back-dated across Dec 6-13, 2026
  with evening-weighted hours. Tickets: 'valid', one row per seat.
- booked_seats set to 20 to match.

3. Security
- No schema or policy changes. Idempotent: skips if the event already exists.
*/

UPDATE public.profiles
SET society_name = 'SZABIST Student Council'
WHERE id = '9772a02b-fade-4207-94d5-0e6bd9172e9c'
  AND society_name = 'SZABIST Media Society';

INSERT INTO public.events (
  name, description, venue, event_type, ticket_price, total_capacity,
  starts_at, ends_at, booking_deadline, cancellation_cutoff,
  entry_sop, gender_restriction, status, organizer_id, university_id, cover_url, booked_seats
)
SELECT
  'Sun Struck — Winter Music Fest',
  'SZABIST Student Council brings you Sun Struck, the biggest winter music festival of the season: live bands, food stalls, and a sunset headline set on the main lawn. Open to students of all partner universities.',
  'SZABIST Main Lawn, Karachi',
  'society',
  1200,
  150,
  '2026-12-20T15:00:00+05:00',
  '2026-12-20T21:00:00+05:00',
  '2026-12-19T23:59:00+05:00',
  '2026-12-19T18:00:00+05:00',
  'Bring your student ID card and e-ticket. Gates open at 2:00 PM. No outside food, no professional cameras.',
  'all',
  'published',
  '9772a02b-fade-4207-94d5-0e6bd9172e9c',
  'bb2e5398-3437-4a79-9861-5786bb847592',
  'https://images.pexels.com/photos/14267300/pexels-photo-14267300.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
  0
WHERE NOT EXISTS (SELECT 1 FROM public.events WHERE name = 'Sun Struck — Winter Music Fest');

DO $$
DECLARE
  v_event uuid;
  v_students uuid[];
  v_code text;
  v_qty integer;
  v_at timestamptz;
  v_sid uuid;
  i integer;
  seat integer;
  -- day-offset from Dec 6, hour, minute, qty — evening-weighted with two peaks
  v_seed integer[] := ARRAY[
    0,20,15,1,  0,21,40,1,  0,19,5,2,
    1,13,30,1,  1,20,45,2,
    2,18,10,1,
    3,21,20,3,  3,22,5,1,
    4,12,15,1,  4,19,50,1,
    5,20,30,2,  5,21,15,1,
    6,17,45,1,
    7,20,0,2
  ];
  v_n integer;
BEGIN
  SELECT id INTO v_event FROM public.events WHERE name = 'Sun Struck — Winter Music Fest';
  IF v_event IS NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.bookings WHERE event_id = v_event) THEN RETURN; END IF;

  SELECT array_agg(id ORDER BY id) INTO v_students
  FROM public.profiles WHERE role = 'student' AND status = 'active';
  IF v_students IS NULL OR array_length(v_students, 1) = 0 THEN RETURN; END IF;

  v_n := 0;
  FOR i IN 1..(array_length(v_seed, 1) / 4) LOOP
    v_at := ('2026-12-' || lpad((6 + v_seed[(i-1)*4+1])::text, 2, '0') || 'T' ||
             lpad(v_seed[(i-1)*4+2]::text, 2, '0') || ':' ||
             lpad(v_seed[(i-1)*4+3]::text, 2, '0') || ':00+05:00')::timestamptz;
    v_qty := v_seed[(i-1)*4+4];
    v_n := v_n + 1;
    v_sid := v_students[(v_n - 1) % array_length(v_students, 1) + 1];
    v_code := 'BK-SUN' || lpad(v_n::text, 3, '0');

    INSERT INTO public.bookings (booking_code, student_id, event_id, quantity, total_amount, status, created_at, updated_at)
    VALUES (v_code, v_sid, v_event, v_qty, 1200 * v_qty, 'confirmed', v_at, v_at);

    INSERT INTO public.tickets (ticket_code, booking_id, event_id, attendee_id, seat_number, is_complimentary, status, created_at)
    SELECT 'TK-SUN' || lpad((v_n * 10 + gs)::text, 4, '0'), b.id, v_event, v_sid, gs, false, 'valid', v_at
    FROM public.bookings b
    CROSS JOIN generate_series(1, v_qty) AS gs
    WHERE b.booking_code = v_code;
  END LOOP;

  UPDATE public.events SET booked_seats = 20 WHERE id = v_event AND booked_seats = 0;
END $$;
