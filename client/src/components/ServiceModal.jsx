import { useState } from 'react';

const environments = ['production', 'staging', 'development'];

export default function ServiceModal({ isOpen, onClose, onCreate, onConnectGithub }) {
  const [repoUrl, setRepoUrl] = useState('');
  const [name, setName] = useState('');
  const [environment, setEnvironment] = useState('production');
  const [ownerTeam, setOwnerTeam] = useState('');
  const [healthUrl, setHealthUrl] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!name.trim() || !ownerTeam.trim()) {
      setError('Project name and owner team are required.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onCreate({
        name: name.trim(),
        environment,
        ownerTeam: ownerTeam.trim(),
        healthUrl: healthUrl.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to register service.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConnectGithub = async () => {
    setError('');
    if (!repoUrl.trim()) {
      setError('Enter a GitHub repository URL or owner/repo.');
      return;
    }
    setIsSubmitting(true);
    try {
      await onConnectGithub({ repoUrl: repoUrl.trim(), environment });
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to connect GitHub repository.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="service-modal-title">
        <h2 id="service-modal-title">Setup Project</h2>
        {error && <div className="error-banner" role="alert">{error}</div>}

        <div className="form-group">
          <label htmlFor="github-repo-url">Quick Connect Any URL or GitHub Repo</label>
          <div className="runbook-step-entry">
            <input
              id="github-repo-url"
              type="text"
              placeholder="https://your-app.vercel.app or owner/repo"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
            />
            <button
              className="btn-primary"
              type="button"
              onClick={handleConnectGithub}
              disabled={isSubmitting}
            >
              Connect &amp; Ping
            </button>
          </div>
        </div>

        <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '14px 0' }} />

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="service-name">Project name</label>
            <input
              id="service-name"
              type="text"
              maxLength={60}
              placeholder="e.g. extrackify-prod"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="service-env">Environment</label>
            <select
              id="service-env"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
            >
              {environments.map((env) => (
                <option key={env} value={env}>{env}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="service-owner">Owner team</label>
            <input
              id="service-owner"
              type="text"
              placeholder="e.g. Platform Security"
              value={ownerTeam}
              onChange={(e) => setOwnerTeam(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="service-health-url">Health Check URL (optional)</label>
            <input
              id="service-health-url"
              type="url"
              placeholder="https://api.github.com/repos/yash12991/cloudpulse-mern"
              value={healthUrl}
              onChange={(e) => setHealthUrl(e.target.value)}
            />
          </div>

          <div className="modal-actions">
            <button className="btn-secondary" type="button" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button className="btn-primary" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating…' : 'Create & Get API Key'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
