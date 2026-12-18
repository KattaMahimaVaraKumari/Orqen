import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ApiError,
  apiRequest,
  setUnauthorizedHandler,
} from '../src/services/apiClient.js'
import {
  formatFriendlyAuthError,
  getCurrentUser,
  LOGOUT_UNCONFIRMED_NOTICE,
  login,
  logoutWithOutcome,
  MAX_EMAIL_LENGTH,
  NETWORK_ERROR_MESSAGE,
  parseAppLocation,
  resolveLogoutOutcome,
  resolveProtectedRedirect,
  sanitizeIntendedDestination,
  signup,
  validateEmailInput,
  validateNameInput,
  validatePasswordInput,
} from '../src/services/authApi.js'
import { listWorkflows } from '../src/services/workflowApi.js'
import { createSessionHydrator } from '../src/context/sessionHydration.js'

const VALID_WORKFLOW_ID = '507f1f77bcf86cd799439011'

function mockFetchOnce({ status = 200, body = {}, ok = status >= 200 && status < 300 }) {
  const calls = []
  const previousFetch = globalThis.fetch

  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    return {
      ok,
      status,
      async json() {
        return body
      },
    }
  }

  return {
    calls,
    restore() {
      globalThis.fetch = previousFetch
    },
  }
}

test('apiRequest always includes credentials and does not retry on failure', async () => {
  const mock = mockFetchOnce({
    status: 500,
    body: { success: false, message: 'Server error' },
  })
  try {
    await assert.rejects(
      () => apiRequest('/api/test', { method: 'GET' }),
      (error) => {
        assert.ok(error instanceof ApiError)
        assert.equal(error.status, 500)
        assert.equal(error.message, 'Server error')
        return true
      }
    )
    assert.equal(mock.calls.length, 1)
    assert.equal(mock.calls[0].options.credentials, 'include')
  } finally {
    mock.restore()
  }
})

test('protected workflow API triggers unauthorized handler on expired-session 401', async () => {
  let unauthorizedTriggered = 0
  const unregister = setUnauthorizedHandler(() => {
    unauthorizedTriggered += 1
  })
  const mock = mockFetchOnce({
    status: 401,
    body: { success: false, message: 'Authentication required.' },
  })

  try {
    await assert.rejects(
      () => listWorkflows(),
      (error) => error instanceof ApiError && error.status === 401
    )
    assert.equal(unauthorizedTriggered, 1)
    assert.equal(mock.calls.length, 1)
    assert.equal(mock.calls[0].options.credentials, 'include')
  } finally {
    unregister()
    mock.restore()
  }
})

test('getCurrentUser hydrates user on 200 and throws 401 without triggering global logout loop', async () => {
  let unauthorizedTriggered = 0
  const unregister = setUnauthorizedHandler(() => {
    unauthorizedTriggered += 1
  })

  const okMock = mockFetchOnce({
    status: 200,
    body: { success: true, user: { id: 'u1', name: 'Alice', email: 'alice@example.com' } },
  })
  try {
    const user = await getCurrentUser()
    assert.deepEqual(user, { id: 'u1', name: 'Alice', email: 'alice@example.com' })
    assert.equal(okMock.calls[0].url, '/api/auth/me')
    assert.equal(okMock.calls[0].options.credentials, 'include')
  } finally {
    okMock.restore()
  }

  const unauthMock = mockFetchOnce({
    status: 401,
    body: { success: false, message: 'Authentication required.' },
  })
  try {
    await assert.rejects(
      () => getCurrentUser(),
      (error) => error instanceof ApiError && error.status === 401
    )
    assert.equal(unauthorizedTriggered, 0)
  } finally {
    unregister()
    unauthMock.restore()
  }
})

test('signup normalizes payload, sets cookie credentials, and surfaces backend errors', async () => {
  const successMock = mockFetchOnce({
    status: 201,
    body: { success: true, user: { id: 'u2', name: 'Alex Morgan', email: 'alex@example.com' } },
  })
  try {
    const user = await signup({
      name: '  Alex Morgan  ',
      email: '  ALEX@Example.com ',
      password: 'Password123!',
    })
    assert.equal(user.email, 'alex@example.com')
    assert.equal(successMock.calls.length, 1)
    assert.equal(successMock.calls[0].options.credentials, 'include')
    assert.deepEqual(JSON.parse(successMock.calls[0].options.body), {
      name: 'Alex Morgan',
      email: 'alex@example.com',
      password: 'Password123!',
    })
  } finally {
    successMock.restore()
  }

  const conflictMock = mockFetchOnce({
    status: 409,
    body: { success: false, message: 'An account with this email already exists.' },
  })
  try {
    await assert.rejects(
      () => signup({ name: 'Alex', email: 'alex@example.com', password: 'Password123!' }),
      (error) => error instanceof ApiError && error.status === 409
    )
    assert.equal(conflictMock.calls.length, 1)
  } finally {
    conflictMock.restore()
  }
})

