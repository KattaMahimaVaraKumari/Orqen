import React from 'react'
import { Plus, CheckCircle2, XCircle, ArrowRight, Sparkles, Clock3, Loader2, X } from 'lucide-react'

function formatTimestamp(timestamp) {
  if (!timestamp) return '—'
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

function formatDuration(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return '—'
  if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`
  return `${(milliseconds / 1000).toFixed(2)} s`
}

function getStatusPresentation(status) {
  if (status === 'succeeded') {
    return { label: 'Succeeded', className: 'text-[#365a43]', Icon: CheckCircle2 }
  }
  if (status === 'failed') {
    return { label: 'Failed', className: 'text-[#a8423f]', Icon: XCircle }
  }
  if (status === 'interrupted') {
    return { label: 'Interrupted', className: 'text-[#a8423f]', Icon: XCircle }
  }
  if (status === 'running') {
    return { label: 'Running', className: 'text-[#c28828]', Icon: Loader2 }
  }
  return { label: 'No runs yet', className: 'text-[#747f70]', Icon: null }
}

export default function OverviewPage({
  workflows = [],
  dashboard,
  loading = false,
  error = '',
  creating = false,
  createError = '',
  onDismissCreateError,
  onOpenStudio,
  onCreateWorkflow,
  onNavigate,
}) {
  const recentWorkflows = [...workflows]
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    .slice(0, 4)
  const runCounts = dashboard?.runCounts
  const completedRuns = (runCounts?.succeeded || 0) + (runCounts?.failed || 0)
  const successRate = completedRuns > 0
    ? Math.round(((runCounts.succeeded / completedRuns) * 100) * 10) / 10
    : 0
  const metrics = [
    {
      label: 'Active Workflows',
      value: dashboard?.activeWorkflowCount,
      meta: 'Available to edit and run',
    },
    {
      label: 'Total Runs',
      value: dashboard?.totalRuns,
      meta: 'All persisted runs',
    },
    {
      label: 'Success Rate',
      value: `${successRate}%`,
      meta: `${completedRuns} completed runs`,
    },
    {
      label: 'Avg Completed Duration',
      value: formatDuration(dashboard?.averageDurationMs),
      meta: dashboard?.averageDurationMs == null
        ? 'No completed runs with valid timestamps'
        : 'Succeeded and failed runs',
    },
  ]
  const statusCounts = [
    { status: 'succeeded', value: runCounts?.succeeded },
    { status: 'failed', value: runCounts?.failed },
    { status: 'interrupted', value: runCounts?.interrupted },
    { status: 'running', value: runCounts?.running },
  ]
  const recentRuns = Array.isArray(dashboard?.recentRuns) ? dashboard.recentRuns : []
  const dashboardUnavailable = !dashboard && !loading && !error

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
      <header className="min-h-20 px-4 py-4 sm:px-8 bg-[#fdfffc] border-b border-[#e3e7df] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
            Workspace Overview
          </h1>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Persisted workflow and execution activity
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            onClick={() => onNavigate('runs')}
            className="px-3.5 py-2 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-xs font-medium transition cursor-pointer"
          >
            Execution History
          </button>
          <button
            type="button"
            onClick={onCreateWorkflow}
            disabled={creating}
            className="px-4 py-2 rounded-[7px] bg-[#365a43] hover:bg-[#2b4935] text-white text-xs font-medium shadow-[0_1px_3px_rgba(54,90,67,0.2)] transition cursor-pointer flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{creating ? 'Creating...' : 'New Workflow'}</span>
          </button>
        </div>
      </header>

      <div className="p-4 sm:p-8 space-y-5 sm:space-y-6 max-w-6xl w-full">
        {createError && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-[#e3d5d2] bg-[#f8eeec] px-4 py-3 text-xs text-[#a8423f]">
            <span className="min-w-0 break-words">Could not create workflow: {createError}</span>
            {onDismissCreateError && (
              <button
                type="button"
                onClick={onDismissCreateError}
                aria-label="Dismiss creation error"
                className="shrink-0 rounded p-0.5 text-[#a8423f] hover:bg-[#f1cbc9]/50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg border border-[#e3d5d2] bg-[#f8eeec] px-4 py-3 text-xs text-[#a8423f] break-words">
            Dashboard data could not be loaded: {error}
          </div>
        )}

        {dashboardUnavailable && (
          <div role="alert" className="rounded-lg border border-[#e3d5d2] bg-[#f8eeec] px-4 py-3 text-xs text-[#a8423f]">
            Dashboard metrics are unavailable because the server returned no summary data.
          </div>
        )}

        <section aria-label="Workflow and run metrics">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {metrics.map((metric) => (
              <div
                key={metric.label}
                className="min-w-0 p-4 sm:p-5 rounded-[10px] bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)]"
              >
                <div className="text-[11px] font-semibold tracking-wide text-[#747f70] uppercase">
                  {metric.label}
                </div>
                <div className="text-[26px] font-bold text-[#252e29] tracking-tight my-1.5 font-sans">
                  {loading ? '…' : error || dashboardUnavailable ? '—' : metric.value ?? '—'}
                </div>
                <div className="text-xs text-[#576558]">
                  {loading ? 'Loading persisted data…' : error ? 'Unavailable' : metric.meta}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-[10px] bg-[#fdfffc] border border-[#d8e0d0] px-4 py-4 sm:px-5 shadow-[0_2px_8px_rgba(30,46,26,0.03)]">
            <h2 className="text-[11px] font-semibold tracking-wide text-[#747f70] uppercase">
              Run status counts
            </h2>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {statusCounts.map(({ status, value }) => {
                const presentation = getStatusPresentation(status)
                return (
                  <div key={status} className="min-w-0 flex items-center justify-between gap-2 rounded-lg bg-[#f7f8f5] px-3 py-2">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${presentation.className}`}>
                      {presentation.Icon && <presentation.Icon className={`h-3.5 w-3.5 shrink-0 ${status === 'running' ? 'animate-spin' : ''}`} />}
                      <span>{presentation.label}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs font-semibold text-[#252e29]">
                      {loading ? '—' : error || dashboardUnavailable ? '—' : value ?? 0}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        <div className="p-4 sm:p-5 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_10px_rgba(30,46,26,0.04)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#eef2ea] text-[#365a43] flex items-center justify-center shrink-0 border border-[#d8e0d0]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-wider text-[#747f70] uppercase">
                Workflow Studio
              </div>
              <h2 className="text-sm font-semibold text-[#252e29] mt-0.5">
                Create and inspect executable workflow graphs
              </h2>
              <p className="text-xs text-[#576558] mt-0.5 leading-relaxed">
                Configure supported triggers, conditions, and deterministic mock actions.
              </p>
            </div>
          </div>

          <button
            onClick={onOpenStudio}
            className="px-4 py-2 rounded-[7px] bg-[#365a43] hover:bg-[#2b4935] text-white text-xs font-medium transition cursor-pointer flex items-center gap-1.5 shrink-0"
          >
            <span>Launch Workflow Studio</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <section className="rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] overflow-hidden">
          <div className="px-4 py-4 sm:px-6 border-b border-[#e3e7df] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#252e29]">Recent Workflows</h2>
              <p className="text-xs text-[#747f70]">Most recently updated active workflows</p>
            </div>
            <button
              onClick={() => onNavigate('workflows')}
              className="text-xs text-[#365a43] hover:underline font-medium flex items-center gap-1 cursor-pointer"
            >
              <span>View all {loading ? '…' : dashboard?.activeWorkflowCount ?? '—'} workflows</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-[#e3e7df]">
            {loading ? (
              <div className="px-4 py-4 sm:px-6 text-xs text-[#747f70]">Loading workflows...</div>
            ) : error ? (
              <div className="px-4 py-4 sm:px-6 text-xs text-[#a8423f]" role="alert">{error}</div>
            ) : recentWorkflows.length === 0 ? (
              <div className="px-4 py-4 sm:px-6 text-xs text-[#747f70]">No active workflows yet.</div>
            ) : recentWorkflows.map((workflow) => {
              const status = getStatusPresentation(workflow.lastRunState)
              return (
                <button
                  type="button"
                  key={workflow.id}
                  onClick={() => onOpenStudio(workflow)}
                  className="w-full px-4 py-3.5 sm:px-6 hover:bg-[#f7f8f5] transition flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 text-left"
                >
                  <span className="flex-1 min-w-0">
                    <span className="flex flex-wrap items-center gap-2 mb-0.5">
                      <span className="text-sm font-medium text-[#252e29] truncate max-w-full">{workflow.name}</span>
                      <span className={`shrink-0 text-[10px] font-medium px-2 py-0.2 rounded-full border ${
                        workflow.status === 'Active'
                          ? 'bg-[#eef2ea] text-[#365a43] border-[#c9d2c2]'
                          : 'bg-[#f7f8f5] text-[#747f70] border-[#e3e7df]'
                      }`}>
                        {workflow.status}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#576558] font-mono">
                      <span className="truncate max-w-full">{workflow.trigger}</span>
                      <span aria-hidden="true">•</span>
                      <span>{workflow.steps} nodes</span>
                    </span>
                  </span>

                  <span className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-3 sm:gap-4 shrink-0">
                    <span className="text-left sm:text-right text-xs">
                      <span className={`font-mono flex items-center sm:justify-end gap-1 ${status.className}`}>
                        {status.Icon && <status.Icon className="w-3.5 h-3.5 shrink-0" />}
                        {status.label}
                      </span>
                      <span className="block text-[10px] text-[#747f70] font-mono">
                        {formatTimestamp(workflow.lastRun === 'Never' ? null : workflow.lastRun)}
                      </span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#747f70] shrink-0" />
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] overflow-hidden">
          <div className="px-4 py-4 sm:px-6 border-b border-[#e3e7df] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#252e29]">Recent Run Activity</h2>
              <p className="text-xs text-[#747f70]">Latest persisted runs, including deleted workflows</p>
            </div>
            <button
              onClick={() => onNavigate('runs')}
              className="text-xs text-[#365a43] hover:underline font-medium flex items-center gap-1 cursor-pointer"
            >
              View history
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-[#e3e7df]">
            {loading ? (
              <div className="px-4 py-4 sm:px-6 text-xs text-[#747f70]">Loading run activity...</div>
            ) : error ? (
              <div className="px-4 py-4 sm:px-6 text-xs text-[#a8423f]" role="alert">{error}</div>
            ) : !dashboard ? (
              <div className="px-4 py-4 sm:px-6 text-xs text-[#747f70]">Run activity is unavailable.</div>
            ) : recentRuns.length === 0 ? (
              <div className="px-4 py-4 sm:px-6 text-xs text-[#747f70]">No runs have been recorded yet.</div>
            ) : recentRuns.map((run) => {
              const status = getStatusPresentation(run.status)
              return (
                <div key={run.id} className="px-4 py-3.5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#252e29]">
                      {run.workflowName || 'Unnamed workflow'}
                    </p>
                    <p className="mt-0.5 text-[10px] font-mono text-[#747f70] break-words">
                      {run.nodeCount} {run.nodeCount === 1 ? 'node' : 'nodes'}
                      {run.error ? ` · ${run.error}` : ''}
                    </p>
                  </div>
                  <div className="shrink-0 flex items-center justify-between sm:block sm:text-right">
                    <p className={`inline-flex items-center gap-1 font-mono text-xs ${status.className}`}>
                      {status.Icon && <status.Icon className={`h-3.5 w-3.5 shrink-0 ${run.status === 'running' ? 'animate-spin' : ''}`} />}
                      {status.label}
                    </p>
                    <p className="sm:mt-0.5 inline-flex items-center gap-1 text-[10px] font-mono text-[#747f70]">
                      <Clock3 className="h-3 w-3 shrink-0" />
                      {formatTimestamp(run.startedAt)}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
