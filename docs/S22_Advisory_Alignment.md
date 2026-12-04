# S22: Alignment with the advocates' pre-launch advisory

Source: Formal Legal Advisory, Chebet Mukasa & Company Advocates, ref CMC/ADV/ZH/01/2026, 21 Nov 2026. Migration `0025_advisory_alignment.sql`.

## What the advisory asked for, and where it stands

| Advisory item | Status after S22 |
|---|---|
| Delete identifiable test footage (G1) | Checked 25 Nov 2026: two test videos exist, both of a test house interior, nothing identifying. Founder confirmed they may stay. No action needed. |
| Purge videos showing bystanders or number plates within 24 hours | **Built.** New reviewer reason `t2_bystander_or_plate` (reject or needs changes). The video job now runs hourly and deletes such footage on its next run, overriding the usual evidence freeze and any open appeal. The decision, readings and fingerprint stay. |
| Raw video 90 days after decision | Already built (S5e). |
| GPS readings and video hashes 3 years; decisions and property documents 6 years; pseudonymised audit logs 7 years | **Written down, not yet automated.** `governance.retention_schedule` holds all six periods and marks each `automated` or `not_yet_automated`. Deleting stored document files after the period (and the matching rows) is a later step and must wait until real data exists. |
| Badge label "Document & Live-Location Checked" with a disclaimer | **Built** for the video badge (English and Swahili), with the disclaimer shown under the badge. The documents-only badge keeps the label "Documents checked" and its footnote on public pages. |
| Official Ardhisasa search and signed owner letter of authority | **Offered as document types** (`ardhisasa_search`, `owner_authority_letter`). Making them *required* before a case can be submitted changes the proof rule and is held for a decision with the advocates (it affects every pilot manager). |
| Flat per-case fee for reviewers, never per-approval | **Built.** New cost input `reviewer_fee_per_case`; when entered, the cost report charges decided cases x fee (approved or not) instead of hours x hourly placeholder. The hourly rate stays as the fallback. The report still must not be used to pay or rank reviewers. |
| Tier 2 consent notice disclosing hosting | **Built.** The recording notice and the privacy notice now say: database and files in Ireland (Supabase), application server in the Netherlands (Railway, Amsterdam), website served from Germany (Vercel, Frankfurt). Please have the advocates confirm this wording against their "Ireland/Netherlands" line. |
| Manager Terms, Privacy Policy | Drafts exist (S9); retention lines in the privacy draft now carry the advisory periods. Still marked DRAFT. |
| DCI Good Conduct certificates for reviewers | Process step, not software. Added to the open items list. |

## Not software: founder and advocate actions (Gate G1)
Incorporation (company-name question below), KIPI trade marks, IP assignment, ODPC registration, signed DPIA, Vercel off Hobby, DPAs with Supabase, Railway, Vercel and the ID provider. Fees quoted: Phase 1 KES 95,000 + VAT + about KES 38,500 filing; Phase 2 KES 220,000 + VAT + ODPC fees.

## Questions to put to the advocates
1. The advisory says "register Edupato Homes Limited". The CR12 already shows Edupato Enterprise Limited. Use it, rename it, or form a new company?
2. "Pin edge servers to the EEA": what exactly is required of Vercel (function region, edge network)? Today the web functions run in Frankfurt (fra1) but the edge network is global.
3. Should the Ardhisasa search and owner letter become mandatory proof, and for which badge?
4. Wording of the disclaimer on the badge.

## Safeguards unchanged
Human decisions only; no continuous tracking; T2_ENABLED stays off; PUBLIC_SEARCH_ENABLED stays unset.
