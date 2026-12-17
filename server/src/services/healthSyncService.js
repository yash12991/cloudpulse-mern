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

  return Service.findByIdAndUpdate(serviceId, { status }, { new: true });
}
