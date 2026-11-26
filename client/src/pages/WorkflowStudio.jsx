import React, { useState } from 'react'
import WorkflowHeader from '../components/WorkflowHeader'
import EditorToolbar from '../components/EditorToolbar'
import WorkflowCanvas from '../components/WorkflowCanvas'
import { IntentCapsule } from '../components/IntentCapsule'
import StepConfiguration from '../components/StepConfiguration'
import ExecutionMonitor from '../components/ExecutionMonitor'

export default function WorkflowStudio({ workflow, onUpdateWorkflow }) {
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

  const handlePublish = () => {
    onUpdateWorkflow?.(prev => ({ ...prev, status: 'Active' }))
    showToast(`Published "${workflow?.title || 'Workflow'}" to active runtime!`)
  }

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-[#f7f8f5] relative">
      {/* Toast Notification Alert */}
      {notification && (
        <div className="absolute top-4 right-4 z-50 px-4 py-2.5 rounded-lg bg-[#365a43] text-white text-xs font-medium shadow-[0_4px_16px_rgba(54,90,67,0.3)] animate-fade-in flex items-center gap-2">
          <span>{notification}</span>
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
                const updated = prompt("Edit natural-language workflow intent:", workflow?.intentText || "")
                if (updated && onUpdateWorkflow) {
                  onUpdateWorkflow(prev => ({ ...prev, intentText: updated }))
                  showToast("Workflow intent updated successfully!")
                }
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
