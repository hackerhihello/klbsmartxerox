# Environment and pilot setup

## Dedicated Convex backend

1. Create a new Convex project for KLB Smart Xerox. Start in this project's root with no inherited CONVEX_DEPLOYMENT or CONVEX_DEPLOY_KEY. Do not select an existing hotel deployment. Keep the development and production deployments separate.
2. Install packages with npm ci --legacy-peer-deps. Run npx convex dev --configure new for a new project, or select the already created dedicated project with npx convex dev --configure existing. Verify the project displayed by the CLI before pushing code. The schema, HTTP routes, storage actions and one-minute cleanup cron are under convex. Keep the generated local environment file private.
3. In the dedicated deployment's environment settings, set BOOTSTRAP_KEY to a unique random secret. Generate it locally with a password manager. Ensure that Node actions can install the external Sharp package. Use the deployment's .convex.cloud URL for VITE_CONVEX_URL in .env.local. Restart Vite after changes.
4. Use the admin build or ?app=admin and First-time setup. Enter the bootstrap secret, administrator login and a unique password. Remove the server bootstrap secret immediately after successful creation. It is accepted only for the initial admin. Team accounts support a phone number or email as login, with passwords of 10 or more characters and at most 72 bytes. A phone number is a login identifier. No OTP is sent.
5. Register a fictional shop in the admin portal or register from shop sign-in and activate it in admin. The app assigns the shop address and QR automatically. My Xerox becomes /myxerox, then /myxerox-2 for another shop with the same name. The initial trial defaults to 14 days from registration. Sign in as owner, set hours of availability using Accept orders, address, estimated wait, UPI address and service rates. Add a staff login if needed. Enable sound after opening the dashboard.
6. Use the Shop QR tab to display and print the URL. Verify its domain and slug using another device. Do not distribute a localhost QR. For production, complete acceptance against development first and use npx convex deploy only after verifying the dedicated production target. Configure secrets separately there.

## Vercel

Import the KLB repository into one Vercel project. Use the Vite preset, Node 22, install with npm ci --legacy-peer-deps, build with npm run build and serve dist. Use the production customer domain for the owner and administrator as well. Configure VITE_CONVEX_URL with the dedicated Convex Cloud URL. Leave VITE_CUSTOMER_URL unset for this arrangement. Redeploy after changes.

- /?app=admin opens initial setup and platform administration.
- /?app=owner opens shop login and registration.
- /myxerox opens the registered My Xerox shop. Links in the earlier /?shop=myxerox format also work.
- / opens the local preview demo. Sending the bare domain to customers will not load their shop.

For separate owner or admin domains use npm run owner or npm run admin respectively and set VITE_CUSTOMER_URL to the HTTPS customer origin in both builds. Also supply the customer origin when building native apps. Never expose BOOTSTRAP_KEY or CONVEX_DEPLOY_KEY to Vite. Set BOOTSTRAP_KEY directly in the dedicated Convex environment for first-time admin setup.

## Convex storage

The application uses private Convex storage only. The one-minute sweep removes expired documents and retries failures. Completion, cancellation, rejection and customer deletion requests close access immediately and queue deletion. Once per day at midnight India time the retention job removes orders more than seven days old, including payments, print jobs, customer entries, order items, notifications and order audit events. Any pending document deletion retries continue independently. Shop accounts, pricing, printer configuration and subscription records remain.

## Windows

Build a fresh x64 installer for regional Convex URLs. Version 1.0.1 predates regional URL support. The build has no publisher signature. Verify the artifact source and hashes. Install the actual USB or network printer through Windows and test its driver separately. Open the app and enter the dedicated deployment URL and customer website on first launch if not embedded. Keep this configuration under shop control.

Sign in as owner or manager. Open Printers, select the local mono, colour and photo queues, optionally enable startup and pair the machine. Use one pairing per computer. Revoke the previous station before replacing its configuration and resolve outstanding jobs first. The station key is encrypted with Electron safeStorage on that Windows user account. Signing out of the dashboard does not revoke the station. Quit via the tray to stop background processing.

Use Test only with a physical queue and paper loaded. Avoid virtual PDF, fax, prompt-based and OneNote queues. The agent checks driver support for colour and duplex. Verify media names, printable area and spooler behaviour for each driver. It asks the driver for actual-size printing. A driver can still rescale or reject media. Verify measurements before serving customers. Do not retry uncertain jobs until the spooler and output have been inspected.

For a rebuild run npm run windows on Windows. The builder bundles the owner website, preload and station code, plus the printing helper. Configure signing and licensing before distribution.

## Android

Use Java 21 and the Android SDK with platform 35 and build tools. Set JAVA_HOME and ANDROID_HOME. Run npm run mobile, then from android run .\gradlew.bat assembleDebug. The resulting APK is under android/app/build/outputs/apk/debug. The delivered copy uses a development signing key. For release configure your own signing key outside source control and test a release build on physical devices. Enter the same two URLs at first launch if needed. Printing happens at a paired Windows station.

## Deploy the backend through Vercel

For a production deployment that is already dedicated to KLB, create a production deploy key in Convex with deployment:deploy permission. Save it as CONVEX_DEPLOY_KEY in Vercel for Production only. Use the following production build command when the Convex functions are not already deployed.

```sh
npx convex deploy --cmd 'npm run build' --cmd-url-env-var-name VITE_CONVEX_URL
```

Confirm the key points to the same deployment as the intended Cloud URL. Never use another project's key or put this secret in a public variable. Only trusted production branches should have access to this key. For preview builds use a dedicated development deployment or a separate Vercel project. See [Convex hosting on Vercel](https://docs.convex.dev/production/hosting/vercel).
