import { sortWorkflows } from './workflowApi.js'

export function resolveStudioViewState({
  workflowsLoading = false,
  workflowsError = '',
  workflows = [],
  selectedWorkflow = null,
  draftWorkflow = null,
} = {}) {
  if (selectedWorkflow || draftWorkflow?.isGeneratedDraft) {
    return 'editor'
  }
  if (workflowsLoading && workflows.length === 0) {
    return 'loading'
  }
  if (workflowsError && workflows.length === 0) {
    return 'error'
  }
  return 'onboarding'
}

export async function runWithInFlightLock(lockRef, task) {
  if (lockRef.current) {
    return { skipped: true, value: undefined }
  }
  lockRef.current = true
  try {
    const value = await task()
    return { skipped: false, value }
  } finally {
    lockRef.current = false
  }
}

export function mergeRememberedWorkflow(workflows, workflow) {
  if (!workflow?.id) return workflows
  const existing = workflows.find((item) => item.id === workflow.id)
  const merged = existing
    ? {
        ...workflow,
        executions: workflow.executions ?? existing.executions ?? 0,
        lastRun: workflow.lastRun ?? existing.lastRun ?? 'Never',
        lastRunState: workflow.lastRunState !== undefined
          ? workflow.lastRunState
          : existing.lastRunState ?? null,
      }
    : workflow

  return sortWorkflows([
    merged,
    ...workflows.filter((item) => item.id !== workflow.id),
  ])
}

export function mergeSavedWorkflowGraph(workflows, workflowId, { steps, updatedAt } = {}) {
  if (!workflowId) return workflows
  let found = false
  const nextWorkflows = workflows.map((workflow) => {
    if (workflow.id !== workflowId) return workflow
    found = true
    return {
      ...workflow,
      ...(typeof steps === 'number' && Number.isFinite(steps) ? { steps } : {}),
      ...(updatedAt ? { updatedAt } : {}),
    }
  })

  return found ? sortWorkflows(nextWorkflows) : workflows
}
