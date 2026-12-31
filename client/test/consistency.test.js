import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mergeRememberedWorkflow,
  mergeSavedWorkflowGraph,
} from '../src/services/studioViewState.js'
import {
  saveWorkflowGraph,
  toStudioWorkflow,
} from '../src/services/workflowApi.js'

test('mergeSavedWorkflowGraph updates workflow step count and re-sorts recent workflows', () => {
  const existing = [
    {
      id: 'wf_1',
      name: 'Older Edited Flow',
      steps: 4,
      updatedAt: '2026-12-31T09:00:00.000Z',
    },
    {
      id: 'wf_2',
      name: 'Previously Newer Flow',
      steps: 3,
      updatedAt: '2026-12-31T10:00:00.000Z',
    },
  ]

  const updated = mergeSavedWorkflowGraph(existing, 'wf_1', {
    steps: 6,
    updatedAt: '2026-12-31T11:00:00.000Z',
  })

  assert.equal(updated[0].id, 'wf_1')
  assert.equal(updated[0].steps, 6)
  assert.equal(updated[0].updatedAt, '2026-12-31T11:00:00.000Z')
  assert.equal(updated[1].id, 'wf_2')
  assert.equal(updated[1].steps, 3)

  assert.equal(mergeSavedWorkflowGraph(existing, 'missing', { steps: 5 }), existing)
})

test('mergeRememberedWorkflow accepts authoritative backend runSummary updates without keeping stale values', () => {
  const existing = [
    {
      id: 'wf_1',
      name: 'Deployment guardian',
      executions: 0,
      lastRun: 'Never',
      lastRunState: null,
      updatedAt: '2026-12-31T09:00:00.000Z',
    },
  ]

  const updated = mergeRememberedWorkflow(existing, {
    id: 'wf_1',
    name: 'Deployment guardian',
    status: 'Active',
    executions: 2,
    lastRun: '2026-12-31T12:00:00.000Z',
    lastRunState: 'failed',
    updatedAt: '2026-12-31T12:00:00.000Z',
  })

  assert.equal(updated.length, 1)
  assert.equal(updated[0].status, 'Active')
  assert.equal(updated[0].executions, 2)
  assert.equal(updated[0].lastRun, '2026-12-31T12:00:00.000Z')
  assert.equal(updated[0].lastRunState, 'failed')
})

test('toStudioWorkflow preserves null lastRunState for workflows without persisted runs', () => {
  const studioWorkflow = toStudioWorkflow({
    id: 'wf_new',
    name: 'Fresh Flow',
    steps: 4,
    executions: 0,
    lastRun: 'Never',
    lastRunState: null,
  })
  assert.equal(studioWorkflow.lastRunState, null)
  assert.equal(studioWorkflow.steps, 4)
})

test('saveWorkflowGraph sends PUT /api/workflows/:id/graph with credentials and returns synchronized steps', async () => {
  const previousFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, options })
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          success: true,
          graph: { nodes: [{ id: 'step-1' }, { id: 'step-2' }, { id: 'step-3' }], edges: [] },
          steps: 3,
          updatedAt: '2026-12-31T12:30:00.000Z',
        }
      },
    }
  }

  try {
    const res = await saveWorkflowGraph('wf_1', { nodes: [{ id: 'step-1' }], edges: [] })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, '/api/workflows/wf_1/graph')
    assert.equal(calls[0].options.method, 'PUT')
    assert.equal(calls[0].options.credentials, 'include')
    assert.equal(res.steps, 3)
    assert.equal(res.updatedAt, '2026-12-31T12:30:00.000Z')
  } finally {
    globalThis.fetch = previousFetch
  }
})