test('login never retries or invokes global unauthorized handler on invalid credentials', async () => {
  let unauthorizedTriggered = 0
  const unregister = setUnauthorizedHandler(() => {
    unauthorizedTriggered += 1
  })
  const failMock = mockFetchOnce({
    status: 401,
    body: { success: false, message: 'Invalid email or password.' },
  })

  try {
    await assert.rejects(
      () => login({ email: '  USER@Example.com ', password: 'wrong-password' }),
      (error) => error instanceof ApiError && error.status === 401 && error.message === 'Invalid email or password.'
    )
    assert.equal(failMock.calls.length, 1)
    assert.equal(failMock.calls[0].options.credentials, 'include')
    assert.equal(unauthorizedTriggered, 0)
  } finally {
    unregister()
    failMock.restore()
  }
})

test('logout calls POST /api/auth/logout with credentials included', async () => {
  const mock = mockFetchOnce({
    status: 200,
    body: {
      success: true,
      revocationConfirmed: true,
      sessionRevoked: true,
      message: 'Logged out successfully.',
    },
  })
  try {
    const outcome = await logoutWithOutcome()
    assert.equal(outcome.serverConfirmed, true)
    assert.equal(outcome.notice, '')
    assert.equal(mock.calls[0].url, '/api/auth/logout')
    assert.equal(mock.calls[0].options.method, 'POST')
    assert.equal(mock.calls[0].options.credentials, 'include')
  } finally {
    mock.restore()
  }
})

test('client form validation enforces required fields and signup password length', () => {
  assert.notEqual(validateNameInput('   '), '')
  assert.equal(validateNameInput('Alex Morgan'), '')
  assert.notEqual(validateEmailInput('not-an-email'), '')
  assert.equal(validateEmailInput('alex@example.com'), '')
  assert.notEqual(validatePasswordInput('short', { requireComplexity: true }), '')
  assert.equal(validatePasswordInput('longenough123', { requireComplexity: true }), '')
  assert.equal(validatePasswordInput('any', { requireComplexity: false }), '')
})

test('email validation matches the 254 character backend limit', () => {
  const atExample = '@example.com'
  const validEmail = `${'a'.repeat(MAX_EMAIL_LENGTH - atExample.length)}${atExample}`
  const tooLongEmail = `${validEmail}a`

  assert.equal(validEmail.length, 254)
  assert.equal(tooLongEmail.length, 255)
  assert.equal(validateEmailInput(validEmail), '')
  assert.equal(validateEmailInput(`  ${validEmail}  `), '')
  assert.equal(validateEmailInput(tooLongEmail), 'Enter a valid email address.')
})

test('authentication network errors use a friendly connection message', () => {
  assert.equal(
    formatFriendlyAuthError(new TypeError('Failed to fetch'), 'Unable to sign in. Please try again.'),
    NETWORK_ERROR_MESSAGE
  )
  assert.equal(
    formatFriendlyAuthError(new ApiError('socket hang up', 0), 'Unable to sign in. Please try again.'),
    NETWORK_ERROR_MESSAGE
  )
  assert.equal(
    formatFriendlyAuthError(new Error('Network request failed'), 'Unable to sign in. Please try again.'),
    NETWORK_ERROR_MESSAGE
  )
  assert.equal(
    formatFriendlyAuthError(
      new ApiError('Invalid email or password.', 401),
      'Unable to sign in. Please try again.'
    ),
    'Invalid email or password.'
  )
  assert.equal(formatFriendlyAuthError(new Error('   '), 'Unable to create your account. Please try again.'), 'Unable to create your account. Please try again.')
})

