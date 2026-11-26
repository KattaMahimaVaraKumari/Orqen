import React, { useState } from 'react'
import { Plug, Check, Plus, ExternalLink, ShieldCheck } from 'lucide-react'

export default function ConnectionsPage() {
  const [connections, setConnections] = useState([
    { id: 'conn-1', name: 'GitHub Integration', category: 'Source Control & CI', status: 'Connected', account: 'github.com/acme-org', icon: '🐙', events: '12 active webhooks' },
    { id: 'conn-2', name: 'Slack Bot Workspace', category: 'Messaging & Alerts', status: 'Connected', account: '#engineering, #alerts', icon: '💬', events: 'Incoming Webhook v2' },
    { id: 'conn-3', name: 'Linear Workspace', category: 'Issue Tracking', status: 'Connected', account: 'acme.linear.app (Engineering team)', icon: '📐', events: 'API v1' },
    { id: 'conn-4', name: 'AWS CloudWatch / S3', category: 'Cloud Infrastructure', status: 'Connected', account: 'Account: 9481-2041-9920', icon: '☁️', events: 'IAM Role Delegated' },
    { id: 'conn-5', name: 'Datadog Monitors', category: 'Observability', status: 'Disconnected', account: 'api.datadoghq.com', icon: '📊', events: 'Not configured' },
    { id: 'conn-6', name: 'PagerDuty On-Call', category: 'Incident Response', status: 'Disconnected', account: 'acme.pagerduty.com', icon: '🚨', events: 'Not configured' },
  ])

  const toggleConnection = (id) => {
    setConnections(prev => prev.map(c => {
      if (c.id === id) {
        const nextStatus = c.status === 'Connected' ? 'Disconnected' : 'Connected'
        return { ...c, status: nextStatus }
      }
      return c
    }))
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
      {/* Header */}
      <header className="h-20 px-8 bg-[#fdfffc] border-b border-[#e3e7df] flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
            Connections & Integrations
          </h1>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Manage authenticated APIs, OAuth credentials, and safe webhook handlers
          </p>
        </div>

        <button 
          onClick={() => alert("Add integration dialog")}
          className="px-4 py-2 rounded-[7px] bg-[#365a43] hover:bg-[#2b4935] text-white text-xs font-medium shadow-[0_1px_3px_rgba(54,90,67,0.2)] transition cursor-pointer flex items-center gap-2"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Connection</span>
        </button>
      </header>

      {/* Grid */}
      <div className="p-8 max-w-6xl w-full">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {connections.map((c) => {
            const isConnected = c.status === 'Connected'
            return (
              <div 
                key={c.id}
                className="p-5 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between mb-3">
                    <div className="w-10 h-10 rounded-lg bg-[#f1f4ee] border border-[#d8e0d0] flex items-center justify-center text-xl">
                      {c.icon}
                    </div>
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                      isConnected 
                        ? 'bg-[#eef2ea] text-[#365a43] border-[#c9d2c2]' 
                        : 'bg-[#f7f8f5] text-[#747f70] border-[#e3e7df]'
                    }`}>
                      {c.status}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-[#252e29] mb-0.5">
                    {c.name}
                  </h3>
                  <div className="text-[11px] font-mono text-[#747f70] mb-2">
                    {c.category}
                  </div>
                  <p className="text-xs text-[#576558] leading-relaxed truncate font-mono">
                    {c.account}
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-[#e3e7df] flex items-center justify-between">
                  <span className="text-[10px] text-[#747f70] font-mono">{c.events}</span>
                  <button
                    onClick={() => toggleConnection(c.id)}
                    className="text-xs text-[#365a43] hover:underline font-medium cursor-pointer"
                  >
                    {isConnected ? 'Disconnect' : 'Connect'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
