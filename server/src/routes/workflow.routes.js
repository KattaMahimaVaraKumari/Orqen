import express from 'express';
import {
  listWorkflows,
  getWorkflow,
  getWorkflowGraph,
  saveWorkflowGraph,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
} from '../controllers/workflow.controller.js';
import { createWorkflowRun } from '../controllers/run.controller.js';

const router = express.Router();

router.route('/').get(listWorkflows).post(createWorkflow);
router.route('/:id/graph').get(getWorkflowGraph).put(saveWorkflowGraph);
router.route('/:id/runs').post(createWorkflowRun);
router.route('/:id').get(getWorkflow).put(updateWorkflow).delete(deleteWorkflow);

export default router;
