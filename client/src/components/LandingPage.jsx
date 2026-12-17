import {
  ArrowRight,
  Check,
  CheckCircle2,
  KeyRound,
  Radio,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';

const PREVIEW_SERVICES = [
  { name: 'auth-gateway', env: 'prod', status: 'outage', latency: 'TIMEOUT' },
  { name: 'billing-api', env: 'prod', status: 'degraded', latency: '318ms' },
  { name: 'ml-inference', env: 'prod', status: 'ok', latency: '42ms' },
  { name: 'webhook-worker', env: 'staging', status: 'ok', latency: '19ms' },
];

const PREVIEW_STEPS = [
  { label: 'Inspect JWKS rotation logs on auth-gateway', done: true },
  { label: 'Verify Redis session cache hit ratio', done: true },
  { label: 'Roll back signing key v4 if 502s persist', done: false },
];

export default function LandingPage({ onEnterDashboard, onOpenAuth }) {
  return (
    <div className="landing-shell">
      <div className="landing-ambient" aria-hidden="true" />

      <nav className="landing-nav">
        <div className="brand">
          <div className="brand-logo" style={{ padding: 0, border: 'none', background: 'none' }}>
            <img src="/favicon.svg" alt="CloudPulse" width={32} height={32} />
          </div>
          <span className="landing-brand-name">CloudPulse</span>
          <span className="landing-nav-badge">OPS</span>
        </div>

        <div className="landing-nav-links">
          <a href="#preview">Live Preview</a>
          <a href="#capabilities">Capabilities</a>
          <a href="#workflow">Workflow</a>
        </div>

        <div className="landing-nav-actions">
          <button type="button" className="btn-ghost" onClick={onOpenAuth}>
            Sign In
          </button>
          <button type="button" className="landing-pill-btn" onClick={onEnterDashboard}>
            Open Dashboard
            <ArrowRight size={14} />
          </button>
        </div>
      </nav>

      <main className="landing-hero">
        <div className="landing-status-pill">
          <span className="landing-pulse-dot" />
          <span>LIVE HEALTH PINGER • 60S INTERVALS</span>
        </div>

        <h1 className="landing-title">
          Monitor services.
          <br />
          Triage in glass-clear focus.
        </h1>

        <p className="landing-sub">
          Ping live production endpoints automatically, ingest app errors via a single Connection URI,
          and resolve incidents with AI-suggested runbook checklists.
        </p>

        <div className="landing-cta-row">
          <button type="button" className="landing-pill-btn large" onClick={onEnterDashboard}>
            Open Live Dashboard
            <ArrowRight size={16} />
          </button>
          <button type="button" className="btn-secondary landing-sec-btn" onClick={onOpenAuth}>
            Demo Sign In
          </button>
        </div>

        {/* Live Product Preview Window */}
        <section id="preview" className="landing-preview" aria-label="Dashboard preview">
          <div className="preview-chrome">
            <div className="preview-dots">
              <span />
              <span />
              <span />
            </div>
            <div className="preview-url">cloudpulse.ops / live-dashboard</div>
            <div className="preview-live-tag">
              <span className="landing-pulse-dot" />
              SYNCED
            </div>
          </div>

          <div className="preview-body">
            <aside className="preview-sidebar">
              <div className="preview-panel-head">
                <span>SERVICE REGISTRY</span>
                <span className="preview-count">4 monitored</span>
              </div>
              <div className="preview-service-list">
                {PREVIEW_SERVICES.map((svc) => (
                  <div key={svc.name} className="preview-service-row">
                    <div className="preview-service-id">
                      <span className={`preview-dot ${svc.status}`} />
                      <span className="preview-svc-name">{svc.name}</span>
                      <span className="preview-env">{svc.env}</span>
                    </div>
                    <span className={`preview-latency ${svc.status}`}>{svc.latency}</span>
                  </div>
                ))}
              </div>
            </aside>

            <div className="preview-main">
              <div className="preview-incident-card">
                <div className="preview-inc-top">
                  <div className="preview-badges">
                    <span className="preview-badge p1">P1-Critical</span>
                    <span className="preview-badge investigating">Investigating</span>
                    <span className="preview-svc-ref">auth-gateway • production</span>
                  </div>
                  <span className="preview-resolve-pill">
                    <CheckCircle2 size={12} />
                    Resolve
                  </span>
                </div>

                <h3 className="preview-inc-title">
                  JWT Signature Verification Spike &amp; 502s on /api/auth/me
                </h3>

                <div className="preview-runbook">
                  <div className="preview-runbook-head">
                    <span>RUNBOOK CHECKLIST</span>
                    <span>2 / 3 completed</span>
                  </div>
                  <div className="preview-progress-track">
                    <div className="preview-progress-fill" style={{ width: '66%' }} />
                  </div>
                  <ul className="preview-steps">
                    {PREVIEW_STEPS.map((step) => (
                      <li key={step.label} className={step.done ? 'done' : ''}>
                        <span className="preview-checkbox">
                          {step.done && <Check size={10} strokeWidth={3} />}
                        </span>
                        <span>{step.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="preview-uri-bar">
                <Terminal size={13} />
                <code>POST /api/webhooks/connect</code>
                <span className="preview-uri-tag">HMAC-SHA256 verified</span>
              </div>
            </div>
          </div>
        </section>

        {/* Bento Capabilities Grid */}
        <section id="capabilities" className="landing-grid" aria-label="Core capabilities">
          <article className="glass-card">
            <div className="glass-card-top">
              <div className="glass-icon-wrap">
                <Radio size={18} className="glass-icon" />
              </div>
              <span className="glass-meta">60s interval</span>
            </div>
            <h3>Automated Health Pinger</h3>
            <p>
              Monitors live URLs every 60 seconds, tracks latency in ms, and auto-opens or resolves
              incidents on recovery.
            </p>
          </article>

          <article className="glass-card">
            <div className="glass-card-top">
              <div className="glass-icon-wrap">
                <KeyRound size={18} className="glass-icon" />
              </div>
              <span className="glass-meta">.env + HMAC</span>
            </div>
            <h3>Connection URI Webhooks</h3>
            <p>
              Each service generates a unique API key, <code>.env</code> snippet, and AI agent prompt
              for instant error reporting.
            </p>
          </article>

          <article className="glass-card">
            <div className="glass-card-top">
              <div className="glass-icon-wrap">
                <Sparkles size={18} className="glass-icon" />
              </div>
              <span className="glass-meta">Auto-sync</span>
            </div>
            <h3>AI Runbook Checklists</h3>
            <p>
              Suggests targeted remediation steps by severity and syncs service health automatically
              as incidents resolve.
            </p>
          </article>
        </section>

        {/* Bottom CTA Strip */}
        <section id="workflow" className="landing-cta-strip">
          <div className="landing-cta-strip-copy">
            <ShieldCheck size={18} className="glass-icon" style={{ marginBottom: 0 }} />
            <div>
              <strong>Ready to centralize your incident triage?</strong>
              <span>Jump straight into the live dashboard or explore with a demo account.</span>
            </div>
          </div>
          <button type="button" className="landing-pill-btn" onClick={onEnterDashboard}>
            Launch Dashboard
            <ArrowRight size={14} />
          </button>
        </section>
      </main>
    </div>
  );
}
