/*
# Allow standalone complimentary tickets

1. Modified Tables
- `tickets`: booking_id is now nullable. Complimentary tickets are issued
  directly against an event by an organizer and have no student booking row,
  so the NOT NULL constraint was incorrect. The issue_complimentary function
  and demo seed both require this.
*/

ALTER TABLE public.tickets ALTER COLUMN booking_id DROP NOT NULL;