import { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';

export default function SetupModal({ service, onClose }) {
  const [copiedField, setCopiedField] = useState('');

  if (!service) return null;

  const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';
  const webhookUrl = `${apiBase}/webhooks/alert`;
  const slug = service.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'service';
  const parsedUrl = new URL(webhookUrl);
  const connectionUri = `${parsedUrl.protocol}//${slug}:${service.apiKey || 'cp_live_key'}@${parsedUrl.host}${parsedUrl.pathname}`;

  const envSnippet = `CLOUDPULSE_URI=${connectionUri}`;

  const agentPrompt = `Add CloudPulse monitoring to this project using CLOUDPULSE_URI from .env:

1. Add a GET /api/health endpoint returning HTTP 200 JSON:
   { "status": "ok", "service": "${slug}", "uptime": process.uptime(), "timestamp": new Date().toISOString() }
2. On startup, parse process.env.CLOUDPULSE_URI (username = service slug, password = apiKey) and send a handshake POST to its /webhooks/connect endpoint (replace /alert with /connect) with header "Authorization: Basic <base64(username:password)>".
3. In the global error handler (5xx / unhandled errors), POST to CLOUDPULSE_URI with the same Basic auth header and JSON body: { "title": "<error summary>", "description": "<error message>", "severity": "P1-Critical" }.`;

  const copyText = async (label, value) => {
    await navigator.clipboard.writeText(value);
    setCopiedField(label);
    setTimeout(() => setCopiedField(''), 1800);
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="modal-card modal-wide" role="dialog" aria-modal="true" aria-labelledby="setup-modal-title">
        <h2 id="setup-modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Terminal size={18} />
          Setup Project: {service.name}
        </h2>

        <div className="form-group">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label>1. Paste into your target project&apos;s .env</label>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => copyText('env', envSnippet)}
            >
              {copiedField === 'env' ? <Check size={13} /> : <Copy size={13} />}
              {copiedField === 'env' ? 'Copied' : 'Copy .env'}
            </button>
          </div>
          <textarea
            rows={2}
            readOnly
            value={envSnippet}
            style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.78rem', wordBreak: 'break-all' }}
          />
        </div>

        <div className="form-group">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label>2. Paste this prompt into your project&apos;s AI Agent (Code0)</label>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => copyText('prompt', agentPrompt)}
            >
              {copiedField === 'prompt' ? <Check size={13} /> : <Copy size={13} />}
              {copiedField === 'prompt' ? 'Copied' : 'Copy Prompt'}
            </button>
          </div>
          <textarea rows={7} readOnly value={agentPrompt} style={{ fontSize: '0.82rem', lineHeight: 1.5 }} />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </section>
    </div>
  );
}
