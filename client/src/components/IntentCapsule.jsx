import React from 'react'
import { Sparkles, ArrowRight, Check } from 'lucide-react'

export function IntentCapsule({ intentText, onEditIntent }) {
  return (
    <div className="absolute top-4 left-5 z-20 max-w-[500px] w-[calc(100%-40px)] sm:w-auto p-3.5 rounded-xl bg-white/95 backdrop-blur-md border border-[#d8e0d0] shadow-[0_4px_16px_rgba(30,46,26,0.06)] select-none">
      <div className="flex items-center justify-between mb-1.5 gap-3">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#365a43]" />
          <span className="text-[10px] font-bold tracking-wider text-[#747f70] uppercase">
            YOUR INTENT
          </span>
        </div>
        <button 
          onClick={onEditIntent}
          className="text-[11px] font-medium text-[#576558] hover:text-[#252e29] flex items-center gap-1 transition cursor-pointer"
        >
          <span>Edit</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <p className="text-xs font-medium text-[#252e29] leading-snug line-clamp-2 mb-2">
        {intentText || "When a production deployment fails, alert #engineering and open a high-priority issue with the deployment logs."}
      </p>

      <div className="flex items-center gap-2 text-[10px] text-[#747f70] font-mono">
        <div className="flex items-center gap-1 text-[#365a43] font-medium">
          <Check className="w-3 h-3" />
          <span>4 steps compiled</span>
        </div>
        <span>·</span>
        <span>Auto-synced</span>
      </div>
    </div>
  )
}
