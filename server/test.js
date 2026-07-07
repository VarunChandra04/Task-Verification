import assert from 'assert';
import { initDb, query } from './db.js';

// Simple Test Runner
async function runTests() {
  console.log('--- STARTING AUTOMATED TEAMFLOW RULES VERIFICATION ---');
  
  try {
    // 1. Initialize DB Schema
    await initDb();
    console.log('✓ Database Schema successfully initialized.');

    // Clear database state for clean test run
    await query.run("DELETE FROM task_relations");
    await query.run("DELETE FROM tasks");
    await query.run("DELETE FROM rcas");
    await query.run("DELETE FROM reviews");
    await query.run("DELETE FROM notifications");

    // Seed dummy users if not present
    const userCount = await query.get("SELECT COUNT(*) as count FROM users");
    if (userCount.count === 0) {
      await query.run("INSERT INTO users (name, email, role) VALUES ('Test User', 'test@8thelement.ai', 'Developer')");
    }
    await query.run("INSERT OR IGNORE INTO users (id, name, email, role) VALUES (999, 'External Lead', 'lead@8thelement.ai', 'Lead')");
    const testUser = await query.get("SELECT id FROM users LIMIT 1");
    const userId = testUser.id;

    // 2. Create tasks
    const now = new Date().toISOString();
    const t1 = await query.run(
      "INSERT INTO tasks (project_id, title, status, created_at, updated_at) VALUES (1, 'Task A (Blocker)', 'todo', ?, ?)",
      [now, now]
    );
    const t2 = await query.run(
      "INSERT INTO tasks (project_id, title, status, created_at, updated_at) VALUES (1, 'Task B (Blocked)', 'todo', ?, ?)",
      [now, now]
    );
    console.log(`✓ Tasks created. Task A: #${t1.id}, Task B: #${t2.id}`);

    // Create dependency: Task B is blocked by Task A
    await query.run(
      "INSERT INTO task_relations (task_id, blocked_by_id) VALUES (?, ?)",
      [t2.id, t1.id]
    );
    console.log(`✓ Dependency added: Task B (#${t2.id}) is blocked by Task A (#${t1.id})`);

    // 3. Test Task Progression Rule: Cannot set blocked task to Done if blocker is not Done
    // We will simulate the checks that the put route does:
    const unfinishedBlockers = await query.all(`
      SELECT t.id, t.title, t.status
      FROM task_relations tr
      JOIN tasks t ON tr.blocked_by_id = t.id
      WHERE tr.task_id = ? AND t.status != 'done'
    `, [t2.id]);

    assert.strictEqual(unfinishedBlockers.length, 1, 'Should find 1 unfinished blocker for Task B');
    assert.strictEqual(unfinishedBlockers[0].id, t1.id, 'The blocker should be Task A');
    console.log('✓ Business Rule verified: Task B is blocked from progression because Task A is "todo".');

    // Resolve blocker Task A
    await query.run("UPDATE tasks SET status = 'done' WHERE id = ?", [t1.id]);
    
    // Check again
    const unfinishedBlockersAfter = await query.all(`
      SELECT t.id, t.title, t.status
      FROM task_relations tr
      JOIN tasks t ON tr.blocked_by_id = t.id
      WHERE tr.task_id = ? AND t.status != 'done'
    `, [t2.id]);
    
    assert.strictEqual(unfinishedBlockersAfter.length, 0, 'Should find 0 unfinished blockers now');
    console.log('✓ Business Rule verified: Task B can now be resolved since Task A is completed.');

    // 4. Test Circular Dependency Rule
    // Reset dependency: B is blocked by A. Let's check if adding A blocks B is circular (A is blocked by B)
    // DFS Check helper simulation
    async function isCircular(taskId, blockedById) {
      if (taskId === blockedById) return true;
      const visited = new Set();
      const queue = [blockedById];
      while (queue.length > 0) {
        const current = queue.shift();
        if (current === taskId) return true;
        if (!visited.has(current)) {
          visited.add(current);
          const blockers = await query.all("SELECT blocked_by_id FROM task_relations WHERE task_id = ?", [current]);
          for (const b of blockers) queue.push(b.blocked_by_id);
        }
      }
      return false;
    }

    // Currently: t2 blocks on t1. 
    // If we try to make t1 block on t2: (taskId = t1.id, blockedById = t2.id)
    const circularDetected = await isCircular(t1.id, t2.id);
    assert.strictEqual(circularDetected, true, 'Circular dependency should be flagged');
    console.log('✓ Circular Dependency prevention verified: Infinite loops correctly detected.');

    // 5. Test Notification Suppress Pipeline
    // Helper simulation for duplicates (suppress if same hash in last 5 seconds)
    async function triggerTestNotification(title, message) {
      const now = new Date();
      const hash = `${userId}:${title}:${message}`;
      const fiveSecsAgo = new Date(now.getTime() - 5000).toISOString();
      
      const duplicate = await query.get(
        "SELECT id FROM notifications WHERE hash = ? AND created_at >= ?",
        [hash, fiveSecsAgo]
      );
      if (duplicate) {
        return { success: false, reason: 'suppressed' };
      }
      await query.run(
        `INSERT INTO notifications (user_id, title, message, type, link, is_read, hash, created_at)
         VALUES (?, ?, ?, 'task_assignment', '/test', 0, ?, ?)`,
        [userId, title, message, hash, now.toISOString()]
      );
      return { success: true };
    }

    // Trigger first alert
    const r1 = await triggerTestNotification('Server saturating', 'Memory bounds exceeded');
    assert.strictEqual(r1.success, true, 'First alert should succeed');

    // Trigger immediate duplicate alert
    const r2 = await triggerTestNotification('Server saturating', 'Memory bounds exceeded');
    assert.strictEqual(r2.success, false, 'Second alert should be suppressed');
    assert.strictEqual(r2.reason, 'suppressed', 'Suppression flag should be set');
    console.log('✓ Notification Duplicate Suppression verified: Alerts throttled correctly.');

    // 6. Test RCA Review Sign-Off Rules
    // Create RCA
    const rca = await query.run(
      "INSERT INTO rcas (task_id, project_id, title, severity, status, creator_id, assigned_reviewers, created_at, updated_at) VALUES (?, 1, 'API Outage RCA', 'high', 'under_review', ?, ?, ?, ?)",
      [t1.id, userId, `${userId},999`, now, now] // Assigned Reviewers: userId and 999 (mock external lead)
    );
    console.log(`✓ RCA created: #${rca.id} with assigned reviewers: ${userId}, 999`);

    // Review validation helper
    async function checkRcaClosable(rcaId, assignedReviewersStr) {
      const reviewerIds = assignedReviewersStr.split(',').map(id => parseInt(id.trim()));
      const reviews = await query.all("SELECT reviewer_id, decision FROM reviews WHERE rca_id = ?", [rcaId]);
      const reviewerDecisionMap = new Map(reviews.map(r => [r.reviewer_id, r.decision]));

      const pending = [];
      const rejected = [];
      for (const rid of reviewerIds) {
        const decision = reviewerDecisionMap.get(rid);
        if (!decision) pending.push(rid);
        else if (decision === 'rejected') rejected.push(rid);
      }
      return { closable: pending.length === 0 && rejected.length === 0, pending, rejected };
    }

    // Initial check: should fail due to pending reviews from both
    const check1 = await checkRcaClosable(rca.id, `${userId},999`);
    assert.strictEqual(check1.closable, false, 'RCA should not be closable initially');
    assert.strictEqual(check1.pending.length, 2, 'Should await decisions from both reviewers');
    console.log('✓ RCA Closure Rule verified: Closed states blocked when reviews are pending.');

    // Add 1 Approved review
    await query.run(
      "INSERT INTO reviews (rca_id, reviewer_id, decision, comment, created_at) VALUES (?, ?, 'approved', 'Looks good', ?)",
      [rca.id, userId, now]
    );

    const check2 = await checkRcaClosable(rca.id, `${userId},999`);
    assert.strictEqual(check2.closable, false, 'RCA should not be closable with 1 pending reviewer');
    assert.strictEqual(check2.pending.includes(999), true, 'Reviewer 999 should be pending');

    // Add 1 Rejected review from 999
    await query.run(
      "INSERT INTO reviews (rca_id, reviewer_id, decision, comment, created_at) VALUES (?, ?, 'rejected', 'Missing preventative tasks', ?)",
      [rca.id, 999, now]
    );

    const check3 = await checkRcaClosable(rca.id, `${userId},999`);
    assert.strictEqual(check3.closable, false, 'RCA should not be closable with a rejection');
    assert.strictEqual(check3.rejected.includes(999), true, 'Reviewer 999 should have rejected');
    console.log('✓ RCA Closure Rule verified: Closed states blocked when any reviewer rejects.');

    // Overwrite Rejection with Approval
    await query.run(
      "UPDATE reviews SET decision = 'approved', comment = 'Preventative measures added' WHERE rca_id = ? AND reviewer_id = ?",
      [rca.id, 999]
    );

    const check4 = await checkRcaClosable(rca.id, `${userId},999`);
    assert.strictEqual(check4.closable, true, 'RCA should be closable now');
    console.log('✓ RCA Closure Rule verified: RCA closure allowed only when all assigned reviewers approve.');

    console.log('\n======================================================');
    console.log('🎉 ALL AUTOMATED TESTS COMPLETED SUCCESSFULLY! 🎉');
    console.log('======================================================');

  } catch (err) {
    console.error('❌ TEST RUN ENCOUNTERED AN ERROR:', err);
    process.exit(1);
  }
}

runTests();
