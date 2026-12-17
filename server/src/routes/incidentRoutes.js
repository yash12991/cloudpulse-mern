import { Router } from 'express';
import {
  getIncidents,
  getIncidentStats,
  createIncident,
  updateIncident,
  deleteIncident,
} from '../controllers/incidentController.js';

const router = Router();

router.get('/stats', getIncidentStats);
router.route('/').get(getIncidents).post(createIncident);
router.route('/:id').patch(updateIncident).delete(deleteIncident);

export default router;
