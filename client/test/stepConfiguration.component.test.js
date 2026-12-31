import test from 'node:test'
import assert from 'node:assert/strict'
import {
  React,
  changeControlValue,
  clickElement,
  createClientViteLoader,
  createDomEnvironment,
  findAll,
  findButton,
  findByLabelText,
  findByText,
  focusElement,
} from './helpers/domHarness.js'

let viteLoader
let StepConfiguration

test.before(async () => {
  viteLoader = await createClientViteLoader()
  const mod = await viteLoader.load('/src/components/StepConfiguration.jsx')
  StepConfiguration = mod.default
})

test.after(async () => {
  if (viteLoader) await viteLoader.close()
})

function buildBranchingGraph() {
  const trigger = {
    id: 'step-1',
    type: 'trigger',
    label: 'PR Webhook',
    position: { x: 40, y: 120 },
    config: { event: 'pull_request.opened', detail: 'pull_request.author and pull_request.repo' },
  }
  const condition = {
    id: 'step-2',
    type: 'condition',
    label: 'Targets Main?',
    position: { x: 300, y: 120 },
    config: { field: 'pull_request.base', operator: 'equals', value: 'main' },
  }
  const slackMatch = {
    id: 'step-3',
    type: 'action',
    label: 'Notify Review Channel',
    position: { x: 620, y: 60 },
    config: { handler: 'mock.slack.notify', channel: '#reviews', detail: 'Review requested' },
  }
  const linearMatch = {
    id: 'step-4',
    type: 'action',
    label: 'Track Review Issue',
    position: { x: 620, y: 200 },
    config: { handler: 'mock.linear.createIssue', title: 'Review PR', detail: 'Pending checks' },
  }
  const otherwiseAction = {
    id: 'step-5',
    type: 'action',
    label: 'Feature Branch Log',
    position: { x: 360, y: 300 },
    config: { handler: 'mock.slack.notify', channel: '#dev', detail: 'Feature branch update' },
  }
  const disconnectedAction = {
    id: 'step-6',
    type: 'action',
    label: 'Isolated Orphan Step',
    position: { x: 620, y: 360 },
    config: { handler: 'mock.slack.notify', channel: '#ops', detail: 'Unconnected' },
  }

  return {
    nodes: [trigger, condition, slackMatch, linearMatch, otherwiseAction, disconnectedAction],
    edges: [
      { id: 'e1', source: 'step-1', target: 'step-2' },
      { id: 'e2', source: 'step-2', target: 'step-3', sourceHandle: 'match', label: 'match' },
      { id: 'e3', source: 'step-2', target: 'step-4', sourceHandle: 'match', label: 'match' },
      { id: 'e4', source: 'step-2', target: 'step-5', sourceHandle: 'otherwise', label: 'otherwise' },
    ],
  }
}

test('StepConfiguration renders dynamic upstream references only and excludes disconnected or unrelated branch steps', async () => {
  const dom = await createDomEnvironment()
  try {
    const graph = buildBranchingGraph()
    const targetStep = graph.nodes.find((node) => node.id === 'step-5')

    await dom.render(
      React.createElement(StepConfiguration, {
        step: targetStep,
        graph,
      })
    )

    const text = dom.container.textContent
    assert.ok(text.includes('{{trigger.pull_request.base}}'))
    assert.ok(text.includes('{{trigger.pull_request.author}}'))
    assert.ok(text.includes('PR Webhook'))
    assert.ok(text.includes('Targets Main?'))
    assert.equal(text.includes('trigger.deployment.service'), false)
    assert.equal(text.includes('Notify Review Channel'), false)
    assert.equal(text.includes('Track Review Issue'), false)
    assert.equal(text.includes('Isolated Orphan Step'), false)
  } finally {
    await dom.unmount()
  }
})

test('StepConfiguration shows an empty placeholder guidance state when a step is disconnected', async () => {
  const dom = await createDomEnvironment()
  try {
    const graph = buildBranchingGraph()
    const disconnectedStep = graph.nodes.find((node) => node.id === 'step-6')

    await dom.render(
      React.createElement(StepConfiguration, {
        step: disconnectedStep,
        graph,
      })
    )

    const text = dom.container.textContent
    assert.ok(text.includes('Connect this step to a trigger or upstream step to reference its outputs.'))
    assert.equal(text.includes('Trigger inputs:'), false)
    assert.equal(text.includes('Available step outputs:'), false)
  } finally {
    await dom.unmount()
  }
})

