import React from 'react'
import { Check, Play, MoreHorizontal, Loader2, AlertCircle, Circle } from 'lucide-react'

export default function WorkflowHeader({ 
  workflowTitle = "Deployment guardian", 
  status = "Draft",
  isRunning = false,
  saveState = 'saved',
  runDisabledReason = '',
  savingDraft = false,
  onSaveDraft,
  onRunWorkflow,
  onShare
}) {
  const saveStatePresentation = {
    unsaved: { label: 'Unsaved', Icon: Circle, className: 'text-[#c28828]' },
    saving: { label: 'Saving', Icon: Loader2, className: 'text-[#576558] animate-spin' },
    saved: { label: 'Saved', Icon: Check, className: 'text-[#365a43]' },
    failed: { label: 'Save failed', Icon: AlertCircle, className: 'text-[#a8423f]' },
  }[saveState] || { label: 'Saved', Icon: Check, className: 'text-[#365a43]' }
  const SaveStateIcon = saveStatePresentation.Icon

  return (
    <div className="min-h-16 h-auto px-4 py-3 bg-[#fdfffc] border-b border-[#e3e7df] flex flex-wrap items-center justify-between gap-3 shrink-0 select-none sm:px-6">
      <div className="min-w-0 flex-1">
        {/* Title and Badge */}
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="text-xs text-[#747f70] hidden sm:inline">Workflows /</span>
          <h1 className="min-w-0 truncate text-lg font-semibold tracking-[-0.03em] text-[#252e29] leading-tight">
            {workflowTitle}
          </h1>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#f1f4ee] text-[#576558] border border-[#d8e0d0]">
            {status}
          </span>
        </div>
      </div>

      {/* Actions */}
      <div className="flex w-full flex-wrap items-center justify-start sm:justify-end gap-2 sm:gap-2.5 sm:w-auto">
        {/* Autosave Status */}
        <div role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs text-[#747f70] mr-1">
          <SaveStateIcon className={`w-3.5 h-3.5 ${saveStatePresentation.className}`} />
          <span>{saveStatePresentation.label}</span>
        </div>

        {runDisabledReason && !isRunning && (
          <span
            id="run-disabled-reason"
            className="w-full text-left sm:w-auto sm:max-w-48 sm:text-right text-[10px] leading-tight text-[#a8423f]"
          >
            {runDisabledReason}
          </span>
        )}

        {/* Share Button */}
        <button 
          onClick={onShare}
          className="px-3 py-1.5 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-xs font-medium shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition cursor-pointer flex items-center gap-1"
        >
          <span>Share</span>
        </button>

        {onSaveDraft && (
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={savingDraft}
            className="px-3 py-1.5 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-xs font-medium transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
          >
            {savingDraft ? 'Saving...' : 'Save workflow'}
          </button>
        )}

        {/* Primary Run Workflow Button (Figma Forest Green #365a43) */}
        <button 
          onClick={onRunWorkflow}
          disabled={isRunning || Boolean(runDisabledReason)}
          aria-describedby={runDisabledReason ? 'run-disabled-reason' : undefined}
          title={runDisabledReason || undefined}
          className={`px-3.5 py-1.5 rounded-[7px] bg-[#365a43] hover:bg-[#2b4935] text-white text-xs font-medium shadow-[0_1px_3px_rgba(54,90,67,0.2)] transition cursor-pointer flex items-center gap-1.5 ${
            isRunning ? 'opacity-70 cursor-not-allowed hover:bg-[#365a43]' : ''
          }`}
        >
          {isRunning ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Play className="w-3 h-3 fill-current" />
          )}
          <span>{isRunning ? 'Running...' : 'Run workflow'}</span>
        </button>

        {/* More Options */}
        <button className="p-1.5 rounded-[7px] text-[#747f70] hover:text-[#252e29] hover:bg-[#f1f4ee] transition cursor-pointer">
          <MoreHorizontal className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
