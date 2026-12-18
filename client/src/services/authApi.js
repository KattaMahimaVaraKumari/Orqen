import { apiRequest } from './apiClient.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const WORKFLOW_ID_PATTERN = /^[a-f\d]{24}$/i
export const MAX_EMAIL_LENGTH = 254
export const NETWORK_ERROR_MESSAGE =
  'Unable to connect. Please check your internet connection and try again.'
export const LOGOUT_UNCONFIRMED_NOTICE =
  'You were signed out on this device, but we could not confirm the server ended your session. Please sign in again.'

export const AUTH_PAGES = ['login', 'signup']
export const PROTECTED_PAGES = [
  'studio',
  'overview',
  'workflows',
  'runs',
  'connections',
  'templates',
  'settings',
]

function isNetworkFailure(error) {
  const message = typeof error?.message === 'string' ? error.message : ''
  return error?.status === 0
    || error?.name === 'TypeError'
    || error?.name === 'NetworkError'
    || /failed to fetch|networkerror|network(?: request)? error|network request failed|load failed|err_network|econn(?:reset|refused|aborted)?/i.test(message)
}

function containsControlCharacters(value) {
  return [...value].some((character) => {
    const code = character.charCodeAt(0)
    return code <= 0x1f || code === 0x7f
  })
}

export function validateNameInput(name) {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (!trimmed) {
    return 'Full name is required.'
  }
  if (trimmed.length > 80) {
    return 'Name must be 80 characters or fewer.'
  }
  return ''
}

export function validateEmailInput(email) {
  const trimmed = typeof email === 'string' ? email.trim() : ''
  if (!trimmed) {
    return 'Email address is required.'
  }
  if (trimmed.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(trimmed)) {
    return 'Enter a valid email address.'
  }
  return ''
}

export function formatFriendlyAuthError(error, fallbackMessage) {
  const rawMessage = typeof error?.message === 'string' ? error.message.trim() : ''
  if (isNetworkFailure(error)) {
    return NETWORK_ERROR_MESSAGE
  }
  return rawMessage || fallbackMessage
}

export function validatePasswordInput(password, { requireComplexity = false } = {}) {
  const value = typeof password === 'string' ? password : ''
  if (!value) {
    return 'Password is required.'
  }
  if (requireComplexity) {
    if (value.length < 8) {
      return 'Password must be at least 8 characters.'
    }
    if (value.length > 128) {
      return 'Password must be 128 characters or fewer.'
    }
  }
  return ''
}

export function parseAppLocation(pathname = '/', search = '', hash = '') {
  const fallback = { kind: 'protected', page: 'studio', workflowId: null, fullPath: '/' }
  let routePath = String(pathname || '/')
  let routeSearch = String(search || '')
  const routeHash = String(hash || '')

  if (routePath === '/' && routeHash.startsWith('#/')) {
    if (routeSearch) return fallback
    routePath = routeHash.slice(1)
    routeSearch = ''
  } else if (routeHash) {
    return fallback
  }

  let kind = 'protected'
  let page
  if (routePath === '/') {
    page = 'studio'
  } else if (/^\/[^/]+$/.test(routePath)) {
    const segment = routePath.slice(1)
    if (AUTH_PAGES.includes(segment)) {
      kind = 'auth'
      page = segment
    } else if (PROTECTED_PAGES.includes(segment)) {
      page = segment
    }
  }
  if (!page) return fallback

  let workflowId = null
  if (routeSearch) {
    workflowId = routeSearch.startsWith('?workflowId=')
      ? routeSearch.slice('?workflowId='.length)
      : ''
    if (
      kind !== 'protected'
      || page !== 'studio'
      || !WORKFLOW_ID_PATTERN.test(workflowId)
      || routeSearch !== `?workflowId=${workflowId}`
    ) {
      return fallback
    }
  }

  const basePath = page === 'studio' ? '/' : `/${page}`
  const fullPath = page === 'studio' && workflowId
    ? `${basePath}?workflowId=${encodeURIComponent(workflowId)}`
    : basePath

  return {
    kind,
    page,
    workflowId,
    fullPath,
  }
}

function isSupportedProtectedPath(pathname) {
  if (pathname === '/') return true
  return /^\/[^/]+$/.test(pathname)
    && PROTECTED_PAGES.includes(pathname.slice(1))
}

function isValidProtectedSearch(search, pathname) {
  if (!search) return true
  if (pathname !== '/' && pathname !== '/studio') return false
  const workflowId = search.startsWith('?workflowId=')
    ? search.slice('?workflowId='.length)
    : ''
  return WORKFLOW_ID_PATTERN.test(workflowId)
    && search === `?workflowId=${workflowId}`
}

