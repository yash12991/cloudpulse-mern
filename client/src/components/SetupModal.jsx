import { useState } from 'react';
import { Check, Copy, Key, Link2, Terminal } from 'lucide-react';

export default function SetupModal({ service, onClose }) {
  const [copiedField, setCopiedField] = useState('');

  if (!service) return null;

  const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';
  const webhookUrl = `${apiBase}/webhooks/alert`;
  const slug = service.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'service';
  const parsedUrl = new URL(webhookUrl);
  const connectionUri = `${parsedUrl.protocol}//${slug}:${service.apiKey || 'cp_live_key'}@${parsedUrl.host}${parsedUrl.pathname}`;

  const envSnippet = `CLOUDPULSE_URI=${connectionUri}
CLOUDPULSE_WEBHOOK_URL=${webhookUrl}
CLOUDPULSE_API_KEY=${service.apiKey || ''}`;

  const agentPrompt = `Add CloudPulse error monitoring to this project using CLOUDPULSE_URI from .env:
CLOUDPULSE_URI=${connectionUri}

1. Add a GET /api/health endpoint returning HTTP 200 { "status": "ok" }.
2. In the global error handler (5xx / unhandled errors), parse CLOUDPULSE_URI (username=service, password=apiKey) and POST to its origin+pathname with header "Authorization: Basic <base64(username:password)>" (or "x-api-key: <password>") and JSON body: { "title": "<error summary>", "description": "<error message>", "severity": "P1-Critical" }.`;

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

        <div className="notes-grid">
          <div className="form-group">
            <label>Username (Service Slug)</label>
            <input type="text" readOnly value={slug} />
          </div>
          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Key size={13} /> Password (API Key)
              </label>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                onClick={() => copyText('key', service.apiKey || '')}
              >
                {copiedField === 'key' ? <Check size={12} /> : <Copy size={12} />}
                {copiedField === 'key' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <input type="text" readOnly value={service.apiKey || 'Re-seed to generate key'} />
          </div>
        </div>

        <div className="form-group">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <Link2 size={13} /> Connection URI (MongoDB-style)
            </label>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => copyText('uri', connectionUri)}
            >
              {copiedField === 'uri' ? <Check size={13} /> : <Copy size={13} />}
              {copiedField === 'uri' ? 'Copied' : 'Copy URI'}
            </button>
          </div>
          <input
            type="text"
            readOnly
            value={connectionUri}
            style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.78rem' }}
          />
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
              {copiedField === 'env' ? 'Copied' : 'Copy .env'}
            </button>
          </div>
          <textarea
            rows={3}
            readOnly
            value={envSnippet}
            style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.76rem' }}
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
          <textarea rows={5} readOnly value={agentPrompt} style={{ fontSize: '0.79rem' }} />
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
