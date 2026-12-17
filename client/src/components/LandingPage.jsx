import { Activity, ArrowRight, KeyRound, Radio, Sparkles } from 'lucide-react';

export default function LandingPage({ onEnterDashboard, onOpenAuth }) {
  return (
    <div className="landing-shell">
      <nav className="landing-nav">
        <div className="brand">
          <div className="brand-logo" style={{ padding: 0, border: 'none', background: 'none' }}>
            <img src="/favicon.svg" alt="CloudPulse" width={36} height={36} />
          </div>
          <span className="landing-brand-name">CloudPulse</span>
        </div>

        <div className="landing-nav-actions">
          <button type="button" className="btn-ghost" onClick={onOpenAuth}>
            Sign In
          </button>
          <button type="button" className="landing-pill-btn" onClick={onEnterDashboard}>
            Open Dashboard
          </button>
        </div>
      </nav>

      <main className="landing-hero">
        <span className="landing-eyebrow">REAL-TIME INCIDENT &amp; RUNBOOK PLATFORM</span>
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
          <button type="button" className="btn-secondary" onClick={onOpenAuth}>
            Demo Sign In
          </button>
        </div>

        <section className="landing-grid" aria-label="Core capabilities">
          <article className="glass-card">
            <Radio size={20} className="glass-icon" />
            <h3>Automated Health Pinger</h3>
            <p>
              Monitors live URLs every 60 seconds, tracks latency in ms, and auto-opens or resolves
              incidents on recovery.
            </p>
          </article>

          <article className="glass-card">
            <KeyRound size={20} className="glass-icon" />
            <h3>Connection URI Webhooks</h3>
            <p>
              Each service generates a unique API key, <code>.env</code> snippet, and AI agent prompt
              for instant error reporting.
            </p>
          </article>

          <article className="glass-card">
            <Sparkles size={20} className="glass-icon" />
            <h3>AI Runbook Checklists</h3>
            <p>
              Suggests targeted remediation steps by severity and syncs service health automatically
              as incidents resolve.
            </p>
          </article>
        </section>
      </main>
    </div>
  );
}
