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
import { rejectDemoDestructiveOperation } from '../middleware/demoGuards.js';

const router = express.Router();

router.route('/').get(listWorkflows).post(workflowWriteRateLimit, createWorkflow);
router.post('/generate', aiGenerationRateLimit, generateWorkflow);
router.route('/:id/graph').get(getWorkflowGraph).put(workflowWriteRateLimit, saveWorkflowGraph);
router.route('/:id/runs').post(runCreationRateLimit, createWorkflowRun);
router.route('/:id')
  .get(getWorkflow)
  .put(workflowWriteRateLimit, updateWorkflow)
  .delete(workflowWriteRateLimit, rejectDemoDestructiveOperation, deleteWorkflow);

export default router;
