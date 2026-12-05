import Workflow from '../models/workflow.model.js';
import Run from '../models/run.model.js';
import DemoUsage from '../models/demoUsage.model.js';
import { DEMO_LIMITS, isDemoMode } from '../config/demoMode.js';

const USAGE_ID = 'public-demo';
const RESOURCE_FIELDS = Object.freeze({
  workflows: 'workflows',
  runs: 'runs',
});

export class DemoLimitError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = 'DemoLimitError';
    this.statusCode = statusCode;
  }
}

export async function initializeDemoLimits() {
  if (!isDemoMode()) return;
  if (await DemoUsage.exists({ _id: USAGE_ID })) return;

  const [workflows, runs] = await Promise.all([
    Workflow.countDocuments(),
    Run.countDocuments(),
  ]);
  try {
    await DemoUsage.updateOne(
      { _id: USAGE_ID },
      { $setOnInsert: { workflows, runs } },
      { upsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    if (!await DemoUsage.exists({ _id: USAGE_ID })) throw error;
  }
}

export async function reserveDemoResource(resource) {
  if (!isDemoMode()) return;

  const field = RESOURCE_FIELDS[resource];
  if (!field) throw new Error('Unknown demo quota resource');
  await initializeDemoLimits();

  const usage = await DemoUsage.findOneAndUpdate(
    { _id: USAGE_ID, [field]: { $lt: DEMO_LIMITS[resource] } },
    { $inc: { [field]: 1 } },
    { new: true }
  );
  if (usage) return;

  const existingUsage = await DemoUsage.exists({ _id: USAGE_ID });
  if (!existingUsage) {
    throw new DemoLimitError('Demo limits are temporarily unavailable.', 503);
  }
  throw new DemoLimitError(
    resource === 'workflows'
      ? 'This shared demo workspace has reached its workflow limit.'
      : 'This shared demo workspace has reached its run limit.',
    429
  );
}
