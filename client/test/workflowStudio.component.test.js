import test from 'node:test'
import assert from 'node:assert/strict'
import {
  React,
  clickElement,
  createClientViteLoader,
  createDomEnvironment,
  findAll,
  findButton,
  findByLabelText,
  findByText,
  flushAsyncUpdates,
} from './helpers/domHarness.js'

let viteLoader
let WorkflowStudio

test.before(async () => {
  viteLoader = await createClientViteLoader()
  const mod = await viteLoader.load('/src/pages/WorkflowStudio.jsx')
  WorkflowStudio = mod.default
})

test.after(async () => {
  if (viteLoader) await viteLoader.close()
})

function buildReferencedGraph() {
  return {
    nodes: [
      {
        id: 'step-1',
        type: 'trigger',
        label: 'Deployment input',
        position: { x: 36, y: 190 },
        config: { event: 'deployment.finished' },
      },
      {
        id: 'step-2',
        type: 'condition',
        label: 'Production failure?',
        position: { x: 360, y: 190 },
        config: { field: 'deployment.state', operator: 'equals', value: 'failure' },
      },
      {
        id: 'step-3',
        type: 'action',
        label: 'Notify #engineering',
        position: { x: 700, y: 110 },
        config: {
          handler: 'mock.slack.notify',
          channel: '#engineering',
          detail: 'Deployment failed',
        },
      },
      {
        id: 'step-4',
        type: 'action',
        label: 'Create Linear incident',
        position: { x: 700, y: 290 },
        config: {
          handler: 'mock.linear.createIssue',
          title: 'Deploy failure',
          detail: 'Notified {{steps.step-3.channel}}',
        },
      },
    ],
    edges: [
      { id: 'edge-1-2', source: 'step-1', target: 'step-2' },
      { id: 'edge-2-3-match', source: 'step-2', target: 'step-3', sourceHandle: 'match', label: 'match' },
      { id: 'edge-2-4-match', source: 'step-2', target: 'step-4', sourceHandle: 'match', label: 'match' },
    ],
  }
}

function mockStudioFetch({ graph, runs = [], onPutGraph }) {
  const previousFetch = globalThis.fetch
  const requests = []

  globalThis.fetch = async (url, options = {}) => {
    const method = (options.method || 'GET').toUpperCase()
    requests.push({ url, method, body: options.body ? JSON.parse(options.body) : null })

    if (url.endsWith('/graph') && method === 'GET') {
      return {
        ok: true,
        status: 200,
        async json() {
          return { success: true, graph: structuredClone(graph) }
        },
      }
    }

    if (url.endsWith('/graph') && method === 'PUT') {
      const payload = JSON.parse(options.body)
      if (onPutGraph) {
        return onPutGraph(payload)
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            success: true,
            graph: payload,
            steps: payload.nodes.length,
            updatedAt: '2026-12-31T22:00:00.000Z',
          }
        },
      }
    }

    if (url.includes('/api/runs') && method === 'GET') {
      return {
        ok: true,
        status: 200,
        async json() {
          return { success: true, runs }
        },
      }
    }

    throw new Error(`Unexpected fetch ${method} ${url}`)
  }

  return {
    requests,
    restore() {
      globalThis.fetch = previousFetch
    },
  }
}

async function mountSavedStudio(dom, workflowId = '507f1f77bcf86cd799439011') {
  await dom.render(
    React.createElement(WorkflowStudio, {
      workflow: {
        id: workflowId,
        title: 'Deployment Guardian',
        status: 'Draft',
        intentText: 'Notify Slack then open Linear incident',
      },
      onGraphSaved: () => {},
    })
  )
  await flushAsyncUpdates(6)
}

function getStepCard(container, labelText) {
  return findAll(
    container,
    (node) => node.tagName === 'DIV'
      && typeof node.attributes?.class === 'string'
      && node.attributes.class.includes('rounded-[10px]')
      && node.textContent.includes(labelText)
  )[0] || null
}