test('StepConfiguration inserts valid upstream placeholders into focused config fields and persists valid config', async () => {
  const dom = await createDomEnvironment()
  try {
    const graph = buildBranchingGraph()
    const linearStep = graph.nodes.find((node) => node.id === 'step-4')
    const configChanges = []
    const validationEvents = []

    await dom.render(
      React.createElement(StepConfiguration, {
        step: linearStep,
        graph,
        onConfigChange: (id, config) => configChanges.push({ id, config }),
        onValidationChange: (id, error) => validationEvents.push({ id, error }),
      })
    )

    const titleInput = findByLabelText(dom.container, 'Issue title')
    assert.ok(titleInput)
    await focusElement(titleInput)

    const triggerChip = findButton(dom.container, '{{trigger.pull_request.base}}')
    assert.ok(triggerChip)
    await clickElement(triggerChip)

    assert.equal(configChanges.length, 1)
    assert.equal(configChanges[0].id, 'step-4')
    assert.equal(configChanges[0].config.title, 'Review PR {{trigger.pull_request.base}}')
    assert.ok(dom.container.textContent.includes('Inserted into title!'))

    const descTextarea = findByLabelText(dom.container, 'Description')
    assert.ok(descTextarea)
    await focusElement(descTextarea)

    const slackChannelChip = findButton(dom.container, /Click to insert \{\{steps\.step-3\.channel\}\}/)
    assert.ok(slackChannelChip)
    await clickElement(slackChannelChip)

    assert.equal(configChanges.length, 2)
    assert.equal(configChanges[1].config.detail, 'Pending checks {{steps.step-3.channel}}')
    assert.equal(validationEvents.at(-1)?.error, '')
    assert.equal(findAll(dom.container, (n) => n.getAttribute?.('role') === 'alert').length, 0)
  } finally {
    await dom.unmount()
  }
})

test('StepConfiguration rejects invalid references and displays validation errors without emitting invalid config saves', async () => {
  const dom = await createDomEnvironment()
  try {
    const graph = buildBranchingGraph()
    const otherwiseStep = graph.nodes.find((node) => node.id === 'step-5')
    const configChanges = []
    const validationEvents = []

    await dom.render(
      React.createElement(StepConfiguration, {
        step: otherwiseStep,
        graph,
        onConfigChange: (id, config) => configChanges.push({ id, config }),
        onValidationChange: (id, error) => validationEvents.push({ id, error }),
      })
    )

    const messageTextarea = findByLabelText(dom.container, 'Message')
    assert.ok(messageTextarea)

    await changeControlValue(messageTextarea, 'Cross-branch {{steps.step-3.channel}}')
    assert.equal(configChanges.length, 0)
    const alertsAfterCrossBranch = findAll(dom.container, (n) => n.getAttribute?.('role') === 'alert')
    assert.equal(alertsAfterCrossBranch.length, 1)
    assert.match(alertsAfterCrossBranch[0].textContent, /not an accessible upstream step/)
    assert.match(validationEvents.at(-1)?.error || '', /not an accessible upstream step/)

    await changeControlValue(messageTextarea, 'Bad field {{steps.step-2.nonexistent}}')
    assert.equal(configChanges.length, 0)
    const alertsAfterBadField = findAll(dom.container, (n) => n.getAttribute?.('role') === 'alert')
    assert.equal(alertsAfterBadField.length, 1)
    assert.match(alertsAfterBadField[0].textContent, /does not expose output field/)

    await changeControlValue(messageTextarea, '   ')
    await changeControlValue(messageTextarea, 'Valid update {{steps.step-2.actual}}')
    assert.equal(configChanges.length, 2)
    assert.equal(configChanges[1].config.detail, 'Valid update {{steps.step-2.actual}}')
    assert.equal(findAll(dom.container, (n) => n.getAttribute?.('role') === 'alert').length, 0)
    assert.ok(findByText(dom.container, 'Changes save automatically.').length > 0)
  } finally {
    await dom.unmount()
  }
})
