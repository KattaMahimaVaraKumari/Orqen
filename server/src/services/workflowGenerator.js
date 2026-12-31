import { GraphValidationError, validateWorkflowGraph } from './workflowGraph.js';

const SARVAM_CHAT_COMPLETIONS_URL = 'https://api.sarvam.ai/v1/chat/completions';
const MAX_DESCRIPTION_LENGTH = 2000;

const SYSTEM_PROMPT = `You generate workflow definitions for Orqen. Return only a JSON object.
For a clear request, use exactly this shape:
{"status":"ready","name":"short workflow name","description":"short description","graph":{"nodes":[],"edges":[]}}
For an unclear or unsupported request, use:
{"status":"needs_clarification","message":"one concise question or explanation"}

The graph must use Orqen's existing format. Each node has id, type, label, position {x,y}, and config.
Allowed types and config:
- trigger: {event: non-empty string, detail?: string}
- condition: {field: safe dotted path, operator: "equals"|"notEquals", value: string|number|boolean}
- action: {handler:"mock.slack.notify", channel: non-empty string, detail?: string}
- action: {handler:"mock.linear.createIssue", title: non-empty string, detail?: string}
Edges have id, source, target, optional sourceHandle ("match" or "otherwise" only for condition sources), and optional label.
Use exactly one trigger, unique node and edge IDs, finite non-negative coordinates, no cycles, and connect every node so it is reachable from the trigger. Every condition requires at least one "match" edge. Actions are terminal. Do not invent node types, handlers, integrations, capabilities, or arbitrary code. Prefer a small graph using only the behavior explicitly requested. Do not claim real Slack, Linear, GitHub, or other external work: these action handlers are mock simulations.`;

export class WorkflowGenerationError extends Error {
  constructor(message, statusCode = 502) {
    super(message);
    this.name = 'WorkflowGenerationError';
    this.statusCode = statusCode;
  }
}

function extractMessageContent(responseBody) {
  const content = responseBody?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .filter((part) => typeof part?.text === 'string')
      .map((part) => part.text)
      .join('');
  }
  return '';
}

export async function generateWorkflowFromDescription(
  description,
  {
    apiKey = process.env.SARVAM_API_KEY,
    fetchImpl = fetch,
    timeoutMs = 30000,
    logger = console,
    now = () => performance.now(),
  } = {}
) {
  if (typeof description !== 'string' || !description.trim()) {
    throw new WorkflowGenerationError('Describe the workflow you want to create.', 400);
  }
  if (description.trim().length > MAX_DESCRIPTION_LENGTH) {
    throw new WorkflowGenerationError(
      `Workflow description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.`,
      400
    );
  }
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new WorkflowGenerationError(
      'AI workflow generation is not configured. Add SARVAM_API_KEY to the server environment.',
      503
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  const startedAt = now();
  let response;
  let responseBody;
  try {
    response = await fetchImpl(SARVAM_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'api-subscription-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'sarvam-105b',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: description.trim() },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.2,
        reasoning_effort: 'low',
        max_tokens: 2048,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new WorkflowGenerationError('Sarvam could not generate a workflow. Please try again.');
    }

    try {
      responseBody = await response.json();
    } catch {
      if (controller.signal.aborted) {
        throw new WorkflowGenerationError('AI workflow generation took too long. Please try again.');
      }
      throw new WorkflowGenerationError('Sarvam returned an invalid response. Please try again.');
    }
  } catch (error) {
    const durationMs = Math.max(0, Math.round(now() - startedAt));
    const status = Number.isInteger(response?.status) ? response.status : 'unavailable';
    logger.error(`[Sarvam] Workflow generation request failed; status=${status} durationMs=${durationMs}`);
    if (error instanceof WorkflowGenerationError) throw error;
    if (controller.signal.aborted) {
      throw new WorkflowGenerationError('AI workflow generation took too long. Please try again.');
    }
    throw new WorkflowGenerationError('AI workflow generation is temporarily unavailable. Please try again.');
  } finally {
    clearTimeout(timeout);
  }
  const durationMs = Math.max(0, Math.round(now() - startedAt));
  const status = Number.isInteger(response.status) ? response.status : 'unavailable';
  logger.info(`[Sarvam] Workflow generation request succeeded; status=${status} durationMs=${durationMs}`);

  let generated;
  try {
    generated = JSON.parse(extractMessageContent(responseBody));
  } catch {
    throw new WorkflowGenerationError('Sarvam returned an invalid workflow response. Please try again.');
  }

  if (generated?.status === 'needs_clarification') {
    const message = typeof generated.message === 'string' ? generated.message.trim() : '';
    throw new WorkflowGenerationError(
      message || 'Please clarify what should trigger the workflow and what it should do.',
      422
    );
  }
  if (generated?.status !== 'ready'
    || typeof generated.name !== 'string'
    || !generated.name.trim()
    || generated.name.trim().length > 120
    || typeof generated.description !== 'string'
    || !generated.description.trim()
    || generated.description.trim().length > 500) {
    throw new WorkflowGenerationError('Sarvam did not return a complete workflow. Please try again.');
  }

  let graph;
  try {
    graph = validateWorkflowGraph(generated.graph, { validateReferences: true });
  } catch (error) {
    if (error instanceof GraphValidationError) {
      throw new WorkflowGenerationError(
        `The generated graph is invalid: ${error.message}. Try clarifying your request.`,
        422
      );
    }
    throw error;
  }

  return {
    name: generated.name.trim(),
    description: generated.description.trim(),
    graph,
  };
}
