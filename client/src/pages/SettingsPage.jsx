import React, { useState } from 'react'
import { ShieldCheck, Key, Bell, Users, Check } from 'lucide-react'

export default function SettingsPage() {
  const [workspaceName, setWorkspaceName] = useState('Acme Engineering')
  const [safeMode, setSafeMode] = useState(true)
  const [saved, setSaved] = useState(false)

  const handleSave = (e) => {
    e.preventDefault()
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#f7f8f5] select-none">
      {/* Header */}
      <header className="h-20 px-8 bg-[#fdfffc] border-b border-[#e3e7df] flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[#252e29]">
            Workspace Settings
          </h1>
          <p className="text-xs text-[#576558] mt-0.5 font-medium">
            Configure safety guarantees, webhook keys, and runtime parameters
          </p>
        </div>

        {saved && (
          <span className="text-xs text-[#365a43] font-medium flex items-center gap-1.5 bg-[#eef2ea] px-3 py-1.5 rounded-full border border-[#c9d2c2]">
            <Check className="w-3.5 h-3.5" />
            <span>Settings saved successfully</span>
          </span>
        )}
      </header>

      {/* Settings Form Body */}
      <div className="p-8 max-w-4xl w-full">
        <form onSubmit={handleSave} className="space-y-6">
          
          {/* General Section */}
          <div className="p-6 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] space-y-4">
            <h2 className="text-sm font-semibold text-[#252e29]">General Information</h2>
            
            <div>
              <label className="block text-xs font-medium text-[#576558] mb-1">
                Workspace Display Name
              </label>
              <input 
                type="text" 
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                className="w-full max-w-md px-3 py-2 rounded-lg bg-[#fdfffc] border border-[#e3e7df] text-xs text-[#252e29] focus:outline-none focus:border-[#365a43] transition font-sans"
              />
            </div>
          </div>

          {/* Execution Safety Engine */}
          <div className="p-6 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#365a43]" />
              <h2 className="text-sm font-semibold text-[#252e29]">Safe Execution Engine</h2>
            </div>
            
            <p className="text-xs text-[#576558] leading-relaxed">
              Orqen strictly enforces deterministic execution. Workflows execute only explicitly registered handlers and will never run arbitrary shell commands or unsanctioned code.
            </p>

            <div className="flex items-center justify-between pt-2">
              <div>
                <div className="text-xs font-medium text-[#252e29]">Predefined Action Guard</div>
                <div className="text-[11px] text-[#747f70]">Block any unvalidated node parameter</div>
              </div>
              <input 
                type="checkbox" 
                checked={safeMode} 
                onChange={(e) => setSafeMode(e.target.checked)}
                className="w-4 h-4 text-[#365a43] rounded border-[#c9d2c2] cursor-pointer"
              />
            </div>
          </div>

          {/* API Credentials */}
          <div className="p-6 rounded-xl bg-[#fdfffc] border border-[#d8e0d0] shadow-[0_2px_8px_rgba(30,46,26,0.03)] space-y-4">
            <div className="flex items-center gap-2">
              <Key className="w-4 h-4 text-[#747f70]" />
              <h2 className="text-sm font-semibold text-[#252e29]">API Keys & Secrets</h2>
            </div>
            
            <p className="text-xs text-[#576558]">
              All sensitive keys are strictly managed server-side and never exposed in client bundles.
            </p>

            <div className="flex items-center justify-between p-3 rounded-lg bg-[#f7f8f5] border border-[#e3e7df] font-mono text-xs">
              <span className="text-[#576558]">ORQEN_PRODUCTION_KEY</span>
              <span className="text-[#747f70]">orq_live_********************84fa</span>
            </div>
          </div>

          {/* Save Button */}
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2 rounded-[7px] bg-[#365a43] hover:bg-[#2b4935] text-white text-xs font-medium shadow-[0_1px_3px_rgba(54,90,67,0.2)] transition cursor-pointer"
            >
              Save Changes
            </button>
          </div>

        </form>
      </div>
    </div>
  )
}
