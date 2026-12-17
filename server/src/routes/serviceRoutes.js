import { Router } from 'express';
import {
  getServices,
  createService,
  updateService,
  deleteService,
  triggerHealthChecks,
  connectGithubRepo,
} from '../controllers/serviceController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.post('/health-check', requireAuth, triggerHealthChecks);
router.post('/connect-github', requireAuth, connectGithubRepo);
router.route('/').get(getServices).post(requireAuth, createService);
router.route('/:id').patch(requireAuth, updateService).delete(requireAuth, deleteService);

export default router;
