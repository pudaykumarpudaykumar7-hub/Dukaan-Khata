# Dukaan Khata
A mobile-first Khata and shop-management app for shopkeepers.

## Payment setup status

Cashfree payment-link integration and its backend configuration have been removed from this version. Smart Receive still supports direct UPI QR generation using the UPI ID saved in Shop Profile, plus manual payment recording. Direct UPI QR payments cannot be automatically verified by this app; check the payment in your UPI app before recording it. Existing shop profiles, customers, Khata entries, and transaction records are preserved.

## Run / publish

Open `index.html` in a browser for the static frontend. For a public link, upload the frontend to GitHub Pages and deploy the payment backend on Vercel.

## Shop discovery and owner sync

The migration at `supabase/migrations/202610140001_nationwide_marketplace.sql` contains shared marketplace tables and account-isolated owner cloud sync. The Digital Shop & Ordering storefront has been removed from the website; these database tables may remain unused.

### Required one-time Supabase setup

1. Open the Supabase project used by Dukaan Khata: https://supabase.com/dashboard/project/nzsldzyjpxwyyrdwkphp
2. Open **SQL Editor → New query**.
3. Open `supabase/migrations/202610140001_nationwide_marketplace.sql` in this GitHub repository, copy the complete SQL, paste it into SQL Editor, and run it.
4. Confirm the query completes successfully. If it reports an error, stop and share the exact error text rather than repeatedly running partial SQL.
5. In Supabase **Authentication → Providers**, enable Google and configure the OAuth callback URLs for the Supabase project and the published Dukaan Khata site.
6. Open the live site in a fresh browser session, choose **More → Login Access → Owner Login**, sign in with Google, and verify that the owner's data syncs. Test with a second test account before inviting real shops.
7. Test shop registration and local shop discovery in **Dukaan Universe**.

The migration does not create or approve a Cashfree marketplace account and does not itself move money. The database ledger is deliberately not writable from public browser clients. Only a trusted backend using server-only credentials should write verified payment events and commission rows.

## Payment limitations

Direct UPI QR payments go to the UPI ID saved in the current shop profile. This app does not automatically verify these payments or route payments to every registered shop owner. A future marketplace payment gateway must be configured through an approved provider and a secure backend before claiming automatic confirmation or split settlement.



## Upgrade v83 — Fresh Premium Green + Champagne Gold

This release introduces a presentation-only visual layer for the existing app: fresh green surfaces, forest-green primary actions, champagne-gold accents, refined cards and inputs, and updated browser/PWA theme colors. Existing app logic, storage keys, authentication flow, customer records, ledger entries, and transaction data are intentionally left unchanged.

The service-worker cache namespace and stylesheet URL are versioned to help browsers load the updated styles. This visual release does not add a payment gateway or change the payment verification status. Smart Receive's direct UPI QR remains user-verified unless a separately configured and approved payment integration verifies transactions server-side.

## Verification notes

- Static review: confirmed the existing stylesheet, JavaScript entry point, service worker, PWA manifest, and Capacitor configuration before changes.
- Scope: visual CSS, stylesheet cache-busting, service-worker cache namespace, and PWA theme colors only.
- A successful Git commit does not by itself prove the GitHub Pages build has finished or that the UI has been visually checked on a device.

## Shop Copilot (Vercel + OpenAI)

The existing Shop Copilot entry is available to **Premium and VIP** plans. Its GPT-backed replies use the Vercel serverless route at `/api/shop-copilot`; the OpenAI key is read only on the server and must never be added to browser code or committed to GitHub.

### Enable AI replies

1. In OpenAI Platform, create an API key for a project with API billing enabled: https://platform.openai.com/api-keys
2. In Vercel, open the **dukaan-khata** project → **Settings → Environment Variables**.
3. Add `OPENAI_API_KEY` as a **Sensitive/Secret** variable for **Production** (and Preview if needed). Paste the value directly into Vercel; do not send it in chat, put it in `app.js`, or commit it.
4. The Production environment already contains `SUPABASE_URL` and `SUPABASE_ANON_KEY`, which the route uses to validate the signed-in Supabase session. If setting up a different Vercel project, configure those two variables there as well.
5. Redeploy the latest `main` commit after setting the key. Environment changes apply to new deployments.
6. Open the official GitHub Pages app at https://pudaykumarpudaykumar7-hub.github.io/Dukaan-Khata/, sign in with the owner account, select Premium or VIP, and test a simple request such as “summarise today's sales”. The browser calls the separate Vercel serverless API only for secure backend processing.

Optional: set `OPENAI_MODEL` to a model enabled for your OpenAI project. The default in the route is `gpt-4.1-mini`.

### Current boundaries

- The API accepts only a signed-in Supabase session and does not receive customer ledgers or shop records as model input.
- The assistant classifies requests into the app's existing workflows. The app still opens its current form/report/contact flow; the owner must review and confirm before saving or contacting a customer.
- Calling and WhatsApp actions open the device's existing apps; this does not silently place calls or send messages.
- Do not treat the Copilot as an autonomous bookkeeping agent yet. Before enabling fully automatic edits, implement server-verified Premium/VIP entitlements, per-owner authorization for every data mutation, audit logs, idempotency, rate limits, and explicit confirmation for payments/deletions/message sends.
- Voice input/output depends on the browser's speech-recognition and speech-synthesis language support.
