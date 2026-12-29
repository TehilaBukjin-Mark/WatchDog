# WatchDog

WatchDog is a full-stack web application for managing recurring subscriptions, personal expenses, product warranties, and related documents in one place. It helps users understand their monthly commitments, keep track of upcoming charges and warranty expirations, and manage shared subscriptions.

## Features

- **Subscriptions:** create, edit, and cancel subscriptions; track recurring charges, installments, free trials, and introductory offers; view monthly expenses and upcoming payments in ILS and USD.
- **Shared subscriptions:** invite participants, accept or decline invitations, track individual cost shares and payment status, and manage participants.
- **Products and warranties:** manage purchased products, warranty expiration dates, receipts, warranty certificates, and product images. Upload, view, rename, and delete documents.
- **Notifications:** receive billing, offer expiration, warranty, invitation, and shared subscription updates; manage read/unread status and navigate to related items.
- **Authentication and profile:** register and sign in with email and password or, when configured, Google; manage account details, avatar, language, and notification preferences. Email/password accounts can also change their password or email address. Email delivery is required for password recovery and email-change verification.
- **Localization:** English and Hebrew, including left-to-right and right-to-left layouts, localized formatting, notifications, and email content.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, Vite, React Router, Axios, i18next, Lucide icons |
| Backend | Node.js, Express, express-validator |
| Database | MongoDB, Mongoose |
| Authentication | JWT, bcryptjs, Google Identity (optional) |
| File storage | Local filesystem or Cloudinary |
| Background jobs | node-cron |
| Email | Nodemailer (SMTP) or Gmail API |
| Testing | Node.js test runner, Playwright, jsdom |

## Architecture

```mermaid
flowchart LR
    Browser["React frontend"] -->|"HTTP / JSON / file uploads"| API["Express REST API"]
    API --> Middleware["Authentication and validation"]
    Middleware --> Controller["Controllers"]
    Controller --> Service["Business services"]
    Service --> Repository["Repositories / Mongoose models"]
    Repository --> DB[("MongoDB")]
    Service --> Storage["Local storage / Cloudinary"]
    Service --> Email["SMTP / Gmail API"]
    Service --> Google["Google ID token verification"]
    Jobs["Scheduled billing, notification and cleanup jobs"] --> Service
    Jobs --> Repository
    Browser -.->|"Optional brand search"| Brand["Brandfetch"]
```

The backend separates routing and request handling from business logic and database access. On startup, the backend connects to MongoDB and starts its scheduled jobs before listening for requests. The daily scheduler processes billing-related events, offers, and reminders; a separate scheduled job retries pending file cleanup tasks.

### Project structure

Paths below are relative to the application directory (the directory containing this README).

```text
.
├── .env.example
├── docker-compose.yml
├── README.md
├── backend/
│   ├── src/
│   │   ├── config/           # Environment and database configuration
│   │   ├── constants/
│   │   ├── jobs/             # Scheduler and file cleanup
│   │   ├── middlewares/      # Auth, uploads, error handling
│   │   ├── models/           # Mongoose schemas
│   │   ├── modules/          # Routes, controllers, services by domain
│   │   ├── repositories/    # Data access
│   │   ├── services-shared/  # Storage, email, notifications, Google auth
│   │   ├── utils/
│   │   ├── app.js
│   │   └── server.js
│   ├── scripts/              # Development seed
│   ├── tests/
│   └── package.json
└── frontend/
    ├── .env.example
    ├── public/
    ├── src/                  # Pages, components, API clients, state, localization
    ├── tests/                # Unit, integration and end-to-end tests
    ├── playwright.config.js
    ├── playwright.google.config.js
    └── package.json
```

## Getting started (without Docker)

### 1. Prerequisites

- Git
- Node.js **24.15.0 or newer within the 24.x line** (recommended for the current locked dependencies) and its bundled npm.
- MongoDB running locally on port `27017`, or access to a separate MongoDB database for development. MongoDB 7 is the version specified in the Compose configuration.
- Internet access to install npm dependencies. Google, Cloudinary, Brandfetch, and email integrations need their own accounts and configuration only when used.

Check your environment:

```powershell
node --version
npm --version
git --version
```

### 2. Clone the repository

```powershell
git clone https://github.com/TehilaBukjin-Mark/WatchDog.git
cd WatchDog
```

Use the application directory containing `README.md`, `backend/`, `frontend/`, and `.env.example`. If the checkout has a nested `watchdog/` directory, enter it first. The remaining commands assume this application directory unless stated otherwise.

### 3. Configure the environment

Create the two local configuration files. On a fresh checkout:

```powershell
Copy-Item .env.example .env
Copy-Item frontend/.env.example frontend/.env
```

