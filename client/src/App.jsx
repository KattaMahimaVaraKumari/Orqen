import React from 'react'
import { Sparkles, Activity } from 'lucide-react'

export default function App() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900/50 backdrop-blur-md p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 rounded-xl bg-violet-500/10 border border-violet-500/20 text-violet-400">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white">Orqen</h1>
            <p className="text-xs text-slate-400">Your intent. Orchestrated.</p>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed mb-6">
          Phase 1 initialized successfully. Frontend core dependencies and Tailwind CSS are ready for workflow canvas integration.
        </p>

        <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 rounded-lg">
          <Activity className="w-4 h-4" />
          <span>Vite + React + Tailwind v4 + React Flow Ready</span>
        </div>
      </div>
    </div>
  )
}
