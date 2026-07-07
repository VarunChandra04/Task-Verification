import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { initDb, query } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Serve uploads statically
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Configure Multer for attachments
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, 'uploads'));
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});
const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Helper for date conversion
const getNowISO = () => new Date().toISOString();

// ==========================================
// 1. BUSINESS RULES HELPERS
// ==========================================

// Check if User is Overloaded (>3 active tasks)
async function getAssigneeCapacityWarning(assigneeId) {
  if (!assigneeId) return null;
  const activeTasks = await query.get(
    "SELECT COUNT(*) as count FROM tasks WHERE assignee_id = ? AND status != 'done'",
    [assigneeId]
  );
  if (activeTasks.count >= 3) {
    return {
      assigneeId,
      message: `Assignee is overloaded (${activeTasks.count} active tasks).`
    };
  }
  return null;
}

// Check Date Conflicts (Task A blocks Task B, but A is due after B)
async function getTaskDateConflicts(projectId) {
  const conflicts = [];
  const relations = await query.all(`
    SELECT tr.task_id, tr.blocked_by_id,
           t1.title as task_title, t1.due_date as task_due,
           t2.title as blocked_by_title, t2.due_date as blocked_by_due
    FROM task_relations tr
    JOIN tasks t1 ON tr.task_id = t1.id
    JOIN tasks t2 ON tr.blocked_by_id = t2.id
    WHERE t1.project_id = ? AND t1.due_date IS NOT NULL AND t2.due_date IS NOT NULL
  `, [projectId]);

  for (const r of relations) {
    if (r.blocked_by_due > r.task_due) {
      conflicts.push({
        task_id: r.task_id,
        blocked_by_id: r.blocked_by_id,
        message: `Scheduling conflict: "${r.task_title}" (due ${r.task_due}) is blocked by "${r.blocked_by_title}" which is due later (${r.blocked_by_due}).`
      });
    }
  }
  return conflicts;
}

// Check Circular Dependencies (DFS to find if B transitively blocks A)
async function isCircularDependency(taskId, blockedById) {
  // If task_id is blocked_by_id, it is self-blocking
  if (taskId === blockedById) return true;

  const visited = new Set();
  const queue = [blockedById];

  while (queue.length > 0) {
    const current = queue.shift();
    if (current === taskId) return true;

    if (!visited.has(current)) {
      visited.add(current);
      // Find all tasks that block 'current'
      const blockers = await query.all(
        "SELECT blocked_by_id FROM task_relations WHERE task_id = ?",
        [current]
      );
      for (const b of blockers) {
        queue.push(b.blocked_by_id);
      }
    }
  }
  return false;
}

// Check if Task has unfinished blocking dependencies
async function getUnfinishedBlockers(taskId) {
  const blockers = await query.all(`
    SELECT t.id, t.title, t.status
    FROM task_relations tr
    JOIN tasks t ON tr.blocked_by_id = t.id
    WHERE tr.task_id = ? AND t.status != 'done'
  `, [taskId]);
  return blockers;
}

