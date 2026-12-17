import { Router } from 'express';
import {
  getServices,
  createService,
  updateService,
  deleteService,
  triggerHealthChecks,
  connectGithubRepo,
  rotateServiceApiKey,
} from '../controllers/serviceController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);

router.post('/health-check', triggerHealthChecks);
router.post('/connect-github', connectGithubRepo);
router.post('/:id/rotate-key', rotateServiceApiKey);
router.route('/').get(getServices).post(createService);
router.route('/:id').patch(updateService).delete(deleteService);

export default router;
