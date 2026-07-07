import React, { useState } from 'react';
import { Kanban as KanbanIcon, Calendar as CalendarIcon, List as ListIcon, Download, AlertTriangle, User, Calendar as DateIcon, Plus, ChevronLeft, ChevronRight } from 'lucide-react';

export default function WorkspaceView({ 
  tasks, 
  members, 
  viewPreference, 
  onViewPreferenceChange, 
  onSelectTask, 
  onMoveTask, 
  onAddTaskClick,
  projectId,
  dateConflicts
}) {
  const [filterAssignee, setFilterAssignee] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState('due_date');
  const [sortAsc, setSortAsc] = useState(true);

  // Calendar State
  const [currentDate, setCurrentDate] = useState(new Date());

  // Filter Tasks
  const filteredTasks = tasks.filter(t => {
    const matchesAssignee = filterAssignee === '' || String(t.assignee_id) === filterAssignee;
    const matchesPriority = filterPriority === '' || t.priority === filterPriority;
    const matchesStatus = filterStatus === '' || t.status === filterStatus;
    const matchesSearch = searchQuery === '' || 
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
      (t.description && t.description.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesAssignee && matchesPriority && matchesStatus && matchesSearch;
  });

  // Sort Tasks (for List view)
  const sortedTasks = [...filteredTasks].sort((a, b) => {
    let valA = a[sortField] || '';
    let valB = b[sortField] || '';

    if (sortField === 'priority') {
      const priorityMap = { critical: 4, high: 3, medium: 2, low: 1 };
      valA = priorityMap[a.priority] || 0;
      valB = priorityMap[b.priority] || 0;
    }

    if (valA < valB) return sortAsc ? -1 : 1;
    if (valA > valB) return sortAsc ? 1 : -1;
    return 0;
  });

  const handleSort = (field) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  // CSV Export Trigger
  const handleExportCSV = () => {
    const params = new URLSearchParams();
    if (filterStatus) params.append('status', filterStatus);
    if (filterPriority) params.append('priority', filterPriority);
    if (filterAssignee) params.append('assignee_id', filterAssignee);
    if (searchQuery) params.append('search', searchQuery);

    window.open(`/api/projects/${projectId}/export?${params.toString()}`, '_blank');
  };

  // HTML5 Drag and Drop handlers
  const handleDragStart = (e, taskId) => {
    e.dataTransfer.setData('text/plain', taskId);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const handleDrop = (e, status) => {
    const taskId = e.dataTransfer.getData('text/plain');
    if (taskId) {
      onMoveTask(parseInt(taskId), status);
    }
  };

  // Calendar Helpers
  const changeMonth = (direction) => {
    const nextDate = new Date(currentDate);
    nextDate.setMonth(currentDate.getMonth() + direction);
    setCurrentDate(nextDate);
  };

  const getCalendarDays = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 is Sunday, 6 is Saturday
    const totalDays = new Date(year, month + 1, 0).getDate();
    const prevTotalDays = new Date(year, month, 0).getDate();

    const days = [];

    // Prev month padding
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = prevTotalDays - i;
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      days.push({ dayNumber: d, currentMonth: false, dateString: dateStr });
    }

    // Current month days
    for (let i = 1; i <= totalDays; i++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      days.push({ dayNumber: i, currentMonth: true, dateString: dateStr });
    }

    // Next month padding (pad to multiple of 7, e.g. 35 or 42 cells)
    const totalCells = days.length <= 35 ? 35 : 42;
    const nextMonthPadding = totalCells - days.length;
    for (let i = 1; i <= nextMonthPadding; i++) {
      const dateStr = `${year}-${String(month + 2).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      days.push({ dayNumber: i, currentMonth: false, dateString: dateStr });
    }

    return days;
  };

  // Render Views
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* Header Filters & View Toggle Bar */}
      <div className="list-actions-bar">
        
        {/* Left: Filters */}
        <div className="filter-group">
          <input 
            type="text" 
            placeholder="Search tasks..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="filter-select"
            style={{ width: '200px' }}
          />

          <select 
            className="filter-select" 
            value={filterAssignee}
            onChange={(e) => setFilterAssignee(e.target.value)}
          >
            <option value="">All Assignees</option>
            {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>

          <select 
            className="filter-select" 
            value={filterPriority}
            onChange={(e) => setFilterPriority(e.target.value)}
          >
            <option value="">All Priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>

          {viewPreference !== 'kanban' && (
            <select 
              className="filter-select" 
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="backlog">Backlog</option>
              <option value="todo">Todo</option>
              <option value="in_progress">In Progress</option>
              <option value="review">Review</option>
              <option value="done">Done</option>
            </select>
          )}
        </div>

        {/* Right: Export & Add & View Mode Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button className="action-btn secondary" onClick={handleExportCSV}>
            <Download size={15} /> Export CSV
          </button>
          
          <button className="action-btn" onClick={onAddTaskClick}>
            <Plus size={15} /> Add Task
          </button>

          <div style={{ display: 'flex', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', overflow: 'hidden' }}>
            <button 
              className={`header-btn ${viewPreference === 'kanban' ? 'active' : ''}`}
              style={{ border: 'none', borderRadius: 0, width: '34px', height: '34px' }}
              onClick={() => onViewPreferenceChange('kanban')}
              title="Kanban Board"
            >
              <KanbanIcon size={14} />
            </button>
            <button 
              className={`header-btn ${viewPreference === 'calendar' ? 'active' : ''}`}
              style={{ border: 'none', borderRadius: 0, width: '34px', height: '34px' }}
              onClick={() => onViewPreferenceChange('calendar')}
              title="Calendar View"
            >
              <CalendarIcon size={14} />
            </button>
            <button 
              className={`header-btn ${viewPreference === 'list' ? 'active' : ''}`}
              style={{ border: 'none', borderRadius: 0, width: '34px', height: '34px' }}
              onClick={() => onViewPreferenceChange('list')}
              title="List View"
            >
              <ListIcon size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Render selected view */}
      {viewPreference === 'kanban' && (
        <div className="kanban-grid">
          {['backlog', 'todo', 'in_progress', 'review', 'done'].map(colStatus => {
            const colTasks = filteredTasks.filter(t => t.status === colStatus);
            const titles = {
              backlog: 'Backlog',
              todo: 'Todo',
              in_progress: 'In Progress',
              review: 'In Review',
              done: 'Done'
            };

            return (
              <div 
                key={colStatus} 
                className="kanban-column"
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, colStatus)}
              >
                <div className="column-header">
                  <span>{titles[colStatus]}</span>
                  <span className="column-count">{colTasks.length}</span>
                </div>

                {colTasks.length === 0 ? (
                  <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '12px', border: '1px dashed var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
                    Drop tasks here
                  </div>
                ) : (
                  colTasks.map(task => {
                    const hasConflict = dateConflicts.some(c => c.task_id === task.id || c.blocked_by_id === task.id);
                    return (
                      <div 
                        key={task.id}
                        className="kanban-card"
                        draggable
                        onDragStart={(e) => handleDragStart(e, task.id)}
                        onClick={() => onSelectTask(task.id)}
                      >
                        <div className="card-tags">
                          <span className={`card-tag priority-tag ${task.priority}`}>
                            {task.priority}
                          </span>
                          {task.blockers_count > 0 && (
                            <span className="card-tag priority-tag critical" style={{ fontSize: '9px' }}>
                              Blocked
                            </span>
                          )}
                        </div>
                        <div className="card-title">{task.title}</div>
                        
                        <div className="card-footer">
                          {task.due_date ? (
                            <div className="card-date" style={{ color: hasConflict ? 'var(--priority-high)' : 'var(--text-secondary)' }}>
                              <DateIcon size={12} /> {task.due_date}
                              {hasConflict && <AlertTriangle size={12} />}
                            </div>
                          ) : <div />}

                          {task.assignee_avatar ? (
                            <img className="avatar sm" src={task.assignee_avatar} alt={task.assignee_name} title={task.assignee_name} />
                          ) : (
                            <User size={14} style={{ color: 'var(--text-secondary)' }} />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      )}

      {viewPreference === 'calendar' && (
        <div className="calendar-container">
          <div className="calendar-header">
            <span style={{ fontSize: '18px', fontWeight: '700' }}>
              {currentDate.toLocaleDateString('default', { month: 'long', year: 'numeric' })}
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button className="calendar-nav-btn" onClick={() => changeMonth(-1)}>
                <ChevronLeft size={16} />
              </button>
              <button className="calendar-nav-btn" onClick={() => changeMonth(1)}>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div className="calendar-grid">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
              <div key={day} className="calendar-day-label">{day}</div>
            ))}

            {getCalendarDays().map((cell, idx) => {
              // Find tasks due on this date (strip dates to YYYY-MM-DD)
              const cellTasks = filteredTasks.filter(t => t.due_date === cell.dateString);
              const isToday = new Date().toDateString() === new Date(cell.dateString).toDateString();

              return (
                <div 
                  key={idx} 
                  className={`calendar-cell ${cell.currentMonth ? '' : 'other-month'} ${isToday ? 'today' : ''}`}
                >
                  <span className="calendar-date-number">{cell.dayNumber}</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, overflowY: 'auto' }}>
                    {cellTasks.map(t => {
                      const colors = {
                        backlog: 'var(--status-backlog-bg)',
                        todo: 'var(--status-todo-bg)',
                        in_progress: 'var(--status-inprogress-bg)',
                        review: 'var(--status-review-bg)',
                        done: 'var(--status-done-bg)'
                      };
                      const textColors = {
                        backlog: 'var(--status-backlog)',
                        todo: 'var(--status-todo)',
                        in_progress: 'var(--status-inprogress)',
                        review: 'var(--status-review)',
                        done: 'var(--status-done)'
                      };
                      return (
                        <div 
                          key={t.id} 
                          className="calendar-task-item"
                          style={{ backgroundColor: colors[t.status], color: textColors[t.status], borderLeft: `3px solid ${textColors[t.status]}` }}
                          onClick={() => onSelectTask(t.id)}
                          title={`${t.title} (${t.status})`}
                        >
                          {t.title}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewPreference === 'list' && (
        <div className="list-table-container">
          <table className="list-table">
            <thead>
              <tr>
                <th onClick={() => handleSort('id')}>ID</th>
                <th onClick={() => handleSort('title')}>Title</th>
                <th onClick={() => handleSort('status')}>Status</th>
                <th onClick={() => handleSort('priority')}>Priority</th>
                <th onClick={() => handleSort('assignee_name')}>Assignee</th>
                <th onClick={() => handleSort('due_date')}>Due Date</th>
              </tr>
            </thead>
            <tbody>
              {sortedTasks.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>
                    No tasks found matching your filters.
                  </td>
                </tr>
              ) : (
                sortedTasks.map(task => (
                  <tr key={task.id} style={{ cursor: 'pointer' }} onClick={() => onSelectTask(task.id)}>
                    <td style={{ fontWeight: '700' }}>#{task.id}</td>
                    <td style={{ fontWeight: '600' }}>{task.title}</td>
                    <td>
                      <span className={`card-tag`} style={{ 
                        color: `var(--status-${task.status.replace('_', '')})`, 
                        backgroundColor: `var(--status-${task.status.replace('_', '')}-bg)` 
                      }}>
                        {task.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td>
                      <span className={`card-tag priority-tag ${task.priority}`}>
                        {task.priority}
                      </span>
                    </td>
                    <td>
                      {task.assignee_name ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <img className="avatar sm" src={task.assignee_avatar} alt={task.assignee_name} />
                          <span>{task.assignee_name}</span>
                        </div>
                      ) : <span style={{ color: 'var(--text-secondary)' }}>Unassigned</span>}
                    </td>
                    <td>
                      {task.due_date ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <DateIcon size={12} /> {task.due_date}
                        </span>
                      ) : <span style={{ color: 'var(--text-secondary)' }}>-</span>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

    </div>
  );
}
