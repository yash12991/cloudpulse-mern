import { useState } from 'react';
import { Check, CheckSquare, Square, Trash2, ChevronDown, ChevronUp } from 'lucide-react';

const STATUSES = ['Open', 'Investigating', 'Resolved'];

export default function IncidentCard({ incident, onUpdate, onToggleStep, onDelete }) {
  const [expanded, setExpanded] = useState(incident.status !== 'Resolved');
  const [rootCause, setRootCause] = useState(incident.rootCause || '');
  const [resolutionNotes, setResolutionNotes] = useState(incident.resolutionNotes || '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const completedCount = incident.runbookSteps?.filter((s) => s.completed).length || 0;
  const totalSteps = incident.runbookSteps?.length || 0;
  const progressPct = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;

  const handleStatusChange = async (newStatus) => {
    setSaving(true);
    try {
      await onUpdate(incident._id, { status: newStatus, rootCause, resolutionNotes });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStep = async (step) => {
    setSaving(true);
    try {
      await onToggleStep(incident._id, step._id, !step.completed);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNotes = async () => {
    setSaving(true);
    setSavedNotice(false);
    try {
      await onUpdate(incident._id, { rootCause, resolutionNotes });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const severityClass = incident.severity.toLowerCase().split('-')[0];
  const statusClass = incident.status.toLowerCase();
  const issueKey = `CP-${String(incident._id || '').slice(-4).toUpperCase()}`;

  return (
    <article className={`incident-card severity-border-${severityClass}`}>
      <div className="incident-header">
        <div className="incident-badges">
          <span className="jira-issue-key">{issueKey}</span>
          <span className={`badge badge-${severityClass}`}>{incident.severity}</span>
          <span className={`badge status-${statusClass}`}>{incident.status.toUpperCase()}</span>
          {incident.service && (
            <span className="service-pill">
              {incident.service.name} · {incident.service.environment}
            </span>
          )}
        </div>

        <div className="incident-controls">
          {incident.status !== 'Resolved' && (
            <button
              type="button"
              className="btn-resolve"
              disabled={saving}
              onClick={() => handleStatusChange('Resolved')}
              title="Resolve incident"
            >
              <Check size={13} />
              Resolve
            </button>
          )}
          <select
            aria-label="Incident status"
            value={incident.status}
            disabled={saving}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="status-select"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setExpanded((prev) => !prev)}
            aria-label={expanded ? 'Collapse details' : 'Expand details'}
          >
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          <button
            type="button"
            className="icon-btn danger"
            onClick={() => onDelete(incident._id)}
            disabled={saving}
            aria-label="Delete incident"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <h3 className="incident-title">{incident.title}</h3>
      <p className="incident-desc">{incident.description}</p>

      <div className="incident-meta">
        <span>Opened {new Date(incident.createdAt).toLocaleString()}</span>
        {totalSteps > 0 && (
          <span className="runbook-progress">
            <span>Runbook: {completedCount}/{totalSteps}</span>
            <span className="progress-track">
              <span className="progress-fill" style={{ width: `${progressPct}%` }} />
            </span>
          </span>
        )}
        {incident.resolvedAt && (
          <span>Resolved {new Date(incident.resolvedAt).toLocaleString()}</span>
        )}
      </div>

      {expanded && (
        <div className="incident-details">
          {totalSteps > 0 && (
            <div className="runbook-box">
              <h4>Runbook Checklist</h4>
              <ul className="checklist">
                {incident.runbookSteps.map((step) => (
                  <li key={step._id}>
                    <button
                      type="button"
                      className={`check-item ${step.completed ? 'completed' : ''}`}
                      onClick={() => handleToggleStep(step)}
                      disabled={saving}
                    >
                      {step.completed ? <CheckSquare size={16} /> : <Square size={16} />}
                      <span>{step.step}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="notes-grid">
            <div className="form-group">
              <label>Root Cause</label>
              <textarea
                rows={2}
                placeholder="Document root cause..."
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Resolution Notes</label>
              <textarea
                rows={2}
                placeholder="Document fix or mitigation..."
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="notes-actions">
            {savedNotice && <span className="saved-hint">Saved</span>}
            <button
              type="button"
              className="btn-secondary"
              onClick={handleSaveNotes}
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Save Notes'}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
