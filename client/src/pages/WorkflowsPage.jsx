import React, { useState } from 'react'
import { Plus, Search, Play, CheckCircle2, XCircle, ArrowRight, Radio, Loader2 } from 'lucide-react'
import { runWorkflow } from '../services/workflowApi'

function formatLastRun(timestamp) {
  if (!timestamp || timestamp === 'Never') return 'Never'
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return timestamp
  return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

export default function WorkflowsPage({
  workflows = [],
  loading = false,
  error = '',
  onOpenStudio,
  onCreateWorkflow,
  onRunsChanged,
}) {
  const [filter, setFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [runningIds, setRunningIds] = useState(new Set())
  const [notification, setNotification] = useState(null)

  const showToast = (msg, isError = false) => {
    setNotification({ message: msg, isError })
    setTimeout(() => setNotification(null), 3000)
  }

  const handleRunWorkflow = async (e, wf) => {
    e.stopPropagation()
    const id = wf?.id
    if (!id) {
      showToast('Workflow ID is missing.', true)
      return
    }
    if (runningIds.has(id)) return

    setRunningIds((prev) => new Set(prev).add(id))
    try {
      const run = await runWorkflow(id)
      onRunsChanged?.()
      if (run.status === 'succeeded') {
        showToast(`"${wf.name}" executed successfully! All ${run.nodes?.length || 4} steps completed.`)
      } else if (run.status === 'failed') {
        showToast(`"${wf.name}" execution failed: ${run.error || 'Step failed'}`, true)
      } else {
        showToast(`"${wf.name}" finished with status: ${run.status}`)
      }
    } catch (err) {
      showToast(`Execution failed: ${err.message}`, true)
    } finally {
      setRunningIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }
  }

  const filtered = workflows.filter(w => {
    if (filter !== 'all' && w.status.toLowerCase() !== filter) return false
    if (searchQuery && !w.name.toLowerCase().includes(searchQuery.toLowerCase())) return false
    return true
  })

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none relative">
      {/* Toast Notification Alert */}
      {notification && (
        <div
          role="status"
          aria-live="polite"
          className={`absolute top-4 right-8 z-50 px-4 py-2.5 rounded-lg text-white text-xs font-medium animate-fade-in flex items-center gap-2 ${
            notification.isError
              ? 'bg-[#a8423f] shadow-[0_4px_16px_rgba(168,66,63,0.3)]'
              : 'bg-[#365a43] shadow-[0_4px_16px_rgba(54,90,67,0.3)]'
          }`}
        >
          <span>{notification.message}</span>
        </div>
      )}

      {/* Page Header */}
      <header className="h-20 px-8 bg-[#fdfffc] border-b border-[#e3e7df] flex items-center justify-between shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
              Workflows
            </h1>
            <span className="text-xs font-mono text-[#576558] bg-[#f1f4ee] px-2 py-0.5 rounded border border-[#d8e0d0]">
              {workflows.length} total
            </span>
          </div>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Manage, configure, and inspect executable developer automation graphs
          </p>
        </div>

        <button 
          onClick={onCreateWorkflow}
          className="px-4 py-2 rounded-[7px] bg-[#365a43] hover:bg-[#2b4935] text-white text-xs font-medium shadow-[0_1px_3px_rgba(54,90,67,0.2)] transition cursor-pointer flex items-center gap-2"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create Workflow</span>
        </button>
      </header>

      {/* Filter and Search Bar */}
      <div className="p-8 pb-4 max-w-6xl w-full">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Search */}
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-[#747f70] absolute left-3 top-3" />
            <input 
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search workflows..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#fdfffc] border border-[#e3e7df] text-xs text-[#252e29] placeholder-[#9ea89b] focus:outline-none focus:border-[#365a43] transition"
            />
          </div>

          {/* Status Filters */}
          <div className="flex items-center gap-1.5 self-start sm:self-auto">
            {['all', 'active', 'draft', 'paused'].map((status) => (
              <button
                key={status}
                onClick={() => setFilter(status)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition cursor-pointer ${
                  filter === status
                    ? 'bg-[#eef2ea] text-[#365a43] font-semibold border border-[#c9d2c2]'
                    : 'text-[#747f70] hover:text-[#252e29] hover:bg-[#eaece5]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Workflows List Table */}
      <div className="px-8 pb-8 max-w-6xl w-full">
        <div className="rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] overflow-hidden">
          <div className="divide-y divide-[#e3e7df]">
            {loading ? (
              <div className="p-5 text-xs text-[#747f70]">Loading workflows...</div>
            ) : error ? (
              <div className="p-5 text-xs text-[#a8423f]" role="alert">{error}</div>
            ) : filtered.length === 0 ? (
              <div className="p-5 text-xs text-[#747f70]">No workflows found.</div>
            ) : filtered.map((wf) => {
              const hasRun = Boolean(wf.lastRunState)
              const successfulRun = wf.lastRunState === 'succeeded' || wf.lastRunState === 'success'
              const runStatusLabel = successfulRun ? 'succeeded' : wf.lastRunState

              return (
              <div 
                key={wf.id}
                onClick={() => onOpenStudio(wf)}
                className="p-5 hover:bg-[#f7f8f5] transition flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2.5 mb-1">
                    <span className="text-sm font-semibold text-[#252e29] truncate">
                      {wf.name}
                    </span>
                    <span className={`text-[10px] font-medium px-2 py-0.2 rounded-full border ${
                      wf.status === 'Active' 
                        ? 'bg-[#eef2ea] text-[#365a43] border-[#c9d2c2]' 
                        : 'bg-[#f7f8f5] text-[#747f70] border-[#e3e7df]'
                    }`}>
                      {wf.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#576558] mb-2 leading-relaxed">
                    {wf.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#747f70] font-mono">
                    <span className="flex items-center gap-1 text-[#576558]">
                      <Radio className="w-3 h-3 text-[#365a43]" />
                      {wf.trigger}
                    </span>
                    <span>•</span>
                    <span>{wf.steps} steps</span>
                    <span>•</span>
                    <span>{wf.executions} total runs</span>
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-6 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[#e3e7df]">
                  <div className="text-left md:text-right text-xs">
                    <span className={`font-mono flex items-center gap-1 ${
                      !hasRun ? 'text-[#747f70]' : successfulRun ? 'text-[#365a43]' : 'text-[#a8423f]'
                    }`}>
                      {hasRun && (successfulRun
                        ? <CheckCircle2 className="w-3.5 h-3.5" />
                        : <XCircle className="w-3.5 h-3.5" />)}
                      {hasRun ? runStatusLabel : 'No runs yet'}
                    </span>
                    <span className="text-[10px] text-[#747f70] font-mono">{formatLastRun(wf.lastRun)}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button 
                      onClick={(e) => handleRunWorkflow(e, wf)}
                      disabled={runningIds.has(wf.id)}
                      className={`px-3 py-1.5 rounded-[7px] text-[#252e29] border border-[#d8e0d0] text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                        runningIds.has(wf.id)
                          ? 'bg-[#eef2f9] text-[#2563eb] border-[#c2d4f2] opacity-80 cursor-not-allowed'
                          : 'bg-[#f1f4ee] hover:bg-[#365a43] hover:text-white'
                      }`}
                    >
                      {runningIds.has(wf.id) ? (
                        <Loader2 className="w-3 h-3 animate-spin text-[#2563eb]" />
                      ) : (
                        <Play className="w-3 h-3 fill-current" />
                      )}
                      <span>{runningIds.has(wf.id) ? 'Running...' : 'Run'}</span>
                    </button>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenStudio(wf)
                      }}
                      className="p-1.5 rounded hover:bg-[#eaece5] text-[#747f70] hover:text-[#252e29] transition"
                      title="Open in Studio"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
