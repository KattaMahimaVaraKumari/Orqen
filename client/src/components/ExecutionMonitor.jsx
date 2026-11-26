import React, { useState } from 'react'
import { Check, ChevronUp, ChevronDown, ArrowUpRight, Play } from 'lucide-react'

export default function ExecutionMonitor({ executions = [], defaultExpanded = false }) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded)

  const steps = [
    { name: 'Deployment status', type: 'Trigger', status: 'Succeeded', duration: '12 ms', time: '14:32:01' },
    { name: 'Production failure?', type: 'Condition', status: 'Succeeded', duration: '3 ms', time: '14:32:01' },
    { name: 'Notify #engineering', type: 'Slack action', status: 'Succeeded', duration: '184 ms', time: '14:32:01' },
    { name: 'Create Linear incident issue', type: 'Linear action', status: 'Succeeded', duration: '312 ms', time: '14:32:02' },
  ]

  return (
    <div className={`bg-[#fdfffc] border-t border-[#e3e7df] flex flex-col shrink-0 select-none transition-all duration-300 z-20 shadow-[0_-2px_12px_rgba(0,0,0,0.03)] ${
      isExpanded ? 'h-[180px]' : 'h-10'
    }`}>
      {/* Monitor Header / Toggle Bar */}
      <div 
        onClick={() => setIsExpanded(prev => !prev)}
        className="h-10 px-6 flex items-center justify-between cursor-pointer hover:bg-[#f7f8f5] transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-[#747f70]">
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            <span className="font-bold uppercase tracking-wider text-[11px]">
              EXECUTION RUNNER
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#eef2ea] text-[#365a43] border border-[#c9d2c2]">
            <Check className="w-3 h-3 text-[#365a43]" />
            <span>Latest: Succeeded</span>
          </div>

          <span className="text-[11px] text-[#747f70] font-mono hidden sm:inline">
            511 ms total · 4/4 steps
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button 
            onClick={(e) => {
              e.stopPropagation()
              alert("Full structured telemetry viewer")
            }}
            className="text-[11px] text-[#576558] hover:text-[#252e29] flex items-center gap-1 transition cursor-pointer font-medium"
          >
            <span className="hidden sm:inline">Full Trace</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Collapsible Steps Table */}
      {isExpanded && (
        <div className="flex-1 overflow-y-auto border-t border-[#e3e7df]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#e3e7df] text-[10px] font-semibold text-[#747f70] uppercase bg-[#f7f8f5]">
                <th className="py-1.5 px-6">Step</th>
                <th className="py-1.5 px-4">Type</th>
                <th className="py-1.5 px-4">Status</th>
                <th className="py-1.5 px-4">Latency</th>
                <th className="py-1.5 px-6 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e3e7df]">
              {steps.map((st, i) => (
                <tr key={i} className="hover:bg-[#f1f4ee]/50 transition-colors">
                  <td className="py-1.5 px-6 font-medium text-[#252e29] text-xs">{st.name}</td>
                  <td className="py-1.5 px-4 font-mono text-[11px] text-[#576558]">{st.type}</td>
                  <td className="py-1.5 px-4">
                    <span className="inline-flex items-center gap-1 text-[#365a43] font-medium text-[11px]">
                      <Check className="w-3 h-3" />
                      <span>{st.status}</span>
                    </span>
                  </td>
                  <td className="py-1.5 px-4 font-mono text-[11px] text-[#747f70]">{st.duration}</td>
                  <td className="py-1.5 px-6 text-right font-mono text-[11px] text-[#747f70]">{st.time}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
