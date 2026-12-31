import React, { useState, useEffect, useRef } from 'react'
import { AlertCircle, Loader2, Menu, X } from 'lucide-react'
import WorkspaceNavigation from './components/WorkspaceNavigation'
import StudioOnboarding from './components/StudioOnboarding'
import GenerateWorkflowDialog from './components/GenerateWorkflowDialog'
import WorkflowStudio from './pages/WorkflowStudio'
import OverviewPage from './pages/OverviewPage'
import WorkflowsPage from './pages/WorkflowsPage'
import RunsPage from './pages/RunsPage'
import ConnectionsPage from './pages/ConnectionsPage'
import TemplatesPage from './pages/TemplatesPage'
import SettingsPage from './pages/SettingsPage'
import LoginPage from './pages/LoginPage'
import SignupPage from './pages/SignupPage'
import { useAuth } from './context/AuthContext'
import { ApiError } from './services/apiClient'
import { parseAppLocation, resolveProtectedRedirect } from './services/authApi'
import { resolveStudioViewState, runWithInFlightLock } from './services/studioViewState'
import {
  listWorkflows,
  getWorkflow,
  createWorkflow,
  updateWorkflow,
  generateWorkflowFromDescription,
  toStudioWorkflow,
  sortWorkflows,
} from './services/workflowApi'

const PAGE_LABELS = {
  studio: 'Studio',
  overview: 'Overview',
  workflows: 'Workflows',
  runs: 'Runs',
  connections: 'Connections',
  templates: 'Templates',
  settings: 'Settings',
}

function getInitialLocationState() {
  const parsed = parseAppLocation(
    window.location.pathname,
    window.location.search,
    window.location.hash
  )
  return parsed
}

function getPageFromUrl() {
  return getInitialLocationState().page
}

function getWorkflowIdFromUrl() {
  return getInitialLocationState().workflowId
}

function parseAppUrl(url) {
  const parsedUrl = new URL(url, window.location.origin)
  return parseAppLocation(parsedUrl.pathname, parsedUrl.search, parsedUrl.hash)
}

