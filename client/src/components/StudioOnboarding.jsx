import React from 'react'
import { ArrowRight, Box, Loader2, Plus, ShieldCheck, Sparkles, X } from 'lucide-react'

export default function StudioOnboarding({
  userName = '',
  creating = false,
  createError = '',
  onDismissCreateError,
  onCreateWorkflow,
  onOpenTemplates,
  onOpenAiGenerator,
}) {
  const firstName = typeof userName === 'string' && userName.trim()
    ? userName.trim().split(/\s+/)[0]
    : ''

  return (
    <section
      aria-labelledby="studio-onboarding-title"
      className="flex-1 overflow-y-auto bg-[#f7f8f5] px-4 py-6 sm:px-8 sm:py-10"
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-5 sm:p-7 shadow-[0_2px_8px_rgba(30,46,26,0.03)]">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#c9d2c2] bg-[#eef2ea] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#365a43]">
            <span>Workflow Studio · Get Started</span>
          </div>
          <h1
            id="studio-onboarding-title"
            className="mt-3 text-xl sm:text-2xl font-semibold tracking-[-0.03em] text-[#252e29]"
          >
            {firstName
              ? `Welcome, ${firstName}. Create your first workflow.`
              : 'Create your first workflow'}
          </h1>
          <p className="mt-2 max-w-2xl text-xs sm:text-sm leading-relaxed text-[#576558]">
            You do not have any saved workflows yet. Start with a blank editable workflow, choose a starter template, or describe what you want to automate with AI.
          </p>
        </header>

        {createError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-[#e3d5d2] bg-[#f8eeec] px-4 py-3 text-xs text-[#a8423f]"
          >
            <span className="min-w-0 break-words">Could not create workflow: {createError}</span>
            {onDismissCreateError && (
              <button
                type="button"
                onClick={onDismissCreateError}
                aria-label="Dismiss creation error"
                className="shrink-0 rounded p-0.5 text-[#a8423f] hover:bg-[#f1cbc9]/50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="min-w-0 flex flex-col justify-between rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-5 shadow-[0_2px_8px_rgba(30,46,26,0.03)]">
            <div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#c9d2c2] bg-[#eef2ea] text-[#365a43]">
                <Plus className="h-4 w-4" />
              </div>
              <h2 className="mt-3.5 text-sm font-semibold text-[#252e29]">
                Create a blank workflow
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#576558]">
                Creates a saved starter workflow in your workspace so you can customize steps, branches, and run it right away.
              </p>
            </div>

            <button
              type="button"
              onClick={onCreateWorkflow}
              disabled={creating}
              className="mt-5 w-full min-h-9 inline-flex items-center justify-center gap-2 rounded-[7px] bg-[#365a43] px-3.5 py-2 text-xs font-medium text-white shadow-[0_1px_3px_rgba(54,90,67,0.2)] transition hover:bg-[#2b4935] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {creating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Creating workflow...</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create blank workflow</span>
                </>
              )}
            </button>
          </div>

          <div className="min-w-0 flex flex-col justify-between rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-5 shadow-[0_2px_8px_rgba(30,46,26,0.03)]">
            <div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#e3e7df] bg-[#f1f4ee] text-[#365a43]">
                <Box className="h-4 w-4" />
              </div>
              <h2 className="mt-3.5 text-sm font-semibold text-[#252e29]">
                Start from a template
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#576558]">
                Choose a prebuilt deployment, PR review, release, or security triage graph and open it directly in Studio.
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenTemplates}
              disabled={creating}
              className="mt-5 w-full min-h-9 inline-flex items-center justify-center gap-2 rounded-[7px] border border-[#d8e0d0] bg-[#fdfffc] px-3.5 py-2 text-xs font-medium text-[#252e29] transition hover:bg-[#f1f4ee] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              <span>Browse templates</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#747f70]" />
            </button>
          </div>

          <div className="min-w-0 flex flex-col justify-between rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-5 shadow-[0_2px_8px_rgba(30,46,26,0.03)]">
            <div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#c9d2c2] bg-[#eef2ea] text-[#365a43]">
                <Sparkles className="h-4 w-4" />
              </div>
              <h2 className="mt-3.5 text-sm font-semibold text-[#252e29]">
                Generate with AI
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#576558]">
                Describe your trigger, decision logic, and actions in natural language to review a validated draft before saving.
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenAiGenerator}
              disabled={creating}
              className="mt-5 w-full min-h-9 inline-flex items-center justify-center gap-2 rounded-[7px] border border-[#c9d2c2] bg-[#eef2ea] px-3.5 py-2 text-xs font-medium text-[#365a43] transition hover:bg-[#e2e9dd] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Generate with AI</span>
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-[#e3e7df] bg-[#fdfffc] px-4 py-3 text-xs text-[#576558]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#365a43]" />
          <p className="min-w-0 leading-relaxed">
            Workflows execute deterministic local mock handlers (Slack and Linear simulations) and save full step-by-step traces without calling external services.
          </p>
        </div>
      </div>
    </section>
  )
}
