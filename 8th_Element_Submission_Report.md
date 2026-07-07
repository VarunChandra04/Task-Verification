# Task_Verification Placement Assignment Submission Report
**Project Name**: TeamFlow Collaborative Engineering Workspace  
**Date**: July 7, 2026  
**Candidate Name**: Varun Chandra  
**GitHub Repository**: [https://github.com/VarunChandra04/Task-Verification](https://github.com/VarunChandra04/Task-Verification)  
**Submission Contact**: careers@8thelement.ai  

---

## 1. Project Overview
**TeamFlow** is a full-stack project coordination and Root Cause Analysis (RCA) platform designed specifically for software engineering teams. The application coordinates everyday work planning with incident post-mortems in one unified space. 

It features synchronized Kanban, Calendar, and List views, task dependencies tracking with circular loop checks, commenter `@mentions` with autocomplete suggestions, file attachments, and a mandatory reviewer sign-off workflow for resolving RCAs. 

---

## 2. Architectural & Design Decisions

### 2.1 Technology Stack Choice
*   **Frontend**: React (Vite) + Vanilla CSS (HSL variables for reload-free theme toggling).
*   **Backend**: Node.js + Express (serving REST APIs and uploading static attachments via `multer`).
*   **Database**: SQLite (file-based database) which keeps the project **completely self-contained** and runnable with zero external database server setup.

### 2.2 Enforced Business Rules & Data Integrity
*   **Task Status Progression**: Moving a task to `Done` triggers a query for unfinished blockers. If another task blocks it and is not `Done`, the update is blocked with a `400 Bad Request`.
*   **Circular Dependency Detection**: A Graph BFS check on task linkage blocks circular dependencies (e.g., preventing Task A from blocking Task B, if B already blocks A).
*   **RCA Sign-off Lock**: Changing an RCA status to `resolved` verifies that every assigned reviewer has submitted a review with `decision = 'approved'`. Any rejection or pending review blocks resolution.

### 2.3 Single-Pipeline Event Notifications
*   **Duplicate Suppression**: A hash (`userId:title:message`) is computed for every alert. Identical hashes within 5 seconds are suppressed to prevent spam.
*   **Opt-Out Preferences**: If a user selects "Mute Emails", the database logs the alert for the in-app bell but updates the email status to `opted_out`.
*   **Mailbox Simulator**: A debugging mailbox view is built directly into the UI to verify that the notification system correctly handles email alerts and opt-outs.

---

## 3. Database Schema Design
The persistent storage layer uses **SQLite** (file stored under `server/teamflow.db`). The database schema consists of the following tables:

### 3.1 Tables Summary

| Table | Purpose | Columns & Key Constraints |
|---|---|---|
| `users` | Stores team member records | `id` (PK), `name`, `email` (UNIQUE), `role`, `avatar_url`, `email_opt_out`, `theme_preference` |
| `projects` | Container for tasks | `id` (PK), `name`, `description`, `theme_color`, `view_preference` |
| `project_members` | Joins users to projects | `project_id` (FK), `user_id` (FK) -> Primary Key (`project_id`, `user_id`) |
| `tasks` | Units of work | `id` (PK), `project_id` (FK), `title`, `description`, `status`, `priority`, `assignee_id` (FK), `due_date`, `parent_task_id` (FK) |
| `task_relations` | Stores blocker relations | `id` (PK), `task_id` (FK), `blocked_by_id` (FK) -> UNIQUE (`task_id`, `blocked_by_id`) |
| `attachments` | References uploaded files | `id` (PK), `task_id` (FK), `rca_id` (FK), `filename`, `file_path`, `file_size`, `mime_type`, `uploaded_by` (FK) |
| `rcas` | Investigation records | `id` (PK), `task_id` (FK, UNIQUE), `project_id` (FK), `title`, `severity`, `status`, `creator_id` (FK), `assigned_reviewers` (TEXT) |
| `rca_sections` | Structured RCA text inputs | `id` (PK), `rca_id` (FK), `section_type`, `content` |
| `reviews` | Reviewer decisions | `id` (PK), `rca_id` (FK), `reviewer_id` (FK), `decision`, `comment` |
| `comments` | Discussions on tasks/RCAs | `id` (PK), `task_id` (FK), `rca_id` (FK), `user_id` (FK), `content` |
| `notifications` | Delivery alerts records | `id` (PK), `user_id` (FK), `title`, `message`, `type`, `link`, `is_read`, `is_email`, `email_status`, `hash` (UNIQUE) |
| `activity_logs` | Audit record of state shifts | `id` (PK), `project_id` (FK), `user_id` (FK), `entity_type`, `entity_id`, `action`, `details` |

---

## 4. How to Run the App

### 4.1 Running the Server & Client Concurrently
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the Express server and Vite development environment:
   ```bash
   npm run dev
   ```
3. Open **[http://localhost:5173](http://localhost:5173)** in your web browser.

### 4.2 Running the Test Suite
Verify the backend rules (dependencies, loops, notifications throttle, and reviews check):
```bash
node server/test.js
```

---

## 5. Demonstration Video Walkthrough Script (3–5 Minutes)

You can record your screen showing the website at `http://localhost:5173/` while reading this script:

*   **0:00 - 0:45 | Intro & Dashboard (Analytics)**
    *   *Show*: Click **"Analytics Dashboard"** in the left sidebar.
    *   *Say*: *"Hello. Today I am demonstrating TeamFlow, a collaborative project management and incident post-mortem investigation platform built for engineering teams. I'm starting on the Analytics Dashboard. Here, project leads can view the real-time completion rate of tasks, a calculated project health score, and an assignee workload capacity chart showing active tasks per member. We also track incident post-mortems (RCAs) by severity and review status."*
*   **0:45 - 1:30 | Project Workspace (Kanban, Calendar, List)**
    *   *Show*: Click **"Project Workspace"** in the sidebar. Toggle between the **Kanban**, **Calendar**, and **List** view buttons in the top-right. Click **"Export CSV"**.
    *   *Say*: *"Moving to the Project Workspace, TeamFlow supports three synchronized views: a Kanban board, a Calendar grid, and a sortable List view. By clicking the 'Export CSV' button, we can instantly download a spreadsheet containing the filtered list of tasks. View preferences persist per project."*
*   **1:30 - 2:15 | Task Dependencies & Warnings**
    *   *Show*: Drag a card to the `Done` column on the Kanban board (make sure it's blocked by another task to trigger the error pop-up). Open the card details and show the warning banners.
    *   *Say*: *"TeamFlow enforces strict business rules. If I try to drag a task to 'Done' that is blocked by an unfinished dependency, the platform blocks the transition. Open details reveal warning banners alerting the team about schedule conflicts (if Task A blocks B but is due after B) or if an assignee is overloaded with more than 3 active tasks. We also prevent circular dependency loops using a backend traversal check."*
*   **2:15 - 3:00 | Discussion with @Mentions & Attachments**
    *   *Show*: Click the comment area on a task, type `@` to show the autocomplete dropdown list of members, and post a comment.
    *   *Say*: *"Collaboration is built-in. Under task details, we can attach project files and hold discussions. When writing comments, typing the '@' symbol triggers a dropdown list of team members. Selecting a member dispatches an instant alert."*
*   **3:00 - 3:45 | Incident RCA & Reviewer Sign-Offs**
    *   *Show*: Open a completed task details drawer and click **"Post-Mortem RCA"**. Try setting status to `Resolved` with pending/rejected reviews to show the blocker. Approve the review and resolve it.
    *   *Say*: *"Finally, when critical tasks complete, teams write Root Cause Analyses (RCAs). The RCA captures timeline sections and preventive measures. To ensure accountability, we have a mandatory sign-off workflow. An RCA cannot be set to 'Resolved' and closed unless all assigned reviewers have submitted an 'Approved' decision with comments. Rejections or pending reviews block closure."*
*   **3:45 - 4:15 | Mailbox Simulator & Conclusion**
    *   *Show*: Click the **Mail/Envelope icon** in the top-right to open the simulated mailbox.
    *   *Say*: *"In the top right, we have a Mailbox Simulator that captures outgoing email alerts, proving that our email dispatch pipeline successfully suppresses duplicate alerts and respects user opt-out preferences. Thank you, this concludes the TeamFlow overview."*
