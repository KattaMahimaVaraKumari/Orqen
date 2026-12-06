import React, { useState } from 'react'
import { ArrowRight, Loader2 } from 'lucide-react'

export default function TemplatesPage({ onSelectTemplate }) {
  const [creatingTemplateId, setCreatingTemplateId] = useState(null)
  const [creationError, setCreationError] = useState('')
  const templates = [
    {
      id: 'tmpl-1',
      title: 'Production Deployment Guardian (Mock)',
      category: 'DevOps & Reliability',
      description: 'Accepts a deployment JSON payload, checks for a production failure, then runs the mock Slack and Linear actions.',
      integrations: ['Mock Slack', 'Mock Linear'],
      trigger: 'Manual JSON input',
      complexity: 'Conditional',
      graph: {
        nodes: [
          { id: 'step-1', type: 'trigger', label: 'Deployment input', position: { x: 36, y: 190 }, config: { event: 'Manual JSON input', detail: 'deployment.environment, state, and service' } },
          { id: 'step-2', type: 'condition', label: 'Production failure?', position: { x: 360, y: 190 }, config: { field: 'deployment.state', operator: 'equals', value: 'failure' } },
          { id: 'step-3', type: 'action', label: 'Notify #engineering', position: { x: 700, y: 110 }, config: { handler: 'mock.slack.notify', channel: '#engineering', detail: 'Mock deployment failure notification' } },
          { id: 'step-4', type: 'action', label: 'Create Linear incident', position: { x: 700, y: 290 }, config: { handler: 'mock.linear.createIssue', title: 'Production Deploy Failed', detail: 'Mock production incident issue' } },
        ],
        edges: [
          { id: 'edge-1-2', source: 'step-1', target: 'step-2' },
          { id: 'edge-2-3-match', source: 'step-2', target: 'step-3', sourceHandle: 'match', label: 'match' },
          { id: 'edge-2-4-match', source: 'step-2', target: 'step-4', sourceHandle: 'match', label: 'match' },
        ],
      },
    },
    {
      id: 'tmpl-2',
      title: 'Pull Request Review Notifier (Mock)',
      category: 'Code Quality',
      description: 'Accepts a pull request JSON payload, checks for an opened action, and sends a mock review-ready notification to Slack.',
      integrations: ['Mock Slack'],
      trigger: 'Manual JSON input',
      complexity: 'Conditional',
      graph: {
        nodes: [
          { id: 'step-1', type: 'trigger', label: 'Pull request input', position: { x: 36, y: 190 }, config: { event: 'Manual JSON input', detail: 'pull_request.action and pull_request.title' } },
          { id: 'step-2', type: 'condition', label: 'Pull request opened?', position: { x: 360, y: 190 }, config: { field: 'pull_request.action', operator: 'equals', value: 'opened' } },
          { id: 'step-3', type: 'action', label: 'Notify #engineering', position: { x: 700, y: 190 }, config: { handler: 'mock.slack.notify', channel: '#engineering', detail: 'Mock pull request review-ready notification' } },
        ],
        edges: [
          { id: 'edge-1-2', source: 'step-1', target: 'step-2' },
          { id: 'edge-2-3-match', source: 'step-2', target: 'step-3', sourceHandle: 'match', label: 'match' },
        ],
      },
    },
    {
      id: 'tmpl-3',
      title: 'Release Announcement (Mock)',
      category: 'Release Engineering',
      description: 'Accepts release notes in a JSON payload and sends them through the mock Slack notification action.',
      integrations: ['Mock Slack'],
      trigger: 'Manual JSON input',
      complexity: 'Basic',
      graph: {
        nodes: [
          { id: 'step-1', type: 'trigger', label: 'Release notes input', position: { x: 36, y: 190 }, config: { event: 'Manual JSON input', detail: 'release.version and release.notes' } },
          { id: 'step-2', type: 'action', label: 'Announce release', position: { x: 360, y: 190 }, config: { handler: 'mock.slack.notify', channel: '#engineering', detail: 'Mock release announcement' } },
        ],
        edges: [
          { id: 'edge-1-2', source: 'step-1', target: 'step-2' },
        ],
      },
    },
    {
      id: 'tmpl-4',
      title: 'Critical Security Alert Triage (Mock)',
      category: 'Security',
      description: 'Accepts a dependency alert JSON payload, checks for critical severity, then runs mock Slack and Linear actions.',
      integrations: ['Mock Slack', 'Mock Linear'],
      trigger: 'Manual JSON input',
      complexity: 'Conditional',
      graph: {
        nodes: [
          { id: 'step-1', type: 'trigger', label: 'Dependency alert input', position: { x: 36, y: 190 }, config: { event: 'Manual JSON input', detail: 'alert.severity and alert.package' } },
          { id: 'step-2', type: 'condition', label: 'Critical severity?', position: { x: 360, y: 190 }, config: { field: 'alert.severity', operator: 'equals', value: 'critical' } },
          { id: 'step-3', type: 'action', label: 'Notify security channel', position: { x: 700, y: 110 }, config: { handler: 'mock.slack.notify', channel: '#engineering', detail: 'Mock critical dependency alert notification' } },
          { id: 'step-4', type: 'action', label: 'Create security issue', position: { x: 700, y: 290 }, config: { handler: 'mock.linear.createIssue', title: 'Critical Dependency Alert', detail: 'Mock critical dependency issue' } },
        ],
        edges: [
          { id: 'edge-1-2', source: 'step-1', target: 'step-2' },
          { id: 'edge-2-3-match', source: 'step-2', target: 'step-3', sourceHandle: 'match', label: 'match' },
          { id: 'edge-2-4-match', source: 'step-2', target: 'step-4', sourceHandle: 'match', label: 'match' },
        ],
      },
    },
  ]

  const handleUseTemplate = async (template) => {
    if (creatingTemplateId) return
    setCreatingTemplateId(template.id)
    setCreationError('')
    try {
      await onSelectTemplate(template)
    } catch (error) {
      setCreationError(error.message || `Could not create "${template.title}".`)
    } finally {
      setCreatingTemplateId(null)
    }
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
      {/* Header */}
      <header className="min-h-20 px-4 py-4 sm:px-8 bg-[#fdfffc] border-b border-[#e3e7df] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
            Workflow Templates
          </h1>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Ready-to-edit starter graphs using Orqen's deterministic mock actions
          </p>
        </div>
      </header>

      {/* Grid */}
      <div className="p-4 sm:p-8 max-w-6xl w-full">
        {creationError && (
          <p role="alert" className="mb-4 rounded-lg border border-[#e3d5d2] bg-[#f8eeec] px-4 py-3 text-xs text-[#a8423f]">
            {creationError}
          </p>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {templates.map((t) => (
            <div 
              key={t.id}
              className="min-w-0 p-4 sm:p-6 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] flex flex-col justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-mono text-[#365a43] bg-[#eef2ea] px-2 py-0.5 rounded font-medium border border-[#c9d2c2]">
                    {t.category}
                  </span>
                  <span className="text-xs text-[#747f70] font-mono">{t.graph.nodes.length} steps</span>
                </div>

                <h3 className="text-base font-semibold text-[#252e29] mb-1.5">
                  {t.title}
                </h3>
                <p className="text-xs text-[#576558] leading-relaxed mb-4">
                  {t.description}
                </p>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs font-mono text-[#747f70]">
                  <span className="text-[11px] uppercase tracking-wider text-[#9ea89b]">Mock actions:</span>
                  {t.integrations.map((item, idx) => (
                    <span key={idx} className="bg-[#f1f4ee] px-2 py-0.5 rounded text-[#252e29] font-sans text-[11px] border border-[#e3e7df]">
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-4 mt-5 border-t border-[#e3e7df] flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-mono text-[#747f70]">{t.complexity}</span>
                <button
                  onClick={() => handleUseTemplate(t)}
                  disabled={Boolean(creatingTemplateId)}
                  className="px-3.5 py-1.5 rounded-[7px] bg-[#365a43] hover:bg-[#2b4935] text-white text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
                >
                  {creatingTemplateId === t.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5" />
                  )}
                  <span>{creatingTemplateId === t.id ? 'Creating...' : 'Use Template'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
