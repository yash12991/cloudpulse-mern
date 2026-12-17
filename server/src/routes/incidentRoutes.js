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

router.get('/stats', getIncidentStats);
router.post('/suggest-runbook', requireAuth, generateRunbookSuggestions);
router.route('/').get(getIncidents).post(requireAuth, createIncident);
router.route('/:id').patch(requireAuth, updateIncident).delete(requireAuth, deleteIncident);
router.patch('/:id/runbook/:stepId', requireAuth, toggleRunbookStep);

export default router;