test('WorkflowStudio rejects removing a node referenced by another step and preserves existing graph and selection', async () => {
  const dom = await createDomEnvironment()
  const fetchMock = mockStudioFetch({ graph: buildReferencedGraph() })
  try {
    await mountSavedStudio(dom)

    // Select the Slack node first so we verify selection is preserved on rejection
    const slackCard = getStepCard(dom.container, 'Notify #engineering')
    assert.ok(slackCard)
    await clickElement(slackCard)

    const channelInput = findByLabelText(dom.container, 'Channel')
    assert.ok(channelInput)
    assert.equal(channelInput.value, '#engineering')

    // Attempt to remove Notify #engineering (referenced by Create Linear incident)
    const actionMenuBtn = findButton(dom.container, 'Actions for Notify #engineering')
    assert.ok(actionMenuBtn)
    await clickElement(actionMenuBtn)

    const removeMenuItem = findButton(dom.container, /^Remove action/)
    assert.ok(removeMenuItem)
    await clickElement(removeMenuItem)

    const confirmRemoveBtn = findAll(
      dom.container,
      (node) => node.tagName === 'BUTTON' && node.textContent.trim() === 'Remove action'
    ).at(-1)
    assert.ok(confirmRemoveBtn)
    await clickElement(confirmRemoveBtn)
    await flushAsyncUpdates()

    // Rejected locally before PUT, graph keeps 4 steps, selection remains on Notify #engineering
    assert.equal(fetchMock.requests.some((req) => req.method === 'PUT'), false)
    assert.ok(getStepCard(dom.container, 'Notify #engineering'))
    assert.ok(dom.container.textContent.includes('4 steps in graph'))
    assert.ok(findByLabelText(dom.container, 'Channel'))
    assert.ok(findByText(dom.container, /Could not remove "Notify #engineering"/).length > 0)
  } finally {
    fetchMock.restore()
    await dom.unmount()
  }
})

test('WorkflowStudio rejects moving a referenced action to another branch and preserves graph and selection', async () => {
  const dom = await createDomEnvironment()
  const fetchMock = mockStudioFetch({ graph: buildReferencedGraph() })
  try {
    await mountSavedStudio(dom)

    // Select Notify #engineering in inspector
    const slackCard = getStepCard(dom.container, 'Notify #engineering')
    assert.ok(slackCard)
    await clickElement(slackCard)
    assert.equal(findByLabelText(dom.container, 'Channel')?.value, '#engineering')

    // Move Notify #engineering to "otherwise" while Create Linear incident still references it on "match"
    const actionMenuBtn = findButton(dom.container, 'Actions for Notify #engineering')
    assert.ok(actionMenuBtn)
    await clickElement(actionMenuBtn)

    const connectOtherwiseBtn = findButton(dom.container, 'Connect to otherwise')
    assert.ok(connectOtherwiseBtn)
    await clickElement(connectOtherwiseBtn)
    await flushAsyncUpdates()

    assert.equal(fetchMock.requests.some((req) => req.method === 'PUT'), false)
    assert.equal(findByLabelText(dom.container, 'Channel')?.value, '#engineering')
    assert.ok(findByText(dom.container, /Could not update the connection/).length > 0)
    assert.ok(findByText(dom.container, /not an accessible upstream step/).length > 0)
  } finally {
    fetchMock.restore()
    await dom.unmount()
  }
})

