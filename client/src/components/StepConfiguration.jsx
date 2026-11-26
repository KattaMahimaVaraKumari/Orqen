import React, { useState } from 'react'
import { X, Info, ChevronDown, MoreHorizontal, Code2, Plus, Check } from 'lucide-react'

export default function StepConfiguration({ step, onClose }) {
  const [activeTab, setActiveTab] = useState('configuration')
  const [matchType, setMatchType] = useState('All conditions')

  if (!step) {
    return (
      <aside className="w-[320px] h-full shrink-0 bg-[#fdfffc] border-l border-[#e3e7df] p-6 text-center text-xs text-[#747f70]">
        Select a step to configure its parameters.
      </aside>
    )
  }

  return (
    <aside className="w-[320px] h-full shrink-0 bg-[#fdfffc] border-l border-[#e3e7df] flex flex-col justify-between overflow-y-auto select-none">
      <div>
        {/* Top Header */}
        <div className="p-5 pb-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-semibold tracking-wider text-[#747f70] uppercase">
              {step.badge || 'STEP DETAILS'}
            </span>
            <button 
              onClick={onClose}
              className="text-[#747f70] hover:text-[#252e29] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <h2 className="text-base font-semibold text-[#252e29] tracking-tight">
            {step.title}
          </h2>
          <p className="text-xs text-[#576558] mt-1 leading-relaxed">
            {step.description || 'Continue only when the rules below match.'}
          </p>
        </div>

        {/* Configuration / Output Tabs */}
        <div className="px-5 border-b border-[#e3e7df] flex items-center gap-6">
          <button
            onClick={() => setActiveTab('configuration')}
            className={`pb-2.5 text-xs font-medium cursor-pointer relative ${
              activeTab === 'configuration' ? 'text-[#252e29] font-semibold' : 'text-[#747f70]'
            }`}
          >
            <span>Configuration</span>
            {activeTab === 'configuration' && (
              <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#365a43]" />
            )}
          </button>
          <button
            onClick={() => setActiveTab('output')}
            className={`pb-2.5 text-xs font-medium cursor-pointer relative ${
              activeTab === 'output' ? 'text-[#252e29] font-semibold' : 'text-[#747f70]'
            }`}
          >
            <span>Output</span>
            {activeTab === 'output' && (
              <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#365a43]" />
            )}
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#252e29]">Match conditions</span>
            <Info className="w-3.5 h-3.5 text-[#747f70]" />
          </div>

          {/* Condition Match Selector */}
          <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#fdfffc] border border-[#e3e7df] text-xs">
            <span className="font-medium text-[#252e29]">{matchType}</span>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-[#365a43] bg-[#eef2ea] px-1.5 py-0.5 rounded font-medium">
                AND
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[#747f70]" />
            </div>
          </div>
          <p className="text-[11px] text-[#747f70]">
            Every condition must be true to continue.
          </p>

          {/* Rule 01: Environment Rule */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="w-4 h-4 rounded bg-[#eef2ea] text-[10px] font-mono text-[#365a43] flex items-center justify-center font-bold">
                  01
                </span>
                <span className="text-xs font-medium text-[#252e29]">Environment</span>
              </div>
              <MoreHorizontal className="w-3.5 h-3.5 text-[#747f70] cursor-pointer" />
            </div>

            <div className="p-3 rounded-lg bg-[#fdfffc] border border-[#e3e7df] text-xs space-y-2">
              <div className="text-[10px] font-mono text-[#747f70] tracking-wider uppercase">
                EVENT FIELD
              </div>
              <div className="flex items-center gap-1.5 font-mono text-xs text-[#252e29]">
                <Code2 className="w-3 h-3 text-[#747f70]" />
                <span>deployment.environment</span>
              </div>
              <div className="pt-2 border-t border-[#e3e7df] flex items-center justify-between">
                <span className="text-[#747f70]">equals</span>
                <span className="px-2 py-0.5 rounded bg-[#f1f4ee] font-mono text-[11px] text-[#365a43] font-medium border border-[#d8e0d0]">
                  production
                </span>
              </div>
            </div>
          </div>

          <div className="flex justify-center">
            <span className="text-[10px] font-mono text-[#365a43] bg-[#eef2ea] px-2 py-0.5 rounded font-bold border border-[#c9d2c2]/50">
              AND
            </span>
          </div>

          {/* Rule 02: Deployment State Rule */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="w-4 h-4 rounded bg-[#eef2ea] text-[10px] font-mono text-[#365a43] flex items-center justify-center font-bold">
                  02
                </span>
                <span className="text-xs font-medium text-[#252e29]">Deployment state</span>
              </div>
              <MoreHorizontal className="w-3.5 h-3.5 text-[#747f70] cursor-pointer" />
            </div>

            <div className="p-3 rounded-lg bg-[#fdfffc] border border-[#e3e7df] text-xs space-y-2">
              <div className="text-[10px] font-mono text-[#747f70] tracking-wider uppercase">
                EVENT FIELD
              </div>
              <div className="flex items-center gap-1.5 font-mono text-xs text-[#252e29]">
                <Code2 className="w-3 h-3 text-[#747f70]" />
                <span>deployment_status.state</span>
              </div>
              <div className="pt-2 border-t border-[#e3e7df] flex items-center justify-between">
                <span className="text-[#747f70]">equals</span>
                <span className="px-2 py-0.5 rounded bg-[#f1f4ee] font-mono text-[11px] text-[#a8423f] font-medium border border-[#d8e0d0]">
                  failure
                </span>
              </div>
            </div>
          </div>

          {/* Add Condition Button */}
          <button className="w-full py-2 rounded-lg border border-dashed border-[#c9d2c2] hover:border-[#365a43] text-xs font-medium text-[#576558] hover:text-[#252e29] transition flex items-center justify-center gap-1.5 cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            <span>Add condition</span>
          </button>
        </div>
      </div>

      {/* Inspector Bottom Status Pill */}
      <div className="p-5 border-t border-[#e3e7df]">
        <div className="p-3 rounded-lg bg-[#f1f4ee] border border-[#d8e0d0]">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#365a43] mb-1">
            <Check className="w-3.5 h-3.5" />
            <span>2 of 2 conditions matched</span>
          </div>
          <div className="text-[10px] text-[#747f70] font-mono">
            From the latest run · 3 ms
          </div>
        </div>
      </div>
    </aside>
  )
}
