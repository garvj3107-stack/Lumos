const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

let runToken: string | null = null
let bootstrapPromise: Promise<string | null> | null = null

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE}${normalized}`
}

export function mediaUrl(path: string): string {
  return apiUrl(path)
}

export async function ensureBootstrap(): Promise<string | null> {
  if (runToken) return runToken
  if (!bootstrapPromise) {
    bootstrapPromise = fetch(apiUrl('/api/v1/bootstrap'), { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) return null
        const data = await res.json().catch(() => ({}))
        if (typeof data?.token === 'string') {
          runToken = data.token
        }
        return runToken
      })
      .catch(() => null)
      .finally(() => {
        bootstrapPromise = null
      })
  }
  return bootstrapPromise
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = await ensureBootstrap()
  const headers = new Headers(init?.headers)
  if (token && !headers.has('X-Lumos-Token')) {
    headers.set('X-Lumos-Token', token)
  }
  let response = await fetch(apiUrl(path), {
    ...init,
    credentials: 'include',
    headers,
  })
  if (response.status === 401) {
    runToken = null
    const freshToken = await ensureBootstrap()
    if (freshToken) {
      headers.set('X-Lumos-Token', freshToken)
    }
    response = await fetch(apiUrl(path), {
      ...init,
      credentials: 'include',
      headers,
    })
  }
  return response
}
