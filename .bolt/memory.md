# Project memory

## Product intent & audience

- UniPass: mobile-first university event ticketing & attendance management web app (Vite + React).
- Multi-university support; SZABIST, IBA, IoBM pre-loaded, admin can add more.
- Three roles:
  - **Students**: register with university email (validated against approved domains, e.g. szabist.pk), upload profile photo (white-background guidelines) + student ID for verification, browse searchable/filterable event marketplace, book seats (overselling prevented at DB level), pay via sandbox JazzCash/Easypaisa/card with OTP step (sandbox code: 1234), receive QR tickets, cancel before cutoff with automatic refunds, rate attended events.
  - **Organizers**: dashboard with revenue, tickets sold, attendance %, feedback analytics; create/edit events, view bookings, CSV export, issue complimentary tickets (faculty/VIP/sponsor/special invitation), camera gate scanner showing attendee photo for verification; rejects duplicates, cancellations, refunds, wrong-event tickets; offline scan mode with queue + sync on reconnect.
  - **Super admins**: approve organizer applications, verify students, manage universities.

## Brand personality & voice

- No explicit brand guidance yet; product implies trustworthy, official, campus-oriented tone.
- Not cookie-cutter; polished, production-worthy (per `.bolt/prompt` global instructions).

## Visual design & UX direction

- Tailwind CSS + lucide-react for icons (logos included); lucide icons used for logos per global instructions.
- `@/` path alias for imports (maps to `src/`).
- Mobile-first; student flows (browse → book → pay → ticket) should be touch-friendly; scanner UI is a camera-first gate experience.

## Decisions, constraints & rationale

- Tech: Vite + React, JSX, React hooks; avoid installing extra UI/icon/theme packages unless necessary (per `.bolt/prompt`).
- Schema: `tickets.booking_id` was made nullable to support complimentary tickets (no booking) — the `issue_complimentary` function required this fix.
- Realistic demo seed data in DB: demo accounts, events, bookings, payments, scans, feedback.
- Demo accounts (password `DemoPass123!`): `admin@unipass.pk`, `media.society@szabist.pk`, `ayesha@szabist.pk`.
- Payments sandbox-only (JazzCash/Easypaisa/card); OTP step uses code 1234.
- Overselling protection enforced at database level.
- CSV export for bookings; refunds automatic on pre-cutoff cancellation.
- Notification log table + deduplication exist, ready for an edge function; real email/WhatsApp delivery not yet wired.
- Feedback ratings restricted to attendees of the event.
- Typecheck and production build verified passing.

## Open questions & assumptions

- Which real payment provider keys will be used for production?
- Email/WhatsApp delivery: which edge function/provider will plug into the notification log?
- Additional universities/domains beyond SZABIST, IBA, IoBM?
- Check-in scanner: any hardware/device constraints beyond browser camera?