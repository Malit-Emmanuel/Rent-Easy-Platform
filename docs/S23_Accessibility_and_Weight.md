# S23 — Accessibility and page-weight pass

Web only. No API, database or data change. No new switch.

## Method
Automated scan (axe-core, WCAG 2.0/2.1 A and AA plus best practice) of 10 pages (welcome, login, homes search, a home, privacy, terms, verified, my messages, manager inbox, report queue), in English and Swahili, at phone (390 px) and desktop (1280 px) widths, with the API mocked. Plus a keyboard check of the skip link and a read of the production build sizes.

## Found and fixed
- **No main landmark** on public pages, the sign-in frame and the phone top bar → each frame now has one `<main id="main">`; the phone top bar is a `<header>`.
- **Skip link** ("Skip to main content" / "Ruka hadi maudhui makuu") added to all three frames; appears on first Tab and moves focus to the main area.
- **Low-contrast language label** in the side bar footer → readable colour.
- **Two navigations with the same name** ("Legal") on privacy and terms → the page tabs are now named "Privacy notice / Terms of use".
- Result after the fixes: **0 violations** across all pages, both languages, both widths.

## Page weight
Largest first-load JavaScript is 143 kB (property page, welcome, verified); search and home pages 135–136 kB. No page images are loaded by the public pages. No budget breach; nothing to cut now.

## Checks
Web tests 60 of 60 (2 new: landmarks and skip links, footer contrast), types clean, build passes.

## Not covered (needs people)
Screen-reader listening test (NVDA / TalkBack) and a real low-end phone on a slow connection. Automated scans find about a third of accessibility problems; one session with a real assistive-technology user before launch is recommended. Swahili for the new skip link joins the review sheet.
