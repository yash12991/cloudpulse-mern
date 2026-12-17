import { Router } from 'express';
import {
  getIncidents,
  getIncidentStats,
  createIncident,
  updateIncident,
  deleteIncident,
  toggleRunbookStep,
} from '../controllers/incidentController.js';

const router = Router();

router.get('/stats', getIncidentStats);
router.route('/').get(getIncidents).post(createIncident);
router.route('/:id').patch(updateIncident).delete(deleteIncident);
router.patch('/:id/runbook/:stepId', toggleRunbookStep);

export default router;
