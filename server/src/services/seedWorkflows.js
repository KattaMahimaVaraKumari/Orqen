import Workflow from '../models/workflow.model.js';
import { createDefaultWorkflowGraph, isUntouchedLegacyDefaultGraph } from './workflowGraph.js';

const GUARDIAN_INTENT =
  'When a production deployment fails, alert #engineering and open a high-priority issue with the deployment logs.';

const STARTER_WORKFLOWS = [
  {
    name: 'Deployment guardian',
    description: 'GitHub deployment failure alerts Slack #engineering and files Linear incident.',
    intentText: GUARDIAN_INTENT,
    trigger: 'GitHub deployment_status',
    status: 'Active',
    steps: 4,
    executions: 894,
    lastRun: '2m ago',
    lastRunState: 'success',
  },
  {
    name: 'PR review assistant',
    description: 'Auto-runs linters, code quality checks, and comments summaries on pull requests.',
    intentText: 'Auto-runs linters, code quality checks, and comments summaries on pull requests.',
    trigger: 'GitHub pull_request.opened',
    status: 'Active',
    steps: 6,
    executions: 342,
    lastRun: '18m ago',
    lastRunState: 'success',
  },
  {
    name: 'Daily standup digest',
    description: 'Summarizes completed Jira & GitHub issues and posts daily report to team Slack.',
    intentText: 'Summarizes completed Jira & GitHub issues and posts daily report to team Slack.',
    trigger: 'Schedule (0 9 * * 1-5)',
    status: 'Active',
    steps: 3,
    executions: 120,
    lastRun: '5h ago',
    lastRunState: 'success',
  },
  {
    name: 'Security vulnerability triager',
    description: 'Triages Dependabot alerts and pings security lead if severity is high/critical.',
    intentText: 'Triages Dependabot alerts and pings security lead if severity is high/critical.',
    trigger: 'Dependabot webhook',
    status: 'Draft',
    steps: 5,
    executions: 6,
    lastRun: 'Yesterday',
    lastRunState: 'failed',
  },
  {
    name: 'Database backup verification',
    description: 'Verifies nightly database snapshots, checks integrity, and archives report.',
    intentText: 'Verifies nightly database snapshots, checks integrity, and archives report.',
    trigger: 'Schedule (0 3 * * *)',
    status: 'Paused',
    steps: 5,
    executions: 42,
    lastRun: '18h ago',
    lastRunState: 'success',
  },
  {
    name: 'Release notes synthesizer',
    description: 'Aggregates git release commits, formats release notes, and posts to changelog.',
    intentText: 'Aggregates git release commits, formats release notes, and posts to changelog.',
    trigger: 'Git tag created',
    status: 'Active',
    steps: 4,
    executions: 18,
    lastRun: '3 days ago',
    lastRunState: 'success',
  },
];

/**
 * Insert the six starter workflows for a specific owner when they have none.
 * Timestamps are staggered so the original list order matches "newest first".
 */
export async function seedWorkflowsIfEmpty(ownerId) {
  if (!ownerId) {
    throw new Error('ownerId is required to seed starter workflows.');
  }
  const count = await Workflow.countDocuments({ owner: ownerId });
  if (count > 0) {
    console.log(`[Database] Workflows already present for user (${count}). Skipping seed.`);
    return;
  }

  const now = Date.now();
  const docs = STARTER_WORKFLOWS.map((workflow, index) => ({
    ...workflow,
    owner: ownerId,
    createdAt: new Date(now - index * 1000),
    updatedAt: new Date(now - index * 1000),
  }));

  await Workflow.collection.insertMany(docs);
  console.log(`[Database] Seeded ${docs.length} starter workflows.`);
}

export async function ensureWorkflowGraphs() {
  const result = await Workflow.updateMany(
    { $or: [{ graph: { $exists: false } }, { graph: null }] },
    { $set: { graph: createDefaultWorkflowGraph() } },
    { timestamps: false }
  );
  if (result.modifiedCount > 0) {
    console.log(`[Database] Added default graphs to ${result.modifiedCount} existing workflows.`);
  }
}

const FAILURE_CONDITION = {
  field: 'deployment.state',
  operator: 'equals',
  value: 'failure',
};

/**
 * Replace the old environment-only condition only on graphs that still match
 * the untouched previous default. Customized graphs are left unchanged.
 * updatedAt is preserved so workflow list order stays the same.
 */
export async function migrateUntouchedDefaultConditions() {
  const candidates = await Workflow.find({
    'graph.nodes': {
      $elemMatch: {
        id: 'step-2',
        type: 'condition',
        'config.field': 'deployment.environment',
        'config.operator': 'equals',
        'config.value': 'production',
      },
    },
  });

  let updated = 0;
  for (const workflow of candidates) {
    if (!isUntouchedLegacyDefaultGraph(workflow.graph)) continue;
    const graph = workflow.graph.toObject({ virtuals: false, versionKey: false });
    const condition = graph.nodes.find((node) => node.id === 'step-2');
    condition.config = { ...FAILURE_CONDITION };
    await Workflow.updateOne(
      { _id: workflow._id },
      { $set: { graph } },
      { timestamps: false }
    );
    updated += 1;
  }

  if (updated > 0) {
    console.log(`[Database] Updated the failure condition on ${updated} untouched default workflow graph${updated === 1 ? '' : 's'}.`);
  }
  return updated;
}
