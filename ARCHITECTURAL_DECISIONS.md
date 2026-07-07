# Architectural & Design Decisions - TeamFlow

This document details the important architectural and design decisions made during the implementation of TeamFlow.

---

## 1. Stack Selection: Express + React (Vite) + SQLite
We chose a modular, lightweight stack:
- **Express (Node.js)**: Simple, lightweight server framework. We implemented ES Modules (`import/export`) for modern syntax compatibility.
- **React (Vite)**: Scaffolded via Vite for fast hot-module reloading and optimized production bundles.
- **SQLite**: Local file-based SQL database. By using SQLite with a native driver wrapper in `db.js`, the project requires **no external database server installation** (such as Docker or PostgreSQL), allowing reviewers to run the project instantly out-of-the-box.
- **Vanilla CSS**: Kept styling completely native and performant. By avoiding Tailwind, we retain direct control over transition timings, glassmorphism filters, and clean custom property overrides.

---

## 2. Separation of Concerns & Data Flow
The project is split into separate client-side and server-side components:
- **Database Layer (`server/db.js`)**: Wraps sqlite3's callback-based API in Promise utilities (`query.all`, `query.get`, `query.run`). It contains schema definitions and seeds.
- **API Routing Layer (`server/index.js`)**: Defines routes, processes JSON requests, handles file uploads via `multer`, and serves static attachments.
- **Frontend Presentation Layer (`src/`)**: A component tree where `App.jsx` coordinates root state, and child components handle rendering:
  - `WorkspaceView.jsx` coordinates task rendering mode (Kanban/Calendar/List) and triggers moves.
  - `TaskDetailsDrawer.jsx` handles detailed task editing and comments.
  - `RCADetailsDrawer.jsx` handles post-mortems and reviews.
  - `MailboxSimulator.jsx` inspects email notification states.

---

## 3. Enforced Business Rules & Data Integrity
Instead of relying solely on frontend constraints (which are easily bypassed), business rules are strictly validated on the backend:
- **Task Progression Rules**: Moving a task B to `done` triggers a query for unfinished blockers. If another task A is linked as a dependency and its status is not `done`, the backend returns a `400 Bad Request` explaining why it is blocked.
- **Circular Dependency Detection**: When linking task dependencies, a Breadth-First Search (BFS) traverses the dependency graph. If the link forms a circular reference (e.g. A blocks B, B blocks A), the backend blocks the save.
- **RCA Sign-off Lock**: Changing an RCA status to `resolved` verifies that every assigned reviewer has an entry in the `reviews` table with `decision = 'approved'`. Any `rejected` or missing review blocks resolution on both frontend and backend.

---

## 4. Single-Pipeline Event Notifications
To avoid duplicate alerts and manage delivery preferences efficiently, notifications flow through a single pipeline function (`triggerNotification`):
1. **Hash Verification**: A unique MD5-like string (`userId:title:message`) is computed for every alert. Before inserting a record, we check if an identical hash was recorded in the last 5 seconds. If so, it is discarded as a duplicate.
2. **Opt-Out Checking**: User preference is checked. If `email_opt_out = 1`, the database logs the alert for the in-app bell but updates the email status to `opted_out`, preventing mock email dispatch.
3. **Simulated Output**: When allowed, the server logs a `[MOCK EMAIL SENT]` message to the console and records it as `sent`. The developer Mailbox Simulator queries these records to confirm correct behavior.

---

## 5. Rich Visual Aesthetics & Theme System
We prioritized modern UI aesthetics (vibrant colors, clean HSL palettes, subtle glassmorphic blurs, and hover animations):
- **Fluid Layout**: Uses a fixed sidebar and scrollable viewport, fitting standard dashboard designs.
- **Dark/Light Mode**: Styled using CSS custom properties (`--bg-primary`, `--text-primary`, etc.) under a `[data-theme='dark']` html selector. Toggling theme updates LocalStorage and swaps variables on the root document element immediately without requiring a page reload or heavy React context overhead.
- **Drag-and-Drop UX**: Implemented using HTML5 drag-and-drop. Column highlights activate during drag-overs, and dropping a card updates task state instantly.
