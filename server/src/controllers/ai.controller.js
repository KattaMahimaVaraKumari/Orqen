import {
  generateWorkflowFromDescription,
  WorkflowGenerationError,
} from '../services/workflowGenerator.js';

export async function generateWorkflow(req, res, next) {
  try {
    const workflow = await generateWorkflowFromDescription(req.body?.description);
    res.status(200).json({ success: true, workflow });
  } catch (error) {
    if (error instanceof WorkflowGenerationError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    next(error);
  }
}
