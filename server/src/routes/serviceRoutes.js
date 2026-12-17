import { Router } from 'express';
import {
  getServices,
  createService,
  updateService,
  deleteService,
  triggerHealthChecks,
} from '../controllers/serviceController.js';

const router = Router();

router.post('/health-check', triggerHealthChecks);
router.route('/').get(getServices).post(createService);
router.route('/:id').patch(updateService).delete(deleteService);

export default router;
