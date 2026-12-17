const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';

async function request(path, options = {}) {
  const token = localStorage.getItem('cloudpulse_token');
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.message || `Request failed (${res.status})`);
    error.status = res.status;
    if (res.status === 401 && token && !path.startsWith('/auth/')) {
      localStorage.removeItem('cloudpulse_token');
      localStorage.removeItem('cloudpulse_user');
      window.dispatchEvent(new Event('cloudpulse:unauthorized'));
    }
    throw error;
  }
  return data;
}

export const api = {
  login: (payload) => request('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  register: (payload) => request('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/auth/me'),

  getServices: () => request('/services'),
  createService: (payload) =>
    request('/services', { method: 'POST', body: JSON.stringify(payload) }),
  connectGithubRepo: (payload) =>
    request('/services/connect-github', { method: 'POST', body: JSON.stringify(payload) }),
  runHealthChecks: () => request('/services/health-check', { method: 'POST' }),
  deleteService: (id) => request(`/services/${id}`, { method: 'DELETE' }),

  getStats: () => request('/incidents/stats'),
  getIncidents: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val && val !== 'All') query.set(key, val);
    });
    const qs = query.toString();
    return request(`/incidents${qs ? `?${qs}` : ''}`);
  },
  createIncident: (payload) =>
    request('/incidents', { method: 'POST', body: JSON.stringify(payload) }),
  suggestRunbook: (payload) =>
    request('/incidents/suggest-runbook', { method: 'POST', body: JSON.stringify(payload) }),
  updateIncident: (id, payload) =>
    request(`/incidents/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  toggleRunbookStep: (incidentId, stepId, completed) =>
    request(`/incidents/${incidentId}/runbook/${stepId}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed }),
    }),
  deleteIncident: (id) => request(`/incidents/${id}`, { method: 'DELETE' }),
};
