export class ApiError extends Error {
  constructor(message, status = 500, data = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

let unauthorizedHandler = null

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null
    }
  }
}

export async function apiRequest(path, options = {}) {
  const {
    notifyOnUnauthorized = true,
    headers = {},
    ...fetchOptions
  } = options

  let response
  try {
    response = await fetch(path, {
      ...fetchOptions,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
    })
  } catch {
    throw new ApiError(
      'Unable to connect. Please check your internet connection and try again.',
      0,
      null
    )
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    if (response.status === 401 && notifyOnUnauthorized && unauthorizedHandler) {
      unauthorizedHandler()
    }
    throw new ApiError(
      data?.message || `Request failed (${response.status})`,
      response.status,
      data
    )
  }

  if (!data) {
    throw new ApiError('The server returned an invalid response', response.status, null)
  }

  return data
}
