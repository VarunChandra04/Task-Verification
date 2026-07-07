# TeamFlow Collaborative Team Platform

TeamFlow is a full-stack project coordination and Root Cause Analysis (RCA) platform designed for software engineering teams. It allows engineers to plan work, manage task dependencies, Autocomplete `@mentions`, trigger event-driven alerts, and document post-mortem investigations with a mandatory reviewer sign-off workflow.

## 🚀 Getting Started

Follow these instructions to run the application locally on your machine.

### Prerequisites
Make sure you have **Node.js** (v18 or higher recommended) and **npm** installed on your system.

### Installation
1. Clone the repository and navigate into the project directory:
   ```bash
   git clone <repository-url>
   cd teamflow
   ```
2. Install all core dependencies (covers both Express backend and React Vite frontend in a single step):
   ```bash
   npm install
   ```

### Running the Application
To run both the Express backend API and the Vite React frontend concurrently in development mode, run:
```bash
npm run dev
```
- The frontend will be available at **[http://localhost:5173](http://localhost:5173)**
- The backend API server runs on port **5000** and is proxied automatically by Vite.

### Running Automated Verification Tests
We have built a test suite to verify the business rules of the platform (dependencies, loop detection, notification throttle, and RCA reviewer approvals). Run:
```bash
node server/test.js
```

---

## 🛠️ Environment Variables
The application runs with sensible defaults out of the box. If you wish to customize port settings or database paths, create a `.env` file in the project root (optional):

```env
PORT=5000
NODE_ENV=development
```

---

## 📦 Database Schema Design
The persistent storage layer uses **SQLite** (file stored under `server/teamflow.db`). The database schema consists of the following tables:

| Table | Purpose |
|---|---|
| `users` | Stores team member records, roles, avatars, light/dark theme preference, and email opt-outs. |
| `projects` | High-level containers for tasks and project-specific view preferences. |
| `project_members` | Join table mapping users to their respective projects. |
| `tasks` | Units of work containing priority, status, assignee, parent task reference, and due dates. |
| `task_relations` | Stores task dependency mappings (which tasks block others). |
| `attachments` | References uploaded file paths, sizes, and mime types. |
| `rcas` | Investigation records linked to completed tasks, tracking severity, status, and assigned reviewers. |
| `rca_sections` | Stores structured text columns (timeline, factors, actions, preventive measures) per RCA. |
| `reviews` | Reviewer decisions (Approve/Reject) with mandatory comments for sign-offs. |
| `comments` | Threaded discussions on tasks or investigations with support for `@mentions`. |
| `notifications` | Delivery logs for in-app popovers and email status tracking. |
| `activity_logs` | Append-only audit record tracking state changes. |

---

## 💡 Key Design Decisions & Assumptions

### 1. Unified Project Structure
To ensure the project runs with a single command and has zero setup complications, we have structured the Express server and Vite React app in the same folder. Vite proxies `/api` and `/uploads` requests directly to Express during development. In production, Express can serve the compiled Vite build statically.

### 2. Simulated Mailbox (Notification Testing)
To verify the notification system, we built a **Mailbox Simulator Panel** directly inside the web interface. 
- **Opt-Out Check**: Selecting "Mute Emails" sets `email_opt_out = 1` in the database. Notifications will still appear in the in-app bell popover, but the Mailbox Simulator logs their email status as `OPTED_OUT`.
- **Duplicate Suppression**: The backend hashes notifications (`userId:title:message`) and blocks identical alerts generated within a 5-second window, tagging them as `SUPPRESSED` in the log.

### 3. Autocomplete Comments Autocomplete
We implemented a custom `@mention` suggestions panel in React. Typing `@` displays a dropdown of project members. Clicking a user inserts `@User Name` which is styled distinctively in the comment feed and sends an in-app alert to that user.

### 4. RCA Sign-off Validation
To close an investigation (`status = 'resolved'`), the backend checks that **every** reviewer assigned in `assigned_reviewers` has submitted a review, and that **all** of those reviews are `approved`. If any reviewer rejects or remains pending, the transition is rejected with a descriptive error details banner.

---

## ⚠️ Known Limitations
- **File Types**: Uploaded attachments are checked for size limits (10MB) but do not undergo anti-virus content scanning beyond basic mime types.
- **Calendar Density**: If many tasks share a due date, the calendar cells scroll vertically.
- **SQLite Concurrency**: SQLite utilizes database-level locking for writes. For extreme workloads, migrating the database connector to PostgreSQL using Prisma is recommended.
