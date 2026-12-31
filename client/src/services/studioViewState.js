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
