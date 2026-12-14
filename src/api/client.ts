/**
 * Transport layer. Today it runs mock handlers in-process; later this file
 * becomes the real HTTP client (fetch/axios with the same ApiError shape),
 * and screens do not change.
 */

export interface FieldErrors {
  [field: string]: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fieldErrors?: FieldErrors
  /** Extra data for the screen, e.g. the possible duplicate patients. */
  readonly details?: unknown

  constructor(status: number, code: string, message: string, fieldErrors?: FieldErrors, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors
    this.details = details
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError

/** Equivalent of the Authorization header. Set by the session store. */
let authToken: string | null = null
export function setAuthToken(token: string | null) {
  authToken = token
}
export function getAuthToken() {
  return authToken
}

/**
 * "See as this user": the admin's requests are answered with another user's
 * permissions, read-only. Equivalent of an X-View-As header.
 */
let viewAsUserId: string | null = null
export function setViewAs(userId: string | null) {
  viewAsUserId = userId
}
export function getViewAs() {
  return viewAsUserId
}

const isTest = import.meta.env.MODE === 'test'

function latency(min = 150, max = 400): Promise<void> {
  if (isTest) return Promise.resolve()
  const ms = min + Math.random() * (max - min)
  return new Promise((r) => setTimeout(r, ms))
}

/**
 * Run a mock handler like a network call: async, with latency, and returning a
 * deep copy so screens can never mutate the store by accident.
 *
 * Stage 6 is migrating api/*.ts files, one area at a time, off this and onto `request()` below.
 * Any api file not yet migrated still imports this (via _server.ts's `endpoint()`), so it stays
 * until the last one (Stage 6g) is converted.
 */
export async function mockRequest<T>(handler: () => T): Promise<T> {
  await latency()
  const result = handler()
  return result === undefined ? result : structuredClone(result)
}

/** Key the mock store is saved under; screens listen for changes to it (cross-tab sync). */
export { DB_STORAGE_KEY as DB_STORAGE_KEY_PUBLIC } from '@/mock/db'

/**
 * Base URL of the backend, including its global prefix. In production the frontend and API share
 * an origin: Vercel rewrites /api/* to the Render server (vercel.json), so the default is the
 * relative /api/v1. Local development talks to the API on its own port. VITE_API_BASE_URL
 * overrides either default.
 */
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? 'http://localhost:3000/api/v1' : '/api/v1')

/**
 * Renews the bearer token from the refresh cookie. Registered by the session store, so this file
 * does not import it. Returns the new token, or null when there is no valid session.
 */
let refresher: (() => Promise<string | null>) | null = null
export function setSessionRefresher(fn: (() => Promise<string | null>) | null) {
  refresher = fn
}
let refreshing: Promise<string | null> | null = null
/**
 * One renewal at a time: concurrent requests that all got 401 share the same refresh call.
 * A request sent with a token that has since been replaced (a new login, another renewal) just
 * retries with the current one: its 401 says nothing about the session in use now, and must not
 * end it.
 */
function renewSession(sentWith: string | null): Promise<string | null> {
  const current = getAuthToken()
  if (current && current !== sentWith) return Promise.resolve(current)
  if (!refresher) return Promise.resolve(null)
  refreshing ??= refresher().finally(() => {
    refreshing = null
  })
  return refreshing
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
}

/**
 * The real HTTP client: every migrated api/*.ts function calls this instead of `mockRequest`.
 * Sends the bearer token and, in "See as this user" mode, X-View-As, exactly like the mock's
 * `_server.ts#authenticate()` read them from this module's own state — only now as headers on
 * an actual (or, in tests, MSW-intercepted) request. Parses the backend's {code, message,
 * fieldErrors, details} error body into the same ApiError every screen already handles.
 */
const SESSION_ENDED_CODES = new Set(['unauthenticated', 'session_expired'])
/** True when a 401 is the backend saying the session is gone (not a wrong PIN or password). */
async function isSessionEnded(res: Response): Promise<boolean> {
  try {
    const body = (await res.clone().json()) as { code?: unknown }
    return typeof body.code === 'string' && SESSION_ENDED_CODES.has(body.code)
  } catch {
    return false
  }
}

export async function request<T>(path: string, options: RequestOptions = {}, retried = false): Promise<T> {
  const headers: Record<string, string> = {}
  // A FormData body (file upload) sets its own multipart content type.
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData
  if (options.body !== undefined && !isForm) headers['content-type'] = 'application/json'
  const token = getAuthToken()
  if (token) headers['authorization'] = `Bearer ${token}`
  const viewAs = getViewAs()
  if (viewAs) headers['x-view-as'] = viewAs

  let res: Response
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      // Sends the HttpOnly refresh cookie (same-origin in production; cross-origin in local dev).
      credentials: 'include',
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, 'network_error', 'Could not reach the server. Check your connection and try again.')
  }

  // The bearer token was rotated (another tab, or a restore) or has lapsed: renew it once from the
  // refresh cookie and retry the same request. Only the session-level 401s qualify: a wrong PIN, a
  // bad password or a wrong TOTP code is also a 401 but says nothing about the session. Auth routes
  // are excluded so a failed refresh cannot loop.
  if (res.status === 401 && !retried && !path.startsWith('/auth/') && (await isSessionEnded(res))) {
    const renewed = await renewSession(token)
    if (renewed) return request<T>(path, options, true)
  }

  if (res.status === 204) return undefined as T
  const text = await res.text()
  // An empty-but-ok (2xx) body means "nothing here" (e.g. no vitals yet, nobody left in the
  // queue) — Nest's Express adapter sends a bodyless response for a handler that resolves to
  // `null`, the same as it does for `undefined`, rather than a literal "null" JSON body. Treat
  // it as `null`, not `undefined`: every api/*.ts function typed `T | null` expects that, and
  // TanStack Query throws if a query function resolves to `undefined`.
  const data: unknown = text ? JSON.parse(text) : null
  if (!res.ok) {
    const body = (data ?? {}) as { code?: string; message?: string; fieldErrors?: FieldErrors; details?: unknown }
    throw new ApiError(res.status, body.code ?? 'unknown', body.message ?? 'Something went wrong. Please try again.', body.fieldErrors, body.details)
  }
  return data as T
}

/** A file the API serves (a patient's photo or document), as a Blob, with the same auth as request(). */
export async function requestBlob(path: string, retried = false): Promise<Blob> {
  const headers: Record<string, string> = {}
  const token = getAuthToken()
  if (token) headers['authorization'] = `Bearer ${token}`
  const viewAs = getViewAs()
  if (viewAs) headers['x-view-as'] = viewAs
  let res: Response
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { headers, credentials: 'include' })
  } catch {
    throw new ApiError(0, 'network_error', 'Could not reach the server. Check your connection and try again.')
  }
  if (res.status === 401 && !retried && (await isSessionEnded(res))) {
    const renewed = await renewSession(token)
    if (renewed) return requestBlob(path, true)
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { code?: string; message?: string }
    throw new ApiError(res.status, body.code ?? 'unknown', body.message ?? 'Could not open the file.')
  }
  return res.blob()
}
