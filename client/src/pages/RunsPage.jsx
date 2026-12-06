import React, { useState, useEffect, useRef } from 'react'
import { Check, XCircle, RefreshCw, Loader2, Minus, ArrowLeft, ExternalLink, X } from 'lucide-react'
import { getRun, listRuns } from '../services/workflowApi'

function formatDuration(startedAt, finishedAt) {
  if (!startedAt) return '—'
  const start = new Date(startedAt).getTime()
  const end = finishedAt ? new Date(finishedAt).getTime() : Date.now()
  const ms = Math.max(0, end - start)
  if (ms < 1000) return `${ms} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

function formatTimestamp(timestamp) {
  if (!timestamp) return '—'
  try {
    const d = new Date(timestamp)
    const now = new Date()
    const isToday = d.toDateString() === now.toDateString()
    const timeStr = d.toLocaleTimeString([], { hour12: false })
    if (isToday) {
      return `Today, ${timeStr}`
    }
    const yesterday = new Date(now)
    yesterday.setDate(now.getDate() - 1)
    if (d.toDateString() === yesterday.toDateString()) {
      return `Yesterday, ${timeStr}`
    }
    return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`
  } catch {
    return '—'
  }
}

function formatTriggerLabel(triggerInput) {
  if (!triggerInput || typeof triggerInput !== 'object') return 'Manual'
  if (triggerInput.deployment) {
    return 'deployment.status'
  }
  const keys = Object.keys(triggerInput)
  if (keys.length > 0) {
    return keys[0]
  }
  return 'Manual'
}

