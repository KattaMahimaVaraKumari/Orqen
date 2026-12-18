import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { ApiError, setUnauthorizedHandler } from '../services/apiClient'
import { createSessionHydrator } from './sessionHydration'
import {
  formatFriendlyAuthError,
  getCurrentUser,
  login as loginRequest,
  logoutWithOutcome,
  signup as signupRequest,
} from '../services/authApi'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading')
  const [user, setUser] = useState(null)
  const [sessionError, setSessionError] = useState('')
  const [sessionNotice, setSessionNotice] = useState('')
  const sessionHydratorRef = useRef(null)

  if (!sessionHydratorRef.current) {
    sessionHydratorRef.current = createSessionHydrator({
      getCurrentUser,
      onStart: () => {
        setStatus('loading')
        setSessionError('')
      },
      onSuccess: (authenticatedUser) => {
        setUser(authenticatedUser)
        setStatus('authenticated')
        setSessionNotice('')
      },
      onFailure: (error) => {
        if (error instanceof ApiError && error.status === 401) {
          setUser(null)
          setStatus('unauthenticated')
          setSessionError('')
          return
        }
        setUser(null)
        setSessionError(
          formatFriendlyAuthError(error, 'Unable to verify your session right now.')
        )
      },
    })
  }

  const hydrateSession = useCallback(() => (
    sessionHydratorRef.current.hydrate()
  ), [])

  useEffect(() => {
    const unregister = setUnauthorizedHandler(() => {
      sessionHydratorRef.current.invalidate()
      setUser(null)
      setStatus('unauthenticated')
      setSessionError('')
      setSessionNotice('Your session has expired. Please sign in again.')
    })

    hydrateSession()
    return unregister
  }, [hydrateSession])

  const login = useCallback(async ({ email, password }) => {
    sessionHydratorRef.current.invalidate()
    setStatus('unauthenticated')
    const authenticatedUser = await loginRequest({ email, password })
    setUser(authenticatedUser)
    setStatus('authenticated')
    setSessionError('')
    setSessionNotice('')
    return authenticatedUser
  }, [])

  const signup = useCallback(async ({ name, email, password }) => {
    sessionHydratorRef.current.invalidate()
    setStatus('unauthenticated')
    const authenticatedUser = await signupRequest({ name, email, password })
    setUser(authenticatedUser)
    setStatus('authenticated')
    setSessionError('')
    setSessionNotice('')
    return authenticatedUser
  }, [])

  const logout = useCallback(async () => {
    sessionHydratorRef.current.invalidate()
    const outcome = await logoutWithOutcome()
    setUser(null)
    setStatus('unauthenticated')
    setSessionError('')
    setSessionNotice(outcome.notice)
    return outcome
  }, [])

  const clearSessionNotice = useCallback(() => {
    setSessionNotice('')
  }, [])

  const value = {
    status,
    user,
    sessionError,
    sessionNotice,
    retrySessionCheck: hydrateSession,
    clearSessionNotice,
    login,
    signup,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