export default function App() {
  const {
    status: authStatus,
    user,
    sessionError,
    sessionNotice,
    retrySessionCheck,
    clearSessionNotice,
    login,
    signup,
    logout,
  } = useAuth()
  const initialLocationRef = useRef(null)
  if (initialLocationRef.current === null) {
    initialLocationRef.current = getInitialLocationState()
  }
  const intendedDestinationRef = useRef(
    initialLocationRef.current.kind === 'protected'
      ? initialLocationRef.current.fullPath
      : null
  )
  const [authPage, setAuthPage] = useState(() =>
    initialLocationRef.current.kind === 'auth' ? initialLocationRef.current.page : 'login'
  )
  const [loggingOut, setLoggingOut] = useState(false)
  const [currentPage, setCurrentPage] = useState(getPageFromUrl)
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(getWorkflowIdFromUrl)
  const [draftWorkflow, setDraftWorkflow] = useState(null)
  const [studioAiDialogOpen, setStudioAiDialogOpen] = useState(false)
  const [workflows, setWorkflows] = useState([])
  const [dashboardMetrics, setDashboardMetrics] = useState(null)
  const [demoMode, setDemoMode] = useState(false)
  const [workflowsLoading, setWorkflowsLoading] = useState(false)
  const [workflowsError, setWorkflowsError] = useState('')
  const [createError, setCreateError] = useState('')
  const [creating, setCreating] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const workflowRequestVersionRef = useRef(0)
  const studioOpenRequestVersionRef = useRef(0)
  const createWorkflowInFlightRef = useRef(false)
  const [unavailableWorkflow, setUnavailableWorkflow] = useState(null)
  const selectedWorkflow = workflows.find((workflow) => workflow.id === selectedWorkflowId) || null
  const currentWorkflow = selectedWorkflow ? toStudioWorkflow(selectedWorkflow) : draftWorkflow

  const resetWorkspaceState = () => {
    workflowRequestVersionRef.current += 1
    studioOpenRequestVersionRef.current += 1
    setWorkflows([])
    setDashboardMetrics(null)
    setDemoMode(false)
    setWorkflowsLoading(false)
    setWorkflowsError('')
    setCreateError('')
    setCreating(false)
    createWorkflowInFlightRef.current = false
    setMobileNavOpen(false)
    setStudioAiDialogOpen(false)
    setUnavailableWorkflow(null)
    setSelectedWorkflowId(null)
    setDraftWorkflow(null)
  }

  const refreshWorkflows = async (initial = false, requestedWorkflowIdOverride = undefined) => {
    const requestVersion = ++workflowRequestVersionRef.current
    if (initial) setWorkflowsLoading(true)
    try {
      const data = await listWorkflows()
      if (requestVersion !== workflowRequestVersionRef.current) return
      const nextWorkflows = data.workflows || []
      setWorkflows(nextWorkflows)
      setDashboardMetrics(data.dashboard || null)
      setDemoMode(Boolean(data.demoMode))
      setWorkflowsError('')
      if (initial) {
        const requestedId =
          requestedWorkflowIdOverride !== undefined
            ? requestedWorkflowIdOverride
            : getWorkflowIdFromUrl()
        if (requestedId && !nextWorkflows.some((workflow) => workflow.id === requestedId)) {
          setSelectedWorkflowId(null)
          handleOpenStudioWithWorkflow({ id: requestedId, name: 'Workflow' }, false)
        } else {
          setSelectedWorkflowId((currentId) => {
            if (nextWorkflows.some((workflow) => workflow.id === currentId)) return currentId
            const fallback = nextWorkflows.find((workflow) => workflow.name === 'Deployment guardian') || nextWorkflows[0]
            return fallback?.id || null
          })
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return
      }
      if (requestVersion === workflowRequestVersionRef.current) {
        setWorkflowsError(err.message || 'Could not load workflows')
        setDashboardMetrics(null)
        const requestedId =
          initial
            ? (requestedWorkflowIdOverride !== undefined
              ? requestedWorkflowIdOverride
              : getWorkflowIdFromUrl())
            : null
        if (requestedId) {
          setSelectedWorkflowId(null)
          handleOpenStudioWithWorkflow({ id: requestedId, name: 'Workflow' }, false)
        }
      }
    } finally {
      if (requestVersion === workflowRequestVersionRef.current && initial) {
        setWorkflowsLoading(false)
      }
    }
  }

  // Synchronize browser history and popstate for back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      if (authStatus === 'loading') return

      const resolved = resolveProtectedRedirect({
        authStatus,
        pathname: window.location.pathname,
        search: window.location.search,
        hash: window.location.hash,
        intendedDestination: intendedDestinationRef.current,
      })

      if (authStatus === 'unauthenticated') {
        if (resolved.action === 'redirect') {
          intendedDestinationRef.current = resolved.nextIntendedDestination
          setAuthPage('login')
          window.history.replaceState({ authPage: 'login' }, '', '/login')
        } else {
          setAuthPage(resolved.parsed.page)
        }
        return
      }

      if (resolved.action === 'redirect') {
        const targetParsed = parseAppUrl(resolved.targetUrl)
        intendedDestinationRef.current = null
        window.history.replaceState(
          { page: targetParsed.page, workflowId: targetParsed.workflowId },
          '',
          resolved.targetUrl
        )
        setCurrentPage(targetParsed.page)
        setSelectedWorkflowId(targetParsed.workflowId)
        return
      }

      const page = resolved.parsed.page
      setCurrentPage(page)
      const requestedId = resolved.parsed.workflowId
      if (page === 'studio' && requestedId) {
        handleOpenStudioWithWorkflow({ id: requestedId, name: 'Workflow' }, false)
        return
      }
      studioOpenRequestVersionRef.current += 1
      setUnavailableWorkflow(null)
      const fallback = workflows.find((workflow) => workflow.name === 'Deployment guardian') || workflows[0]
      setSelectedWorkflowId(
        workflows.some((workflow) => workflow.id === requestedId && page === 'studio')
          ? requestedId
          : fallback?.id || null
      )
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [authStatus, workflows])

  useEffect(() => {
    if (authStatus === 'loading') return undefined

    const resolved = resolveProtectedRedirect({
      authStatus,
      pathname: window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
      intendedDestination: intendedDestinationRef.current,
    })

    if (authStatus === 'unauthenticated') {
      resetWorkspaceState()
      if (resolved.action === 'redirect') {
        intendedDestinationRef.current = resolved.nextIntendedDestination
        setAuthPage('login')
        window.history.replaceState({ authPage: 'login' }, '', '/login')
      } else {
        setAuthPage(resolved.parsed.page)
      }
      return undefined
    }

    let initialWorkflowId = resolved.parsed.workflowId
    if (resolved.action === 'redirect') {
      const targetUrl = resolved.targetUrl || '/'
      const targetParsed = parseAppUrl(targetUrl)
      intendedDestinationRef.current = null
      initialWorkflowId = targetParsed.workflowId
      window.history.replaceState(
        { page: targetParsed.page, workflowId: targetParsed.workflowId },
        '',
        targetUrl
      )
      setCurrentPage(targetParsed.page)
      setSelectedWorkflowId(targetParsed.workflowId)
    } else {
      setCurrentPage(resolved.parsed.page)
      if (resolved.parsed.workflowId) {
        setSelectedWorkflowId(resolved.parsed.workflowId)
      }
    }

    refreshWorkflows(true, initialWorkflowId)
    return () => {
      workflowRequestVersionRef.current += 1
    }
  }, [authStatus])

  useEffect(() => {
    const viewport = window.matchMedia('(min-width: 768px)')
    const handleViewportChange = (event) => {
      if (event.matches) setMobileNavOpen(false)
    }
    viewport.addEventListener('change', handleViewportChange)
    return () => viewport.removeEventListener('change', handleViewportChange)
  }, [])

  useEffect(() => {
    if (!mobileNavOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setMobileNavOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileNavOpen])

  const navigateTo = (pageId, workflowId = undefined) => {
    const resolvedWorkflowId = workflowId === undefined
      ? (selectedWorkflowId || (
          pageId === 'studio' && !draftWorkflow?.isGeneratedDraft && workflows.length > 0
            ? (workflows.find((workflow) => workflow.name === 'Deployment guardian') || workflows[0])?.id || null
            : null
        ))
      : workflowId

    setMobileNavOpen(false)
    setCreateError('')
    if (resolvedWorkflowId && resolvedWorkflowId !== selectedWorkflowId) {
      setSelectedWorkflowId(resolvedWorkflowId)
    }
    setCurrentPage(pageId)
    if (pageId !== 'studio' || !resolvedWorkflowId) {
      studioOpenRequestVersionRef.current += 1
      setUnavailableWorkflow(null)
    }
    const newPath = pageId === 'studio' ? '/' : `/${pageId}`
    const newUrl = pageId === 'studio' && resolvedWorkflowId
      ? `${newPath}?workflowId=${encodeURIComponent(resolvedWorkflowId)}`
      : newPath
    if (`${window.location.pathname}${window.location.search}` !== newUrl) {
      window.history.pushState({ page: pageId, workflowId: resolvedWorkflowId }, '', newUrl)
    }
  }

  const handleOpenStudioWithWorkflow = async (wf, updateHistory = true) => {
    if (wf?.id) {
      const activeWorkflow = workflows.find((workflow) => workflow.id === wf.id)
      if (activeWorkflow) {
        studioOpenRequestVersionRef.current += 1
        setUnavailableWorkflow(null)
        setSelectedWorkflowId(wf.id)
        if (updateHistory) navigateTo('studio', wf.id)
        else setCurrentPage('studio')
        return
      }

      setSelectedWorkflowId(null)
      if (updateHistory) navigateTo('studio', null)
      else setCurrentPage('studio')
      const requestVersion = ++studioOpenRequestVersionRef.current
      setUnavailableWorkflow({
        id: wf.id,
        name: wf.name || wf.title || 'Workflow',
        state: 'loading',
      })
      try {
        const workflow = await getWorkflow(wf.id)
        if (requestVersion !== studioOpenRequestVersionRef.current) return
        if (workflow.isDeleted || workflow.deletedAt) {
          setUnavailableWorkflow({
            id: wf.id,
            name: workflow.name || wf.name || wf.title || 'Workflow',
            state: 'deleted',
          })
          return
        }
        rememberWorkflow(workflow)
        setUnavailableWorkflow(null)
        if (updateHistory) navigateTo('studio', workflow.id)
      } catch (err) {
        if (requestVersion === studioOpenRequestVersionRef.current) {
          setUnavailableWorkflow({
            id: wf.id,
            name: wf.name || wf.title || 'Workflow',
            state: 'unavailable',
            message: err.message || 'This workflow is no longer available.',
          })
        }
      }
    } else if (wf && (wf.name || wf.title)) {
      studioOpenRequestVersionRef.current += 1
      setUnavailableWorkflow(null)
      setSelectedWorkflowId(null)
      const draft = {
        title: wf.name || wf.title || 'Custom Workflow',
        status: wf.status || 'Draft',
        intentText: wf.intentText || wf.description || '',
        description: wf.description || '',
        trigger: wf.trigger || 'Manual',
        steps: wf.steps ?? 4,
        executions: wf.executions ?? 0,
        lastRun: wf.lastRun || 'Never',
        lastRunState: wf.lastRunState || 'success',
      }
      setDraftWorkflow(draft)
      if (updateHistory) navigateTo('studio', null)
      else setCurrentPage('studio')
    } else {
      if (updateHistory) navigateTo('studio')
      else setCurrentPage('studio')
    }
  }

  const handleWorkflowDeleted = async (workflow) => {
    const remainingWorkflows = workflows.filter((item) => item.id !== workflow.id)
    setWorkflows(remainingWorkflows)
    await refreshWorkflows()
    if (selectedWorkflowId === workflow.id) {
      studioOpenRequestVersionRef.current += 1
      const nextFallback = remainingWorkflows.find((item) => item.name === 'Deployment guardian') || remainingWorkflows[0]
      setSelectedWorkflowId(nextFallback?.id || null)
      setDraftWorkflow(null)
      setUnavailableWorkflow(null)
      navigateTo('workflows', null)
    }
  }

  const rememberWorkflow = (workflow) => {
    setWorkflows((prev) => {
      const existing = prev.find((item) => item.id === workflow.id)
      const updated = existing
        ? {
            ...workflow,
            executions: existing.executions,
            lastRun: existing.lastRun,
            lastRunState: existing.lastRunState,
          }
        : workflow
      return sortWorkflows([updated, ...prev.filter((item) => item.id !== workflow.id)])
    })
    setDraftWorkflow(null)
    setSelectedWorkflowId(workflow.id)
  }

  const handleCreateWorkflow = async () => {
    await runWithInFlightLock(createWorkflowInFlightRef, async () => {
      setCreating(true)
      setCreateError('')
      try {
        const data = await createWorkflow({
          name: 'Untitled workflow',
          description: '',
          intentText: '',
          trigger: 'Manual',
          status: 'Draft',
          steps: 4,
          executions: 0,
          lastRun: 'Never',
          lastRunState: 'success',
        })
        rememberWorkflow(data.workflow)
        navigateTo('studio', data.workflow.id)
      } catch (err) {
        setCreateError(err.message || 'Could not create workflow')
      } finally {
        setCreating(false)
      }
    })
  }

  const handleGenerateWorkflow = async (description) => {
    const generated = await generateWorkflowFromDescription(description)
    setSelectedWorkflowId(null)
    setUnavailableWorkflow(null)
    setDraftWorkflow({
      draftId: crypto.randomUUID(),
      isGeneratedDraft: true,
      title: generated.name,
      description: generated.description,
      intentText: description.trim(),
      trigger: generated.graph.nodes.find((node) => node.type === 'trigger')?.config.event || 'Manual',
      status: 'Draft',
      steps: generated.graph.nodes.length,
      executions: 0,
      lastRun: 'Never',
      lastRunState: 'success',
      graph: generated.graph,
    })
    navigateTo('studio', null)
  }

  const handleCreateTemplateWorkflow = async (template) => {
    const data = await createWorkflow({
      name: template.title,
      description: template.description,
      intentText: template.description,
      trigger: template.trigger,
      status: 'Draft',
      steps: template.graph.nodes.length,
      graph: template.graph,
    })
    rememberWorkflow(data.workflow)
    await refreshWorkflows()
    navigateTo('studio', data.workflow.id)
  }

  const handlePersistWorkflow = async (patch) => {
    if (selectedWorkflowId) {
      const data = await updateWorkflow(selectedWorkflowId, patch)
      rememberWorkflow(data.workflow)
      return data.workflow
    }

    const base = draftWorkflow || { title: 'Untitled workflow', status: 'Draft', intentText: '' }
    const data = await createWorkflow({
      name: base.title || 'Untitled workflow',
      description: base.description || '',
      intentText: patch.intentText ?? base.intentText ?? '',
      trigger: base.trigger || 'Manual',
      status: patch.status ?? base.status ?? 'Draft',
      steps: patch.graph?.nodes?.length ?? base.graph?.nodes?.length ?? base.steps ?? 4,
      executions: base.executions ?? 0,
      lastRun: base.lastRun || 'Never',
      lastRunState: base.lastRunState || 'success',
      ...(patch.graph || base.graph ? { graph: patch.graph || base.graph } : {}),
    })
    rememberWorkflow(data.workflow)
    navigateTo('studio', data.workflow.id)
    return data.workflow
  }

  const navigateToAuthPage = (page) => {
    clearSessionNotice()
    setAuthPage(page)
    const nextUrl = `/${page}`
    if (window.location.pathname !== nextUrl) {
      window.history.pushState({ authPage: page }, '', nextUrl)
    }
  }

  const handleLogout = async () => {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      await logout()
    } catch {
      // Local sign-out still continues. Login shows a notice when the server
      // could not confirm that the session was revoked.
    } finally {
      intendedDestinationRef.current = null
      resetWorkspaceState()
      setAuthPage('login')
      if (window.location.pathname !== '/login') {
        window.history.pushState({ authPage: 'login' }, '', '/login')
      }
      setLoggingOut(false)
    }
  }

  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen w-full bg-[#f7f8f5] flex flex-col items-center justify-center px-4 font-sans antialiased">
        <div className="w-full max-w-[400px] bg-[#fdfffc] border border-[#d8e0d0] rounded-lg shadow-xs p-6 text-center">
          <div className="w-9 h-9 mx-auto rounded-md bg-[#365a43] text-[#fdfffc] flex items-center justify-center font-semibold text-sm mb-3">
            O
          </div>
          {sessionError ? (
            <>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#a8423f] mb-2">
                <AlertCircle className="w-4 h-4" />
                <span>Session verification unavailable</span>
              </div>
              <p className="text-xs text-[#576558] mb-4">{sessionError}</p>
              <button
                type="button"
                onClick={retrySessionCheck}
                className="w-full min-h-9 rounded-md bg-[#365a43] px-4 py-2 text-xs font-medium text-[#fdfffc] hover:bg-[#2b4935] transition cursor-pointer"
              >
                Retry
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <Loader2 className="w-5 h-5 text-[#365a43] animate-spin" />
              <p className="text-sm font-medium text-[#252e29]">Checking your session...</p>
              <p className="text-xs text-[#747f70]">Preparing your Orqen workspace</p>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (authStatus === 'unauthenticated') {
    if (authPage === 'signup') {
      return (
        <SignupPage
          onSignup={signup}
          onNavigateToLogin={() => navigateToAuthPage('login')}
        />
      )
    }
    return (
      <LoginPage
        onLogin={login}
        onNavigateToSignup={() => navigateToAuthPage('signup')}
        notice={sessionNotice}
      />
    )
  }

  const studioViewState = resolveStudioViewState({
    workflowsLoading,
    workflowsError,
    workflows,
    selectedWorkflow,
    draftWorkflow,
  })

  const navigationProps = {
    activeNav: currentPage,
    onSelectNav: navigateTo,
    workflows,
    workflowsLoaded: !workflowsLoading && !workflowsError,
    selectedWorkflowId,
    totalRuns: dashboardMetrics?.totalRuns ?? null,
    demoMode,
    onOpenWorkflow: handleOpenStudioWithWorkflow,
    onCreateWorkflow: handleCreateWorkflow,
    creatingWorkflow: creating,
    user,
    onLogout: handleLogout,
    loggingOut,
  }

  return (
    <div className="h-screen w-screen flex flex-col md:flex-row overflow-hidden bg-[#f7f8f5] font-sans antialiased">
      {/* Mobile Top Bar (< 768px) */}
      <div className="md:hidden flex items-center justify-between px-4 py-2.5 bg-[#f3f4f0] border-b border-[#e3e7df] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xl font-semibold tracking-[-0.05em] text-[#252e29] font-sans">
            orqen
          </span>
          <span className="text-[11px] font-medium text-[#576558] bg-[#eaece5] px-2 py-0.5 rounded border border-[#d8e0d0] truncate">
            {PAGE_LABELS[currentPage] || 'Studio'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen((open) => !open)}
          aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileNavOpen}
          className="p-1.5 rounded-md border border-[#d8e0d0] bg-[#fdfffc] text-[#252e29] hover:bg-[#eaece5] transition cursor-pointer"
        >
          {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </div>

      {/* Mobile Navigation Drawer (< 768px) */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden bg-[#252e29]/40"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMobileNavOpen(false)
          }}
        >
          <div className="relative h-full flex bg-[#f3f4f0] shadow-xl">
            <WorkspaceNavigation {...navigationProps} />
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3 right-3 p-1.5 rounded-md text-[#747f70] hover:bg-[#eaece5] hover:text-[#252e29] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 1. Left Workspace Navigation (Figma 216px standard) */}
      <div className="hidden h-full md:flex">
        <WorkspaceNavigation {...navigationProps} />
      </div>

      {/* 2. Dynamic Router Viewport */}
      <main className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">
        {currentPage === 'studio' && unavailableWorkflow ? (
          <section className="flex-1 flex items-center justify-center bg-[#f7f8f5] p-8" aria-live="polite">
            <div className="w-full max-w-lg rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-6 shadow-[0_2px_8px_rgba(30,46,26,0.03)]">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#747f70]">
                Workflow unavailable
              </p>
              <h1 className="mt-2 text-xl font-semibold tracking-[-0.03em] text-[#252e29]">
                {unavailableWorkflow.state === 'loading'
                  ? 'Checking workflow...'
                  : unavailableWorkflow.state === 'deleted'
                    ? 'This workflow has been deleted'
                    : 'This workflow is unavailable'}
              </h1>
              <p className="mt-2 text-sm leading-6 text-[#576558]">
                {unavailableWorkflow.state === 'loading'
                  ? 'Loading the workflow status before opening Studio.'
                  : unavailableWorkflow.state === 'deleted'
                    ? `"${unavailableWorkflow.name}" can no longer be edited or run. Its saved execution history is still available.`
                    : unavailableWorkflow.message || `"${unavailableWorkflow.name}" could not be opened.`}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => navigateTo('runs', null)}
                  className="rounded-[7px] bg-[#365a43] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#2b4935]"
                >
                  Back to execution history
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('workflows', null)}
                  className="rounded-[7px] border border-[#d8e0d0] bg-[#fdfffc] px-3 py-2 text-xs font-medium text-[#576558] transition hover:bg-[#f1f4ee]"
                >
                  View workflows
                </button>
              </div>
            </div>
          </section>
        ) : currentPage === 'studio' && studioViewState === 'loading' ? (
          <section className="flex-1 flex items-center justify-center bg-[#f7f8f5] p-8" aria-live="polite">
            <div className="w-full max-w-sm rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-6 text-center shadow-[0_2px_8px_rgba(30,46,26,0.03)]">
              <Loader2 className="w-5 h-5 mx-auto text-[#365a43] animate-spin" />
              <p className="mt-3 text-sm font-medium text-[#252e29]">Loading your workflows...</p>
              <p className="mt-1 text-xs text-[#747f70]">Preparing Workflow Studio</p>
            </div>
          </section>
        ) : currentPage === 'studio' && studioViewState === 'error' ? (
          <section className="flex-1 flex items-center justify-center bg-[#f7f8f5] p-8" aria-live="polite">
            <div className="w-full max-w-md rounded-xl border border-[#d8e0d0] bg-[#fdfffc] p-6 shadow-[0_2px_8px_rgba(30,46,26,0.03)]">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#a8423f]">
                <AlertCircle className="w-4 h-4" />
                <span>Could not load workflows</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#576558]">{workflowsError}</p>
              <button
                type="button"
                onClick={() => refreshWorkflows(true)}
                className="mt-4 rounded-[7px] bg-[#365a43] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#2b4935] cursor-pointer"
              >
                Retry
              </button>
            </div>
          </section>
        ) : currentPage === 'studio' && studioViewState === 'onboarding' ? (
          <StudioOnboarding
            userName={user?.name}
            creating={creating}
            createError={createError}
            onDismissCreateError={() => setCreateError('')}
            onCreateWorkflow={handleCreateWorkflow}
            onOpenTemplates={() => navigateTo('templates', null)}
            onOpenAiGenerator={() => setStudioAiDialogOpen(true)}
          />
        ) : currentPage === 'studio' && (
          <WorkflowStudio 
            key={currentWorkflow?.id || currentWorkflow?.draftId || currentWorkflow?.title || 'studio-draft'}
            workflow={currentWorkflow}
            onPersistWorkflow={handlePersistWorkflow}
            onRunCompleted={() => refreshWorkflows()}
          />
        )}

        {currentPage === 'overview' && (
          <OverviewPage 
            workflows={workflows}
            dashboard={dashboardMetrics}
            loading={workflowsLoading}
            error={workflowsError}
            creating={creating}
            createError={createError}
            onDismissCreateError={() => setCreateError('')}
            onOpenStudio={handleOpenStudioWithWorkflow}
            onCreateWorkflow={handleCreateWorkflow}
            onNavigate={navigateTo}
          />
        )}

        {currentPage === 'workflows' && (
          <WorkflowsPage 
            workflows={workflows}
            loading={workflowsLoading}
            error={workflowsError}
            creating={creating}
            createError={createError}
            onDismissCreateError={() => setCreateError('')}
            onOpenStudio={handleOpenStudioWithWorkflow}
            onCreateWorkflow={handleCreateWorkflow}
            onGenerateWorkflow={handleGenerateWorkflow}
            onRunsChanged={() => refreshWorkflows()}
            onWorkflowRenamed={() => refreshWorkflows()}
            onWorkflowDeleted={handleWorkflowDeleted}
          />
        )}

        {currentPage === 'runs' && (
          <RunsPage 
            onOpenStudio={(wf) => handleOpenStudioWithWorkflow(wf)}
          />
        )}

        {currentPage === 'connections' && (
          <ConnectionsPage />
        )}

        {currentPage === 'templates' && (
          <TemplatesPage 
            onSelectTemplate={handleCreateTemplateWorkflow}
          />
        )}

        {currentPage === 'settings' && (
          <SettingsPage demoMode={demoMode} user={user} />
        )}
      </main>

      <GenerateWorkflowDialog
        open={studioAiDialogOpen}
        onClose={() => setStudioAiDialogOpen(false)}
        onGenerateWorkflow={handleGenerateWorkflow}
      />
    </div>
  )
}
