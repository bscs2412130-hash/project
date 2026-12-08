/*
# UniPass remaining enums

1. New Types
- `booking_status` (pending_payment, confirmed, cancelled, checked_in, refunded)
- `payment_status` (pending, success, failed)
- `refund_status` (pending, processing, completed, failed)
*/

DO $$ BEGIN
  CREATE TYPE public.booking_status AS ENUM ('pending_payment', 'confirmed', 'cancelled', 'checked_in', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_status AS ENUM ('pending', 'success', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.refund_status AS ENUM ('pending', 'processing', 'completed', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;