test('WorkflowStudio preserves selection when moving an unreferenced action and accepts valid graph changes', async () => {
  const dom = await createDomEnvironment()
  const savedUpdates = []
  const graph = buildReferencedGraph()
  graph.nodes.push({
    id: 'step-5',
    type: 'action',
    label: 'Notify #ops',
    position: { x: 700, y: 420 },
    config: {
      handler: 'mock.slack.notify',
      channel: '#ops',
      detail: 'Fallback match alert',
    },
  })
  graph.edges.push({
    id: 'edge-2-5-match',
    source: 'step-2',
    target: 'step-5',
    sourceHandle: 'match',
    label: 'match',
  })

  const fetchMock = mockStudioFetch({ graph })
  try {
    await dom.render(
      React.createElement(WorkflowStudio, {
        workflow: {
          id: '507f1f77bcf86cd799439011',
          title: 'Deployment Guardian',
          status: 'Draft',
          intentText: 'Notify Slack then open Linear incident',
        },
        onGraphSaved: (id, meta) => savedUpdates.push({ id, meta }),
      })
    )
    await flushAsyncUpdates(6)

    // Remove Create Linear incident (nothing references it) -> should succeed
    const linearMenuBtn = findButton(dom.container, 'Actions for Create Linear incident')
    assert.ok(linearMenuBtn)
    await clickElement(linearMenuBtn)

    const removeMenuItem = findButton(dom.container, /^Remove action/)
    assert.ok(removeMenuItem)
    await clickElement(removeMenuItem)

    const confirmRemoveBtn = findAll(
      dom.container,
      (node) => node.tagName === 'BUTTON' && node.textContent.trim() === 'Remove action'
    ).at(-1)
    assert.ok(confirmRemoveBtn)
    await clickElement(confirmRemoveBtn)
    await flushAsyncUpdates(6)

    const putRequests = fetchMock.requests.filter((req) => req.method === 'PUT')
    assert.equal(putRequests.length, 1)
    assert.equal(putRequests[0].body.nodes.length, 4)
    assert.equal(getStepCard(dom.container, 'Create Linear incident'), null)
    assert.ok(dom.container.textContent.includes('4 steps in graph'))
    assert.equal(savedUpdates.length, 1)
    assert.equal(savedUpdates[0].meta.steps, 4)

    // Select Notify #engineering, then move it to "otherwise" while Notify #ops retains the required match edge
    const slackCard = getStepCard(dom.container, 'Notify #engineering')
    assert.ok(slackCard)
    await clickElement(slackCard)
    assert.equal(findByLabelText(dom.container, 'Channel')?.value, '#engineering')

    const slackMenuBtn = findButton(dom.container, 'Actions for Notify #engineering')
    assert.ok(slackMenuBtn)
    await clickElement(slackMenuBtn)

    const connectOtherwiseBtn = findButton(dom.container, 'Connect to otherwise')
    assert.ok(connectOtherwiseBtn)
    await clickElement(connectOtherwiseBtn)
    await flushAsyncUpdates(6)

    const secondPutRequests = fetchMock.requests.filter((req) => req.method === 'PUT')
    assert.equal(secondPutRequests.length, 2)
    const updatedEdge = secondPutRequests[1].body.edges.find((edge) => edge.target === 'step-3')
    assert.equal(updatedEdge?.sourceHandle, 'otherwise')
    assert.equal(findByLabelText(dom.container, 'Channel')?.value, '#engineering')
    assert.ok(findByText(dom.container, /Connected "Notify #engineering" to the otherwise branch/).length > 0)
  } finally {
    fetchMock.restore()
    await dom.unmount()
  }
})

test('WorkflowStudio preserves selection and surfaces save failure when PUT /graph fails', async () => {
  const dom = await createDomEnvironment()
  const graph = buildReferencedGraph()
  const fetchMock = mockStudioFetch({
    graph,
    onPutGraph: async () => ({
      ok: false,
      status: 400,
      async json() {
        return { success: false, message: 'Server rejected graph update.' }
      },
    }),
  })

  try {
    await dom.render(
      React.createElement(WorkflowStudio, {
        workflow: {
          id: '507f1f77bcf86cd799439011',
          title: 'Deployment Guardian',
          status: 'Draft',
          intentText: 'Notify Slack then open Linear incident',
        },
      })
    )
    await flushAsyncUpdates(6)

    const linearCard = getStepCard(dom.container, 'Create Linear incident')
    assert.ok(linearCard)
    await clickElement(linearCard)
    assert.equal(findByLabelText(dom.container, 'Issue title')?.value, 'Deploy failure')

    const linearMenuBtn = findButton(dom.container, 'Actions for Create Linear incident')
    assert.ok(linearMenuBtn)
    await clickElement(linearMenuBtn)

    const removeMenuItem = findButton(dom.container, /^Remove action/)
    assert.ok(removeMenuItem)
    await clickElement(removeMenuItem)

    const confirmRemoveBtn = findAll(
      dom.container,
      (node) => node.tagName === 'BUTTON' && node.textContent.trim() === 'Remove action'
    ).at(-1)
    assert.ok(confirmRemoveBtn)
    await clickElement(confirmRemoveBtn)
    await flushAsyncUpdates(6)

    assert.equal(findByLabelText(dom.container, 'Issue title')?.value, 'Deploy failure')
    assert.ok(dom.container.textContent.includes('Save failed'))
    assert.ok(findByText(dom.container, /Server rejected graph update\./).length > 0)
  } finally {
    fetchMock.restore()
    await dom.unmount()
  }
})
