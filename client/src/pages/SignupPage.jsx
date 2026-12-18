import { useState } from 'react'
import { AlertCircle, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react'
import {
  formatFriendlyAuthError,
  validateEmailInput,
  validateNameInput,
  validatePasswordInput,
} from '../services/authApi'

export default function SignupPage({ onSignup, onNavigateToLogin }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({ name: '', email: '', password: '' })
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const validateField = (field, value) => {
    if (field === 'name') {
      return validateNameInput(value)
    }
    if (field === 'email') {
      return validateEmailInput(value)
    }
    if (field === 'password') {
      return validatePasswordInput(value, { requireComplexity: true })
    }
    return ''
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return

    const nameError = validateField('name', name)
    const emailError = validateField('email', email)
    const passwordError = validateField('password', password)

    if (nameError || emailError || passwordError) {
      setFieldErrors({ name: nameError, email: emailError, password: passwordError })
      setSubmitError('')
      return
    }

    setSubmitting(true)
    setSubmitError('')
    try {
      await onSignup({ name, email, password })
    } catch (error) {
      setSubmitError(
        formatFriendlyAuthError(error, 'Unable to create your account. Please try again.')
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#f7f8f5] flex flex-col justify-center px-4 py-10 sm:px-6 font-sans antialiased">
      <div className="w-full max-w-[420px] mx-auto">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-[#365a43] text-[#fdfffc] flex items-center justify-center font-semibold text-sm tracking-tight">
              O
            </div>
            <div>
              <p className="text-base font-semibold text-[#252e29] leading-tight">Orqen</p>
              <p className="text-[11px] text-[#747f70]">Your intent. Orchestrated.</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#576558] bg-[#eef2eb] border border-[#d8e0d0] rounded px-2 py-0.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#365a43]" />
            Workspace Auth
          </span>
        </div>

        <div className="bg-[#fdfffc] border border-[#d8e0d0] rounded-lg shadow-xs p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="text-xl font-semibold text-[#252e29] tracking-tight">
              Create your account
            </h1>
            <p className="mt-1 text-sm text-[#576558]">
              Start building and orchestrating private developer workflows.
            </p>
          </div>

          {submitError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-md border border-[#f1cbc9] bg-[#fbeeed] px-3 py-2.5 text-xs text-[#a8423f]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="signup-name"
                className="block text-xs font-medium text-[#252e29] mb-1.5"
              >
                Full name
              </label>
              <input
                id="signup-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                maxLength={80}
                value={name}
                onChange={(event) => {
                  const nextValue = event.target.value
                  setName(nextValue)
                  if (fieldErrors.name) {
                    setFieldErrors((prev) => ({ ...prev, name: '' }))
                  }
                  if (submitError) setSubmitError('')
                }}
                onBlur={() =>
                  setFieldErrors((prev) => ({ ...prev, name: validateField('name', name) }))
                }
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'signup-name-error' : undefined}
                placeholder="Alex Morgan"
                className={`w-full min-h-10 rounded-md border bg-[#fdfffc] px-3 py-2 text-base sm:text-sm text-[#252e29] placeholder:text-[#98a395] transition focus:outline-none focus:ring-2 ${
                  fieldErrors.name
                    ? 'border-[#d06763] focus:border-[#a8423f] focus:ring-[#a8423f]/15'
                    : 'border-[#d8e0d0] focus:border-[#365a43] focus:ring-[#365a43]/15'
                }`}
              />
              {fieldErrors.name && (
                <p id="signup-name-error" className="mt-1.5 text-xs text-[#a8423f]">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="signup-email"
                className="block text-xs font-medium text-[#252e29] mb-1.5"
              >
                Email address
              </label>
              <input
                id="signup-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                required
                value={email}
                onChange={(event) => {
                  const nextValue = event.target.value
                  setEmail(nextValue)
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: '' }))
                  }
                  if (submitError) setSubmitError('')
                }}
                onBlur={() =>
                  setFieldErrors((prev) => ({ ...prev, email: validateField('email', email) }))
                }
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'signup-email-error' : undefined}
                placeholder="you@company.com"
                className={`w-full min-h-10 rounded-md border bg-[#fdfffc] px-3 py-2 text-base sm:text-sm text-[#252e29] placeholder:text-[#98a395] transition focus:outline-none focus:ring-2 ${
                  fieldErrors.email
                    ? 'border-[#d06763] focus:border-[#a8423f] focus:ring-[#a8423f]/15'
                    : 'border-[#d8e0d0] focus:border-[#365a43] focus:ring-[#365a43]/15'
                }`}
              />
              {fieldErrors.email && (
                <p id="signup-email-error" className="mt-1.5 text-xs text-[#a8423f]">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="signup-password"
                className="block text-xs font-medium text-[#252e29] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="signup-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={password}
                  onChange={(event) => {
                    const nextValue = event.target.value
                    setPassword(nextValue)
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: '' }))
                    }
                    if (submitError) setSubmitError('')
                  }}
                  onBlur={() =>
                    setFieldErrors((prev) => ({
                      ...prev,
                      password: validateField('password', password),
                    }))
                  }
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={
                    fieldErrors.password ? 'signup-password-error' : 'signup-password-hint'
                  }
                  placeholder="At least 8 characters"
                  className={`w-full min-h-10 rounded-md border bg-[#fdfffc] pl-3 pr-10 py-2 text-base sm:text-sm text-[#252e29] placeholder:text-[#98a395] transition focus:outline-none focus:ring-2 ${
                    fieldErrors.password
                      ? 'border-[#d06763] focus:border-[#a8423f] focus:ring-[#a8423f]/15'
                      : 'border-[#d8e0d0] focus:border-[#365a43] focus:ring-[#365a43]/15'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-[#747f70] hover:text-[#252e29] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors.password ? (
                <p id="signup-password-error" className="mt-1.5 text-xs text-[#a8423f]">
                  {fieldErrors.password}
                </p>
              ) : (
                <p id="signup-password-hint" className="mt-1.5 text-[11px] text-[#747f70]">
                  Use 8–128 characters.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-10 inline-flex items-center justify-center gap-2 rounded-md bg-[#365a43] px-4 py-2 text-sm font-medium text-[#fdfffc] hover:bg-[#2b4935] transition disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating account...</span>
                </>
              ) : (
                <span>Create account</span>
              )}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#e3e7df] flex items-center justify-between text-xs text-[#576558]">
            <span>Already have an account?</span>
            <a
              href="/login"
              onClick={(event) => {
                event.preventDefault()
                onNavigateToLogin()
              }}
              className="font-medium text-[#365a43] hover:text-[#2b4935] underline underline-offset-2"
            >
              Sign in
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
