import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getAccessibleUpstreamNodes,
  getDynamicTriggerInputPaths,
  getDynamicWorkflowReferences,
  validateNodeReferences,
  validateWorkflowReferences,
} from '../src/services/workflowReferences.js'

function createSampleGraph() {
  return {
    nodes: [
      {
        id: 'node-1',
        type: 'trigger',
        label: 'PR Opened',
        config: {
          event: 'pull_request.opened',
          detail: 'Checks pull_request.branch and pull_request.author',
        },
      },
      {
        id: 'node-2',
        type: 'condition',
        label: 'Target Main',
        config: {
          field: 'pull_request.base',
          operator: 'equals',
          value: 'main',
        },
      },
      {
        id: 'node-3',
        type: 'action',
        label: 'Notify Reviewers',
        config: {
          handler: 'mock.slack.notify',
          channel: '#code-review',
          detail: 'PR by {{trigger.pull_request.author}} -> {{steps.node-2.actual}}',
        },
      },
      {
        id: 'node-4',
        type: 'action',
        label: 'Create Tracking Issue',
        config: {
          handler: 'mock.linear.createIssue',
          title: 'Review {{trigger.pull_request.base}}',
          detail: 'Notified {{steps.node-3.channel}}',
        },
      },
      {
        id: 'node-5',
        type: 'action',
        label: 'Other Branch Action',
        config: {
          handler: 'mock.slack.notify',
          channel: '#dev-prs',
          detail: 'Base {{steps.node-2.actual}}',
        },
      },
      {
        id: 'node-6',
        type: 'action',
        label: 'Disconnected Draft Node',
        config: {
          handler: 'mock.slack.notify',
          channel: '#general',
          detail: 'Draft',
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'node-1', target: 'node-2' },
      { id: 'e2', source: 'node-2', sourceHandle: 'match', target: 'node-3' },
      { id: 'e3', source: 'node-2', sourceHandle: 'match', target: 'node-4' },
      { id: 'e4', source: 'node-2', sourceHandle: 'otherwise', target: 'node-5' },
    ],
  }
}

test('getDynamicTriggerInputPaths derives trigger paths from upstream condition, trigger detail, and latestRun without hardcoding deployment when unused', () => {
  const graph = createSampleGraph()
  const paths = getDynamicTriggerInputPaths(graph, 'node-3', {
    triggerInput: {
      pull_request: {
        title: 'Fix auth bug',
        number: 42,
      },
    },
  })

  assert.ok(paths.includes('trigger.pull_request.base'))
  assert.ok(paths.includes('trigger.pull_request.branch'))
  assert.ok(paths.includes('trigger.pull_request.author'))
  assert.ok(paths.includes('trigger.pull_request.title'))
  assert.ok(paths.includes('trigger.pull_request.number'))
  assert.equal(paths.some((p) => p.startsWith('trigger.deployment.')), false)

  // Disconnected node with no upstream trigger gets no trigger input chips
  assert.deepEqual(getDynamicTriggerInputPaths(graph, 'node-6'), [])
})

test('getDynamicWorkflowReferences includes only accessible upstream nodes and schema fields', () => {
  const graph = createSampleGraph()

  const slackRefs = getDynamicWorkflowReferences(graph, 'node-3')
  assert.deepEqual(
    slackRefs.stepOutputs.map((entry) => entry.node.id),
    ['node-1', 'node-2']
  )
  assert.deepEqual(slackRefs.stepOutputs[0].fields, ['event', 'accepted'])
  assert.deepEqual(slackRefs.stepOutputs[1].fields, ['actual', 'matched', 'expected'])

  // Linear on the same branch sees preceding Slack outputs too
  const linearRefs = getDynamicWorkflowReferences(graph, 'node-4')
  assert.deepEqual(
    linearRefs.stepOutputs.map((entry) => entry.node.id),
    ['node-1', 'node-2', 'node-3']
  )
  assert.deepEqual(linearRefs.stepOutputs[2].fields, ['channel', 'delivered', 'message'])

  // Disconnected node sees zero upstream step outputs or trigger inputs
  const disconnectedRefs = getDynamicWorkflowReferences(graph, 'node-6')
  assert.deepEqual(disconnectedRefs.triggerInputs, [])
  assert.deepEqual(disconnectedRefs.stepOutputs, [])
})

test('validateNodeReferences and validateWorkflowReferences catch unreachable, invalid, cyclic, and malformed references', () => {
  const graph = createSampleGraph()
  assert.equal(validateWorkflowReferences(graph), '')

  // Unreachable cross-branch reference
  const crossBranch = {
    ...graph.nodes[4],
    config: {
      handler: 'mock.slack.notify',
      channel: '#dev-prs',
      detail: 'Issue {{steps.node-4.issueKey}}',
    },
  }
  assert.match(validateNodeReferences(graph, crossBranch), /not an accessible upstream step/)

  // Invalid exposed field on valid upstream step
  const badField = {
    ...graph.nodes[2],
    config: {
      handler: 'mock.slack.notify',
      channel: '#code-review',
      detail: 'Invalid {{steps.node-2.nonexistent}}',
    },
  }
  assert.match(validateNodeReferences(graph, badField), /does not expose output field/)

  // Disconnected node attempting to use {{trigger.*}}
  const disconnectedTrigger = {
    ...graph.nodes[5],
    config: {
      handler: 'mock.slack.notify',
      channel: '#general',
      detail: 'Author {{trigger.pull_request.author}}',
    },
  }
  assert.match(validateNodeReferences(graph, disconnectedTrigger), /requires an upstream trigger node/)

  // Self-reference
  const selfRef = {
    ...graph.nodes[2],
    config: {
      handler: 'mock.slack.notify',
      channel: '#code-review',
      detail: 'Loop {{steps.node-3.channel}}',
    },
  }
  assert.match(validateNodeReferences(graph, selfRef), /cannot reference its own output/)

  // Empty, missing node, invalid edges, and cycles
  assert.deepEqual(getAccessibleUpstreamNodes(null, 'node-1'), [])
  assert.deepEqual(getAccessibleUpstreamNodes({ nodes: [], edges: [] }, 'node-1'), [])
  const cyclic = {
    nodes: [
      { id: 'n1', type: 'trigger', label: 'T', config: { event: 'manual' } },
      { id: 'n2', type: 'condition', label: 'C', config: { field: 'a', operator: 'equals', value: 'b' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2' },
      { id: 'e2', source: 'n2', target: 'n1' },
      { id: 'e3', source: 'n2', target: 'ghost' },
    ],
  }
  assert.deepEqual(getAccessibleUpstreamNodes(cyclic, 'n2').map((n) => n.id), ['n1'])
})
