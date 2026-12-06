import React, { useEffect, useRef, useState } from 'react'
import {
  GitBranch,
  GitFork,
  MessageSquare,
  AlertCircle,
  MoreHorizontal,
  Check,
  Plus,
  MousePointer,
  Minus,
  Maximize2,
  Minimize2,
} from 'lucide-react'

export default function WorkflowCanvas({
  graph,
  latestRun = null,
  loading = false,
  loadError = '',
  saving = false,
  saveError = '',
  saveRetryLabel = 'Retry',
  onRetryLoad,
  onRetrySave,
  onGraphChange,
  selectedStepId,
  onSelectStep,
  onAddStep,
  onChangeActionBranch,
  onRemoveStep,
}) {
  const [zoomLevel, setZoomLevel] = useState(1)
  const [dragPosition, setDragPosition] = useState(null)
  const [showActionPicker, setShowActionPicker] = useState(false)
  const [openActionMenuId, setOpenActionMenuId] = useState(null)
  const [confirmRemoveId, setConfirmRemoveId] = useState(null)
  const [pendingBranch, setPendingBranch] = useState(null)
  const [connectingActionId, setConnectingActionId] = useState(null)
  const [connectionStatus, setConnectionStatus] = useState('')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState('')
  const canvasRef = useRef(null)
  const dragRef = useRef(null)
  const suppressClickRef = useRef(false)

  useEffect(() => {
    const syncFullscreenState = () => {
      setIsFullscreen(document.fullscreenElement === canvasRef.current)
    }

    document.addEventListener('fullscreenchange', syncFullscreenState)
    return () => document.removeEventListener('fullscreenchange', syncFullscreenState)
  }, [])

  useEffect(() => {
    if (!isFullscreen) return undefined

    const handleFullscreenKeyDown = (event) => {
      if (event.key !== 'Escape' || document.fullscreenElement !== canvasRef.current) return
      event.preventDefault()
      document.exitFullscreen().catch(() => {
        setFullscreenError('Could not exit fullscreen. Please try again.')
      })
    }

    document.addEventListener('keydown', handleFullscreenKeyDown, true)
    return () => document.removeEventListener('keydown', handleFullscreenKeyDown, true)
  }, [isFullscreen])

  const toggleFullscreen = async () => {
    const canvasElement = canvasRef.current
    if (!canvasElement) return

    setFullscreenError('')
    try {
      if (document.fullscreenElement === canvasElement) {
        await document.exitFullscreen()
      } else if (document.fullscreenElement) {
        await document.exitFullscreen()
        await canvasElement.requestFullscreen()
      } else if (canvasElement.requestFullscreen) {
        await canvasElement.requestFullscreen()
      } else {
        setFullscreenError('Fullscreen is not supported by this browser.')
      }
    } catch {
      setFullscreenError('Could not change fullscreen mode. Check your browser permissions and try again.')
    }
  }
  const displayedGraph = dragPosition && graph
    ? {
      ...graph,
      nodes: graph.nodes.map((node) => (
        node.id === dragPosition.id
          ? { ...node, position: { x: dragPosition.x, y: dragPosition.y } }
          : node
      )),
    }
    : graph
  const nodes = displayedGraph?.nodes || []
  const edges = displayedGraph?.edges || []
  const runNodesById = new Map((latestRun?.nodes || []).map((runNode) => [runNode.nodeId, runNode]))
  const steps = nodes.map((node, index) => {
    const Icon = node.type === 'trigger'
      ? GitBranch
      : node.type === 'condition'
        ? GitFork
        : node.config.handler === 'mock.linear.createIssue'
          ? AlertCircle
          : MessageSquare
    const configDetail = node.type === 'condition'
      ? `${node.config.field} ${node.config.operator} ${JSON.stringify(node.config.value)}`
      : node.type === 'trigger'
        ? node.config.event
        : node.config.detail || (node.config.handler === 'mock.slack.notify'
          ? `Channel: ${node.config.channel}`
          : `Issue: ${node.config.title}`)
    const runNode = runNodesById.get(node.id)
    const fallbackMeta = node.type === 'trigger'
      ? 'Trigger input'
      : node.type === 'condition'
        ? 'Branch rule'
        : 'Local mock action'
    let meta = fallbackMeta
    if (runNode) {
      const start = runNode.startedAt ? new Date(runNode.startedAt).getTime() : NaN
      const end = runNode.finishedAt ? new Date(runNode.finishedAt).getTime() : NaN
      const duration = Number.isFinite(start) && Number.isFinite(end)
        ? `${Math.max(0, end - start)} ms`
        : null
      const statusLabel = runNode.status.charAt(0).toUpperCase() + runNode.status.slice(1)
      meta = duration ? `${statusLabel} · ${duration}` : statusLabel
    }

    return {
      ...node,
      badge: `${String(index + 1).padStart(2, '0')}  ·  ${node.type.toUpperCase()}`,
      title: node.label,
      detail: configDetail || fallbackMeta,
      meta,
      icon: Icon,
      width: node.type === 'action' ? 276 : 248,
    }
  })
  const nodesById = new Map(steps.map((step) => [step.id, step]))
  const condition = steps.find((step) => step.type === 'condition')
  const actionBranches = new Map(nodes
    .filter((node) => node.type === 'action')
    .map((node) => [
      node.id,
      edges.find((edge) => edge.target === node.id && edge.source === condition?.id)?.sourceHandle,
    ]))
  const conditionEdges = new Map()
  for (const edge of edges) {
    if (nodesById.get(edge.source)?.type === 'condition') {
      conditionEdges.set(edge.source, [
        ...(conditionEdges.get(edge.source) || []),
        edge,
      ])
    }
  }
  const integrations = new Set(nodes.map((node) => {
    if (node.type === 'trigger') {
      return node.config.event.split(/\s+/)[0]
    }
    if (node.type === 'action') {
      return node.config.handler.split('.')[1]
    }
    return null
  }).filter(Boolean))

  useEffect(() => {
    if (!pendingBranch) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setPendingBranch(null)
        setConnectionStatus('Connection cancelled.')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [pendingBranch])

  const handleBranchButtonClick = (event, branch) => {
    event.stopPropagation()
    if (loading || loadError || saving || connectingActionId) return
    if (pendingBranch === branch) {
      setPendingBranch(null)
      setConnectionStatus('Connection cancelled.')
      return
    }
    setPendingBranch(branch)
    setConnectionStatus(`Select an action to connect to the ${branch} branch.`)
    setOpenActionMenuId(null)
    setConfirmRemoveId(null)
  }

  const handlePendingActionClick = (event, step) => {
    if (!pendingBranch || step.type !== 'action') return false
    event.stopPropagation()
    if (saving || connectingActionId) return true

    const branch = pendingBranch
    setConnectingActionId(step.id)
    setConnectionStatus(`Connecting ${step.title} to the ${branch} branch...`)
    Promise.resolve(onChangeActionBranch?.(step.id, branch))
      .then((succeeded) => {
        if (succeeded === false) {
        setConnectionStatus('Connection was not changed. Review the validation message.')
        } else if (succeeded === 'already-connected') {
        setConnectionStatus(`This action is already connected to the ${branch} branch.`)
        } else {
        setConnectionStatus(`Connected ${step.title} to the ${branch} branch.`)
        }
      })
      .catch(() => {
        setConnectionStatus('Connection was not changed. Review the save error.')
      })
      .finally(() => {
        setPendingBranch(null)
        setConnectingActionId(null)
      })
    return true
  }

  const handlePointerDown = (event, step) => {
    if (event.button !== 0 || !event.currentTarget.setPointerCapture) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      nodeId: step.id,
      startX: event.clientX,
      startY: event.clientY,
      originX: step.position.x,
      originY: step.position.y,
      moved: false,
    }
  }

  const handlePointerMove = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const deltaX = (event.clientX - drag.startX) / zoomLevel
    const deltaY = (event.clientY - drag.startY) / zoomLevel
    if (!drag.moved && Math.abs(deltaX) + Math.abs(deltaY) < 4) return
    drag.moved = true
    setDragPosition({
      id: drag.nodeId,
      x: drag.originX + deltaX,
      y: drag.originY + deltaY,
    })
  }

  const handlePointerUp = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    if (drag.moved) {
      const position = {
        x: drag.originX + (event.clientX - drag.startX) / zoomLevel,
        y: drag.originY + (event.clientY - drag.startY) / zoomLevel,
      }
      onGraphChange?.({
        ...graph,
        nodes: graph.nodes.map((node) => (
          node.id === drag.nodeId ? { ...node, position } : node
        )),
      })?.catch?.(() => {})
      suppressClickRef.current = true
      setTimeout(() => {
        suppressClickRef.current = false
      }, 0)
    }
    setDragPosition(null)
  }

  const getEdgeGeometry = (edge) => {
    const source = nodesById.get(edge.source)
    const target = nodesById.get(edge.target)
    if (!source || !target) return null
    const startX = source.position.x + source.width
    const endX = target.position.x
    const endY = target.position.y + 65

    if (source.type === 'trigger') {
      return {
        type: 'line',
        x1: startX,
        y1: source.position.y + 65,
        x2: endX,
        y2: endY,
      }
    }

    const outgoing = [...(conditionEdges.get(source.id) || [])]
      .sort((left, right) => (
        nodesById.get(left.target).position.y - nodesById.get(right.target).position.y
      ))
    const edgeIndex = outgoing.findIndex((candidate) => candidate.id === edge.id)
    const startY = source.position.y + 65 + ((edgeIndex - (outgoing.length - 1) / 2) * 40)
    const curve = 47
    return {
      type: 'path',
      startX,
      startY,
      controlStartX: startX + curve,
      controlEndX: endX - curve,
      endX,
      endY,
      dashed: edge.sourceHandle === 'otherwise',
    }
  }

  const connectorGeometries = edges.map(getEdgeGeometry).filter(Boolean)
  const connectorPadding = 16
  const connectorWidth = Math.ceil(Math.max(
    0,
    ...steps.map((step) => (
      step.position.x + (step.type === 'condition' ? 340 : step.width)
    )),
    ...connectorGeometries.flatMap((geometry) => (
      geometry.type === 'line'
        ? [geometry.x1, geometry.x2]
        : [geometry.startX, geometry.controlStartX, geometry.controlEndX, geometry.endX]
    ))
  ) + connectorPadding)
  const connectorHeight = Math.ceil(Math.max(
    0,
    ...steps.map((step) => (
      step.position.y + (step.type === 'condition' ? 190 : 150)
    )),
    ...connectorGeometries.flatMap((geometry) => (
      geometry.type === 'line'
        ? [geometry.y1, geometry.y2]
        : [geometry.startY, geometry.endY]
    ))
  ) + connectorPadding)

  return (
    <div ref={canvasRef} className="relative flex flex-col flex-1 min-h-0 w-full lg:h-full figma-canvas-grid overflow-hidden select-none">

      {/* Canvas Top Legend & Status Overlays */}
      <div className="px-3 pt-2.5 pb-1 flex flex-wrap items-start justify-between gap-2 z-20 pointer-events-none lg:contents">
        <div className="text-left pointer-events-none lg:absolute lg:top-5 lg:right-7 lg:z-10 lg:text-right">
          <div className="text-[10px] font-bold tracking-wider text-[#747f70] uppercase">
            WORKFLOW CANVAS
          </div>
          <div className="text-xs text-[#576558] font-mono mt-0.5">
            {nodes.length} steps / {integrations.size} integrations
          </div>
        </div>

        {(saving || saveError) && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 lg:absolute lg:top-[62px] lg:right-7 lg:z-20">
            {saving && (
              <div role="status" className="rounded border border-[#d8e0d0] bg-[#fdfffc] px-2 py-1 text-[10px] font-mono text-[#576558] shadow-sm">
                Saving graph...
              </div>
            )}
            {saveError && (
              <div role="alert" className="flex items-center gap-2 rounded border border-[#e3e7df] bg-[#fdfffc] px-2 py-1 text-[10px] font-mono text-[#a8423f] shadow-sm">
                <span>{saveError}</span>
                {onRetrySave && (
                  <button type="button" onClick={onRetrySave} className="font-medium text-[#365a43] hover:underline">
                    {saveRetryLabel}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {(loading || loadError || connectionStatus) && (
          <div className="pointer-events-auto flex flex-col gap-2 w-full lg:w-auto lg:absolute lg:top-[136px] lg:left-5 lg:z-20">
            {(loading || loadError) && (
              <div className="rounded-lg border border-[#d8e0d0] bg-[#fdfffc] px-3 py-2 text-xs text-[#576558] shadow-sm">
                {loading ? (
                  <span role="status">Loading workflow graph...</span>
                ) : (
                  <div className="flex items-center gap-3">
                    <span role="alert">{loadError}</span>
                    {onRetryLoad && (
                      <button
                        type="button"
                        onClick={onRetryLoad}
                        className="font-medium text-[#365a43] hover:underline"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            {connectionStatus && (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-wrap items-center gap-3 rounded-lg border border-[#d8e0d0] bg-[#fdfffc]/95 px-3 py-2 text-xs text-[#576558] shadow-sm backdrop-blur-md"
              >
                <span>{connectionStatus}</span>
                {pendingBranch && (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingBranch(null)
                      setConnectionStatus('Connection cancelled.')
                    }}
                    className="rounded-md border border-[#d8e0d0] px-2 py-1 text-[10px] font-semibold text-[#365a43] transition hover:bg-[#f1f4ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#648453]"
                  >
                    Cancel
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {fullscreenError && (
        <div role="alert" className="absolute right-3 top-3 z-30 max-w-[calc(100%-24px)] rounded-lg border border-[#f1cbc9] bg-[#fdfffc] px-3 py-2 text-xs text-[#a8423f] shadow-sm sm:right-5 sm:top-5">
          {fullscreenError}
        </div>
      )}

      {/* Scrollable Graph Canvas */}
      <div className="relative flex-1 min-h-0 w-full overflow-auto pb-16 lg:pb-0">
      <div
        className="relative"
        style={{
          width: `${connectorWidth}px`,
          height: `${connectorHeight}px`,
          zoom: zoomLevel,
        }}
      >
      {/* Primary SVG Connectors Layer */}
      <svg
        className="absolute left-0 top-0 pointer-events-none z-0"
        style={{
          width: `max(100%, ${connectorWidth}px)`,
          height: `max(100%, ${connectorHeight}px)`,
        }}
      >
        <defs>
          <marker
            id="arrowhead"
            viewBox="0 0 10 10"
            refX="6"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 0 1 L 7 5 L 0 9 z" fill="#648453" />
          </marker>
          <marker
            id="arrowhead-dotted"
            viewBox="0 0 10 10"
            refX="6"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 0 1 L 7 5 L 0 9 z" fill="#c9d2c2" />
          </marker>
        </defs>

        {edges.map((edge) => {
          const geometry = getEdgeGeometry(edge)
          if (!geometry) return null
          if (geometry.type === 'line') {
            return (
              <line
                key={edge.id}
                x1={geometry.x1}
                y1={geometry.y1}
                x2={geometry.x2}
                y2={geometry.y2}
                stroke="#c9d2c2"
                strokeWidth="2"
                strokeDasharray="4 4"
                markerEnd="url(#arrowhead-dotted)"
              />
            )
          }
          return (
            <path
              key={edge.id}
              d={`M ${geometry.startX} ${geometry.startY} C ${geometry.controlStartX} ${geometry.startY}, ${geometry.controlEndX} ${geometry.endY}, ${geometry.endX} ${geometry.endY}`}
              fill="none"
              stroke={geometry.dashed ? '#c9d2c2' : '#648453'}
              strokeWidth="2"
              strokeDasharray={geometry.dashed ? '4 4' : undefined}
              markerEnd={`url(#${geometry.dashed ? 'arrowhead-dotted' : 'arrowhead'})`}
            />
          )
        })}
      </svg>

      {/* Branch Match Labels */}
      {steps.filter((step) => step.type === 'condition').map((condition) => {
        const outgoing = conditionEdges.get(condition.id) || []
        const hasMatch = outgoing.some((edge) => edge.sourceHandle === 'match')
        const hasOtherwise = outgoing.some((edge) => edge.sourceHandle === 'otherwise')
        return (
          <React.Fragment key={`labels-${condition.id}`}>
            <button
              type="button"
              aria-label={`Connect an action to the match branch${hasMatch ? '' : ' (no connected actions)'}`}
              aria-pressed={pendingBranch === 'match'}
              disabled={loading || Boolean(loadError) || saving || Boolean(connectingActionId)}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => handleBranchButtonClick(event, 'match')}
              className={`absolute z-10 rounded border px-2 py-0.5 text-[10px] font-mono font-medium shadow-xs transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#648453] disabled:cursor-not-allowed disabled:opacity-60 ${
                pendingBranch === 'match'
                  ? 'border-[#365a43] bg-[#365a43] text-white ring-2 ring-[#648453]/30'
                  : 'border-[#d8e0d0] bg-[#f1f4ee] text-[#365a43] hover:border-[#648453]'
              }`}
              style={{ left: `${condition.position.x + 275}px`, top: `${condition.position.y}px` }}
            >
              match
            </button>
            <button
              type="button"
              aria-label={`Connect an action to the otherwise branch${hasOtherwise ? '' : ' (currently stops)'}`}
              aria-pressed={pendingBranch === 'otherwise'}
              disabled={loading || Boolean(loadError) || saving || Boolean(connectingActionId)}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => handleBranchButtonClick(event, 'otherwise')}
              className={`absolute z-10 rounded border px-2.5 py-1 text-[10px] font-mono shadow-xs transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#648453] disabled:cursor-not-allowed disabled:opacity-60 ${
                pendingBranch === 'otherwise'
                  ? 'border-[#365a43] bg-[#365a43] text-white ring-2 ring-[#648453]/30'
                  : hasOtherwise
                    ? 'border-[#d8e0d0] bg-[#f1f4ee] font-medium text-[#365a43] hover:border-[#648453]'
                    : 'border-[#e3e7df] bg-[#fdfffc] text-[#747f70] hover:border-[#648453]'
              }`}
              style={{ left: `${condition.position.x + 20}px`, top: `${condition.position.y + 165}px` }}
            >
              {hasOtherwise ? 'otherwise' : 'Otherwise, stop'}
            </button>
          </React.Fragment>
        )
      })}

      {/* Insert step button on branch */}
      <button
        type="button"
        onClick={() => setShowActionPicker((open) => !open)}
        disabled={loading || Boolean(loadError) || nodes.length >= 50}
        aria-label="Add action step"
        aria-expanded={showActionPicker}
        aria-haspopup="menu"
        title={nodes.length >= 50 ? 'Maximum of 50 steps reached' : 'Insert workflow step'}
        className="absolute left-[308px] top-[242px] z-20 w-6 h-6 rounded-full bg-[#fdfffc] border border-[#c9d2c2] hover:border-[#365a43] hover:text-[#365a43] text-[#747f70] flex items-center justify-center shadow-sm transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
      {showActionPicker && (
        <div
          role="menu"
          aria-label="Choose an action"
          className="absolute left-[300px] top-[276px] z-30 w-56 rounded-xl border border-[#d8e0d0] bg-white/95 p-1.5 shadow-[0_8px_24px_rgba(30,46,26,0.14)] backdrop-blur-md"
        >
          <div className="px-2.5 py-1.5 text-[10px] font-semibold tracking-wider text-[#747f70] uppercase">
            Add an action
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setShowActionPicker(false)
              onAddStep?.('slack')
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#252e29] transition hover:bg-[#f1f4ee]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#e3e7df] bg-[#fdfffc] text-[#365a43]">
              <MessageSquare className="h-3.5 w-3.5" />
            </span>
            <span>
              <span className="block">Slack notification</span>
              <span className="mt-0.5 block text-[10px] font-normal text-[#747f70]">Mock action</span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setShowActionPicker(false)
              onAddStep?.('linear')
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#252e29] transition hover:bg-[#f1f4ee]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#e3e7df] bg-[#fdfffc] text-[#365a43]">
              <AlertCircle className="h-3.5 w-3.5" />
            </span>
            <span>
              <span className="block">Create Linear issue</span>
              <span className="mt-0.5 block text-[10px] font-normal text-[#747f70]">Mock action</span>
            </span>
          </button>
        </div>
      )}

      {/* 4 Interactive Workflow Node Cards */}
      {!loading && !loadError && steps.map((step) => {
        const Icon = step.icon
        const isSelected = selectedStepId === step.id
        return (
          <div
            key={step.id}
            tabIndex={pendingBranch && step.type === 'action' ? 0 : undefined}
            aria-label={pendingBranch && step.type === 'action'
              ? `Connect ${step.title} to the ${pendingBranch} branch`
              : undefined}
            onClick={(event) => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false
                return
              }
              if (handlePendingActionClick(event, step)) return
              onSelectStep?.(step)
            }}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget
                || !pendingBranch
                || step.type !== 'action'
                || !['Enter', ' '].includes(event.key)) return
              event.preventDefault()
              handlePendingActionClick(event, step)
            }}
            onPointerDown={(event) => handlePointerDown(event, step)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => {
              dragRef.current = null
              setDragPosition(null)
            }}
            style={{
              left: `${step.position.x}px`,
              top: `${step.position.y}px`,
              width: `${step.width}px`,
            }}
            className={`absolute z-10 rounded-[10px] bg-[#fdfffc] p-4 transition-all duration-150 cursor-pointer shadow-[0_5px_14px_rgba(30,46,26,0.06)] select-none ${
              pendingBranch && step.type === 'action'
                ? 'border-2 border-[#648453] ring-4 ring-[#648453]/20 hover:border-[#365a43] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#365a43]'
                : isSelected
                  ? 'border-2 border-[#648453] ring-4 ring-[#648453]/15'
                  : 'border border-[#d8e0d0] hover:border-[#b5bfae]'
            }`}
          >
            {/* Step Card Header */}
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#f1f4ee] flex items-center justify-center text-[#365a43] border border-[#e3e7df]">
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[10px] font-medium text-[#747f70] tracking-wide">
                    {step.badge}
                  </div>
                  <div className="text-[13px] font-semibold text-[#252e29] leading-tight">
                    {step.title}
                  </div>
                </div>
              </div>
              {step.type === 'action' ? (
                <button
                  type="button"
                  aria-label={`Actions for ${step.title}`}
                  aria-expanded={openActionMenuId === step.id}
                  aria-haspopup="menu"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation()
                    setConfirmRemoveId(null)
                    setOpenActionMenuId((currentId) => currentId === step.id ? null : step.id)
                  }}
                  className="rounded p-1 text-[#747f70] transition hover:bg-[#f1f4ee] hover:text-[#252e29]"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              ) : (
                <MoreHorizontal className="w-4 h-4 text-[#747f70] hover:text-[#252e29]" />
              )}
            </div>

            {/* Step Detail */}
            <div className="text-xs text-[#576558] font-mono mb-3 truncate">
              {step.detail}
            </div>

            {/* Card Divider & Meta */}
            <div className="pt-2.5 border-t border-[#e3e7df] flex items-center gap-1.5 text-[11px] font-mono text-[#576558]">
              <Check className="w-3.5 h-3.5 text-[#365a43]" />
              <span>{step.meta}</span>
            </div>
            {step.type === 'action' && openActionMenuId === step.id && (
              confirmRemoveId === step.id ? (
                <div
                  role="alertdialog"
                  aria-labelledby={`remove-action-title-${step.id}`}
                  aria-describedby={`remove-action-description-${step.id}`}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
                  className="absolute right-2 top-11 z-30 w-60 rounded-xl border border-[#d8e0d0] bg-white/95 p-3 shadow-[0_8px_24px_rgba(30,46,26,0.14)] backdrop-blur-md"
                >
                  <div id={`remove-action-title-${step.id}`} className="text-xs font-semibold text-[#252e29]">
                    Remove this action?
                  </div>
                  <p id={`remove-action-description-${step.id}`} className="mt-1 text-[10px] leading-relaxed text-[#576558]">
                    Its connection will also be removed from the workflow.
                  </p>
                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveId(null)}
                      className="rounded-md border border-[#e3e7df] px-2 py-1 text-[10px] font-medium text-[#576558] hover:bg-[#f1f4ee]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenActionMenuId(null)
                        setConfirmRemoveId(null)
                        onRemoveStep?.(step.id)
                      }}
                      className="rounded-md bg-[#a8423f] px-2 py-1 text-[10px] font-medium text-white hover:bg-[#873633]"
                    >
                      Remove action
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  role="menu"
                  aria-label={`Action controls for ${step.title}`}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
                  className="absolute right-2 top-11 z-30 w-52 rounded-xl border border-[#d8e0d0] bg-white/95 p-2 shadow-[0_8px_24px_rgba(30,46,26,0.14)] backdrop-blur-md"
                >
                  <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-[#747f70] uppercase">
                    Connection branch
                  </div>
                  {condition ? (
                    ['match', 'otherwise'].map((branch) => (
                      <button
                        key={branch}
                        type="button"
                        role="menuitemradio"
                        aria-checked={actionBranches.get(step.id) === branch}
                        disabled={saving || actionBranches.get(step.id) === branch}
                        onClick={() => {
                          setOpenActionMenuId(null)
                          onChangeActionBranch?.(step.id, branch)
                        }}
                        className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs text-[#252e29] hover:bg-[#f1f4ee] disabled:cursor-default disabled:text-[#747f70]"
                      >
                        <span>Connect to {branch}</span>
                        {actionBranches.get(step.id) === branch && (
                          <Check className="h-3.5 w-3.5 text-[#365a43]" />
                        )}
                      </button>
                    ))
                  ) : (
                    <p className="px-2 py-1.5 text-[10px] text-[#747f70]">
                      No condition node is available.
                    </p>
                  )}
                  <div className="my-1 border-t border-[#e3e7df]" />
                  <button
                    type="button"
                    role="menuitem"
                    disabled={saving}
                    onClick={() => setConfirmRemoveId(step.id)}
                    className="w-full rounded-md px-2 py-1.5 text-left text-xs font-medium text-[#a8423f] hover:bg-[#fbeeed] disabled:opacity-50"
                  >
                    Remove action
                  </button>
                </div>
              )
            )}
          </div>
        )
      })}
      </div>
      </div>

      {/* Floating Canvas Controls (bottom left) */}
      <div className="absolute bottom-3 left-3 sm:bottom-6 sm:left-7 z-20 flex items-center gap-1 sm:gap-1.5 p-1 rounded-lg bg-[#fdfffc]/95 backdrop-blur-sm border border-[#e3e7df] shadow-[0_2px_8px_rgba(0,0,0,0.06)] text-[#747f70] max-w-[calc(100%-24px)]">
        <button className="p-1.5 rounded bg-[#f1f4ee] text-[#252e29] cursor-pointer">
          <MousePointer className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-[#e3e7df]" />
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => setZoomLevel((current) => Math.max(0.5, Math.round((current - 0.1) * 10) / 10))}
          disabled={zoomLevel <= 0.5}
          className="p-1.5 rounded hover:bg-[#f1f4ee] hover:text-[#252e29] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Minus className="w-4 h-4" />
        </button>
        <span aria-live="polite" className="text-[11px] font-mono px-1">
          {Math.round(zoomLevel * 100)}%
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => setZoomLevel((current) => Math.min(2, Math.round((current + 0.1) * 10) / 10))}
          disabled={zoomLevel >= 2}
          className="p-1.5 rounded hover:bg-[#f1f4ee] hover:text-[#252e29] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-[#e3e7df]" />
        <button
          type="button"
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          aria-pressed={isFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          onClick={toggleFullscreen}
          className="p-1.5 rounded hover:bg-[#f1f4ee] hover:text-[#252e29] cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

    </div>
  )
}
