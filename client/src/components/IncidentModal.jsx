import { useEffect, useState } from 'react';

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

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setService('');
      setSeverity('P3-Medium');
      setDescription('');
      setRunbookSteps([]);
      setNewStep('');
      setError('');
      setIsSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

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
            <label htmlFor="incident-runbook-step">Runbook steps</label>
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
