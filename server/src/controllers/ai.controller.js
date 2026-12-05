import {
  generateWorkflowFromDescription,
  WorkflowGenerationError,
} from '../services/workflowGenerator.js';

export async function generateWorkflow(req, res, next) {
  console.info('[AI Workflow Generation] Request started');
  try {
    const workflow = await generateWorkflowFromDescription(req.body?.description);
    console.info('[AI Workflow Generation] Request completed; status=200');
    res.status(200).json({ success: true, workflow });
  } catch (error) {
    if (error instanceof WorkflowGenerationError) {
      console.warn(`[AI Workflow Generation] Request failed; status=${error.statusCode}`);
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[AI Workflow Generation] Request failed; status=500');
    next(error);
  }
}
