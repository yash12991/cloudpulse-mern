# CloudPulse — Incident & Runbook Tracker

CloudPulse is a full-stack **MERN** (MongoDB, Express.js, React.js, Node.js) application built for engineering and DevOps teams to track service health, triage production incidents, execute remediation runbook checklists, and document post-incident root causes.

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
| `GET` | `/api/services` | List services with active incident counts (authentication required) |
| `POST` | `/api/services` | Register a new service |
| `PATCH` | `/api/services/:id` | Update service metadata |
| `DELETE` | `/api/services/:id` | Delete a service (blocked if incidents exist) |
| `GET` | `/api/incidents` | List paginated incidents (`page`, `limit`, `status`, `severity`, `service`, `search`) (authentication required) |
| `GET` | `/api/incidents/stats` | Get dashboard summary counts (authentication required) |
| `POST` | `/api/incidents` | Create incident and sync service health |
| `PATCH` | `/api/incidents/:id` | Update status, runbook steps, or notes and re-sync health |
| `PATCH` | `/api/incidents/:id/runbook/:stepId` | Toggle a single runbook step by subdocument `_id` |
| `DELETE` | `/api/incidents/:id` | Delete incident and re-sync service health |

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
The backend test suite (13 integration tests) uses `mongodb-memory-server` so it runs cleanly without requiring a live MongoDB instance:
```bash
cd server
npm test
```

---

## Screenshots & Demonstration

> *Add screenshots of the CloudPulse dashboard, incident creation modal, and runbook checklist here before final submission (or link a short screen-recording demo).*

---

## AI Development Experience (Code0)

During development, the **Code0 VS Code Extension (`frigga.code0`)** was used across four core engineering tasks:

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
   - **What I independently verified:** Executed `npm test` locally and confirmed all **6/6 tests pass** against an in-memory MongoDB instance with clean collection isolation (`beforeEach`).
   - **Final outcome:** Verified backend API and database behavior end-to-end.

---

## Known Limitations

- **No user authentication:** Designed as a single-team operations workspace; adding JWT/RBAC authentication would be the next step for multi-team production use.
- **Polling vs. WebSockets:** The dashboard refreshes data on user actions and filter changes rather than pushing real-time updates via WebSockets/SSE.
- **Single-service linkage per incident:** Each incident maps to one primary service rather than multiple affected services.
