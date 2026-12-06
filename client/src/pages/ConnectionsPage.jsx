import React from 'react'
import { MessageSquare, AlertCircle, GitBranch, Sparkles, ShieldCheck } from 'lucide-react'

const SUPPORTED_HANDLERS = [
  {
    id: 'trigger-json',
    name: 'Manual JSON Trigger',
    handlerId: 'trigger',
    category: 'Workflow Input',
    mode: 'Local Input',
    description: 'Accepts a JSON payload when running a workflow from Studio or the Runs API.',
    icon: GitBranch,
  },
  {
    id: 'mock-slack',
    name: 'Slack Notification (Mock)',
    handlerId: 'mock.slack.notify',
    category: 'Messaging Simulation',
    mode: 'Local Mock',
    description: 'Simulates sending a channel message locally and records the payload in run telemetry. Does not post to live Slack.',
    icon: MessageSquare,
  },
  {
    id: 'mock-linear',
    name: 'Linear Issue Creator (Mock)',
    handlerId: 'mock.linear.createIssue',
    category: 'Issue Simulation',
    mode: 'Local Mock',
    description: 'Simulates creating a Linear issue locally (returns MOCK-1) and records the title and description in run telemetry.',
    icon: AlertCircle,
  },
  {
    id: 'ai-generator',
    name: 'AI Workflow Generator',
    handlerId: 'POST /api/workflows/generate',
    category: 'Server-Side Drafts',
    mode: 'Server Managed',
    description: 'Generates validated draft graphs from natural language on the server without exposing API credentials to the browser.',
    icon: Sparkles,
  },
]

const EXTERNAL_INTEGRATIONS = [
  { name: 'GitHub Webhooks', category: 'Source Control & CI' },
  { name: 'Live Slack OAuth', category: 'Messaging & Alerts' },
  { name: 'Live Linear OAuth', category: 'Issue Tracking' },
]

export default function ConnectionsPage() {
  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
      {/* Header */}
      <header className="min-h-20 px-4 py-4 bg-[#fdfffc] border-b border-[#e3e7df] flex flex-wrap items-center justify-between gap-3 shrink-0 sm:px-8">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
            Handlers &amp; Integrations
          </h1>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Deterministic local mock handlers supported by Orqen&apos;s safe execution engine
          </p>
        </div>
      </header>

      <div className="p-4 sm:p-8 max-w-6xl w-full space-y-6">
        <div className="rounded-lg border border-[#d8e0d0] bg-[#eef2ea] px-4 py-3 text-xs text-[#365a43] flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="min-w-0 leading-relaxed">
            In this MVP release, workflow actions execute deterministic local mock handlers only. No external OAuth tokens or live third-party webhooks are connected.
          </p>
        </div>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#747f70] mb-3">
            Supported Runtime Capabilities
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {SUPPORTED_HANDLERS.map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.id}
                  className="min-w-0 p-4 sm:p-5 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] flex flex-col justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="w-10 h-10 shrink-0 rounded-lg bg-[#f1f4ee] border border-[#d8e0d0] flex items-center justify-center text-[#365a43]">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-full border bg-[#eef2ea] text-[#365a43] border-[#c9d2c2]">
                        {item.mode}
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-[#252e29] mb-0.5">
                      {item.name}
                    </h3>
                    <div className="text-[11px] font-mono text-[#747f70] mb-2 break-words">
                      {item.category} · {item.handlerId}
                    </div>
                    <p className="text-xs text-[#576558] leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#747f70] mb-3">
            External Integrations (Not Connected)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {EXTERNAL_INTEGRATIONS.map((item) => (
              <div
                key={item.name}
                className="min-w-0 p-4 rounded-xl bg-[#fdfffc] border border-[#e3e7df] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#252e29] truncate">{item.name}</div>
                  <div className="text-[11px] font-mono text-[#747f70] truncate">{item.category}</div>
                </div>
                <span className="shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-full border bg-[#f7f8f5] text-[#747f70] border-[#e3e7df]">
                  Not connected
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
