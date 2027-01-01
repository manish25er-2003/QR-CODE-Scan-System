# Table & Thyme

A responsive restaurant ordering and management application built with React, Vite, JavaScript, and JSX. The same application can be deployed as a web app, installed as a PWA, or packaged for Android with Capacitor.

## Web development and production

Use the Node.js version in `.nvmrc` (Node 22.23.5):

```sh
nvm install
nvm use
npm install
npm run dev
```

Build and preview the production web app:

```sh
npm run build
npm run preview
```

The project includes a web manifest and custom icons. No service worker is registered, so the PWA is installable but does not promise offline ordering. Cloudflare Pages automatically serves the root `index.html` for unmatched routes when there is no top-level `404.html`, which supports React Router refreshes without a redirect rule. For other static hosts, configure unknown application routes to serve `/index.html`.

### Cloudflare Pages

Use the repository root as the project root, `npm run build` as the build command, and `dist` as the build output directory. Use Node.js 22.23.5 (the version in `.nvmrc`); if needed, set `NODE_VERSION` to `22.23.5` in the Pages build environment.

Deploy this project as a **Pages** project to use these settings. If deploying to **Workers Static Assets** with Wrangler instead, configure `assets.directory` as `./dist` and `assets.not_found_handling` as `single-page-application` in the Wrangler configuration.

If using Supabase, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the Pages production (and preview, if needed) environment variables, then rebuild. Vite embeds these `VITE_` values into the browser bundle at build time, so only public Supabase URL/anon values belong there—never a service-role key. Supabase is optional; without both values the app uses local demo mode. `VITE_PUBLIC_URL` is only needed when generating Android QR codes that should point to the deployed website.

## Shared orders, kitchen updates, and chat (Supabase)

The app remains usable as a clearly labelled, browser-local demo when no Supabase project is configured. Local demo data is not cross-device, and chat is disabled in that mode. To use real shared orders, live kitchen updates, private order tracking, and order-linked customer/staff chat:

1. Create a Supabase project.
2. In **Authentication → Providers**, enable **Anonymous Sign-Ins** so each guest browser gets a private, persistent customer identity. Staff must use normal email/password accounts.
3. Apply the migrations in order in the Supabase SQL Editor:
   - [`20261204000100_orders_and_chat.sql`](./supabase/migrations/20261204000100_orders_and_chat.sql) creates the order/chat tables, indexes, policies, role-checked RPCs, price catalog seed, and Realtime publication entries.
   - [`20261204000200_admin_menu_settings.sql`](./supabase/migrations/20261204000200_admin_menu_settings.sql) adds secure admin editing for the existing menu and restaurant profile, including per-dish add-ons and preparation-time fields.
   - [`20261204000300_customer_management.sql`](./supabase/migrations/20261204000300_customer_management.sql) adds customer profiles, staff-only activity/audit views, account-status enforcement, event triggers, and protected customer activity logging.
   - [`20261231000100_table_reservations.sql`](./supabase/migrations/20261231000100_table_reservations.sql) adds persistent tables, reservations, dining sessions, table/order validation, concurrency-safe booking and staff RPCs, and the required Realtime publication entries. Apply it only after the three existing migrations; it does not replace or duplicate them.
   - [`20261231000200_customer_table_availability.sql`](./supabase/migrations/20261231000200_customer_table_availability.sql) adds the customer-safe live availability feed, persists guest names against their Supabase Auth identity, and keeps released tables in Cleaning until staff confirms cleaning is complete.