On macOS/Linux, use `cp` instead of `Copy-Item`. Do not overwrite existing configuration files if you already have a working setup.

Edit the application-level `.env`:

```dotenv
NODE_ENV=development
PORT=5000
CLIENT_URL=http://localhost:5173
MONGO_URI=mongodb://127.0.0.1:27017/watchdog
JWT_SECRET=REPLACE_WITH_A_NEW_RANDOM_SECRET
JWT_EXPIRES_IN=7d
STORAGE_DRIVER=local
```

Generate your own secret, for example:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Paste the generated value into `JWT_SECRET` locally. Never share it or commit it.

For local MongoDB, start the database server before starting the backend. If installed as a Windows service named `MongoDB`, you can start it from an elevated PowerShell session with `Start-Service MongoDB`. If using a hosted development database instead, replace `MONGO_URI` with its connection string.

Edit `frontend/.env`:

```dotenv
VITE_API_BASE_URL=http://localhost:5000/api/v1
VITE_USE_MOCK_API=false
VITE_GOOGLE_CLIENT_ID=
VITE_BRANDFETCH_CLIENT_ID=
```

The API URL in the frontend must include `/api/v1`. The backend reads the application-level `.env`; Vite reads the environment in the frontend directory. Setting frontend variables only in the application-level file does not configure a normal local Vite run.

For basic local use, leave the optional integration credentials empty and use local storage. Email/password registration and in-app functionality do not require Google, Cloudinary, or an email provider.

### 4. Install dependencies

From the application directory:

```powershell
npm ci --prefix backend
npm ci --prefix frontend
```

Each package has its own lockfile.

### 5. Start the application

Keep MongoDB running and open two terminals, both in the application directory.

**Terminal 1 — Backend**

```powershell
cd backend
npm run dev
```

**Terminal 2 — Frontend**

```powershell
cd frontend
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Register a new account or sign in.

| Service | Local address |
| --- | --- |
| Web application | http://localhost:5173 |
| REST API base URL | http://localhost:5000/api/v1 |
| API health check | http://localhost:5000/api/v1/health |
| MongoDB | mongodb://127.0.0.1:27017/watchdog |

### 6. Verify startup

Open the API health endpoint or run:

```powershell
Invoke-RestMethod http://localhost:5000/api/v1/health
```

Expected response body:

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "apiVersion": "v1"
  },
  "meta": {}
}
```

This endpoint confirms that the HTTP API is responding; it does not perform a live database or external service check. To verify the complete flow, register a test account, create a subscription, and reload the page to confirm that it persists in MongoDB.

If Vite starts on a different port, stop it and free port `5173` (or update `CLIENT_URL` to match the actual frontend origin).

## Environment variables

Use `.env.example` and `frontend/.env.example` as templates. The values below are illustrative defaults or descriptions, not credentials.

### Backend — application-level `.env`

| Variable | Purpose / default |
| --- | --- |
| `NODE_ENV` | `development` locally; `production` for a deployed backend. |
| `PORT` | HTTP port; default `5000`. |
| `CLIENT_URL` | Frontend origin used by CORS and account recovery links; default `http://localhost:5173`. |
| `MONGO_URI` | MongoDB connection string; default `mongodb://localhost:27017/watchdog`. |
| `JWT_SECRET` | Private signing secret; supply a strong, unique value. |
| `JWT_EXPIRES_IN` | JWT lifetime; default `7d`. |
| `USD_TO_ILS_RATE` | Configurable USD-to-ILS conversion rate; default `3.65`. Not a live exchange-rate feed. |
| `STORAGE_DRIVER` | `local` (default) or `cloudinary`. |
| `LOCAL_STORAGE_PATH` | Optional local file storage directory; default `backend/uploads`. Prefer an absolute path when overriding it. |
| `CLOUDINARY_CLOUD_NAME` | Required when using Cloudinary. |
| `CLOUDINARY_API_KEY` | Required when using Cloudinary; backend only. |
| `CLOUDINARY_API_SECRET` | Required when using Cloudinary; secret. |
| `GOOGLE_CLIENT_ID` | Google OAuth web client ID; needed for Google sign-in. |
| `EMAIL_PROVIDER` | `nodemailer` (default) or `gmail-api`. |
| `SMTP_HOST` | SMTP server hostname, required for SMTP email delivery. |
| `SMTP_PORT` | SMTP port; default `587`. |
| `SMTP_USER` | SMTP account username. |
| `SMTP_PASS` | SMTP account credential; secret. |
| `EMAIL_FROM` | SMTP sender address; configure a valid sender for your provider. |
| `GMAIL_CLIENT_ID` | OAuth client ID for Gmail API email delivery. |
| `GMAIL_CLIENT_SECRET` | OAuth client secret for Gmail API email delivery; secret. |
| `GMAIL_REFRESH_TOKEN` | Gmail OAuth refresh token authorized to send email; secret. |
| `GMAIL_SENDER_EMAIL` | Authorized Gmail sender address. |