// Single Pipeline for Notification Dispatch
// Suppresses duplicates within 5 seconds and respects email opt-out.
async function triggerNotification(userId, title, message, type, link) {
  const now = new Date();
  const hash = `${userId}:${title}:${message}`;
  
  // 1. Check duplicate suppression (within last 5 seconds)
  const fiveSecsAgo = new Date(now.getTime() - 5000).toISOString();
  const duplicate = await query.get(
    "SELECT id FROM notifications WHERE hash = ? AND created_at >= ?",
    [hash, fiveSecsAgo]
  );
  
  if (duplicate) {
    console.log(`Notification duplicate suppressed for user ${userId}: ${title}`);
    return { success: false, reason: 'suppressed' };
  }

  // 2. Check user email opt-out preference
  const user = await query.get("SELECT email_opt_out, email FROM users WHERE id = ?", [userId]);
  if (!user) return { success: false, reason: 'user_not_found' };

  const isEmail = user.email_opt_out === 0 ? 1 : 0;
  const emailStatus = isEmail ? 'pending' : 'opted_out';

  try {
    const res = await query.run(
      `INSERT INTO notifications (user_id, title, message, type, link, is_read, is_email, email_status, hash, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      [userId, title, message, type, link, isEmail, emailStatus, hash, now.toISOString()]
    );

    // Mock Email Dispatching log
    if (isEmail) {
      console.log(`[MOCK EMAIL SENT] To: ${user.email} | Subject: ${title} | Body: ${message}`);
      await query.run(
        "UPDATE notifications SET email_status = 'sent' WHERE id = ?",
        [res.id]
      );
    }
    return { success: true, id: res.id };
  } catch (err) {
    console.error('Error inserting notification:', err);
    return { success: false, reason: 'db_error' };
  }
}

// Parse @Mentions in comments and notify mentioned users
async function handleMentions(projectId, commentText, taskTitle, taskId) {
  const mentionRegex = /@([a-zA-Z0-9\s]+?)(?=(?:@[a-zA-Z0-9\s]+)|[.,\/#!$%\^&\*;:{}=\-_`~()?]|$)/g;
  let match;
  const mentionedNames = [];
  while ((match = mentionRegex.exec(commentText)) !== null) {
    const name = match[1].trim();
    if (name) mentionedNames.push(name);
  }

  if (mentionedNames.length === 0) return;

  // Query users in the project matching these names
  const placeholders = mentionedNames.map(() => '?').join(',');
  if (placeholders.length === 0) return;

  const users = await query.all(
    `SELECT u.id, u.name FROM users u
     JOIN project_members pm ON u.id = pm.user_id
     WHERE pm.project_id = ? AND u.name IN (${placeholders})`,
    [projectId, ...mentionedNames]
  );

  for (const user of users) {
    await triggerNotification(
      user.id,
      'Mentioned in Task Comment',
      `You were mentioned in a comment on task "${taskTitle}"`,
      'status_change',
      `/projects/${projectId}?task=${taskId}`
    );
  }
}

