import React from 'react'
import { ShieldCheck, Lock } from 'lucide-react'

export default function SettingsPage({ demoMode = false, user = null }) {
  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
      {/* Header */}
      <header className="min-h-20 px-4 py-4 bg-[#fdfffc] border-b border-[#e3e7df] flex flex-wrap items-center justify-between gap-3 shrink-0 sm:px-8">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
            Workspace Runtime &amp; Safety
          </h1>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Read-only summary of enforced server execution guarantees and environment limits
          </p>
        </div>

        <span className={`shrink-0 text-xs font-medium px-3 py-1 rounded-full border ${
          demoMode
            ? 'bg-[#eef2ea] text-[#365a43] border-[#c9d2c2]'
            : 'bg-[#f7f8f5] text-[#576558] border-[#e3e7df]'
        }`}>
          {demoMode ? 'Shared Demo Mode' : 'Standard Mode'}
        </span>
      </header>

      <div className="p-4 sm:p-8 max-w-4xl w-full space-y-5 sm:space-y-6">
        <section
          aria-labelledby="account-summary-title"
          className="p-4 sm:p-6 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] space-y-3"
        >
          <h2 id="account-summary-title" className="text-sm font-semibold text-[#252e29]">
            Account
          </h2>
          <dl className="grid gap-3 text-xs sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-[#747f70]">Name</dt>
              <dd className="mt-1 truncate font-medium text-[#252e29]">
                {user?.name || 'Not available'}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[#747f70]">Email</dt>
              <dd className="mt-1 break-all font-medium text-[#252e29]">
                {user?.email || 'Not available'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Execution Safety Engine */}
        <div className="p-4 sm:p-6 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[#365a43] shrink-0" />
              <h2 className="text-sm font-semibold text-[#252e29]">Safe Execution Engine</h2>
            </div>
            <span className="shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-full border bg-[#eef2ea] text-[#365a43] border-[#c9d2c2]">
              Always enforced
            </span>
          </div>

          <p className="text-xs text-[#576558] leading-relaxed break-words">
            Orqen strictly enforces deterministic DAG validation and executes only explicitly allowlisted local mock handlers (<code className="font-mono text-[11px] break-all">mock.slack.notify</code> and <code className="font-mono text-[11px] break-all">mock.linear.createIssue</code>). Arbitrary code, shell commands, and unvalidated node parameters are always rejected by the server.
          </p>
        </div>

        {/* Workspace Limits */}
        <div className="p-4 sm:p-6 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] space-y-3">
          <h2 className="text-sm font-semibold text-[#252e29]">Environment &amp; Quotas</h2>
          <div className="divide-y divide-[#e3e7df] rounded-lg border border-[#e3e7df] bg-[#f7f8f5] text-xs">
            <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
              <span className="text-[#576558]">Workspace mode</span>
              <span className="font-mono text-[#252e29] font-medium sm:text-right break-words">
                {demoMode ? 'DEMO_MODE=true (Shared Demo)' : 'Standard'}
              </span>
            </div>
            <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
              <span className="text-[#576558]">Workflow deletion</span>
              <span className="font-mono text-[#252e29] sm:text-right break-words">
                {demoMode ? 'Disabled in shared demo' : 'Enabled'}
              </span>
            </div>
            {demoMode && (
              <>
                <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                  <span className="text-[#576558]">Demo quotas</span>
                  <span className="font-mono text-[#252e29] sm:text-right break-words">25 workflows · 1,000 runs</span>
                </div>
                <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                  <span className="text-[#576558]">Rate limits (15 min window)</span>
                  <span className="font-mono text-[#252e29] sm:text-right break-words">60 writes · 30 runs · 5 AI drafts</span>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Server-Side Credentials */}
        <div className="p-4 sm:p-6 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] space-y-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#747f70] shrink-0" />
            <h2 className="text-sm font-semibold text-[#252e29]">Server-Side Configuration</h2>
          </div>

          <p className="text-xs text-[#576558] leading-relaxed">
            Database credentials and AI provider keys are configured exclusively in server environment files and are never exposed to or editable from the client application.
          </p>
        </div>
      </div>
    </div>
  )
}
