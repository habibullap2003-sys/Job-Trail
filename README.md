# PathSprout

**Discover Opportunities. Grow Your Future.**

PathSprout is a React/Vite job application tracker with an Express API and MySQL persistence. The frontend is at the workspace root and the backend is in `backend/`.

## Current functionality

- Account registration, login, logout, and current-user lookup.
- Password recovery using single-use, one-hour reset links sent through Resend.
- Password hashing and 30-day persistent JWT sessions in HttpOnly cookies, so users stay signed in across browser restarts until they sign out or the session expires.
- Account menu with profile details, dashboard navigation, and sign out.
- Editable profile with a private photo, phone number, education, experience, internships, and certificate uploads.
- Optional phone verification through Twilio Verify SMS codes; changing a saved phone number clears its verified status.
- Login email changes require the current password and confirmation through a short-lived, one-time email code sent via Resend.
- Per-user application create, list, search, filter, sort, update, and delete.
- Applications are added from active job listings; the dashboard focuses on tracking and updating them.
- Application status history and owner-scoped database queries.
- Remote job discovery through Remotive, with direct source links and saved jobs in the application tracker.
- A shared, versioned job taxonomy covering 42 industries, their subcategories, example roles, search terms, common skills, and qualification families.
- Public landing page with links to explore jobs and create an account.
- Responsive dashboard with authenticated application statistics, saved-job counts, recent activity, validation errors, and empty/loading states.

Interviews, resume uploads, notifications, and analytics endpoints are not implemented yet.

## Frontend structure

```text
src/
├── components/
│   ├── dashboard/
│   ├── jobs/
│   └── layout/
├── context/
├── pages/
│   ├── auth/
│   ├── dashboard/
│   ├── jobs/
│   └── profile/
└── services/
```

## Database setup

1. Run `backend/schema.sql` in MySQL Workbench to create the `jobtrail` database.
2. Run `backend/migrations/001_auth_applications.sql` to create the user, application, and status-history tables. It leaves the old tutorial `jobs` table untouched.
3. Run `backend/migrations/002_job_listings.sql` to create the active recruiter-listings table.
4. Run `backend/migrations/003_password_reset_tokens.sql` to enable password reset links.
5. Run `backend/migrations/004_profile_management.sql` to enable editable profiles, certificates, and verified login-email changes.
6. Run `backend/migrations/005_phone_verification.sql` to store phone verification status.
7. Run `backend/migrations/006_job_catalog.sql` to enable persistent provider listings and scheduled refresh.
8. Run `backend/migrations/007_job_alerts_and_admin.sql` to enable scheduled email alerts and administrator review.

## Configure and run

1. From the `backend/` directory, copy `.env.example` to `.env`.
2. Set `DB_PASSWORD` for your local MySQL account and `DB_SOCKET` if your local server uses a Unix socket (Homebrew on this Mac uses `/tmp/mysql.sock`). Database TLS is enabled by default; set `DB_SSL=false` only when connecting over a trusted private network that does not provide a trusted MySQL certificate. Generate a private JWT key with `openssl rand -base64 48` and put its output in `JWT_SECRET`. To enable recruiter updates, generate `JOB_WEBHOOK_SECRET` with `openssl rand -hex 32`. For Adzuna, register with its developer portal, then set `ADZUNA_ENABLED=true`, `ADZUNA_APP_ID`, and `ADZUNA_APP_KEY`; keep the credentials in `backend/.env` and set `ADZUNA_COUNTRY` to a country code supported by your account. Arbeitnow is disabled by default; enable it only after reviewing its current terms, and set both `ARBEITNOW_ENABLED=true` and `ARBEITNOW_TERMS_CONFIRMED=true`. Arbeitnow asks commercial users to contact them about a fee. The Remotive public API is cached for six hours, delayed by 24 hours, and requires source attribution and original listing links; check its current terms before commercial use. For password recovery and email-change codes, set `RESEND_API_KEY`, `EMAIL_FROM` to a sender verified in Resend, and `APP_BASE_URL` to the frontend's public base URL. Optional SMS verification needs `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` from a Twilio Verify service. `PROFILE_UPLOAD_DIR` defaults to `backend/uploads/profile`; keep this directory private and on persistent storage in production. Keep secrets in `backend/.env`; do not commit or share them.
3. Start the API:

   ```sh
   cd backend
   npm install
   npm run dev
   ```

