import { Router } from 'express';
import {
  getServices,
  createService,
  updateService,
  deleteService,
} from '../controllers/serviceController.js';

const router = Router();

router.route('/').get(getServices).post(createService);
router.route('/:id').patch(updateService).delete(deleteService);

export default router;
