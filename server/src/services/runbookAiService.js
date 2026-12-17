const KEYWORD_PLAYBOOKS = [
  {
    match: /redis|cache/i,
    steps: [
      'Check Redis node health, memory usage, and eviction rate',
      'Inspect connection pool timeouts and active client count',
      'Verify failover/replication lag and flush stale sockets if needed',
    ],
  },
  {
    match: /db|mongo|postgres|sql|database|query/i,
    steps: [
      'Check database CPU, IOPS, and active connection count',
      'Inspect slow query logs and missing indexes',
      'Verify connection string, network access, and replica health',
    ],
  },
  {
    match: /tls|ssl|cert|domain|dns/i,
    steps: [
      'Check certificate expiration date and ACME renewal logs',
      'Verify DNS A/CNAME/TXT propagation across resolvers',
      'Reload ingress/reverse proxy after confirming valid cert chain',
    ],
  },
  {
    match: /5\d\d|outage|down|crash|timeout|latency/i,
    steps: [
      'Check recent deployments and roll back if error rate spiked after release',
      'Inspect service logs and CPU/memory saturation on host/pods',
      'Verify downstream dependencies and health endpoint returns HTTP 200',
    ],
  },
];

const DEFAULT_STEPS = [
  'Check application logs around the incident start timestamp',
  'Verify recent configuration or code deployments',
  'Confirm service health endpoint and monitor error rate recovery',
];

function buildFallbackSteps(title, description, severity) {
  const text = `${title} ${description}`;
  const matched = KEYWORD_PLAYBOOKS.find((p) => p.match.test(text));
  const steps = matched ? [...matched.steps] : [...DEFAULT_STEPS];
  if (severity === 'P1-Critical') {
    steps.unshift('Notify on-call owner and post initial status update');
  }
  return steps;
}

/**
 * Generate remediation runbook steps using an OpenAI-compatible LLM when
 * LLM_API_KEY is configured, or fall back to domain-specific DevOps playbooks.
 */
export async function suggestRunbookSteps({ title, description = '', severity = 'P3-Medium' }) {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) {
    return { steps: buildFallbackSteps(title, description, severity), source: 'playbook' };
  }

  try {
    const endpoint = process.env.LLM_API_URL || 'https://api.openai.com/v1/chat/completions';
    const model = process.env.LLM_MODEL || 'gpt-4o-mini';

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'Return ONLY a JSON array of 3-5 concise DevOps incident remediation steps (strings). No markdown.',
          },
          {
            role: 'user',
            content: `Severity: ${severity}\nTitle: ${title}\nDescription: ${description}`,
          },
        ],
      }),
    });

    if (!res.ok) {
      return { steps: buildFallbackSteps(title, description, severity), source: 'playbook' };
    }

    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content?.trim() || '[]';
    const parsed = JSON.parse(raw);
    const cleaned = Array.isArray(parsed)
      ? parsed.filter((s) => typeof s === 'string' && s.trim()).slice(0, 6)
      : [];

    if (cleaned.length === 0) {
      return { steps: buildFallbackSteps(title, description, severity), source: 'playbook' };
    }
    return { steps: cleaned, source: 'llm' };
  } catch {
    return { steps: buildFallbackSteps(title, description, severity), source: 'playbook' };
  }
}