4. From the workspace root, start the frontend in another terminal:

   ```sh
   npm install
   npm run dev
   ```

The API uses port `5001` by default because macOS may reserve `5000`. In development, the API accepts Vite's local ports 5170–5179; in production, set exact allowed origins in `CLIENT_ORIGIN`. The frontend API base defaults to `http://localhost:5001/api` and can be overridden with `VITE_API_BASE_URL` in a root `.env`.

### Railway deployment

The root `Dockerfile` builds the Vite frontend and serves it with Nginx. `backend/Dockerfile` builds the API from the repository root so it can include the shared taxonomy. Deploy the repository root as the build context for both services, using `backend/Dockerfile` for the backend service. Keep `.env` files and `backend/uploads` out of deployment bundles; profile uploads belong on a persistent volume mounted at `/app/uploads/profile`.

Configure the backend with MySQL service reference variables for `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME`. For a managed MySQL instance reachable only over Railway's private network, set `DB_SSL=false`; leave TLS enabled for other connections unless the database provider documents a different requirement. Set `CLIENT_ORIGIN` to the exact frontend origin (scheme and host, with no path) and `APP_BASE_URL` to the frontend base URL (including a project path and trailing slash when applicable), and set `JWT_SECRET` and `JOB_WEBHOOK_SECRET` to private random values. Configure the frontend's build variable `VITE_API_BASE_URL` as the backend's HTTPS origin followed by `/api`. Run the numbered SQL migrations in order against the database selected by `DB_NAME` before using authenticated or persistent API routes.

The public `/jobs` page combines recruiter listings with remote listings from Remotive's public API. Adzuna and Arbeitnow adapters are optional and disabled by default; Adzuna requires credentials and Arbeitnow requires explicit terms confirmation. Provider listings are saved to `job_catalog` and refreshed every six hours under a database advisory lock; apply migration 006 before starting the API to enable this catalog. Clear taxonomy matches are classified using the shared catalog; ambiguous listings remain uncategorized. The search API supports `industryId`, `subcategoryId`, `employmentType`, `limit`, and `offset`, and the Jobs page provides paginated results. Signed-in users can create daily or weekly email digests from `/alerts`; delivery requires Resend configuration and migration 007. Admins can verify, expire, close, and reopen catalog listings at `/admin/jobs`; admin authorization is checked against the database on every request. To grant admin access, first register the account, then run `UPDATE users SET role = 'admin' WHERE email = 'your-account@example.com';` in MySQL and sign in again. Recruiter listings remain in `job_listings` and recruiter changes are delivered by a signed webhook, appearing on open Jobs pages within about one minute. Remotive responses are cached for six hours to respect its public API guidance; each listing links to its original source. Provider listings are not independently checked against employer pages and must not be presented as verified open vacancies. Browsing and applying do not require a PathSprout account; signing in is only needed to save a listing and track its application.

The public landing page is `/`; The signed-in dashboard is `/dashboard` and the signed-in profile view is `/profile`. Profile photos and certificates are stored outside static serving, scoped to their owner, signature-checked, and limited to 5 MB and 10 MB respectively.

### Free-tier deployment

The `render.yaml` blueprint deploys the API as a Render Free Docker service. It runs the numbered migrations against the database configured by `DB_NAME` before starting the API; the migration runner tracks completed files and safely skips columns already created by an interrupted additive migration. Use a separate, empty TiDB Starter database for PathSprout, not an existing application database. Set the TiDB connection host, port, user, password, and database name in Render; keep TLS enabled.

Render's free service can sleep while idle and has an ephemeral filesystem, so persistent profile uploads need object storage. The Render blueprint expects `PROFILE_STORAGE=r2` and the four `R2_*` variables; R2 has not been activated because its checkout requires a payment method for over-limit usage.

Vite uses `/PathSprout/` as its base path on GitHub Actions and `/` for local/Vercel builds. The GitHub Actions workflow in `.github/workflows/deploy-frontend.yml` adds the `404.html` fallback for client-side routes and publishes from `deploy/free-hosting`. The target address is `https://habibullap2003-sys.github.io/PathSprout/`; it will only resolve after the GitHub repository and Pages settings are configured for that name. Repository renames, pushes, and deployment settings have not been changed as part of this local work.