### Frontend — `frontend/.env`

| Variable | Purpose / default |
| --- | --- |
| `VITE_API_BASE_URL` | Browser-accessible API base URL; default `http://localhost:5000/api/v1`. |
| `VITE_USE_MOCK_API` | Use `false` for the real backend. Mock mode is development-only. |
| `VITE_GOOGLE_CLIENT_ID` | Public Google OAuth web client ID; leave empty to disable Google sign-in. |
| `VITE_BRANDFETCH_CLIENT_ID` | Optional public Brandfetch client ID for brand search and logos. |

**Security:** Vite embeds `VITE_*` values in browser-accessible code. Never put JWT secrets, database credentials, email credentials, refresh tokens, or private storage keys in frontend variables. Keep all actual `.env` files out of version control.

### Optional integrations

**Google sign-in.** Create a Google OAuth web client and authorize the exact frontend origin (for local development, `http://localhost:5173`). Set the same public web client ID in the backend's `GOOGLE_CLIENT_ID` and the frontend's `VITE_GOOGLE_CLIENT_ID`. Restart both services. The backend verifies Google ID tokens and currently accepts authoritative email addresses from Gmail or Google Workspace. Email/password sign-in remains available independently.

**Email delivery.** To send password-reset links, email-change verification links, and optional notification emails, configure one provider:

- SMTP: set `EMAIL_PROVIDER=nodemailer`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and a valid `EMAIL_FROM`.
- Gmail API: set `EMAIL_PROVIDER=gmail-api` and all four `GMAIL_*` variables. Use an authorized OAuth client, enable the Gmail API, and authorize the sender with permission to send messages.

An unconfigured provider does not prevent server startup, but actual email delivery is unavailable. In-app notifications remain separate from email delivery. Google sign-in and Gmail API email delivery are separate integrations.

**File storage.** Local storage is sufficient for development. Set `STORAGE_DRIVER=cloudinary` and all three `CLOUDINARY_*` variables to use Cloudinary instead. A product supports up to five documents; the per-file limit is 5 MiB, with JPEG, PNG, WebP, and PDF accepted.

**Brand search.** Set `VITE_BRANDFETCH_CLIENT_ID` to enable optional brand search and logos. Without it, brand search is disabled.

## Docker Compose (development configuration)

The repository includes `docker-compose.yml` and Dockerfiles for the backend and frontend. The current Compose configuration defines MongoDB 7, the Express backend, and the Vite development server, and declares a named volume for MongoDB data.

**Verification pending:** the current Dockerfiles use `node:20-alpine`, which does not meet the engine requirements of the current lockfiles. Do not rely on this configuration for the demo or production until the base images are updated and a clean Compose run is verified. It is a development configuration, not a production deployment.

When the Docker validation work is complete, the intended local Compose workflow is:

1. Install Docker with Compose support.
2. Create the application-level `.env` and replace the MongoDB connection string with `mongodb://mongo:27017/watchdog`. Use a secure development JWT secret and the local frontend origin.
3. From the application directory, run:

   ```powershell
   docker compose up --build
   docker compose ps
   docker compose logs backend frontend mongo
   ```

4. Use the same frontend and health-check addresses listed above.
5. Stop the containers with `docker compose down`. The named database volume is retained unless explicitly removed.

Before marking Docker as ready, also verify database startup readiness, frontend integration variable forwarding (including the Google client ID), persistent uploaded files when using local storage, and exclusion of local environment files and dependencies from image build contexts. The current Compose file publishes MongoDB's port and has no dedicated upload volume; do not expose it on a public host.

## Testing

Use a dedicated local MongoDB instance/test environment, never a production database. Integration and end-to-end tests create and remove test databases. Run the test suites with local storage and without live email credentials.

### Backend

The backend uses the built-in Node.js test runner. There is currently no `npm test` script in its package.json.

From the application directory:

```powershell
cd backend
node --test --test-concurrency=1 "tests/unit/**/*.test.js"
```

To run all backend test files, including integration tests and root-level test files, start local MongoDB and run from `backend/`:

```powershell
$env:NODE_ENV = "test"
$env:WATCHDOG_TEST_MONGO_URI = "mongodb://127.0.0.1:27017"
$env:MONGO_URI = "mongodb://127.0.0.1:27017/watchdog_test"
node --test --test-concurrency=1 "tests/**/*.test.js"
```

