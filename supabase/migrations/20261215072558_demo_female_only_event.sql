/*
# Demo females-only event

1. Purpose
Give the app a real females-only event so the feature is visible and testable:
- Discover page shows the "Females only" badge on its card.
- Male students get a clear error when trying to book it.
- The gate scanner enforces gender at entry.

2. Data
- One event "Women in Tech — Leadership Summit 2027", organizer = the same demo
  organizer who owns the other seeded events, category = first available.
- gender_restriction = 'female', published, capacity 200, price 0 (free) so any
  verified female student can book instantly without payment.
- Idempotent: inserts only if an event with this exact name does not exist.

3. Security
- No schema or policy changes.
*/

INSERT INTO public.events (
  name, description, venue, event_type, ticket_price, total_capacity,
  starts_at, ends_at, booking_deadline, cancellation_cutoff,
  entry_sop, gender_restriction, status, organizer_id, university_id, category_id
)
SELECT
  'Women in Tech — Leadership Summit 2027',
  'A females-only leadership summit: panel talks with industry mentors, networking, and career guidance. Open exclusively to female students.',
  'SZABIST Auditorium, Karachi',
  'university_hosted',
  0,
  200,
  '2027-04-10T10:00:00+05:00',
  '2027-04-10T16:00:00+05:00',
  '2027-04-09T23:59:00+05:00',
  '2027-04-09T23:59:00+05:00',
  'Bring your student ID card. Check-in opens 30 minutes before the start.',
  'female',
  'published',
  (SELECT organizer_id FROM public.events WHERE name = 'Spring Fusion Concert 2027' LIMIT 1),
  (SELECT university_id FROM public.events WHERE name = 'Spring Fusion Concert 2027' LIMIT 1),
  (SELECT id FROM public.event_categories ORDER BY name LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM public.events WHERE name = 'Women in Tech — Leadership Summit 2027');
