import React, { useEffect, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'

export default function GenerateWorkflowDialog({
  open,
  onClose,
  onGenerateWorkflow,
}) {
  const [generationPrompt, setGenerationPrompt] = useState('')
  const [generationError, setGenerationError] = useState('')
  const [generating, setGenerating] = useState(false)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (open) {
      setGenerationError('')
    }
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !generating) {
        onCloseRef.current?.()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, generating])

  if (!open) return null

  const handleClose = () => {
    if (generating) return
    setGenerationError('')
    onClose?.()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (generating) return
    const description = generationPrompt.trim()
    if (!description) {
      setGenerationError('Describe what you want the workflow to do.')
      return
    }

    setGenerating(true)
    setGenerationError('')
    try {
      await onGenerateWorkflow(description)
      setGenerationPrompt('')
      onClose?.()
    } catch (err) {
      setGenerationError(err.message || 'Could not generate a workflow. Please try again.')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#252e29]/40 p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose()
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="generate-workflow-title"
        onSubmit={handleSubmit}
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
            onClick={handleClose}
            disabled={generating}
            aria-label="Close workflow generation"
            className="rounded p-1 text-[#747f70] transition hover:bg-[#eaece5] hover:text-[#252e29] disabled:opacity-50 cursor-pointer"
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
            onClick={handleClose}
            disabled={generating}
            className="rounded-[7px] border border-[#e3e7df] bg-[#fdfffc] px-3 py-2 text-xs font-medium text-[#576558] transition hover:bg-[#f1f4ee] disabled:opacity-60 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-[7px] bg-[#365a43] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#2b4935] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {generating && <Loader2 className="h-3 w-3 animate-spin" />}
            {generating ? 'Generating...' : 'Generate workflow'}
          </button>
        </div>
      </form>
    </div>
  )
}
