import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Plus, Server, Search } from 'lucide-react';
import { api } from './api/client';
import IncidentModal from './components/IncidentModal';
import ServiceModal from './components/ServiceModal';
import IncidentCard from './components/IncidentCard';

export default function App() {
  const [services, setServices] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    open: 0,
    investigating: 0,
    resolved: 0,
    p1Active: 0,
    degradedServices: 0,
  });

  const [filters, setFilters] = useState({
    status: 'All',
    severity: 'All',
    service: 'All',
    search: '',
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showIncidentModal, setShowIncidentModal] = useState(false);
  const [showServiceModal, setShowServiceModal] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      setError('');
      const [servicesData, incidentsData, statsData] = await Promise.all([
        api.getServices(),
        api.getIncidents(filters),
        api.getStats(),
      ]);
      setServices(servicesData);
      setIncidents(incidentsData);
      setStats(statsData);
    } catch (err) {
      setError(err.message || 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleCreateService = async (payload) => {
    await api.createService(payload);
    await loadDashboard();
  };

  const handleDeleteService = async (id) => {
    try {
      setError('');
      await api.deleteService(id);
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreateIncident = async (payload) => {
    await api.createIncident(payload);
    await loadDashboard();
  };

  const handleUpdateIncident = async (id, payload) => {
    try {
      setError('');
      await api.updateIncident(id, payload);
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
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <Activity size={24} className="brand-icon" />
          <div>
            <h1>CloudPulse</h1>
            <p>Incident &amp; Runbook Tracker</p>
          </div>
        </div>

        <div className="topbar-actions">
          <button type="button" className="btn-secondary" onClick={() => setShowServiceModal(true)}>
            <Server size={16} />
            Register Service
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowIncidentModal(true)}
            disabled={services.length === 0}
            title={services.length === 0 ? 'Register a service first' : 'Report a new incident'}
          >
            <Plus size={16} />
            Report Incident
          </button>
        </div>
      </header>

      {error && (
        <div className="error-banner global-error" role="alert">
          {error}
        </div>
      )}

      <section className="stats-grid" aria-label="Operational summary">
        <div className="stat-card">
          <span className="stat-label">Active Incidents</span>
          <strong className="stat-value">{stats.open + stats.investigating}</strong>
          <span className="stat-sub">{stats.open} Open · {stats.investigating} Investigating</span>
        </div>
        <div className="stat-card alert">
          <span className="stat-label">Active P1-Critical</span>
          <strong className="stat-value">{stats.p1Active}</strong>
          <span className="stat-sub">Immediate response required</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Degraded / Outage Services</span>
          <strong className="stat-value">{stats.degradedServices}</strong>
          <span className="stat-sub">Out of {services.length} monitored</span>
        </div>
        <div className="stat-card ok">
          <span className="stat-label">Resolved Incidents</span>
          <strong className="stat-value">{stats.resolved}</strong>
          <span className="stat-sub">{stats.total} total logged</span>
        </div>
      </section>

      <main className="main-grid">
        <aside className="services-panel">
          <div className="panel-header">
            <h2>Service Health</h2>
            <span className="count-pill">{services.length}</span>
          </div>

          {services.length === 0 ? (
            <p className="empty-state">No services registered yet. Add your first service to start tracking.</p>
          ) : (
            <ul className="service-list">
              {services.map((svc) => (
                <li key={svc._id} className="service-item">
                  <div className="service-info">
                    <div className="service-name-row">
                      <span className={`health-dot ${svc.status.toLowerCase()}`} />
                      <strong>{svc.name}</strong>
                    </div>
                    <span className="service-sub">
                      {svc.environment} · {svc.ownerTeam}
                    </span>
                  </div>
                  <div className="service-right">
                    <span className={`health-badge ${svc.status.toLowerCase()}`}>{svc.status}</span>
                    {svc.activeIncidentCount === 0 && (
                      <button
                        type="button"
                        className="text-delete"
                        onClick={() => handleDeleteService(svc._id)}
                        title="Delete service"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="incidents-panel">
          <div className="filter-bar">
            <div className="search-box">
              <Search size={16} />
              <input
                type="text"
                placeholder="Search incidents or root cause..."
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              />
            </div>

            <select
              aria-label="Filter by status"
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
            >
              <option value="All">All Statuses</option>
              <option value="Open">Open</option>
              <option value="Investigating">Investigating</option>
              <option value="Resolved">Resolved</option>
            </select>

            <select
              aria-label="Filter by severity"
              value={filters.severity}
              onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value }))}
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
              onChange={(e) => setFilters((f) => ({ ...f, service: e.target.value }))}
            >
              <option value="All">All Services</option>
              {services.map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </select>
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
                  onDelete={handleDeleteIncident}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <IncidentModal
        isOpen={showIncidentModal}
        onClose={() => setShowIncidentModal(false)}
        services={services}
        onCreate={handleCreateIncident}
      />

      <ServiceModal
        isOpen={showServiceModal}
        onClose={() => setShowServiceModal(false)}
        onCreate={handleCreateService}
      />
    </div>
  );
}
