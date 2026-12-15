# Project memory

## Product intent & audience

- UniPass: mobile-first university event ticketing & attendance management web app (Vite + React).
- Multi-university support; SZABIST, IBA, IoBM pre-loaded, admin can add more.
- Three roles:
  - **Students**: register with university email (domain-validated), upload profile photo + ID document for verification, browse/filterable event marketplace, book seats (overselling prevented at DB level), pay via sandbox JazzCash/Easypaisa/card with OTP, cancel with penalty rules, rate attended events, receive notifications (bell), gender-verified at signup.
  - **Organizers**: dashboard analytics, create/edit events, CSV export, complimentary tickets, camera gate scanner with attendee-photo verification, offline scan mode with queue + sync, bookings search, ticket revocation, student suspension, scan log, complaint/suggestion reports.
  - **Super admins**: approve organizers, verify students (document review), manage universities, suspend/delete students, review reports.

## Brand personality & voice

- No explicit brand guidance; product implies trustworthy, official, campus-oriented tone.
- Polished, non-cookie-cutter, production-worthy (per `.bolt/prompt`).

## Visual design & UX direction

- Tailwind CSS + lucide-react icons; `@/` path alias (maps to `src/`).
- Navy-to-teal gradient accents with subtle teal/orange background glow; softer shadows; premium, modern feel.
- Header: frosted-glass bar; signed-in users get avatar (photo or initial-letter badge) opening a dropdown with name, role, log-out; notifications bell.
- Navigation: active tabs with animated teal underline.
- Discover page: gradient hero with badge-style tagline and embedded search; event cards show white price pill on photo, university name under title, teal title on hover.
- Buttons: subtle gradient primaries with press-down animation; refined badges; empty states in soft framed panels.
- Modals: blurred darkened backdrop, sticky translucent header, slide-up on mobile / centered on desktop.
- Mobile-first; touch-friendly student flows; scanner is camera-first gate UI.
- Transaction History: outgoing arrow + deducted amount for payments; incoming green plus arrow for refunds with destination shown (e.g. "Easypaisa ••1234").
- Admin verification UI: "Review" opens side-by-side photo + ID document view (PDF support), one-click approve; rejection requires typing a reason surfaced to the student.
- Refund UX: cancellation shows "Where should we send your refund?" selector (JazzCash / Easypaisa / bank) with 11-digit 03-prefixed mobile or account-number validation.
- Card payment form: expiry (MM/YY with expired/invalid-month checks) and CVC (3–4 digits).
- Females-only events get badges and clear booking errors; cancellation penalties (6h/24h tiers) shown before payment; welcome greetings on sign-in.

## Decisions, constraints & rationale

- Tech: Vite + React, JSX, React hooks; no extra UI/icon/theme packages unless necessary (per `.bolt/prompt`).
- `tickets.booking_id` nullable to support complimentary tickets (`issue_complimentary` function).
- Refund destinations: only last 4 digits of account/number stored; card details validated at payment time only, never stored.
- Gender verification enforced at signup and at the gate for females-only events.
- Cancellation penalty tiers (6-hour/24-hour windows) applied to refunds; organizer "revoke" issues no refund (student notified with reason); admin suspend/delete auto-cancels bookings with full refunds.
- Students can re-apply and update photo/ID, requiring admin re-approval.
- Scan log records gate label, scanner identity, and timestamp.
- Demo accounts exist (credentials intentionally omitted here): `admin@unipass.pk`, `media.society@szabist.pk`, `ayesha@szabist.pk`. Payments sandbox-only; OTP/demo codes omitted from memory.
- Notification log table + deduplication exist, ready for an edge function; real email/WhatsApp delivery not wired.
- Feedback ratings restricted to attendees. Typecheck and production build verified passing.
- UI polish passes were additive — booking, refund, admin review, and scanner logic untouched.

## Open questions & assumptions

- Manual walkthrough pending in preview: females-only booking as male test account, organizer ticket revocation.
- Production payment provider keys? Refund channel for real payouts — does the provider support automated payouts to JazzCash/Easypaisa/bank?
- Email/WhatsApp delivery: which edge function/provider will plug into the notification log?
- Additional universities/email domains beyond SZABIST, IBA, IoBM?
- Scanner: any hardware/device constraints beyond browser camera?
- Suggested but not requested: fancier event detail page, distinct sign-in screen design.