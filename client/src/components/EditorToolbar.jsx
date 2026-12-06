import React from 'react'
import { Check, Code2, ChevronDown, AlertCircle, Loader2 } from 'lucide-react'

export default function EditorToolbar({
  activeTab = 'editor',
  onSelectTab,
  validationState = { status: 'valid', label: 'Workflow is valid' },
  definitionDisabled = false,
  onViewDefinition,
  onPublish,
}) {
  const tabs = [
    { id: 'editor', label: 'Editor' },
  ]

  const isInvalid = validationState.status === 'invalid' || validationState.status === 'error'
  const isLoading = validationState.status === 'loading'

  return (
    <div className="min-h-11 px-4 py-2 bg-[#fdfffc] border-b border-[#e3e7df] flex flex-wrap items-center justify-between gap-2 shrink-0 select-none sm:h-11 sm:py-0 sm:px-6">
      {/* Editor Sub-Tabs */}
      <div className="flex items-center gap-5 min-h-7 sm:h-full">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab?.(tab.id)}
              className={`sm:h-full flex items-center text-xs font-medium transition cursor-pointer relative ${
                isActive
                  ? 'text-[#252e29] font-semibold'
                  : 'text-[#747f70] hover:text-[#252e29]'
              }`}
            >
              <span>{tab.label}</span>
              {isActive && (
                <span className="hidden sm:block absolute bottom-0 inset-x-0 h-[2px] bg-[#365a43] rounded-t" />
              )}
            </button>
          )
        })}
      </div>

      {/* Validation Status & Publish Controls */}
      <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-2.5 min-w-0 max-w-full">
        <div
          role="status"
          aria-live="polite"
          title={validationState.label}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium max-w-full sm:max-w-64 truncate ${
            isInvalid
              ? 'bg-[#fbeeed] border-[#f1cbc9] text-[#a8423f]'
              : isLoading
                ? 'bg-[#f7f8f5] border-[#e3e7df] text-[#576558]'
                : 'bg-[#f1f4ee] border-[#d8e0d0] text-[#365a43]'
          }`}
        >
          {isInvalid ? (
            <AlertCircle className="w-3 h-3 shrink-0 text-[#a8423f]" />
          ) : isLoading ? (
            <Loader2 className="w-3 h-3 shrink-0 animate-spin text-[#576558]" />
          ) : (
            <Check className="w-3 h-3 shrink-0 text-[#365a43]" />
          )}
          <span className="truncate">{validationState.label}</span>
        </div>

        {/* View Definition Button */}
        <button
          type="button"
          onClick={onViewDefinition}
          disabled={definitionDisabled}
          className="flex items-center gap-1 px-2.5 py-1 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-[11px] font-medium transition cursor-pointer shadow-[0_1px_2px_rgba(0,0,0,0.02)] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Code2 className="w-3 h-3 text-[#747f70]" />
          <span>Definition</span>
        </button>

        {/* Publish Dropdown */}
        <button
          type="button"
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
