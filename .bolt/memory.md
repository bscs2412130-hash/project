# Project memory

## Product intent & audience

- UniPass: mobile-first university event ticketing & attendance management web app (Vite + React).
- Multi-university support; SZABIST, IBA, IoBM pre-loaded, admin can add more.
- Three roles:
  - **Students**: register with university email (domain-validated), upload profile photo + ID document for verification, browse/filterable event marketplace, book seats (overselling prevented at DB level), pay via sandbox JazzCash/Easypaisa/card with OTP, cancel with penalty rules, rate attended events, receive notifications (bell), gender-verified at signup.
  - **Organizers**: dashboard analytics, create/edit events (incl. gender restriction), CSV export, complimentary tickets, camera gate scanner with attendee-photo verification, offline scan mode with queue + sync, bookings search, ticket revocation, student suspension, scan log, complaint/suggestion reports.
  - **Super admins**: approve organizers, verify students (document review), manage universities, suspend/delete students, review reports.

## Brand personality & voice

- No explicit brand guidance; product implies trustworthy, official, campus-oriented tone.
- Polished, non-cookie-cutter, production-worthy (per `.bolt/prompt`). User has explicitly asked for premium UX/visual quality — expect continued polish requests.

## Visual design & UX direction

- Tailwind CSS + lucide-react icons; `@/` path alias (maps to `src/`).
- Navy-to-teal gradient accents with subtle teal/orange background glow; softer shadows; premium, modern feel.
- Header: frosted-glass bar; avatar dropdown (photo or initial-letter badge) with name, role, log-out; notifications bell; active tabs with animated teal underline.
- **Sign-in screen**: premium split-screen on desktop — branded navy-teal panel with UniPass highlights beside the form; single clean card on mobile; sign-in button with arrow icon.
- **Discover page**: search embedded inside a larger gradient hero (Airbnb/Eventbrite style); event cards have bold date chip (month + day) on photo, "Sold out" image overlay, photo zoom on hover, shine sweep on hover, teal icons, "View details →" hover hint; white price pill on photo; university name under title; teal title on hover. Filters and sorting in a single tidy row.
- Gradient fallback covers for events without photos.
- Page transitions: soft fade-up animation between routes in AppLayout.
- Buttons: subtle gradient primaries with press-down animation; empty states in soft framed panels; cards have shine-on-hover effect.
- Modals: blurred darkened backdrop, sticky translucent header, slide-up on mobile / centered on desktop.
- Mobile-first; touch-friendly student flows; scanner is camera-first gate UI.
- Transaction History: outgoing arrow + deducted amount for payments; incoming green plus arrow for refunds with destination shown (e.g. "Easypaisa ••1234").
- Admin verification UI: "Review" opens side-by-side photo + ID document view (PDF support), one-click approve; rejection requires typing a reason; warning explains grace-period consequences when rejecting a student holding tickets.
- Refund UX: cancellation shows "Where should we send your refund?" selector (JazzCash / Easypaisa / bank) with 11-digit 03-prefixed mobile or account-number validation.
- Card payment form: expiry (MM/YY with expired/invalid-month checks) and CVC (3–4 digits).
- Females-only events get badges and clear booking errors; cancellation penalties (6h/24h tiers) shown before payment; welcome greetings on sign-in.
- Student verification screen shows a red banner with the exact grace-period deadline during a rejection window.

## Decisions, constraints & rationale

- Tech: Vite + React, JSX, React hooks; no extra UI/icon/theme packages unless necessary (per `.bolt/prompt`).
- `tickets.booking_id` nullable to support complimentary tickets (`issue_complimentary` function).
- Refund destinations: only last 4 digits of account/number stored; card details validated at payment time only, never stored.
- Gender verification enforced at signup and at the gate for females-only events; organizer event form includes a "Gender restriction" dropdown.
- Cancellation penalty tiers (6h/24h windows) applied to refunds; organizer "revoke" is for SOP violations (e.g. borrowed ID), issues no refund, student notified with reason, ticket invalid at gate.
- **Student rejection with grace period:** rejecting an already-approved student who holds tickets gives 48 hours to re-upload documents, capped at 72 hours before their earliest upcoming event. Tickets stay valid during the window; on expiry, tickets are auto-cancelled with full refund. Students with no upcoming events are rejected immediately. Enforced via DB logic (including `scan_ticket` gate checks). Students can re-apply and update photo/ID, requiring admin re-approval.
- **Grace-period expiry automation (done):** pg_cron sweep function runs every 5 minutes, cancels expired-window tickets with full refund and sends an explanatory notification; admin-triggered path still works alongside it.
- Scan log records gate label, scanner identity, and timestamp.
- Demo accounts exist (credentials intentionally omitted here): `admin@unipass.pk`, `media.society@szabist.pk`, `ayesha@szabist.pk`. Payments sandbox-only; OTP/demo codes omitted from memory.
- Notification log table + deduplication exist, ready for an edge function; real email/WhatsApp delivery not wired.
- Feedback ratings restricted to attendees. Typecheck and production build verified passing.
- UI polish passes are additive — booking, refund, admin review, and scanner logic untouched (grace-period gate check is the deliberate scanner change).

## Open questions & assumptions

- Which screens get the polish treatment next? User was offered My Tickets, event detail page, or organizer dashboard — awaiting their pick.
- Manual walkthrough pending in preview: females-only booking as male test account, organizer ticket revocation, full rejection-grace-period flow (including automated expiry), new split-screen login, upgraded Discover cards.
- Production payment provider keys? Refund channel for real payouts — does the provider support automated payouts to JazzCash/Easypaisa/bank?
- Email/WhatsApp delivery: which edge function/provider will plug into the notification log?
- Additional universities/email domains beyond SZABIST, IBA, IoBM?
- Scanner: any hardware/device constraints beyond browser camera?
- Suggested but not requested: fancier event detail page.