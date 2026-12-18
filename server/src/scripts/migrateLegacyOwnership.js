import path from 'node:path';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import User from '../models/user.model.js';
import Workflow from '../models/workflow.model.js';
import Run from '../models/run.model.js';
import { normalizeEmail } from '../services/authService.js';

const OWNERLESS_FILTER = {
  $or: [{ owner: { $exists: false } }, { owner: null }],
};

export class MigrationGuardError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MigrationGuardError';
  }
}

/**
 * Inspect and optionally migrate legacy ownerless Workflow and Run records using
 * an explicitly selected existing User account. Orphaned runs whose linked
 * workflow no longer exists are never assigned and remain ownerless.
 */
export async function migrateLegacyOwnership({
  ownerEmail,
  apply = false,
  confirmClaimAllWorkflows = false,
  logger = console,
} = {}) {
  const email = normalizeEmail(ownerEmail);
  const targetUser = await User.findOne({ email }).select('_id email name');
  if (!targetUser) {
    throw new MigrationGuardError(
      `Target owner account "${email}" was not found. Create or select an existing user before running migration.`
    );
  }

  const ownerlessWorkflowCount = await Workflow.countDocuments(OWNERLESS_FILTER);
  const ownerlessRuns = await Run.find(OWNERLESS_FILTER).select('_id workflow');
  const ownerlessRunCount = ownerlessRuns.length;

  const workflowIds = [...new Set(
    ownerlessRuns
      .map((run) => run.workflow?.toString())
      .filter(Boolean)
  )];
  const linkedWorkflows = workflowIds.length > 0
    ? await Workflow.find({ _id: { $in: workflowIds } }).select('_id owner')
    : [];
  const linkedWorkflowById = new Map(
    linkedWorkflows.map((wf) => [wf._id.toString(), wf])
  );

  const runsForOwnedWorkflows = [];
  const runsForOwnerlessWorkflows = [];
  const orphanedRuns = [];

  for (const run of ownerlessRuns) {
    const linkedWorkflow = run.workflow
      ? linkedWorkflowById.get(run.workflow.toString())
      : null;
    if (!linkedWorkflow) {
      orphanedRuns.push(run);
    } else if (linkedWorkflow.owner) {
      runsForOwnedWorkflows.push({
        runId: run._id,
        ownerId: linkedWorkflow.owner,
      });
    } else {
      runsForOwnerlessWorkflows.push({
        runId: run._id,
        ownerId: targetUser._id,
      });
    }
  }

  const workflowsToAssign = confirmClaimAllWorkflows ? ownerlessWorkflowCount : 0;
  const workflowsPreserved = ownerlessWorkflowCount - workflowsToAssign;
  const runsMatchedToExistingWorkflowOwner = runsForOwnedWorkflows.length;
  const runsLinkedToOwnerlessWorkflow = runsForOwnerlessWorkflows.length;
  const orphanedRunsPreserved = orphanedRuns.length;
  const runsToAssign = runsMatchedToExistingWorkflowOwner
    + (confirmClaimAllWorkflows ? runsLinkedToOwnerlessWorkflow : 0);
  const runsPreserved = orphanedRunsPreserved
    + (confirmClaimAllWorkflows ? 0 : runsLinkedToOwnerlessWorkflow);

  if (!apply) {
    logger.info(`[Migration Dry-Run] Target owner: ${targetUser.email} (${targetUser._id})`);
    logger.info(
      `[Migration Dry-Run] Workflows: ${workflowsToAssign} to assign, ${workflowsPreserved} preserved ownerless (total ownerless: ${ownerlessWorkflowCount}).`
    );
    logger.info(
      `[Migration Dry-Run] Runs: ${runsToAssign} to assign (${runsMatchedToExistingWorkflowOwner} from owned workflows, ${confirmClaimAllWorkflows ? runsLinkedToOwnerlessWorkflow : 0} from claimed ownerless workflows), ${runsPreserved} preserved ownerless (${orphanedRunsPreserved} orphaned without a workflow).`
    );
    if (ownerlessWorkflowCount > 0 && !confirmClaimAllWorkflows) {
      logger.info(
        '[Migration Dry-Run] Re-run with --apply --confirm-claim-all-workflows to bulk-assign ownerless workflows.'
      );
    }
    return {
      applied: false,
      targetUserId: targetUser._id.toString(),
      targetUserEmail: targetUser.email,
      ownerlessWorkflowCount,
      workflowsToAssign,
      workflowsPreserved,
      ownerlessRunCount,
      runsMatchedToExistingWorkflowOwner,
      runsLinkedToOwnerlessWorkflow,
      runsToAssign,
      orphanedRunsPreserved,
      runsPreserved,
      modifiedWorkflows: 0,
      modifiedRuns: 0,
    };
  }

  if (ownerlessWorkflowCount > 0 && !confirmClaimAllWorkflows) {
    throw new MigrationGuardError(
      'Refusing to bulk-assign ownerless workflows without explicit confirmation (--confirm-claim-all-workflows).'
    );
  }

  let modifiedWorkflows = 0;
  if (confirmClaimAllWorkflows && ownerlessWorkflowCount > 0) {
    const workflowResult = await Workflow.updateMany(
      OWNERLESS_FILTER,
      { $set: { owner: targetUser._id } }
    );
    modifiedWorkflows = workflowResult.modifiedCount || 0;
  }

  const runAssignments = [
    ...runsForOwnedWorkflows,
    ...(confirmClaimAllWorkflows ? runsForOwnerlessWorkflows : []),
  ];
  let modifiedRuns = 0;
  if (runAssignments.length > 0) {
    const bulkOps = runAssignments.map(({ runId, ownerId }) => ({
      updateOne: {
        filter: { _id: runId, ...OWNERLESS_FILTER },
        update: { $set: { owner: ownerId } },
      },
    }));
    const runResult = await Run.bulkWrite(bulkOps, { ordered: false });
    modifiedRuns = runResult.modifiedCount || 0;
  }

  logger.info(
    `[Migration] Assigned ${modifiedWorkflows} workflow(s) and ${modifiedRuns} run(s); preserved ${orphanedRunsPreserved} orphaned run(s) as ownerless.`
  );
  return {
    applied: true,
    targetUserId: targetUser._id.toString(),
    targetUserEmail: targetUser.email,
    ownerlessWorkflowCount,
    workflowsToAssign,
    workflowsPreserved: ownerlessWorkflowCount - modifiedWorkflows,
    ownerlessRunCount,
    runsMatchedToExistingWorkflowOwner,
    runsLinkedToOwnerlessWorkflow,
    runsToAssign,
    orphanedRunsPreserved,
    runsPreserved: ownerlessRunCount - modifiedRuns,
    modifiedWorkflows,
    modifiedRuns,
  };
}