4. Copy `.env.example` to `.env.local` and set values from **Project Settings → API**:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY
   ```

   These are browser-visible public values. Never put a `service_role` key in a `VITE_` variable or in client code. Restart Vite after editing environment values.
5. In **Authentication → Users**, create staff accounts with email/password. Give a created user a role using the SQL Editor (replace the email and role):

   ```sql
   insert into public.restaurant_staff (user_id, role)
   select id, 'admin'
   from auth.users
   where email = 'manager@example.com'
   on conflict (user_id) do update set role = excluded.role;
   ```

   Allowed roles are `admin`, `kitchen`, and `reception`. `admin`/`kitchen` can advance order status; any staff role can cancel; `admin`/`reception` can record the demo payment status, assign/check in reservations, release tables, and mark cleaning/available. Only `admin` can add or edit tables. Staff membership is not writable through the app.
6. In **Authentication → Providers**, enable email/password sign-in for staff (and customers who create persistent accounts). Anonymous sign-ins must remain enabled for guest ordering. Configure email confirmation and redirect URLs to match the deployed site if you require verified addresses. If staff login reports missing Supabase configuration, set both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the deployment's build environment and rebuild; local `.env.local` values are not automatically included in a hosted build.
7. Guests can continue to order and save a name without registering. The guest profile is stored against their Supabase anonymous Auth ID, so the same browser session recognizes them on return; it is not an identity shared across devices. From the customer profile button, they can create an email/password account or sign in on another device; registration converts the current anonymous session so its order history stays linked to the same customer ID. Staff sign in at `/admin/login`; `/admin/customers` lists customer accounts and guests tied to orders, with `/admin/customers/:customerId` for their profile, payments, actual activity, and order conversations.

8. Apply both table migrations before deploying a frontend build that uses them. In a dashboard-only setup, open **SQL Editor** and run `20261231000100_table_reservations.sql` followed by `20261231000200_customer_table_availability.sql`, after the first three migrations. Verify that `restaurant_tables`, `table_reservations`, and `table_sessions` appear under **Table Editor**. The first migration adds those tables only if absent, seeds the existing eight demo tables only when their table numbers do not already exist, updates the old eight-table order-ID restriction, registers the three tables with the `supabase_realtime` publication, and requests a PostgREST schema reload. No service-role key is needed by the frontend.

9. Only after migration and staff-role setup, run `npm run dev` locally or deploy/rebuild the frontend with the public Supabase environment variables configured.

### Reservations and table operations

First-time guests are prompted for a name, which is saved in their Supabase customer profile. Returning customers are welcomed by that saved name and can jump to availability, menu, orders, and reservations without re-entering it. Customers can open **Check Table Availability** from the welcome flow or use `/reservations` to see every table’s live status for a selected party size and arrival time; table status colors are green (available), red (occupied), orange (reserved for the selected slot), and grey (cleaning). Booking is scoped to a 90-minute slot. The database is authoritative: booking operations lock the selected table and check for conflicting reservations and open dining sessions in the same transaction. Customers can view their own bookings and cancel future confirmed bookings. Staff see the live table board at `/admin/tables`, can check in or reassign reservations, release sessions after active orders are completed/cancelled, and move tables between Cleaning and available. Releasing a session moves its table to Cleaning; staff must explicitly mark it available after cleaning is complete. Admins can add tables and edit table numbers/capacities. Reservations can be made up to 180 days ahead; staff check-in opens 30 minutes before the reservation and ends when the reservation expires.

QR visits use the existing `table_sessions` structure; the migration adds a secure `start_customer_table_session` RPC rather than a second session table. The RPC validates the table number and party, rejects occupied/cleaning/reserved tables, creates one active session, and marks the table occupied. Staff complete the visit through `release_table_session`, which closes the session and marks the table cleaning regardless of earlier status. Payment remains order-specific and must be recorded separately through the existing payment RPC. The customer page receives the closed-session Realtime update, clears the table and cart, returns to the welcome page, and signs out an anonymous temporary session. Registered customers remain signed in. Anonymous sign-out necessarily creates a fresh Auth identity on return, so persistent recognition for the same person requires email/password registration; an anonymous profile and orders remain stored under its original anonymous customer ID.

The app currently models **one restaurant per Supabase project**: its profile, menu, staff, and customer data are shared within that project, and the existing schema has no `restaurant_id` tenant key. For separate businesses, use a separate Supabase project and frontend configuration per restaurant. Do not place multiple independent restaurants in one shared project expecting tenant isolation; that architecture is not implemented.

The `restaurant_menu_items` catalog is the trusted source for order prices. In Supabase mode, restaurant administrators can manage menu items and restaurant details from the existing admin pages; the database enforces admin-only writes. Item names, options, unit prices, and totals are snapshotted on each order. Tax (8%), service (5%), large-size (+₹3), and the dish's listed add-ons are calculated/validated by the database function.

The application now formats currency as INR (`en-IN`) but intentionally retains all existing numeric amounts, including sample prices, order history, tax, and add-on amounts. This is a display change, not an exchange-rate conversion. Review and update menu prices in the Food menu before accepting real INR transactions.

Orders, messages, customer profiles, customer activity, admin audit records, reservations, and table sessions are protected by Row Level Security. Guest sessions can only read their own profile, orders, and reservations; registered customers retain the same customer ID when the anonymous session is converted to email/password. Staff roles are resolved from `restaurant_staff` in the database. Customers can update their own name through an Auth-scoped RPC; only admin/reception staff can edit another customer's name/phone or activate/deactivate an account. Email remains managed by customer authentication. Admin changes are audited with the staff ID and previous/new values. Inactive accounts cannot read their orders, send messages, or place new orders or reservations. Clients cannot directly update order statuses or delete orders. Kitchen transitions, table assignment, check-in, release, status, and payment-status changes go through role-checked RPCs. Order prices and totals are calculated from the server-side menu catalog.

Customer activity is stored only when Supabase is configured and reflects application events (menu opened, item viewed/added/removed, quantity updated, checkout started, order placed/status changed, payment recorded, tracking opened, and customer message sent). Activity records do not contain passwords, tokens, payment-card information, or free-form notes. Older activity is not backfilled, and local demo mode does not claim persistent activity. The activity timeline and audit history are staff-only; customers cannot query another customer's records.

For an end-to-end test, open a guest browser profile and a separate staff browser profile. After applying all migrations and enabling Anonymous Sign-Ins, create a reservation as the guest, confirm an overlapping booking from a second guest is rejected, check in from reception, place an order at that table, advance the order from Kitchen Display, mark it served, and release the table from reception. Verify the customer reservation/order pages and staff table board update in both browser profiles. A third fresh guest profile should not be able to access the first guest's order or reservation by guessing its ID. This workflow has **not been live-tested against a Supabase project** in this repository environment; migration application, role provisioning, realtime delivery, and the end-to-end flow must be verified in the target project before real use. No production Supabase credentials are checked into this repository.

## Android development

Install Android Studio with Android SDK Platform 35, Android SDK Build Tools 35, and JDK 21. Android Studio can install and manage these prerequisites. Then:

```sh
npm install
npx cap sync android
npm run cap:open:android
```

For command-line builds, set `ANDROID_HOME` and `ANDROID_SDK_ROOT` to your Android SDK folder and `JAVA_HOME` to JDK 21 (or configure the SDK location in Android Studio).

The Android Studio project is in `android/`. Capacitor wraps the existing Vite build; there is no separate customer or admin application.

Useful commands:

```sh
# Build the web bundle and sync it to Android
npm run cap:sync

