import Service from '../models/Service.js';
import Incident from '../models/Incident.js';

/**
 * List all services along with their active incident counts.
 */
export async function getServices(req, res, next) {
  try {
    const services = await Service.find().sort({ name: 1 }).lean();
    const activeCounts = await Incident.aggregate([
      { $match: { status: { $ne: 'Resolved' } } },
      { $group: { _id: '$service', count: { $sum: 1 } } },
    ]);

    const countMap = new Map(activeCounts.map((item) => [item._id.toString(), item.count]));
    const enriched = services.map((service) => ({
      ...service,
      activeIncidentCount: countMap.get(service._id.toString()) || 0,
    }));

    return res.json(enriched);
  } catch (err) {
    return next(err);
  }
}

/**
 * Create a new monitored service.
 */
export async function createService(req, res, next) {
  try {
    const { name, environment, ownerTeam } = req.body;
    const service = await Service.create({ name, environment, ownerTeam });
    return res.status(201).json({ ...service.toObject(), activeIncidentCount: 0 });
  } catch (err) {
    return next(err);
  }
}

/**
 * Update a service's metadata.
 */
export async function updateService(req, res, next) {
  try {
    const { name, environment, ownerTeam } = req.body;
    const service = await Service.findByIdAndUpdate(
      req.params.id,
      { name, environment, ownerTeam },
      { new: true, runValidators: true }
    );

    if (!service) {
      return res.status(404).json({ message: 'Service not found' });
    }

    return res.json(service);
  } catch (err) {
    return next(err);
  }
}

/**
 * Delete a service if it has no associated incidents.
 */
export async function deleteService(req, res, next) {
  try {
    const linkedIncidents = await Incident.countDocuments({ service: req.params.id });
    if (linkedIncidents > 0) {
      return res.status(400).json({
        message: 'Cannot delete a service with existing incidents. Delete its incidents first.',
      });
    }

    const deleted = await Service.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'Service not found' });
    }

    return res.json({ message: 'Service deleted', id: req.params.id });
  } catch (err) {
    return next(err);
  }
}
