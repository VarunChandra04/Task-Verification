import React, { useState, useEffect, useRef } from 'react';
import { X, Paperclip, MessageSquare, AlertTriangle, Link as LinkIcon, Trash2, Calendar, FileText } from 'lucide-react';

export default function TaskDetailsDrawer({ 
  taskId, 
  members, 
  allTasks,
  currentUser,
  onClose, 
  onRefreshTasks, 
  onOpenRca 
}) {
  const [task, setTask] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('todo');
  const [priority, setPriority] = useState('medium');
  const [assigneeId, setAssigneeId] = useState('');
  const [dueDate, setDueDate] = useState('');

  // Capacity & Date Warnings
  const [capacityWarning, setCapacityWarning] = useState(null);
  const [saveError, setSaveError] = useState(null);

  // Dependencies State
  const [newDependencyId, setNewDependencyId] = useState('');
  
  // Attachments State
  const [attachments, setAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);

  // Comments State
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  
  // Mention Suggestions State
  const [showMentions, setShowMentions] = useState(false);
  const [mentionSearch, setMentionSearch] = useState('');
  const [mentionIndex, setMentionIndex] = useState(-1);
  const commentInputRef = useRef(null);

  // Load Task Details
  const fetchTaskDetails = async () => {
    setLoading(true);
    try {
      // Find task from allTasks for metadata, but fetch fresh details from API
      const res = await fetch(`/api/projects/1/tasks`); // Assume project 1 for proto
      const json = await res.ok ? await res.json() : { tasks: [] };
      const freshTask = json.tasks.find(t => t.id === taskId);
      
      if (!freshTask) throw new Error('Task not found.');
      setTask(freshTask);

      setTitle(freshTask.title);
      setDescription(freshTask.description || '');
      setStatus(freshTask.status);
      setPriority(freshTask.priority);
      setAssigneeId(freshTask.assignee_id || '');
      setDueDate(freshTask.due_date || '');

      // Load comments
      const commRes = await fetch(`/api/tasks/${taskId}/comments`);
      if (commRes.ok) setComments(await commRes.json());

      // Load attachments
      const attachRes = await fetch(`/api/tasks/${taskId}/attachments`);
      if (attachRes.ok) setAttachments(await attachRes.json());

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (taskId) fetchTaskDetails();
  }, [taskId]);

  // Handle Comment Typing & @Mentions Auto-Complete
  const handleCommentChange = (e) => {
    const val = e.target.value;
    setNewComment(val);

    // Check for @ symbol at the cursor position
    const cursor = e.target.selectionStart;
    const textBeforeCursor = val.slice(0, cursor);
    const lastAtIdx = textBeforeCursor.lastIndexOf('@');

    if (lastAtIdx !== -1 && !textBeforeCursor.slice(lastAtIdx, cursor).includes(' ')) {
      // Extract search string after '@'
      const search = textBeforeCursor.slice(lastAtIdx + 1, cursor);
      setMentionSearch(search);
      setShowMentions(true);
    } else {
      setShowMentions(false);
    }
  };

  const selectMention = (user) => {
    const cursor = commentInputRef.current.selectionStart;
    const textBeforeCursor = newComment.slice(0, cursor);
    const lastAtIdx = textBeforeCursor.lastIndexOf('@');

    const before = newComment.slice(0, lastAtIdx);
    const after = newComment.slice(cursor);
    
    // Insert mention tag
    const completed = before + `@${user.name} ` + after;
    setNewComment(completed);
    setShowMentions(false);

    // Return focus to textarea
    commentInputRef.current.focus();
  };

  // Submit Comments
  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    try {
      const res = await fetch(`/api/tasks/${taskId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: currentUser.id,
          content: newComment
        })
      });

      if (!res.ok) throw new Error('Failed to post comment.');
      const commentJson = await res.json();
      setComments([...comments, commentJson]);
      setNewComment('');
      onRefreshTasks(); // Refresh to update activity logs or header notifications
    } catch (err) {
      alert(err.message);
    }
  };

  // Upload Attachments
  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('uploaded_by', currentUser.id);

    setUploading(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}/attachments`, {
        method: 'POST',
        body: formData
      });

      if (!res.ok) throw new Error('Attachment upload failed.');
      const attachJson = await res.json();
      setAttachments([...attachments, attachJson]);
    } catch (err) {
      alert(err.message);
    } finally {
      setUploading(false);
    }
  };

  // Save Task
  const handleSave = async () => {
    setSaveError(null);
    setCapacityWarning(null);

    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          status,
          priority,
          assignee_id: assigneeId ? parseInt(assigneeId) : null,
          due_date: dueDate || null,
          editor_id: currentUser.id
        })
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Failed to save task.');
      }

      if (json.capacityWarning) {
        setCapacityWarning(json.capacityWarning.message);
      }

      onRefreshTasks();
      // If warning, keep open to let user review, otherwise close
      if (!json.capacityWarning) {
        onClose();
      }
    } catch (err) {
      setSaveError(err.message);
    }
  };

  // Add Dependency
  const handleAddDependency = async () => {
    if (!newDependencyId) return;
    try {
      const res = await fetch(`/api/tasks/${taskId}/dependencies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blocked_by_id: parseInt(newDependencyId)
        })
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to add dependency.');

      setNewDependencyId('');
      fetchTaskDetails();
      onRefreshTasks();
    } catch (err) {
      alert(err.message);
    }
  };

  // Remove Dependency
  const handleRemoveDependency = async (blockedById) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}/dependencies/${blockedById}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error('Failed to remove dependency.');
      fetchTaskDetails();
      onRefreshTasks();
    } catch (err) {
      alert(err.message);
    }
  };

  // Delete Task
  const handleDeleteTask = async () => {
    if (!window.confirm("Are you sure you want to delete this task? This action is permanent.")) return;
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error('Failed to delete task.');
      onRefreshTasks();
      onClose();
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading) return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer-content" onClick={(e) => e.stopPropagation()} style={{ justifyContent: 'center', alignItems: 'center' }}>
        <p>Loading task details...</p>
      </div>
    </div>
  );

  if (error) return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer-content" onClick={(e) => e.stopPropagation()} style={{ justifyContent: 'center', alignItems: 'center' }}>
        <p>Error: {error}</p>
        <button onClick={onClose} className="action-btn">Close</button>
      </div>
    </div>
  );

  // Suggestions for mentions filtered
  const filteredSuggestions = members.filter(m => 
    m.name.toLowerCase().includes(mentionSearch.toLowerCase())
  );

  // Available tasks to depend on (exclude self)
  const dependencyCandidates = allTasks.filter(t => t.id !== taskId);

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer-content" onClick={(e) => e.stopPropagation()}>
        
        <div className="drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-secondary)' }}>TASK #{taskId}</span>
            {status === 'done' && (
              <button className="card-tag priority-tag low" style={{ border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }} onClick={() => onOpenRca(taskId)}>
                <FileText size={12} /> Post-Mortem RCA
              </button>
            )}
          </div>
          <button className="close-btn" onClick={onClose}><X size={20} /></button>
        </div>

        <div className="drawer-body">

          {/* Warning Banner */}
          {saveError && (
            <div className="warning-banner critical" style={{ margin: 0 }}>
              <AlertTriangle size={16} />
              <span>{saveError}</span>
            </div>
          )}
          
          {capacityWarning && (
            <div className="warning-banner" style={{ margin: 0 }}>
              <AlertTriangle size={16} />
              <span>{capacityWarning}</span>
            </div>
          )}

          {/* Title */}
          <div className="form-group">
            <label>Task Title</label>
            <input 
              type="text" 
              value={title} 
              onChange={(e) => setTitle(e.target.value)} 
              className="form-input" 
              style={{ fontWeight: '600', fontSize: '16px' }}
            />
          </div>

          {/* Description */}
          <div className="form-group">
            <label>Description</label>
            <textarea 
              value={description} 
              onChange={(e) => setDescription(e.target.value)} 
              className="form-input" 
              rows="3"
              placeholder="Describe this unit of work..."
            />
          </div>

          {/* Status & Priority Row */}
          <div className="form-row">
            <div className="form-group">
              <label>Status</label>
              <select className="form-input" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="backlog">Backlog</option>
                <option value="todo">Todo</option>
                <option value="in_progress">In Progress</option>
                <option value="review">Review</option>
                <option value="done">Done</option>
              </select>
            </div>

            <div className="form-group">
              <label>Priority</label>
              <select className="form-input" value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          {/* Assignee & Due Date Row */}
          <div className="form-row">
            <div className="form-group">
              <label>Assignee</label>
              <select className="form-input" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                <option value="">Unassigned</option>
                {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>

            <div className="form-group">
              <label>Due Date</label>
              <input 
                type="date" 
                value={dueDate} 
                onChange={(e) => setDueDate(e.target.value)} 
                className="form-input" 
              />
            </div>
          </div>

          {/* Dependencies Section */}
          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
            <h4 style={{ fontSize: '13px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <LinkIcon size={14} /> Task Dependencies (Blocked By)
            </h4>

            {/* List current blockers */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
              {task.blocked_by && task.blocked_by.length > 0 ? (
                task.blocked_by.map(b => (
                  <div key={b.id} style={{ display: 'flex', alignItems: 'center', justifySpace: 'between', padding: '6px 12px', backgroundColor: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', fontSize: '13px' }}>
                    <span style={{ flex: 1 }}>Blocked by: <strong>#{b.id}</strong> {b.title} ({b.status})</span>
                    <button 
                      onClick={() => handleRemoveDependency(b.id)} 
                      style={{ background: 'none', border: 'none', color: 'var(--priority-critical)', cursor: 'pointer' }}
                      title="Remove Dependency Link"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))
              ) : (
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>No dependencies. This task can progress freely.</p>
              )}
            </div>

            {/* Add blocker dropdown */}
            <div style={{ display: 'flex', gap: '8px' }}>
              <select 
                className="form-input" 
                style={{ flex: 1 }}
                value={newDependencyId}
                onChange={(e) => setNewDependencyId(e.target.value)}
              >
                <option value="">Choose a task that blocks this one...</option>
                {dependencyCandidates.map(c => (
                  <option key={c.id} value={c.id}>#{c.id} - {c.title} ({c.status})</option>
                ))}
              </select>
              <button className="action-btn secondary" onClick={handleAddDependency}>Link Blocker</button>
            </div>
          </div>

          {/* Attachments Section */}
          <div className="attachments-section" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
            <h4 style={{ fontSize: '13px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Paperclip size={14} /> Attachments
            </h4>
            
            <div className="attachment-list">
              {attachments.map(att => (
                <a 
                  key={att.id} 
                  href={att.file_path} 
                  target="_blank" 
                  rel="noreferrer" 
                  className="attachment-card"
                >
                  <FileText size={14} />
                  <span>{att.filename}</span>
                  <span style={{ color: 'var(--text-secondary)', fontSize: '10px' }}>
                    ({Math.round(att.file_size / 1024)} KB)
                  </span>
                </a>
              ))}
            </div>

            <div style={{ marginTop: '8px' }}>
              <label className="action-btn secondary" style={{ display: 'inline-flex', cursor: 'pointer' }}>
                <Paperclip size={14} /> {uploading ? 'Uploading...' : 'Attach File'}
                <input type="file" onChange={handleFileUpload} style={{ display: 'none' }} disabled={uploading} />
              </label>
            </div>
          </div>

          {/* Comments Section */}
          <div className="comments-section">
            <h4 style={{ fontSize: '13px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <MessageSquare size={14} /> Discussion Thread
            </h4>

            <div className="comment-list">
              {comments.length === 0 ? (
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', padding: '12px 0' }}>No comments yet. Start the conversation!</p>
              ) : (
                comments.map(c => {
                  // Format mentions inside content with coloring
                  const renderContent = (content) => {
                    const parts = content.split(/(@[a-zA-Z0-9\s]+?)(?=(?:@[a-zA-Z0-9\s]+)|[.,\/#!$%\^&\*;:{}=\-_`~()?]|$)/g);
                    return parts.map((part, idx) => {
                      if (part.startsWith('@')) {
                        return <span key={idx} className="mention-highlight">{part}</span>;
                      }
                      return part;
                    });
                  };

                  return (
                    <div key={c.id} className="comment-card">
                      <img className="avatar sm" src={c.user_avatar} alt={c.user_name} />
                      <div className="comment-author-info" style={{ flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                          <span className="comment-author-name">{c.user_name}</span>
                          <span className="comment-time">{new Date(c.created_at).toLocaleTimeString()}</span>
                        </div>
                        <p className="comment-content">{renderContent(c.content)}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleAddComment} className="comment-input-row">
              <textarea 
                ref={commentInputRef}
                value={newComment} 
                onChange={handleCommentChange} 
                placeholder="Write a comment... type @ to mention team members" 
                className="form-input" 
                style={{ flex: 1, resize: 'none' }}
                rows="2"
              />
              <button type="submit" className="action-btn" style={{ alignSelf: 'flex-end' }}>Send</button>

              {/* Mention autocomplete suggestions */}
              {showMentions && filteredSuggestions.length > 0 && (
                <div className="mention-suggestions">
                  {filteredSuggestions.map((u, idx) => (
                    <div 
                      key={u.id} 
                      className="mention-item"
                      onClick={() => selectMention(u)}
                    >
                      <img className="avatar sm" src={u.avatar_url} alt={u.name} />
                      <span>{u.name} ({u.role})</span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>

        </div>

        <div className="drawer-footer">
          <button className="action-btn secondary" style={{ marginRight: 'auto', color: 'var(--priority-critical)' }} onClick={handleDeleteTask}>
            <Trash2 size={14} /> Delete
          </button>
          <button className="action-btn secondary" onClick={onClose}>Cancel</button>
          <button className="action-btn" onClick={handleSave}>Save Changes</button>
        </div>

      </div>
    </div>
  );
}
