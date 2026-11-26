import React from 'react'
import { Box, Sparkles, ArrowRight, GitFork, ShieldAlert, CheckCircle2 } from 'lucide-react'

export default function TemplatesPage({ onSelectTemplate }) {
  const templates = [
    {
      id: 'tmpl-1',
      title: 'Production Deployment Guardian',
      category: 'DevOps & Reliability',
      description: 'Listens for GitHub deployment webhook failures, evaluates prod environment, pings Slack channel and files high-priority Linear issue.',
      integrations: ['GitHub', 'Slack', 'Linear'],
      steps: 4,
      complexity: 'Beginner',
    },
    {
      id: 'tmpl-2',
      title: 'Automated PR Reviewer & Lint Gate',
      category: 'Code Quality',
      description: 'Triggered upon pull request creation. Executes ESLint, security headers check, and publishes summary review comments back to PR.',
      integrations: ['GitHub', 'ESLint', 'Slack'],
      steps: 6,
      complexity: 'Intermediate',
    },
    {
      id: 'tmpl-3',
      title: 'Automated Release Notes Generator',
      category: 'Release Engineering',
      description: 'Gathers all merged PR titles since previous semver tag, generates changelog markdown, and announces to company Slack.',
      integrations: ['GitHub', 'Slack'],
      steps: 4,
      complexity: 'Beginner',
    },
    {
      id: 'tmpl-4',
      title: 'Security Vulnerability Alert Triager',
      category: 'Security',
      description: 'Catches CVE / Dependabot security alerts, filters by critical severity, creates P1 security ticket and pages on-call engineer.',
      integrations: ['GitHub', 'PagerDuty', 'Jira'],
      steps: 5,
      complexity: 'Intermediate',
    },
  ]

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
      {/* Header */}
      <header className="h-20 px-8 bg-[#fdfffc] border-b border-[#e3e7df] flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
            Workflow Templates
          </h1>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Pre-configured developer automation recipes ready to clone and run
          </p>
        </div>
      </header>

      {/* Grid */}
      <div className="p-8 max-w-6xl w-full">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {templates.map((t) => (
            <div 
              key={t.id}
              className="p-6 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono text-[#365a43] bg-[#eef2ea] px-2 py-0.5 rounded font-medium border border-[#c9d2c2]">
                    {t.category}
                  </span>
                  <span className="text-xs text-[#747f70] font-mono">{t.steps} steps</span>
                </div>

                <h3 className="text-base font-semibold text-[#252e29] mb-1.5">
                  {t.title}
                </h3>
                <p className="text-xs text-[#576558] leading-relaxed mb-4">
                  {t.description}
                </p>

                <div className="flex items-center gap-2 text-xs font-mono text-[#747f70]">
                  <span className="text-[11px] uppercase tracking-wider text-[#9ea89b]">Integrations:</span>
                  {t.integrations.map((item, idx) => (
                    <span key={idx} className="bg-[#f1f4ee] px-2 py-0.5 rounded text-[#252e29] font-sans text-[11px] border border-[#e3e7df]">
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-4 mt-5 border-t border-[#e3e7df] flex items-center justify-between">
                <span className="text-xs font-mono text-[#747f70]">{t.complexity}</span>
                <button
                  onClick={() => onSelectTemplate(t)}
                  className="px-3.5 py-1.5 rounded-[7px] bg-[#365a43] hover:bg-[#2b4935] text-white text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
                >
                  <span>Use Template</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
