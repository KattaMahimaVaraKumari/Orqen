import React from 'react'
import { Sparkles, ArrowRight, Check } from 'lucide-react'

export function IntentCapsule({ intentText, stepCount = null, autoSynced = true, onEditIntent }) {
  const stepLabel = typeof stepCount === 'number'
    ? `${stepCount} ${stepCount === 1 ? 'step' : 'steps'} in graph`
    : 'No graph loaded'

  return (
    <div className="relative z-20 mx-3 mt-3 shrink-0 rounded-xl bg-white/95 backdrop-blur-md border border-[#d8e0d0] p-3 shadow-[0_4px_16px_rgba(30,46,26,0.06)] select-none sm:mx-4 sm:p-3.5 lg:mx-0 lg:mt-0 lg:absolute lg:top-4 lg:left-5 lg:w-auto lg:max-w-[500px]">
      <div className="flex items-center justify-between mb-1.5 gap-3">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#365a43]" />
          <span className="text-[10px] font-bold tracking-wider text-[#747f70] uppercase">
            YOUR INTENT
          </span>
        </div>
        <button 
          type="button"
          onClick={onEditIntent}
          className="text-[11px] font-medium text-[#576558] hover:text-[#252e29] flex items-center gap-1 transition cursor-pointer"
        >
          <span>Edit</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <p className="text-xs font-medium text-[#252e29] leading-snug line-clamp-2 mb-2">
        {intentText || 'Describe what this workflow should automate.'}
      </p>

      <div className="flex items-center gap-2 text-[10px] text-[#747f70] font-mono">
        <div className="flex items-center gap-1 text-[#365a43] font-medium">
          <Check className="w-3 h-3" />
          <span>{stepLabel}</span>
        </div>
        <span>·</span>
        <span>{autoSynced ? 'Auto-synced' : 'Unsaved draft'}</span>
      </div>
    </div>
  )
}
