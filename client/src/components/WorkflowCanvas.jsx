import React from 'react'
import { 
  GitBranch, 
  GitFork, 
  MessageSquare, 
  AlertCircle, 
  MoreHorizontal, 
  Check, 
  Plus, 
  MousePointer, 
  Minus, 
  Maximize2 
} from 'lucide-react'

export default function WorkflowCanvas({ 
  selectedStepId = 'step-2', 
  onSelectStep,
  onAddStep
}) {
  const steps = [
    {
      id: 'step-1',
      badge: '01  ·  TRIGGER',
      title: 'Deployment status',
      detail: 'acme / storefront',
      meta: 'Event received   ·   12 ms',
      icon: GitBranch,
      x: 36,
      y: 190,
      width: 248,
    },
    {
      id: 'step-2',
      badge: '02  ·  CONDITION',
      title: 'Production failure?',
      detail: 'deployment.environment == "prod"',
      meta: 'Matched   ·   3 ms',
      icon: GitFork,
      x: 360,
      y: 190,
      width: 248,
      selected: true,
    },
    {
      id: 'step-3',
      badge: '03  ·  ACTION',
      title: 'Notify #engineering',
      detail: 'Slack message with incident payload',
      meta: 'Dispatched   ·   184 ms',
      icon: MessageSquare,
      x: 700,
      y: 110,
      width: 276,
    },
    {
      id: 'step-4',
      badge: '04  ·  ACTION',
      title: 'Create Linear incident issue',
      detail: 'Title: "Production Deploy Failed"',
      meta: 'Created   ·   312 ms',
      icon: AlertCircle,
      x: 700,
      y: 290,
      width: 276,
    },
  ]

  return (
    <div className="relative w-full h-full figma-canvas-grid overflow-auto select-none">
      
      {/* Top Right Canvas Legend */}
      <div className="absolute top-5 right-7 z-10 text-right pointer-events-none">
        <div className="text-[10px] font-bold tracking-wider text-[#747f70] uppercase">
          WORKFLOW CANVAS
        </div>
        <div className="text-xs text-[#576558] font-mono mt-0.5">
          4 steps / 3 integrations
        </div>
      </div>

      {/* Primary SVG Connectors Layer */}
      <svg className="absolute inset-0 w-[1050px] h-[520px] pointer-events-none z-0">
        <defs>
          <marker 
            id="arrowhead" 
            viewBox="0 0 10 10" 
            refX="6" 
            refY="5" 
            markerWidth="6" 
            markerHeight="6" 
            orient="auto"
          >
            <path d="M 0 1 L 7 5 L 0 9 z" fill="#648453" />
          </marker>
          <marker 
            id="arrowhead-dotted" 
            viewBox="0 0 10 10" 
            refX="6" 
            refY="5" 
            markerWidth="6" 
            markerHeight="6" 
            orient="auto"
          >
            <path d="M 0 1 L 7 5 L 0 9 z" fill="#c9d2c2" />
          </marker>
        </defs>

        {/* Step 1 to Step 2 (Horizontal connection line) */}
        <line 
          x1="284" 
          y1="255" 
          x2="360" 
          y2="255" 
          stroke="#c9d2c2" 
          strokeWidth="2" 
          strokeDasharray="4 4" 
          markerEnd="url(#arrowhead-dotted)" 
        />

        {/* Step 2 to Step 3 (Upper branch - Match) */}
        <path 
          d="M 608 235 C 655 235, 655 175, 700 175" 
          fill="none" 
          stroke="#648453" 
          strokeWidth="2" 
          markerEnd="url(#arrowhead)" 
        />

        {/* Step 2 to Step 4 (Lower branch - Match) */}
        <path 
          d="M 608 275 C 655 275, 655 355, 700 355" 
          fill="none" 
          stroke="#648453" 
          strokeWidth="2" 
          markerEnd="url(#arrowhead)" 
        />
      </svg>

      {/* Branch Match Labels */}
      <div className="absolute left-[635px] top-[190px] z-10 px-2 py-0.5 rounded bg-[#f1f4ee] border border-[#d8e0d0] text-[10px] font-mono font-medium text-[#365a43] shadow-xs">
        match
      </div>
      <div className="absolute left-[380px] top-[355px] z-10 px-2.5 py-1 rounded bg-[#fdfffc] border border-[#e3e7df] text-[10px] font-mono text-[#747f70] shadow-xs">
        Otherwise, stop
      </div>

      {/* Insert step button on branch */}
      <button 
        onClick={onAddStep}
        className="absolute left-[308px] top-[242px] z-20 w-6 h-6 rounded-full bg-[#fdfffc] border border-[#c9d2c2] hover:border-[#365a43] hover:text-[#365a43] text-[#747f70] flex items-center justify-center shadow-sm transition cursor-pointer"
        title="Insert workflow step"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>

      {/* 4 Interactive Workflow Node Cards */}
      {steps.map((st) => {
        const Icon = st.icon
        const isSelected = selectedStepId === st.id
        return (
          <div
            key={st.id}
            onClick={() => onSelectStep(st)}
            style={{ 
              left: `${st.x}px`, 
              top: `${st.y}px`, 
              width: `${st.width}px` 
            }}
            className={`absolute z-10 rounded-[10px] bg-[#fdfffc] p-4 transition-all duration-150 cursor-pointer shadow-[0_5px_14px_rgba(30,46,26,0.06)] select-none ${
              isSelected
                ? 'border-2 border-[#648453] ring-4 ring-[#648453]/15'
                : 'border border-[#d8e0d0] hover:border-[#b5bfae]'
            }`}
          >
            {/* Step Card Header */}
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#f1f4ee] flex items-center justify-center text-[#365a43] border border-[#e3e7df]">
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[10px] font-medium text-[#747f70] tracking-wide">
                    {st.badge}
                  </div>
                  <div className="text-[13px] font-semibold text-[#252e29] leading-tight">
                    {st.title}
                  </div>
                </div>
              </div>
              <MoreHorizontal className="w-4 h-4 text-[#747f70] hover:text-[#252e29]" />
            </div>

            {/* Step Detail */}
            <div className="text-xs text-[#576558] font-mono mb-3 truncate">
              {st.detail}
            </div>

            {/* Card Divider & Meta */}
            <div className="pt-2.5 border-t border-[#e3e7df] flex items-center gap-1.5 text-[11px] font-mono text-[#576558]">
              <Check className="w-3.5 h-3.5 text-[#365a43]" />
              <span>{st.meta}</span>
            </div>
          </div>
        )
      })}

      {/* Floating Canvas Controls (bottom left) */}
      <div className="absolute bottom-6 left-7 z-20 flex items-center gap-1.5 p-1 rounded-lg bg-[#fdfffc] border border-[#e3e7df] shadow-[0_2px_8px_rgba(0,0,0,0.04)] text-[#747f70]">
        <button className="p-1.5 rounded bg-[#f1f4ee] text-[#252e29] cursor-pointer">
          <MousePointer className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-[#e3e7df]" />
        <button className="p-1.5 rounded hover:bg-[#f1f4ee] hover:text-[#252e29] cursor-pointer">
          <Minus className="w-4 h-4" />
        </button>
        <span className="text-[11px] font-mono px-1">100%</span>
        <button className="p-1.5 rounded hover:bg-[#f1f4ee] hover:text-[#252e29] cursor-pointer">
          <Plus className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-[#e3e7df]" />
        <button className="p-1.5 rounded hover:bg-[#f1f4ee] hover:text-[#252e29] cursor-pointer" title="Fit to view">
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

    </div>
  )
}
