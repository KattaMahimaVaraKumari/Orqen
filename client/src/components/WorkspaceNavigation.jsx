import React from 'react'
import { 
  Building2, 
  ChevronDown, 
  Search, 
  LayoutGrid, 
  Workflow, 
  Clock, 
  Plug, 
  Box, 
  Plus, 
  Settings, 
  HelpCircle 
} from 'lucide-react'

export default function WorkspaceNavigation({ activeNav, onSelectNav }) {
  const mainNav = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'workflows', label: 'Workflows', icon: Workflow, badge: '12' },
    { id: 'runs', label: 'Runs', icon: Clock },
    { id: 'connections', label: 'Connections', icon: Plug },
    { id: 'templates', label: 'Templates', icon: Box },
  ]

  const pinnedWorkflows = [
    { id: 'wf-1', name: 'Deployment guardian', active: true },
    { id: 'wf-2', name: 'PR review assistant', active: false },
    { id: 'wf-3', name: 'Daily standup digest', active: false },
  ]

  return (
    <aside className="w-[216px] h-full shrink-0 overflow-y-auto bg-[#f3f4f0] border-r border-[#e3e7df] flex flex-col justify-between select-none">
      <div className="flex flex-col">
        {/* Brand Logo */}
        <div className="px-6 pt-6 pb-4">
          <span className="text-[28px] font-semibold tracking-[-0.05em] text-[#252e29] font-sans">
            orqen
          </span>
        </div>

        {/* Workspace Switcher */}
        <div className="px-4 pb-4">
          <div className="text-[10px] font-medium tracking-wider text-[#747f70] uppercase px-2 mb-1.5">
            WORKSPACE
          </div>
          <button className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-[#fdfffc] border border-[#e3e7df] shadow-[0_1px_3px_rgba(0,0,0,0.02)] hover:border-[#c9d2c2] transition cursor-pointer text-left">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 text-[#747f70] shrink-0" />
              <span className="text-xs font-medium text-[#252e29] truncate">Acme Engineering</span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#747f70] shrink-0" />
          </button>
        </div>

        {/* Quick Search */}
        <div className="px-4 mb-4">
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-[#fdfffc] border border-[#e3e7df] text-xs text-[#747f70] cursor-pointer hover:border-[#c9d2c2] transition">
            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-[#747f70]" />
              <span className="text-[11px]">Quick search</span>
            </div>
            <span className="text-[10px] font-mono text-[#9ea89b] bg-[#f1f4ee] px-1.5 py-0.5 rounded">⌘ K</span>
          </div>
        </div>

        {/* Main Navigation */}
        <nav className="px-3 space-y-0.5">
          {mainNav.map((item) => {
            const Icon = item.icon
            const isActive = activeNav === item.id
            return (
              <button
                key={item.id}
                onClick={() => onSelectNav(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-[13px] font-medium transition cursor-pointer ${
                  isActive
                    ? 'bg-[#eaece5] text-[#252e29] font-semibold'
                    : 'text-[#576558] hover:text-[#252e29] hover:bg-[#eaece5]/60'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 text-[#747f70]" />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span className="text-[11px] font-mono text-[#747f70] bg-[#e1e6dc] px-1.5 py-0.2 rounded">
                    {item.badge}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {/* Pinned Workflows */}
        <div className="px-4 mt-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-medium tracking-wider text-[#747f70] uppercase">
              PINNED WORKFLOWS
            </span>
            <button className="text-[#747f70] hover:text-[#252e29] cursor-pointer">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            {pinnedWorkflows.map((pw) => (
              <div
                key={pw.id}
                onClick={() => onSelectNav('workflows')}
                className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition relative ${
                  pw.active 
                    ? 'text-[#252e29] font-medium bg-[#eaece5]/80' 
                    : 'text-[#576558] hover:text-[#252e29] hover:bg-[#eaece5]/40'
                }`}
              >
                {pw.active && (
                  <span className="absolute -left-4 top-1.5 bottom-1.5 w-[3px] bg-[#365a43] rounded-r" />
                )}
                <span className="w-1.5 h-1.5 rounded-full bg-[#365a43]" />
                <span className="truncate">{pw.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Footer Navigation & Usage */}
      <div className="p-4 border-t border-[#e3e7df]/80 space-y-4">
        {/* Monthly Usage Capsule */}
        <div className="p-3 rounded-lg bg-[#fdfffc] border border-[#e3e7df] shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
          <div className="text-[11px] text-[#576558] font-medium mb-1.5">
            Your workspace, in sync.
          </div>
          <div className="flex items-baseline gap-1.5 mb-2">
            <span className="text-xl font-bold tracking-tight text-[#252e29] font-sans">1,284</span>
            <span className="text-[10px] text-[#747f70]">/ 5,000 runs</span>
          </div>
          <div className="w-full h-1 bg-[#e3e7df] rounded-full overflow-hidden">
            <div className="h-full bg-[#365a43] rounded-full w-[26%]" />
          </div>
        </div>

        {/* Links */}
        <div className="space-y-1 text-xs text-[#576558]">
          <button 
            onClick={() => onSelectNav('settings')}
            className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded hover:text-[#252e29] hover:bg-[#eaece5] transition cursor-pointer"
          >
            <Settings className="w-4 h-4 text-[#747f70]" />
            <span>Settings</span>
          </button>
          <button 
            onClick={() => alert("Orqen Documentation")}
            className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded hover:text-[#252e29] hover:bg-[#eaece5] transition cursor-pointer"
          >
            <HelpCircle className="w-4 h-4 text-[#747f70]" />
            <span>Help & documentation</span>
          </button>
        </div>

        <div className="pt-2 border-t border-[#e3e7df] text-[10px] text-[#747f70] tracking-tight">
          Your intent. Orchestrated.
        </div>
      </div>
    </aside>
  )
}
