import React from 'react'
import { Check, Code2, ChevronDown } from 'lucide-react'

export default function EditorToolbar({ activeTab, onSelectTab, onViewDefinition, onPublish }) {
  const tabs = [
    { id: 'editor', label: 'Editor' },
    { id: 'runs', label: 'Runs' },
    { id: 'versions', label: 'Versions' },
    { id: 'settings', label: 'Settings' },
  ]

  return (
    <div className="h-11 px-6 bg-[#fdfffc] border-b border-[#e3e7df] flex items-center justify-between shrink-0 select-none">
      {/* Editor Sub-Tabs */}
      <div className="flex items-center gap-5 h-full">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`h-full flex items-center text-xs font-medium transition cursor-pointer relative ${
                isActive
                  ? 'text-[#252e29] font-semibold'
                  : 'text-[#747f70] hover:text-[#252e29]'
              }`}
            >
              <span>{tab.label}</span>
              {isActive && (
                <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#365a43] rounded-t" />
              )}
            </button>
          )
        })}
      </div>

      {/* Validation Status & Publish Controls */}
      <div className="flex items-center gap-2.5">
        {/* Workflow is Valid Pill */}
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f1f4ee] border border-[#d8e0d0] text-[11px] text-[#365a43] font-medium">
          <Check className="w-3 h-3 text-[#365a43]" />
          <span>Workflow is valid</span>
        </div>

        {/* View Definition Button */}
        <button
          onClick={onViewDefinition}
          className="flex items-center gap-1 px-2.5 py-1 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-[11px] font-medium transition cursor-pointer shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
        >
          <Code2 className="w-3 h-3 text-[#747f70]" />
          <span>Definition</span>
        </button>

        {/* Publish Dropdown */}
        <button
          onClick={onPublish}
          className="flex items-center gap-1 px-2.5 py-1 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-[11px] font-medium transition cursor-pointer shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
        >
          <span>Publish</span>
          <ChevronDown className="w-3 h-3 text-[#747f70]" />
        </button>
      </div>
    </div>
  )
}
