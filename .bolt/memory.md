# Project memory

## Product intent & audience

- UniPass: mobile-first university event ticketing & attendance management web app (Vite + React).
- Multi-university support; SZABIST, IBA, IoBM pre-loaded, admin can add more.
- Three roles:
  - **Students**: register with university email (domain-validated), upload profile photo + ID document for verification, browse/filterable event marketplace, book seats (overselling prevented at DB level), pay via sandbox JazzCash/Easypaisa/card with OTP, cancel with penalty rules, rate attended events, receive notifications (bell), gender-verified at signup. Can request photo/ID change anytime — photo-only or document-only submissions allowed; new image stays hidden pending admin approval (old one shows until then).
  - **Organizers**: dashboard analytics, create/edit events (incl. gender restriction), CSV export, complimentary tickets, camera gate scanner with attendee-photo verification, offline scan mode with queue + sync, bookings search, ticket revocation, student suspension, scan log, complaint/suggestion reports. Registration now captures organizer type (university society vs external company) with identity proof upload (society → university ID card; external → CNIC); applications can't be submitted without it.
  - **Super admins**: approve organizers (with ID/CNIC document review), verify students (document review), approve photo/ID change requests, manage universities, suspend/delete students, review reports. Organizer tab lists all organizers with type/status; suspend, reinstate, or delete — deletion cancels their upcoming events and fully refunds ticket-holders first.

## Brand personality & voice

- Trustworthy, official, campus-oriented tone; premium, non-cookie-cutter quality expected (per `.bolt/prompt`); user pushes for richer visuals and overall experience improvements.

## Visual design & UX direction

- Tailwind CSS + lucide-react icons; `@/` path alias.
- Navy-to-teal gradient accents, teal/orange glow, soft shadows, premium feel; shine-on-hover cards, gradient fallback covers for photo-less events.
- Header: frosted-glass bar; avatar dropdown (photo or initial badge) with name, role, log-out, notifications bell, and "Update photo / ID" entry for students; animated teal underline on active tabs.
- Split-screen premium sign-in on desktop, single card on mobile.
- Discover: gradient hero with embedded search; event cards with date chip, sold-out overlay, hover zoom/shine, teal title hover, white price pill; filters/sorting in one row.
- Page transitions fade-up; gradient primary buttons with press-down animation; blurred-backdrop modals (slide-up on mobile).
- Transaction History: outgoing arrow for payments, green incoming arrow for refunds with destination (e.g. "Easypaisa ••1234").
- Admin verification: side-by-side photo + ID review (PDF support), one-click approve; rejection requires typed reason; grace-period warning when rejecting ticket-holding students; organizer review modal shows uploaded ID/CNIC.
- Signup forms: password visibility eye toggles (login + both signups) and a live password checklist (8+ chars, upper/lowercase, number, special) with red-cross → green-tick per rule; Continue blocked until all rules pass. Inline red/green email-domain validation on step 1.
- Refund selector UX (JazzCash/Easypaisa/bank) with 03-prefixed mobile / account validation; card form with MM/YY + CVC checks.
- Females-only badges and booking errors; penalty tiers shown before payment; red banner with grace-period deadline during rejection window.
- My Tickets: live 30-minute countdown for unpaid bookings ("Complete payment within 24:59 or this booking is cancelled"); unpaid cancellation is one click with an explanatory screen (no refund form).
- "Update photo / ID" banner on My Tickets page (in addition to avatar menu) for approved students.
- All seeded events have real cover photos incl. the females-only "Women in Tech" summit; photos on Discover cards, detail pages, tickets; organizer form has "Cover image URL" field.

## Decisions, constraints & rationale

- Tech: Vite + React, JSX, hooks; no extra UI/icon/theme packages unless necessary (per `.bolt/prompt`).
- `tickets.booking_id` nullable for complimentary tickets (`issue_complimentary`).
- Refunds: only last 4 digits of account stored; card details validated at payment only, never stored.
- Gender verification at signup and gate for females-only events.
- Cancellation penalty tiers (6h/24h); organizer revoke = SOP violation, no refund, gate-invalid, student notified with reason.
- **Payment window:** unpaid bookings auto-cancel after 30 minutes via pg_cron sweep every 5 min — seats released, student notified, no refund (nothing paid). Countdown may read as expired up to ~5 min before DB job flips status.
- **Rejection grace period:** rejecting a ticket-holding approved student gives 48h (capped at 72h before earliest event) to re-upload; tickets valid during window, auto-cancelled with full refund on expiry; enforced via DB incl. `scan_ticket`; immediate rejection if no upcoming events; students re-apply for admin re-approval. Expiry automated via the same pg_cron sweep.
- **Photo/ID change flow:** upload → "pending" state → admin approves/declines with reason. Approved photo is always the rendered source (header avatar, gate scanner). Photo and document fields independently optional; legacy accounts missing file records auto-repaired in DB.
- Duplicate prevention: one account per email ("already exists, sign in instead" message); one registration ID per student per university enforced in DB.
- Email-domain mismatch blocked at signup step 1 with inline feedback.
- Approval/rejection actions queue confirmation emails to students.
- Organizer applications require identity proof; organizer deletion cascades: cancel upcoming events → full refunds to ticket-holders.
- Scan log records gate label, scanner identity, timestamp. Demo accounts exist (credentials/OTP omitted); payments sandbox-only.
- Notification log + dedup table ready for edge function; real email/WhatsApp not wired.
- Ratings restricted to attendees. Typecheck and production build verified passing. UI polish passes stay additive to core booking/scanner logic.

## Open questions & assumptions

- Awaiting user test of: photo-change flow (update → approval → immediate visibility), unpaid-booking countdown/cancellation, organizer signup with identity proof, admin organizer management tab.
- Manual preview walkthrough pending: females-only booking as male test account, ticket revocation, full rejection-grace flow, split-screen login, Discover cards, new event photos.
- Production payment provider keys? Automated refund payouts to JazzCash/Easypaisa/bank supported?
- Which provider will plug into the notification log for email/WhatsApp?
- Verification requirements for societies vs external companies beyond ID card/CNIC (e.g. society approval letter from university)?
- Additional universities/email domains beyond the pre-loaded three?
- Scanner: hardware/device constraints beyond browser camera?
- Assumed real cover images via URL are acceptable long-term vs. uploaded files — confirm if uploads are wanted for organizers.