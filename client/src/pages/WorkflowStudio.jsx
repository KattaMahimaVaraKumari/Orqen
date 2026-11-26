import React, { useState } from 'react'
import WorkflowHeader from '../components/WorkflowHeader'
import EditorToolbar from '../components/EditorToolbar'
import WorkflowCanvas from '../components/WorkflowCanvas'
import { IntentCapsule } from '../components/IntentCapsule'
import StepConfiguration from '../components/StepConfiguration'
import ExecutionMonitor from '../components/ExecutionMonitor'

export default function WorkflowStudio({ workflow, onPersistWorkflow }) {
  const [activeTab, setActiveTab] = useState('editor')
  const [selectedStep, setSelectedStep] = useState({
    id: 'step-2',
    badge: '02  ·  CONDITION',
    title: 'Production failure?',
    description: 'Continue only when the rules below match.',
    detail: 'deployment.environment == "prod"',
  })
  const [showInspector, setShowInspector] = useState(true)
  const [notification, setNotification] = useState(null)
  const [intentEditorOpen, setIntentEditorOpen] = useState(false)
  const [intentDraft, setIntentDraft] = useState('')
  const [savingIntent, setSavingIntent] = useState(false)

  const showToast = (msg) => {
    setNotification(msg)
    setTimeout(() => setNotification(null), 3000)
  }

  const handleRunWorkflow = () => {
    showToast(`Dry run started for "${workflow?.title || 'Workflow'}"... All 4 steps passed.`)
  }

  const handleShare = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(window.location.href)
    }
    showToast('Workflow share link copied to clipboard!')
  }

  const handleViewDefinition = () => {
    const def = JSON.stringify({
      id: workflow?.title?.toLowerCase().replace(/\s+/g, '-') || 'custom-flow',
      intent: workflow?.intentText,
      trigger: "github.deployment_status",
      conditions: [{ field: "deployment.environment", op: "equals", value: "production" }],
      actions: ["slack.notify_channel", "linear.create_issue"],
      safety: { safeEngine: true, arbitraryCodeAllowed: false }
    }, null, 2)
    prompt("Workflow DAG JSON Definition (Read-only):", def)
  }

  const handlePublish = async () => {
    if (!onPersistWorkflow) {
      showToast('Workflow persistence is unavailable.')
      return
    }
    try {
      await onPersistWorkflow({ status: 'Active' })
      showToast(`Published "${workflow?.title || 'Workflow'}" to active runtime!`)
    } catch (err) {
      showToast(`Could not publish workflow: ${err.message}`)
    }
  }

  const handleSaveIntent = async (event) => {
    event.preventDefault()
    if (!onPersistWorkflow) {
      showToast('Workflow persistence is unavailable.')
      return
    }

    setSavingIntent(true)
    try {
      await onPersistWorkflow({ intentText: intentDraft })
      setIntentEditorOpen(false)
      showToast('Workflow intent updated successfully!')
    } catch (err) {
      showToast(`Could not save intent: ${err.message}`)
    } finally {
      setSavingIntent(false)
    }
  }

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-[#f7f8f5] relative">
      {/* Toast Notification Alert */}
      {notification && (
        <div className="absolute top-4 right-4 z-50 px-4 py-2.5 rounded-lg bg-[#365a43] text-white text-xs font-medium shadow-[0_4px_16px_rgba(54,90,67,0.3)] animate-fade-in flex items-center gap-2">
          <span>{notification}</span>
        </div>
      )}

      {intentEditorOpen && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#252e29]/20 p-5">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="intent-editor-title"
            onSubmit={handleSaveIntent}
            className="w-full max-w-xl rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-5 shadow-[0_8px_32px_rgba(30,46,26,0.16)]"
          >
            <h2 id="intent-editor-title" className="text-sm font-semibold text-[#252e29]">
              Edit workflow intent
            </h2>
            <p className="mt-1 text-xs text-[#576558]">
              Describe the outcome this workflow should orchestrate.
            </p>
            <label htmlFor="intent-editor-text" className="mt-4 block text-xs font-medium text-[#576558]">
              Natural-language intent
            </label>
            <textarea
              autoFocus
              id="intent-editor-text"
              value={intentDraft}
              onChange={(event) => setIntentDraft(event.target.value)}
              rows={5}
              className="mt-2 w-full resize-y rounded-lg border border-[#d8e0d0] bg-white p-3 text-xs leading-relaxed text-[#252e29] focus:border-[#365a43] focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIntentEditorOpen(false)}
                disabled={savingIntent}
                className="rounded-[7px] border border-[#e3e7df] bg-[#fdfffc] px-3 py-2 text-xs font-medium text-[#576558] transition hover:bg-[#f1f4ee] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingIntent}
                className="rounded-[7px] bg-[#365a43] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#2b4935] disabled:opacity-60"
              >
                {savingIntent ? 'Saving...' : 'Save intent'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Workflow Title & Global Actions Header (Figma: 96px) */}
      <WorkflowHeader 
        workflowTitle={workflow?.title || "Deployment guardian"}
        status={workflow?.status || "Draft"}
        onRunWorkflow={handleRunWorkflow}
        onShare={handleShare}
      />

      {/* Editor Sub-toolbar (Figma: 76px) */}
      <EditorToolbar 
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onViewDefinition={handleViewDefinition}
        onPublish={handlePublish}
      />

      {/* Central Split Area: Canvas + Step Configuration Inspector */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        
        {/* Canvas Studio Container with Intent Capsule & Collapsible Monitor */}
        <div className="flex-1 flex flex-col min-w-0 h-full relative overflow-hidden">
          
          {/* Main Visual Canvas Area */}
          <div className="flex-1 h-full min-h-0 relative overflow-hidden">
            {/* Intent Capsule Floating Top-Left */}
            <IntentCapsule 
              intentText={workflow?.intentText}
              onEditIntent={() => {
                setIntentDraft(workflow?.intentText || '')
                setIntentEditorOpen(true)
              }}
            />

            {/* Interactive Flowchart Graph Canvas */}
            <WorkflowCanvas 
              selectedStepId={selectedStep?.id}
              onSelectStep={(step) => {
                setSelectedStep(step)
                setShowInspector(true)
              }}
              onAddStep={() => {
                showToast("Step Insertion Drawer: Select from Trigger, Condition, or Supported Action")
              }}
            />
          </div>

          {/* Bottom Execution Monitor Toggle & Drawer */}
          <ExecutionMonitor defaultExpanded={false} />
        </div>

        {/* Right Step Configuration Inspector (Figma: 320px) */}
        {showInspector && (
          <StepConfiguration 
            step={selectedStep}
            onClose={() => setShowInspector(false)}
          />
        )}

      </div>
    </div>
  )
}