export function parseCliArgs(argv) {
  let ownerEmail = '';
  let apply = false;
  let confirmClaimAllWorkflows = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') {
      apply = true;
    } else if (arg === '--dry-run') {
      apply = false;
    } else if (arg === '--confirm-claim-all-workflows') {
      confirmClaimAllWorkflows = true;
    } else if (arg === '--email') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) {
        throw new MigrationGuardError('Missing value for --email.');
      }
      ownerEmail = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--email=')) {
      ownerEmail = arg.slice('--email='.length);
    } else {
      throw new MigrationGuardError(`Unknown migration argument: ${arg}`);
    }
  }
  return { ownerEmail, apply, confirmClaimAllWorkflows };
}

async function runCli() {
  await import('../config/env.js');
  const { ownerEmail, apply, confirmClaimAllWorkflows } = parseCliArgs(process.argv.slice(2));
  if (!ownerEmail) {
    console.error(
      'Usage: node src/scripts/migrateLegacyOwnership.js --email <existing-user-email> [--apply [--confirm-claim-all-workflows]]'
    );
    process.exitCode = 1;
    return;
  }

  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/orqen';
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await migrateLegacyOwnership({ ownerEmail, apply, confirmClaimAllWorkflows });
  } finally {
    await mongoose.disconnect();
  }
}

const isMainModule = process.argv[1]
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  runCli().catch((err) => {
    console.error(`[Migration Error] ${err.message}`);
    process.exitCode = 1;
  });
}
