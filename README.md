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

   Allowed roles are `admin`, `kitchen`, and `reception`. `admin`/`kitchen` can advance order status; any staff role can cancel; `admin`/`reception` can record the demo payment status. Staff membership is not writable through the app.
6. In **Authentication → Providers**, enable email/password sign-in if you want customers to create persistent accounts. Anonymous sign-ins must remain enabled for guest ordering. Configure email confirmation and redirect URLs to match the deployed site if you require verified addresses.
7. Run `npm run dev`. Guests can continue to order without registering. From the customer profile button, they can create an email/password account or sign in on another device; registration converts the current anonymous session so its order history stays linked to the same customer ID. Staff sign in at `/admin/login`; `/admin/customers` lists customer accounts and guests tied to orders, with `/admin/customers/:customerId` for their profile, payments, actual activity, and order conversations.

The `restaurant_menu_items` catalog is the trusted source for order prices. In Supabase mode, restaurant administrators can manage menu items and restaurant details from the existing admin pages; the database enforces admin-only writes. Item names, options, unit prices, and totals are snapshotted on each order. Tax (8%), service (5%), large-size (+₹3), and the dish's listed add-ons are calculated/validated by the database function.

The application now formats currency as INR (`en-IN`) but intentionally retains all existing numeric amounts, including sample prices, order history, tax, and add-on amounts. This is a display change, not an exchange-rate conversion. Review and update menu prices in the Food menu before accepting real INR transactions.

Orders, messages, customer profiles, customer activity, and admin audit records are protected by Row Level Security. Guest sessions can only read their own orders; registered customers retain the same customer ID when the anonymous session is converted to email/password. Staff roles are resolved from `restaurant_staff` in the database. Only admin/reception staff can edit a customer's name/phone or activate/deactivate an account; email remains managed by customer authentication. These admin changes are audited with the staff ID and previous/new values. Inactive accounts cannot read their orders, send messages, or place new orders. Clients cannot directly update order statuses or delete orders. Kitchen transitions and payment-status marking go through role-checked RPCs. Message history remains scoped to its order.

Customer activity is stored only when Supabase is configured and reflects application events (menu opened, item viewed/added/removed, quantity updated, checkout started, order placed/status changed, payment recorded, tracking opened, and customer message sent). Activity records do not contain passwords, tokens, payment-card information, or free-form notes. Older activity is not backfilled, and local demo mode does not claim persistent activity. The activity timeline and audit history are staff-only; customers cannot query another customer's records.

For an end-to-end test, open a guest browser profile and a separate staff browser profile. Place an order as the guest, sign in as staff in the other profile, advance the order in Kitchen Display, and verify the customer tracking page updates. Open the order chat on both sides and send replies in each direction. A third fresh guest profile should not be able to access the first guest's order by guessing its ID. No production Supabase credentials are checked into this repository.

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

Web QR codes continue to use the table URL format `/?table=TABLE-01` through `/?table=TABLE-08`. Guests arriving without a table link enter their name, then scan a table QR code or enter its registered ID; a valid table link skips the extra identification step after the name. Camera scanning requires HTTPS and manual entry remains available if camera access is unavailable. For Android builds, set `VITE_PUBLIC_URL` to the deployed website origin before building if QR codes should open the public website:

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
- Menu, cart, and order history: `/menu`, `/cart`, `/orders`
- Order progress and receipt: `/order-tracking`, `/bill/:orderId`
- Admin sign-in: `/admin/login`
- Admin dashboard: `/admin/dashboard`
- Kitchen display: `/admin/kitchen`
- Staff order messages: `/admin/messages`
- Customer management and profiles: `/admin/customers`, `/admin/customers/:customerId`
- Today's sales: `/admin/reports`
- Restaurant reports: `/admin/report-center`
- Sales history and analytics: `/admin/sales-history`

With Supabase configured, staff sign-in requires a Supabase Auth account assigned a role in `restaurant_staff`. Without Supabase, admin sign-in is a local demo; any non-empty email and password will work.

## Demo data and limitations

Without Supabase, menu, restaurant profile, guest, table, cart, sample orders, and payment-status changes remain in localStorage on the current browser and do not synchronize across devices. With Supabase configured, menu items, restaurant details, placed orders, status history, and chat messages are stored in the shared database; the customer session must be available to read its own orders. Payment status is only a staff-recorded demo marker and does not connect to a payment processor. Use Settings to restore this browser's local sample data.

Food photography loads from Unsplash and requires an internet connection. PWA standalone installation and Android packaging do not add offline ordering or offline message queuing.
