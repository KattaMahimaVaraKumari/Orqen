import React, { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import {
  getDynamicWorkflowReferences,
  validateNodeReferences,
} from '../services/workflowReferences'

const FIELD_PATH_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/
const BLOCKED_FIELD_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor'])

function validateConfiguration(step, config, graph = null) {
  if (step.type === 'condition') {
    if (typeof config.field !== 'string' || !config.field.trim()) {
      return 'Field path is required.'
    }
    if (config.field.length > 200) {
      return 'Field path must be 200 characters or fewer.'
    }
    const segments = config.field.split('.')
    if (!FIELD_PATH_PATTERN.test(config.field) || segments.some((segment) => BLOCKED_FIELD_SEGMENTS.has(segment))) {
      return 'Use a safe dotted field path, such as deployment.state.'
    }
    if (!['equals', 'notEquals'].includes(config.operator)) {
      return 'Choose equals or notEquals.'
    }

    const originalType = typeof step.config.value
    if (typeof config.value !== originalType
      || (originalType === 'number' && !Number.isFinite(config.value))) {
      return `Comparison value must remain a ${originalType}.`
    }
    return ''
  }

  if (step.type === 'action' && step.config.handler === 'mock.slack.notify') {
    if (typeof config.channel !== 'string' || !config.channel.trim()) {
      return 'Channel is required.'
    }
    if (config.channel.length > 100) {
      return 'Channel must be 100 characters or fewer.'
    }
    if (config.detail !== undefined
      && (typeof config.detail !== 'string' || config.detail.length > 500)) {
      return 'Message must be 500 characters or fewer.'
    }
    return validateNodeReferences(graph, {
      ...step,
      config: { ...step.config, ...config },
    })
  }

  if (step.type === 'action' && step.config.handler === 'mock.linear.createIssue') {
    if (typeof config.title !== 'string' || !config.title.trim()) {
      return 'Issue title is required.'
    }
    if (config.title.length > 200) {
      return 'Issue title must be 200 characters or fewer.'
    }
    if (config.detail !== undefined
      && (typeof config.detail !== 'string' || config.detail.length > 500)) {
      return 'Description must be 500 characters or fewer.'
    }
    return validateNodeReferences(graph, {
      ...step,
      config: { ...step.config, ...config },
    })
  }

  return ''
}

const inputClassName = 'w-full rounded-lg border border-[#e3e7df] bg-[#fdfffc] px-3 py-2 text-xs text-[#252e29] transition placeholder:text-[#9ea89b] focus:border-[#648453] focus:outline-none'
const labelClassName = 'mb-1.5 block text-[11px] font-medium text-[#576558]'

export default function StepConfiguration({
  step,
  graph = null,
  latestRun = null,
  latestRunLoading = false,
  latestRunError = '',
  autoSaveEnabled = true,
  onClose,
  onConfigChange,
  onValidationChange,
}) {
  const [activeTab, setActiveTab] = useState('configuration')
  const [draftConfig, setDraftConfig] = useState(step?.config || {})
  const [validationError, setValidationError] = useState('')
  const [activeField, setActiveField] = useState(null)
  const [insertionNotice, setInsertionNotice] = useState('')

  useEffect(() => {
    setDraftConfig(step?.config || {})
    setValidationError('')
    setInsertionNotice('')
    if (step?.id) onValidationChange?.(step.id, '')
  }, [step?.id, step?.config])

  if (!step) {
    return (
      <aside className="absolute inset-x-0 bottom-0 z-30 h-[70%] w-full border-t border-[#e3e7df] bg-[#fdfffc] p-6 text-center text-xs text-[#747f70] shadow-[0_-8px_24px_rgba(30,46,26,0.12)] md:inset-y-0 md:right-0 md:left-auto md:h-full md:w-[320px] md:border-l md:border-t-0 md:shadow-[-8px_0_24px_rgba(30,46,26,0.12)] lg:static lg:shrink-0 lg:shadow-none">
        Select a step to configure its parameters.
      </aside>
    )
  }

  const updateConfig = (field, value) => {
    const nextConfig = { ...draftConfig, [field]: value }
    setDraftConfig(nextConfig)

    const error = validateConfiguration(step, nextConfig, graph)
    setValidationError(error)
    onValidationChange?.(step.id, error)
    if (error) return

    const persistedConfig = { ...nextConfig }
    if (step.type === 'action'
      && typeof persistedConfig.detail === 'string'
      && !persistedConfig.detail.trim()) {
      delete persistedConfig.detail
    }
    onConfigChange?.(step.id, persistedConfig)
  }

  const insertPlaceholder = (placeholder) => {
    // Determine the target field: prefer the last-focused field, or default to detail (or title/channel)
    let target = activeField
    if (!target || !['detail', 'title', 'channel'].includes(target)) {
      if (isSlackAction) target = 'detail'
      else if (isLinearAction) target = 'detail'
    }
    if (!target) return

    const currentValue = draftConfig[target] ?? ''
    const spacer = currentValue && !currentValue.endsWith(' ') ? ' ' : ''
    const nextValue = `${currentValue}${spacer}${placeholder}`

    // Max length bounds per field
    const maxLength = target === 'detail' ? 500 : target === 'title' ? 200 : 100
    if (nextValue.length > maxLength) {
      setInsertionNotice(`Cannot insert: exceeds ${maxLength} character limit.`)
      setTimeout(() => setInsertionNotice(''), 2500)
      return
    }

    updateConfig(target, nextValue)
    setInsertionNotice(`Inserted into ${target === 'detail' ? (isSlackAction ? 'message' : 'description') : target}!`)
    setTimeout(() => setInsertionNotice(''), 2000)
  }

  const isCondition = step.type === 'condition'
  const isSlackAction = step.type === 'action' && step.config.handler === 'mock.slack.notify'
  const isLinearAction = step.type === 'action' && step.config.handler === 'mock.linear.createIssue'
  const isAction = isSlackAction || isLinearAction
  const isSupported = isCondition || isAction
  const valueType = typeof step.config.value

  const { triggerInputs, stepOutputs } = getDynamicWorkflowReferences(graph, step.id, latestRun)

  const stepRunNode = latestRun?.nodes?.find((n) => n.nodeId === step.id)
  const stepOutput = stepRunNode?.output
  const stepStatus = stepRunNode?.status
  const stepError = stepRunNode?.error

  return (
    <aside className="absolute inset-x-0 bottom-0 z-30 flex h-[70%] w-full flex-col justify-between overflow-y-auto overflow-x-hidden border-t border-[#e3e7df] bg-[#fdfffc] shadow-[0_-8px_24px_rgba(30,46,26,0.12)] select-none md:inset-y-0 md:right-0 md:left-auto md:h-full md:w-[320px] md:border-l md:border-t-0 md:shadow-[-8px_0_24px_rgba(30,46,26,0.12)] lg:static lg:shrink-0 lg:shadow-none">
      <div>
        <div className="p-5 pb-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-semibold tracking-wider text-[#747f70] uppercase">
              {step.badge || 'STEP DETAILS'}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close configuration"
              className="text-[#747f70] hover:text-[#252e29] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <h2 className="text-base font-semibold text-[#252e29] tracking-tight">
            {step.title}
          </h2>
          <p className="text-xs text-[#576558] mt-1 leading-relaxed">
            {isCondition
              ? 'Configure the rule used to choose the next workflow path.'
              : isSlackAction || isLinearAction
                ? 'Configure this local mock action.'
                : 'Trigger configuration is read-only in this stage.'}
          </p>
        </div>

        <div className="px-5 border-b border-[#e3e7df] flex items-center gap-6">
          {['configuration', 'output'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`pb-2.5 text-xs font-medium capitalize cursor-pointer relative ${
                activeTab === tab ? 'text-[#252e29] font-semibold' : 'text-[#747f70]'
              }`}
            >
              <span>{tab}</span>
              {activeTab === tab && (
                <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#365a43]" />
              )}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4">
          {activeTab === 'output' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-[#747f70] text-[10px]">
                  Latest Run Telemetry
                </span>
                {stepStatus && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium capitalize border ${
                    stepStatus === 'succeeded'
                      ? 'bg-[#eef2ea] text-[#365a43] border-[#c9d2c2]'
                      : stepStatus === 'failed'
                        ? 'bg-[#fbeeed] text-[#a8423f] border-[#f1cbc9]'
                        : 'bg-[#f7f8f5] text-[#747f70] border-[#e3e7df]'
                  }`}>
                    {stepStatus}
                  </span>
                )}
              </div>

              {latestRunLoading ? (
                <div className="rounded-lg border border-[#e3e7df] bg-[#f7f8f5] p-4 text-center text-xs text-[#747f70] leading-relaxed">
                  Loading the latest saved run...
                </div>
              ) : latestRunError ? (
                <div role="alert" className="rounded-lg border border-[#f1cbc9] bg-[#fbeeed] p-3 text-xs text-[#a8423f] leading-relaxed">
                  {latestRunError}
                </div>
              ) : !latestRun ? (
                <div className="rounded-lg border border-[#e3e7df] bg-[#f7f8f5] p-4 text-center text-xs text-[#747f70] leading-relaxed">
                  No workflow executions recorded yet. Run this workflow to inspect live step output.
                </div>
              ) : !stepRunNode ? (
                <div className="rounded-lg border border-[#e3e7df] bg-[#f7f8f5] p-4 text-center text-xs text-[#747f70] leading-relaxed">
                  This node was not part of the latest workflow run.
                </div>
              ) : stepError ? (
                <div className="rounded-lg border border-[#f1cbc9] bg-[#fbeeed] p-3 text-xs text-[#a8423f] leading-relaxed">
                  <span className="font-semibold block mb-1">Execution error:</span>
                  {stepError}
                </div>
              ) : !stepOutput || Object.keys(stepOutput).length === 0 ? (
                <div className="rounded-lg border border-[#e3e7df] bg-[#f7f8f5] p-4 text-center text-xs text-[#747f70] leading-relaxed">
                  {stepStatus === 'skipped'
                    ? 'This step was skipped during the latest execution.'
                    : 'No output was produced by this node.'}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[11px] text-[#576558]">
                    Values produced during the latest run:
                  </p>
                  <div className="rounded-lg border border-[#e3e7df] bg-[#fdfffc] divide-y divide-[#e3e7df] overflow-hidden text-xs">
                    {Object.entries(stepOutput).map(([key, val]) => (
                      <div key={key} className="p-2.5 flex items-start justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium text-[#576558]">{key}</span>
                        <span className="font-mono text-[11px] text-[#252e29] text-right break-all max-w-[170px]">
                          {typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : isCondition ? (
            <>
              <div>
                <label htmlFor={`field-${step.id}`} className={labelClassName}>Field path</label>
                <input
                  id={`field-${step.id}`}
                  type="text"
                  value={draftConfig.field ?? ''}
                  maxLength={200}
                  spellCheck="false"
                  placeholder="deployment.state"
                  aria-invalid={Boolean(validationError && validationError.includes('path'))}
                  onChange={(event) => updateConfig('field', event.target.value)}
                  className={`${inputClassName} font-mono`}
                />
                <p className="mt-1 text-[10px] text-[#747f70]">
                  Use safe dotted paths; prototype-related segments are not allowed.
                </p>
              </div>

              <div>
                <label htmlFor={`operator-${step.id}`} className={labelClassName}>Operator</label>
                <select
                  id={`operator-${step.id}`}
                  value={draftConfig.operator ?? ''}
                  onChange={(event) => updateConfig('operator', event.target.value)}
                  className={inputClassName}
                >
                  <option value="equals">equals</option>
                  <option value="notEquals">notEquals</option>
                </select>
              </div>

              <div>
                <label htmlFor={`value-${step.id}`} className={labelClassName}>
                  Comparison value <span className="font-mono text-[#747f70]">({valueType})</span>
                </label>
                {valueType === 'boolean' ? (
                  <select
                    id={`value-${step.id}`}
                    value={String(draftConfig.value)}
                    onChange={(event) => updateConfig('value', event.target.value === 'true')}
                    className={inputClassName}
                  >
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                ) : (
                  <input
                    id={`value-${step.id}`}
                    type={valueType === 'number' ? 'number' : 'text'}
                    step={valueType === 'number' ? 'any' : undefined}
                    value={draftConfig.value ?? ''}
                    aria-invalid={Boolean(validationError && validationError.includes('Comparison'))}
                    onChange={(event) => {
                      const rawValue = event.target.value
                      updateConfig(
                        'value',
                        valueType === 'number' && rawValue !== '' ? Number(rawValue) : rawValue
                      )
                    }}
                    className={inputClassName}
                  />
                )}
              </div>
            </>
          ) : isSlackAction ? (
            <>
              <div>
                <label htmlFor={`channel-${step.id}`} className={labelClassName}>Channel</label>
                <input
                  id={`channel-${step.id}`}
                  type="text"
                  value={draftConfig.channel ?? ''}
                  maxLength={100}
                  placeholder="#engineering"
                  aria-invalid={Boolean(validationError && validationError.includes('Channel'))}
                  onFocus={() => setActiveField('channel')}
                  onChange={(event) => updateConfig('channel', event.target.value)}
                  className={inputClassName}
                />
                <p className="mt-1 text-[10px] text-[#747f70]">Maximum 100 characters.</p>
              </div>
              <div>
                <label htmlFor={`message-${step.id}`} className={labelClassName}>Message</label>
                <textarea
                  id={`message-${step.id}`}
                  value={draftConfig.detail ?? ''}
                  maxLength={500}
                  rows={5}
                  placeholder="Message sent by the Slack mock"
                  aria-invalid={Boolean(validationError && validationError.includes('Message'))}
                  onFocus={() => setActiveField('detail')}
                  onChange={(event) => updateConfig('detail', event.target.value)}
                  className={`${inputClassName} resize-y leading-relaxed`}
                />
                <p className="mt-1 text-right text-[10px] text-[#747f70]">
                  {(draftConfig.detail || '').length}/500
                </p>
              </div>
            </>
          ) : isLinearAction ? (
            <>
              <div>
                <label htmlFor={`title-${step.id}`} className={labelClassName}>Issue title</label>
                <input
                  id={`title-${step.id}`}
                  type="text"
                  value={draftConfig.title ?? ''}
                  maxLength={200}
                  placeholder="Production Deploy Failed"
                  aria-invalid={Boolean(validationError && validationError.includes('title'))}
                  onFocus={() => setActiveField('title')}
                  onChange={(event) => updateConfig('title', event.target.value)}
                  className={inputClassName}
                />
                <p className="mt-1 text-[10px] text-[#747f70]">Maximum 200 characters.</p>
              </div>
              <div>
                <label htmlFor={`description-${step.id}`} className={labelClassName}>Description</label>
                <textarea
                  id={`description-${step.id}`}
                  value={draftConfig.detail ?? ''}
                  maxLength={500}
                  rows={5}
                  placeholder="Description stored by the Linear mock"
                  aria-invalid={Boolean(validationError && validationError.includes('Description'))}
                  onFocus={() => setActiveField('detail')}
                  onChange={(event) => updateConfig('detail', event.target.value)}
                  className={`${inputClassName} resize-y leading-relaxed`}
                />
                <p className="mt-1 text-right text-[10px] text-[#747f70]">
                  {(draftConfig.detail || '').length}/500
                </p>
              </div>
            </>
          ) : (
            <p className="text-xs leading-relaxed text-[#747f70]">
              This node type or action handler is not editable in this stage.
            </p>
          )}

          {validationError && activeTab === 'configuration' && (
            <p role="alert" className="rounded-lg border border-[#f1cbc9] bg-[#fbeeed] px-3 py-2 text-[11px] leading-relaxed text-[#a8423f]">
              {validationError}
            </p>
          )}
          {isSupported && activeTab === 'configuration' && !validationError && (
            autoSaveEnabled ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-[#d8e0d0] bg-[#f1f4ee] px-3 py-2 text-[10px] font-medium text-[#365a43]">
                <Check className="h-3.5 w-3.5" />
                Changes save automatically.
              </div>
            ) : (
              <div className="rounded-lg border border-[#e3e7df] bg-[#f7f8f5] px-3 py-2 text-[10px] font-medium text-[#576558]">
                Draft changes stay local until you click &quot;Save workflow&quot;.
              </div>
            )
          )}

          {isAction && activeTab === 'configuration' && (
            <div className="rounded-lg border border-[#e3e7df] bg-[#f7f8f5] p-3 text-[11px] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#252e29] text-[10px] uppercase tracking-wider">
                  Dynamic Placeholders
                </span>
                <span className="text-[10px] text-[#747f70]">Click to insert</span>
              </div>

              {insertionNotice && (
                <div className="rounded bg-[#eef2ea] border border-[#c9d2c2] px-2.5 py-1 text-[10px] text-[#365a43] font-medium flex items-center gap-1.5 transition-all">
                  <Check className="w-3 h-3 shrink-0" />
                  <span>{insertionNotice}</span>
                </div>
              )}

              <p className="text-[11px] leading-relaxed text-[#576558]">
                Click any tag below to insert into the active text field:
              </p>

              {triggerInputs.length === 0 && stepOutputs.length === 0 ? (
                <p className="text-[11px] leading-relaxed text-[#747f70]">
                  Connect this step to a trigger or upstream step to reference its outputs.
                </p>
              ) : null}

              {triggerInputs.length > 0 && (
                <div>
                  <span className="text-[10px] font-semibold text-[#576558] block mb-1">
                    Trigger inputs:
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {triggerInputs.map((path) => (
                      <button
                        key={path}
                        type="button"
                        onClick={() => insertPlaceholder(`{{${path}}}`)}
                        title={`Click to insert {{${path}}}`}
                        className="inline-flex max-w-full break-all text-left items-center rounded border border-[#e3e7df] bg-[#fdfffc] px-1.5 py-0.5 font-mono text-[10px] text-[#365a43] hover:border-[#648453] hover:bg-[#f1f4ee] transition cursor-pointer"
                      >
                        &#123;&#123;{path}&#125;&#125;
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {stepOutputs.length > 0 && (
                <div className={triggerInputs.length > 0 ? 'space-y-2 pt-1.5 border-t border-[#e3e7df]' : 'space-y-2'}>
                  <span className="text-[10px] font-semibold text-[#576558] block">
                    Available step outputs:
                  </span>
                  <div className="space-y-2">
                    {stepOutputs.map(({ node, fields }) => (
                      <div key={node.id} className="space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-[#252e29] font-medium truncate max-w-[170px]" title={node.label}>
                            {node.label}
                          </span>
                          <span className="text-[#747f70] font-mono text-[9px]">{node.id}</span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {fields.map((f) => {
                            const tag = `{{steps.${node.id}.${f}}}`
                            return (
                              <button
                                key={f}
                                type="button"
                                onClick={() => insertPlaceholder(tag)}
                                title={`Click to insert ${tag}`}
                                className="inline-flex items-center rounded border border-[#e3e7df] bg-[#fdfffc] px-1.5 py-0.5 font-mono text-[10px] text-[#2563eb] hover:border-[#2563eb] hover:bg-[#eef2f9] transition cursor-pointer"
                              >
                                .{f}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