// Log Activity
async function logActivity(projectId, userId, entityType, entityId, action, details) {
  await query.run(
    `INSERT INTO activity_logs (project_id, user_id, entity_type, entity_id, action, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [projectId, userId, entityType, entityId, action, details, getNowISO()]
  );
}

// ==========================================
// 2. API ENDPOINTS
// ==========================================

// USERS
app.get('/api/users', async (req, res) => {
  try {
    const users = await query.all('SELECT * FROM users');
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/users/:id/settings', async (req, res) => {
  const { id } = req.params;
  const { theme_preference, email_opt_out } = req.body;
  try {
    await query.run(
      'UPDATE users SET theme_preference = ?, email_opt_out = ? WHERE id = ?',
      [theme_preference, email_opt_out ? 1 : 0, id]
    );
    const updated = await query.get('SELECT * FROM users WHERE id = ?', [id]);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PROJECTS
app.get('/api/projects', async (req, res) => {
  try {
    const projects = await query.all('SELECT * FROM projects');
    res.json(projects);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects', async (req, res) => {
  const { name, description, theme_color } = req.body;
  if (!name) return res.status(400).json({ error: 'Project name is required' });
  try {
    const result = await query.run(
      'INSERT INTO projects (name, description, theme_color) VALUES (?, ?, ?)',
      [name, description, theme_color || 'hsl(220, 90%, 56%)']
    );
    // Link users by default (for prototype simplicity, everyone joins the project)
    const users = await query.all('SELECT id FROM users');
    for (const u of users) {
      await query.run('INSERT INTO project_members (project_id, user_id) VALUES (?, ?)', [result.id, u.id]);
    }
    const newProj = await query.get('SELECT * FROM projects WHERE id = ?', [result.id]);
    res.status(201).json(newProj);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/projects/:id/members', async (req, res) => {
  try {
    const members = await query.all(`
      SELECT u.id, u.name, u.email, u.role, u.avatar_url
      FROM users u
      JOIN project_members pm ON u.id = pm.user_id
      WHERE pm.project_id = ?
    `, [req.params.id]);
    res.json(members);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/projects/:id/view', async (req, res) => {
  const { id } = req.params;
  const { view_preference } = req.body;
  try {
    await query.run('UPDATE projects SET view_preference = ? WHERE id = ?', [view_preference, id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// TASKS
app.get('/api/projects/:id/tasks', async (req, res) => {
  const { id } = req.params;
  try {
    const tasks = await query.all(`
      SELECT t.*, u.name as assignee_name, u.avatar_url as assignee_avatar,
             (SELECT COUNT(*) FROM task_relations WHERE task_id = t.id) as blockers_count
      FROM tasks t
      LEFT JOIN users u ON t.assignee_id = u.id
      WHERE t.project_id = ?
    `, [id]);

    // Attach dependencies lists
    for (const task of tasks) {
      task.blocked_by = await query.all(`
        SELECT tr.blocked_by_id as id, t.title, t.status
        FROM task_relations tr
        JOIN tasks t ON tr.blocked_by_id = t.id
        WHERE tr.task_id = ?
      `, [task.id]);

      task.blocking = await query.all(`
        SELECT tr.task_id as id, t.title, t.status
        FROM task_relations tr
        JOIN tasks t ON tr.task_id = t.id
        WHERE tr.blocked_by_id = ?
      `, [task.id]);
    }

    const dateConflicts = await getTaskDateConflicts(id);

    res.json({ tasks, dateConflicts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects/:id/tasks', async (req, res) => {
  const { id } = req.params;
  const { title, description, status, priority, assignee_id, due_date, parent_task_id, creator_id } = req.body;
  if (!title) return res.status(400).json({ error: 'Task title is required' });

  try {
    const now = getNowISO();
    const result = await query.run(
      `INSERT INTO tasks (project_id, title, description, status, priority, assignee_id, due_date, parent_task_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, title, description, status || 'todo', priority || 'medium', assignee_id || null, due_date || null, parent_task_id || null, now, now]
    );

    // Business checks for Warnings
    const capacityWarning = await getAssigneeCapacityWarning(assignee_id);
    const dateConflicts = await getTaskDateConflicts(id);

    // Notify assignee
    if (assignee_id) {
      await triggerNotification(
        assignee_id,
        'New Task Assigned',
        `You have been assigned the task: "${title}"`,
        'task_assignment',
        `/projects/${id}?task=${result.id}`
      );
    }

    // Log Activity
    if (creator_id) {
      await logActivity(id, creator_id, 'task', result.id, 'create_task', `Created task "${title}"`);
    }

    res.status(201).json({
      id: result.id,
      capacityWarning,
      dateConflicts
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/tasks/:id', async (req, res) => {
  const { id } = req.params;
  const { title, description, status, priority, assignee_id, due_date, parent_task_id, editor_id } = req.body;

  try {
    const oldTask = await query.get("SELECT * FROM tasks WHERE id = ?", [id]);
    if (!oldTask) return res.status(404).json({ error: "Task not found" });

    // Enforce Rule: A task B cannot be set to 'done' if blocked by unfinished dependencies
    if (status === 'done' && oldTask.status !== 'done') {
      const unfinished = await getUnfinishedBlockers(id);
      if (unfinished.length > 0) {
        const titles = unfinished.map(u => `"${u.title}"`).join(', ');
        return res.status(400).json({
          error: `Cannot complete task. It is blocked by unfinished dependencies: ${titles}`
        });
      }
    }

    const now = getNowISO();
    await query.run(
      `UPDATE tasks
       SET title = ?, description = ?, status = ?, priority = ?, assignee_id = ?, due_date = ?, parent_task_id = ?, updated_at = ?
       WHERE id = ?`,
      [title, description, status, priority, assignee_id || null, due_date || null, parent_task_id || null, now, id]
    );

    // Warnings Check
    const capacityWarning = await getAssigneeCapacityWarning(assignee_id);
    const dateConflicts = await getTaskDateConflicts(oldTask.project_id);

    // Notify new assignee if changed
    if (assignee_id && assignee_id !== oldTask.assignee_id) {
      await triggerNotification(
        assignee_id,
        'Task Assigned',
        `You have been assigned: "${title}"`,
        'task_assignment',
        `/projects/${oldTask.project_id}?task=${id}`
      );
    }

    // Notify about status changes
    if (status !== oldTask.status && oldTask.assignee_id) {
      await triggerNotification(
        oldTask.assignee_id,
        'Task Status Updated',
        `Task "${title}" status changed from "${oldTask.status}" to "${status}"`,
        'status_change',
        `/projects/${oldTask.project_id}?task=${id}`
      );
    }

    // Log Activity
    if (editor_id) {
      const details = status !== oldTask.status 
        ? `Status updated from "${oldTask.status}" to "${status}"`
        : `Updated details for task "${title}"`;
      await logActivity(oldTask.project_id, editor_id, 'task', id, 'update_task', details);
    }

    res.json({ success: true, capacityWarning, dateConflicts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/tasks/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const task = await query.get("SELECT project_id, title FROM tasks WHERE id = ?", [id]);
    if (!task) return res.status(404).json({ error: "Task not found" });

    await query.run("DELETE FROM tasks WHERE id = ?", [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// TASK DEPENDENCIES (Relations)
app.post('/api/tasks/:id/dependencies', async (req, res) => {
  const { id } = req.params; // Task being blocked
  const { blocked_by_id } = req.body; // Task that blocks it

  if (parseInt(id) === parseInt(blocked_by_id)) {
    return res.status(400).json({ error: "A task cannot depend on itself." });
  }

  try {
    // 1. Circular dependency check
    const isCircular = await isCircularDependency(parseInt(id), parseInt(blocked_by_id));
    if (isCircular) {
      return res.status(400).json({
        error: "Circular dependency detected. Linking these tasks would form an infinite dependency loop."
      });
    }

    await query.run(
      "INSERT OR IGNORE INTO task_relations (task_id, blocked_by_id) VALUES (?, ?)",
      [id, blocked_by_id]
    );

    const task = await query.get("SELECT project_id FROM tasks WHERE id = ?", [id]);
    const conflicts = await getTaskDateConflicts(task.project_id);

    res.json({ success: true, dateConflicts: conflicts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/tasks/:id/dependencies/:blocked_by_id', async (req, res) => {
  const { id, blocked_by_id } = req.params;
  try {
    await query.run(
      "DELETE FROM task_relations WHERE task_id = ? AND blocked_by_id = ?",
      [id, blocked_by_id]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ATTACHMENTS
app.post('/api/tasks/:id/attachments', upload.single('file'), async (req, res) => {
  const { id } = req.params;
  const { uploaded_by, rca_id } = req.body;
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });

  try {
    const fileUrl = `/uploads/${req.file.filename}`;
    const result = await query.run(
      `INSERT INTO attachments (task_id, rca_id, filename, file_path, file_size, mime_type, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rca_id ? null : id,
        rca_id || null,
        req.file.originalname,
        fileUrl,
        req.file.size,
        req.file.mimetype,
        uploaded_by || 1,
        getNowISO()
      ]
    );

    const attach = await query.get("SELECT * FROM attachments WHERE id = ?", [result.id]);
    res.status(201).json(attach);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tasks/:id/attachments', async (req, res) => {
  try {
    const items = await query.all("SELECT * FROM attachments WHERE task_id = ?", [req.params.id]);
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// COMMENTS
app.get('/api/tasks/:id/comments', async (req, res) => {
  try {
    const comments = await query.all(`
      SELECT c.*, u.name as user_name, u.avatar_url as user_avatar
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.task_id = ?
      ORDER BY c.created_at ASC
    `, [req.params.id]);
    res.json(comments);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tasks/:id/comments', async (req, res) => {
  const { id } = req.params;
  const { user_id, content, rca_id } = req.body;
  if (!content) return res.status(400).json({ error: "Comment text is required." });

  try {
    const now = getNowISO();
    const result = await query.run(
      "INSERT INTO comments (task_id, rca_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)",
      [rca_id ? null : id, rca_id || null, user_id, content, now]
    );

    const task = rca_id 
      ? await query.get("SELECT title, project_id FROM rcas WHERE id = ?", [rca_id])
      : await query.get("SELECT title, project_id FROM tasks WHERE id = ?", [id]);

    const taskTitle = task ? task.title : 'Investigation';
    const projId = task ? task.project_id : 1;

    // Handle @Mentions and trigger alerts
    await handleMentions(projId, content, taskTitle, id || rca_id);

    const newComment = await query.get(`
      SELECT c.*, u.name as user_name, u.avatar_url as user_avatar
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.id = ?
    `, [result.id]);

    res.status(201).json(newComment);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 3. RCA (ROOT CAUSE ANALYSIS) & REVIEW WORKFLOW
// ==========================================

app.get('/api/projects/:id/rcas', async (req, res) => {
  try {
    const rcas = await query.all(`
      SELECT r.*, t.title as task_title, u.name as creator_name
      FROM rcas r
      JOIN tasks t ON r.task_id = t.id
      JOIN users u ON r.creator_id = u.id
      WHERE r.project_id = ?
    `, [req.params.id]);
    res.json(rcas);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects/:id/rcas', async (req, res) => {
  const { id } = req.params;
  const { task_id, title, severity, creator_id, assigned_reviewers, sections } = req.body;
  if (!task_id || !title || !severity) {
    return res.status(400).json({ error: "Task ID, title, and severity are required" });
  }

  try {
    const now = getNowISO();
    const result = await query.run(
      `INSERT INTO rcas (task_id, project_id, title, severity, status, creator_id, assigned_reviewers, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?)`,
      [task_id, id, title, severity, creator_id || 1, assigned_reviewers || '', now, now]
    );

    const rcaId = result.id;

    // Create sections
    const sectionTypes = ['timeline', 'contributing_factors', 'corrective_actions', 'preventive_measures'];
    for (const st of sectionTypes) {
      await query.run(
        "INSERT INTO rca_sections (rca_id, section_type, content) VALUES (?, ?, ?)",
        [rcaId, st, sections?.[st] || '']
      );
    }

    // Notify project members (Alert event pipeline)
    const members = await query.all("SELECT user_id FROM project_members WHERE project_id = ?", [id]);
    for (const m of members) {
      if (m.user_id !== creator_id) {
        await triggerNotification(
          m.user_id,
          'New RCA Submitted',
          `An RCA was created for "${title}"`,
          'rca_submission',
          `/projects/${id}?rca=${rcaId}`
        );
      }
    }

    // Log Activity
    await logActivity(id, creator_id || 1, 'rca', rcaId, 'submit_rca', `Submitted RCA "${title}"`);

    res.status(201).json({ id: rcaId });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: "An RCA is already linked to this task." });
    }
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/rcas/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const rca = await query.get(`
      SELECT r.*, t.title as task_title, u.name as creator_name
      FROM rcas r
      JOIN tasks t ON r.task_id = t.id
      JOIN users u ON r.creator_id = u.id
      WHERE r.id = ?
    `, [id]);
    if (!rca) return res.status(404).json({ error: "RCA not found" });

    // Fetch Sections
    const sectionRows = await query.all("SELECT section_type, content FROM rca_sections WHERE rca_id = ?", [id]);
    rca.sections = {};
    for (const row of sectionRows) {
      rca.sections[row.section_type] = row.content;
    }

    // Fetch Reviews
    rca.reviews = await query.all(`
      SELECT r.*, u.name as reviewer_name, u.avatar_url as reviewer_avatar
      FROM reviews r
      JOIN users u ON r.reviewer_id = u.id
      WHERE r.rca_id = ?
    `, [id]);

    // Fetch Comments on RCA
    rca.comments = await query.all(`
      SELECT c.*, u.name as user_name, u.avatar_url as user_avatar
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.rca_id = ?
      ORDER BY c.created_at ASC
    `, [id]);

    // Fetch Attachments
    rca.attachments = await query.all("SELECT * FROM attachments WHERE rca_id = ?", [id]);

    res.json(rca);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/rcas/:id', async (req, res) => {
  const { id } = req.params;
  const { title, severity, status, sections, assigned_reviewers, editor_id } = req.body;

  try {
    const oldRca = await query.get("SELECT * FROM rcas WHERE id = ?", [id]);
    if (!oldRca) return res.status(404).json({ error: "RCA not found" });

    // Enforce Rule: An investigation cannot close (resolved) until all assigned reviewers have decided and all approved
    if (status === 'resolved' && oldRca.status !== 'resolved') {
      const reviewersStr = assigned_reviewers !== undefined ? assigned_reviewers : oldRca.assigned_reviewers;
      const reviewerIds = reviewersStr ? reviewersStr.split(',').map(rid => parseInt(rid.trim())) : [];

      if (reviewerIds.length === 0) {
        return res.status(400).json({
          error: "Cannot resolve RCA: No reviewers have been assigned. At least one reviewer must approve before closing."
        });
      }

      // Check current reviews
      const reviews = await query.all("SELECT reviewer_id, decision FROM reviews WHERE rca_id = ?", [id]);
      const reviewerDecisionMap = new Map(reviews.map(r => [r.reviewer_id, r.decision]));

      const pendingReviewers = [];
      const rejectedReviewers = [];

      for (const rid of reviewerIds) {
        const decision = reviewerDecisionMap.get(rid);
        if (!decision) {
          pendingReviewers.push(rid);
        } else if (decision === 'rejected') {
          rejectedReviewers.push(rid);
        }
      }

      if (pendingReviewers.length > 0 || rejectedReviewers.length > 0) {
        const fetchNames = async (ids) => {
          if (ids.length === 0) return '';
          const users = await query.all(`SELECT name FROM users WHERE id IN (${ids.join(',')})`);
          return users.map(u => u.name).join(', ');
        };

        let errMsg = "Cannot resolve RCA: ";
        if (pendingReviewers.length > 0) {
          const names = await fetchNames(pendingReviewers);
          errMsg += `Awaiting decisions from: ${names}. `;
        }
        if (rejectedReviewers.length > 0) {
          const names = await fetchNames(rejectedReviewers);
          errMsg += `Rejected by: ${names}. Mandatory comment must be reviewed.`;
        }
        return res.status(400).json({ error: errMsg });
      }
    }

    const now = getNowISO();
    await query.run(
      `UPDATE rcas
       SET title = ?, severity = ?, status = ?, assigned_reviewers = ?, updated_at = ?
       WHERE id = ?`,
      [
        title || oldRca.title,
        severity || oldRca.severity,
        status || oldRca.status,
        assigned_reviewers !== undefined ? assigned_reviewers : oldRca.assigned_reviewers,
        now,
        id
      ]
    );

    // Update sections if provided
    if (sections) {
      for (const [st, content] of Object.entries(sections)) {
        await query.run(
          "UPDATE rca_sections SET content = ? WHERE rca_id = ? AND section_type = ?",
          [content, id, st]
        );
      }
    }

    if (editor_id) {
      await logActivity(oldRca.project_id, editor_id, 'rca', id, 'update_rca', `Updated RCA "${title || oldRca.title}"`);
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/rcas/:id/reviews', async (req, res) => {
  const { id } = req.params; // rca_id
  const { reviewer_id, decision, comment } = req.body; // decision: 'approved' | 'rejected'

  if (!reviewer_id || !decision || !comment) {
    return res.status(400).json({ error: "Reviewer ID, decision (approved/rejected), and a comment are mandatory." });
  }

  try {
    const rca = await query.get("SELECT project_id, title, creator_id FROM rcas WHERE id = ?", [id]);
    if (!rca) return res.status(404).json({ error: "RCA not found" });

    // Check if reviewer has already reviewed. If so, overwrite (update) it
    const existingReview = await query.get("SELECT id FROM reviews WHERE rca_id = ? AND reviewer_id = ?", [id, reviewer_id]);
    const now = getNowISO();

    if (existingReview) {
      await query.run(
        "UPDATE reviews SET decision = ?, comment = ?, created_at = ? WHERE id = ?",
        [decision, comment, now, existingReview.id]
      );
    } else {
      await query.run(
        "INSERT INTO reviews (rca_id, reviewer_id, decision, comment, created_at) VALUES (?, ?, ?, ?, ?)",
        [id, reviewer_id, decision, comment, now]
      );
    }

    // Trigger Notification for the RCA author
    const reviewerName = (await query.get("SELECT name FROM users WHERE id = ?", [reviewer_id]))?.name || 'A team member';
    await triggerNotification(
      rca.creator_id,
      `RCA Review Added`,
      `Reviewer ${reviewerName} decided: "${decision.toUpperCase()}" with comment: "${comment}"`,
      'review_decision',
      `/projects/${rca.project_id}?rca=${id}`
    );

    // Log Activity
    await logActivity(rca.project_id, reviewer_id, 'review', id, 'submit_review', `Decided ${decision} on RCA: "${rca.title}"`);

    res.status(201).json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 4. NOTIFICATIONS & EMAIL SIMULATION
// ==========================================
app.get('/api/notifications', async (req, res) => {
  const { user_id } = req.query;
  if (!user_id) return res.status(400).json({ error: "User ID is required" });
  try {
    const alerts = await query.all(
      "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
      [user_id]
    );
    res.json(alerts);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/notifications/:id/read', async (req, res) => {
  try {
    await query.run("UPDATE notifications SET is_read = 1 WHERE id = ?", [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Retrieve simulated emails
app.get('/api/emails', async (req, res) => {
  try {
    // Queries all notifications where mock email status exists
    const emails = await query.all(`
      SELECT n.*, u.email as user_email, u.name as user_name
      FROM notifications n
      JOIN users u ON n.user_id = u.id
      ORDER BY n.created_at DESC
    `);
    res.json(emails);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 5. DASHBOARD & ANALYTICS
// ==========================================
app.get('/api/projects/:id/dashboard', async (req, res) => {
  const { id } = req.params;
  try {
    // 1. Completion rate
    const tasksCount = await query.get("SELECT COUNT(*) as total, SUM(case when status='done' then 1 else 0 end) as done FROM tasks WHERE project_id = ?", [id]);
    const total = tasksCount.total || 0;
    const done = tasksCount.done || 0;
    const completionRate = total > 0 ? Math.round((done / total) * 100) : 0;

    // 2. Workload per assignee (active tasks count)
    const workload = await query.all(`
      SELECT u.id as assignee_id, u.name as assignee_name, u.avatar_url,
             SUM(case when t.status != 'done' then 1 else 0 end) as active_count,
             SUM(case when t.status = 'done' then 1 else 0 end) as completed_count
      FROM project_members pm
      JOIN users u ON pm.user_id = u.id
      LEFT JOIN tasks t ON t.assignee_id = u.id AND t.project_id = pm.project_id
      WHERE pm.project_id = ?
      GROUP BY u.id
    `, [id]);

    // 3. Velocity Trend (last 7 days completed tasks)
    // We will group by completion date (approximated from activity logs or updated_at for done tasks)
    const velocity = await query.all(`
      SELECT date(updated_at) as day, COUNT(*) as completed_count
      FROM tasks
      WHERE project_id = ? AND status = 'done' AND updated_at IS NOT NULL
      GROUP BY day
      ORDER BY day DESC
      LIMIT 7
    `, [id]);

    // 4. RCA metrics
    const rcas = await query.get(`
      SELECT COUNT(*) as total,
             SUM(case when status='resolved' then 1 else 0 end) as resolved,
             SUM(case when status='under_review' then 1 else 0 end) as review,
             SUM(case when status='draft' then 1 else 0 end) as draft
      FROM rcas
      WHERE project_id = ?
    `, [id]);

    // Severity distribution
    const rcaSeverity = await query.all(`
      SELECT severity, COUNT(*) as count
      FROM rcas
      WHERE project_id = ?
      GROUP BY severity
    `, [id]);

    // 5. Warnings count for project health
    const dateConflicts = await getTaskDateConflicts(id);
    const overloadWarnings = [];
    for (const w of workload) {
      if (w.active_count >= 3) {
        overloadWarnings.push({ assignee: w.assignee_name, count: w.active_count });
      }
    }

    const health = {
      warningsCount: dateConflicts.length + overloadWarnings.length,
      conflictWarnings: dateConflicts,
      overloadWarnings,
      score: Math.max(10, 100 - (dateConflicts.length * 15) - (overloadWarnings.length * 10))
    };

    res.json({
      completionRate,
      totalTasks: total,
      doneTasks: done,
      workload,
      velocity: velocity.reverse(),
      rca: {
        total: rcas.total || 0,
        resolved: rcas.resolved || 0,
        under_review: rcas.review || 0,
        draft: rcas.draft || 0,
        severityDistribution: rcaSeverity
      },
      health
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 6. CSV EXPORT Scoped to filter state
// ==========================================
app.get('/api/projects/:id/export', async (req, res) => {
  const { id } = req.params;
  const { status, priority, assignee_id, search } = req.query;

  try {
    let sql = `
      SELECT t.id, t.title, t.description, t.status, t.priority,
             t.due_date, t.created_at, u.name as assignee_name
      FROM tasks t
      LEFT JOIN users u ON t.assignee_id = u.id
      WHERE t.project_id = ?
    `;
    const params = [id];

    if (status) {
      sql += " AND t.status = ?";
      params.push(status);
    }
    if (priority) {
      sql += " AND t.priority = ?";
      params.push(priority);
    }
    if (assignee_id) {
      sql += " AND t.assignee_id = ?";
      params.push(assignee_id);
    }
    if (search) {
      sql += " AND (t.title LIKE ? OR t.description LIKE ?)";
      params.push(`%${search}%`, `%${search}%`);
    }

    const tasks = await query.all(sql, params);

    // Build CSV Content
    let csv = "Task ID,Title,Description,Status,Priority,Due Date,Assignee,Created At\n";
    for (const t of tasks) {
      const escapedDesc = (t.description || '').replace(/"/g, '""');
      const escapedTitle = (t.title || '').replace(/"/g, '""');
      csv += `${t.id},"${escapedTitle}","${escapedDesc}",${t.status},${t.priority},${t.due_date || ''},"${t.assignee_name || ''}",${t.created_at}\n`;
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=teamflow_project_${id}_tasks.csv`);
    res.status(200).send(csv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// START SERVER
app.listen(PORT, async () => {
  try {
    await initDb();
    console.log(`Backend server listening at http://localhost:${PORT}`);
  } catch (err) {
    console.error('Failed to initialize database:', err);
  }
});
