import React, { useState, useEffect } from 'react'
import WorkspaceNavigation from './components/WorkspaceNavigation'
import WorkflowStudio from './pages/WorkflowStudio'
import OverviewPage from './pages/OverviewPage'
import WorkflowsPage from './pages/WorkflowsPage'
import RunsPage from './pages/RunsPage'
import ConnectionsPage from './pages/ConnectionsPage'
import TemplatesPage from './pages/TemplatesPage'
import SettingsPage from './pages/SettingsPage'

const VALID_PAGES = ['studio', 'overview', 'workflows', 'runs', 'connections', 'templates', 'settings']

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

export default function App() {
  const [currentPage, setCurrentPage] = useState(getPageFromUrl)
  const [currentWorkflow, setCurrentWorkflow] = useState({
    title: 'Deployment guardian',
    status: 'Draft',
    intentText: 'When a production deployment fails, alert #engineering and open a high-priority issue with the deployment logs.'
  })

  // Synchronize browser history and popstate for back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPage(getPageFromUrl())
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigateTo = (pageId) => {
    setCurrentPage(pageId)
    const newPath = pageId === 'studio' ? '/' : `/${pageId}`
    if (window.location.pathname !== newPath) {
      window.history.pushState({ page: pageId }, '', newPath)
    }
  }

  const handleOpenStudioWithWorkflow = (wf) => {
    if (wf) {
      setCurrentWorkflow({
        title: wf.name || wf.title || 'Custom Workflow',
        status: wf.status || 'Draft',
        intentText: wf.description || currentWorkflow.intentText
      })
    }
    navigateTo('studio')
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
            workflow={currentWorkflow}
            onUpdateWorkflow={setCurrentWorkflow}
          />
        )}

        {currentPage === 'overview' && (
          <OverviewPage 
            onOpenStudio={() => handleOpenStudioWithWorkflow()}
            onNavigate={navigateTo}
          />
        )}

        {currentPage === 'workflows' && (
          <WorkflowsPage 
            onOpenStudio={handleOpenStudioWithWorkflow}
          />
        )}

        {currentPage === 'runs' && (
          <RunsPage 
            onOpenStudio={() => handleOpenStudioWithWorkflow()}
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
