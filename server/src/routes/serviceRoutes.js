import { Router } from 'express';
import {
  getServices,
  createService,
  updateService,
  deleteService,
  triggerHealthChecks,
  connectGithubRepo,
} from '../controllers/serviceController.js';

const router = Router();

router.post('/health-check', triggerHealthChecks);
router.post('/connect-github', connectGithubRepo);
router.route('/').get(getServices).post(createService);
router.route('/:id').patch(updateService).delete(deleteService);

export default router;
