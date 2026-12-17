# CloudPulse — Incident & Runbook Tracker

CloudPulse is a full-stack **MERN** (MongoDB, Express.js, React.js, Node.js) application built for engineering and DevOps teams to track service health, triage production incidents, execute remediation runbook checklists, and document post-incident root causes.

> **Live App:** [https://cloudpulse-mern.vercel.app](https://cloudpulse-mern.vercel.app)  
> **Demo Account:** `demo@cloudpulse.dev` / `password123` (or click **Demo Sign In** → **Demo Login**)

---

## Problem Statement

When production issues occur, small engineering teams often scatter updates across chat threads, docs, and spreadsheets—making it difficult to see **which services are degraded**, **what severity each incident carries**, and **which troubleshooting steps have already been completed**.

CloudPulse solves this by providing:
- A centralized **Service Health Registry** and **Incident Dashboard**
- **Automatic Service Health Syncing** driven by active incident severities
- Interactive **Runbook Checklists** and post-incident **Root Cause / Resolution Notes**

---

## Features & Functionality

- **Service Registry:** Register monitored services with environment (`production`, `staging`, `development`) and owner team.
- **Incident Lifecycle Management (CRUD + Workflow):**
  - Create incidents linked to a service with severity (`P1-Critical`, `P2-High`, `P3-Medium`, `P4-Low`)
  - Transition status through `Open` → `Investigating` → `Resolved` (automatically setting/clearing `resolvedAt`)
  - Record `rootCause` and `resolutionNotes`
- **Automatic Service Health Sync:**
  - Opening an active `P1-Critical` incident automatically sets the parent service to `Outage`
  - Active `P2-High` / `P3-Medium` / `P4-Low` incidents set the service to `Degraded`
  - Resolving or deleting all active incidents restores the service to `Operational`
- **Interactive Runbook Checklists:** Attach ordered remediation steps (each stored with its own subdocument `_id`) and toggle individual steps via `PATCH /api/incidents/:id/runbook/:stepId`.
- **Live Ops Summary, Filtering & Pagination:** View active incident counts, P1 alerts, degraded services, filter by status/severity/service/search, and paginate results (`page`, `limit`).
- **Authentication & Error Handling:** Dashboard and service/incident API routes require a valid Bearer token. Login sessions are checked against `/api/auth/me` before loading dashboard data. Request validation, Mongoose schema validation, `helmet`, `express-rate-limit`, centralized API errors, and inline UI error banners are included.

---

## Technologies Used

- **Frontend:** React 19, Vite, Lucide React Icons, CSS3
- **Backend:** Node.js (ES Modules), Express.js
- **Database:** MongoDB, Mongoose ODM
- **Testing:** Node.js built-in test runner (`node --test`), Supertest, `mongodb-memory-server`

---

## Application Architecture

### System Architecture & Data Flow

```mermaid
flowchart LR
  subgraph Client["Frontend (React 19 + Vite • Vercel)"]
    UI["Dashboard, Queues & Runbooks"]
    Help["Help & Onboarding Modal"]
  end

  subgraph API["Backend API (Express.js • Render)"]
    Auth["JWT Auth, RBAC & Rate Limiter"]
    Ctrl["Service & Incident Controllers"]
    WH["Webhook Receiver (API Key / Basic / Raw HMAC)"]
    HC["Health Check Engine (SSRF IP Pinning + 2-Fail Threshold)"]
    Sync["Health Sync Service (Operational / Degraded / Outage)"]
    AI["Runbook AI + Playbook Fallback"]
  end

  subgraph Data["Persistence & External Apps"]
    DB[("MongoDB Atlas\n(Users, Services, Incidents)")]
    Ext["Connected Apps (e.g. WellNest)\nCLOUDPULSE_URI / 4xx-5xx Monitor"]
  end

  UI -->|"Bearer JWT + REST"| Auth
  Auth --> Ctrl
  Ctrl --> Sync
  Ctrl --> AI
  HC -->|"Pinned HTTP/HTTPS Check (60s)"| Ext
  HC --> Sync
  Ext -->|"POST /api/webhooks/connect & /alert"| WH
  WH --> Sync
  Ctrl <--> DB
  WH <--> DB
  Sync <--> DB
```

### Repository Structure

```text
cloudpulse-mern/
├── client/                     # React + Vite frontend
│   ├── src/
│   │   ├── api/client.js       # Fetch wrapper for REST API calls
│   │   ├── components/
│   │   │   ├── IncidentCard.jsx    # Status workflow, runbook checklist, notes
│   │   │   ├── IncidentModal.jsx   # Create incident + dynamic runbook steps
│   │   │   └── ServiceModal.jsx    # Register monitored service
│   │   ├── App.jsx             # Dashboard state, summary cards, filters
│   │   └── index.css           # Dark-mode Ops UI styling
│   └── .env.example
└── server/                     # Express + MongoDB backend
    ├── src/
    │   ├── config/db.js            # Mongoose connection helper
    │   ├── models/
    │   │   ├── Service.js          # Service schema
    │   │   └── Incident.js         # Incident + embedded runbookStep schema
    │   ├── services/
    │   │   └── healthSyncService.js # Auto-computes Service status from active incidents
    │   ├── controllers/
    │   │   ├── serviceController.js
    │   │   └── incidentController.js
    │   ├── routes/
    │   │   ├── serviceRoutes.js
    │   │   └── incidentRoutes.js
    │   ├── middleware/
    │   │   └── errorHandler.js     # 404 & centralized error handler
    │   ├── app.js                  # Express app (exported for server & tests)
    │   ├── server.js               # HTTP server entrypoint
    │   └── seed.js                 # Sample data seeder
    ├── tests/
    │   └── api.test.js             # Automated API & DB integration tests
    └── .env.example
```

### API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | API health check |
| `POST` | `/api/auth/register` | Register a new engineer account (`8–128` char password, rate-limited) |
| `POST` | `/api/auth/login` | Sign in and receive a 7-day JWT token (rate-limited) |
| `GET` | `/api/auth/me` | Return current authenticated user (`requireAuth`) |
| `GET` | `/api/auth/users` | List users (RBAC: `admin` role required) |
| `GET` | `/api/services` | List services owned by the signed-in user (`requireAuth`) |
| `POST` | `/api/services` | Register a new service with SSRF-validated `healthUrl` (`requireAuth`) |
| `POST` | `/api/services/connect-github` | Quick-connect a public GitHub repo or safe HTTP(S) URL (`requireAuth`) |
| `POST` | `/api/services/health-check` | Trigger bounded-concurrency health checks for user's services (`requireAuth`) |
| `POST` | `/api/services/:id/rotate-key` | Rotate service `apiKey` while preserving `previousApiKey` (`requireAuth`) |
| `PATCH` | `/api/services/:id` | Update service metadata (`requireAuth`) |
| `DELETE` | `/api/services/:id` | Delete a service (blocked if incidents exist) (`requireAuth`) |
| `GET` | `/api/incidents` | List paginated incidents for current user (`page`, `limit`, filters) (`requireAuth`) |
| `GET` | `/api/incidents/stats` | Get dashboard summary counts for current user (`requireAuth`) |
| `POST` | `/api/incidents` | Create incident and sync service health (`requireAuth`) |
| `POST` | `/api/incidents/suggest-runbook` | Generate advisory runbook steps via LLM or playbook fallback (`requireAuth`) |
| `PATCH` | `/api/incidents/:id` | Update status, runbook steps, or notes and re-sync health (`requireAuth`) |
| `PATCH` | `/api/incidents/:id/runbook/:stepId` | Toggle a single runbook step by subdocument `_id` (`requireAuth`) |
| `DELETE` | `/api/incidents/:id` | Delete incident and re-sync service health (`requireAuth`) |
| `POST` | `/api/webhooks/connect` | External app startup handshake (`x-api-key`, Basic Auth, or HMAC) |
| `POST` | `/api/webhooks/alert` | External app incident alert (`x-api-key`, Basic Auth, HMAC + replay protection) |

---

## Setup & Installation

### Prerequisites
- Node.js v18+ (tested on v26.8.1)
- A MongoDB connection string (e.g. [MongoDB Atlas](https://www.mongodb.com/atlas) free tier or local `mongod`)

### 1. Clone the repository
```bash
git clone https://github.com/yash12991/cloudpulse-mern.git
cd cloudpulse-mern
```

### 2. Configure & install backend
```bash
cd server
npm install
cp .env.example .env
```
Edit `server/.env` and set your `MONGODB_URI`:
```env
PORT=5001
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/cloudpulse?retryWrites=true&w=majority
CLIENT_URL=http://localhost:5173
```

### 3. Configure & install frontend
```bash
cd ../client
npm install
cp .env.example .env
```

---

## Running the Application

### Seed sample data (optional, recommended)
```bash
cd server
npm run seed
```

### Start backend & frontend (in two terminals)
```bash
# Terminal 1 — Backend (http://localhost:5001)
cd server
npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd client
npm run dev
```

### Run automated tests
The backend test suite (28 integration & security tests) uses `mongodb-memory-server` with mocked external network calls so it runs cleanly without a live MongoDB instance or internet access:
```bash
cd server
npm test
```

---

## Security & Architecture Notes

- **SSRF Protection (`server/src/utils/ssrfGuard.js`):** Health-check URLs and Quick-Connect URLs allow only `http:`/`https:`, resolve DNS and pin the validated IP on socket connect to prevent DNS rebinding, block loopback/private/link-local/multicast/cloud-metadata IPs (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`, `::1`, `fc00::/7`, `fe80::/10`), validate every redirect hop (max 3), enforce a 5s timeout, and cap response JSON at 256 KB.
- **Authentication & RBAC (`server/src/config/env.js`, `middleware/auth.js`):** Production startup fails fast if `MONGODB_URI` or `JWT_SECRET` (min 16 chars) is missing. Auth endpoints have dedicated rate limiting (`25 req / 15 min`), and `requireRole('admin')` enforces RBAC on `/api/auth/users`. *Note:* The frontend stores the JWT in `localStorage` for cross-origin Vercel→Render compatibility; for higher XSS resistance in a same-site setup, migrate to `HttpOnly; Secure; SameSite=Strict` cookies with CSRF tokens.
- **Webhook Security (`server/src/routes/webhookRoutes.js`):** Supports per-service `x-api-key`, `Authorization: Basic`, `x-cloudpulse-signature` (HMAC-SHA256) + `x-cloudpulse-timestamp` (5-minute replay window + replay cache), constant-time comparison (`crypto.timingSafeEqual`), key rotation (`POST /api/services/:id/rotate-key`), and webhook rate limiting (`120 req/min`).
- **Background Scheduler Limitation:** `server.js` runs a single-instance `setInterval` (60s) with an overlap guard and a partial unique MongoDB index on active `[Auto-Monitor]` incidents to prevent duplicates. For multi-instance or serverless deployments, trigger `/api/services/health-check` from an external cron or move polling into a dedicated queue worker (e.g., BullMQ + Redis).
- **AI Runbook Generation (`server/src/services/runbookAiService.js`):** Sanitizes untrusted incident text, enforces `max_tokens: 300` and an 8s timeout, strips markdown fences, falls back to built-in DevOps playbooks if `LLM_API_KEY` is unset or fails, and never auto-executes suggestions.

---

## Screenshots & Demonstration

### Demo Walkthrough Video
- **[Watch / Download CloudPulse Demo Video (MP4)](docs/CloudPulse_Demo.mp4)**

### Landing Page
![CloudPulse Landing Page](docs/screenshots/homepage.png)

### Live Ops Dashboard (Queues, Runbook Checklists & Service Registry)
![CloudPulse Live Ops Dashboard](docs/screenshots/dashboard.png)

### In-App Help & Onboarding Guide
![CloudPulse Help Guide](docs/screenshots/help-guide.png)

---

## AI Development Experience (Code0)

During development, the **Code0 VS Code Extension (`frigga.code0`)** was used across five core engineering tasks:

1. **Task 1 — Mongoose Data Modeling (`Service.js` & `Incident.js`)**
   - **How Code0 helped:** Generated the initial Mongoose schemas with field validations, enums (`environment`, `severity`, `status`), `timestamps: true`, and the embedded `runbookStepSchema`.
   - **What I independently verified:** Checked that both files used ES module syntax (`import`/`export default`) to match `"type": "module"` in `server/package.json`, confirmed `ObjectId` references to `'Service'`, and noted that `runbookStepSchema` sets `{ _id: false }`, meaning checklist toggles in the controller/UI must update by array index.
   - **Final outcome:** Clean, validated schemas ready for MongoDB persistence.

2. **Task 2 — Centralized Error Handling & Auto Service Health Sync (`errorHandler.js` & `healthSyncService.js`)**
   - **How Code0 helped:** Implemented `notFound` and `errorHandler` middleware (mapping `ValidationError` → 400, `CastError` → 400, duplicate key `11000` → 409) as well as `syncServiceHealth(serviceId)` to compute service status from active incidents.
   - **What I independently verified:** Reviewed the query projection (`.select('severity')`) and status priority logic (`P1-Critical` → `Outage`, any other active incident → `Degraded`, none → `Operational`) to ensure resolved incidents are excluded (`status: { $ne: 'Resolved' }`).
   - **Final outcome:** Consistent JSON error responses across all endpoints and automatic service health synchronization on every incident mutation.

3. **Task 3 — React Incident Creation Modal (`IncidentModal.jsx`)**
   - **How Code0 helped:** Scaffolded the accessible modal dialog (`role="dialog"`, `aria-modal="true"`) with controlled inputs, dynamic runbook step add/remove state, inline validation, and `isSubmitting` loading state.
   - **What I independently verified:** Verified that pressing `Enter` inside the runbook step input calls `event.preventDefault()` so it adds a step instead of prematurely submitting the form, and confirmed backdrop clicks are blocked while a submission is in flight.
   - **Final outcome:** A responsive, bug-free creation modal integrated with `api.createIncident`.

4. **Task 4 — Automated API & Database Integration Tests (`server/tests/api.test.js`)**
   - **How Code0 helped:** Generated an isolated integration test suite using `node:test`, `supertest`, and `mongodb-memory-server` covering health checks, duplicate service rejection, P1-to-Outage health sync, incident resolution restoring `Operational` status, and `400` validation/ObjectId errors.
   - **What I independently verified:** Executed `npm test` locally and confirmed the initial **6/6 tests pass** (subsequently expanded to **28/28 integration & security tests**) against an in-memory MongoDB instance with clean collection isolation (`beforeEach`).
   - **Final outcome:** Verified backend API and database behavior end-to-end.

5. **Task 5 — SSRF Protection, HMAC Webhook Security & Automated Health Pinger (`ssrfGuard.js`, `webhookRoutes.js`, `healthCheckService.js`)**
   - **How Code0 helped:** Assisted in implementing DNS-pinned SSRF protection (`safeFetch`), raw-body HMAC-SHA256 webhook signature verification with a 5-minute replay cache, active alert deduplication, and the 2-consecutive-failure threshold (`consecutiveFailures`) with `isAutoMonitor: true` flag tracking.
   - **What I independently verified:** Audited edge cases including NoSQL operator injection (`serviceName: { $ne: null }` and `?status[$ne]=...`), cross-user `x-webhook-secret` scoping collisions, DNS rebinding via socket-level IP pinning, and verified all 28 tests pass after hardening.
   - **Final outcome:** Production-hardened monitoring and webhook ingestion tested live against an external MERN deployment (WellNest).

---

## Known Limitations

- **Polling vs. WebSockets:** The dashboard refreshes data on user actions, filter changes, the **Refresh** button, and 60s health-check intervals rather than pushing real-time updates via WebSockets/SSE.
- **Single-service linkage per incident:** Each incident maps to one primary service (with optional sub-service health pills) rather than multiple independent services.
- **Single-instance scheduler:** Background health polling runs via `setInterval` in `server.js`; multi-instance deployments should trigger `POST /api/services/health-check` from an external cron.
