async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  let data
  try {
    data = await response.json()
  } catch {
    data = null
  }
  if (!response.ok) {
    throw new Error(data?.message || `Request failed (${response.status})`)
  }
  if (!data) {
    throw new Error('The server returned an invalid response')
  }
  return data
}

export function listWorkflows() {
  return request('/api/workflows')
}

export function createWorkflow(payload) {
  return request('/api/workflows', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateWorkflow(id, payload) {
  return request(`/api/workflows/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function getWorkflowGraph(id) {
  return request(`/api/workflows/${encodeURIComponent(id)}/graph`)
}

export function saveWorkflowGraph(id, graph) {
  return request(`/api/workflows/${encodeURIComponent(id)}/graph`, {
    method: 'PUT',
    body: JSON.stringify(graph),
  })
}

export function toStudioWorkflow(workflow) {
  return {
    id: workflow.id,
    title: workflow.name || workflow.title || 'Untitled workflow',
    status: workflow.status || 'Draft',
    intentText: workflow.intentText || workflow.description || '',
    description: workflow.description || '',
    trigger: workflow.trigger || 'Manual',
    steps: workflow.steps ?? 4,
    executions: workflow.executions ?? 0,
    lastRun: workflow.lastRun || 'Never',
    lastRunState: workflow.lastRunState || 'success',
  }
}

export function sortWorkflows(workflows) {
  return [...workflows].sort(
    (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)
  )
}
