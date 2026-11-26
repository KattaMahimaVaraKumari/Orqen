import React, { useState } from 'react'
import { Check, XCircle, ArrowUpRight, Search, Filter, RefreshCw, Terminal } from 'lucide-react'

export default function RunsPage({ onOpenStudio }) {
  const [filter, setFilter] = useState('all')

  const runs = [
    { id: 'run-9104', workflow: 'Deployment guardian', trigger: 'GitHub deployment_status', status: 'Succeeded', duration: '511 ms', startedAt: 'Today, 14:32:01', steps: '4/4 completed' },
    { id: 'run-9103', workflow: 'PR review assistant', trigger: 'GitHub pull_request.opened', status: 'Succeeded', duration: '2.14 s', startedAt: 'Today, 14:18:24', steps: '6/6 completed' },
    { id: 'run-9102', workflow: 'Daily standup digest', trigger: 'Schedule', status: 'Succeeded', duration: '840 ms', startedAt: 'Today, 09:00:03', steps: '3/3 completed' },
    { id: 'run-9101', workflow: 'Deployment guardian', trigger: 'GitHub deployment_status', status: 'Succeeded', duration: '492 ms', startedAt: 'Today, 08:44:12', steps: '4/4 completed' },
    { id: 'run-9100', workflow: 'Security vulnerability triager', trigger: 'Dependabot webhook', status: 'Failed', duration: '1.45 s', startedAt: 'Yesterday, 19:12:40', steps: 'Step 4 failed: Slack webhook 404' },
    { id: 'run-9099', workflow: 'Database backup verification', trigger: 'Schedule', status: 'Succeeded', duration: '3.12 s', startedAt: 'Yesterday, 03:00:15', steps: '5/5 completed' },
  ]

  const filteredRuns = runs.filter(r => {
    if (filter === 'success') return r.status === 'Succeeded'
    if (filter === 'failed') return r.status === 'Failed'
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
          onClick={() => alert("Refreshed execution stream")}
          className="px-3.5 py-2 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#747f70]" />
          <span>Refresh</span>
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
          Showing {filteredRuns.length} runs
        </div>
      </div>

      {/* Runs Table */}
      <div className="px-8 pb-8 max-w-6xl w-full">
        <div className="rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] overflow-hidden">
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
                const isSuccess = r.status === 'Succeeded'
                return (
                  <tr 
                    key={r.id} 
                    onClick={onOpenStudio}
                    className="hover:bg-[#f1f4ee]/50 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-6 font-mono text-[11px] text-[#252e29] font-medium">{r.id}</td>
                    <td className="py-3 px-4 font-semibold text-[#252e29]">{r.workflow}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#576558]">{r.trigger}</td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center gap-1 font-medium text-[11px] ${
                        isSuccess ? 'text-[#365a43]' : 'text-[#a8423f]'
                      }`}>
                        {isSuccess ? <Check className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                        <span>{r.status}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#747f70]">{r.duration}</td>
                    <td className="py-3 px-4 text-[#576558]">{r.steps}</td>
                    <td className="py-3 px-6 text-right font-mono text-[11px] text-[#747f70]">{r.startedAt}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
