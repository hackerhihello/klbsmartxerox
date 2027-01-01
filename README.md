# KLB Smart Xerox

Development build for a shop pilot. Use fictional inputs until the deployment, print drivers, storage lifecycle and privacy controls have passed acceptance. This repository is independent of any hotel application.

## Try it locally

Use Node 22.13+ and npm. Run from the root in PowerShell.

```powershell
npm.cmd ci --legacy-peer-deps
npm.cmd run dev
```

Open the address shown by Vite. With no shop parameter the landing page is a local demo. Select ID cards, try the sample twice, check the corner handles, then preview and download. No order is created in this mode. The sample is a fictional club card. Add ?app=owner or ?app=admin for the other portals. A live shop link uses ?shop=your-slug. The URL fragment after submission is a private tracking credential.

The prebuilt local customer site can also be served with the following command.

```powershell
node_modules\node\bin\node.exe node_modules/vite/bin/vite.js preview --outDir release/customer --host 127.0.0.1 --port 4180 --strictPort
```

## Deliverables

| Path | Purpose |
| --- | --- |
| apps/customer-web | Mobile upload, crop, page setup, proof, order and guest tracking |
| apps/owner-dashboard | Live queue, payments, manual completion, pricing, QR, reports and team |
| apps/owner-mobile and android | Capacitor owner client and native Gradle project |
| apps/windows-print-agent and packages/printing | Sandboxed Electron renderer, tray, device pairing, CIM discovery and silent printing |
| apps/super-admin | Platform accounts, shop activation, plans, tickets and export |
| packages/ui, packages/shared, packages/document-processing | Shared design, pricing, PDF.js, pdf-lib and OpenCV |
| convex | Indexed schema, auth, queries, transactional jobs, binary actions, private file storage, cleanup and audit |
| release/customer, release/owner, release/admin | Standalone web build directories. Rebuild after supplying deployment variables |
| release/KLB Smart Xerox Setup 1.0.1.exe | Unsigned Windows x64 pilot installer |
| release/KLB-Smart-Xerox-debug.apk | Android debug build |
| docs/SETUP.md | Convex, Vercel, station and Android instructions |
| docs/ACCEPTANCE.md | Test plan, limitations and release gates |

## Commands

| Command | Result |
| --- | --- |
| npm run build | Typecheck and build default website into dist |
| npm run web | Build all three web sites into release |
| npm run owner / npm run admin | Build one portal into dist |
| npm test | Vitest and isolated convex-test workflow |
| npm run e2e | Build and run Playwright Chrome tests against compiled customer assets |
| npm run mobile | Compile owner client and sync Capacitor |
| npm run windows | Compile owner client, bundle main process and build NSIS installer |

## Workflow

PDF and image inputs are processed on the customer device. The browser rasterizes selected pages, applies a perspective warp to adjusted corners, arranges the pages and displays the JPEG sheets. The backend checks JPEG data, dimensions, bounds and prices, re-encodes images with Sharp and generates a new PDF. It does not send the uploaded file directly to a printer. The exported proof and stored sheets can differ slightly from JPEG recompression. Rasterization removes searchable PDF text and interactive elements. Maximum input is 20 files of 100 MB each (Super Admin can set 1–100 MB per registered shop using Save upload limit), 300 selected pages and 14 MB of prepared JPEGs combined. Keep orders smaller on mobile devices.

Only a shop member can create an approved job. The chosen station must claim the job in a transaction before a single authorized download. A previous claim cannot be reused. After a transfer to the printing tool the status is Sent. Confirm physical output in the dashboard. Five minutes without a claim result triggers Uncertain. Check the output tray and queue before retrying. A retry needs a separate confirmation and creates a new job ID. Completion closes access immediately and schedules deletion. The maximum document access window is 24 hours. Daily cleanup at midnight India time removes order history and related payments older than seven days. Reprinting after deletion needs a fresh upload.

Rates are in rupees. The default document rate is per printed side. A4 monochrome duplex pairs use the sheet rate with an odd side billed at the normal rate. Colour, ID and photo rates override mono paper prices. Discounts use the total printed side count before minimum charge and GST. An ID or photo service is billed per prepared side. Cash and UPI require independent shop confirmation.

## Important boundaries

These are test artifacts. No account, cloud deployment, payment provider or printer is included. See the acceptance document before using sensitive data or distributing the binaries. No secrets belong in this repository. The app uses an npm dependency containing a SumatraPDF executable. Review redistribution, notices, corresponding source and patch requirements before publishing a Windows release.
# klbsmartxerox
