import React from 'react'
import {
  Building2,
  LayoutGrid,
  Workflow,
  Clock,
  Plug,
  Box,
  Plus,
  Settings,
  LogOut,
} from 'lucide-react'

const DEMO_RUN_LIMIT = 1000

export default function WorkspaceNavigation({
  activeNav,
  onSelectNav,
  workflows = [],
  workflowsLoaded = false,
  selectedWorkflowId = null,
  totalRuns = null,
  demoMode = false,
  user = null,
  onOpenWorkflow,
  onCreateWorkflow,
  creatingWorkflow = false,
  onLogout,
  loggingOut = false,
}) {
  const mainNav = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    {
      id: 'workflows',
      label: 'Workflows',
      icon: Workflow,
      badge: workflowsLoaded ? String(workflows.length) : null,
    },
    { id: 'runs', label: 'Runs', icon: Clock },
    { id: 'connections', label: 'Connections', icon: Plug },
    { id: 'templates', label: 'Templates', icon: Box },
  ]

  const recentWorkflows = workflows.slice(0, 3)
  const hasRunTotal = typeof totalRuns === 'number'
  const demoProgress = hasRunTotal
    ? Math.min(100, Math.round((totalRuns / DEMO_RUN_LIMIT) * 100))
    : 0

  return (
    <aside className="w-[216px] h-full shrink-0 overflow-y-auto bg-[#f3f4f0] border-r border-[#e3e7df] flex flex-col justify-between select-none">
      <div className="flex flex-col">
        {/* Brand Logo */}
        <div className="px-6 pt-6 pb-4">
          <button
            type="button"
            onClick={() => onSelectNav('studio')}
            className="text-[28px] font-semibold tracking-[-0.05em] text-[#252e29] font-sans cursor-pointer text-left hover:opacity-80 transition"
          >
            orqen
          </button>
        </div>

        {/* Workspace Identity */}
        <div className="px-4 pb-4">
          <div className="text-[10px] font-medium tracking-wider text-[#747f70] uppercase px-2 mb-1.5">
            WORKSPACE
          </div>
          <div className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-[#fdfffc] border border-[#e3e7df] shadow-[0_1px_3px_rgba(0,0,0,0.02)] text-left">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 text-[#747f70] shrink-0" />
              <span className="text-xs font-medium text-[#252e29] truncate">
                {demoMode ? 'Shared Demo' : 'Orqen Workspace'}
              </span>
            </div>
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
                type="button"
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
                {item.badge !== null && item.badge !== undefined && (
                  <span className="text-[11px] font-mono text-[#747f70] bg-[#e1e6dc] px-1.5 py-0.2 rounded">
                    {item.badge}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {/* Recent Workflows */}
        <div className="px-4 mt-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-medium tracking-wider text-[#747f70] uppercase">
              WORKFLOWS
            </span>
            {onCreateWorkflow && (
              <button
                type="button"
                onClick={onCreateWorkflow}
                disabled={creatingWorkflow}
                aria-label="Create workflow"
                title="Create workflow"
                className="text-[#747f70] hover:text-[#252e29] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {recentWorkflows.length === 0 ? (
            <p className="px-2 py-1 text-[11px] text-[#747f70]">
              {workflowsLoaded ? 'No workflows yet.' : 'Loading workflows…'}
            </p>
          ) : (
            <div className="space-y-1">
              {recentWorkflows.map((wf) => {
                const isSelected = activeNav === 'studio' && selectedWorkflowId === wf.id
                return (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => (onOpenWorkflow ? onOpenWorkflow(wf) : onSelectNav('workflows'))}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition relative text-left ${
                      isSelected
                        ? 'text-[#252e29] font-medium bg-[#eaece5]/80'
                        : 'text-[#576558] hover:text-[#252e29] hover:bg-[#eaece5]/40'
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute -left-4 top-1.5 bottom-1.5 w-[3px] bg-[#365a43] rounded-r" />
                    )}
                    <span className="w-1.5 h-1.5 rounded-full bg-[#365a43] shrink-0" />
                    <span className="truncate">{wf.name}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer Navigation & Run Summary */}
      <div className="p-4 border-t border-[#e3e7df]/80 space-y-4">
        <div className="min-w-0 px-1">
          <p className="truncate text-xs font-semibold text-[#252e29]">
            {user?.name || 'Account'}
          </p>
          <p className="truncate text-[11px] text-[#747f70]">
            {user?.email || 'Account details unavailable'}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[#fdfffc] border border-[#e3e7df] shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
          <div className="text-[11px] text-[#576558] font-medium mb-1.5">
            Persisted executions
          </div>
          <div className="flex items-baseline gap-1.5 mb-2">
            <span className="text-xl font-bold tracking-tight text-[#252e29] font-sans">
              {hasRunTotal ? totalRuns.toLocaleString() : '—'}
            </span>
            <span className="text-[10px] text-[#747f70]">
              {demoMode ? `/ ${DEMO_RUN_LIMIT.toLocaleString()} demo runs` : 'total runs'}
            </span>
          </div>
          {demoMode && (
            <div className="w-full h-1 bg-[#e3e7df] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#365a43] rounded-full transition-all"
                style={{ width: `${demoProgress}%` }}
              />
            </div>
          )}
        </div>

        {/* Links */}
        <div className="space-y-1 text-xs text-[#576558]">
          <button
            type="button"
            onClick={() => onSelectNav('settings')}
            className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded transition cursor-pointer ${
              activeNav === 'settings'
                ? 'bg-[#eaece5] text-[#252e29] font-semibold'
                : 'hover:text-[#252e29] hover:bg-[#eaece5]'
            }`}
          >
            <Settings className="w-4 h-4 text-[#747f70]" />
            <span>Settings</span>
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              disabled={loggingOut}
              className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded transition text-[#576558] hover:text-[#a8423f] hover:bg-[#fbeeed] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-[#747f70]" />
              <span>{loggingOut ? 'Signing out...' : 'Sign out'}</span>
            </button>
          )}
        </div>

        <div className="pt-2 border-t border-[#e3e7df] text-[10px] text-[#747f70] tracking-tight">
          Your intent. Orchestrated.
        </div>
      </div>
    </aside>
  )
}