test('auth requests hide raw browser network errors', async () => {
  const previousFetch = globalThis.fetch
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch: private host detail') }

  try {
    for (const request of [
      () => login({ email: 'alex@example.com', password: 'password' }),
      () => signup({ name: 'Alex', email: 'alex@example.com', password: 'Password123!' }),
      () => getCurrentUser(),
    ]) {
      await assert.rejects(request, (error) => {
        assert.ok(error instanceof ApiError)
        assert.equal(error.status, 0)
        assert.equal(error.message, NETWORK_ERROR_MESSAGE)
        assert.equal(error.message.includes('private host detail'), false)
        return true
      })
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('failed logout resolves as unconfirmed without leaking the browser error', async () => {
  const previousFetch = globalThis.fetch
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch: private host detail') }

  try {
    const outcome = await logoutWithOutcome()
    assert.equal(outcome.serverConfirmed, false)
    assert.ok(outcome.notice.startsWith(LOGOUT_UNCONFIRMED_NOTICE))
    assert.ok(outcome.notice.includes(NETWORK_ERROR_MESSAGE))
    assert.equal(outcome.notice.includes('private host detail'), false)
    assert.equal(/success|logged out successfully/i.test(outcome.notice), false)
  } finally {
    globalThis.fetch = previousFetch
  }

  const confirmed = resolveLogoutOutcome({ revocationConfirmed: true })
  assert.equal(confirmed.serverConfirmed, true)
  assert.equal(confirmed.notice, '')
})

test('logout response must explicitly confirm revocation', async () => {
  const mock = mockFetchOnce({
    status: 200,
    body: { success: true, message: 'Logged out successfully.' },
  })
  try {
    const outcome = await logoutWithOutcome()
    assert.equal(outcome.serverConfirmed, false)
    assert.equal(outcome.notice, LOGOUT_UNCONFIRMED_NOTICE)
  } finally {
    mock.restore()
  }
})

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

test('session hydration ignores a response delayed across successful login', async () => {
  const pendingRequest = deferred()
  const state = []
  const hydrator = createSessionHydrator({
    getCurrentUser: () => pendingRequest.promise,
    onStart: () => state.push('loading'),
    onSuccess: (user) => state.push(`hydrated:${user.id}`),
    onFailure: () => state.push('hydration-failed'),
  })

  const hydration = hydrator.hydrate()
  hydrator.invalidate()
  state.push('login:authenticated')
  pendingRequest.resolve({ id: 'stale-user' })
  await hydration

  assert.deepEqual(state, ['loading', 'login:authenticated'])
})

test('session hydration ignores a response delayed across logout', async () => {
  const pendingRequest = deferred()
  const state = []
  const hydrator = createSessionHydrator({
    getCurrentUser: () => pendingRequest.promise,
    onStart: () => state.push('loading'),
    onSuccess: (user) => state.push(`hydrated:${user.id}`),
    onFailure: () => state.push('hydration-failed'),
  })

  const hydration = hydrator.hydrate()
  hydrator.invalidate()
  state.push('logout:unauthenticated')
  pendingRequest.resolve({ id: 'stale-user' })
  await hydration

  assert.deepEqual(state, ['loading', 'logout:unauthenticated'])
})

test('overlapping session hydration calls share one request', async () => {
  const pendingRequest = deferred()
  let requestCount = 0
  const hydratedUsers = []
  const hydrator = createSessionHydrator({
    getCurrentUser: () => {
      requestCount += 1
      return pendingRequest.promise
    },
    onStart: () => {},
    onSuccess: (user) => hydratedUsers.push(user),
    onFailure: () => {},
  })

  const firstHydration = hydrator.hydrate()
  const secondHydration = hydrator.hydrate()
  assert.equal(firstHydration, secondHydration)
  await Promise.resolve()
  assert.equal(requestCount, 1)

  pendingRequest.resolve({ id: 'current-user' })
  await Promise.all([firstHydration, secondHydration])
  assert.deepEqual(hydratedUsers, [{ id: 'current-user' }])
})

test('session hydration accepts the initial user and allows a retry after 503', async () => {
  let requestCount = 0
  const hydratedUsers = []
  const failures = []
  const hydrator = createSessionHydrator({
    getCurrentUser: async () => {
      requestCount += 1
      if (requestCount === 1) throw new ApiError('Unavailable', 503)
      return { id: 'current-user' }
    },
    onStart: () => {},
    onSuccess: (user) => hydratedUsers.push(user),
    onFailure: (error) => failures.push(error.status),
  })

  await hydrator.hydrate()
  await hydrator.hydrate()

  assert.equal(requestCount, 2)
  assert.deepEqual(failures, [503])
  assert.deepEqual(hydratedUsers, [{ id: 'current-user' }])
})

test('session hydration sets the authenticated user on a normal initial response', async () => {
  const hydratedUsers = []
  const hydrator = createSessionHydrator({
    getCurrentUser: async () => ({ id: 'initial-user' }),
    onStart: () => {},
    onSuccess: (user) => hydratedUsers.push(user),
    onFailure: () => assert.fail('Initial hydration should not fail'),
  })

  const result = await hydrator.hydrate()

  assert.deepEqual(result, { status: 'success', user: { id: 'initial-user' } })
  assert.deepEqual(hydratedUsers, [{ id: 'initial-user' }])
})

test('protected redirects reject malformed, external, and unsupported destinations', () => {
  const unsafeDestinations = [
    'https://evil.example/workflows',
    '//evil.example/workflows',
    '///evil.example/workflows',
    '/\\evil.example',
    'javascript:alert(1)',
    '/workflows/extra',
    '/workflows/',
    '/a/../workflows',
    '/%2e%2e/workflows',
    '/billing',
    '/login',
    '/%00/overview',
    '/runs?next=//evil.example',
    '/?workflowId=not-a-workflow-id',
    '/?workflowId=507f1f77bcf86cd799439011&workflowId=507f1f77bcf86cd799439012',
    '/?workflowId=507f1f77bcf86cd799439011#section',
    '/workflows#settings',
  ]

  for (const destination of unsafeDestinations) {
    assert.equal(sanitizeIntendedDestination(destination), '/')
    const redirected = resolveProtectedRedirect({
      authStatus: 'authenticated',
      pathname: '/login',
      intendedDestination: destination,
    })
    assert.equal(redirected.action, 'redirect')
    assert.equal(redirected.targetUrl, '/')
  }

  assert.equal(sanitizeIntendedDestination('/runs'), '/runs')
  assert.equal(sanitizeIntendedDestination(`/?workflowId=${VALID_WORKFLOW_ID}`), `/?workflowId=${VALID_WORKFLOW_ID}`)
  assert.equal(
    sanitizeIntendedDestination(`/studio?workflowId=${VALID_WORKFLOW_ID}`),
    `/?workflowId=${VALID_WORKFLOW_ID}`
  )
  assert.equal(sanitizeIntendedDestination('/#/connections'), '/connections')

  const studioRedirect = resolveProtectedRedirect({
    authStatus: 'authenticated',
    pathname: '/signup',
    intendedDestination: `/studio?workflowId=${VALID_WORKFLOW_ID}`,
  })
  assert.equal(studioRedirect.targetUrl, `/?workflowId=${VALID_WORKFLOW_ID}`)
})

test('protected routing waits during hydration, captures destination for login, and restores destination after login', () => {
  const loadingState = resolveProtectedRedirect({
    authStatus: 'loading',
    pathname: '/overview',
  })
  assert.equal(loadingState.action, 'wait')

  const unauthProtected = resolveProtectedRedirect({
    authStatus: 'unauthenticated',
    pathname: '/',
    search: `?workflowId=${VALID_WORKFLOW_ID}`,
  })
  assert.equal(unauthProtected.action, 'redirect')
  assert.equal(unauthProtected.targetUrl, '/login')
  assert.equal(unauthProtected.nextIntendedDestination, `/?workflowId=${VALID_WORKFLOW_ID}`)

  const unauthSignup = resolveProtectedRedirect({
    authStatus: 'unauthenticated',
    pathname: '/signup',
    intendedDestination: '/runs',
  })
  assert.equal(unauthSignup.action, 'render-auth')
  assert.equal(unauthSignup.parsed.page, 'signup')
  assert.equal(unauthSignup.nextIntendedDestination, '/runs')

  const authRedirectFromLogin = resolveProtectedRedirect({
    authStatus: 'authenticated',
    pathname: '/login',
    intendedDestination: '/runs',
  })
  assert.equal(authRedirectFromLogin.action, 'redirect')
  assert.equal(authRedirectFromLogin.targetUrl, '/runs')
  assert.equal(authRedirectFromLogin.nextIntendedDestination, null)

  const authWorkspace = resolveProtectedRedirect({
    authStatus: 'authenticated',
    pathname: '/workflows',
  })
  assert.equal(authWorkspace.action, 'render-workspace')
  assert.equal(authWorkspace.parsed.page, 'workflows')

  assert.equal(parseAppLocation('/', '', '#/runs').page, 'runs')

  const malformedCurrentPath = resolveProtectedRedirect({
    authStatus: 'authenticated',
    pathname: '/workflows/extra',
  })
  assert.equal(malformedCurrentPath.action, 'render-workspace')
  assert.equal(malformedCurrentPath.parsed.page, 'studio')
  assert.equal(malformedCurrentPath.parsed.fullPath, '/')

  const invalidCurrentWorkflowId = resolveProtectedRedirect({
    authStatus: 'authenticated',
    pathname: '/',
    search: '?workflowId=attacker-controlled',
  })
  assert.equal(invalidCurrentWorkflowId.parsed.page, 'studio')
  assert.equal(invalidCurrentWorkflowId.parsed.workflowId, null)

  const unsafeStoredDestination = resolveProtectedRedirect({
    authStatus: 'unauthenticated',
    pathname: '/login',
    intendedDestination: '//evil.example/workflows',
  })
  assert.equal(unsafeStoredDestination.nextIntendedDestination, '/')
})
