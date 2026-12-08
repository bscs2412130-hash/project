# UniPass — University Event Ticketing

UniPass replaces paper tickets with secure, verified digital tickets for university events across Pakistan. Students discover events, book seats, pay through sandbox gateways (JazzCash / Easypaisa / card), and enter with a QR ticket that gate staff scan against their registered photo.

## Technology stack

- React 18 + TypeScript (Vite)
- Tailwind CSS (navy / teal / orange theme, dark-mode ready)
- Supabase — Postgres database, Auth, Storage, Row Level Security, atomic DB functions
- QR generation (qrcode.react) and camera scanning (@zxing/library)
- React Router

## Demo accounts

All demo accounts use the password `DemoPass123!`

| Role      | Email                       |
|-----------|-----------------------------|
| Super Admin | admin@unipass.pk          |
| Organizer | media.society@szabist.pk    |
| Student   | ayesha@szabist.pk           |
| Student   | bilal@iba.edu.pk            |
| Student   | sana@iobm.edu.pk            |

Demo accounts were seeded directly into the database with realistic events, bookings, payments, refunds, scans and feedback. Do not reuse the demo password in production.

## Features

### Students
- Registration with university email domain validation, mandatory profile photo (white-background guidelines, preview, size checks) and student ID document, stored in a private storage bucket
- Pending → approved verification flow
- Event marketplace with search, category / university / type / date filters and sorting
- Booking with live seat counts and atomic overselling prevention (Postgres function)
- Sandbox payments with method selection, OTP step (`1234`), processing / success / failure states and transaction receipts
- QR digital tickets, booking history, cancellation before cutoff with automatic refund
- Transaction history (successful, pending and failed payments and refunds)
- Post-event feedback only for events they were scanned into

### Organizers
- Society registration, pending until admin approval
- Dashboard: tickets sold, complimentary issued, revenue, attendance %, event-wise breakdown
- Event create/edit with capacity, pricing, booking deadline, cancellation cutoff and entry SOP
- Bookings list with CSV export
- Complimentary ticket issuing (faculty / VIP / sponsor / special invitation) with unique QRs
- Gate Scanner: camera QR scan, photo verification screen, duplicate / cancelled / refunded / wrong-event rejection, offline mode with cached tickets and queued sync

### Super Admin
- Approve or reject organizer applications
- Verify student accounts
- Add universities with approved email domains, activate/deactivate them

## Security model

- Row Level Security on every table; owner-scoped policies for students, organizer-scoped policies for events, bookings, scans and analytics
- Atomic DB functions (`create_booking`, `confirm_payment`, `cancel_booking`, `process_refund`, `scan_ticket`, `issue_complimentary`, `record_offline_scan`) run as SECURITY DEFINER with EXECUTE revoked from public
- Student photos and ID documents live in a private storage bucket; only authenticated users can read, and uploads are restricted to the owner's folder
- No card numbers, CVVs, MPINs or OTPs are stored — sandbox flows only
- Offline scanning uses locally cached validation data and queues scans; cross-device duplicate detection is only guaranteed once connectivity returns and queued scans sync

## Notifications

A `notifications` table acts as a deduplicating log (unique per kind + channel + recipient + event). Email and WhatsApp channels are abstracted — wire real providers (e.g. WhatsApp Cloud API or Twilio, and an email service) through a Supabase Edge Function that writes to this table; the unique index prevents accidental duplicate sends. Reminder jobs can select unsent rows on a schedule.

## Running locally

1. `npm install`
2. Environment is pre-provisioned (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` in `.env`)
3. `npm run dev`

## Deployment

- `npm run build` produces the production bundle in `dist/`
- Point your host at the `dist/` output; set the same environment variables on the host

## Troubleshooting

- **Bookings fail with "sold_out"** — the atomic seat guard rejected the request; the event is genuinely at capacity or concurrently full
- **Camera won't start** — grant camera permissions; manual code entry is available as a fallback
- **Email rejected at signup** — the address must end with one of the university's approved domains
- **Offline sync** — scans recorded offline sync automatically when connectivity returns, or via the "Sync queued scans" button in the scanner
