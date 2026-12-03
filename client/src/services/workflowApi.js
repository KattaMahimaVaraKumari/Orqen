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

export async function getWorkflow(id) {
  const data = await request(`/api/workflows/${encodeURIComponent(id)}`)
  return data.workflow
}

export function createWorkflow(payload) {
  return request('/api/workflows', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function generateWorkflowFromDescription(description) {
  const data = await request('/api/workflows/generate', {
    method: 'POST',
    body: JSON.stringify({ description }),
  })
  const workflow = data.workflow
  if (!workflow
    || typeof workflow.name !== 'string'
    || typeof workflow.description !== 'string'
    || !workflow.graph
    || !Array.isArray(workflow.graph.nodes)
    || workflow.graph.nodes.length === 0
    || !Array.isArray(workflow.graph.edges)) {
    throw new Error('The server returned an invalid generated workflow. Please try again.')
  }
  return workflow
}

export function updateWorkflow(id, payload) {
  return request(`/api/workflows/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function archiveWorkflow(id) {
  return request(`/api/workflows/${encodeURIComponent(id)}`, {
    method: 'DELETE',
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

export async function runWorkflow(workflowId, triggerInput) {
  const options = { method: 'POST' }
  if (triggerInput !== undefined) {
    options.body = JSON.stringify({ triggerInput })
  }
  const data = await request(`/api/workflows/${encodeURIComponent(workflowId)}/runs`, options)
  return data.run
}

export async function getRun(runId) {
  const data = await request(`/api/runs/${encodeURIComponent(runId)}`)
  return data.run
}

export async function listRuns({ workflowId, limit } = {}) {
  const params = new URLSearchParams()
  if (workflowId !== undefined && workflowId !== null && workflowId !== '') {
    params.set('workflowId', String(workflowId))
  }
  if (limit !== undefined && limit !== null && limit !== '') {
    params.set('limit', String(limit))
  }
  const queryString = params.toString()
  const path = queryString ? `/api/runs?${queryString}` : '/api/runs'
  const data = await request(path)
  return data.runs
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
