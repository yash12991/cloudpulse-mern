import { Router } from 'express';
import {
  getIncidents,
  getIncidentStats,
  createIncident,
  updateIncident,
  deleteIncident,
  toggleRunbookStep,
  generateRunbookSuggestions,
} from '../controllers/incidentController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/stats', getIncidentStats);
router.post('/suggest-runbook', generateRunbookSuggestions);
router.route('/').get(getIncidents).post(createIncident);
router.route('/:id').patch(updateIncident).delete(deleteIncident);
router.patch('/:id/runbook/:stepId', toggleRunbookStep);

export default router;
