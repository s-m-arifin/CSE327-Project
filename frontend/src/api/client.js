/**
 * Front-end API layer.
 *
 *  - SINGLETON : `ApiClient.instance()` – one client (one token, one cache) for the app.
 *  - STRATEGY  : the client delegates the actual I/O to an interchangeable
 *                transport: `HttpTransport` (Django REST API) or
 *                `LocalTransport` (in-browser demo backend, used for the phone demo).
 *  - PROXY     : `CachingTransportProxy` sits in front of the transport and
 *                caches rarely-changing GET requests (e.g. /meta/).
 *  - OBSERVER  : components subscribe to auth changes (login / logout).
 */
import { Emitter } from '../lib/emitter.js'
import { storage } from '../lib/storage.js'

export class ApiError extends Error {
  constructor(status, data) {
    super(ApiError.message(data) || `Request failed (${status})`)
    this.status = status
    this.data = data
  }
  static message(data) {
    if (!data) return ''
    if (typeof data === 'string') return data
    if (data.detail) return data.detail
    const first = Object.entries(data)[0]
    if (!first) return ''
    const [field, val] = first
    const msg = Array.isArray(val) ? val[0] : typeof val === 'object' ? ApiError.message(val) : val
    return field === 'non_field_errors' ? msg : `${field.replace(/_/g, ' ')}: ${msg}`
  }
}

/* ---------- Strategy #1: real Django backend ---------- */
export class HttpTransport {
  constructor(base = import.meta.env.VITE_API_URL || '/api') {
    this.base = base.replace(/\/$/, '')
  }
  async request(method, path, body, token) {
    const headers = {}
    if (token) headers.Authorization = `Bearer ${token}`
    let payload
    if (body instanceof FormData) payload = body
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      payload = JSON.stringify(body)
    }
    const [p, q] = path.split('?')
    const url = `${this.base}/${p.replace(/^\//, '').replace(/\/?$/, '/')}${q ? `?${q}` : ''}`
    const res = await fetch(url, { method, headers, body: payload })
    const text = await res.text()
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { data = text }
    if (!res.ok) throw new ApiError(res.status, data)
    return data
  }
}

/* ---------- Proxy: transparent GET cache ---------- */
export class CachingTransportProxy {
  constructor(real, cacheable = [/^\/?meta/]) {
    this.real = real
    this.cacheable = cacheable
    this.cache = new Map()
  }
  async request(method, path, body, token) {
    if (method !== 'GET') {
      // any write may change reference data -> invalidate
      if (/areas|categories|routes/.test(path)) this.cache.clear()
      return this.real.request(method, path, body, token)
    }
    if (!this.cacheable.some((re) => re.test(path))) return this.real.request(method, path, body, token)
    if (!this.cache.has(path)) {
      this.cache.set(path, this.real.request(method, path, body, token).catch((e) => {
        this.cache.delete(path)
        throw e
      }))
    }
    return this.cache.get(path)
  }
  clear() { this.cache.clear() }
}

const TOKEN_KEY = 'seekdest-auth'

/* ---------- Singleton client ---------- */
export class ApiClient {
  static #instance = null

  static instance() {
    if (!ApiClient.#instance) ApiClient.#instance = new ApiClient()
    return ApiClient.#instance
  }

  constructor() {
    if (ApiClient.#instance) throw new Error('Use ApiClient.instance()')
    this.authEvents = new Emitter()
    this.mode = import.meta.env.VITE_DATA_MODE === 'local' ? 'local' : 'http'
    this.transport = null
    const saved = JSON.parse(storage.get(TOKEN_KEY) || 'null')
    this.token = saved?.access || null
    this.user = saved?.user || null
  }

  async ready() {
    if (this.transport) return
    let real
    if (this.mode === 'local') {
      const { LocalTransport } = await import('./localTransport.js')
      real = new LocalTransport()
    } else {
      real = new HttpTransport()
    }
    this.transport = new CachingTransportProxy(real)
  }

  setTransport(transport) { this.transport = new CachingTransportProxy(transport) }

  async request(method, path, body) {
    await this.ready()
    try {
      return await this.transport.request(method, path, body, this.token)
    } catch (e) {
      if (e.status === 401 && this.token) {
        this.setSession(null)
      }
      throw e
    }
  }

  get(p) { return this.request('GET', p) }
  post(p, b = {}) { return this.request('POST', p, b) }
  patch(p, b) { return this.request('PATCH', p, b) }
  del(p) { return this.request('DELETE', p) }

  setSession(session) {
    this.token = session?.access || null
    this.user = session?.user || null
    if (session) storage.set(TOKEN_KEY, JSON.stringify({ access: this.token, user: this.user }))
    else storage.remove(TOKEN_KEY)
    this.authEvents.emit('change', this.user)
  }

  async login(email, password) {
    const s = await this.post('/auth/login', { email, password })
    this.setSession(s)
    return s.user
  }
  async register(name, email, password) {
    const s = await this.post('/auth/register', { name, email, password })
    this.setSession(s)
    return s.user
  }
  logout() { this.setSession(null) }
  async refreshMe() {
    if (!this.token) return null
    try {
      const me = await this.get('/auth/me')
      this.user = me
      storage.set(TOKEN_KEY, JSON.stringify({ access: this.token, user: me }))
      this.authEvents.emit('change', me)
      return me
    } catch { return null }
  }
}

export const api = ApiClient.instance()

export const qs = (params) => {
  const s = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => { if (v !== '' && v != null) s.set(k, v) })
  const str = s.toString()
  return str ? `?${str}` : ''
}
