import express from 'express';
import { getRun, listRuns } from '../controllers/run.controller.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = express.Router();

router.use(requireAuth);

router.route('/').get(listRuns);
router.route('/:id').get(getRun);

export default router;
