import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api } from '../api/client';

const severities = ['P1-Critical', 'P2-High', 'P3-Medium', 'P4-Low'];

export default function IncidentModal({ isOpen, onClose, services, onCreate }) {
  const [title, setTitle] = useState('');
  const [service, setService] = useState('');
  const [severity, setSeverity] = useState('P3-Medium');
  const [description, setDescription] = useState('');
  const [runbookSteps, setRunbookSteps] = useState([]);
  const [newStep, setNewStep] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [suggestNote, setSuggestNote] = useState('');

  if (!isOpen) return null;

  const handleSuggestSteps = async () => {
    setError('');
    if (!title.trim()) {
      setError('Enter an incident title first to generate a runbook checklist.');
      return;
    }
    setIsSuggesting(true);
    try {
      const { steps, disclaimer } = await api.suggestRunbook({
        title: title.trim(),
        description: description.trim(),
        severity,
      });
      setSuggestNote(disclaimer || 'Advisory suggestions only — verify before executing.');
      setRunbookSteps((prev) => {
        const existing = new Set(prev.map((s) => s.step));
        const added = steps.filter((s) => !existing.has(s)).map((step) => ({ step, completed: false }));
        return [...prev, ...added];
      });
    } catch (err) {
      setError(err.message || 'Unable to suggest runbook steps.');
    } finally {
      setIsSuggesting(false);
    }
  };

  const addStep = () => {
    const step = newStep.trim();
    if (!step) return;
    setRunbookSteps((steps) => [...steps, { step, completed: false }]);
    setNewStep('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!title.trim() || !service || !description.trim()) {
      setError('Title, service, and description are required.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onCreate({
        title: title.trim(),
        service,
        severity,
        description: description.trim(),
        runbookSteps,
      });
      onClose();
    } catch (submissionError) {
      setError(submissionError.message || 'Unable to create the incident.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isSubmitting) onClose();
    }}>
      <section
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="incident-modal-title"
      >
        <h2 id="incident-modal-title">Create incident</h2>
        {error && <div className="error-banner" role="alert">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="incident-title">Title</label>
            <input
              id="incident-title"
              type="text"
              maxLength={120}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="incident-service">Service</label>
            <select
              id="incident-service"
              value={service}
              onChange={(event) => setService(event.target.value)}
              required
            >
              <option value="" disabled>Select a service</option>
              {services.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.name} ({item.environment})
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="incident-severity">Severity</label>
            <select
              id="incident-severity"
              value={severity}
              onChange={(event) => setSeverity(event.target.value)}
            >
              {severities.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="incident-description">Description</label>
            <textarea
              id="incident-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="incident-runbook-step">Runbook steps</label>
              <button
                type="button"
                className="btn-ghost"
                onClick={handleSuggestSteps}
                disabled={isSuggesting || isSubmitting}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <Sparkles size={14} />
                {isSuggesting ? 'Generating…' : 'AI Suggest Steps'}
              </button>
            </div>
            <div className="runbook-step-entry">
              <input
                id="incident-runbook-step"
                type="text"
                value={newStep}
                onChange={(event) => setNewStep(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addStep();
                  }
                }}
                placeholder="Add a step"
              />
              <button className="btn-secondary" type="button" onClick={addStep}>
                Add Step
              </button>
            </div>
            {suggestNote && (
              <span style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>{suggestNote}</span>
            )}
            {runbookSteps.length > 0 && (
              <ul className="runbook-step-list">
                {runbookSteps.map((item, index) => (
                  <li key={`${item.step}-${index}`}>
                    <span>{item.step}</span>
                    <button
                      className="btn-secondary"
                      type="button"
                      onClick={() => setRunbookSteps((steps) => steps.filter((_, i) => i !== index))}
                      aria-label={`Remove step: ${item.step}`}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="modal-actions">
            <button className="btn-secondary" type="button" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button className="btn-primary" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating…' : 'Create incident'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