export default function RunsPage({ onOpenStudio }) {
  const [filter, setFilter] = useState('all')
  const [runs, setRuns] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [selectedRunSummary, setSelectedRunSummary] = useState(null)
  const [selectedRun, setSelectedRun] = useState(null)
  const [runDetailLoading, setRunDetailLoading] = useState(false)
  const [runDetailError, setRunDetailError] = useState('')
  const runDetailRequestVersionRef = useRef(0)

  const openRunDetails = async (runSummary) => {
    const requestVersion = ++runDetailRequestVersionRef.current
    setSelectedRunSummary(runSummary)
    setSelectedRun(null)
    setRunDetailError('')
    setRunDetailLoading(true)
    try {
      const run = await getRun(runSummary.id)
      if (requestVersion === runDetailRequestVersionRef.current) setSelectedRun(run)
    } catch (err) {
      if (requestVersion === runDetailRequestVersionRef.current) {
        setRunDetailError(err.message || 'Could not load run details.')
      }
    } finally {
      if (requestVersion === runDetailRequestVersionRef.current) setRunDetailLoading(false)
    }
  }

  const closeRunDetails = () => {
    runDetailRequestVersionRef.current += 1
    setSelectedRunSummary(null)
    setSelectedRun(null)
    setRunDetailError('')
    setRunDetailLoading(false)
  }

  const fetchRuns = async (isManual = false) => {
    if (isManual) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }
    setError('')
    try {
      const data = await listRuns({ limit: 50 })
      setRuns(data || [])
    } catch (err) {
      setError(err.message || 'Could not load execution history')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    let active = true
    listRuns({ limit: 50 })
      .then((data) => {
        if (active) {
          setRuns(data || [])
          setError('')
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'Could not load execution history')
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const filteredRuns = runs.filter((r) => {
    if (filter === 'success') return r.status === 'succeeded'
    if (filter === 'failed') return r.status === 'failed' || r.status === 'interrupted'
    return true
  })

  const mappedRuns = filteredRuns.map((r) => ({
    run: r,
    shortId: r.id.length > 12 ? `${r.id.slice(0, 8)}…` : r.id,
    isSuccess: r.status === 'succeeded',
    isFailed: r.status === 'failed' || r.status === 'interrupted',
    duration: formatDuration(r.startedAt, r.finishedAt),
    timestamp: formatTimestamp(r.startedAt),
    trigger: formatTriggerLabel(r.triggerInput),
    stepLabel: r.nodeCount ? `${r.nodeCount} steps` : '—',
  }))

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
      {/* Header */}
      <header className="min-h-20 px-4 py-4 bg-[#fdfffc] border-b border-[#e3e7df] flex flex-wrap items-center justify-between gap-3 shrink-0 sm:px-8">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
              Execution History
            </h1>
            <span className="shrink-0 text-xs font-mono text-[#365a43] bg-[#eef2ea] px-2 py-0.5 rounded border border-[#c9d2c2]">
              Live Runner
            </span>
          </div>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Step-by-step telemetry, latency metrics, and audit logs
          </p>
        </div>

        <button 
          onClick={() => fetchRuns(true)}
          disabled={loading || refreshing}
          className="shrink-0 px-3.5 py-2 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-xs font-medium transition cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#747f70] ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </header>

      {/* Filter Ribbon */}
      <div className="px-4 pt-5 pb-3 sm:px-8 sm:pt-8 sm:pb-4 max-w-6xl w-full flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {['all', 'success', 'failed'].map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition cursor-pointer ${
                filter === s
                  ? 'bg-[#eef2ea] text-[#365a43] font-semibold border border-[#c9d2c2]'
                  : 'text-[#747f70] hover:text-[#252e29] hover:bg-[#eaece5]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="text-xs text-[#747f70] font-mono">
          Showing {filteredRuns.length} {filteredRuns.length === 1 ? 'run' : 'runs'}
        </div>
      </div>

      {/* Runs Table / Mobile Cards */}
      <div className="px-4 pb-6 sm:px-8 sm:pb-8 max-w-6xl w-full">
        <div className="rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] overflow-hidden">
          {loading ? (
            <div className="p-8 flex items-center justify-center gap-2 text-xs text-[#747f70]">
              <Loader2 className="w-4 h-4 animate-spin text-[#365a43]" />
              <span>Loading execution history...</span>
            </div>
          ) : error ? (
            <div className="p-8 text-center text-xs text-[#a8423f]">
              <p className="font-semibold mb-1">Failed to load execution records</p>
              <p className="text-[#576558] mb-3">{error}</p>
              <button
                onClick={() => fetchRuns(false)}
                className="px-3 py-1.5 rounded-[7px] bg-[#f1f4ee] hover:bg-[#365a43] hover:text-white text-[#252e29] border border-[#d8e0d0] text-xs font-medium transition cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : filteredRuns.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#747f70]">
              <p className="font-medium text-[#252e29] mb-1">No execution runs found</p>
              <p>Run a workflow from Workflow Studio or the Workflows page to generate records.</p>
            </div>
          ) : (
            <>
              {/* Mobile Card List (< 768px) */}
              <div className="divide-y divide-[#e3e7df] md:hidden">
                {mappedRuns.map(({ run: r, shortId, isSuccess, isFailed, duration, timestamp, trigger, stepLabel }) => (
                  <div key={r.id} className="p-4 space-y-3 hover:bg-[#f1f4ee]/50 transition-colors">
                    <button
                      type="button"
                      onClick={() => onOpenStudio?.({ id: r.workflowId, name: r.workflowName })}
                      className="w-full space-y-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#365a43]"
                    >
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-[#252e29] truncate">{r.workflowName}</span>
                          <span className="mt-0.5 block font-mono text-[11px] text-[#747f70] truncate" title={r.id}>
                            ID {shortId} · {trigger}
                          </span>
                        </span>
                        <span className={`shrink-0 inline-flex items-center gap-1 font-medium text-[11px] capitalize ${
                          isSuccess ? 'text-[#365a43]' : isFailed ? 'text-[#a8423f]' : 'text-[#747f70]'
                        }`}>
                          {isSuccess && <Check className="w-3.5 h-3.5" />}
                          {isFailed && <XCircle className="w-3.5 h-3.5" />}
                          {!isSuccess && !isFailed && <Minus className="w-3.5 h-3.5" />}
                          <span>{r.status}</span>
                        </span>
                      </span>

                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#747f70]">
                        <span>{duration}</span>
                        <span>{stepLabel}</span>
                        <span>{timestamp}</span>
                      </span>

                      {r.error && (
                        <span className="block rounded-lg border border-[#f1cbc9] bg-[#fbeeed]/80 px-3 py-2 text-xs leading-relaxed">
                          <span className="font-semibold text-[#a8423f]">Failure reason: </span>
                          <span className="whitespace-pre-wrap break-words text-[#576558]">{r.error}</span>
                        </span>
                      )}
                    </button>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => openRunDetails(r)}
                        className="rounded border border-[#d8e0d0] bg-[#fdfffc] px-2.5 py-1 text-[11px] font-medium text-[#365a43] transition hover:bg-[#eef2ea] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#365a43]"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Tablet & Desktop Table (>= 768px) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e3e7df] text-[11px] font-semibold text-[#747f70] uppercase bg-[#f7f8f5]">
                      <th className="py-3 px-6 whitespace-nowrap">Run ID</th>
                      <th className="py-3 px-4 whitespace-nowrap">Workflow</th>
                      <th className="py-3 px-4 whitespace-nowrap">Trigger</th>
                      <th className="py-3 px-4 whitespace-nowrap">Status</th>
                      <th className="py-3 px-4 whitespace-nowrap">Duration</th>
                      <th className="py-3 px-4 whitespace-nowrap">Steps</th>
                      <th className="py-3 px-6 text-right whitespace-nowrap">Timestamp</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e3e7df]">
                    {mappedRuns.map(({ run: r, shortId, isSuccess, isFailed, duration, timestamp, trigger, stepLabel }) => (
                      <React.Fragment key={r.id}>
                        <tr
                          onClick={() => onOpenStudio?.({ id: r.workflowId, name: r.workflowName })}
                          className="hover:bg-[#f1f4ee]/50 transition-colors cursor-pointer"
                        >
                          <td className="py-3 px-6 font-mono text-[11px] text-[#252e29] font-medium whitespace-nowrap" title={r.id}>
                            {shortId}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#252e29] max-w-[200px] truncate">{r.workflowName}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-[#576558] whitespace-nowrap">{trigger}</td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 font-medium text-[11px] capitalize ${
                              isSuccess ? 'text-[#365a43]' : isFailed ? 'text-[#a8423f]' : 'text-[#747f70]'
                            }`}>
                              {isSuccess && <Check className="w-3.5 h-3.5" />}
                              {isFailed && <XCircle className="w-3.5 h-3.5" />}
                              {!isSuccess && !isFailed && <Minus className="w-3.5 h-3.5" />}
                              <span>{r.status}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-[#747f70] whitespace-nowrap">{duration}</td>
                          <td className="py-3 px-4 text-[#576558] whitespace-nowrap">{stepLabel}</td>
                          <td className="py-3 px-6 text-right font-mono text-[11px] text-[#747f70] whitespace-nowrap">{timestamp}</td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                openRunDetails(r)
                              }}
                              className="rounded border border-[#d8e0d0] bg-[#fdfffc] px-2 py-1 text-[11px] font-medium text-[#365a43] transition hover:bg-[#eef2ea] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#365a43]"
                            >
                              Inspect
                            </button>
                          </td>
                        </tr>
                        {r.error && (
                          <tr className="bg-[#fbeeed]/60">
                            <td colSpan={8} className="px-6 py-2.5 text-xs leading-relaxed">
                              <span className="font-semibold text-[#a8423f]">Failure reason: </span>
                              <span className="whitespace-pre-wrap break-words text-[#576558]">{r.error}</span>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
      {selectedRunSummary && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#252e29]/40 p-3 sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeRunDetails()
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="run-details-title"
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#d8e0d0] bg-[#fdfffc] shadow-[0_8px_32px_rgba(30,46,26,0.2)]"
          >
            <header className="flex items-start justify-between gap-3 border-b border-[#e3e7df] px-4 py-3 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <h2 id="run-details-title" className="text-sm font-semibold text-[#252e29]">
                  Run details
                </h2>
                <p className="mt-1 text-xs text-[#576558] break-words">
                  {selectedRunSummary.workflowName} · {selectedRunSummary.id}
                </p>
              </div>
              <button
                type="button"
                onClick={closeRunDetails}
                aria-label="Back to execution history"
                className="shrink-0 rounded p-1 text-[#747f70] transition hover:bg-[#eaece5] hover:text-[#252e29] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#365a43]"
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 select-text">
              {runDetailLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#747f70]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#365a43]" />
                  Loading saved run details...
                </div>
              ) : runDetailError ? (
                <div role="alert" className="rounded-lg border border-[#f1cbc9] bg-[#fbeeed] p-4 text-xs leading-relaxed text-[#a8423f]">
                  <p>{runDetailError}</p>
                  <button
                    type="button"
                    onClick={() => openRunDetails(selectedRunSummary)}
                    className="mt-3 rounded border border-[#f1cbc9] bg-[#fdfffc] px-3 py-1.5 font-medium text-[#a8423f] hover:bg-white"
                  >
                    Retry
                  </button>
                </div>
              ) : selectedRun ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 text-xs text-[#576558]">
                      <p><span className="font-semibold text-[#252e29]">Status:</span> <span className="capitalize">{selectedRun.status}</span></p>
                      <p><span className="font-semibold text-[#252e29]">Started:</span> {formatTimestamp(selectedRun.startedAt)}</p>
                      <p><span className="font-semibold text-[#252e29]">Duration:</span> {formatDuration(selectedRun.startedAt, selectedRun.finishedAt)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenStudio?.({ id: selectedRun.workflowId, name: selectedRun.workflowName })}
                      className="inline-flex items-center gap-1.5 rounded border border-[#d8e0d0] bg-[#fdfffc] px-3 py-1.5 text-xs font-medium text-[#365a43] transition hover:bg-[#eef2ea]"
                    >
                      Open workflow <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                  {selectedRun.error && (
                    <div role="alert" className="rounded-lg border border-[#f1cbc9] bg-[#fbeeed] p-3 text-xs leading-relaxed text-[#a8423f]">
                      <span className="font-semibold">Run error: </span>{selectedRun.error}
                    </div>
                  )}
                  <div>
                    <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#747f70]">Saved node telemetry</h3>
                    {selectedRun.nodes?.length ? (
                      <div className="space-y-3">
                        {selectedRun.nodes.map((node) => (
                          <article key={node.nodeId} className="rounded-lg border border-[#e3e7df] bg-[#fdfffc]">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e3e7df] bg-[#f7f8f5] px-3 py-2">
                              <span className="text-xs font-semibold text-[#252e29]">{node.label}</span>
                              <span className={`text-[11px] font-medium capitalize ${
                                node.status === 'succeeded' ? 'text-[#365a43]' : node.status === 'failed' ? 'text-[#a8423f]' : 'text-[#747f70]'
                              }`}>{node.status}</span>
                            </div>
                            {node.error && (
                              <p className="border-b border-[#e3e7df] px-3 py-2 text-xs leading-relaxed text-[#a8423f]">{node.error}</p>
                            )}
                            {node.output != null ? (
                              <pre className="overflow-auto px-3 py-2 font-mono text-[11px] leading-relaxed text-[#576558] whitespace-pre-wrap break-words">
                                {JSON.stringify(node.output, null, 2)}
                              </pre>
                            ) : !node.error ? (
                              <p className="px-3 py-2 text-xs text-[#747f70]">No output recorded.</p>
                            ) : null}
                          </article>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-lg border border-[#e3e7df] bg-[#f7f8f5] p-4 text-xs text-[#747f70]">
                        No node records were saved for this run.
                      </p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
            <footer className="flex justify-start border-t border-[#e3e7df] px-5 py-3">
              <button
                type="button"
                onClick={closeRunDetails}
                className="inline-flex items-center gap-1.5 rounded border border-[#e3e7df] bg-[#fdfffc] px-3 py-1.5 text-xs font-medium text-[#576558] transition hover:bg-[#f1f4ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#365a43]"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to history
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  )
}
