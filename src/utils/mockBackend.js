// Client-side LocalStorage database simulation for production/static deploys
// Allows the site to run 100% interactively on Vercel/Netlify/GitHub Pages.

const SEED_USERS = [
  { id: 1, name: 'Alice Vance', email: 'alice@8thelement.ai', role: 'Engineering Lead', avatar_url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150', theme_preference: 'dark', email_opt_out: 0 },
  { id: 2, name: 'Bob Miller', email: 'bob@8thelement.ai', role: 'Senior Backend Developer', avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150', theme_preference: 'light', email_opt_out: 0 },
  { id: 3, name: 'Charlie Smith', email: 'charlie@8thelement.ai', role: 'Frontend Developer', avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150', theme_preference: 'light', email_opt_out: 0 },
  { id: 4, name: 'Diana Prince', email: 'diana@8thelement.ai', role: 'QA Engineer', avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150', theme_preference: 'dark', email_opt_out: 1 }
];

const SEED_PROJECTS = [
  { id: 1, name: 'Apollo Platform', description: 'Core product migration to serverless runtime and microservices.', theme_color: 'hsl(262, 80%, 50%)', view_preference: 'kanban' },
  { id: 2, name: 'Zephyr Analytics', description: 'Client activity tracking and business intelligence dashboard.', theme_color: 'hsl(142, 70%, 45%)', view_preference: 'list' }
];

function initLocalStorageDB() {
  if (localStorage.getItem('tf_seeded')) return;

  const now = new Date().toISOString();
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const twoDaysFromNow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const tasks = [
    { id: 1, project_id: 1, title: 'Establish Database Connection Pool limits', description: 'Configure max connections to prevent saturation during surges.', status: 'done', priority: 'critical', assignee_id: 2, due_date: yesterday, parent_task_id: null, created_at: now, updated_at: now },
    { id: 2, project_id: 1, title: 'Implement Retry Backoff policy', description: 'Add jittered exponential backoff to HTTP client retries.', status: 'review', priority: 'high', assignee_id: 2, due_date: twoDaysFromNow, parent_task_id: null, created_at: now, updated_at: now },
    { id: 3, project_id: 1, title: 'Draft Post-Mortem Report', description: 'RCA investigation on connection timeouts occurred during last release.', status: 'in_progress', priority: 'critical', assignee_id: 1, due_date: twoDaysFromNow, parent_task_id: null, created_at: now, updated_at: now },
    { id: 4, project_id: 1, title: 'Write integration test suites', description: 'Verify connection limit bounds under artificial load tests.', status: 'todo', priority: 'medium', assignee_id: 4, due_date: twoDaysFromNow, parent_task_id: null, created_at: now, updated_at: now },
    { id: 5, project_id: 1, title: 'Add drag-and-drop to Kanban Board', description: 'Allow teams to drag tasks between statuses.', status: 'backlog', priority: 'medium', assignee_id: 3, due_date: null, parent_task_id: null, created_at: now, updated_at: now }
  ];

  const relations = [
    { id: 1, task_id: 2, blocked_by_id: 1 },
    { id: 2, task_id: 4, blocked_by_id: 2 }
  ];

  const rcas = [
    { id: 1, task_id: 3, project_id: 1, title: 'Apollo Connection Pool Exhaustion Outage', severity: 'critical', status: 'under_review', creator_id: 1, assigned_reviewers: '2,4', created_at: now, updated_at: now }
  ];

  const rca_sections = [
    { id: 1, rca_id: 1, section_type: 'timeline', content: '10:00 AM: DB latency spiked past 15 seconds.\n10:05 AM: Server memory exceeded limits; health checks failed.' },
    { id: 2, rca_id: 1, section_type: 'contributing_factors', content: '- Downstream services launched rapid-fire retries without backoffs.' },
    { id: 3, rca_id: 1, section_type: 'corrective_actions', content: '- Restructured main API configurations to set pool limit at 50 connections.' },
    { id: 4, rca_id: 1, section_type: 'preventive_measures', content: '- Build health checks to monitor DB thread usage.' }
  ];

  const reviews = [
    { id: 1, rca_id: 1, reviewer_id: 2, decision: 'approved', comment: 'I reviewed the database pool size change; 50 is conservative enough.', created_at: now }
  ];

  const comments = [
    { id: 1, task_id: 3, rca_id: null, user_id: 2, content: 'Hey @Alice Vance, I added the database saturation timeline to the RCA sections.', created_at: now }
  ];

  const notifications = [
    { id: 1, user_id: 1, title: 'New Comment Mentions You', message: 'Bob Miller mentioned you in Apollo Platform: Draft Post-Mortem Report', type: 'task_assignment', link: '/projects/1?task=3', is_read: 0, is_email: 1, email_status: 'sent', hash: 'seed_hash_1', created_at: now }
  ];

  localStorage.setItem('tf_users', JSON.stringify(SEED_USERS));
  localStorage.setItem('tf_projects', JSON.stringify(SEED_PROJECTS));
  localStorage.setItem('tf_tasks', JSON.stringify(tasks));
  localStorage.setItem('tf_relations', JSON.stringify(relations));
  localStorage.setItem('tf_rcas', JSON.stringify(rcas));
  localStorage.setItem('tf_rca_sections', JSON.stringify(rca_sections));
  localStorage.setItem('tf_reviews', JSON.stringify(reviews));
  localStorage.setItem('tf_comments', JSON.stringify(comments));
  localStorage.setItem('tf_notifications', JSON.stringify(notifications));
  localStorage.setItem('tf_seeded', '1');
}

export function startMockBackend() {
  // Only run if not on localhost
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    return;
  }

  console.log('--- STARTING CLIENT-SIDE DATABASE SIMULATION ---');
  initLocalStorageDB();

  const originalFetch = window.fetch;

  window.fetch = async function (url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const body = options.body ? JSON.parse(options.body) : null;
    const urlObj = new URL(url, window.location.href);
    const path = urlObj.pathname;

    // Helper functions to read/write from local storage
    const getTable = (name) => JSON.parse(localStorage.getItem(`tf_${name}`) || '[]');
    const saveTable = (name, data) => localStorage.setItem(`tf_${name}`, JSON.stringify(data));

    // Response Helper
    const makeRes = (data, status = 200) => {
      return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' }
      });
    };

    // 1. GET /api/users
    if (path === '/api/users' && method === 'GET') {
      return makeRes(getTable('users'));
    }

    // 2. PUT /api/users/:id/settings
    if (path.startsWith('/api/users/') && path.endsWith('/settings') && method === 'PUT') {
      const parts = path.split('/');
      const userId = parseInt(parts[3]);
      const users = getTable('users');
      const idx = users.findIndex(u => u.id === userId);
      if (idx !== -1) {
        users[idx].theme_preference = body.theme_preference;
        users[idx].email_opt_out = body.email_opt_out ? 1 : 0;
        saveTable('users', users);
        return makeRes(users[idx]);
      }
    }

    // 3. GET /api/projects
    if (path === '/api/projects' && method === 'GET') {
      return makeRes(getTable('projects'));
    }

    // 4. PUT /api/projects/:id/view
    if (path.startsWith('/api/projects/') && path.endsWith('/view') && method === 'PUT') {
      const parts = path.split('/');
      const projId = parseInt(parts[3]);
      const projs = getTable('projects');
      const idx = projs.findIndex(p => p.id === projId);
      if (idx !== -1) {
        projs[idx].view_preference = body.view_preference;
        saveTable('projects', projs);
      }
      return makeRes({ success: true });
    }

    // 5. GET /api/projects/:id/members
    if (path.startsWith('/api/projects/') && path.endsWith('/members') && method === 'GET') {
      return makeRes(getTable('users')); // Simplicity: everyone is a member
    }

    // 6. GET /api/projects/:id/tasks
    if (path.startsWith('/api/projects/') && path.endsWith('/tasks') && method === 'GET') {
      const parts = path.split('/');
      const projId = parseInt(parts[3]);
      const tasks = getTable('tasks').filter(t => t.project_id === projId);
      const users = getTable('users');
      const relations = getTable('relations');

      const userMap = new Map(users.map(u => [u.id, u]));

      // Map relation dependencies
      for (const t of tasks) {
        const assignee = userMap.get(t.assignee_id);
        t.assignee_name = assignee ? assignee.name : null;
        t.assignee_avatar = assignee ? assignee.avatar_url : null;
        
        const blockers = relations.filter(r => r.task_id === t.id);
        t.blockers_count = blockers.length;

        t.blocked_by = blockers.map(r => {
          const bTask = getTable('tasks').find(x => x.id === r.blocked_by_id);
          return bTask ? { id: bTask.id, title: bTask.title, status: bTask.status } : null;
        }).filter(Boolean);

        t.blocking = relations.filter(r => r.blocked_by_id === t.id).map(r => {
          const bTask = getTable('tasks').find(x => x.id === r.task_id);
          return bTask ? { id: bTask.id, title: bTask.title, status: bTask.status } : null;
        }).filter(Boolean);
      }

      // Calculate simple date conflicts
      const conflicts = [];
      for (const r of relations) {
        const t1 = getTable('tasks').find(x => x.id === r.task_id);
        const t2 = getTable('tasks').find(x => x.id === r.blocked_by_id);
        if (t1 && t2 && t1.project_id === projId && t1.due_date && t2.due_date) {
          if (t2.due_date > t1.due_date) {
            conflicts.push({
              task_id: t1.id,
              blocked_by_id: t2.id,
              message: `Scheduling conflict: "${t1.title}" (due ${t1.due_date}) is blocked by "${t2.title}" which is due later (${t2.due_date}).`
            });
          }
        }
      }

      return makeRes({ tasks, dateConflicts: conflicts });
    }

    // 7. POST /api/projects/:id/tasks
    if (path.startsWith('/api/projects/') && path.endsWith('/tasks') && method === 'POST') {
      const parts = path.split('/');
      const projId = parseInt(parts[3]);
      const tasks = getTable('tasks');

      const nextId = tasks.reduce((max, t) => Math.max(max, t.id), 0) + 1;
      const now = new Date().toISOString();

      const newTask = {
        id: nextId,
        project_id: projId,
        title: body.title,
        description: body.description || '',
        status: body.status || 'todo',
        priority: body.priority || 'medium',
        assignee_id: body.assignee_id || null,
        due_date: body.due_date || null,
        parent_task_id: body.parent_task_id || null,
        created_at: now,
        updated_at: now
      };

      tasks.push(newTask);
      saveTable('tasks', tasks);

      return makeRes({ id: nextId, capacityWarning: null, dateConflicts: [] }, 201);
    }

    // 8. PUT /api/tasks/:id
    if (path.startsWith('/api/tasks/') && method === 'PUT') {
      const parts = path.split('/');
      const taskId = parseInt(parts[3]);
      const tasks = getTable('tasks');
      const idx = tasks.findIndex(t => t.id === taskId);

      if (idx !== -1) {
        const oldTask = tasks[idx];
        const relations = getTable('relations');

        // Rule Validation: Cannot complete task B if blocked by unfinished dependencies
        if (body.status === 'done' && oldTask.status !== 'done') {
          const blockers = relations.filter(r => r.task_id === taskId);
          const unfinished = blockers.map(r => tasks.find(x => x.id === r.blocked_by_id)).filter(t => t && t.status !== 'done');
          if (unfinished.length > 0) {
            const titles = unfinished.map(u => `"${u.title}"`).join(', ');
            return makeRes({
              error: `Cannot complete task. It is blocked by unfinished dependencies: ${titles}`
            }, 400);
          }
        }

        tasks[idx] = {
          ...oldTask,
          title: body.title,
          description: body.description,
          status: body.status,
          priority: body.priority,
          assignee_id: body.assignee_id,
          due_date: body.due_date,
          updated_at: new Date().toISOString()
        };

        saveTable('tasks', tasks);
        return makeRes({ success: true, capacityWarning: null, dateConflicts: [] });
      }
    }

    // 9. DELETE /api/tasks/:id
    if (path.startsWith('/api/tasks/') && method === 'DELETE') {
      const parts = path.split('/');
      const taskId = parseInt(parts[3]);
      const tasks = getTable('tasks').filter(t => t.id !== taskId);
      const relations = getTable('relations').filter(r => r.task_id !== taskId && r.blocked_by_id !== taskId);
      saveTable('tasks', tasks);
      saveTable('relations', relations);
      return makeRes({ success: true });
    }

    // 10. POST /api/tasks/:id/dependencies
    if (path.startsWith('/api/tasks/') && path.endsWith('/dependencies') && method === 'POST') {
      const parts = path.split('/');
      const taskId = parseInt(parts[3]);
      const { blocked_by_id } = body;

      if (taskId === blocked_by_id) {
        return makeRes({ error: "A task cannot depend on itself." }, 400);
      }

      // Check circular dependency (BFS)
      const visited = new Set();
      const queue = [blocked_by_id];
      let circular = false;
      const relations = getTable('relations');

      while (queue.length > 0) {
        const current = queue.shift();
        if (current === taskId) {
          circular = true;
          break;
        }
        if (!visited.has(current)) {
          visited.add(current);
          const blockers = relations.filter(r => r.task_id === current);
          for (const b of blockers) queue.push(b.blocked_by_id);
        }
      }

      if (circular) {
        return makeRes({ error: "Circular dependency detected. Linking these tasks would form an infinite dependency loop." }, 400);
      }

      const nextRelId = relations.reduce((max, r) => Math.max(max, r.id), 0) + 1;
      relations.push({ id: nextRelId, task_id: taskId, blocked_by_id });
      saveTable('relations', relations);

      return makeRes({ success: true, dateConflicts: [] });
    }

    // 11. DELETE /api/tasks/:id/dependencies/:blocked_by_id
    if (path.startsWith('/api/tasks/') && path.includes('/dependencies/') && method === 'DELETE') {
      const parts = path.split('/');
      const taskId = parseInt(parts[3]);
      const blockedById = parseInt(parts[5]);
      
      const relations = getTable('relations').filter(r => !(r.task_id === taskId && r.blocked_by_id === blockedById));
      saveTable('relations', relations);
      return makeRes({ success: true });
    }

    // 12. GET /api/tasks/:id/comments
    if (path.startsWith('/api/tasks/') && path.endsWith('/comments') && method === 'GET') {
      const parts = path.split('/');
      const taskId = parseInt(parts[3]);
      const comments = getTable('comments').filter(c => c.task_id === taskId);
      const users = getTable('users');
      const userMap = new Map(users.map(u => [u.id, u]));

      for (const c of comments) {
        const u = userMap.get(c.user_id);
        c.user_name = u ? u.name : 'Unknown';
        c.user_avatar = u ? u.avatar_url : null;
      }
      return makeRes(comments);
    }

    // 13. POST /api/tasks/:id/comments
    if (path.startsWith('/api/tasks/') && path.endsWith('/comments') && method === 'POST') {
      const parts = path.split('/');
      const taskId = parseInt(parts[3]);
      const comments = getTable('comments');

      const nextId = comments.reduce((max, c) => Math.max(max, c.id), 0) + 1;
      const newComment = {
        id: nextId,
        task_id: taskId,
        rca_id: body.rca_id || null,
        user_id: body.user_id,
        content: body.content,
        created_at: new Date().toISOString()
      };

      comments.push(newComment);
      saveTable('comments', comments);

      const user = getTable('users').find(u => u.id === body.user_id);
      newComment.user_name = user ? user.name : 'Unknown';
      newComment.user_avatar = user ? user.avatar_url : null;

      // Handle mentions triggers
      const mentionRegex = /@([a-zA-Z0-9\s]+?)(?=(?:@[a-zA-Z0-9\s]+)|[.,\/#!$%\^&\*;:{}=\-_`~()?]|$)/g;
      let match;
      while ((match = mentionRegex.exec(body.content)) !== null) {
        const name = match[1].trim();
        const mUser = getTable('users').find(u => u.name.toLowerCase() === name.toLowerCase());
        if (mUser) {
          const notifications = getTable('notifications');
          const nextNId = notifications.reduce((max, n) => Math.max(max, n.id), 0) + 1;
          
          notifications.push({
            id: nextNId,
            user_id: mUser.id,
            title: 'Mentioned in Task Comment',
            message: `You were mentioned in a comment.`,
            type: 'status_change',
            link: `/projects/1?task=${taskId}`,
            is_read: 0,
            is_email: mUser.email_opt_out === 0 ? 1 : 0,
            email_status: mUser.email_opt_out === 0 ? 'sent' : 'opted_out',
            hash: `mention:${nextNId}`,
            created_at: new Date().toISOString()
          });
          saveTable('notifications', notifications);
        }
      }

      return makeRes(newComment, 201);
    }

    // 14. GET /api/tasks/:id/attachments
    if (path.startsWith('/api/tasks/') && path.endsWith('/attachments') && method === 'GET') {
      return makeRes([]); // Simulating empty attachment list
    }

    // 15. POST /api/tasks/:id/attachments
    if (path.startsWith('/api/tasks/') && path.endsWith('/attachments') && method === 'POST') {
      return makeRes({ filename: 'MockAttachment.txt', file_path: '#', file_size: 1024 }, 201);
    }

    // 16. GET /api/projects/:id/rcas
    if (path.startsWith('/api/projects/') && path.endsWith('/rcas') && method === 'GET') {
      const parts = path.split('/');
      const projId = parseInt(parts[3]);
      const rcas = getTable('rcas').filter(r => r.project_id === projId);
      const tasks = getTable('tasks');
      const users = getTable('users');

      for (const r of rcas) {
        r.task_title = tasks.find(x => x.id === r.task_id)?.title || 'Task Outage';
        r.creator_name = users.find(x => x.id === r.creator_id)?.name || 'Lead';
      }
      return makeRes(rcas);
    }

    // 17. GET /api/rcas/:id
    if (path.startsWith('/api/rcas/') && method === 'GET') {
      const parts = path.split('/');
      const rcaId = parseInt(parts[3]);
      const rca = getTable('rcas').find(r => r.id === rcaId);

      if (rca) {
        const sections = getTable('rca_sections').filter(s => s.rca_id === rcaId);
        rca.sections = {};
        for (const s of sections) {
          rca.sections[s.section_type] = s.content;
        }

        rca.reviews = getTable('reviews').filter(rv => rv.rca_id === rcaId).map(rv => {
          const u = getTable('users').find(x => x.id === rv.reviewer_id);
          return {
            ...rv,
            reviewer_name: u ? u.name : 'Reviewer',
            reviewer_avatar: u ? u.avatar_url : null
          };
        });

        rca.comments = [];
        rca.attachments = [];
        return makeRes(rca);
      }
    }

    // 18. PUT /api/rcas/:id
    if (path.startsWith('/api/rcas/') && method === 'PUT') {
      const parts = path.split('/');
      const rcaId = parseInt(parts[3]);
      const rcas = getTable('rcas');
      const idx = rcas.findIndex(r => r.id === rcaId);

      if (idx !== -1) {
        const oldRca = rcas[idx];

        // Rules check on resolve
        if (body.status === 'resolved') {
          const reviewerIds = (body.assigned_reviewers || oldRca.assigned_reviewers || '').split(',').map(id => parseInt(id.trim())).filter(Boolean);
          if (reviewerIds.length === 0) {
            return makeRes({ error: "Cannot resolve RCA: No reviewers have been assigned." }, 400);
          }

          const reviews = getTable('reviews').filter(rv => rv.rca_id === rcaId);
          const reviewerDecisionMap = new Map(reviews.map(r => [r.reviewer_id, r.decision]));

          const pending = [];
          const rejected = [];

          for (const rid of reviewerIds) {
            const decision = reviewerDecisionMap.get(rid);
            if (!decision) pending.push(rid);
            else if (decision === 'rejected') rejected.push(rid);
          }

          if (pending.length > 0 || rejected.length > 0) {
            let errMsg = "Cannot resolve RCA: ";
            if (pending.length > 0) errMsg += `Awaiting reviews. `;
            if (rejected.length > 0) errMsg += `Rejected by reviewers.`;
            return makeRes({ error: errMsg }, 400);
          }
        }

        rcas[idx] = {
          ...oldRca,
          title: body.title,
          severity: body.severity,
          status: body.status,
          assigned_reviewers: body.assigned_reviewers,
          updated_at: new Date().toISOString()
        };
        saveTable('rcas', rcas);

        // Update sections
        if (body.sections) {
          const sections = getTable('rca_sections').filter(s => s.rca_id !== rcaId);
          for (const [st, content] of Object.entries(body.sections)) {
            sections.push({ rca_id: rcaId, section_type: st, content });
          }
          saveTable('rca_sections', sections);
        }

        return makeRes({ success: true });
      }
    }

    // 19. POST /api/rcas/:id/reviews
    if (path.startsWith('/api/rcas/') && path.endsWith('/reviews') && method === 'POST') {
      const parts = path.split('/');
      const rcaId = parseInt(parts[3]);
      const reviews = getTable('reviews');

      const nextId = reviews.reduce((max, r) => Math.max(max, r.id), 0) + 1;
      reviews.push({
        id: nextId,
        rca_id: rcaId,
        reviewer_id: body.reviewer_id,
        decision: body.decision,
        comment: body.comment,
        created_at: new Date().toISOString()
      });
      saveTable('reviews', reviews);

      return makeRes({ success: true }, 201);
    }

    // 20. GET /api/notifications
    if (path === '/api/notifications' && method === 'GET') {
      const userId = parseInt(urlObj.searchParams.get('user_id'));
      const notifs = getTable('notifications').filter(n => n.user_id === userId);
      return makeRes(notifs);
    }

    // 21. PUT /api/notifications/:id/read
    if (path.startsWith('/api/notifications/') && path.endsWith('/read') && method === 'PUT') {
      const parts = path.split('/');
      const nId = parseInt(parts[3]);
      const notifs = getTable('notifications');
      const idx = notifs.findIndex(n => n.id === nId);
      if (idx !== -1) {
        notifs[idx].is_read = 1;
        saveTable('notifications', notifs);
      }
      return makeRes({ success: true });
    }

    // 22. GET /api/emails
    if (path === '/api/emails' && method === 'GET') {
      const notifs = getTable('notifications');
      const users = getTable('users');
      const userMap = new Map(users.map(u => [u.id, u]));

      for (const n of notifs) {
        const u = userMap.get(n.user_id);
        n.user_name = u ? u.name : 'User';
        n.user_email = u ? u.email : '';
      }
      return makeRes(notifs);
    }

    // 23. GET /api/projects/:id/dashboard
    if (path.startsWith('/api/projects/') && path.endsWith('/dashboard') && method === 'GET') {
      const parts = path.split('/');
      const projId = parseInt(parts[3]);
      
      const allTasks = getTable('tasks').filter(t => t.project_id === projId);
      const total = allTasks.length;
      const done = allTasks.filter(t => t.status === 'done').length;
      const completionRate = total > 0 ? Math.round((done / total) * 100) : 0;

      const workload = getTable('users').map(u => {
        const active = allTasks.filter(t => t.assignee_id === u.id && t.status !== 'done').length;
        return {
          assignee_id: u.id,
          assignee_name: u.name,
          avatar_url: u.avatar_url,
          active_count: active
        };
      });

      const rcas = getTable('rcas').filter(r => r.project_id === projId);
      const resolved = rcas.filter(r => r.status === 'resolved').length;
      const review = rcas.filter(r => r.status === 'under_review').length;
      const draft = rcas.filter(r => r.status === 'draft').length;

      const severityDistribution = ['critical', 'high', 'medium', 'low'].map(s => ({
        severity: s,
        count: rcas.filter(r => r.severity === s).length
      }));

      const health = {
        warningsCount: 0,
        conflictWarnings: [],
        overloadWarnings: [],
        score: 100
      };

      return makeRes({
        completionRate,
        totalTasks: total,
        doneTasks: done,
        workload,
        velocity: [],
        rca: {
          total: rcas.length,
          resolved,
          under_review: review,
          draft,
          severityDistribution
        },
        health
      });
    }

    // Fallback to real fetch for static images or unhandled
    return originalFetch(url, options);
  };
}