export function sanitizeIntendedDestination(intendedDestination) {
  if (typeof intendedDestination !== 'string' || !intendedDestination) {
    return '/'
  }
  if (
    !intendedDestination.startsWith('/')
    || intendedDestination.startsWith('//')
    || intendedDestination.includes('\\')
    || intendedDestination.endsWith('?')
    || intendedDestination.endsWith('#')
    || containsControlCharacters(intendedDestination)
  ) {
    return '/'
  }

  try {
    const parsedUrl = new URL(intendedDestination, 'https://orqen.invalid')
    if (
      parsedUrl.origin !== 'https://orqen.invalid'
      || parsedUrl.username
      || parsedUrl.password
    ) {
      return '/'
    }

    const pathname = parsedUrl.pathname
    const rawPathname = intendedDestination.split(/[?#]/, 1)[0]
    if (
      pathname !== rawPathname
      || !isSupportedProtectedPath(pathname)
      || !isValidProtectedSearch(parsedUrl.search, pathname)
    ) {
      return '/'
    }

    if (
      parsedUrl.hash
      && (pathname !== '/'
        || !/^#\/(?:studio|overview|workflows|runs|connections|templates|settings)$/.test(parsedUrl.hash))
    ) {
      return '/'
    }

    const parsedLocation = parseAppLocation(pathname, parsedUrl.search, parsedUrl.hash)
    if (parsedLocation.kind !== 'protected') {
      return '/'
    }
    return parsedLocation.fullPath
  } catch {
    return '/'
  }
}

export function resolveLogoutOutcome(response, error = null) {
  if (!error && response?.revocationConfirmed === true) {
    return { serverConfirmed: true, notice: '' }
  }
  return {
    serverConfirmed: false,
    notice: isNetworkFailure(error)
      ? `${LOGOUT_UNCONFIRMED_NOTICE} ${NETWORK_ERROR_MESSAGE}`
      : LOGOUT_UNCONFIRMED_NOTICE,
  }
}

export function resolveProtectedRedirect({
  authStatus,
  pathname = '/',
  search = '',
  hash = '',
  intendedDestination = null,
}) {
  const parsed = parseAppLocation(pathname, search, hash)
  const safeIntendedDestination = intendedDestination
    ? sanitizeIntendedDestination(intendedDestination)
    : null

  if (authStatus === 'loading') {
    return {
      action: 'wait',
      parsed,
      targetUrl: null,
      nextIntendedDestination: safeIntendedDestination,
    }
  }

  if (authStatus === 'unauthenticated') {
    if (parsed.kind === 'auth') {
      return {
        action: 'render-auth',
        parsed,
        targetUrl: null,
        nextIntendedDestination: safeIntendedDestination,
      }
    }
    return {
      action: 'redirect',
      parsed,
      targetUrl: '/login',
      nextIntendedDestination: parsed.fullPath,
    }
  }

  if (parsed.kind === 'auth') {
    const destination = safeIntendedDestination || '/'
    return {
      action: 'redirect',
      parsed,
      targetUrl: destination,
      nextIntendedDestination: null,
    }
  }

  return {
    action: 'render-workspace',
    parsed,
    targetUrl: null,
    nextIntendedDestination: null,
  }
}

export async function getCurrentUser() {
  const data = await apiRequest('/api/auth/me', {
    method: 'GET',
    notifyOnUnauthorized: false,
  })
  return data.user
}

export async function signup({ name, email, password }) {
  const data = await apiRequest('/api/auth/signup', {
    method: 'POST',
    notifyOnUnauthorized: false,
    body: JSON.stringify({
      name: String(name || '').trim(),
      email: String(email || '').trim().toLowerCase(),
      password: String(password || ''),
    }),
  })
  return data.user
}

export async function login({ email, password }) {
  const data = await apiRequest('/api/auth/login', {
    method: 'POST',
    notifyOnUnauthorized: false,
    body: JSON.stringify({
      email: String(email || '').trim().toLowerCase(),
      password: String(password || ''),
    }),
  })
  return data.user
}

export async function logout() {
  return apiRequest('/api/auth/logout', {
    method: 'POST',
    notifyOnUnauthorized: false,
  })
}

export async function logoutWithOutcome() {
  try {
    const response = await logout()
    return resolveLogoutOutcome(response)
  } catch (error) {
    return resolveLogoutOutcome(null, error)
  }
}
