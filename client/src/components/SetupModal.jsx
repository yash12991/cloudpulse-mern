import { useState } from 'react';
import { Check, Copy, Key, Terminal } from 'lucide-react';

export default function SetupModal({ service, onClose }) {
  const [copiedField, setCopiedField] = useState('');

  if (!service) return null;

  const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';
  const webhookUrl = `${apiBase}/webhooks/alert`;

  const envSnippet = `CLOUDPULSE_WEBHOOK_URL=${webhookUrl}
CLOUDPULSE_API_KEY=${service.apiKey || ''}
CLOUDPULSE_SERVICE_NAME=${service.name}`;

  const agentPrompt = `Add CloudPulse error monitoring to this project using these environment variables from .env:
- CLOUDPULSE_WEBHOOK_URL=${webhookUrl}
- CLOUDPULSE_API_KEY=${service.apiKey || ''}

1. Add a GET /api/health endpoint returning HTTP 200 { status: "ok" }.
2. In the global error handler (or unhandledRejection/5xx middleware), send a POST request to CLOUDPULSE_WEBHOOK_URL with header "x-api-key: $CLOUDPULSE_API_KEY" and JSON body: { "title": "<error summary>", "description": "<error message>", "severity": "P1-Critical" }.`;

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
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="setup-modal-title">
        <h2 id="setup-modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Terminal size={18} />
          Setup Project: {service.name}
        </h2>

        <div className="form-group">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <Key size={13} /> Service API Key
            </label>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => copyText('key', service.apiKey || '')}
            >
              {copiedField === 'key' ? <Check size={13} /> : <Copy size={13} />}
              {copiedField === 'key' ? ' Copied' : ' Copy Key'}
            </button>
          </div>
          <input type="text" readOnly value={service.apiKey || 'Re-seed or create service to generate key'} />
        </div>

        <div className="form-group">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label>1. Paste into your target project&apos;s .env</label>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => copyText('env', envSnippet)}
            >
              {copiedField === 'env' ? <Check size={13} /> : <Copy size={13} />}
              {copiedField === 'env' ? ' Copied' : ' Copy .env'}
            </button>
          </div>
          <textarea rows={3} readOnly value={envSnippet} style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.78rem' }} />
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
              {copiedField === 'prompt' ? ' Copied' : ' Copy Prompt'}
            </button>
          </div>
          <textarea rows={6} readOnly value={agentPrompt} style={{ fontSize: '0.8rem' }} />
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
