# Environment and pilot setup

## Dedicated Convex backend

1. Create a new Convex project for KLB Smart Xerox. Start in this project's root with no inherited CONVEX_DEPLOYMENT or CONVEX_DEPLOY_KEY. Do not select an existing hotel deployment. Keep the development and production deployments separate.
2. Install packages with npm ci --legacy-peer-deps. Run npx convex dev --configure new for a new project, or select the already created dedicated project with npx convex dev --configure existing. Verify the project displayed by the CLI before pushing code. The schema, HTTP routes, storage actions and one-minute cleanup cron are under convex. Keep the generated local environment file private.
3. In the dedicated deployment's environment settings, set BOOTSTRAP_KEY to a unique random secret. Generate it locally with a password manager. Ensure that Node actions can install the external Sharp package. Use the deployment's .convex.cloud URL for VITE_CONVEX_URL and the public customer website base URL without query parameters for VITE_CUSTOMER_URL in .env.local. Restart Vite after changes.
4. Use the admin build or ?app=admin and First-time setup. Enter the bootstrap secret, administrator login and a unique password. Remove the server bootstrap secret immediately after successful creation. It is accepted only for the initial admin. Team accounts support a phone number or email as login, with passwords of 10 or more characters and at most 72 bytes. A phone number is a login identifier. No OTP is sent.
5. Register a fictional shop in the admin portal or register from shop sign-in and activate it in admin. Use an ASCII slug such as klb-pilot. The initial trial defaults to 14 days from registration. Sign in as owner, set hours of availability using Accept orders, address, estimated wait, UPI address and service rates. Add a staff login if needed. Enable sound after opening the dashboard.
6. Use the Shop QR tab to display and print the URL. Verify its domain and slug using another device. Do not distribute a localhost QR. For production, complete acceptance against development first and use npx convex deploy only after verifying the dedicated production target. Configure secrets separately there.

## Vercel

Create three Vercel projects using this repository root. Use Node 22, install with npm ci --legacy-peer-deps, set the two public VITE variables for each environment and set the output directory to dist.

| Website | Build command |
| --- | --- |
| Customer | npm run build |
| Owner | npm run owner |
| Administrator | npm run admin |

Point VITE_CUSTOMER_URL in every build at the customer origin. Deploy each on HTTPS. Keep preview builds on the development database. Restrict admin site access at the hosting layer as well as using the server-side role. Configure a restrictive content policy after verifying PDF workers, WebAssembly, blob previews and the deployment's HTTPS and WSS endpoints. Avoid third-party analytics and tracking-link logging. Never put a private key, OAuth secret or Convex deploy key in VITE variables.

## Google Drive

In a separate Google Cloud project enable Google Drive API. Configure the OAuth consent screen and approved test accounts. Use the drive.file scope. Create a Web application OAuth client. Register the exact redirect URI formed from the Convex HTTP action origin ending in .convex.site plus /drive. The client deployment URL ending in .convex.cloud is a different address.

Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and DRIVE_KEY on the Convex server. DRIVE_KEY is a base64-encoded random 32-byte AES key. Generate it in a secure local terminal and store a protected recovery copy. Losing it prevents access to existing Drive refresh tokens and could block deletion. No client build needs these settings.

Connect from the owner website under Settings. Authorize the shop's own account. Return to Settings and choose Drive. The callback uses one-time state and stores the refresh token encrypted with AES-256-GCM. The application creates a KLB Smart Xerox folder with Pending, Approved, Printing and Temporary subfolders. Files stay in Pending during processing. It does not publish sharing URLs. Verify the folder's permissions in the shop account. Check quota and failed deletions before revoking authorization. Switch to Temporary, finish or delete remaining Drive orders and then disconnect. If the grant expires, reconnect the same account. Use the browser for OAuth because Electron blocks renderer navigation.

## Windows

Use the 1.0.1 x64 installer for internal testing. The build has no publisher signature. Verify the artifact source and hashes. Install the actual USB or network printer through Windows and test its driver separately. Open the app and enter the dedicated deployment URL and customer website on first launch if not embedded. Keep this configuration under shop control.

Sign in as owner or manager. Open Printers, select the local mono, colour and photo queues, optionally enable startup and pair the machine. Use one pairing per computer. Revoke the previous station before replacing its configuration and resolve outstanding jobs first. The station key is encrypted with Electron safeStorage on that Windows user account. Signing out of the dashboard does not revoke the station. Quit via the tray to stop background processing.

Use Test only with a physical queue and paper loaded. Avoid virtual PDF, fax, prompt-based and OneNote queues. The agent checks driver support for colour and duplex. Verify media names, printable area and spooler behaviour for each driver. It asks the driver for actual-size printing. A driver can still rescale or reject media. Verify measurements before serving customers. Do not retry uncertain jobs until the spooler and output have been inspected.

For a rebuild run npm run windows on Windows. The builder bundles the owner website, preload and station code, plus the printing helper. Configure signing and licensing before distribution.

## Android

Use Java 21 and the Android SDK with platform 35 and build tools. Set JAVA_HOME and ANDROID_HOME. Run npm run mobile, then from android run .\gradlew.bat assembleDebug. The resulting APK is under android/app/build/outputs/apk/debug. The delivered copy uses a development signing key. For release configure your own signing key outside source control and test a release build on physical devices. Enter the same two URLs at first launch if needed. Printing happens at a paired Windows station.
