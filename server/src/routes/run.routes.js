import express from 'express';
import { getRun, listRuns } from '../controllers/run.controller.js';

const router = express.Router();

router.route('/').get(listRuns);
router.route('/:id').get(getRun);

export default router;
