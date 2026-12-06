import React, { useState, useEffect } from 'react'
import { Check, XCircle, Minus, ChevronUp, ChevronDown, ArrowUpRight, Loader2, X } from 'lucide-react'

function formatDuration(startedAt, finishedAt) {
  if (!startedAt) return '—'
  const start = new Date(startedAt).getTime()
  const end = finishedAt ? new Date(finishedAt).getTime() : Date.now()
  const ms = Math.max(0, end - start)
  if (ms < 1000) return `${ms} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

function formatTime(timestamp) {
  if (!timestamp) return '—'
  try {
    const d = new Date(timestamp)
    return d.toLocaleTimeString([], { hour12: false })
  } catch {
    return '—'
  }
}

export default function ExecutionMonitor({
  latestRun = null,
  latestRunLoading = false,
  latestRunError = '',
  isRunning = false,
  defaultExpanded = false,
}) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded)
  const [isTraceOpen, setIsTraceOpen] = useState(false)

  useEffect(() => {
    if (latestRun || latestRunError) {
      setIsExpanded(true)
    }
  }, [latestRun, latestRunError])

  useEffect(() => {
    setIsTraceOpen(false)
  }, [latestRun?.id])

  useEffect(() => {
    if (!isTraceOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsTraceOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isTraceOpen])

  const nodes = latestRun?.nodes || []
  const hasRun = Boolean(latestRun)

  const overallStatus = isRunning
    ? 'Running...'
    : latestRun?.status === 'succeeded'
      ? 'Latest: Succeeded'
      : latestRun?.status === 'failed'
        ? 'Latest: Failed'
        : latestRun?.status === 'interrupted'
          ? 'Latest: Interrupted'
          : 'Idle'

  const overallDuration = formatDuration(latestRun?.startedAt, latestRun?.finishedAt)
  const stepsSummary = hasRun
    ? `${nodes.filter((n) => n.status === 'succeeded').length}/${nodes.length} steps`
    : 'No runs recorded'

  return (
    <div className={`bg-[#fdfffc] border-t border-[#e3e7df] flex flex-col shrink-0 select-none transition-all duration-300 z-20 shadow-[0_-2px_12px_rgba(0,0,0,0.03)] ${
      isExpanded ? 'h-[180px]' : 'h-10'
    }`}>
      {/* Monitor Header / Toggle Bar */}
      <div 
        onClick={() => setIsExpanded(prev => !prev)}
        className="h-10 px-4 sm:px-6 flex items-center justify-between gap-2 cursor-pointer hover:bg-[#f7f8f5] transition-colors"
      >
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-[#747f70] shrink-0">
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            <span className="font-bold uppercase tracking-wider text-[11px] truncate">
              EXECUTION RUNNER
            </span>
          </div>

          <div className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
            isRunning
              ? 'bg-[#eef2f9] text-[#2563eb] border-[#c2d4f2]'
              : latestRun?.status === 'succeeded'
                ? 'bg-[#eef2ea] text-[#365a43] border-[#c9d2c2]'
                : latestRun?.status === 'failed' || latestRun?.status === 'interrupted'
                  ? 'bg-[#fbeeed] text-[#a8423f] border-[#f1cbc9]'
                  : 'bg-[#f7f8f5] text-[#747f70] border-[#e3e7df]'
          }`}>
            {isRunning ? (
              <Loader2 className="w-3 h-3 animate-spin text-[#2563eb]" />
            ) : latestRun?.status === 'succeeded' ? (
              <Check className="w-3 h-3 text-[#365a43]" />
            ) : latestRun?.status === 'failed' || latestRun?.status === 'interrupted' ? (
              <XCircle className="w-3 h-3 text-[#a8423f]" />
            ) : null}
            <span>{overallStatus}</span>
          </div>

          {hasRun && (
            <span className="text-[11px] text-[#747f70] font-mono hidden sm:inline">
              {overallDuration} total · {stepsSummary}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button 
            onClick={(e) => {
              e.stopPropagation()
              setIsTraceOpen(true)
            }}
            disabled={!latestRun}
            aria-label="View full execution trace"
            className="text-[11px] text-[#576558] hover:text-[#252e29] flex items-center gap-1 transition cursor-pointer font-medium disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span className="hidden sm:inline">Full Trace</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Collapsible Steps Table */}
      {isExpanded && (
        <div className="flex-1 overflow-auto border-t border-[#e3e7df]">
          {!hasRun && latestRunLoading ? (
            <div className="h-full flex items-center justify-center p-4 text-xs text-[#747f70]">
              <span>Loading the latest saved run...</span>
            </div>
          ) : !hasRun && latestRunError ? (
            <div role="alert" className="m-4 rounded border border-[#f1cbc9] bg-[#fbeeed] p-3 text-xs leading-relaxed text-[#a8423f]">
              {latestRunError}
            </div>
          ) : !hasRun ? (
            <div className="h-full flex items-center justify-center p-4 text-xs text-[#747f70]">
              <span>No executions recorded yet. Click &quot;Run workflow&quot; to execute this workflow.</span>
            </div>
          ) : (
            <>
              {latestRun.error && !nodes.some((node) => node.error === latestRun.error) && (
                <div role="alert" className="mx-4 sm:mx-6 mt-3 rounded border border-[#f1cbc9] bg-[#fbeeed] px-3 py-2 text-xs leading-relaxed text-[#a8423f]">
                  <span className="font-semibold">Run error:</span> {latestRun.error}
                </div>
              )}
              {nodes.length === 0 ? (
                <div className="flex min-h-16 items-center justify-center p-4 text-xs text-[#747f70]">
                  <span>{latestRun.error ? 'No step details are available for this run.' : 'No step records are available for this run.'}</span>
                </div>
              ) : (
                <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#e3e7df] text-[10px] font-semibold text-[#747f70] uppercase bg-[#f7f8f5]">
                  <th className="py-1.5 px-4 sm:px-6 whitespace-nowrap">Step</th>
                  <th className="py-1.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-1.5 px-4 whitespace-nowrap">Latency</th>
                  <th className="py-1.5 px-4 whitespace-nowrap">Detail</th>
                  <th className="py-1.5 px-4 sm:px-6 text-right whitespace-nowrap">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e3e7df]">
                {nodes.map((node) => {
                  const isSucceeded = node.status === 'succeeded'
                  const isFailed = node.status === 'failed'
                  const isSkipped = node.status === 'skipped'
                  const isNodeRunning = node.status === 'running'
                  const duration = formatDuration(node.startedAt, node.finishedAt)
                  const time = formatTime(node.startedAt || latestRun?.startedAt)

                  return (
                    <tr key={node.nodeId} className="hover:bg-[#f1f4ee]/50 transition-colors">
                      <td className="py-1.5 px-6 font-medium text-[#252e29] text-xs">
                        {node.label}
                      </td>
                      <td className="py-1.5 px-4">
                        <span className={`inline-flex items-center gap-1 font-medium text-[11px] ${
                          isSucceeded
                            ? 'text-[#365a43]'
                            : isFailed
                              ? 'text-[#a8423f]'
                              : isSkipped
                                ? 'text-[#747f70]'
                                : 'text-[#2563eb]'
                        }`}>
                          {isNodeRunning && <Loader2 className="w-3 h-3 animate-spin text-[#2563eb]" />}
                          {isSucceeded && <Check className="w-3 h-3 text-[#365a43]" />}
                          {isFailed && <XCircle className="w-3 h-3 text-[#a8423f]" />}
                          {isSkipped && <Minus className="w-3 h-3 text-[#747f70]" />}
                          <span className="capitalize">{node.status}</span>
                        </span>
                      </td>
                      <td className="py-1.5 px-4 font-mono text-[11px] text-[#747f70]">
                        {duration}
                      </td>
                      <td className="py-1.5 px-4 font-mono text-[11px] text-[#576558] max-w-[240px] truncate">
                        {node.error ? (
                          <span className="text-[#a8423f]">{node.error}</span>
                        ) : node.output?.detail ? (
                          String(node.output.detail)
                        ) : node.output?.channel ? (
                          `Sent to ${node.output.channel}`
                        ) : node.output?.issueKey ? (
                          `Issue ${node.output.issueKey}`
                        ) : node.output?.event ? (
                          node.output.event
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-1.5 px-6 text-right font-mono text-[11px] text-[#747f70]">
                        {time}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
              )}
            </>
          )}
        </div>
      )}
      {isTraceOpen && latestRun && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#252e29]/40 p-3 sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsTraceOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="execution-trace-title"
            className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#d8e0d0] bg-[#fdfffc] shadow-[0_8px_32px_rgba(30,46,26,0.2)]"
          >
            <header className="flex items-start justify-between gap-3 border-b border-[#e3e7df] px-4 py-3 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <h2 id="execution-trace-title" className="text-sm font-semibold text-[#252e29]">
                  Full execution trace
                </h2>
                <p className="mt-1 text-xs text-[#576558] break-words">
                  {latestRun.workflowName} · {latestRun.status} · {latestRun.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsTraceOpen(false)}
                aria-label="Close execution trace"
                className="shrink-0 rounded p-1 text-[#747f70] transition hover:bg-[#eaece5] hover:text-[#252e29] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#365a43]"
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <pre className="overflow-auto p-5 font-mono text-[11px] leading-relaxed text-[#252e29] select-text whitespace-pre-wrap break-words">
              {JSON.stringify(latestRun, null, 2)}
            </pre>
          </section>
        </div>
      )}
    </div>
  )
}
