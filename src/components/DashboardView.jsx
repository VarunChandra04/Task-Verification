import React, { useEffect, useState } from 'react';
import { BarChart, AlertTriangle, CheckCircle, TrendingUp, ShieldAlert, Award } from 'lucide-react';

export default function DashboardView({ projectId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function fetchDashboard() {
      setLoading(true);
      try {
        const res = await fetch(`/api/projects/${projectId}/dashboard`);
        if (!res.ok) throw new Error('Failed to fetch dashboard statistics.');
        const json = await res.json();
        setData(json);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    fetchDashboard();
  }, [projectId]);

  if (loading) return <div className="loading-state">Loading dashboard analytics...</div>;
  if (error) return <div className="error-state">Error: {error}</div>;
  if (!data) return null;

  return (
    <div className="dashboard-view" style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
      
      {/* KPI Cards Row */}
      <div className="dashboard-grid">
        {/* KPI 1: Completion */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">Completion Rate</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
            <span className="metric-highlight">{data.completionRate}%</span>
            <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              ({data.doneTasks}/{data.totalTasks} tasks)
            </span>
          </div>
          <div className="bar-chart-track" style={{ marginTop: '16px', height: '8px' }}>
            <div className="bar-chart-fill" style={{ width: `${data.completionRate}%` }}></div>
          </div>
          <p className="metric-desc">Percentage of project tasks marked as "Done".</p>
        </div>

        {/* KPI 2: Project Health */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">Project Health Score</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span className="metric-highlight" style={{ 
              color: data.health.score > 80 ? 'var(--status-done)' : data.health.score > 50 ? 'var(--priority-high)' : 'var(--priority-critical)' 
            }}>
              {data.health.score}/100
            </span>
            {data.health.warningsCount > 0 ? (
              <span className="card-tag priority-tag critical" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <AlertTriangle size={12} /> {data.health.warningsCount} Warnings
              </span>
            ) : (
              <span className="card-tag priority-tag low" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Award size={12} /> Stable
              </span>
            )}
          </div>
          <p className="metric-desc" style={{ marginTop: '8px' }}>
            Calculated based on active dependency conflicts and overloaded assignees.
          </p>
        </div>

        {/* KPI 3: RCA Backlog */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">RCA Investigations</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
            <span className="metric-highlight">{data.rca.total}</span>
            <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              ({data.rca.under_review} in review, {data.rca.resolved} resolved)
            </span>
          </div>
          <div style={{ display: 'flex', gap: '4px', marginTop: '16px', height: '8px', borderRadius: '4px', overflow: 'hidden' }}>
            <div style={{ background: 'var(--status-done)', flex: data.rca.resolved || 0 }}></div>
            <div style={{ background: 'var(--status-review)', flex: data.rca.under_review || 0 }}></div>
            <div style={{ background: 'var(--status-backlog)', flex: data.rca.draft || 0 }}></div>
          </div>
          <p className="metric-desc">Distribution of root-cause investigations across workflow states.</p>
        </div>
      </div>

      {/* Main Charts Area */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '24px' }}>
        
        {/* Left Card: Assignee Capacity & Workload */}
        <div className="dashboard-card">
          <div className="dashboard-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BarChart size={16} /> Workload & Assignee Capacity
          </div>
          <div className="bar-chart-container">
            {data.workload.map(w => {
              const maxTaskCap = 3; // Enforce overloaded limit at 3
              const activeCount = w.active_count || 0;
              const fillPct = Math.min(100, (activeCount / maxTaskCap) * 100);
              const isOverloaded = activeCount >= maxTaskCap;

              return (
                <div key={w.assignee_id} className="bar-chart-row" style={{ padding: '8px 0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '150px' }}>
                    <img className="avatar sm" src={w.avatar_url} alt={w.assignee_name} />
                    <span className="bar-chart-label">{w.assignee_name}</span>
                  </div>
                  <div className="bar-chart-track" style={{ height: '14px', position: 'relative' }}>
                    <div className="bar-chart-fill" style={{ 
                      width: `${fillPct}%`,
                      backgroundColor: isOverloaded ? 'var(--priority-critical)' : 'var(--accent)'
                    }}></div>
                  </div>
                  <div style={{ width: '80px', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                    <span style={{ fontWeight: '700', color: isOverloaded ? 'var(--priority-critical)' : 'var(--text-primary)' }}>
                      {activeCount}
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>/ 3 active</span>
                  </div>
                  {isOverloaded && (
                    <span className="card-tag priority-tag critical" style={{ fontSize: '9px', padding: '1px 4px' }}>Overloaded</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Card: Health Warnings Detail */}
        <div className="dashboard-card">
          <div className="dashboard-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldAlert size={16} /> Live Project Warnings
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1, maxHeight: '240px', overflowY: 'auto' }}>
            {data.health.warningsCount === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, color: 'var(--text-secondary)', gap: '8px', padding: '24px 0' }}>
                <CheckCircle size={32} style={{ color: 'var(--status-done)' }} />
                <p style={{ fontSize: '13px', fontWeight: '500' }}>No warnings! Scheduling and capacities are stable.</p>
              </div>
            ) : (
              <>
                {data.health.conflictWarnings.map((w, idx) => (
                  <div key={`conflict-${idx}`} className="warning-banner critical" style={{ margin: 0, padding: '10px 12px' }}>
                    <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: '12px' }}>{w.message}</span>
                  </div>
                ))}
                {data.health.overloadWarnings.map((w, idx) => (
                  <div key={`overload-${idx}`} className="warning-banner" style={{ margin: 0, padding: '10px 12px' }}>
                    <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: '12px' }}>
                      Assignee <strong>{w.assignee}</strong> is holding {w.count} active tasks. Consider redistributing the load.
                    </span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Sparkline & Severity Row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: '24px' }}>
        
        {/* Velocity Sparks */}
        <div className="dashboard-card">
          <div className="dashboard-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <TrendingUp size={16} /> Velocity Trends
          </div>
          {data.velocity.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: '13px', padding: '16px 0' }}>No tasks completed recently to calculate velocity.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: '12px', height: '100px', padding: '0 8px', borderBottom: '1px solid var(--border-color)' }}>
                {data.velocity.map((v, idx) => {
                  const maxVal = Math.max(...data.velocity.map(v => v.completed_count), 1);
                  const barHeight = (v.completed_count / maxVal) * 80; // Scale to max 80px
                  return (
                    <div key={idx} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                      <div style={{ width: '100%', height: `${barHeight}px`, background: 'var(--accent)', borderRadius: '2px 2px 0 0', position: 'relative' }}>
                        <div style={{ position: 'absolute', top: '-20px', left: '50%', transform: 'translateX(-50%)', fontSize: '10px', fontWeight: '700' }}>{v.completed_count}</div>
                      </div>
                      <span style={{ fontSize: '9px', color: 'var(--text-secondary)', transform: 'rotate(-25deg)', transformOrigin: 'top left', whiteSpace: 'nowrap' }}>
                        {v.day ? v.day.substring(5) : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="metric-desc" style={{ marginTop: '12px' }}>Daily completions. Keeps project delivery cadence visible.</p>
            </div>
          )}
        </div>

        {/* RCA Severity distribution */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">RCA Severity Metrics</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
            {data.rca.severityDistribution.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>No RCAs created for this project yet.</p>
            ) : (
              data.rca.severityDistribution.map((s, idx) => {
                const colors = {
                  critical: 'var(--priority-critical)',
                  high: 'var(--priority-high)',
                  medium: 'var(--priority-medium)',
                  low: 'var(--priority-low)'
                };
                const totalRcas = data.rca.total || 1;
                const pct = Math.round((s.count / totalRcas) * 100);

                return (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px dotted var(--border-color)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="project-dot" style={{ backgroundColor: colors[s.severity] || 'var(--text-secondary)' }}></span>
                      <span style={{ textTransform: 'capitalize', fontWeight: '600', fontSize: '13px' }}>{s.severity} Severity</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '13px', fontWeight: '700' }}>{s.count} RCAs</span>
                      <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>({pct}%)</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