To connect GitHub Pages to the existing Railway API, configure these backend environment variables manually:

```text
CLIENT_ORIGIN=<existing allowed origins>,https://habibullap2003-sys.github.io
APP_BASE_URL=https://habibullap2003-sys.github.io/PathSprout/
NODE_ENV=production
```

Append the Pages origin to the existing comma-separated `CLIENT_ORIGIN` value; retain any origins still in use. Deploy the local backend CORS/cookie/link changes to the existing Railway service before expecting authenticated requests to work. Keep its database, JWT secret, and service unchanged. The updated API issues `HttpOnly; Secure; SameSite=None` session cookies for the cross-site frontend and validates the exact configured origin. Password-reset and email-change links retain the `/PathSprout/` base path. Railway has not been modified, so API-backed actions are not verified on the live site. Some browser privacy settings block third-party cookies regardless of `SameSite=None`; test authentication in the target browsers, and use a same-site API domain/proxy if that restriction applies.

Vercel's existing frontend deployment and settings have not been changed. `vercel.json` keeps client-side URLs such as `/jobs` on the Vite entry page. Configure an exact Vercel origin in Railway only if that existing deployment is intended to remain connected.

Free-tier limits, sleep behavior, quotas, and provider plans can change and are not guaranteed to remain free indefinitely. Keep the existing Railway deployment until the Render API, TiDB migrations, R2 uploads, and Pages frontend have all been verified.

### Recruiter webhook

Configure the recruiter system to send `POST /api/jobs/webhook` to the deployed backend. Sign the exact raw JSON request body with HMAC-SHA256 using `JOB_WEBHOOK_SECRET`, and send the hex digest in `X-JobTrail-Signature` as `sha256=<digest>`. The endpoint accepts `job.upserted` and `job.closed` events. Upserts use this shape:

```json
{
  "event": "job.upserted",
  "job": {
    "id": "recruiter-job-id",
    "source": "Recruiter",
    "title": "Platform Engineer",
    "company": "Example Co",
    "applicationUrl": "https://jobs.example.com/platform-engineer",
    "description": "Build reliable systems",
    "location": "Remote",
    "tags": ["Node.js", "API"],
    "updatedAt": "2026-12-02T10:00:00Z"
  }
}
```

Send `job.closed` with the same `job.id` and `job.source` when a role is no longer active. The webhook needs a publicly reachable backend URL outside local development.

## Tests

Run the backend API tests with `cd backend && npm test`. They cover authentication, password recovery, profile ownership and validation, upload rejection, email and phone verification, origin restrictions, job-feed caching, taxonomy classification and filtering, pagination, catalog sync, job alerts, admin authorization, and signed recruiter updates. Full database CRUD tests require the local MySQL database and credentials above.

## API routes

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `POST /api/auth/forgot-password` sends a generic recovery response and emails a one-time link when the email belongs to an account. `POST /api/auth/reset-password` validates the link and changes the password.
- `GET|PUT /api/profile` reads and updates the signed-in user's name, phone, education, experience, and internship details.
- `POST|GET|DELETE /api/profile/photo` manages the signed-in user's private profile photo.
- `POST /api/profile/certificates`, `GET /api/profile/certificates/:id/file`, and `DELETE /api/profile/certificates/:id` manage private certificate files.
- `POST /api/profile/email-change` requests a password-confirmed email change and sends a 10-minute code. `POST /api/profile/email-change/confirm` consumes the code.
- `POST /api/profile/phone-verification` sends a Twilio Verify SMS code. `POST /api/profile/phone-verification/confirm` verifies it and marks the saved phone number verified.
- `GET|POST /api/applications`, `GET|PUT|DELETE /api/applications/:id`
- `GET /api/jobs/search` returns recruiter and provider listings with optional `search`, `industryId`, `subcategoryId`, `employmentType`, `limit`, and `offset` query parameters.
- `GET /api/jobs/categories` returns the shared industry taxonomy and default experience/employment filters.
- `POST /api/jobs/webhook` accepts signed recruiter job upsert and close events.
- `GET|POST /api/job-alerts`, `PATCH|DELETE /api/job-alerts/:id` manage owner-scoped email alerts.
- `GET /api/admin/jobs`, `PATCH /api/admin/jobs/:id` require the `admin` database role and record review changes.

All application routes require a valid session cookie and scope records to the signed-in user.
