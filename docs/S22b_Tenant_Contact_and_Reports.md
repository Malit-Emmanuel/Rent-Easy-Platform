# S22b — Tenant enquiries to managers, and reporting wrong or fake listings

**Status:** built, tested locally (API 420/420, web 58/58, typecheck clean). Migration 0026. **Ships switched OFF.**

## What it does
- On a visible listing (`supply.public_listings`), a signed-in person can send the manager a message (1–500 chars) and may tick, per message, "share my phone". Default is unticked.
- The manager's inbox (`/orgs/:orgId/enquiries`) shows message, first name, phone only if shared. Actions: mark seen, reply (in-app only), close. Nothing is sent to anyone's phone or email.
- Any signed-in person can report a listing: wrong price, wrong details, already let, fake or scam, other (note required). The manager sees reports against their listings but **never who reported**.
- Administrators (super_admin, support) decide each report in `/oversight/listing-reports`: uphold or dismiss with a note of 5+ characters, optionally withdrawing the listing. **A person decides every report; nothing is hidden automatically.** A reporter cannot decide their own report.
- Tenants see their messages, the replies and their reports at `/enquiries`.

## Safeguards
- Switch `TENANT_CONTACT_ENABLED` (unset = off). While off, POST endpoints return 404 and the home page shows the old "contact later" note. **Keep it off until the lawyer clears questions 11/15/20/25 of the founder letter.**
- Limits: `ENQUIRY_MAX_PER_DAY`, `REPORT_MAX_PER_DAY` (default 10 each) → 429. One open enquiry per person per listing; one open report per person per listing (409).
- Managers cannot enquire/report on their own organisation's listings (403).
- Audit events (`enquiry.created`, `listing_report.created`, `listing_report.decided`, `listing.withdrawn`) carry identifiers only, never message or note text.
- Privacy export ("My data") includes the person's enquiries and reports. Privacy notice (en + sw) has a new row; retention marked `[[to be advised]]`; policy version not bumped.
- Retention: registered in `governance.retention_schedule` as "To be advised by counsel / not_yet_automated". No automated deletion until counsel advises.

## Data (migration 0026)
`supply.enquiries`, `supply.listing_reports`, both RLS-on (no policies, as elsewhere), FK indexes, partial unique indexes for the one-open rules.

## Operator notes
- After push: apply 0026, check advisors, confirm Railway/Vercel deploy. Do **not** set `TENANT_CONTACT_ENABLED`.
- Sign-in from a listing returns to it via `/login?next=/homes/<id>` (only that exact shape is honoured).
- Swahili for the new `cn_*` keys needs the same native-speaker review as the rest.
