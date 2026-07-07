import React, { useEffect, useState } from 'react';
import { LayoutGrid, BarChart3, Bell, Mail, Sun, Moon, Projector, User, ChevronDown, CheckCircle, FileText } from 'lucide-react';
import DashboardView from './components/DashboardView';
import WorkspaceView from './components/WorkspaceView';
import TaskDetailsDrawer from './components/TaskDetailsDrawer';
import RCADetailsDrawer from './components/RCADetailsDrawer';
import MailboxSimulator from './components/MailboxSimulator';

export default function App() {
  const [users, setUsers] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [projects, setProjects] = useState([]);
  const [activeProject, setActiveProject] = useState(null);

  // View States
  const [currentTab, setCurrentTab] = useState('workspace'); // 'workspace' | 'dashboard'
  const [viewPreference, setViewPreference] = useState('kanban'); // 'kanban' | 'calendar' | 'list'

  // Task & Alert States
  const [tasks, setTasks] = useState([]);
  const [dateConflicts, setDateConflicts] = useState([]);
  const [activeTaskId, setActiveTaskId] = useState(null);
  const [activeRcaTaskId, setActiveRcaTaskId] = useState(null);
  
  // Notification States
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  
  // Developer Utilities
  const [showMailbox, setShowMailbox] = useState(false);

  // Load Initial Configuration (Users & Projects)
  useEffect(() => {
    async function loadBootstrap() {
      try {
        const usersRes = await fetch('/api/users');
        const projectsRes = await fetch('/api/projects');
        
        if (usersRes.ok && projectsRes.ok) {
          const usersJson = await usersRes.json();
          const projectsJson = await projectsRes.json();
          
          setUsers(usersJson);
          setProjects(projectsJson);

          // Bootstrap first user and project
          if (usersJson.length > 0) {
            const defaultUser = usersJson[0];
            setCurrentUser(defaultUser);
            applyTheme(defaultUser.theme_preference || 'light');
          }
          if (projectsJson.length > 0) {
            setActiveProject(projectsJson[0]);
            setViewPreference(projectsJson[0].view_preference || 'kanban');
          }
        }
      } catch (err) {
        console.error('Bootstrapping error:', err);
      }
    }
    loadBootstrap();
  }, []);

  // Fetch Tasks when project changes or gets updated
  const fetchTasks = async () => {
    if (!activeProject) return;
    try {
      const res = await fetch(`/api/projects/${activeProject.id}/tasks`);
      if (res.ok) {
        const data = await res.json();
        setTasks(data.tasks);
        setDateConflicts(data.dateConflicts);
      }
    } catch (err) {
      console.error('Error loading tasks:', err);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, [activeProject]);

  // Fetch In-App notifications for current user
  const fetchNotifications = async () => {
    if (!currentUser) return;
    try {
      const res = await fetch(`/api/notifications?user_id=${currentUser.id}`);
      if (res.ok) {
        setNotifications(await res.json());
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchNotifications();
    // Poll notifications every 10 seconds for real-time simulation feel
    const interval = setInterval(fetchNotifications, 10000);
    return () => clearInterval(interval);
  }, [currentUser]);

  // Handle active user change
  const handleUserChange = (userId) => {
    const selected = users.find(u => u.id === parseInt(userId));
    if (selected) {
      setCurrentUser(selected);
      applyTheme(selected.theme_preference || 'light');
    }
  };

  // Toggle Theme
  const handleThemeToggle = async () => {
    if (!currentUser) return;
    const nextTheme = currentUser.theme_preference === 'dark' ? 'light' : 'dark';
    
    // Optimistic frontend apply
    applyTheme(nextTheme);
    setCurrentUser({ ...currentUser, theme_preference: nextTheme });
    
    // Persist in DB
    try {
      await fetch(`/api/users/${currentUser.id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          theme_preference: nextTheme,
          email_opt_out: currentUser.email_opt_out
        })
      });
    } catch (err) {
      console.error(err);
    }
  };

  const applyTheme = (theme) => {
    document.documentElement.setAttribute('data-theme', theme);
  };

  // Toggle Email Opt-Out Settings
  const handleEmailOptToggle = async () => {
    if (!currentUser) return;
    const nextOpt = currentUser.email_opt_out === 1 ? 0 : 1;
    setCurrentUser({ ...currentUser, email_opt_out: nextOpt });
    try {
      await fetch(`/api/users/${currentUser.id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          theme_preference: currentUser.theme_preference,
          email_opt_out: nextOpt
        })
      });
    } catch (err) {
      console.error(err);
    }
  };

  // Handle View Preference changes (persist on server and update state)
  const handleViewPreferenceChange = async (pref) => {
    setViewPreference(pref);
    if (!activeProject) return;
    try {
      await fetch(`/api/projects/${activeProject.id}/view`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ view_preference: pref })
      });
    } catch (err) {
      console.error(err);
    }
  };

  // Handle Status Move on Kanban (triggers rule-based REST updates)
  const handleMoveTask = async (taskId, newStatus) => {
    try {
      // Find old task details
      const t = tasks.find(x => x.id === taskId);
      if (!t) return;

      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: t.title,
          description: t.description,
          status: newStatus,
          priority: t.priority,
          assignee_id: t.assignee_id,
          due_date: t.due_date,
          editor_id: currentUser.id
        })
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to update task state.');
      }
      
      fetchTasks();
      fetchNotifications();
    } catch (err) {
      alert(err.message);
    }
  };

  // Create new draft task
  const handleAddTaskClick = async () => {
    const title = prompt("Enter task title:");
    if (!title) return;

    try {
      const res = await fetch(`/api/projects/${activeProject.id}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          creator_id: currentUser.id
        })
      });

      if (res.ok) {
        fetchTasks();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Mark notification as read
  const handleNotificationRead = async (id) => {
    try {
      await fetch(`/api/notifications/${id}/read`, { method: 'PUT' });
      fetchNotifications();
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenRcaDrawer = (taskId) => {
    setActiveTaskId(null); // Close task details drawer
    setActiveRcaTaskId(taskId); // Open RCA details drawer
  };

  const unreadCount = notifications.filter(n => n.is_read === 0).length;

  return (
    <div className="app-container">
      
      {/* LEFT SIDEBAR NAVIGATION */}
      <aside className="sidebar">
        <div className="logo-container">
          <div className="logo-icon">T</div>
          <span className="logo-text">TeamFlow</span>
        </div>

        <nav className="nav-section">
          <span className="nav-label">Navigation</span>
          <button 
            className={`nav-item ${currentTab === 'workspace' ? 'active' : ''}`}
            onClick={() => setCurrentTab('workspace')}
          >
            <LayoutGrid size={16} /> Project Workspace
          </button>
          <button 
            className={`nav-item ${currentTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setCurrentTab('dashboard')}
          >
            <BarChart3 size={16} /> Analytics Dashboard
          </button>
        </nav>

        <nav className="nav-section" style={{ flexGrow: 1 }}>
          <span className="nav-label">Projects</span>
          {projects.map(p => (
            <div 
              key={p.id} 
              className={`project-item ${activeProject && activeProject.id === p.id ? 'active' : ''}`}
              onClick={() => {
                setActiveProject(p);
                setViewPreference(p.view_preference || 'kanban');
              }}
            >
              <span>{p.name}</span>
              <span className="project-dot" style={{ backgroundColor: p.theme_color }}></span>
            </div>
          ))}
        </nav>

        {/* CURRENT USER SIMULATED PROFILE WIDGET */}
        {currentUser && (
          <div className="user-profile-widget">
            <img className="avatar" src={currentUser.avatar_url} alt={currentUser.name} />
            <div className="user-widget-info">
              <span className="user-widget-name">{currentUser.name}</span>
              <span className="user-widget-role">{currentUser.role}</span>
            </div>
          </div>
        )}
      </aside>

      {/* MAIN VIEW CONTROLLER */}
      <main className="main-content">
        
        {/* HEADER BAR */}
        <header className="top-header">
          
          <div className="header-left">
            <span className="view-title">
              {currentTab === 'dashboard' ? 'Project Analytics Dashboard' : activeProject ? activeProject.name : 'Project Workspace'}
            </span>
          </div>

          <div className="header-right">
            
            {/* Active User Switcher (for Collaboration Simulation) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>Acting As:</span>
              {currentUser && (
                <select 
                  className="simulator-picker" 
                  value={currentUser.id}
                  onChange={(e) => handleUserChange(e.target.value)}
                >
                  {users.map(u => (
                    <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                  ))}
                </select>
              )}
            </div>

            {/* Email Opt-Out Checkbox */}
            {currentUser && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: '600' }}>
                <input 
                  type="checkbox" 
                  checked={currentUser.email_opt_out === 1}
                  onChange={handleEmailOptToggle}
                />
                <span>Mute Emails</span>
              </label>
            )}

            {/* Theme Toggle Button */}
            <button className="header-btn" onClick={handleThemeToggle} title="Toggle Color Theme">
              {currentUser?.theme_preference === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {/* Notification Bell popover toggle */}
            <button 
              className="header-btn" 
              onClick={() => setShowNotifications(!showNotifications)}
              title="View In-App Notifications"
            >
              <Bell size={16} />
              {unreadCount > 0 && <span className="badge">{unreadCount}</span>}
            </button>

            {/* Mailbox Simulator Drawer toggle */}
            <button 
              className="header-btn" 
              onClick={() => setShowMailbox(true)} 
              title="Mailbox simulator (inspect email pipelines)"
              style={{ backgroundColor: 'var(--accent-light)', borderColor: 'var(--accent)' }}
            >
              <Mail size={16} style={{ color: 'var(--accent)' }} />
            </button>
          </div>

          {/* In-App Notifications Dropdown */}
          {showNotifications && (
            <div className="notifications-popover">
              <div className="popover-header">
                <span>In-App Notifications</span>
                <button className="close-btn" onClick={() => setShowNotifications(false)}>✕</button>
              </div>
              <div className="popover-body">
                {notifications.length === 0 ? (
                  <p style={{ textAlign: 'center', padding: '24px 0', fontSize: '13px', color: 'var(--text-secondary)' }}>No alerts received.</p>
                ) : (
                  notifications.map(n => (
                    <div 
                      key={n.id} 
                      className={`notification-item ${n.is_read === 0 ? 'unread' : ''}`}
                      onClick={() => {
                        handleNotificationRead(n.id);
                        setShowNotifications(false);
                        // Redirect to task details if task ID is in link
                        const match = n.link.match(/task=(\d+)/);
                        if (match) setActiveTaskId(parseInt(match[1]));
                      }}
                    >
                      <span className="notification-title">{n.title}</span>
                      <span className="notification-desc">{n.message}</span>
                      <span className="notification-time">{new Date(n.created_at).toLocaleTimeString()}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

        </header>

        {/* CONTAINER CONTENT AREA */}
        <section className="content-body">
          {currentTab === 'dashboard' ? (
            activeProject && <DashboardView projectId={activeProject.id} />
          ) : (
            activeProject && (
              <WorkspaceView 
                tasks={tasks}
                members={users}
                viewPreference={viewPreference}
                onViewPreferenceChange={handleViewPreferenceChange}
                onSelectTask={setActiveTaskId}
                onMoveTask={handleMoveTask}
                onAddTaskClick={handleAddTaskClick}
                projectId={activeProject.id}
                dateConflicts={dateConflicts}
              />
            )
          )}
        </section>

      </main>

      {/* DRAWERS & DIALOG PANELS */}
      
      {/* 1. Task details Drawer */}
      {activeTaskId && (
        <TaskDetailsDrawer 
          taskId={activeTaskId}
          members={users}
          allTasks={tasks}
          currentUser={currentUser}
          onClose={() => setActiveTaskId(null)}
          onRefreshTasks={() => {
            fetchTasks();
            fetchNotifications();
          }}
          onOpenRca={handleOpenRcaDrawer}
        />
      )}

      {/* 2. RCA post-mortem Drawer */}
      {activeRcaTaskId && (
        <RCADetailsDrawer 
          taskId={activeRcaTaskId}
          members={users}
          currentUser={currentUser}
          onClose={() => setActiveRcaTaskId(null)}
          onRefreshTasks={() => {
            fetchTasks();
            fetchNotifications();
          }}
        />
      )}

      {/* 3. Developer Mailbox Simulator */}
      <MailboxSimulator 
        isOpen={showMailbox}
        onClose={() => setShowMailbox(false)}
      />

    </div>
  );
}
