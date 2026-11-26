import express from 'express';
import {
  listWorkflows,
  getWorkflow,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
} from '../controllers/workflow.controller.js';

const router = express.Router();

router.route('/').get(listWorkflows).post(createWorkflow);
router.route('/:id').get(getWorkflow).put(updateWorkflow).delete(deleteWorkflow);

export default router;
