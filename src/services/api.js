const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001/api'

async function request(path, options = {}) {
  let response
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
      body: options.body ? (isFormData ? options.body : JSON.stringify(options.body)) : undefined,
    })
  } catch {
    throw new Error(
      `Cannot reach the PathSprout API at ${API_BASE}. Start the backend and check its configured CORS origin.`,
    )
  }

  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/me' && path !== '/auth/login' && path !== '/auth/register') {
      window.dispatchEvent(new Event('jobtrail:session-expired'))
    }
    const error = new Error(result.error || 'The request could not be completed')
    error.status = response.status
    throw error
  }
  return result.data
}

async function requestFile(path) {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, { credentials: 'include' })
  } catch {
    throw new Error(
      `Cannot reach the PathSprout API at ${API_BASE}. Start the backend and check its configured CORS origin.`,
    )
  }

  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    if (response.status === 401) window.dispatchEvent(new Event('jobtrail:session-expired'))
    const error = new Error(result.error || 'The file could not be loaded')
    error.status = response.status
    throw error
  }
  return response.blob()
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body }),
  upload: (path, formData) => request(path, { method: 'POST', body: formData }),
  put: (path, body) => request(path, { method: 'PUT', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  delete: (path) => request(path, { method: 'DELETE' }),
  getFile: requestFile,
}
