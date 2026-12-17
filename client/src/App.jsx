import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Flame,
  HelpCircle,
  Key,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { api } from './api/client';
import IncidentModal from './components/IncidentModal';
import ServiceModal from './components/ServiceModal';
import AuthModal from './components/AuthModal';
import SetupModal from './components/SetupModal';
import LandingPage from './components/LandingPage';
import IncidentCard from './components/IncidentCard';
import HelpModal from './components/HelpModal';

const DEFAULT_FILTERS = {
  status: 'All',
  severity: 'All',
  service: 'All',
  search: '',
  page: 1,
};

export default function App() {
  const [services, setServices] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [stats, setStats] = useState({
    total: 0,
    open: 0,
    investigating: 0,
    resolved: 0,
    p1Active: 0,
    degradedServices: 0,
  });

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [showIncidentModal, setShowIncidentModal] = useState(false);
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(
    () => localStorage.getItem('cloudpulse_onboarding_dismissed') === '1'
  );
  const [setupService, setSetupService] = useState(null);
  const dashboardRequestId = useRef(0);
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(() => Boolean(localStorage.getItem('cloudpulse_token')));

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  const loadDashboard = useCallback(async () => {
    const requestId = ++dashboardRequestId.current;
    try {
      const [servicesData, incidentsData, statsData] = await Promise.all([
        api.getServices(),
        api.getIncidents(filters),
        api.getStats(),
      ]);
      if (requestId !== dashboardRequestId.current) return;
      setError('');
      setServices(servicesData);
      setIncidents(incidentsData.incidents || []);
      setPagination({
        page: incidentsData.page || 1,
        totalPages: incidentsData.totalPages || 1,
        total: incidentsData.total ?? 0,
      });
      setStats(statsData);
    } catch (err) {
      if (requestId === dashboardRequestId.current) {
        setError(err.message || 'Failed to load dashboard data.');
        if (err.status === 401) setUser(null);
      }
    } finally {
      if (requestId === dashboardRequestId.current) setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('cloudpulse_token');
    if (!token) {
      setAuthChecking(false);
      return undefined;
    }
    api.me()
      .then(({ user: currentUser }) => {
        if (active) {
          setUser(currentUser);
          localStorage.setItem('cloudpulse_user', JSON.stringify(currentUser));
        }
      })
      .catch(() => {
        localStorage.removeItem('cloudpulse_token');
        localStorage.removeItem('cloudpulse_user');
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null);
      setServices([]);
      setIncidents([]);
      setStats({ total: 0, open: 0, investigating: 0, resolved: 0, p1Active: 0, degradedServices: 0 });
      setError('Your session expired. Please sign in again.');
      setShowAuthModal(false);
    };
    window.addEventListener('cloudpulse:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('cloudpulse:unauthorized', handleUnauthorized);
  }, []);

  useEffect(() => {
    if (user && !authChecking) loadDashboard();
    if (!user && !authChecking) {
      setServices([]);
      setIncidents([]);
      setLoading(false);
      return undefined;
    }
    if (!user) return undefined;

    const interval = setInterval(() => {
      loadDashboard();
    }, 15000);
    return () => clearInterval(interval);
  }, [user, authChecking, loadDashboard]);

  const handleAuthSuccess = async (mode, payload) => {
    const data = mode === 'login' ? await api.login(payload) : await api.register(payload);
    localStorage.setItem('cloudpulse_token', data.token);
    localStorage.setItem('cloudpulse_user', JSON.stringify(data.user));
    setLoading(true);
    setError('');
    setUser(data.user);
    showToast(`Signed in as ${data.user.name}`);
  };

  const handleLogout = () => {
    localStorage.removeItem('cloudpulse_token');
    localStorage.removeItem('cloudpulse_user');
    setUser(null);
    setServices([]);
    setIncidents([]);
    setStats({ total: 0, open: 0, investigating: 0, resolved: 0, p1Active: 0, degradedServices: 0 });
    setFilters(DEFAULT_FILTERS);
    showToast('Signed out');
  };

  const requireSignedIn = (action) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    action();
  };

  const handleCreateService = async (payload) => {
    const svc = await api.createService(payload);
    await loadDashboard();
    setSetupService(svc);
    showToast(`Project "${payload.name}" created — copy your .env & AI prompt`);
  };

  const handleConnectGithub = async (payload) => {
    const svc = await api.connectGithubRepo(payload);
    await loadDashboard();
    setSetupService(svc);
    showToast(`Connected "${svc.name}" — copy your .env & AI prompt`);
  };

  const handleDeleteService = async (id, name) => {
    try {
      setError('');
      await api.deleteService(id);
      if (filters.service === id) {
        setFilters((f) => ({ ...f, service: 'All' }));
      }
      await loadDashboard();
      showToast(`Service "${name}" removed`);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRunHealthChecks = async () => {
    setCheckingHealth(true);
    try {
      setError('');
      const res = await api.runHealthChecks();
      await loadDashboard();
      const failed = res.results.filter((r) => !r.ok).length;
      showToast(
        failed > 0
          ? `Checked ${res.checked} endpoints (${failed} failing)`
          : `Checked ${res.checked} endpoints — all healthy`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleCreateIncident = async (payload) => {
    await api.createIncident(payload);
    await loadDashboard();
    showToast('Incident reported & service health synced');
  };

  const handleUpdateIncident = async (id, payload) => {
    try {
      setError('');
      await api.updateIncident(id, payload);
      await loadDashboard();
      showToast(
        payload.status === 'Resolved'
          ? 'Incident resolved & service health updated'
          : 'Incident updated'
      );
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  const handleToggleStep = async (incidentId, stepId, completed) => {
    try {
      setError('');
      await api.toggleRunbookStep(incidentId, stepId, completed);
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteIncident = async (id) => {
    try {
      setError('');
      await api.deleteIncident(id);
      await loadDashboard();
      showToast('Incident deleted & service health synced');
    } catch (err) {
      setError(err.message);
    }
  };

  const hasOutage = services.some((s) => s.status === 'Outage');
  const hasDegraded = services.some((s) => s.status === 'Degraded');
  const systemState = hasOutage ? 'outage' : hasDegraded ? 'degraded' : 'operational';
  const systemLabel = hasOutage
    ? 'Critical Outage Active'
    : hasDegraded
      ? 'Partial Degradation'
      : 'All Systems Operational';

  const operationalCount = services.filter((s) => s.status === 'Operational').length;
  const degradedCount = services.filter((s) => s.status === 'Degraded').length;
  const outageCount = services.filter((s) => s.status === 'Outage').length;
  const healthPct = services.length > 0 ? Math.round((operationalCount / services.length) * 100) : 100;

  const hasActiveFilters =
    filters.status !== 'All' ||
    filters.severity !== 'All' ||
    filters.service !== 'All' ||
    filters.search.trim() !== '';

  const statusTabs = [
    { key: 'All', label: 'All', count: stats.total },
    { key: 'Open', label: 'Open', count: stats.open },
    { key: 'Investigating', label: 'Investigating', count: stats.investigating },
    { key: 'Resolved', label: 'Resolved', count: stats.resolved },
  ];

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadDashboard();
      showToast('Dashboard refreshed.');
    } finally {
      setRefreshing(false);
    }
  };

  if (authChecking) {
    return <div className="auth-gate"><div className="auth-gate-card">Checking your session…</div></div>;
  }

  if (!user) {
    return (
      <>
        {error && (
          <div className="error-banner" style={{ maxWidth: 1200, margin: '16px auto 0' }} role="alert">
            {error}
          </div>
        )}
        <LandingPage
          onEnterDashboard={() => setShowAuthModal(true)}
          onOpenAuth={() => setShowAuthModal(true)}
        />
        {showAuthModal && (
          <AuthModal
            isOpen
            onClose={() => setShowAuthModal(false)}
            onSuccess={handleAuthSuccess}
          />
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      <div className="glass-mesh" aria-hidden="true" />

      <header className="topbar">
        <div className="brand">
          <div className="brand-logo" style={{ padding: 0, border: 'none', background: 'none' }}>
            <img src="/favicon.svg" alt="CloudPulse" width={34} height={34} />
          </div>
          <div className="jira-breadcrumb">
            <span className="jira-project-name">CloudPulse</span>
            <span className="jira-sep">/</span>
            <h1>Incident Ops</h1>
          </div>
        </div>

        <div className="topbar-right">
          <div className={`system-banner ${systemState}`}>
            <span className="pulse-dot" />
            {systemLabel}
          </div>

          <div className="topbar-actions">
            {user ? (
              <button type="button" className="btn-ghost" onClick={handleLogout} title="Sign out">
                <LogOut size={15} />
                {user.name}
              </button>
            ) : (
              <button type="button" className="btn-secondary" onClick={() => setShowAuthModal(true)}>
                <LogIn size={16} />
                Sign In
              </button>
            )}
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setShowHelpModal(true)}
              title="How to use CloudPulse"
            >
              <HelpCircle size={15} />
              Help
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleRefresh}
              disabled={refreshing || loading}
              title="Refresh incidents and service health"
            >
              <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => requireSignedIn(handleRunHealthChecks)}
              disabled={checkingHealth || services.length === 0}
              title="Ping all services with a Health Check URL"
            >
              <Activity size={15} />
              {checkingHealth ? 'Checking…' : 'Health Check'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => requireSignedIn(() => setShowServiceModal(true))}
            >
              <Server size={15} />
              Register Service
            </button>
            <button
              type="button"
              className="btn-primary jira-create-btn"
              onClick={() => requireSignedIn(() => setShowIncidentModal(true))}
              disabled={services.length === 0}
              title={services.length === 0 ? 'Register a service first' : 'Create a new incident'}
            >
              <Plus size={15} />
              Create
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {!loading && services.length === 0 && !onboardingDismissed && (
        <section className="onboarding-banner" aria-label="Getting started">
          <div className="onboarding-copy">
            <strong>Welcome to CloudPulse — Get started in 3 steps</strong>
            <div className="onboarding-steps-inline">
              <span>1. Register your service</span>
              <span>→</span>
              <span>2. Copy Connection URI (.env) via Setup</span>
              <span>→</span>
              <span>3. Monitor health &amp; resolve incidents</span>
            </div>
          </div>
          <div className="onboarding-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowHelpModal(true)}
            >
              <HelpCircle size={14} />
              Full Guide
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => requireSignedIn(() => setShowServiceModal(true))}
            >
              <Plus size={14} />
              Register First Service
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                localStorage.setItem('cloudpulse_onboarding_dismissed', '1');
                setOnboardingDismissed(true);
              }}
              aria-label="Dismiss getting started"
            >
              ×
            </button>
          </div>
        </section>
      )}

      <div className="jira-workspace">
        <aside className="jira-rail" aria-label="Incident queues">
          <div className="jira-rail-section">
            <span className="jira-rail-label">QUEUES</span>
            <nav className="jira-rail-nav">
              {statusTabs.map((tab) => {
                const isActive = filters.status === tab.key && filters.severity === 'All';
                return (
                  <button
                    key={tab.key}
                    type="button"
                    className={`jira-rail-item ${isActive ? 'active' : ''}`}
                    onClick={() =>
                      setFilters((f) => ({ ...f, status: tab.key, severity: 'All', page: 1 }))
                    }
                  >
                    <span>{tab.label === 'All' ? 'All Incidents' : tab.label}</span>
                    <span className="jira-rail-count">{tab.count}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className={`jira-rail-item critical ${filters.severity === 'P1-Critical' ? 'active' : ''}`}
                onClick={() =>
                  setFilters((f) => ({ ...f, status: 'All', severity: 'P1-Critical', page: 1 }))
                }
              >
                <span>P1 Critical</span>
                <span className="jira-rail-count">{stats.p1Active}</span>
              </button>
            </nav>
          </div>

          <div className="jira-rail-section">
            <span className="jira-rail-label">FLEET HEALTH</span>
            <div className="jira-rail-health">
              <div className="jira-rail-health-row">
                <span>Operational</span>
                <strong>{healthPct}%</strong>
              </div>
              {services.length > 0 && (
                <div className="fleet-bar" title={`${operationalCount} Operational, ${degradedCount} Degraded, ${outageCount} Outage`}>
                  {operationalCount > 0 && (
                    <div className="fleet-seg operational" style={{ flex: operationalCount }} />
                  )}
                  {degradedCount > 0 && (
                    <div className="fleet-seg degraded" style={{ flex: degradedCount }} />
                  )}
                  {outageCount > 0 && (
                    <div className="fleet-seg outage" style={{ flex: outageCount }} />
                  )}
                </div>
              )}
              <div className="jira-rail-sub">
                <span>{operationalCount} up</span>
                <span>{degradedCount} degraded</span>
                <span>{outageCount} outage</span>
              </div>
            </div>
          </div>
        </aside>

        <div className="jira-main">
          <section className="jira-metrics-strip" aria-label="Operational summary">
            <div className="jira-metric-pill">
              <Flame size={14} className="stat-icon" />
              <span className="jira-metric-label">Active</span>
              <strong className="jira-metric-val">{stats.open + stats.investigating}</strong>
            </div>
            <div className="jira-metric-pill alert">
              <AlertOctagon size={14} className="stat-icon" />
              <span className="jira-metric-label">P1 Critical</span>
              <strong className="jira-metric-val">{stats.p1Active}</strong>
            </div>
            <div className="jira-metric-pill">
              <Server size={14} className="stat-icon" />
              <span className="jira-metric-label">Degraded / Outage</span>
              <strong className="jira-metric-val">{stats.degradedServices}/{services.length}</strong>
            </div>
            <div className="jira-metric-pill ok">
              <ShieldCheck size={14} className="stat-icon" />
              <span className="jira-metric-label">Resolved</span>
              <strong className="jira-metric-val">{stats.resolved}</strong>
            </div>
          </section>

          <main className="main-grid">
        <aside className="services-panel">
          <div className="panel-header">
            <h2>Service Health</h2>
            <span className="count-pill">{healthPct}% Healthy</span>
          </div>

          {services.length > 0 && (
            <div className="fleet-bar" title={`${operationalCount} Operational, ${degradedCount} Degraded, ${outageCount} Outage`}>
              {operationalCount > 0 && (
                <div className="fleet-seg operational" style={{ flex: operationalCount }} />
              )}
              {degradedCount > 0 && (
                <div className="fleet-seg degraded" style={{ flex: degradedCount }} />
              )}
              {outageCount > 0 && (
                <div className="fleet-seg outage" style={{ flex: outageCount }} />
              )}
            </div>
          )}

          {services.length === 0 ? (
            <div className="empty-state">
              <p>No projects connected yet.</p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => setShowServiceModal(true)}
              >
                <Plus size={16} />
                Setup Your First Project
              </button>
            </div>
          ) : (
            <ul className="service-list">
              {services.map((svc) => {
                const isSelected = filters.service === svc._id;
                return (
                  <li
                    key={svc._id}
                    className={`service-item clickable ${isSelected ? 'selected' : ''}`}
                    onClick={() =>
                      setFilters((f) => ({
                        ...f,
                        service: f.service === svc._id ? 'All' : svc._id,
                        page: 1,
                      }))
                    }
                    title="Click to filter incidents by this service"
                  >
                    <div className="service-top-row">
                      <div className="service-name-row">
                        <span className={`health-dot ${svc.status.toLowerCase()}`} />
                        <strong>{svc.name}</strong>
                      </div>
                      <div className="service-right">
                        <span className={`health-badge ${svc.status.toLowerCase()}`}>{svc.status}</span>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            requireSignedIn(() => setSetupService(svc));
                          }}
                          title="Setup Project (.env, API Key & AI Prompt)"
                          aria-label={`Setup ${svc.name}`}
                        >
                          <Key size={12} />
                          Setup
                        </button>
                        {svc.activeIncidentCount === 0 && (
                          <button
                            type="button"
                            className="text-delete"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteService(svc._id, svc.name);
                            }}
                            title="Delete service"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="service-sub">
                      <span className="env-tag">{svc.environment}</span>
                      <span>{svc.ownerTeam}</span>
                      {svc.lastWebhookAt || svc.lastResponseTimeMs != null ? (
                        <span className="connected-pill">Connected</span>
                      ) : (
                        <span className="pending-pill">Pending Setup</span>
                      )}
                      {svc.lastResponseTimeMs != null && (
                        <span className="latency-pill">{svc.lastResponseTimeMs}ms</span>
                      )}
                    </div>
                    {svc.subServices && svc.subServices.length > 0 && (
                      <div className="subservice-row">
                        {svc.subServices.map((sub) => (
                          <span
                            key={sub.name}
                            className={`subservice-pill ${['ok', 'up', 'operational'].includes(sub.status.toLowerCase()) ? 'ok' : 'down'}`}
                          >
                            {sub.name}: {sub.status}
                          </span>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section className="incidents-panel">
          <div className="status-tabs" role="tablist" aria-label="Filter incidents by status">
            {statusTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={filters.status === tab.key}
                className={`tab-btn ${filters.status === tab.key ? 'active' : ''}`}
                onClick={() => setFilters((f) => ({ ...f, status: tab.key, page: 1 }))}
              >
                <span>{tab.label}</span>
                <span className="tab-count">{tab.count}</span>
              </button>
            ))}
          </div>

          <div className="filter-bar">
            <div className="search-box">
              <Search size={16} />
              <input
                type="text"
                placeholder="Search incidents or root cause..."
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
              />
            </div>

            <select
              aria-label="Filter by severity"
              value={filters.severity}
              onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value, page: 1 }))}
            >
              <option value="All">All Severities</option>
              <option value="P1-Critical">P1-Critical</option>
              <option value="P2-High">P2-High</option>
              <option value="P3-Medium">P3-Medium</option>
              <option value="P4-Low">P4-Low</option>
            </select>

            <select
              aria-label="Filter by service"
              value={filters.service}
              onChange={(e) => setFilters((f) => ({ ...f, service: e.target.value, page: 1 }))}
            >
              <option value="All">All Services</option>
              {services.map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setFilters(DEFAULT_FILTERS)}
              >
                Reset
              </button>
            )}
          </div>

          {loading ? (
            <div className="empty-state">Loading incidents...</div>
          ) : incidents.length === 0 ? (
            <div className="empty-state">
              {services.length === 0 ? (
                <>
                  <AlertTriangle size={28} />
                  <p>Register a service first, then log your first incident.</p>
                </>
              ) : (
                <>
                  <CheckCircle2 size={28} />
                  <p>No incidents match your current filters.</p>
                </>
              )}
            </div>
          ) : (
            <div className="incident-list">
              {incidents.map((incident) => (
                <IncidentCard
                  key={incident._id}
                  incident={incident}
                  onUpdate={handleUpdateIncident}
                  onToggleStep={handleToggleStep}
                  onDelete={handleDeleteIncident}
                />
              ))}
              {pagination.totalPages > 1 && (
                <div className="pagination-bar">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={pagination.page <= 1}
                    onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
                  >
                    Previous
                  </button>
                  <span className="pagination-info">
                    Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
          </main>
        </div>
      </div>

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={16} />
          <span>{toast}</span>
        </div>
      )}

      {showIncidentModal && (
        <IncidentModal
          isOpen={showIncidentModal}
          onClose={() => setShowIncidentModal(false)}
          services={services}
          onCreate={handleCreateIncident}
        />
      )}

      {showServiceModal && (
        <ServiceModal
          isOpen={showServiceModal}
          onClose={() => setShowServiceModal(false)}
          onCreate={handleCreateService}
          onConnectGithub={handleConnectGithub}
        />
      )}

      {showAuthModal && (
        <AuthModal
          isOpen={showAuthModal}
          onClose={() => setShowAuthModal(false)}
          onSuccess={handleAuthSuccess}
        />
      )}

      {setupService && (
        <SetupModal service={setupService} onClose={() => setSetupService(null)} />
      )}

      <HelpModal
        isOpen={showHelpModal}
        onClose={() => setShowHelpModal(false)}
        onRegisterService={() => requireSignedIn(() => setShowServiceModal(true))}
      />
    </div>
  );
}
