import sqlite3 from 'sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.join(__dirname, 'teamflow.db');

// Ensure uploads folder exists
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Error opening database:', err);
  } else {
    console.log('Database connected successfully at:', DB_PATH);
  }
});

// Wrap DB calls in promises
export const query = {
  all: (sql, params = []) => {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  },
  get: (sql, params = []) => {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  },
  run: (sql, params = []) => {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve({ id: this.lastID, changes: this.changes });
      });
    });
  }
};

export async function initDb() {
  // Enable foreign keys
  await query.run('PRAGMA foreign_keys = ON;');

  // Users table
  await query.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL,
      avatar_url TEXT,
      email_opt_out INTEGER DEFAULT 0,
      theme_preference TEXT DEFAULT 'light'
    )
  `);

  // Projects table
  await query.run(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      theme_color TEXT DEFAULT 'hsl(220, 90%, 56%)',
      view_preference TEXT DEFAULT 'kanban'
    )
  `);

  // Project Members table
  await query.run(`
    CREATE TABLE IF NOT EXISTS project_members (
      project_id INTEGER,
      user_id INTEGER,
      PRIMARY KEY (project_id, user_id),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Tasks table
  await query.run(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'todo',
      priority TEXT DEFAULT 'medium',
      assignee_id INTEGER,
      due_date TEXT,
      parent_task_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (parent_task_id) REFERENCES tasks(id) ON DELETE SET NULL
    )
  `);

  // Task Relations table (dependencies)
  await query.run(`
    CREATE TABLE IF NOT EXISTS task_relations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL,
      blocked_by_id INTEGER NOT NULL,
      UNIQUE(task_id, blocked_by_id),
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (blocked_by_id) REFERENCES tasks(id) ON DELETE CASCADE
    )
  `);

  // Attachments table
  await query.run(`
    CREATE TABLE IF NOT EXISTS attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER,
      rca_id INTEGER,
      filename TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      mime_type TEXT NOT NULL,
      uploaded_by INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (rca_id) REFERENCES rcas(id) ON DELETE CASCADE,
      FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // RCAs table
  await query.run(`
    CREATE TABLE IF NOT EXISTS rcas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER UNIQUE NOT NULL,
      project_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      severity TEXT NOT NULL,
      status TEXT DEFAULT 'draft',
      creator_id INTEGER NOT NULL,
      assigned_reviewers TEXT, -- comma separated user IDs
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // RCA Sections table
  await query.run(`
    CREATE TABLE IF NOT EXISTS rca_sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rca_id INTEGER NOT NULL,
      section_type TEXT NOT NULL,
      content TEXT,
      FOREIGN KEY (rca_id) REFERENCES rcas(id) ON DELETE CASCADE
    )
  `);

  // Reviews table
  await query.run(`
    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rca_id INTEGER NOT NULL,
      reviewer_id INTEGER NOT NULL,
      decision TEXT NOT NULL, -- 'approved', 'rejected'
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (rca_id) REFERENCES rcas(id) ON DELETE CASCADE,
      FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Comments table
  await query.run(`
    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER,
      rca_id INTEGER,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (rca_id) REFERENCES rcas(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Notifications table
  await query.run(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL,
      link TEXT,
      is_read INTEGER DEFAULT 0,
      is_email INTEGER DEFAULT 0,
      email_status TEXT DEFAULT 'pending',
      hash TEXT UNIQUE,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Activity Logs table (append-only)
  await query.run(`
    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      details TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Seed data if database is empty
  const userCount = await query.get('SELECT COUNT(*) as count FROM users');
  if (userCount.count === 0) {
    console.log('Seeding database with initial data...');

    // 1. Seed Users
    const users = [
      { name: 'Alice Vance', email: 'alice@8thelement.ai', role: 'Engineering Lead', avatar_url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150', theme_preference: 'dark', email_opt_out: 0 },
      { name: 'Bob Miller', email: 'bob@8thelement.ai', role: 'Senior Backend Developer', avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150', theme_preference: 'light', email_opt_out: 0 },
      { name: 'Charlie Smith', email: 'charlie@8thelement.ai', role: 'Frontend Developer', avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150', theme_preference: 'light', email_opt_out: 0 },
      { name: 'Diana Prince', email: 'diana@8thelement.ai', role: 'QA Engineer', avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150', theme_preference: 'dark', email_opt_out: 1 } // Diana opted out of email
    ];

    for (const u of users) {
      await query.run(
        'INSERT INTO users (name, email, role, avatar_url, theme_preference, email_opt_out) VALUES (?, ?, ?, ?, ?, ?)',
        [u.name, u.email, u.role, u.avatar_url, u.theme_preference, u.email_opt_out]
      );
    }

    // 2. Seed Projects
    const projects = [
      { name: 'Apollo Platform', description: 'Core product migration to serverless runtime and microservices.', theme_color: 'hsl(262, 80%, 50%)', view_preference: 'kanban' },
      { name: 'Zephyr Analytics', description: 'Client activity tracking and business intelligence dashboard.', theme_color: 'hsl(142, 70%, 45%)', view_preference: 'list' }
    ];

    for (const p of projects) {
      await query.run(
        'INSERT INTO projects (name, description, theme_color, view_preference) VALUES (?, ?, ?, ?)',
        [p.name, p.description, p.theme_color, p.view_preference]
      );
    }

    // Link everyone to both projects
    const allUsers = await query.all('SELECT id FROM users');
    const allProjects = await query.all('SELECT id FROM projects');
    for (const p of allProjects) {
      for (const u of allUsers) {
        await query.run('INSERT INTO project_members (project_id, user_id) VALUES (?, ?)', [p.id, u.id]);
      }
    }

    // 3. Seed Tasks for Apollo Platform (Project 1)
    const now = new Date().toISOString();
    const oneWeekFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const twoDaysFromNow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const tasks = [
      { project_id: 1, title: 'Establish Database Connection Pool limits', description: 'Configure max connections to prevent saturation during surges.', status: 'done', priority: 'critical', assignee_id: 2, due_date: yesterday, parent_task_id: null },
      { project_id: 1, title: 'Implement Retry Backoff policy', description: 'Add jittered exponential backoff to HTTP client retries.', status: 'review', priority: 'high', assignee_id: 2, due_date: twoDaysFromNow, parent_task_id: null },
      { project_id: 1, title: 'Draft Post-Mortem Report', description: 'RCA investigation on connection timeouts occurred during last release.', status: 'in_progress', priority: 'critical', assignee_id: 1, due_date: twoDaysFromNow, parent_task_id: null },
      { project_id: 1, title: 'Write integration test suites', description: 'Verify connection limit bounds under artificial load tests.', status: 'todo', priority: 'medium', assignee_id: 4, due_date: oneWeekFromNow, parent_task_id: null },
      { project_id: 1, title: 'Add drag-and-drop to Kanban Board', description: 'Allow teams to drag tasks between statuses.', status: 'backlog', priority: 'medium', assignee_id: 3, due_date: null, parent_task_id: null }
    ];

    const taskIds = [];
    for (const t of tasks) {
      const res = await query.run(
        'INSERT INTO tasks (project_id, title, description, status, priority, assignee_id, due_date, parent_task_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [t.project_id, t.title, t.description, t.status, t.priority, t.assignee_id, t.due_date, t.parent_task_id, now, now]
      );
      taskIds.push(res.id);
    }

    // 4. Seed Task Relations (Dependencies)
    // Task 2 (Retry policy) is blocked by Task 1 (Database Connection Pool) - Task 1 is Done, so fine.
    // Task 4 (Write Integration Test suites) is blocked by Task 2 (Retry policy) - Task 2 is in review, so warning if completed.
    await query.run('INSERT INTO task_relations (task_id, blocked_by_id) VALUES (?, ?)', [taskIds[1], taskIds[0]]);
    await query.run('INSERT INTO task_relations (task_id, blocked_by_id) VALUES (?, ?)', [taskIds[3], taskIds[1]]);

    // 5. Seed RCA (Associated with Task 3: Draft Post-Mortem Report)
    const rcaRes = await query.run(
      'INSERT INTO rcas (task_id, project_id, title, severity, status, creator_id, assigned_reviewers, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [taskIds[2], 1, 'Apollo Connection Pool Exhaustion Outage', 'critical', 'under_review', 1, '2,4', now, now]
    );
    const rcaId = rcaRes.id;

    // RCA Sections
    const sections = [
      { rca_id: rcaId, section_type: 'timeline', content: '10:00 AM: DB latency spiked past 15 seconds.\n10:05 AM: Server memory exceeded limits; health checks failed.\n10:12 AM: Auto-recovery spawned new instances, which instantly exhausted remaining DB threads.\n10:30 AM: Connection limit script hot-patched; connection state returned to nominal levels.' },
      { rca_id: rcaId, section_type: 'contributing_factors', content: '- Downstream services launched rapid-fire retries without backoffs during minor DB stutters.\n- Max DB connections setting was missing from main config, defaulting to unlimited node clients.' },
      { rca_id: rcaId, section_type: 'corrective_actions', content: '- Restructured main API configurations to set pool limit at 50 connections.\n- Deployed custom middleware to enforce backoff.' },
      { rca_id: rcaId, section_type: 'preventive_measures', content: '- Build health checks to monitor DB thread usage.\n- Establish automated slack/email alerts when pool saturation hits 85%.' }
    ];
    for (const s of sections) {
      await query.run('INSERT INTO rca_sections (rca_id, section_type, content) VALUES (?, ?, ?)', [s.rca_id, s.section_type, s.content]);
    }

    // 6. Seed Reviews (One approved, one pending)
    // Reviewers: Alice (User 1), Bob (User 2)
    // Alice approved
    await query.run(
      'INSERT INTO reviews (rca_id, reviewer_id, decision, comment, created_at) VALUES (?, ?, ?, ?, ?)',
      [rcaId, 2, 'approved', 'I reviewed the database pool size change; 50 is conservative enough. Backoff works nicely.', now]
    );

    // 7. Seed Comments on Task 3
    await query.run(
      'INSERT INTO comments (task_id, user_id, content, created_at) VALUES (?, ?, ?, ?)',
      [taskIds[2], 2, 'Hey @Alice Vance, I added the database saturation timeline to the RCA sections. Let me know if you need more logs.', now]
    );
    await query.run(
      'INSERT INTO comments (task_id, user_id, content, created_at) VALUES (?, ?, ?, ?)',
      [taskIds[2], 1, 'Thanks @Bob Miller, looks good. Adding @Diana Prince for QA review approval on the corrective actions list.', now]
    );

    // 8. Seed Activity Log
    const logs = [
      { project_id: 1, user_id: 2, entity_type: 'task', entity_id: taskIds[0], action: 'status_change', details: 'Status changed from "in_progress" to "done"', created_at: now },
      { project_id: 1, user_id: 1, entity_type: 'rca', entity_id: rcaId, action: 'submit_rca', details: 'RCA submitted for review', created_at: now },
      { project_id: 1, user_id: 2, entity_type: 'review', entity_id: rcaId, action: 'add_review', details: 'Review added: approved', created_at: now }
    ];
    for (const l of logs) {
      await query.run(
        'INSERT INTO activity_logs (project_id, user_id, entity_type, entity_id, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [l.project_id, l.user_id, l.entity_type, l.entity_id, l.action, l.details, l.created_at]
      );
    }

    // 9. Seed some basic Notifications
    await query.run(
      'INSERT INTO notifications (user_id, title, message, type, link, is_read, is_email, email_status, hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [1, 'New Comment Mentions You', 'Bob Miller mentioned you in Apollo Platform: Draft Post-Mortem Report', 'task_assignment', '/tasks/' + taskIds[2], 0, 1, 'sent', 'seed_hash_1', now]
    );
  }
}
