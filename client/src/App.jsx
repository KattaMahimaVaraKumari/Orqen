import React, { useState, useEffect, useRef } from 'react'
import WorkspaceNavigation from './components/WorkspaceNavigation'
import WorkflowStudio from './pages/WorkflowStudio'
import OverviewPage from './pages/OverviewPage'
import WorkflowsPage from './pages/WorkflowsPage'
import RunsPage from './pages/RunsPage'
import ConnectionsPage from './pages/ConnectionsPage'
import TemplatesPage from './pages/TemplatesPage'
import SettingsPage from './pages/SettingsPage'
import {
  listWorkflows,
  createWorkflow,
  updateWorkflow,
  toStudioWorkflow,
  sortWorkflows,
} from './services/workflowApi'

const VALID_PAGES = ['studio', 'overview', 'workflows', 'runs', 'connections', 'templates', 'settings']

const EMPTY_STUDIO = {
  title: 'Deployment guardian',
  status: 'Draft',
  intentText: 'When a production deployment fails, alert #engineering and open a high-priority issue with the deployment logs.',
}

function getPageFromUrl() {
  const path = window.location.pathname.replace(/^\/+/, '').split('/')[0]
  if (VALID_PAGES.includes(path)) {
    return path
  }
  // Also check hash fallback
  const hash = window.location.hash.replace(/^#\/?/, '').split('/')[0]
  if (VALID_PAGES.includes(hash)) {
    return hash
  }
  return 'studio'
}

function getWorkflowIdFromUrl() {
  return new URLSearchParams(window.location.search).get('workflowId')
}

export default function App() {
  const [currentPage, setCurrentPage] = useState(getPageFromUrl)
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(getWorkflowIdFromUrl)
  const [draftWorkflow, setDraftWorkflow] = useState(EMPTY_STUDIO)
  const [workflows, setWorkflows] = useState([])
  const [workflowsLoading, setWorkflowsLoading] = useState(true)
  const [workflowsError, setWorkflowsError] = useState('')
  const [creating, setCreating] = useState(false)
  const workflowRequestVersionRef = useRef(0)
  const selectedWorkflow = workflows.find((workflow) => workflow.id === selectedWorkflowId)
  const currentWorkflow = selectedWorkflow ? toStudioWorkflow(selectedWorkflow) : draftWorkflow

  const refreshWorkflows = async (initial = false) => {
    const requestVersion = ++workflowRequestVersionRef.current
    if (initial) setWorkflowsLoading(true)
    try {
      const data = await listWorkflows()
      if (requestVersion !== workflowRequestVersionRef.current) return
      const nextWorkflows = data.workflows || []
      setWorkflows(nextWorkflows)
      setWorkflowsError('')
      if (initial) {
        setSelectedWorkflowId((currentId) => {
          if (nextWorkflows.some((workflow) => workflow.id === currentId)) return currentId
          const fallback = nextWorkflows.find((workflow) => workflow.name === 'Deployment guardian') || nextWorkflows[0]
          return fallback?.id || null
        })
      }
    } catch (err) {
      if (requestVersion === workflowRequestVersionRef.current) {
        setWorkflowsError(err.message || 'Could not load workflows')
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
      setCurrentPage(getPageFromUrl())
      const requestedId = getWorkflowIdFromUrl()
      const fallback = workflows.find((workflow) => workflow.name === 'Deployment guardian') || workflows[0]
      setSelectedWorkflowId(
        workflows.some((workflow) => workflow.id === requestedId)
          ? requestedId
          : fallback?.id || null
      )
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [workflows])

  useEffect(() => {
    refreshWorkflows(true)
    return () => {
      workflowRequestVersionRef.current += 1
    }
  }, [])

  const navigateTo = (pageId, workflowId = selectedWorkflowId) => {
    setCurrentPage(pageId)
    const newPath = pageId === 'studio' ? '/' : `/${pageId}`
    const newUrl = pageId === 'studio' && workflowId
      ? `${newPath}?workflowId=${encodeURIComponent(workflowId)}`
      : newPath
    if (`${window.location.pathname}${window.location.search}` !== newUrl) {
      window.history.pushState({ page: pageId, workflowId }, '', newUrl)
    }
  }

  const handleOpenStudioWithWorkflow = (wf) => {
    if (wf?.id) {
      setSelectedWorkflowId(wf.id)
      navigateTo('studio', wf.id)
    } else if (wf && (wf.name || wf.title)) {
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
      navigateTo('studio', null)
    } else {
      navigateTo('studio')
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
    setSelectedWorkflowId(workflow.id)
  }

  const handleCreateWorkflow = async () => {
    if (creating) return
    setCreating(true)
    setWorkflowsError('')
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
      setWorkflowsError(err.message || 'Could not create workflow')
    } finally {
      setCreating(false)
    }
  }

  const handlePersistWorkflow = async (patch) => {
    if (selectedWorkflowId) {
      const data = await updateWorkflow(selectedWorkflowId, patch)
      rememberWorkflow(data.workflow)
      return data.workflow
    }

    const base = draftWorkflow || EMPTY_STUDIO
    const data = await createWorkflow({
      name: base.title || 'Untitled workflow',
      description: base.description || '',
      intentText: patch.intentText ?? base.intentText ?? '',
      trigger: base.trigger || 'Manual',
      status: patch.status ?? base.status ?? 'Draft',
      steps: base.steps ?? 4,
      executions: base.executions ?? 0,
      lastRun: base.lastRun || 'Never',
      lastRunState: base.lastRunState || 'success',
    })
    rememberWorkflow(data.workflow)
    navigateTo('studio', data.workflow.id)
    return data.workflow
  }

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[#f7f8f5] font-sans antialiased">
      {/* 1. Left Workspace Navigation (Figma 216px standard) */}
      <WorkspaceNavigation 
        activeNav={currentPage}
        onSelectNav={navigateTo}
      />

      {/* 2. Dynamic Router Viewport */}
      <main className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">
        {currentPage === 'studio' && (
          <WorkflowStudio 
            key={currentWorkflow?.id || currentWorkflow?.title || 'studio-draft'}
            workflow={currentWorkflow}
            onPersistWorkflow={handlePersistWorkflow}
            onRunCompleted={() => refreshWorkflows()}
          />
        )}

        {currentPage === 'overview' && (
          <OverviewPage 
            workflows={workflows}
            loading={workflowsLoading}
            error={workflowsError}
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
            onOpenStudio={handleOpenStudioWithWorkflow}
            onCreateWorkflow={handleCreateWorkflow}
            onRunsChanged={() => refreshWorkflows()}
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
            onSelectTemplate={(t) => {
              handleOpenStudioWithWorkflow({
                name: t.title,
                status: 'Draft',
                description: t.description
              })
            }}
          />
        )}

        {currentPage === 'settings' && (
          <SettingsPage />
        )}
      </main>
    </div>
  )
}
