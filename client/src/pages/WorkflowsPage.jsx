import React, { useState } from 'react'
import { Plus, Search, Filter, Play, CheckCircle2, XCircle, MoreHorizontal, ArrowRight, Radio } from 'lucide-react'

export default function WorkflowsPage({ onOpenStudio }) {
  const [filter, setFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')

  const workflows = [
    { id: 'wf-1', name: 'Deployment guardian', description: 'GitHub deployment failure alerts Slack #engineering and files Linear incident.', trigger: 'GitHub deployment_status', status: 'Active', steps: 4, executions: 894, lastRun: '2m ago', state: 'success' },
    { id: 'wf-2', name: 'PR review assistant', description: 'Auto-runs linters, code quality checks, and comments summaries on pull requests.', trigger: 'GitHub pull_request.opened', status: 'Active', steps: 6, executions: 342, lastRun: '18m ago', state: 'success' },
    { id: 'wf-3', name: 'Daily standup digest', description: 'Summarizes completed Jira & GitHub issues and posts daily report to team Slack.', trigger: 'Schedule (0 9 * * 1-5)', status: 'Active', steps: 3, executions: 120, lastRun: '5h ago', state: 'success' },
    { id: 'wf-4', name: 'Security vulnerability triager', description: 'Triages Dependabot alerts and pings security lead if severity is high/critical.', trigger: 'Dependabot webhook', status: 'Draft', steps: 5, executions: 6, lastRun: 'Yesterday', state: 'failed' },
    { id: 'wf-5', name: 'Database backup verification', description: 'Verifies nightly database snapshots, checks integrity, and archives report.', trigger: 'Schedule (0 3 * * *)', status: 'Paused', steps: 5, executions: 42, lastRun: '18h ago', state: 'success' },
    { id: 'wf-6', name: 'Release notes synthesizer', description: 'Aggregates git release commits, formats release notes, and posts to changelog.', trigger: 'Git tag created', status: 'Active', steps: 4, executions: 18, lastRun: '3 days ago', state: 'success' },
  ]

  const filtered = workflows.filter(w => {
    if (filter !== 'all' && w.status.toLowerCase() !== filter) return false
    if (searchQuery && !w.name.toLowerCase().includes(searchQuery.toLowerCase())) return false
    return true
  })

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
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
          onClick={onOpenStudio}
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
            {filtered.map((wf) => (
              <div 
                key={wf.id}
                onClick={onOpenStudio}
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
                      wf.state === 'success' ? 'text-[#365a43]' : 'text-[#a8423f]'
                    }`}>
                      {wf.state === 'success' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      {wf.state}
                    </span>
                    <span className="text-[10px] text-[#747f70] font-mono">{wf.lastRun}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button 
                      onClick={(e) => {
                        e.stopPropagation()
                        alert(`Dry run executed for ${wf.name}`)
                      }}
                      className="px-3 py-1.5 rounded-[7px] bg-[#f1f4ee] hover:bg-[#365a43] hover:text-white text-[#252e29] border border-[#d8e0d0] text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Run</span>
                    </button>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenStudio()
                      }}
                      className="p-1.5 rounded hover:bg-[#eaece5] text-[#747f70] hover:text-[#252e29] transition"
                      title="Open in Studio"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
