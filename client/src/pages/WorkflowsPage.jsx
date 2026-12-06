import React, { useState } from 'react'
import { Plus, Search, Play, CheckCircle2, XCircle, ArrowRight, Radio, Loader2, Pencil, X, Archive, Sparkles } from 'lucide-react'
import { archiveWorkflow, runWorkflow, updateWorkflow } from '../services/workflowApi'

function formatLastRun(timestamp) {
  if (!timestamp || timestamp === 'Never') return 'Never'
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return timestamp
  return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

export default function WorkflowsPage({
  workflows = [],
  demoMode = false,
  loading = false,
  error = '',
  createError = '',
  onDismissCreateError,
  onOpenStudio,
  onCreateWorkflow,
  onGenerateWorkflow,
  onRunsChanged,
  onWorkflowRenamed,
  onWorkflowArchived,
}) {
  const [filter, setFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [runningIds, setRunningIds] = useState(new Set())
  const [notification, setNotification] = useState(null)
  const [workflowToRename, setWorkflowToRename] = useState(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [renameError, setRenameError] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [workflowToArchive, setWorkflowToArchive] = useState(null)
  const [archiveError, setArchiveError] = useState('')
  const [archiving, setArchiving] = useState(false)
  const [generateDialogOpen, setGenerateDialogOpen] = useState(false)
  const [generationPrompt, setGenerationPrompt] = useState('')
  const [generationError, setGenerationError] = useState('')
  const [generating, setGenerating] = useState(false)

  const showToast = (msg, isError = false) => {
    setNotification({ message: msg, isError })
    setTimeout(() => setNotification(null), 3000)
  }

  const openRenameDialog = (event, workflow) => {
    event.stopPropagation()
    setWorkflowToRename(workflow)
    setRenameDraft(workflow.name)
    setRenameError('')
  }

  const closeRenameDialog = () => {
    if (renaming) return
    setWorkflowToRename(null)
    setRenameDraft('')
    setRenameError('')
  }

  const handleRenameWorkflow = async (event) => {
    event.preventDefault()
    const name = renameDraft.trim()
    if (!name) {
      setRenameError('Workflow name is required.')
      return
    }
    if (!workflowToRename || renaming) return

    setRenaming(true)
    setRenameError('')
    try {
      await updateWorkflow(workflowToRename.id, { name })
      await onWorkflowRenamed?.()
      setWorkflowToRename(null)
      setRenameDraft('')
      showToast(`Workflow renamed to "${name}".`)
    } catch (err) {
      setRenameError(err.message || 'Could not rename workflow.')
    } finally {
      setRenaming(false)
    }
  }

  const closeArchiveDialog = () => {
    if (archiving) return
    setWorkflowToArchive(null)
    setArchiveError('')
  }

  const handleArchiveWorkflow = async () => {
    if (demoMode || !workflowToArchive || archiving) return
    setArchiving(true)
    setArchiveError('')
    try {
      await archiveWorkflow(workflowToArchive.id)
      const archivedWorkflow = workflowToArchive
      setWorkflowToArchive(null)
      showToast(`"${archivedWorkflow.name}" was archived. Its run history is preserved.`)
      await onWorkflowArchived?.(archivedWorkflow)
    } catch (err) {
      setArchiveError(err.message || 'Could not archive workflow.')
    } finally {
      setArchiving(false)
    }
  }

  const handleRunWorkflow = async (e, wf) => {
    e.stopPropagation()
    const id = wf?.id
    if (!id) {
      showToast('Workflow ID is missing.', true)
      return
    }
    if (runningIds.has(id)) return

    setRunningIds((prev) => new Set(prev).add(id))
    try {
      const run = await runWorkflow(id)
      onRunsChanged?.()
      if (run.status === 'succeeded') {
        showToast(`"${wf.name}" executed successfully! All ${run.nodes?.length || 4} steps completed.`)
      } else if (run.status === 'failed') {
        showToast(`"${wf.name}" execution failed: ${run.error || 'Step failed'}`, true)
      } else {
        showToast(`"${wf.name}" finished with status: ${run.status}`)
      }
    } catch (err) {
      showToast(`Execution failed: ${err.message}`, true)
    } finally {
      setRunningIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }
  }

  const handleGenerateWorkflow = async (event) => {
    event.preventDefault()
    const description = generationPrompt.trim()
    if (!description) {
      setGenerationError('Describe what you want the workflow to do.')
      return
    }

    setGenerating(true)
    setGenerationError('')
    try {
      await onGenerateWorkflow(description)
      setGenerateDialogOpen(false)
      setGenerationPrompt('')
    } catch (err) {
      setGenerationError(err.message || 'Could not generate a workflow. Please try again.')
    } finally {
      setGenerating(false)
    }
  }

  const filtered = workflows.filter(w => {
    if (filter !== 'all' && w.status.toLowerCase() !== filter) return false
    if (searchQuery && !w.name.toLowerCase().includes(searchQuery.toLowerCase())) return false
    return true
  })

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none relative">
      {/* Toast Notification Alert */}
      {notification && (
        <div
          role="status"
          aria-live="polite"
          className={`absolute top-4 right-8 z-50 px-4 py-2.5 rounded-lg text-white text-xs font-medium animate-fade-in flex items-center gap-2 ${
            notification.isError
              ? 'bg-[#a8423f] shadow-[0_4px_16px_rgba(168,66,63,0.3)]'
              : 'bg-[#365a43] shadow-[0_4px_16px_rgba(54,90,67,0.3)]'
          }`}
        >
          <span>{notification.message}</span>
        </div>
      )}

      {/* Page Header */}
      <header className="min-h-20 px-4 py-4 bg-[#fdfffc] border-b border-[#e3e7df] flex flex-wrap items-center justify-between gap-3 shrink-0 sm:px-8">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
              Workflows
            </h1>
            <span className="text-xs font-mono text-[#576558] bg-[#f1f4ee] px-2 py-0.5 rounded border border-[#d8e0d0]">
              {workflows.length} total
            </span>
          </div>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Manage, configure, and inspect executable developer automation graphs
          </p>
        </div>

        <div className="flex w-full shrink-0 justify-end gap-2 sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setGenerationError('')
              setGenerateDialogOpen(true)
            }}
            className="px-3 py-2 rounded-[7px] bg-[#eef2ea] hover:bg-[#e2e9dd] text-[#365a43] border border-[#c9d2c2] text-xs font-medium transition cursor-pointer flex items-center gap-2"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Generate with AI</span>
          </button>
          <button
            type="button"
            onClick={onCreateWorkflow}
            className="px-3 sm:px-4 py-2 rounded-[7px] bg-[#365a43] hover:bg-[#2b4935] text-white text-xs font-medium shadow-[0_1px_3px_rgba(54,90,67,0.2)] transition cursor-pointer flex items-center gap-2"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Workflow</span>
          </button>
        </div>
      </header>

      {/* Filter and Search Bar */}
      <div className="p-8 pb-4 max-w-6xl w-full">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Search */}
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-[#747f70] absolute left-3 top-3" />
            <input 
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search workflows..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#fdfffc] border border-[#e3e7df] text-xs text-[#252e29] placeholder-[#9ea89b] focus:outline-none focus:border-[#365a43] transition"
            />
          </div>

          {/* Status Filters */}
          <div className="flex items-center gap-1.5 self-start sm:self-auto">
            {['all', 'active', 'draft', 'paused'].map((status) => (
              <button
                key={status}
                onClick={() => setFilter(status)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition cursor-pointer ${
                  filter === status
                    ? 'bg-[#eef2ea] text-[#365a43] font-semibold border border-[#c9d2c2]'
                    : 'text-[#747f70] hover:text-[#252e29] hover:bg-[#eaece5]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Workflows List Table */}
      <div className="px-8 pb-8 max-w-6xl w-full space-y-3">
        {createError && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-[#e3d5d2] bg-[#f8eeec] px-4 py-3 text-xs text-[#a8423f]">
            <span>Could not create workflow: {createError}</span>
            {onDismissCreateError && (
              <button
                type="button"
                onClick={onDismissCreateError}
                aria-label="Dismiss creation error"
                className="rounded p-0.5 text-[#a8423f] hover:bg-[#f1cbc9]/50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
        {demoMode && (
          <div className="rounded-lg border border-[#d8e0d0] bg-[#eef2ea] px-4 py-2.5 text-xs text-[#365a43]">
            Shared demo workspace: workflow archiving is disabled to preserve public examples.
          </div>
        )}
        <div className="rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] overflow-hidden">
          <div className="divide-y divide-[#e3e7df]">
            {loading ? (
              <div className="p-5 text-xs text-[#747f70]">Loading workflows...</div>
            ) : error ? (
              <div className="p-5 text-xs text-[#a8423f]" role="alert">{error}</div>
            ) : filtered.length === 0 ? (
              <div className="p-5 text-xs text-[#747f70]">No workflows found.</div>
            ) : filtered.map((wf) => {
              const hasRun = Boolean(wf.lastRunState)
              const successfulRun = wf.lastRunState === 'succeeded' || wf.lastRunState === 'success'
              const runStatusLabel = successfulRun ? 'succeeded' : wf.lastRunState

              return (
              <div 
                key={wf.id}
                onClick={() => onOpenStudio(wf)}
                className="p-5 hover:bg-[#f7f8f5] transition flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2.5 mb-1">
                    <span className="text-sm font-semibold text-[#252e29] truncate">
                      {wf.name}
                    </span>
                    <span className={`text-[10px] font-medium px-2 py-0.2 rounded-full border ${
                      wf.status === 'Active' 
                        ? 'bg-[#eef2ea] text-[#365a43] border-[#c9d2c2]' 
                        : 'bg-[#f7f8f5] text-[#747f70] border-[#e3e7df]'
                    }`}>
                      {wf.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#576558] mb-2 leading-relaxed">
                    {wf.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#747f70] font-mono">
                    <span className="flex items-center gap-1 text-[#576558]">
                      <Radio className="w-3 h-3 text-[#365a43]" />
                      {wf.trigger}
                    </span>
                    <span>•</span>
                    <span>{wf.steps} steps</span>
                    <span>•</span>
                    <span>{wf.executions} total runs</span>
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-6 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[#e3e7df]">
                  <div className="text-left md:text-right text-xs">
                    <span className={`font-mono flex items-center gap-1 ${
                      !hasRun ? 'text-[#747f70]' : successfulRun ? 'text-[#365a43]' : 'text-[#a8423f]'
                    }`}>
                      {hasRun && (successfulRun
                        ? <CheckCircle2 className="w-3.5 h-3.5" />
                        : <XCircle className="w-3.5 h-3.5" />)}
                      {hasRun ? runStatusLabel : 'No runs yet'}
                    </span>
                    <span className="text-[10px] text-[#747f70] font-mono">{formatLastRun(wf.lastRun)}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(event) => openRenameDialog(event, wf)}
                      className="inline-flex items-center gap-1.5 rounded-[7px] border border-[#d8e0d0] bg-[#fdfffc] px-2.5 py-1.5 text-xs font-medium text-[#576558] transition hover:bg-[#eef2ea] hover:text-[#252e29] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#365a43]"
                      aria-label={`Rename ${wf.name}`}
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Rename</span>
                    </button>
                    <button
                      type="button"
                      disabled={demoMode}
                      title={demoMode ? 'Archiving is disabled in the shared demo workspace.' : undefined}
                      onClick={(event) => {
                        event.stopPropagation()
                        if (demoMode) return
                        setWorkflowToArchive(wf)
                        setArchiveError('')
                      }}
                      className="inline-flex items-center gap-1.5 rounded-[7px] border border-[#e3d5d2] bg-[#fdfffc] px-2.5 py-1.5 text-xs font-medium text-[#8c514b] transition hover:bg-[#f8eeec] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#a8423f] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#fdfffc]"
                      aria-label={demoMode ? `Archive disabled in demo mode for ${wf.name}` : `Archive ${wf.name}`}
                    >
                      <Archive className="h-3 w-3" />
                      <span>Archive</span>
                    </button>
                    <button 
                      onClick={(e) => handleRunWorkflow(e, wf)}
                      disabled={runningIds.has(wf.id)}
                      className={`px-3 py-1.5 rounded-[7px] text-[#252e29] border border-[#d8e0d0] text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                        runningIds.has(wf.id)
                          ? 'bg-[#eef2f9] text-[#2563eb] border-[#c2d4f2] opacity-80 cursor-not-allowed'
                          : 'bg-[#f1f4ee] hover:bg-[#365a43] hover:text-white'
                      }`}
                    >
                      {runningIds.has(wf.id) ? (
                        <Loader2 className="w-3 h-3 animate-spin text-[#2563eb]" />
                      ) : (
                        <Play className="w-3 h-3 fill-current" />
                      )}
                      <span>{runningIds.has(wf.id) ? 'Running...' : 'Run'}</span>
                    </button>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenStudio(wf)
                      }}
                      className="p-1.5 rounded hover:bg-[#eaece5] text-[#747f70] hover:text-[#252e29] transition"
                      title="Open in Studio"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
              )
            })}
          </div>
        </div>
      </div>
      {workflowToRename && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#252e29]/40 p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeRenameDialog()
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="rename-workflow-title"
            onSubmit={handleRenameWorkflow}
            className="w-full max-w-md rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-5 shadow-[0_8px_32px_rgba(30,46,26,0.2)]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="rename-workflow-title" className="text-sm font-semibold text-[#252e29]">
                  Rename workflow
                </h2>
                <p className="mt-1 text-xs text-[#576558]">
                  Choose a clear name for this workflow.
                </p>
              </div>
              <button
                type="button"
                onClick={closeRenameDialog}
                disabled={renaming}
                aria-label="Close rename dialog"
                className="rounded p-1 text-[#747f70] transition hover:bg-[#eaece5] hover:text-[#252e29] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#365a43] disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label htmlFor="rename-workflow-name" className="mt-4 block text-xs font-medium text-[#576558]">
              Workflow name
            </label>
            <input
              autoFocus
              id="rename-workflow-name"
              type="text"
              value={renameDraft}
              maxLength={120}
              disabled={renaming}
              onChange={(event) => {
                setRenameDraft(event.target.value)
                if (renameError) setRenameError('')
              }}
              aria-invalid={Boolean(renameError)}
              aria-describedby={renameError ? 'rename-workflow-error' : undefined}
              className="mt-2 w-full rounded-lg border border-[#d8e0d0] bg-white px-3 py-2 text-sm text-[#252e29] focus:border-[#365a43] focus:outline-none disabled:bg-[#f7f8f5]"
            />
            {renameError && (
              <p id="rename-workflow-error" role="alert" className="mt-2 text-xs text-[#a8423f]">
                {renameError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeRenameDialog}
                disabled={renaming}
                className="rounded-[7px] border border-[#e3e7df] bg-[#fdfffc] px-3 py-2 text-xs font-medium text-[#576558] transition hover:bg-[#f1f4ee] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={renaming}
                className="inline-flex items-center gap-2 rounded-[7px] bg-[#365a43] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#2b4935] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {renaming && <Loader2 className="h-3 w-3 animate-spin" />}
                {renaming ? 'Saving...' : 'Save name'}
              </button>
            </div>
          </form>
        </div>
      )}
      {workflowToArchive && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#252e29]/40 p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeArchiveDialog()
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="archive-workflow-title"
            aria-describedby="archive-workflow-description"
            className="w-full max-w-md rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-5 shadow-[0_8px_32px_rgba(30,46,26,0.2)]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="archive-workflow-title" className="text-sm font-semibold text-[#252e29]">
                  Archive workflow?
                </h2>
                <p id="archive-workflow-description" className="mt-1 text-xs leading-5 text-[#576558]">
                  <span className="font-semibold text-[#252e29]">{workflowToArchive.name}</span> will
                  be removed from the workflow list and can no longer be edited or run. Existing
                  execution history will remain available.
                </p>
              </div>
              <button
                type="button"
                onClick={closeArchiveDialog}
                disabled={archiving}
                aria-label="Close archive dialog"
                className="rounded p-1 text-[#747f70] transition hover:bg-[#eaece5] hover:text-[#252e29] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#365a43] disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {archiveError && (
              <p role="alert" className="mt-3 text-xs text-[#a8423f]">
                {archiveError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeArchiveDialog}
                disabled={archiving}
                className="rounded-[7px] border border-[#e3e7df] bg-[#fdfffc] px-3 py-2 text-xs font-medium text-[#576558] transition hover:bg-[#f1f4ee] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleArchiveWorkflow}
                disabled={archiving}
                className="inline-flex items-center gap-2 rounded-[7px] bg-[#a8423f] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#8e3734] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {archiving && <Loader2 className="h-3 w-3 animate-spin" />}
                {archiving ? 'Archiving...' : 'Archive workflow'}
              </button>
            </div>
          </section>
        </div>
      )}
      {generateDialogOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#252e29]/40 p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !generating) {
              setGenerateDialogOpen(false)
              setGenerationError('')
            }
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="generate-workflow-title"
            onSubmit={handleGenerateWorkflow}
            className="w-full max-w-xl rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-5 shadow-[0_8px_32px_rgba(30,46,26,0.2)]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="generate-workflow-title" className="text-sm font-semibold text-[#252e29]">
                  Generate a workflow with AI
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#576558]">
                  Describe the trigger, any decision rules, and the mock actions you want. The generated graph opens in Studio for review and is not saved or run automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (generating) return
                  setGenerateDialogOpen(false)
                  setGenerationError('')
                }}
                disabled={generating}
                aria-label="Close workflow generation"
                className="rounded p-1 text-[#747f70] transition hover:bg-[#eaece5] hover:text-[#252e29] disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label htmlFor="generate-workflow-description" className="mt-4 block text-xs font-medium text-[#576558]">
              Workflow description
            </label>
            <textarea
              autoFocus
              id="generate-workflow-description"
              value={generationPrompt}
              onChange={(event) => {
                setGenerationPrompt(event.target.value)
                if (generationError) setGenerationError('')
              }}
              maxLength={2000}
              rows={5}
              disabled={generating}
              placeholder="When a deployment fails on production, check whether it's urgent and notify the on-call channel."
              aria-invalid={Boolean(generationError)}
              aria-describedby={generationError ? 'generate-workflow-error' : undefined}
              className="mt-2 w-full resize-y rounded-lg border border-[#d8e0d0] bg-white p-3 text-xs leading-relaxed text-[#252e29] placeholder-[#9ea89b] focus:border-[#365a43] focus:outline-none disabled:bg-[#f7f8f5]"
            />
            {generationError && (
              <p id="generate-workflow-error" role="alert" className="mt-2 text-xs leading-relaxed text-[#a8423f]">
                {generationError}
              </p>
            )}
            {generating && (
              <p role="status" className="mt-2 flex items-center gap-2 text-xs text-[#576558]">
                <Loader2 className="h-3 w-3 animate-spin" />
                Generating and validating the workflow graph...
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setGenerateDialogOpen(false)
                  setGenerationError('')
                }}
                disabled={generating}
                className="rounded-[7px] border border-[#e3e7df] bg-[#fdfffc] px-3 py-2 text-xs font-medium text-[#576558] transition hover:bg-[#f1f4ee] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-2 rounded-[7px] bg-[#365a43] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#2b4935] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {generating && <Loader2 className="h-3 w-3 animate-spin" />}
                {generating ? 'Generating...' : 'Generate workflow'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
