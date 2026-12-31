import React, { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { validateWorkflowReferences } from '../services/workflowReferences'
import WorkflowHeader from '../components/WorkflowHeader'
import EditorToolbar from '../components/EditorToolbar'
import WorkflowCanvas from '../components/WorkflowCanvas'
import { IntentCapsule } from '../components/IntentCapsule'
import StepConfiguration from '../components/StepConfiguration'
import ExecutionMonitor from '../components/ExecutionMonitor'
import {
  getWorkflowGraph,
  saveWorkflowGraph,
  runWorkflow,
  listRuns,
  getRun,
} from '../services/workflowApi'

function getInspectorStep(graph) {
  const condition = graph.nodes.find((node) => node.type === 'condition')
  const node = condition || graph.nodes[0]
  if (!node) return null

  return {
    ...node,
    title: node.label,
    badge: `${String(graph.nodes.indexOf(node) + 1).padStart(2, '0')}  ·  ${node.type.toUpperCase()}`,
    description: node.type === 'condition'
      ? 'Continue only when the rules below match.'
      : '',
    detail: node.config.detail || '',
  }
}

function getGraphStructureError(graph) {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    return 'Workflow graph must contain nodes and edges.'
  }
  if (graph.nodes.length === 0 || graph.nodes.length > 50) {
    return 'Workflow graph must contain between 1 and 50 nodes.'
  }
  if (graph.edges.length > 100) {
    return 'Workflow graph cannot contain more than 100 connections.'
  }

  const nodesById = new Map()
  for (const node of graph.nodes) {
    if (!node || typeof node.id !== 'string' || !node.id.trim() || nodesById.has(node.id)) {
      return 'Workflow node IDs must be present and unique.'
    }
    if (!['trigger', 'condition', 'action'].includes(node.type)) {
      return 'Workflow contains an unsupported node type.'
    }
    if (!Number.isFinite(node.position?.x)
      || !Number.isFinite(node.position?.y)
      || Math.abs(node.position.x) > 10000
      || Math.abs(node.position.y) > 10000) {
      return 'Workflow node positions must be finite and within the canvas limits.'
    }
    nodesById.set(node.id, node)
  }

  const triggers = graph.nodes.filter((node) => node.type === 'trigger')
  if (triggers.length !== 1) {
    return 'Workflow must contain exactly one trigger node.'
  }

  const edgeIds = new Set()
  const edgeKeys = new Set()
  const adjacency = new Map(graph.nodes.map((node) => [node.id, []]))
  const matchConditions = new Set()
  for (const edge of graph.edges) {
    if (!edge || typeof edge.id !== 'string' || !edge.id.trim() || edgeIds.has(edge.id)) {
      return 'Workflow connection IDs must be present and unique.'
    }
    edgeIds.add(edge.id)
    const source = nodesById.get(edge.source)
    const target = nodesById.get(edge.target)
    if (!source || !target || edge.source === edge.target) {
      return 'Workflow connections must reference two different existing nodes.'
    }
    const edgeKey = `${edge.source}\u0000${edge.target}\u0000${edge.sourceHandle || ''}`
    if (edgeKeys.has(edgeKey)) {
      return 'Duplicate workflow connections are not allowed.'
    }
    edgeKeys.add(edgeKey)
    if (source.type === 'condition') {
      if (!['match', 'otherwise'].includes(edge.sourceHandle)) {
        return 'Condition connections must use the match or otherwise branch.'
      }
      if (edge.sourceHandle === 'match') matchConditions.add(source.id)
    } else if (edge.sourceHandle !== undefined) {
      return 'Only condition nodes can use branch handles.'
    }
    if (source.type === 'action') {
      return 'Action nodes cannot have outgoing connections.'
    }
    adjacency.get(source.id).push(target.id)
  }

  if (graph.edges.some((edge) => edge.target === triggers[0].id)) {
    return 'The trigger node cannot have incoming connections.'
  }
  if (graph.nodes.some((node) => node.type === 'condition' && !matchConditions.has(node.id))) {
    return 'Every condition must retain at least one match connection.'
  }

  const visited = new Set()
  const active = new Set()
  const visit = (nodeId) => {
    if (active.has(nodeId)) return false
    if (visited.has(nodeId)) return true
    active.add(nodeId)
    for (const targetId of adjacency.get(nodeId)) {
      if (!visit(targetId)) return false
    }
    active.delete(nodeId)
    visited.add(nodeId)
    return true
  }
  if (!visit(triggers[0].id)) {
    return 'Workflow connections cannot contain cycles.'
  }
  if (visited.size !== graph.nodes.length) {
    return 'Every workflow node must remain reachable from the trigger.'
  }
  return validateWorkflowReferences(graph)
}

