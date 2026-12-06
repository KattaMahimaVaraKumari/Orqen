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
import { generateWorkflow } from '../controllers/ai.controller.js';
import {
  aiGenerationRateLimit,
  runCreationRateLimit,
  workflowWriteRateLimit,
} from '../middleware/rateLimit.js';

const router = express.Router();

router.get('/', listWorkflows);
router.post('/', workflowWriteRateLimit, createWorkflow);
router.post('/generate', aiGenerationRateLimit, generateWorkflow);
router.route('/:id/graph').get(getWorkflowGraph).put(workflowWriteRateLimit, saveWorkflowGraph);
router.route('/:id/runs').post(runCreationRateLimit, createWorkflowRun);
router.route('/:id')
  .get(getWorkflow)
  .put(workflowWriteRateLimit, updateWorkflow)
  .delete(workflowWriteRateLimit, deleteWorkflow);

export default router;
