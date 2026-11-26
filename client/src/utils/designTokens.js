/**
 * Orqen Design System - Luminous Glassmorphism Tokens
 * Establishes a bright, airy, modern SaaS palette
 */

export const glassTokens = {
  // Surfaces
  surface: {
    panel: "bg-white/70 backdrop-blur-2xl border border-white/90 shadow-[0_10px_30px_-5px_rgba(148,163,184,0.18)]",
    panelSubtle: "bg-white/45 backdrop-blur-lg border border-white/70 shadow-[0_4px_16px_-2px_rgba(148,163,184,0.1)]",
    panelElevated: "bg-white/85 backdrop-blur-2xl border border-white shadow-[0_20px_40px_-8px_rgba(148,163,184,0.22)]",
    innerReflect: "relative before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white before:to-transparent",
    control: "bg-white/60 hover:bg-white/90 border border-slate-200/80 hover:border-slate-300 text-slate-700 hover:text-slate-900 shadow-sm transition-all duration-200",
    controlActive: "bg-blue-50/80 border-blue-300/80 text-blue-700 shadow-[0_2px_10px_rgba(59,130,246,0.15)]",
  },
  
  // Badges & Status Indicators
  badge: {
    active: "bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-medium",
    draft: "bg-amber-50 text-amber-700 border border-amber-200/80 font-medium",
    paused: "bg-slate-100 text-slate-600 border border-slate-200 font-medium",
    failed: "bg-rose-50 text-rose-700 border border-rose-200/80 font-medium",
    blue: "bg-blue-50 text-blue-700 border border-blue-200/80 font-medium",
    violet: "bg-violet-50 text-violet-700 border border-violet-200/80 font-medium",
  },

  // Glows & Highlights
  glow: {
    blue: "shadow-[0_10px_30px_-5px_rgba(59,130,246,0.15)]",
    violet: "shadow-[0_10px_30px_-5px_rgba(139,92,246,0.15)]",
    emerald: "shadow-[0_10px_30px_-5px_rgba(16,185,129,0.15)]",
    subtle: "shadow-[0_4px_20px_rgba(148,163,184,0.12)]",
  },

  // Typography
  text: {
    primary: "text-slate-900 tracking-tight font-semibold",
    secondary: "text-slate-700",
    muted: "text-slate-500 font-normal",
    faint: "text-slate-400",
  }
}
