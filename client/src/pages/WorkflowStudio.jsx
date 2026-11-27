import React, { useEffect, useRef, useState } from 'react'
import WorkflowHeader from '../components/WorkflowHeader'
import EditorToolbar from '../components/EditorToolbar'
import WorkflowCanvas from '../components/WorkflowCanvas'
import { IntentCapsule } from '../components/IntentCapsule'
import StepConfiguration from '../components/StepConfiguration'
import ExecutionMonitor from '../components/ExecutionMonitor'
import { getWorkflowGraph, saveWorkflowGraph, runWorkflow } from '../services/workflowApi'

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

export default function WorkflowStudio({ workflow, onPersistWorkflow }) {
  const workflowId = workflow?.id
  const [graph, setGraph] = useState(null)
  const [graphLoading, setGraphLoading] = useState(Boolean(workflowId))
  const [graphLoadError, setGraphLoadError] = useState('')
  const [graphSaving, setGraphSaving] = useState(false)
  const [graphSaveError, setGraphSaveError] = useState('')
  const graphRef = useRef(null)
  const graphLoadVersionRef = useRef(0)
  const graphVersionRef = useRef(0)
  const savedGraphVersionRef = useRef(0)
  const saveQueueRef = useRef(Promise.resolve())
  const mountedRef = useRef(true)
  const [activeTab, setActiveTab] = useState('editor')
  const [selectedStep, setSelectedStep] = useState(null)
  const [showInspector, setShowInspector] = useState(true)
  const [notification, setNotification] = useState(null)
  const [intentEditorOpen, setIntentEditorOpen] = useState(false)
  const [intentDraft, setIntentDraft] = useState('')
  const [savingIntent, setSavingIntent] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [latestRun, setLatestRun] = useState(null)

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
    setGraph(null)
    setGraphLoadError('')
    setGraphSaveError('')
    setGraphLoading(Boolean(workflowId))
    graphVersionRef.current = 0
    savedGraphVersionRef.current = 0

    if (!workflowId) {
      setGraphLoading(false)
      setGraphLoadError('Save this workflow before editing its graph.')
      setSelectedStep(null)
      return () => {
        active = false
      }
    }

    getWorkflowGraph(workflowId)
      .then((data) => {
        if (!active || requestVersion !== graphLoadVersionRef.current) return
        graphRef.current = data.graph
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
  }, [workflowId])

  const handleGraphChange = (nextGraph) => {
    if (!workflowId) return
    graphRef.current = nextGraph
    setGraph(nextGraph)
    setGraphSaveError('')
    const version = ++graphVersionRef.current

    const saveRequest = saveQueueRef.current.then(async () => {
        if (version <= savedGraphVersionRef.current) return
        const graphToSave = graphRef.current
        const versionToSave = graphVersionRef.current
        if (!graphToSave) return
        if (mountedRef.current) setGraphSaving(true)

        try {
          const data = await saveWorkflowGraph(workflowId, graphToSave)
          savedGraphVersionRef.current = versionToSave
          if (mountedRef.current && versionToSave === graphVersionRef.current) {
            graphRef.current = data.graph
            setGraph(data.graph)
            setGraphSaveError('')
            setSelectedStep((currentStep) => {
              if (!currentStep) return currentStep
              const savedNode = data.graph.nodes.find((node) => node.id === currentStep.id)
              if (!savedNode) return currentStep
              return {
                ...currentStep,
                ...savedNode,
                title: savedNode.label,
                detail: savedNode.config.detail || '',
              }
            })
          }
        } finally {
          if (mountedRef.current) setGraphSaving(false)
        }
      })
    saveQueueRef.current = saveRequest.catch((error) => {
        if (mountedRef.current) {
          setGraphSaving(false)
          setGraphSaveError(error.message || 'Could not save workflow graph.')
        }
      })
    return saveRequest
  }

  const handleNodeConfigChange = (nodeId, config) => {
    const currentGraph = graphRef.current
    if (!currentGraph || !workflowId) return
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
        setGraph(data.graph)
        setSelectedStep(getInspectorStep(data.graph))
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

  const handleAddAction = async (actionType) => {
    if (!graphRef.current || !workflowId) return
    const graph = graphRef.current
    if (graph.nodes.length >= 50) {
      showToast('This workflow has reached the 50-step limit.')
      return
    }

    const condition = graph.nodes.find(
      (node) => node.type === 'condition' && node.label === 'Production failure?'
    )
    if (!condition) {
      showToast('Could not add an action: Production failure? condition was not found.')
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
    setShowInspector(true)

    try {
      await handleGraphChange(nextGraph)
      showToast(`${newNode.label} added and saved.`)
    } catch (error) {
      showToast(`Could not save ${newNode.label}: ${error.message}`)
    }
  }

  const showToast = (msg) => {
    setNotification(msg)
    setTimeout(() => setNotification(null), 3000)
  }

  const handleRunWorkflow = async () => {
    if (!workflowId) {
      showToast('Please save this workflow before running.')
      return
    }
    if (isRunning) return

    setIsRunning(true)
    try {
      const run = await runWorkflow(workflowId)
      if (!mountedRef.current) return
      setLatestRun(run)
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
    const def = JSON.stringify({
      id: workflow?.title?.toLowerCase().replace(/\s+/g, '-') || 'custom-flow',
      intent: workflow?.intentText,
      trigger: "github.deployment_status",
      conditions: [{ field: "deployment.environment", op: "equals", value: "production" }],
      actions: ["slack.notify_channel", "linear.create_issue"],
      safety: { safeEngine: true, arbitraryCodeAllowed: false }
    }, null, 2)
    prompt("Workflow DAG JSON Definition (Read-only):", def)
  }

  const handlePublish = async () => {
    if (!onPersistWorkflow) {
      showToast('Workflow persistence is unavailable.')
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
      await onPersistWorkflow({ intentText: intentDraft })
      setIntentEditorOpen(false)
      showToast('Workflow intent updated successfully!')
    } catch (err) {
      showToast(`Could not save intent: ${err.message}`)
    } finally {
      setSavingIntent(false)
    }
  }

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-[#f7f8f5] relative">
      {/* Toast Notification Alert */}
      {notification && (
        <div className="absolute top-4 right-4 z-50 px-4 py-2.5 rounded-lg bg-[#365a43] text-white text-xs font-medium shadow-[0_4px_16px_rgba(54,90,67,0.3)] animate-fade-in flex items-center gap-2">
          <span>{notification}</span>
        </div>
      )}

      {intentEditorOpen && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#252e29]/20 p-5">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="intent-editor-title"
            onSubmit={handleSaveIntent}
            className="w-full max-w-xl rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-5 shadow-[0_8px_32px_rgba(30,46,26,0.16)]"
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

      {/* Workflow Title & Global Actions Header (Figma: 96px) */}
      <WorkflowHeader 
        workflowTitle={workflow?.title || "Deployment guardian"}
        status={workflow?.status || "Draft"}
        isRunning={isRunning}
        onRunWorkflow={handleRunWorkflow}
        onShare={handleShare}
      />

      {/* Editor Sub-toolbar (Figma: 76px) */}
      <EditorToolbar 
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onViewDefinition={handleViewDefinition}
        onPublish={handlePublish}
      />

      {/* Central Split Area: Canvas + Step Configuration Inspector */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        
        {/* Canvas Studio Container with Intent Capsule & Collapsible Monitor */}
        <div className="flex-1 flex flex-col min-w-0 h-full relative overflow-hidden">
          
          {/* Main Visual Canvas Area */}
          <div className="flex-1 h-full min-h-0 relative overflow-hidden">
            {/* Intent Capsule Floating Top-Left */}
            <IntentCapsule 
              intentText={workflow?.intentText}
              onEditIntent={() => {
                setIntentDraft(workflow?.intentText || '')
                setIntentEditorOpen(true)
              }}
            />

            {/* Interactive Flowchart Graph Canvas */}
            <WorkflowCanvas 
              graph={graph}
              loading={graphLoading}
              loadError={graphLoadError}
              saving={graphSaving}
              saveError={graphSaveError}
              onRetryLoad={handleRetryGraphLoad}
              onRetrySave={() => {
                if (graphRef.current) handleGraphChange(graphRef.current)
              }}
              onGraphChange={handleGraphChange}
              selectedStepId={selectedStep?.id}
              onSelectStep={(step) => {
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
            />
          </div>

          {/* Bottom Execution Monitor Toggle & Drawer */}
          <ExecutionMonitor latestRun={latestRun} isRunning={isRunning} defaultExpanded={false} />
        </div>

        {/* Right Step Configuration Inspector (Figma: 320px) */}
        {showInspector && (
          <StepConfiguration 
            step={selectedStep}
            onClose={() => setShowInspector(false)}
            onConfigChange={handleNodeConfigChange}
          />
        )}

      </div>
    </div>
  )
}
