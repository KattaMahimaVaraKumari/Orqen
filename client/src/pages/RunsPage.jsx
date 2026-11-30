import React, { useState, useEffect } from 'react'
import { Check, XCircle, RefreshCw, Loader2, Minus } from 'lucide-react'
import { listRuns } from '../services/workflowApi'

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

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
      {/* Header */}
      <header className="h-20 px-8 bg-[#fdfffc] border-b border-[#e3e7df] flex items-center justify-between shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
              Execution History
            </h1>
            <span className="text-xs font-mono text-[#365a43] bg-[#eef2ea] px-2 py-0.5 rounded border border-[#c9d2c2]">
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
          className="px-3.5 py-2 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-xs font-medium transition cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#747f70] ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </header>

      {/* Filter Ribbon */}
      <div className="p-8 pb-4 max-w-6xl w-full flex items-center justify-between">
        <div className="flex items-center gap-2">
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

      {/* Runs Table */}
      <div className="px-8 pb-8 max-w-6xl w-full">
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
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e3e7df] text-[11px] font-semibold text-[#747f70] uppercase bg-[#f7f8f5]">
                  <th className="py-3 px-6">Run ID</th>
                  <th className="py-3 px-4">Workflow</th>
                  <th className="py-3 px-4">Trigger</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Steps</th>
                  <th className="py-3 px-6 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e3e7df]">
                {filteredRuns.map((r) => {
                  const isSuccess = r.status === 'succeeded'
                  const isFailed = r.status === 'failed' || r.status === 'interrupted'
                  const duration = formatDuration(r.startedAt, r.finishedAt)
                  const timestamp = formatTimestamp(r.startedAt)
                  const trigger = formatTriggerLabel(r.triggerInput)
                  const stepLabel = r.nodeCount ? `${r.nodeCount} steps` : '—'

                  return (
                    <React.Fragment key={r.id}>
                      <tr
                        onClick={() => onOpenStudio?.({ id: r.workflowId, name: r.workflowName })}
                        className="hover:bg-[#f1f4ee]/50 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-6 font-mono text-[11px] text-[#252e29] font-medium" title={r.id}>
                          {r.id.length > 12 ? `${r.id.slice(0, 8)}…` : r.id}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#252e29]">{r.workflowName}</td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#576558]">{trigger}</td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center gap-1 font-medium text-[11px] capitalize ${
                            isSuccess ? 'text-[#365a43]' : isFailed ? 'text-[#a8423f]' : 'text-[#747f70]'
                          }`}>
                            {isSuccess && <Check className="w-3.5 h-3.5" />}
                            {isFailed && <XCircle className="w-3.5 h-3.5" />}
                            {!isSuccess && !isFailed && <Minus className="w-3.5 h-3.5" />}
                            <span>{r.status}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#747f70]">{duration}</td>
                        <td className="py-3 px-4 text-[#576558]">{stepLabel}</td>
                        <td className="py-3 px-6 text-right font-mono text-[11px] text-[#747f70]">{timestamp}</td>
                      </tr>
                      {r.error && (
                        <tr className="bg-[#fbeeed]/60">
                          <td colSpan={7} className="px-6 py-2.5 text-xs leading-relaxed">
                            <span className="font-semibold text-[#a8423f]">Failure reason: </span>
                            <span className="whitespace-pre-wrap break-words text-[#576558]">{r.error}</span>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
