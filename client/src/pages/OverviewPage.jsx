import React from 'react'
import { Plus, Search, Radio, CheckCircle2, XCircle, Clock, Play, ArrowRight, Layers, Sparkles } from 'lucide-react'

export default function OverviewPage({ onOpenStudio, onNavigate }) {
  const stats = [
    { label: 'Active Workflows', value: '12', meta: '3 in production runtime', change: '+2 this week' },
    { label: 'Total Runs (30d)', value: '1,284', meta: '98.7% success reliability', change: '+18.4%' },
    { label: 'Avg Execution Latency', value: '412 ms', meta: 'Deterministic engine', change: '-45 ms' },
    { label: 'Active Integrations', value: '8', meta: 'GitHub, Slack, Linear, AWS...', change: 'All healthy' },
  ]

  const recentPipelines = [
    { id: 'wf-1', name: 'Deployment guardian', trigger: 'GitHub deployment_status', status: 'Active', steps: 4, lastRun: '2m ago', state: 'success' },
    { id: 'wf-2', name: 'PR review assistant', trigger: 'GitHub pull_request.opened', status: 'Active', steps: 6, lastRun: '18m ago', state: 'success' },
    { id: 'wf-3', name: 'Daily standup digest', trigger: 'Schedule (0 9 * * 1-5)', status: 'Active', steps: 3, lastRun: '5h ago', state: 'success' },
    { id: 'wf-4', name: 'Security vulnerability triager', trigger: 'Dependabot alert webhook', status: 'Draft', steps: 5, lastRun: 'Yesterday', state: 'failed' },
  ]

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
      {/* Top Header */}
      <header className="h-20 px-8 bg-[#fdfffc] border-b border-[#e3e7df] flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
            Workspace Overview
          </h1>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Acme Engineering developer automations and runtime health
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button 
            onClick={() => onNavigate('runs')}
            className="px-3.5 py-2 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-xs font-medium transition cursor-pointer"
          >
            Live Logs
          </button>
          <button 
            onClick={onOpenStudio}
            className="px-4 py-2 rounded-[7px] bg-[#365a43] hover:bg-[#2b4935] text-white text-xs font-medium shadow-[0_1px_3px_rgba(54,90,67,0.2)] transition cursor-pointer flex items-center gap-2"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Workflow</span>
          </button>
        </div>
      </header>

      {/* Main Content Body */}
      <div className="p-8 space-y-6 max-w-6xl w-full">
        
        {/* Metric Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((s, idx) => (
            <div 
              key={idx}
              className="p-5 rounded-[10px] bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)]"
            >
              <div className="text-[11px] font-semibold tracking-wide text-[#747f70] uppercase">
                {s.label}
              </div>
              <div className="text-[26px] font-bold text-[#252e29] tracking-tight my-1.5 font-sans">
                {s.value}
              </div>
              <div className="flex items-center justify-between text-xs text-[#576558]">
                <span>{s.meta}</span>
                <span className="font-mono text-[10px] text-[#365a43] bg-[#eef2ea] px-1.5 py-0.2 rounded font-medium">
                  {s.change}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Intent Quick Formulation Capsule */}
        <div className="p-5 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_10px_rgba(30,46,26,0.04)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-lg bg-[#eef2ea] text-[#365a43] flex items-center justify-center shrink-0 border border-[#d8e0d0]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold tracking-wider text-[#747f70] uppercase">
                INTENT STUDIO
              </div>
              <h2 className="text-sm font-semibold text-[#252e29] mt-0.5">
                Convert developer intent into verifiable DAG pipelines
              </h2>
              <p className="text-xs text-[#576558] mt-0.5 leading-relaxed">
                Describe triggers, rules, and actions in plain English. Orqen compiles them into interactive canvas graphs.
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

        {/* Active Workflows Section */}
        <div className="rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#e3e7df] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#252e29]">Recent Workflows</h2>
              <p className="text-xs text-[#747f70]">Pipelines configured in this workspace</p>
            </div>
            <button 
              onClick={() => onNavigate('workflows')}
              className="text-xs text-[#365a43] hover:underline font-medium flex items-center gap-1 cursor-pointer"
            >
              <span>View all 12 workflows</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-[#e3e7df]">
            {recentPipelines.map((wf) => (
              <div 
                key={wf.id}
                onClick={onOpenStudio}
                className="px-6 py-3.5 hover:bg-[#f7f8f5] transition flex items-center justify-between cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-sm font-medium text-[#252e29] truncate">{wf.name}</span>
                    <span className={`text-[10px] font-medium px-2 py-0.2 rounded-full border ${
                      wf.status === 'Active' 
                        ? 'bg-[#eef2ea] text-[#365a43] border-[#c9d2c2]' 
                        : 'bg-[#f7f8f5] text-[#747f70] border-[#e3e7df]'
                    }`}>
                      {wf.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-[#576558] font-mono">
                    <span>{wf.trigger}</span>
                    <span>•</span>
                    <span>{wf.steps} steps</span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right text-xs">
                    <span className={`font-mono flex items-center gap-1 ${
                      wf.state === 'success' ? 'text-[#365a43]' : 'text-[#a8423f]'
                    }`}>
                      {wf.state === 'success' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      {wf.state}
                    </span>
                    <span className="text-[10px] text-[#747f70] font-mono">{wf.lastRun}</span>
                  </div>
                  <button className="p-2 rounded hover:bg-[#eaece5] text-[#747f70] hover:text-[#252e29] transition">
                    <Play className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
