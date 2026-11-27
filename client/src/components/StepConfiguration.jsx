import React, { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'

const FIELD_PATH_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/
const BLOCKED_FIELD_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor'])

function validateConfiguration(step, config) {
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
    return ''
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
    return ''
  }

  return ''
}

const inputClassName = 'w-full rounded-lg border border-[#e3e7df] bg-[#fdfffc] px-3 py-2 text-xs text-[#252e29] transition placeholder:text-[#9ea89b] focus:border-[#648453] focus:outline-none'
const labelClassName = 'mb-1.5 block text-[11px] font-medium text-[#576558]'

export default function StepConfiguration({
  step,
  onClose,
  onConfigChange,
  onValidationChange,
}) {
  const [activeTab, setActiveTab] = useState('configuration')
  const [draftConfig, setDraftConfig] = useState(step?.config || {})
  const [validationError, setValidationError] = useState('')

  useEffect(() => {
    setDraftConfig(step?.config || {})
    setValidationError('')
    if (step?.id) onValidationChange?.(step.id, '')
  }, [step?.id, step?.config])

  if (!step) {
    return (
      <aside className="w-[320px] h-full shrink-0 bg-[#fdfffc] border-l border-[#e3e7df] p-6 text-center text-xs text-[#747f70]">
        Select a step to configure its parameters.
      </aside>
    )
  }

  const updateConfig = (field, value) => {
    const nextConfig = { ...draftConfig, [field]: value }
    setDraftConfig(nextConfig)

    const error = validateConfiguration(step, nextConfig)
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

  const isCondition = step.type === 'condition'
  const isSlackAction = step.type === 'action' && step.config.handler === 'mock.slack.notify'
  const isLinearAction = step.type === 'action' && step.config.handler === 'mock.linear.createIssue'
  const isSupported = isCondition || isSlackAction || isLinearAction
  const valueType = typeof step.config.value

  return (
    <aside className="w-[320px] h-full shrink-0 bg-[#fdfffc] border-l border-[#e3e7df] flex flex-col justify-between overflow-y-auto select-none">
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
            <p className="text-xs leading-relaxed text-[#747f70]">
              Node output is available in the Execution Monitor after a workflow run.
            </p>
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
            <div className="flex items-center gap-1.5 rounded-lg border border-[#d8e0d0] bg-[#f1f4ee] px-3 py-2 text-[10px] font-medium text-[#365a43]">
              <Check className="h-3.5 w-3.5" />
              Changes save automatically.
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
