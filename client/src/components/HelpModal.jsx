import {
  Activity,
  CheckCircle2,
  Key,
  ListChecks,
  Server,
  ShieldAlert,
  Webhook,
  X,
} from 'lucide-react';

const STEPS = [
  {
    num: '01',
    icon: Server,
    title: 'Register Your Service',
    desc: 'Click "Register Service" in the top bar. Add your service name, environment (production/staging/development), owner team, and an optional Health Check URL (e.g. https://your-app.com/health). You can also quick-connect a GitHub repository.',
  },
  {
    num: '02',
    icon: Key,
    title: 'Copy Your Connection URI (.env)',
    desc: 'Click "Setup" on any service card to copy its unique CLOUDPULSE_URI, API key, and ready-to-use AI prompt. Add CLOUDPULSE_URI to your app’s environment variables to stream live errors and sub-service statuses.',
  },
  {
    num: '03',
    icon: Webhook,
    title: 'Send Startup & Error Webhooks',
    desc: 'On startup, your app can call POST /api/webhooks/connect with optional sub-services (e.g. database, auth, mealplan) to mark itself Connected. When 4xx/5xx errors occur, POST /api/webhooks/alert creates or updates an incident and flags the affected sub-service.',
  },
  {
    num: '04',
    icon: Activity,
    title: 'Automated Health Pinger',
    desc: 'Click "Health Check" anytime (or let background checks run). CloudPulse pings each Health Check URL, records latency in ms, opens an [Auto-Monitor] incident after 2 consecutive failures (4xx → P2-High, 5xx/timeout → P1-Critical), and auto-resolves on HTTP 200 recovery.',
  },
  {
    num: '05',
    icon: ListChecks,
    title: 'Triage, Runbooks & Resolve',
    desc: 'Use the left Queues rail to filter Open, Investigating, or P1 Critical incidents. Check off Runbook Checklist steps as you debug, save Root Cause & Resolution Notes, and click "Resolve" to restore the service and its sub-services back to Operational.',
  },
];

export default function HelpModal({ isOpen, onClose, onRegisterService }) {
  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="help-modal-title">
      <div className="modal-card help-modal-card">
        <div className="modal-header">
          <div>
            <h2 id="help-modal-title">How to Use CloudPulse</h2>
            <p className="modal-subtitle">
              Step-by-step guide to monitoring services, webhooks, and incident runbooks.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close help">
            <X size={18} />
          </button>
        </div>

        <div className="help-steps-list">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.num} className="help-step-item">
                <div className="help-step-num">{step.num}</div>
                <div className="help-step-body">
                  <div className="help-step-title">
                    <Icon size={15} />
                    <strong>{step.title}</strong>
                  </div>
                  <p>{step.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="help-tips-box">
          <div className="help-tip-row">
            <ShieldAlert size={15} />
            <span>
              <strong>Status Sync:</strong> Any active <code>P1-Critical</code> incident marks the service{' '}
              <strong>Outage</strong>; <code>P2–P4</code> marks it <strong>Degraded</strong>; resolving all active
              incidents restores it to <strong>Operational</strong>.
            </span>
          </div>
          <div className="help-tip-row">
            <CheckCircle2 size={15} />
            <span>
              <strong>Security:</strong> Webhooks support both <code>x-api-key</code> / Basic Auth Connection URIs and
              HMAC-SHA256 raw-body signatures with replay protection.
            </span>
          </div>
        </div>

        <div className="modal-actions">
          {onRegisterService && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                onClose();
                onRegisterService();
              }}
            >
              <Server size={15} />
              Register Service
            </button>
          )}
          <button type="button" className="btn-primary" onClick={onClose}>
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
