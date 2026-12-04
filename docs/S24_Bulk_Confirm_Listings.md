# S24 — Confirm several listings at once

Manager polish. No database change, no new switch.

## Why
A manager with many units must confirm each listing every 21 days or it is hidden. One button per listing is slow and tempts people to skip it.

## What changed
- Listings page: a tick box on every listing that can be confirmed (published or hidden-as-stale); a button "Select those that need confirming" (everything at day 14 or later, or already hidden); and "Confirm N as still available".
- Before confirming, the manager is asked to confirm that the homes are still available **and the five costs shown are still correct**. A person decides; nothing is confirmed automatically.
- API: `POST /orgs/:orgId/listings/confirm-many` with 1 to 200 listing ids. Only this organisation's listings that can be confirmed change; drafts, let, withdrawn and other organisations' listings are reported as skipped. Needs the same role as single confirmation. Each confirmation is audited as `listing.confirmed` with `bulk: true`.
- Fixed while testing: hovering any secondary button made its text dark on a dark red background (low contrast, app-wide). It now stays light with dark text.

## Checks
API 421 of 421 (one new test: bulk confirm, skipped ids, other organisation, bad input, tenant refused, audit flag). Web 61 of 61, types clean, build passes, automated accessibility scan clean on the page, including the hover state.

## Not in this slice
Messages reminding managers (waits for approved sender accounts). Pilot areas: waiting for the list from the founder (see below).
