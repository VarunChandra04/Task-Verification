import React, { useEffect, useState } from 'react';
import { X, ShieldAlert, CheckCircle, AlertTriangle, UserCheck, MessageSquare } from 'lucide-react';

export default function RCADetailsDrawer({ 
  taskId, 
  members, 
  currentUser, 
  onClose,
  onRefreshTasks 
}) {
  const [rca, setRca] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Form State
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState('medium');
  const [status, setStatus] = useState('draft');
  const [assignedReviewers, setAssignedReviewers] = useState([]); // Array of IDs

  // Sections State
  const [timeline, setTimeline] = useState('');
  const [factors, setFactors] = useState('');
  const [corrective, setCorrective] = useState('');
  const [preventive, setPreventive] = useState('');

  // Review Submissions
  const [reviewDecision, setReviewDecision] = useState('approved');
  const [reviewComment, setReviewComment] = useState('');

  // Warnings
  const [closureError, setClosureError] = useState(null);

  const fetchRcaDetails = async () => {
    setLoading(true);
    setClosureError(null);
    try {
      // First, get RCAs for Project 1 to find the one linked to this taskId
      const listRes = await fetch(`/api/projects/1/rcas`);
      const listJson = await listRes.ok ? await listRes.json() : [];
      const existing = listJson.find(r => r.task_id === taskId);

      if (existing) {
        // Fetch details including sections and reviews
        const detRes = await fetch(`/api/rcas/${existing.id}`);
        if (!detRes.ok) throw new Error('Failed to load RCA details.');
        const details = await detRes.json();
        setRca(details);

        setTitle(details.title);
        setSeverity(details.severity);
        setStatus(details.status);
        setAssignedReviewers(
          details.assigned_reviewers 
            ? details.assigned_reviewers.split(',').map(id => parseInt(id.trim())) 
            : []
        );

        setTimeline(details.sections.timeline || '');
        setFactors(details.sections.contributing_factors || '');
        setCorrective(details.sections.corrective_actions || '');
        setPreventive(details.sections.preventive_measures || '');
      } else {
        // No RCA exists yet; set defaults to create one
        setRca({ isNew: true });
        setTitle(`Post-Mortem: Investigation on Task #${taskId}`);
        setSeverity('medium');
        setStatus('draft');
        setAssignedReviewers([2]); // Assign Bob by default
        setTimeline('');
        setFactors('');
        setCorrective('');
        setPreventive('');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (taskId) fetchRcaDetails();
  }, [taskId]);

  // Handle Reviewer Assignment Checkboxes
  const handleReviewerToggle = (userId) => {
    if (assignedReviewers.includes(userId)) {
      setAssignedReviewers(assignedReviewers.filter(id => id !== userId));
    } else {
      setAssignedReviewers([...assignedReviewers, userId]);
    }
  };

  // Submit Review decision
  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewComment.trim()) {
      alert("A review comment is mandatory to document your decision.");
      return;
    }

    try {
      const res = await fetch(`/api/rcas/${rca.id}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewer_id: currentUser.id,
          decision: reviewDecision,
          comment: reviewComment
        })
      });

      if (!res.ok) throw new Error('Failed to submit review.');
      setReviewComment('');
      fetchRcaDetails(); // Reload decisions list
      if (onRefreshTasks) onRefreshTasks();
    } catch (err) {
      alert(err.message);
    }
  };

  // Save RCA (Create or Update)
  const handleSaveRca = async () => {
    setClosureError(null);

    const rcaPayload = {
      task_id: taskId,
      title,
      severity,
      status,
      assigned_reviewers: assignedReviewers.join(','),
      editor_id: currentUser.id,
      creator_id: currentUser.id,
      sections: {
        timeline,
        contributing_factors: factors,
        corrective_actions: corrective,
        preventive_measures: preventive
      }
    };

    try {
      let res;
      if (rca.isNew) {
        res = await fetch(`/api/projects/1/rcas`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(rcaPayload)
        });
      } else {
        res = await fetch(`/api/rcas/${rca.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(rcaPayload)
        });
      }

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to save RCA investigation details.');
      }

      if (onRefreshTasks) onRefreshTasks();
      onClose();
    } catch (err) {
      setClosureError(err.message);
    }
  };

  if (loading) return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer-content" onClick={(e) => e.stopPropagation()} style={{ justifyContent: 'center', alignItems: 'center' }}>
        <p>Loading investigation timeline and sections...</p>
      </div>
    </div>
  );

  // Check if currentUser is an assigned reviewer
  const isAssignedReviewer = assignedReviewers.includes(currentUser.id);

  // Review status calculations
  const decisionsMap = {};
  if (rca.reviews) {
    rca.reviews.forEach(r => {
      decisionsMap[r.reviewer_id] = r.decision;
    });
  }

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer-content" onClick={(e) => e.stopPropagation()}>
        
        <div className="drawer-header" style={{ backgroundColor: 'var(--bg-tertiary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-secondary)' }}>RCA INVESTIGATION</span>
            <span className={`card-tag`} style={{ 
              color: status === 'resolved' ? 'var(--status-done)' : 'var(--status-review)',
              backgroundColor: status === 'resolved' ? 'var(--status-done-bg)' : 'var(--status-review-bg)'
            }}>
              {status.toUpperCase()}
            </span>
          </div>
          <button className="close-btn" onClick={onClose}><X size={20} /></button>
        </div>

        <div className="drawer-body">
          
          {/* Closure / Validation Errors */}
          {closureError && (
            <div className="warning-banner critical" style={{ margin: 0 }}>
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>{closureError}</span>
            </div>
          )}

          {/* Title */}
          <div className="form-group">
            <label>Investigation Title</label>
            <input 
              type="text" 
              value={title} 
              onChange={(e) => setTitle(e.target.value)} 
              className="form-input" 
              style={{ fontWeight: '600' }}
            />
          </div>

          {/* Status & Severity */}
          <div className="form-row">
            <div className="form-group">
              <label>Status</label>
              <select className="form-input" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="draft">Draft</option>
                <option value="under_review">Under Review</option>
                <option value="resolved">Resolved / Closed</option>
              </select>
            </div>

            <div className="form-group">
              <label>Severity</label>
              <select className="form-input" value={severity} onChange={(e) => setSeverity(e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          {/* Reviewer Assignment Checklist */}
          <div className="form-group" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
            <label>Assigned Reviewers (Mandatory Sign-off)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '6px' }}>
              {members.map(m => {
                const isChecked = assignedReviewers.includes(m.id);
                const hasReviewed = decisionsMap[m.id]; // 'approved' or 'rejected'

                return (
                  <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', backgroundColor: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)', border: isChecked ? '1px solid var(--accent)' : '1px solid var(--border-color)', cursor: 'pointer', fontSize: '13px' }}>
                    <input 
                      type="checkbox" 
                      checked={isChecked} 
                      onChange={() => handleReviewerToggle(m.id)}
                    />
                    <span>{m.name}</span>
                    {isChecked && (
                      <span className={`card-tag ${hasReviewed === 'approved' ? 'priority-tag low' : hasReviewed === 'rejected' ? 'priority-tag critical' : 'priority-tag medium'}`} style={{ fontSize: '9px', padding: '1px 4px' }}>
                        {hasReviewed ? hasReviewed : 'pending'}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </div>

          {/* Core Structured Sections */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
            <h4 style={{ fontSize: '13px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>Investigation Sections</h4>
            
            <div className="form-group">
              <label>1. Timeline of Incident</label>
              <textarea 
                value={timeline} 
                onChange={(e) => setTimeline(e.target.value)} 
                className="form-input" 
                rows="3" 
                placeholder="List key timestamps and failure triggers..."
              />
            </div>

            <div className="form-group">
              <label>2. Contributing Factors</label>
              <textarea 
                value={factors} 
                onChange={(e) => setFactors(e.target.value)} 
                className="form-input" 
                rows="3" 
                placeholder="What underlying issues allowed this fault to occur?"
              />
            </div>

            <div className="form-group">
              <label>3. Corrective Actions (Completed)</label>
              <textarea 
                value={corrective} 
                onChange={(e) => setCorrective(e.target.value)} 
                className="form-input" 
                rows="3" 
                placeholder="What short-term hotfixes or patches were deployed?"
              />
            </div>

            <div className="form-group">
              <label>4. Preventive Measures (Future)</label>
              <textarea 
                value={preventive} 
                onChange={(e) => setPreventive(e.target.value)} 
                className="form-input" 
                rows="3" 
                placeholder="What long-term architectural rules or alerts prevent reoccurrence?"
              />
            </div>
          </div>

          {/* Active Review Panel */}
          {!rca.isNew && (
            <div className="rca-reviews-box" style={{ marginTop: '16px' }}>
              <h4 style={{ fontSize: '13px', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-primary)', marginBottom: '12px' }}>
                <UserCheck size={16} /> Reviewer Decisions & Comments
              </h4>

              {/* List reviews */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
                {rca.reviews && rca.reviews.length > 0 ? (
                  rca.reviews.map(r => (
                    <div key={r.id} className="review-item" style={{ fontSize: '13px', display: 'flex', gap: '10px' }}>
                      <img className="avatar sm" src={r.reviewer_avatar} alt={r.reviewer_name} />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '600' }}>
                          <span>{r.reviewer_name}</span>
                          <span className={`card-tag ${r.decision === 'approved' ? 'priority-tag low' : 'priority-tag critical'}`}>
                            {r.decision.toUpperCase()}
                          </span>
                        </div>
                        <p style={{ marginTop: '4px', fontStyle: 'italic', color: 'var(--text-secondary)' }}>
                          "{r.comment}"
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>No reviewer decisions recorded yet.</p>
                )}
              </div>

              {/* Submit a Review (if currentUser is assigned) */}
              {isAssignedReviewer ? (
                <form onSubmit={handleSubmitReview} style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid rgba(0,0,0,0.1)', paddingTop: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '12px', fontWeight: '700' }}>Submit Your Sign-off:</span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', cursor: 'pointer' }}>
                        <input type="radio" name="decision" value="approved" checked={reviewDecision === 'approved'} onChange={() => setReviewDecision('approved')} />
                        Approve
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', cursor: 'pointer' }}>
                        <input type="radio" name="decision" value="rejected" checked={reviewDecision === 'rejected'} onChange={() => setReviewDecision('rejected')} />
                        Reject
                      </label>
                    </div>
                  </div>

                  <textarea 
                    value={reviewComment} 
                    onChange={(e) => setReviewComment(e.target.value)} 
                    placeholder="Provide a detailed sign-off review comment... (Mandatory)" 
                    className="form-input" 
                    rows="2"
                    style={{ backgroundColor: 'var(--bg-secondary)' }}
                  />
                  <button type="submit" className="action-btn" style={{ alignSelf: 'flex-end', padding: '6px 12px', fontSize: '12px' }}>Submit Review</button>
                </form>
              ) : (
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', textAlign: 'center' }}>
                  Only assigned reviewers can submit sign-off decisions for this RCA.
                </div>
              )}

            </div>
          )}

        </div>

        <div className="drawer-footer">
          <button className="action-btn secondary" onClick={onClose}>Close</button>
          <button className="action-btn" onClick={handleSaveRca}>Save Investigation</button>
        </div>

      </div>
    </div>
  );
}
