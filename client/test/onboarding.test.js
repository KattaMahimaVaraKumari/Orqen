import test from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveStudioViewState,
  runWithInFlightLock,
} from '../src/services/studioViewState.js'
import { ApiError } from '../src/services/apiClient.js'
import {
  createWorkflow,
  generateWorkflowFromDescription,
  getWorkflowGraph,
  runWorkflow,
} from '../src/services/workflowApi.js'

function mockFetchSequence(responses) {
  const calls = []
  const previousFetch = globalThis.fetch
  let index = 0

  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, options })
    const next = responses[Math.min(index, responses.length - 1)]
    index += 1
    const status = next.status ?? 200
    return {
      ok: status >= 200 && status < 300,
      status,
      async json() {
        return next.body
      },
    }
  }

  return {
    calls,
    restore() {
      globalThis.fetch = previousFetch
    },
  }
}

test('resolveStudioViewState shows loading while fetching initial workflows for a user', () => {
  assert.equal(
    resolveStudioViewState({
      workflowsLoading: true,
      workflowsError: '',
      workflows: [],
      selectedWorkflow: null,
      draftWorkflow: null,
    }),
    'loading'
  )
})

test('resolveStudioViewState shows error when initial workflow load fails with no cached workflows', () => {
  assert.equal(
    resolveStudioViewState({
      workflowsLoading: false,
      workflowsError: 'Database is unavailable',
      workflows: [],
      selectedWorkflow: null,
      draftWorkflow: null,
    }),
    'error'
  )
})

test('resolveStudioViewState shows onboarding for a brand-new user with zero workflows', () => {
  assert.equal(
    resolveStudioViewState({
      workflowsLoading: false,
      workflowsError: '',
      workflows: [],
      selectedWorkflow: null,
      draftWorkflow: null,
    }),
    'onboarding'
  )

  // Non-generated legacy-style draft placeholders must not open an unsaved editor
  assert.equal(
    resolveStudioViewState({
      workflowsLoading: false,
      workflowsError: '',
      workflows: [],
      selectedWorkflow: null,
      draftWorkflow: { title: 'Deployment guardian', status: 'Draft' },
    }),
    'onboarding'
  )
})

test('resolveStudioViewState opens editor for existing saved workflows and AI-generated drafts', () => {
  assert.equal(
    resolveStudioViewState({
      workflowsLoading: false,
      workflowsError: '',
      workflows: [{ id: 'wf_1', name: 'My workflow' }],
      selectedWorkflow: { id: 'wf_1', name: 'My workflow' },
      draftWorkflow: null,
    }),
    'editor'
  )

  assert.equal(
    resolveStudioViewState({
      workflowsLoading: false,
      workflowsError: '',
      workflows: [],
      selectedWorkflow: null,
      draftWorkflow: {
        draftId: 'draft_1',
        isGeneratedDraft: true,
        title: 'Alert on deploy failure',
        graph: { nodes: [{ id: 'n1', type: 'trigger' }], edges: [] },
      },
    }),
    'editor'
  )
})

test('blank onboarding workflow creation persists, loads graph, and executes via workflowApi', async () => {
  const mockGraph = {
    nodes: [
      { id: 'step-1', type: 'trigger', label: 'Deployment status', position: { x: 36, y: 190 }, config: { event: 'Manual' } },
      { id: 'step-2', type: 'action', label: 'Notify #engineering', position: { x: 360, y: 190 }, config: { handler: 'mock.slack.notify', channel: '#engineering' } },
    ],
    edges: [{ id: 'edge-1-2', source: 'step-1', target: 'step-2' }],
  }

  const mock = mockFetchSequence([
    {
      status: 201,
      body: {
        success: true,
        workflow: { id: '65f000000000000000000001', name: 'Untitled workflow', status: 'Draft', steps: 2 },
      },
    },
    {
      status: 200,
      body: { success: true, graph: mockGraph },
    },
    {
      status: 201,
      body: {
        success: true,
        run: {
          id: '65f000000000000000000099',
          status: 'succeeded',
          nodes: [
            { nodeId: 'step-1', status: 'succeeded' },
            { nodeId: 'step-2', status: 'succeeded' },
          ],
        },
      },
    },
  ])

  try {
    const created = await createWorkflow({
      name: 'Untitled workflow',
      description: '',
      intentText: '',
      trigger: 'Manual',
      status: 'Draft',
      steps: 4,
    })
    assert.equal(created.workflow.id, '65f000000000000000000001')

    const graphData = await getWorkflowGraph(created.workflow.id)
    assert.equal(graphData.graph.nodes.length, 2)

    const run = await runWorkflow(created.workflow.id, { deployment: { state: 'failure' } })
    assert.equal(run.status, 'succeeded')
    assert.equal(mock.calls.length, 3)
    assert.equal(mock.calls[0].url, '/api/workflows')
    assert.equal(mock.calls[1].url, '/api/workflows/65f000000000000000000001/graph')
    assert.equal(mock.calls[2].url, '/api/workflows/65f000000000000000000001/runs')
  } finally {
    mock.restore()
  }
})

