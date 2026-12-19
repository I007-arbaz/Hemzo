# Hemzo

A web app that connects customers with local tailors. Customers browse verified tailors by city and district, then
visit the shop. The tailor takes measurements, adds the order in Hemzo, and both sides follow it until it's ready.

Available in English and Hindi.

## Tech stack

- **Next.js 16** (App Router), **React 19**, **TypeScript**, **Tailwind CSS v4**
- **PostgreSQL** with **Drizzle ORM**
- **TanStack Query** for data fetching, **Zod** for validation
- **Bun** as the package manager and script runner

The frontend and backend live in one app. All API requests go through a single Route Handler at `/api/*`, which passes
them to the code in `src/server`.

## Getting started

You need [Bun](https://bun.sh), Node.js 22 or newer, and PostgreSQL 16 (or Docker to run it).

**1. Clone and install**

```bash
git clone https://github.com/I007-arbaz/Hemzo.git
cd Hemzo
bun install
```

**2. Start a database**

Skip this if you already have Postgres running.

```bash
docker run -d --name hemzo-db -p 5432:5432 \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=hemzo postgres:16
```

**3. Create `.env.local`** in the project root

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/hemzo
JWT_SECRET=change-me-to-a-long-random-string
APP_URL=http://localhost:3000
OTP_DEV_CODE=123456
```

**4. Create the tables, add demo data and run the app**

```bash
bun run db:migrate
bun run db:seed
bun run dev
```

Open http://localhost:3000.

### Demo logins

With `OTP_DEV_CODE` set as above, the OTP is always `123456`.

| Role | Phone |
| --- | --- |
| Customer | 9000000001 |
| Tailors (approved) | 9000000101 to 9000000104 |
| Tailor (waiting for approval) | 9000000105 |
| Admin | 9999999999 |

Any other valid Indian mobile number signs up as a new customer or tailor.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | none | Postgres connection string |
| `JWT_SECRET` | dev-only fallback | Signs access tokens. Required in production |
| `APP_URL` | `http://localhost:3000` | Public address of the app |
| `OTP_DEV_CODE` | none | Fixed OTP for development. Ignored in production |
| `PAYMENT_PROVIDER` | `mock` | `mock` or `phonepe` (PhonePe is not implemented yet) |
| `PLATFORM_FEE_PERCENT` | `10` | Platform fee. Not charged on orders paid directly to the tailor |
| `RUN_JOBS` | `true` | Runs background jobs inside the server process |
| `UPLOAD_DIR` | `uploads` | Folder for uploaded images when no bucket is set |
| `S3_BUCKET` | none | Stores uploaded images in this S3-compatible bucket instead of on disk |
| `S3_REGION` | `auto` | Bucket region |
| `S3_ENDPOINT` | AWS S3 | Bucket endpoint. Leave unset on AWS |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | AWS default credentials | Bucket keys |
| `S3_FORCE_PATH_STYLE` | `false` | Set to `true` only if your provider needs path-style addresses |

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Start the development server on port 3000 |
| `bun run build` | Build for production |
| `bun run start` | Run the production build on port 3000 |
| `bun run typecheck` | Check TypeScript types |
| `bun run db:generate` | Create a migration after editing `src/server/db/schema.ts` |
| `bun run db:migrate` | Apply migrations |
| `bun run db:seed` | Add locations and demo accounts |
| `bun run deploy:migrate` | Apply migrations on a server, using its environment variables |
| `bun run deploy:setup` | First production setup: adds locations and an admin from `ADMIN_PHONE` |
| `bun run deploy:prepare` | Both of the above. Runs before each Railway deploy |
| `bun run test:e2e` | Run the end-to-end API checks |

The end-to-end checks need the app running (`bun run dev`) with a seeded database. They create test orders, so don't run
them against real data. Set `E2E_API_URL` to test a different server.

## How it works

1. A **tailor** signs up, fills in their shop profile, KYC, photos and price list, and submits it for review.
2. An **admin** approves the shop, and it appears in the tailor feed.
3. A **customer** browses the feed and opens a shop to see its photos, prices and reviews.
4. At the shop, the **tailor** adds the order using the customer's phone number, garment and measurements. The price
   comes from the tailor's own price list.
5. The customer signs in with the same number to follow the order and chat with the tailor.
6. The customer pays the tailor directly, and the tailor marks the payment as received.
7. After handover, the customer confirms receipt and can leave a review.

An order moves through these statuses:

```
Order created → Fabric received → Stitching → Ready → Delivered → Completed
```

"Fabric received" applies only when the customer brings the fabric. Delivered orders complete automatically after
72 hours if the customer doesn't confirm.

### Privacy and security

- Browsing shows only a shop's area, district, city and pincode. The phone number appears on the customer's own order.
  The full shop address is never shown to customers.
- Chat blocks phone numbers, email addresses and mentions of other messaging apps.
- Sign-in uses a phone OTP. Sessions are kept in httpOnly cookies, and refresh tokens change on every use.
- State-changing requests from other websites are rejected.

## Project structure

```
src/
  app/                  Pages: customer, tailor, admin, login, notifications
    api/[...path]/      The single API Route Handler
  components/           Shared UI
  lib/                  Client helpers: API client, translations, formatting, types
  instrumentation.ts    Starts background jobs when the server boots
  server/
    app.ts              Connects the API modules
    db/                 Schema, migration runner and seed data
    lib/                Auth, sessions, pricing, garment catalog, chat filter, file storage
    modules/            API routes and order logic
    providers/          Payment, payout and messaging integrations
    jobs/               Background job scheduler
drizzle/                SQL migrations
scripts/e2e.ts          End-to-end API checks
```

## Deploying to Railway

1. Create a Railway project from this GitHub repo. Add a **Postgres** database and a **Storage Bucket**.
2. Add these variables to the app service. Replace `Postgres` and `Bucket` if yours have different names.

   ```bash
   DATABASE_URL=${{Postgres.DATABASE_URL}}
   JWT_SECRET=<a long random string, e.g. from: openssl rand -hex 32>
   APP_URL=https://<your public domain>
   PORT=3000
   ADMIN_PHONE=<your 10-digit mobile number>
   S3_BUCKET=${{Bucket.BUCKET}}
   S3_REGION=${{Bucket.REGION}}
   S3_ENDPOINT=${{Bucket.ENDPOINT}}
   S3_ACCESS_KEY_ID=${{Bucket.ACCESS_KEY_ID}}
   S3_SECRET_ACCESS_KEY=${{Bucket.SECRET_ACCESS_KEY}}
   ```

3. In the service settings, set:
   - **Build command:** `bun run build`
   - **Pre-deploy command:** `bun run deploy:prepare`
   - **Start command:** `bun run start`
   - **Healthcheck path:** `/api/health`
4. Under **Networking**, generate a domain on port 3000. Make sure `APP_URL` matches it exactly, then deploy.

Don't set `OTP_DEV_CODE`, and never run `db:seed` on a live database: it creates public demo accounts, including an admin.
Until an SMS provider is connected, sign-in codes are shown on the login screen (`SHOW_OTP`, on by default). Set
`SHOW_OTP=false` once real SMS is sent: while it's on, anyone who knows a phone number can sign in as that person.

## Before going live

These parts are development stand-ins and need real services:

| Part | Today | File |
| --- | --- | --- |
| SMS and OTP delivery | Printed to the server console | `src/server/providers/messaging.ts` |
| Online payments | Mock provider, not used by the current order flow | `src/server/providers/payment.ts` |
| Tailor payouts | Logged only | `src/server/providers/payout.ts` |

Background jobs run every 5 minutes inside the server process. On serverless hosting, set `RUN_JOBS=false` and have a
scheduled task call `POST /api/admin/jobs/run` as an admin instead.
