import React from 'react'
import { ChevronRight, Check, Share2, Play, MoreHorizontal, Loader2 } from 'lucide-react'

export default function WorkflowHeader({ 
  workflowTitle = "Deployment guardian", 
  status = "Draft",
  isSaved = true,
  isRunning = false,
  onRunWorkflow,
  onShare
}) {
  return (
    <div className="h-16 px-6 bg-[#fdfffc] border-b border-[#e3e7df] flex items-center justify-between shrink-0 select-none">
      <div className="flex items-center gap-4">
        {/* Title and Badge */}
        <div className="flex items-center gap-2.5">
          <span className="text-xs text-[#747f70] hidden sm:inline">Workflows /</span>
          <h1 className="text-lg font-semibold tracking-[-0.03em] text-[#252e29] leading-tight">
            {workflowTitle}
          </h1>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#f1f4ee] text-[#576558] border border-[#d8e0d0]">
            {status}
          </span>
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2.5">
        {/* Autosave Status */}
        <div className="hidden md:flex items-center gap-1.5 text-xs text-[#747f70] mr-1">
          <Check className="w-3.5 h-3.5 text-[#365a43]" />
          <span>All changes saved</span>
        </div>

        {/* Share Button */}
        <button 
          onClick={onShare}
          className="px-3 py-1.5 rounded-[7px] bg-[#fdfffc] hover:bg-[#f1f4ee] text-[#252e29] border border-[#e3e7df] text-xs font-medium shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition cursor-pointer flex items-center gap-1"
        >
          <span>Share</span>
        </button>

        {/* Primary Run Workflow Button (Figma Forest Green #365a43) */}
        <button 
          onClick={onRunWorkflow}
          disabled={isRunning}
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
