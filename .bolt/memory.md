# Project memory

## Product intent & audience

- UniPass: mobile-first university event ticketing & attendance management web app (Vite + React).
- Multi-university support; SZABIST, IBA, IoBM pre-loaded, admin can add more.
- Three roles:
  - **Students**: register with university email (domain-validated), upload profile photo + ID document (student ID card or CNIC) for verification, browse/filterable event marketplace, book seats (overselling prevented at DB level), pay via sandbox JazzCash/Easypaisa/card with OTP, cancel before cutoff with refunds, rate attended events.
  - **Organizers**: dashboard analytics, create/edit events, CSV export, complimentary tickets, camera gate scanner with attendee-photo verification, rejects duplicates/cancellations/refunds/wrong-event tickets, offline scan mode with queue + sync.
  - **Super admins**: approve organizers, verify students (document review), manage universities.

## Brand personality & voice

- No explicit brand guidance yet; product implies trustworthy, official, campus-oriented tone.
- Polished, non-cookie-cutter, production-worthy (per `.bolt/prompt` global instructions).

## Visual design & UX direction

- Tailwind CSS + lucide-react icons; `@/` path alias (maps to `src/`).
- Design language established in a UI polish pass: navy-to-teal gradient accents with subtle teal/orange background glow; softer shadows; premium, modern feel.
- Header: frosted-glass bar; signed-in users get avatar (photo or initial-letter badge) opening a dropdown with name, role, log-out.
- Navigation: active tabs highlighted with animated teal underline.
- Discover page: gradient hero with badge-style tagline and embedded search bar; event cards show a white price pill on the photo, university name under title, teal title on hover.
- Buttons: primary buttons use subtle gradient with press-down animation; smaller refined badges; empty states in soft framed panels.
- Modals: blurred darkened backdrop, sticky translucent header, slide-up on mobile / centered on desktop.
- Mobile-first; touch-friendly student flows; scanner is a camera-first gate UI.
- Transaction History convention: outgoing arrow + deducted amount for payments; incoming (green plus) arrow for refunds with refund destination shown (e.g. "Easypaisa ••1234").
- Admin verification UI: "Review" button opens side-by-side photo + ID document view (PDF support), one-click approve; rejection requires typing a reason surfaced to the student.
- Refund UX: cancellation shows "Where should we send your refund?" selector (JazzCash / Easypaisa / bank) with mobile-number (11 digits starting 03) or account-number validation.
- Card payment form: expiry (MM/YY with expired/invalid-month checks) and CVC (3–4 digits) fields.

## Decisions, constraints & rationale

- Tech: Vite + React, JSX, React hooks; no extra UI/icon/theme packages unless necessary (per `.bolt/prompt`).
- `tickets.booking_id` nullable to support complimentary tickets (required by `issue_complimentary` function).
- Refund destinations: only last 4 digits of the account/number stored; card details validated at payment time only, never stored.
- Demo accounts exist (shared demo password intentionally omitted here); accounts: `admin@unipass.pk`, `media.society@szabist.pk`, `ayesha@szabist.pk`.
- Payments sandbox-only (OTP sandbox code exists, omitted here). Overselling protection at DB level; automatic refunds on pre-cutoff cancellation.
- Notification log table + deduplication exist, ready for an edge function; real email/WhatsApp delivery not wired.
- Feedback ratings restricted to attendees. Typecheck and production build verified passing.
- UI polish pass was additive only — booking, refund, admin review, and scanner logic untouched.

## Open questions & assumptions

- Production payment provider keys? Refund channel for real payouts — does the chosen provider support automated payouts to JazzCash/Easypaisa/bank?
- Email/WhatsApp delivery: which edge function/provider will plug into the notification log?
- Additional universities/email domains beyond SZABIST, IBA, IoBM?
- Scanner: any hardware/device constraints beyond browser camera?
- Further visual pushes suggested but not requested: fancier event detail page, distinct sign-in screen design.