On macOS/Linux, use `export NAME=value` for environment variables. Some tests use their own local MongoDB connection strings or depend on `WATCHDOG_TEST_MONGO_URI`. Run tests in a fresh terminal or clear the test-specific variables before starting the development server.

### Frontend

From the application directory:

```powershell
cd frontend
npm test
npm run build
```

The test script runs the frontend unit and integration suites. Use `npm run test:unit` or `npm run test:integration` for an individual suite.

### End-to-end tests

Install Chromium for Playwright once:

```powershell
npx playwright install chromium
```

With a local MongoDB instance available at `127.0.0.1:27017`, run from `frontend/`:

```powershell
npm run test:e2e
npx playwright test --config=playwright.google.config.js
```

Playwright starts its own backend and frontend servers on dedicated ports (5002/5174 for the main suite; 5003/5175 for the Google suite) and uses separate generated test databases that are cleaned up after execution. Keep these ports available. The Google-specific suite uses a test authentication substitute; actual Google authentication still requires a separate live integration check.

Open the standard HTML report with `npm run test:e2e:report`. The Google suite writes a separate report to `playwright-report-google/`.

## Demo data

For a fresh local demonstration, register a new test user, create sample subscriptions and products, and use a second test account to demonstrate shared invitations and payment status. Do not use personal records or production credentials during the presentation.

The repository also contains a development-only seed script at `backend/scripts/seed.js`. It targets a separate local database named `watchdog_seed` by default and creates a demo user, two products, and example warranty notifications. It does **not** populate a complete set of subscriptions or shared subscriptions.

To use it, keep local MongoDB running, set the application-level `.env` to `NODE_ENV=development` and `MONGO_URI=mongodb://localhost:27017/watchdog_seed`, and run from the application directory:

```powershell
cd backend
node scripts/seed.js
```

If you use the seeded demo account, obtain its development-only login details directly from the seed script. Restore your previous development database configuration afterwards. Never deploy or reuse seeded credentials in a public environment.

## Production build and deployment

The frontend and backend can be built/started independently. The repository does not yet include a verified production hosting procedure or provider-specific deployment configuration.

**Frontend:** configure the production API base URL and optional public integration IDs before building:

```powershell
cd frontend
npm ci
npm run build
```

Deploy the generated `frontend/dist/` static assets to the chosen web host. Configure single-page application routing so URLs such as `/subscriptions` and `/reset-password` resolve to `index.html` when opened directly. `npm run preview` can preview a build locally; it is not the production hosting strategy.

**Backend:** on a supported Node.js runtime, install the locked runtime dependencies and start the server:

```powershell
cd backend
npm ci --omit=dev
npm start
```

Provide the production settings securely through the hosting environment rather than committing an environment file.

### Deployment checklist

- [ ] Configure a separate production MongoDB database with authenticated, restricted access and backups.
- [ ] Set `NODE_ENV=production`, a strong unique `JWT_SECRET`, and the exact deployed frontend origin in `CLIENT_URL`.
- [ ] Set the frontend API base URL to the deployed HTTPS API (including `/api/v1`) before building.
- [ ] Use HTTPS; keep MongoDB and storage credentials private.
- [ ] Configure persistent file storage or Cloudinary.
- [ ] Configure authorized Google origins and real email delivery if required.
- [ ] Verify account recovery links, direct frontend routes, and API connectivity.
- [ ] Keep the scheduled backend jobs running; coordinate job execution before introducing multiple replicas.
- [ ] Run the automated tests and verify a clean installation and full demo flow before release.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Backend cannot start | MongoDB is running, `MONGO_URI` is correct, and port 5000 is free. |
| Frontend cannot reach the API | `frontend/.env`, `VITE_API_BASE_URL`, `VITE_USE_MOCK_API=false`, and backend health endpoint. |
| CORS error | `CLIENT_URL` must match the browser's frontend origin exactly. |
| Google sign-in is missing or fails | Both Google client IDs match; the frontend origin is authorized; both services have been restarted. |
| Recovery or verification email does not arrive | Selected email provider, sender, credentials, recipient, and `CLIENT_URL`. |
| File upload fails | Allowed file type, file size/count, selected storage driver, and storage configuration. |
| Tests skip database-dependent cases or cannot connect | Local test MongoDB is available and `WATCHDOG_TEST_MONGO_URI` is set for backend integration tests. |

## Security and operational notes

WatchDog uses JWT-based authentication, bcrypt password hashing, request validation, and protected user-specific resources. Sensitive configuration must remain on the backend. Review changes for exposed credentials, personal data, and sensitive logs before pushing or sharing the repository.

The application tracks expenses and payment status; it does not process payments or connect directly to bank accounts.

Use a test or demonstration database for QA and presentations. Docker readiness, production deployment, and the final clean-install acceptance run must be verified separately before the release is declared ready.