export default function WorkflowStudio({ workflow, onPersistWorkflow, onGraphSaved, onRunCompleted }) {
  const workflowId = workflow?.id
  const initialGraph = workflow?.isGeneratedDraft ? workflow.graph : null
  const [graph, setGraph] = useState(null)
  const [graphLoading, setGraphLoading] = useState(Boolean(workflowId))
  const [graphLoadError, setGraphLoadError] = useState('')
  const [graphSaving, setGraphSaving] = useState(false)
  const [graphSaveError, setGraphSaveError] = useState('')
  const [graphSaveStatus, setGraphSaveStatus] = useState('saved')
  const [invalidConfiguration, setInvalidConfiguration] = useState(null)
  const graphRef = useRef(null)
  const savedGraphRef = useRef(null)
  const failedGraphCandidateRef = useRef(null)
  const failedGraphVersionRef = useRef(null)
  const graphSaveStatusRef = useRef('saved')
  const graphSaveErrorRef = useRef('')
  const invalidConfigurationRef = useRef(null)
  const graphLoadVersionRef = useRef(0)
  const runLoadVersionRef = useRef(0)
  const graphVersionRef = useRef(0)
  const savedGraphVersionRef = useRef(0)
  const saveQueueRef = useRef(Promise.resolve())
  const mountedRef = useRef(true)
  const [activeTab, setActiveTab] = useState('editor')
  const [selectedStep, setSelectedStep] = useState(null)
  const [showInspector, setShowInspector] = useState(() => window.innerWidth >= 768)
  const [notification, setNotification] = useState(null)
  const [intentEditorOpen, setIntentEditorOpen] = useState(false)
  const [intentDraft, setIntentDraft] = useState('')
  const [savingIntent, setSavingIntent] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [triggerInputEditorOpen, setTriggerInputEditorOpen] = useState(false)
  const [triggerInputDraft, setTriggerInputDraft] = useState('')
  const [triggerInputError, setTriggerInputError] = useState('')
  const [savingDraft, setSavingDraft] = useState(false)
  const [latestRun, setLatestRun] = useState(null)
  const [latestRunLoading, setLatestRunLoading] = useState(Boolean(workflowId))
  const [latestRunError, setLatestRunError] = useState('')
  const [definitionOpen, setDefinitionOpen] = useState(false)

  useEffect(() => {
    const viewport = window.matchMedia('(min-width: 768px)')
    const handleViewportChange = (event) => setShowInspector(event.matches)
    viewport.addEventListener('change', handleViewportChange)
    return () => viewport.removeEventListener('change', handleViewportChange)
  }, [])

  useEffect(() => {
    if (!definitionOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setDefinitionOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [definitionOpen])

  const updateGraphSaveStatus = (status) => {
    graphSaveStatusRef.current = status
    setGraphSaveStatus(status)
  }
  const updateGraphSaveError = (error) => {
    graphSaveErrorRef.current = error
    setGraphSaveError(error)
  }
  const handleConfigurationValidationChange = useCallback((nodeId, error) => {
    const invalid = error ? { nodeId, error } : null
    invalidConfigurationRef.current = invalid
    setInvalidConfiguration(invalid)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    let active = true
    const requestVersion = ++graphLoadVersionRef.current
    graphRef.current = null
    savedGraphRef.current = null
    failedGraphCandidateRef.current = null
    failedGraphVersionRef.current = null
    invalidConfigurationRef.current = null
    setInvalidConfiguration(null)
    setGraph(null)
    setGraphLoadError('')
    updateGraphSaveError('')
    updateGraphSaveStatus('saved')
    setGraphLoading(Boolean(workflowId))
    graphVersionRef.current = 0
    savedGraphVersionRef.current = 0

    if (!workflowId) {
      setGraphLoading(false)
      if (initialGraph) {
        graphRef.current = initialGraph
        setGraph(initialGraph)
        setGraphLoadError('')
        setSelectedStep(getInspectorStep(initialGraph))
        graphVersionRef.current = 1
        updateGraphSaveStatus('unsaved')
      } else {
        setGraphLoadError('Save this workflow before editing its graph.')
        setSelectedStep(null)
      }
      return () => {
        active = false
      }
    }

    getWorkflowGraph(workflowId)
      .then((data) => {
        if (!active || requestVersion !== graphLoadVersionRef.current) return
        graphRef.current = data.graph
        savedGraphRef.current = data.graph
        failedGraphCandidateRef.current = null
        failedGraphVersionRef.current = null
        setGraph(data.graph)
        setSelectedStep(getInspectorStep(data.graph))
        setGraphLoadError('')
      })
      .catch((error) => {
        if (active && requestVersion === graphLoadVersionRef.current) {
          setGraphLoadError(error.message || 'Could not load workflow graph.')
        }
      })
      .finally(() => {
        if (active && requestVersion === graphLoadVersionRef.current) {
          setGraphLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [workflowId, initialGraph])

  useEffect(() => {
    let active = true
    const requestVersion = ++runLoadVersionRef.current
    setLatestRun(null)
    setLatestRunError('')
    setLatestRunLoading(Boolean(workflowId))

    if (!workflowId) {
      setLatestRunLoading(false)
      return () => {
        active = false
      }
    }

    listRuns({ workflowId, limit: 1 })
      .then(async (runs) => {
        if (!active || requestVersion !== runLoadVersionRef.current || !runs.length) return
        const run = await getRun(runs[0].id)
        if (!active || requestVersion !== runLoadVersionRef.current) return
        setLatestRun(run)
      })
      .catch((error) => {
        if (active && requestVersion === runLoadVersionRef.current) {
          setLatestRunError(error.message || 'Could not load the latest workflow run.')
        }
      })
      .finally(() => {
        if (active && requestVersion === runLoadVersionRef.current) {
          setLatestRunLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [workflowId])

  const handleGraphChange = async (nextGraph) => {
    const validationError = getGraphStructureError(nextGraph)
    if (validationError) {
      updateGraphSaveError(validationError)
      updateGraphSaveStatus('failed')
      throw new Error(validationError)
    }
    failedGraphCandidateRef.current = null
    failedGraphVersionRef.current = null
    graphRef.current = nextGraph
    setGraph(nextGraph)
    updateGraphSaveError('')
    updateGraphSaveStatus('unsaved')
    const version = ++graphVersionRef.current

    if (!workflowId) return

    const saveRequest = saveQueueRef.current.then(async () => {
        if (version <= savedGraphVersionRef.current) return
        if (failedGraphVersionRef.current === graphVersionRef.current) return
        const graphToSave = graphRef.current
        const versionToSave = graphVersionRef.current
        if (!graphToSave) return
        if (mountedRef.current) setGraphSaving(true)
        updateGraphSaveStatus('saving')

        try {
          const data = await saveWorkflowGraph(workflowId, graphToSave)
          savedGraphVersionRef.current = versionToSave
          savedGraphRef.current = data.graph
          onGraphSaved?.(workflowId, {
            steps: data.steps ?? data.graph?.nodes?.length,
            updatedAt: data.updatedAt,
          })
          if (mountedRef.current && versionToSave === graphVersionRef.current) {
            failedGraphCandidateRef.current = null
            failedGraphVersionRef.current = null
            graphRef.current = data.graph
            setGraph(data.graph)
            updateGraphSaveError('')
            updateGraphSaveStatus('saved')
            setSelectedStep((currentStep) => {
              if (!currentStep) return currentStep
              const savedNode = data.graph.nodes.find((node) => node.id === currentStep.id)
              if (!savedNode) return getInspectorStep(data.graph)
              return {
                ...currentStep,
                ...savedNode,
                title: savedNode.label,
                detail: savedNode.config.detail || '',
              }
            })
          } else if (mountedRef.current) {
            updateGraphSaveStatus('unsaved')
          }
        } catch (error) {
          if (mountedRef.current && versionToSave === graphVersionRef.current) {
            failedGraphCandidateRef.current = graphToSave
            failedGraphVersionRef.current = versionToSave
            updateGraphSaveError(error.message || 'Could not save workflow graph.')
            updateGraphSaveStatus('failed')
          }
          throw error
        } finally {
          if (mountedRef.current) setGraphSaving(false)
        }
      })
    saveQueueRef.current = saveRequest.catch((error) => {
        if (mountedRef.current && failedGraphVersionRef.current === graphVersionRef.current) {
          setGraphSaving(false)
          updateGraphSaveError(error.message || 'Could not save workflow graph.')
          updateGraphSaveStatus('failed')
        }
      })
    return saveRequest
  }

  const handleNodeConfigChange = (nodeId, config) => {
    const currentGraph = graphRef.current
    if (!currentGraph) return
    const nextGraph = {
      ...currentGraph,
      nodes: currentGraph.nodes.map((node) => (
        node.id === nodeId ? { ...node, config } : node
      )),
    }
    const updatedNode = nextGraph.nodes.find((node) => node.id === nodeId)
    setSelectedStep((currentStep) => (
      currentStep?.id === nodeId
        ? { ...currentStep, config, detail: config.detail || '' }
        : currentStep
    ))
    handleGraphChange(nextGraph).catch((error) => {
      showToast(`Could not save node configuration: ${error.message}`)
    })
    return updatedNode
  }

  const handleChangeActionBranch = async (nodeId, branch) => {
    const currentGraph = graphRef.current
    if (!currentGraph) return
    if (!['match', 'otherwise'].includes(branch)) {
      showToast('Choose a valid condition branch.')
      return
    }

    const action = currentGraph.nodes.find((node) => node.id === nodeId)
    const condition = currentGraph.nodes.find((node) => node.type === 'condition')
    if (!action || action.type !== 'action' || !condition) {
      showToast('Could not update the connection: action or condition node was not found.')
      return
    }

    const incomingEdges = currentGraph.edges.filter((edge) => edge.target === nodeId)
    if (incomingEdges.length === 1
      && incomingEdges[0].source === condition.id
      && incomingEdges[0].sourceHandle === branch) {
      return 'already-connected'
    }

    const nextEdges = currentGraph.edges.filter((edge) => edge.target !== nodeId)
    nextEdges.push({
      id: incomingEdges[0]?.id || `edge-${crypto.randomUUID()}`,
      source: condition.id,
      target: nodeId,
      sourceHandle: branch,
      label: branch,
    })
    const nextGraph = { ...currentGraph, edges: nextEdges }

    try {
      await handleGraphChange(nextGraph)
      showToast(
        workflowId
          ? `Connected "${action.label}" to the ${branch} branch.`
          : `Connected "${action.label}" to the ${branch} branch in draft.`
      )
      return true
    } catch (error) {
      showToast(`Could not update the connection: ${error.message}`)
      return false
    }
  }

  const handleRemoveAction = async (nodeId) => {
    const currentGraph = graphRef.current
    if (!currentGraph) return
    const action = currentGraph.nodes.find((node) => node.id === nodeId)
    if (!action || action.type !== 'action') {
      showToast('Only action nodes can be removed in this stage.')
      return
    }

    const nextGraph = {
      ...currentGraph,
      nodes: currentGraph.nodes.filter((node) => node.id !== nodeId),
      edges: currentGraph.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId),
    }

    try {
      await handleGraphChange(nextGraph)
      if (selectedStep?.id === nodeId) {
        invalidConfigurationRef.current = null
        setInvalidConfiguration(null)
        setSelectedStep(getInspectorStep(nextGraph))
      }
      showToast(
        workflowId
          ? `Removed "${action.label}".`
          : `Removed "${action.label}" from draft.`
      )
    } catch (error) {
      showToast(`Could not remove "${action.label}": ${error.message}`)
    }
  }

  const handleRetryGraphLoad = () => {
    if (!workflowId) return
    const requestVersion = ++graphLoadVersionRef.current
    setGraph(null)
    graphRef.current = null
    setGraphLoadError('')
    setGraphLoading(true)
    getWorkflowGraph(workflowId)
      .then((data) => {
        if (!mountedRef.current || requestVersion !== graphLoadVersionRef.current) return
        graphRef.current = data.graph
        savedGraphRef.current = data.graph
        failedGraphCandidateRef.current = null
        failedGraphVersionRef.current = null
        graphVersionRef.current = 0
        savedGraphVersionRef.current = 0
        setGraph(data.graph)
        setSelectedStep(getInspectorStep(data.graph))
        updateGraphSaveError('')
        updateGraphSaveStatus('saved')
      })
      .catch((error) => {
        if (mountedRef.current && requestVersion === graphLoadVersionRef.current) {
          setGraphLoadError(error.message || 'Could not load workflow graph.')
        }
      })
      .finally(() => {
        if (mountedRef.current && requestVersion === graphLoadVersionRef.current) {
          setGraphLoading(false)
        }
      })
  }

  const handleRetryGraphSave = () => {
    const failedCandidate = failedGraphCandidateRef.current
    if (failedCandidate) {
      handleGraphChange(failedCandidate).catch((error) => {
        showToast(`Could not retry saving workflow graph: ${error.message}`)
      })
      return
    }

    handleRetryGraphLoad()
  }

  const handleAddAction = async (actionType) => {
    if (!graphRef.current) return
    const graph = graphRef.current
    if (graph.nodes.length >= 50) {
      showToast('This workflow has reached the 50-step limit.')
      return
    }

    const condition = graph.nodes.find((node) => node.type === 'condition')
    if (!condition) {
      showToast('Add a condition step before adding a branched action.')
      return
    }

    const action = actionType === 'slack'
      ? {
          type: 'action',
          label: 'Notify #engineering',
          config: {
            handler: 'mock.slack.notify',
            channel: '#engineering',
            detail: 'Mock Slack notification to #engineering',
          },
        }
      : actionType === 'linear'
        ? {
            type: 'action',
            label: 'Create Linear issue',
            config: {
              handler: 'mock.linear.createIssue',
              title: 'Production Deploy Failed',
              detail: 'Mock Linear incident issue',
            },
          }
        : null
    if (!action) return

    const actionNodes = graph.nodes.filter((node) => node.type === 'action')
    const x = Math.max(700, ...actionNodes.map((node) => node.position.x))
    let y = 110
    while (graph.nodes.some((node) => {
      const width = node.type === 'action' ? 276 : 248
      const overlapsHorizontally = x < node.position.x + width && x + 276 > node.position.x
      const overlapsVertically = y < node.position.y + 150 && y + 150 > node.position.y
      return overlapsHorizontally && overlapsVertically
    })) {
      y += 180
    }

    const newNode = {
      id: `action-${crypto.randomUUID()}`,
      ...action,
      position: { x, y },
    }
    const newEdge = {
      id: `edge-${crypto.randomUUID()}`,
      source: condition.id,
      target: newNode.id,
      sourceHandle: 'match',
      label: 'match',
    }
    const nextGraph = {
      ...graph,
      nodes: [...graph.nodes, newNode],
      edges: [...graph.edges, newEdge],
    }

    setSelectedStep({
      ...newNode,
      title: newNode.label,
      badge: `${String(nextGraph.nodes.length).padStart(2, '0')}  ·  ACTION`,
      description: 'Configured mock action.',
      detail: newNode.config.detail,
    })
    invalidConfigurationRef.current = null
    setInvalidConfiguration(null)
    setShowInspector(true)

    try {
      await handleGraphChange(nextGraph)
      showToast(
        workflowId
          ? `${newNode.label} added and saved.`
          : `${newNode.label} added to draft. Click "Save workflow" to persist.`
      )
    } catch (error) {
      showToast(`Could not save ${newNode.label}: ${error.message}`)
    }
  }

  const showToast = (msg) => {
    setNotification(msg)
    setTimeout(() => setNotification(null), 3000)
  }

  const handleRunWorkflow = async () => {
    const runBlockedReason = !workflowId
      ? 'Save this workflow before running.'
      : graphLoading
        ? 'Wait for the workflow graph to finish loading.'
        : graphLoadError
          ? 'Reload the workflow graph before running.'
        : invalidConfigurationRef.current
          ? `Fix the invalid configuration for ${selectedStep?.title || 'the selected node'} before running.`
          : graphSaveStatusRef.current === 'failed' || graphSaveErrorRef.current
            ? 'Resolve the graph save error before running.'
            : graphSaving
              || graphSaveStatusRef.current === 'unsaved'
              || graphSaveStatusRef.current === 'saving'
              || graphVersionRef.current > savedGraphVersionRef.current
              ? 'Wait for graph changes to finish saving before running.'
              : ''
    if (isRunning) return
    if (runBlockedReason) {
      showToast(runBlockedReason)
      return
    }

    setTriggerInputDraft(JSON.stringify({
      deployment: {
        environment: 'production',
        state: 'failure',
        service: 'storefront',
      },
    }, null, 2))
    setTriggerInputError('')
    setTriggerInputEditorOpen(true)
  }

  const handleSubmitRun = async (event) => {
    event.preventDefault()
    if (isRunning) return

    let triggerInput
    try {
      triggerInput = JSON.parse(triggerInputDraft)
    } catch (error) {
      setTriggerInputError(`Invalid JSON: ${error.message}`)
      return
    }
    if (triggerInput === null || typeof triggerInput !== 'object' || Array.isArray(triggerInput)) {
      setTriggerInputError('Trigger input must be a JSON object. Arrays, null, and primitive values are not allowed.')
      return
    }

    setTriggerInputEditorOpen(false)
    setTriggerInputError('')
    runLoadVersionRef.current += 1
    setLatestRunLoading(false)
    setLatestRunError('')
    setIsRunning(true)
    try {
      const run = await runWorkflow(workflowId, triggerInput)
      if (!mountedRef.current) return
      setLatestRun(run)
      onRunCompleted?.(run)
      if (run.status === 'succeeded') {
        showToast(`Workflow executed successfully! All ${run.nodes?.length || 4} steps completed.`)
      } else if (run.status === 'failed') {
        showToast(`Workflow execution failed: ${run.error || 'Step failed'}`)
      } else {
        showToast(`Workflow finished with status: ${run.status}`)
      }
    } catch (err) {
      if (mountedRef.current) {
        showToast(`Execution failed: ${err.message}`)
      }
    } finally {
      if (mountedRef.current) {
        setIsRunning(false)
      }
    }
  }

  const handleShare = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(window.location.href)
    }
    showToast('Workflow share link copied to clipboard!')
  }

  const handleViewDefinition = () => {
    if (!graphRef.current && !graph) return
    setDefinitionOpen(true)
  }

  const handlePublish = async () => {
    if (!onPersistWorkflow) {
      showToast('Workflow persistence is unavailable.')
      return
    }
    if (workflow?.isGeneratedDraft) {
      showToast('Save this generated workflow before publishing it.')
      return
    }
    try {
      await onPersistWorkflow({ status: 'Active' })
      showToast(`Published "${workflow?.title || 'Workflow'}" to active runtime!`)
    } catch (err) {
      showToast(`Could not publish workflow: ${err.message}`)
    }
  }

  const handleSaveIntent = async (event) => {
    event.preventDefault()
    if (!onPersistWorkflow) {
      showToast('Workflow persistence is unavailable.')
      return
    }

    setSavingIntent(true)
    try {
      await onPersistWorkflow({
        intentText: intentDraft,
        ...(workflow?.isGeneratedDraft ? { graph: graphRef.current } : {}),
      })
      setIntentEditorOpen(false)
      showToast('Workflow intent updated successfully!')
    } catch (err) {
      showToast(`Could not save intent: ${err.message}`)
    } finally {
      setSavingIntent(false)
    }
  }

  const handleSaveGeneratedDraft = async () => {
    if (!onPersistWorkflow || !graphRef.current || savingDraft) return
    if (invalidConfigurationRef.current) {
      showToast(`Fix the invalid configuration for ${selectedStep?.title || 'the selected node'} before saving.`)
      return
    }
    setSavingDraft(true)
    try {
      await onPersistWorkflow({
        intentText: workflow?.intentText || '',
        graph: graphRef.current,
      })
    } catch (error) {
      showToast(`Could not save workflow: ${error.message}`)
    } finally {
      setSavingDraft(false)
    }
  }

  const graphSavePending = graphSaving
    || graphSaveStatus === 'unsaved'
    || graphSaveStatus === 'saving'
    || graphVersionRef.current > savedGraphVersionRef.current
  const runDisabledReason = !workflowId
    ? 'Save this workflow before running.'
    : graphLoading
      ? 'Wait for the workflow graph to finish loading.'
      : graphLoadError
        ? 'Reload the workflow graph before running.'
      : invalidConfiguration
        ? `Fix configuration: ${invalidConfiguration.error}`
        : graphSaveStatus === 'failed' || Boolean(graphSaveError)
          ? 'Resolve the graph save error before running.'
          : graphSavePending
            ? 'Wait for graph changes to finish saving before running.'
            : ''

  const structureError = graph ? getGraphStructureError(graph) : null
  const validationState = graphLoading
    ? { status: 'loading', label: 'Validating workflow...' }
    : graphLoadError
      ? { status: 'error', label: 'Graph failed to load' }
      : invalidConfiguration
        ? { status: 'invalid', label: invalidConfiguration.error }
        : structureError
          ? { status: 'invalid', label: structureError }
          : graphSaveError
            ? { status: 'error', label: 'Unsaved graph error' }
            : !graph
              ? { status: 'loading', label: 'No workflow graph loaded' }
              : { status: 'valid', label: 'Workflow graph is valid' }

  const activeGraphForDefinition = graphRef.current || graph
  const activeDefinition = activeGraphForDefinition
    ? JSON.stringify({
      id: workflowId || null,
      title: workflow?.title || 'Untitled Workflow',
      intent: workflow?.intentText || '',
      nodes: activeGraphForDefinition.nodes,
      edges: activeGraphForDefinition.edges,
      safety: {
        safeEngine: true,
        arbitraryCodeAllowed: false,
      },
    }, null, 2)
    : ''

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-[#f7f8f5] relative">
      {/* Toast Notification Alert */}
      {notification && (
        <div className="absolute top-4 right-4 z-50 px-4 py-2.5 rounded-lg bg-[#365a43] text-white text-xs font-medium shadow-[0_4px_16px_rgba(54,90,67,0.3)] animate-fade-in flex items-center gap-2">
          <span>{notification}</span>
        </div>
      )}

      {definitionOpen && activeDefinition && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-[#252e29]/30 p-3 sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setDefinitionOpen(false)
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="workflow-definition-title"
            className="w-full max-w-2xl rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-4 sm:p-5 shadow-[0_8px_32px_rgba(30,46,26,0.16)] flex flex-col max-h-[88vh]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="workflow-definition-title" className="text-sm font-semibold text-[#252e29]">
                  Workflow DAG Definition
                </h2>
                <p className="mt-1 text-xs text-[#576558]">
                  Read-only JSON snapshot of the active workflow graph.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDefinitionOpen(false)}
                aria-label="Close definition"
                className="p-1.5 rounded-[7px] text-[#747f70] hover:text-[#252e29] hover:bg-[#f1f4ee] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="mt-4 flex-1 overflow-auto rounded-lg border border-[#e3e7df] bg-[#f7f8f5] p-3.5 text-[11px] leading-relaxed font-mono text-[#252e29]">
              {activeDefinition}
            </pre>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setDefinitionOpen(false)}
                className="rounded-[7px] border border-[#e3e7df] bg-[#fdfffc] px-3 py-2 text-xs font-medium text-[#576558] transition hover:bg-[#f1f4ee] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {intentEditorOpen && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#252e29]/20 p-3 sm:p-5">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="intent-editor-title"
            onSubmit={handleSaveIntent}
            className="w-full max-w-xl max-h-[90%] overflow-y-auto rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-4 sm:p-5 shadow-[0_8px_32px_rgba(30,46,26,0.16)]"
          >
            <h2 id="intent-editor-title" className="text-sm font-semibold text-[#252e29]">
              Edit workflow intent
            </h2>
            <p className="mt-1 text-xs text-[#576558]">
              Describe the outcome this workflow should orchestrate.
            </p>
            <label htmlFor="intent-editor-text" className="mt-4 block text-xs font-medium text-[#576558]">
              Natural-language intent
            </label>
            <textarea
              autoFocus
              id="intent-editor-text"
              value={intentDraft}
              onChange={(event) => setIntentDraft(event.target.value)}
              rows={5}
              className="mt-2 w-full resize-y rounded-lg border border-[#d8e0d0] bg-white p-3 text-xs leading-relaxed text-[#252e29] focus:border-[#365a43] focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIntentEditorOpen(false)}
                disabled={savingIntent}
                className="rounded-[7px] border border-[#e3e7df] bg-[#fdfffc] px-3 py-2 text-xs font-medium text-[#576558] transition hover:bg-[#f1f4ee] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingIntent}
                className="rounded-[7px] bg-[#365a43] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#2b4935] disabled:opacity-60"
              >
                {savingIntent ? 'Saving...' : 'Save intent'}
              </button>
            </div>
          </form>
        </div>
      )}

      {triggerInputEditorOpen && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-[#252e29]/30 p-3 sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setTriggerInputEditorOpen(false)
              setTriggerInputError('')
            }
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="trigger-input-title"
            onSubmit={handleSubmitRun}
            className="w-full max-w-2xl max-h-[90%] overflow-y-auto rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-4 sm:p-5 shadow-[0_8px_32px_rgba(30,46,26,0.2)]"
          >
            <h2 id="trigger-input-title" className="text-sm font-semibold text-[#252e29]">
              Configure trigger input
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#576558]">
              Provide the JSON object for this run. This input is used only for the current execution.
            </p>
            <label htmlFor="trigger-input-json" className="mt-4 block text-xs font-medium text-[#576558]">
              Trigger input (JSON)
            </label>
            <textarea
              autoFocus
              id="trigger-input-json"
              value={triggerInputDraft}
              onChange={(event) => {
                setTriggerInputDraft(event.target.value)
                if (triggerInputError) setTriggerInputError('')
              }}
              rows={12}
              spellCheck="false"
              aria-invalid={Boolean(triggerInputError)}
              aria-describedby={triggerInputError ? 'trigger-input-error' : 'trigger-input-hint'}
              className="mt-2 w-full resize-y rounded-lg border border-[#d8e0d0] bg-[#f7f8f5] p-3 font-mono text-xs leading-relaxed text-[#252e29] focus:border-[#365a43] focus:outline-none"
            />
            {triggerInputError ? (
              <p id="trigger-input-error" role="alert" className="mt-2 text-xs leading-relaxed text-[#a8423f]">
                {triggerInputError}
              </p>
            ) : (
              <p id="trigger-input-hint" className="mt-2 text-[10px] text-[#747f70]">
                The root value must be an object, for example {'{'}&quot;deployment&quot;: {'{'}...{'}'}{'}'}.
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setTriggerInputEditorOpen(false)
                  setTriggerInputError('')
                }}
                className="rounded-[7px] border border-[#e3e7df] bg-[#fdfffc] px-3 py-2 text-xs font-medium text-[#576558] transition hover:bg-[#f1f4ee]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isRunning}
                className="rounded-[7px] bg-[#365a43] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#2b4935] disabled:cursor-not-allowed disabled:opacity-60"
              >
                Run Workflow
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Workflow Title & Global Actions Header (Figma: 96px) */}
      <WorkflowHeader 
        workflowTitle={workflow?.title || "Deployment guardian"}
        status={workflow?.status || "Draft"}
        isRunning={isRunning}
        savingDraft={savingDraft}
        onSaveDraft={workflow?.isGeneratedDraft ? handleSaveGeneratedDraft : undefined}
        saveState={invalidConfiguration ? 'unsaved' : graphSaveStatus}
        runDisabledReason={runDisabledReason}
        onRunWorkflow={handleRunWorkflow}
        onShare={handleShare}
      />

      {/* Editor Sub-toolbar (Figma: 76px) */}
      <EditorToolbar 
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        validationState={validationState}
        definitionDisabled={!graph}
        onViewDefinition={handleViewDefinition}
        onPublish={handlePublish}
      />

      {/* Central Split Area: Canvas + Step Configuration Inspector */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        
        {/* Canvas Studio Container with Intent Capsule & Collapsible Monitor */}
        <div className="flex-1 flex flex-col min-w-0 h-full relative overflow-hidden">
          
          {/* Main Visual Canvas Area */}
          <div className="flex-1 h-full min-h-0 flex flex-col lg:block relative overflow-hidden">
            {/* Intent Capsule (Stacked above canvas below lg, floating top-left on desktop) */}
            <IntentCapsule 
              intentText={workflow?.intentText}
              stepCount={graph?.nodes?.length ?? null}
              autoSynced={Boolean(workflowId)}
              onEditIntent={() => {
                setIntentDraft(workflow?.intentText || '')
                setIntentEditorOpen(true)
              }}
            />

            {/* Interactive Flowchart Graph Canvas */}
            <WorkflowCanvas 
              graph={graph}
              latestRun={latestRun}
              loading={graphLoading}
              loadError={graphLoadError}
              saving={graphSaving}
              saveError={graphSaveError}
              saveRetryLabel={failedGraphCandidateRef.current ? 'Retry' : 'Reload saved graph'}
              onRetryLoad={handleRetryGraphLoad}
              onRetrySave={handleRetryGraphSave}
              onGraphChange={handleGraphChange}
              selectedStepId={selectedStep?.id}
              onSelectStep={(step) => {
                invalidConfigurationRef.current = null
                setInvalidConfiguration(null)
                setSelectedStep({
                  ...step,
                  title: step.label,
                  description: step.type === 'condition'
                    ? 'Continue only when the rules below match.'
                    : '',
                  detail: step.config.detail || '',
                })
                setShowInspector(true)
              }}
              onAddStep={handleAddAction}
              onChangeActionBranch={handleChangeActionBranch}
              onRemoveStep={handleRemoveAction}
            />
          </div>

          {/* Bottom Execution Monitor Toggle & Drawer */}
          <ExecutionMonitor
            latestRun={latestRun}
            latestRunLoading={latestRunLoading}
            latestRunError={latestRunError}
            isRunning={isRunning}
            defaultExpanded={false}
          />
        </div>

        {/* Right Step Configuration Inspector (Figma: 320px) */}
        {showInspector && (
          <StepConfiguration 
            step={selectedStep}
            graph={graph}
            latestRun={latestRun}
            latestRunLoading={latestRunLoading}
            latestRunError={latestRunError}
            autoSaveEnabled={Boolean(workflowId)}
            onClose={() => setShowInspector(false)}
            onConfigChange={handleNodeConfigChange}
            onValidationChange={handleConfigurationValidationChange}
          />
        )}

      </div>
    </div>
  )
}