# Add the Android platform only if it is not already present
npm run cap:add:android

# Open the project in Android Studio
npm run cap:open:android

# Install/run on a connected device or running emulator
npm run android:run

# Create a debug APK
npm run android:apk:debug
```

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

### Signed release APK

Create a private signing key and keep the resulting keystore out of source control:

```sh
keytool -genkeypair -v \
  -keystore table-and-thyme-release.jks \
  -alias table-and-thyme \
  -keyalg RSA -keysize 2048 -validity 10000
```

Configure the Android release signing block in `android/app/build.gradle` with your keystore path, store password, alias, and key password (or configure the equivalent signing values in Android Studio). Do not commit the keystore or passwords. Then build:

```sh
npm run android:apk:release
```

The release APK is written to `android/app/build/outputs/apk/release/app-release.apk`.

## Table QR codes and Android links

Web QR codes use the table URL format `/?table=TABLE-01` (the default seed has TABLE-01 through TABLE-08; admins can add further registered table numbers). Guests arriving without a table link enter their name, then scan a table QR code or enter its registered ID; a valid table link skips the extra identification step after the name. Tables marked cleaning cannot be selected. Camera scanning requires HTTPS and manual entry remains available if camera access is unavailable. For Android builds, set `VITE_PUBLIC_URL` to the deployed website origin before building if QR codes should open the public website:

```sh
VITE_PUBLIC_URL=https://your-domain.example npm run android:apk:debug
```

Without that setting, QR codes generated inside the Android app use the registered `tableandthyme:///?table=TABLE-01` scheme, which opens the installed app and keeps the table query. The native bridge routes incoming HTTP(S) links to the corresponding in-app path if Android dispatches them to the app. To make your deployed HTTPS QR URLs open Android automatically, add your real host to a verified Android App Links intent filter and publish the matching `/.well-known/assetlinks.json` for your app signing certificate; this domain verification cannot be completed until the production domain and signing key are known.

## App icons and splash screen

Brand source artwork is in `assets/`. Regenerate Android launcher/adaptive and splash assets after editing it with:

```sh
npm run assets:brand
npm run assets:android
npx cap sync android
```

`assets:brand` uses Python 3 and Pillow. The web favicon, Apple touch icon, and PWA icons are in `public/`.

## Routes

- Guest menu: `/` (optionally use `/?table=TABLE-01` through `/?table=TABLE-08`)
- Menu, cart, order history, and reservations: `/menu`, `/cart`, `/orders`, `/reservations`
- Order progress and receipt: `/order-tracking`, `/bill/:orderId`
- Admin sign-in: `/admin/login`
- Admin dashboard: `/admin/dashboard`
- Kitchen display: `/admin/kitchen`
- Staff order messages: `/admin/messages`
- Customer management and profiles: `/admin/customers`, `/admin/customers/:customerId`
- Today's sales: `/admin/reports`
- Restaurant reports: `/admin/report-center`
- Sales history and analytics: `/admin/sales-history`

Staff sign-in requires a Supabase Auth account assigned a role in `restaurant_staff`. When Supabase is not configured, staff sign-in is disabled; local demo mode never grants staff access.

## Demo data and limitations

Without Supabase, menu, restaurant profile, guest, table, cart, sample orders, and payment-status changes remain in localStorage on the current browser and do not synchronize across devices. Historical sales sample data is included in reports in demo mode only; reports use database orders only when Supabase is configured. Reservations and live table management do not create local demo bookings and require the migration above. With Supabase configured, menu items, restaurant details, placed orders, reservations, status history, and chat messages are stored in the shared database; the customer session must remain available to read its own orders and reservations. Payment status is only a staff-recorded marker and does not connect to a payment processor. Use Settings to restore this browser's local sample data.

Food photography loads from Unsplash and requires an internet connection. PWA standalone installation and Android packaging do not add offline ordering or offline message queuing.