test('template creation and AI draft generation entry points produce valid Studio workflows without live Sarvam calls', async () => {
  const templateGraph = {
    nodes: [
      { id: 'step-1', type: 'trigger', label: 'Deployment input', position: { x: 36, y: 190 }, config: { event: 'Manual JSON input' } },
      { id: 'step-2', type: 'action', label: 'Notify #engineering', position: { x: 360, y: 190 }, config: { handler: 'mock.slack.notify', channel: '#engineering' } },
    ],
    edges: [{ id: 'edge-1-2', source: 'step-1', target: 'step-2' }],
  }

  const mock = mockFetchSequence([
    {
      status: 201,
      body: {
        success: true,
        workflow: { id: '65f000000000000000000002', name: 'Production Deployment Guardian (Mock)', steps: 2 },
      },
    },
    {
      status: 200,
      body: {
        success: true,
        workflow: {
          name: 'Deployment Failure Alert',
          description: 'Mock Slack alert on failure',
          graph: templateGraph,
        },
      },
    },
  ])

  try {
    const templateRes = await createWorkflow({
      name: 'Production Deployment Guardian (Mock)',
      description: 'Test template',
      intentText: 'Test template',
      trigger: 'Manual JSON input',
      status: 'Draft',
      steps: 2,
      graph: templateGraph,
    })
    assert.equal(templateRes.workflow.id, '65f000000000000000000002')

    const generated = await generateWorkflowFromDescription('Alert #engineering when a production deployment fails')
    assert.equal(generated.name, 'Deployment Failure Alert')
    assert.equal(generated.graph.nodes.length, 2)
    assert.equal(mock.calls[1].url, '/api/workflows/generate')
    assert.equal(mock.calls[1].options.credentials, 'include')
  } finally {
    mock.restore()
  }
})

test('runWithInFlightLock prevents duplicate overlapping workflow creation and releases lock on success and failure', async () => {
  const lockRef = { current: false }
  let releasePending
  const pendingPromise = new Promise((resolve) => {
    releasePending = resolve
  })
  let callCount = 0

  const firstRun = runWithInFlightLock(lockRef, async () => {
    callCount += 1
    return pendingPromise
  })
  assert.equal(lockRef.current, true)

  const duplicateRun = runWithInFlightLock(lockRef, async () => {
    callCount += 1
    return 'should-not-run'
  })

  const duplicateResult = await duplicateRun
  assert.deepEqual(duplicateResult, { skipped: true, value: undefined })
  assert.equal(callCount, 1)

  releasePending('wf-created')
  const firstResult = await firstRun
  assert.deepEqual(firstResult, { skipped: false, value: 'wf-created' })
  assert.equal(lockRef.current, false)

  await assert.rejects(
    () => runWithInFlightLock(lockRef, async () => {
      callCount += 1
      throw new Error('Request failed')
    }),
    /Request failed/
  )
  assert.equal(lockRef.current, false)
  assert.equal(callCount, 2)

  const afterFailure = await runWithInFlightLock(lockRef, async () => {
    callCount += 1
    return 'retried-cleanly'
  })
  assert.deepEqual(afterFailure, { skipped: false, value: 'retried-cleanly' })
  assert.equal(callCount, 3)
})

test('generateWorkflowFromDescription surfaces server errors cleanly for dialog display without retrying', async () => {
  const mock = mockFetchSequence([
    {
      status: 422,
      body: {
        success: false,
        message: 'Please clarify what should trigger the workflow and what it should do.',
      },
    },
  ])

  try {
    await assert.rejects(
      () => generateWorkflowFromDescription('do something'),
      (error) => (
        error instanceof ApiError
        && error.status === 422
        && error.message === 'Please clarify what should trigger the workflow and what it should do.'
      )
    )
    assert.equal(mock.calls.length, 1)
  } finally {
    mock.restore()
  }
})
