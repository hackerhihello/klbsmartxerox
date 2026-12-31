# Verification and release checklist

## Verified locally

- TypeScript check and Vite builds for customer, owner and administrator.
- Vitest pricing, ordered ranges, booklet imposition and an isolated Convex workflow with two shops, real password hashing, generated JPEG, PDF generation, tenant isolation, invalid content, invalid price, editing, duplicate approval, competing claims, one-time download, payment confirmation, completion, deletion, stalled claims, explicit retry, customer cancellation and logout. These run in convex-test with no deployed backend.
- Chrome tests used fictional files for OpenCV detection of a tilted card, a two-card A4 preview and PDF download, page selection and two-up printing. Hindi and Kannada service selectors were also exercised.
- The Electron package reached device setup with the restricted preload bridge. Windows CIM inventory returned two installed queues and zero available physical candidates. No paper was printed.
- Gradle built a debug APK. Android apksigner verified development signatures. Neither device installation nor release signing was tested.

## Live acceptance with fictional data

1. Deploy to a dedicated development instance. Sign in as administrator, owner, staff, and a second unrelated shop in separate browser profiles. Confirm the second shop cannot read the first shop's dashboard, files, stations or payments. Confirm the admin cannot download documents. Test disabled accounts, expired sessions and closed shops.
2. Scan a printed QR from a phone. Test white, dark and coloured surfaces, reflected light, perspective, rotated originals, low contrast and failed detection. Adjust the four handles, rotate and reset. Verify both sides, fine print and machine-readable codes on the preview and physical print. Confirm an actual-size card measures 85.60 by 53.98 mm. Reject clipped or misaligned results.
3. Submit a fictional PDF and check the notification, price, tracking link and wait estimate. Verify there is no spooler entry before approval. Hold or reject another order. Test changing layout before payment. Confirm the UPI selection alone never marks an order paid.
4. Approve a single job with two paired stations. Verify only the selected station claims it and prints exactly one requested set. Exercise simplex, duplex, multiple copies, colour, A3 and photo trays. Check for driver dialogs and measure margins. Disconnect the network during a claim, during transfer and after spooling. Never auto-reprint after ambiguity. Require an operator to inspect the physical output before retrying. Test offline, jammed, empty and revoked stations.
5. Confirm completion manually. Verify access closes and the storage object and temporary Windows PDF disappear. Check the deletion retry table after a revoked Drive grant. Restore authorization and confirm removal. Check a 24-hour abandoned order, a customer request, and cancellation before the claim. Deletion cannot recall an already downloaded document or a printer's internal spool file.
6. Authorize two independent Google accounts. Check private file ownership, quota exhaustion, reconnection and expiry. Verify that shop A never reads shop B's Drive documents. Check no sensitive data appears in logs, analytics or error reporting.
7. Confirm receipts and cash or UPI collection independently. Verify Android login, QR links, mobile camera, browser translations and touch controls on target devices. Review storage, support and account-deletion language with the business before public launch.

## Known gaps

- Cloud deployment was not performed. The anonymous development CLI was blocked by automatic approval review because external code transfer could not be ruled out. No live Convex sync, Vercel URL, Google grant or payment provider was tested. Payment and subscription verification are manual.
- OpenCV uses contour detection, perspective correction and mild contrast adjustment. It does not classify identity types, read identity numbers, reliably infer upside-down text or remove all shadows. Photo colour fills the empty area behind a photo. It does not segment a person or replace an opaque background. Printed sheets are rasterized at 210 dpi. Check fine detail manually. Manual positioning applies to the card group. Owner edits apply to prepared sheets, not individual original elements.
- Temporary and Convex settings currently use the same short retention policy. No long-term storage is offered. The Drive integration creates folders but does not move documents through them. Failed submissions require resubmission. Add orphan reconciliation for interruption between external storage writes and database commits. Review server action size and execution limits under load.
- Station completion is manual. There is no native per-job hardware completion signal, active-spool cancellation or recovery of approved jobs stranded on a revoked device. Cancel an unclaimed order and submit again. Re-pairing creates a new station. Refresh printer drivers and review the bundled PDF helper before production.
- Reports use the latest 500 shop orders and at most 1,000 records per admin category. Payment reporting uses order date. Implement full ledger aggregation, tax invoice fields and reconciliation before using the figures for accounting. Prices cover built-in services and presets. Arbitrary new service creation is not implemented.
- Kannada and Hindi cover primary customer controls and some dashboard actions. Other copy, admin screens and errors still use English. Receipts use a Latin font. The account-deletion page submits or directs users to a support workflow, with final deletion handled manually. There is no automated account erasure, recovery flow, MFA or verified mobile ownership.
- Before accepting real identity documents, independently review access controls, bearer-session handling, abuse prevention, key rotation, audit retention, browser and OS caches, logging, driver reliability, data protection and third-party redistribution. Conduct load and security testing. Review development dependency advisories separately. Use signed release artifacts.

## Pilot artifact checksums

- Windows 1.0.1 SHA-256 `6120241B004A51BB53B31E671BB14FA78CF0F6E1C9323EEAD9337EB39E0CE05C`
- Android debug SHA-256 `E1DE46EEC35E5E24B9D42B0255BD5C704C56178B612D940B9C69FB8A7722D11E`
