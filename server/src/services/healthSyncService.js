import Incident from '../models/Incident.js';
import Service from '../models/Service.js';

export async function syncServiceHealth(serviceId) {
  const activeIncidents = await Incident.find({
    service: serviceId,
    status: { $ne: 'Resolved' },
  }).select('severity');

  const status = activeIncidents.some((incident) => incident.severity === 'P1-Critical')
    ? 'Outage'
    : activeIncidents.length > 0
      ? 'Degraded'
      : 'Operational';

  const update = { status };
  if (status === 'Operational') {
    const svc = await Service.findById(serviceId).select('subServices').lean();
    if (svc?.subServices?.some((s) => !['ok', 'up', 'operational'].includes(s.status.toLowerCase()))) {
      update.subServices = svc.subServices.map((s) => ({ name: s.name, status: 'ok' }));
    }
  }

  return Service.findByIdAndUpdate(serviceId, update, { new: true });
}
