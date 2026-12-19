/**
 * LocalTransport – a STRATEGY that implements the same REST API as the
 * Django backend, but entirely in the browser (data kept in localStorage).
 *
 * It exists so the app can be opened from a single link on a phone with no
 * server running. It mirrors the backend's design:
 *   Factory   -> reportFactory (price / fare)
 *   Decorator -> summary decorators (freshness, confidence, currency)
 *   Observer  -> bus with RatingUpdater / AdminNotifier / ContributorNotifier
 *   Strategy  -> sortStrategies for search
 */
import seed from '../../../seed/seed.json'
import { ApiError } from './client.js'
import { Emitter } from '../lib/emitter.js'
import { storage } from '../lib/storage.js'

const KEY = 'seekdest-demo-db-v1'
const PAGE = 12
const MODES = { rickshaw: 'Rickshaw', cng: 'CNG', leguna: 'Leguna', bus: 'Bus', rideshare: 'Ride-share (bike/car)', boat: 'Boat' }
const now = () => new Date().toISOString()
const daysAgo = (d) => new Date(Date.now() - d * 864e5).toISOString()
const fail = (status, data) => { throw new ApiError(status, data) }

async function hash(pw) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`seekdest:${pw}`))
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    let h = 0
    for (const c of `seekdest:${pw}`) h = (h * 31 + c.charCodeAt(0)) | 0
    return `weak${h}`
  }
}

/* ------------------------------ database ------------------------------ */
async function buildSeed() {
  const db = { seq: {}, users: [], areas: [], categories: [], places: [], reviews: [], favourites: [], photos: [],
    prices: [], routes: [], fares: [], flags: [], notifications: [], sessions: {} }
  const id = (t) => (db.seq[t] = (db.seq[t] || 0) + 1)
  for (const u of seed.users) {
    db.users.push({ id: id('users'), name: u.name, email: u.email, role: u.role, is_active: true,
      password: await hash(u.password), created_at: daysAgo(60) })
  }
  const area = {}, cat = {}
  seed.areas.forEach((n) => { const a = { id: id('areas'), name: n, city: 'Dhaka' }; db.areas.push(a); area[n] = a.id })
  seed.categories.forEach((c) => { const x = { id: id('categories'), ...c }; db.categories.push(x); cat[c.name] = x.id })
  seed.places.forEach((p, i) => {
    const pid = id('places')
    db.places.push({ id: pid, name: p.name, address: p.address, description: p.description, status: p.status,
      created_at: daysAgo(40 - i), area_id: area[p.area], category_id: cat[p.category],
      submitted_by: db.users[p.by].id, approved_by: p.status === 'approved' ? 1 : null, avg_rating: 0, review_count: 0 })
    p.prices.forEach(([item, amount, d], j) => db.prices.push({ id: id('prices'), item_name: item, amount,
      reported_at: daysAgo(d), user_id: db.users[1 + ((i + j) % 3)].id, place_id: pid }))
    p.reviews.forEach(([u, rating, comment], j) => db.reviews.push({ id: id('reviews'), rating, comment,
      created_at: daysAgo(2 + j * 3), user_id: db.users[u].id, place_id: pid }))
  })
  // Keep the original Area-based demo routes so existing demo data is preserved.
  seed.fares.forEach(([o, d, mode, reports], k) => {
    const rid = id('routes')
    db.routes.push({ id: rid, transport_mode: mode, origin_id: area[o], destination_id: area[d], created_by: 2 })
    reports.forEach(([amount, ago], j) => db.fares.push({ id: id('fares'), amount, reported_at: daysAgo(ago),
      user_id: db.users[1 + ((k + j) % 3)].id, route_id: rid }))
  })
  db.places.forEach((p) => updateRating(db, p.id))
  return db
}

function updateRating(db, placeId) {
  const rs = db.reviews.filter((r) => r.place_id === placeId)
  const p = db.places.find((x) => x.id === placeId)
  if (!p) return
  p.review_count = rs.length
  p.avg_rating = rs.length ? Math.round((rs.reduce((s, r) => s + r.rating, 0) / rs.length) * 100) / 100 : 0
}

/* ------------------------- patterns (mirrors backend) ------------------------- */
// DECORATOR
class BasicSummary {
  constructor(rows) { this.rows = rows }
  data() {
    const a = this.rows.map((r) => Number(r.amount))
    const n = a.length
    return {
      average: n ? Math.round((a.reduce((s, x) => s + x, 0) / n) * 100) / 100 : null,
      minimum: n ? Math.min(...a) : null,
      maximum: n ? Math.max(...a) : null,
      count: n,
      latest_report: n ? this.rows.map((r) => r.reported_at).sort().at(-1) : null,
    }
  }
}
class SummaryDecorator { constructor(w) { this.w = w } data() { return this.w.data() } }
class FreshnessDecorator extends SummaryDecorator {
  data() {
    const d = super.data()
    d.days_since_latest = d.latest_report ? Math.floor((Date.now() - new Date(d.latest_report)) / 864e5) : null
    d.is_stale = d.days_since_latest != null && d.days_since_latest > 90
    return d
  }
}
class ConfidenceDecorator extends SummaryDecorator {
  data() {
    const d = super.data()
    d.confidence = d.count === 0 ? 'none' : d.count < 3 ? 'low' : d.count < 8 ? 'medium' : 'high'
    return d
  }
}
class CurrencyDecorator extends SummaryDecorator {
  data() {
    const d = super.data()
    const f = (v) => (v == null ? null : `৳${Math.round(v).toLocaleString('en-IN')}`)
    d.display = { average: f(d.average), minimum: f(d.minimum), maximum: f(d.maximum) }
    return d
  }
}
const summarize = (rows) => new CurrencyDecorator(new ConfidenceDecorator(new FreshnessDecorator(new BasicSummary(rows)))).data()

// STRATEGY
const avgPrice = (db, p) => summarize(db.prices.filter((x) => x.place_id === p.id)).average
const nullsLast = (f, dir) => (a, b) => {
  const x = f(a), y = f(b)
  if (x == null && y == null) return 0
  if (x == null) return 1
  if (y == null) return -1
  return dir * (x - y)
}
const sortStrategies = {
  newest: { label: 'Newest', sort: () => (a, b) => b.created_at.localeCompare(a.created_at) },
  rating: { label: 'Top rated', sort: () => (a, b) => b.avg_rating - a.avg_rating || b.review_count - a.review_count },
  price_low: { label: 'Cheapest', sort: (db) => nullsLast((p) => avgPrice(db, p), 1) },
  price_high: { label: 'Most expensive', sort: (db) => nullsLast((p) => avgPrice(db, p), -1) },
  popular: { label: 'Most reports', sort: (db) => (a, b) => db.prices.filter((x) => x.place_id === b.id).length - db.prices.filter((x) => x.place_id === a.id).length },
  name: { label: 'Name A–Z', sort: () => (a, b) => a.name.localeCompare(b.name) },
}

// FACTORY

const reportFactory = {
  price(db, user, body) {
    const item = String(body.item_name || '').trim()

    if (!item) {
      fail(400, { item_name: ['Item name is required.'] })
    }

    const place = db.places.find(
      (p) => p.id === Number(body.place) && p.status === 'approved'
    )

    if (!place) {
      fail(400, { place: ['Place not found.'] })
    }

    const amount = positive(body.amount)

    const r = {
      id: nextId(db, 'prices'),
      item_name: item.slice(0, 120),
      amount,
      reported_at: now(),
      user_id: user.id,
      place_id: place.id,
    }

    db.prices.push(r)

    return r
  },

  fare(db, user, body) {
    if (!MODES[body.transport_mode]) {
      fail(400, {
        transport_mode: ['Choose a valid transport mode.'],
      })
    }

    const resolveEndpoint = (type, rawId, field) => {
      const id = Number(rawId)

      if (!Number.isInteger(id) || id <= 0) {
        fail(400, {
          [field]: ['Choose a valid origin or destination.'],
        })
      }

      if (type === 'area') {
        const area = db.areas.find((a) => a.id === id)

        if (!area) {
          fail(400, {
            [field]: ['Area not found.'],
          })
        }

        return {
          type: 'area',
          id,
          area_id: id,
          place_id: null,
        }
      }

      if (type === 'place') {
        const place = db.places.find(
          (p) => p.id === id && p.status === 'approved'
        )

        if (!place) {
          fail(400, {
            [field]: ['Choose a valid approved place.'],
          })
        }

        return {
          type: 'place',
          id,
          area_id: null,
          place_id: id,
        }
      }

      fail(400, {
        [`${field}_type`]: ['Choose either area or place.'],
      })
    }

    const origin = resolveEndpoint(
      body.origin_type,
      body.origin,
      'origin'
    )

    const destination = resolveEndpoint(
      body.destination_type,
      body.destination,
      'destination'
    )

    if (
      origin.type === destination.type &&
      origin.id === destination.id
    ) {
      fail(400, {
        destination: ['Origin and destination must be different.'],
      })
    }

    const amount = positive(body.amount)

    const routeFields = {
      origin_area_id: origin.area_id,
      origin_place_id: origin.place_id,
      destination_area_id: destination.area_id,
      destination_place_id: destination.place_id,
    }

    let route = db.routes.find((r) =>
      (r.origin_area_id ?? null) === routeFields.origin_area_id &&
      (r.origin_place_id ?? null) === routeFields.origin_place_id &&
      (r.destination_area_id ?? null) === routeFields.destination_area_id &&
      (r.destination_place_id ?? null) === routeFields.destination_place_id &&
      r.transport_mode === body.transport_mode
    )

    // Support older Area-to-Area demo routes.
    if (!route && origin.type === 'area' && destination.type === 'area') {
      route = db.routes.find((r) =>
        !r.origin_area_id &&
        !r.origin_place_id &&
        !r.destination_area_id &&
        !r.destination_place_id &&
        r.origin_id === origin.id &&
        r.destination_id === destination.id &&
        r.transport_mode === body.transport_mode
      )
    }

    if (!route) {
      route = {
        id: nextId(db, 'routes'),
        ...routeFields,
        transport_mode: body.transport_mode,
        created_by: user.id,
      }

      db.routes.push(route)
    }

    const r = {
      id: nextId(db, 'fares'),
      amount,
      reported_at: now(),
      user_id: user.id,
      route_id: route.id,
    }

    db.fares.push(r)

    return r
  },
}

function positive(v) {
  const n = Number(v)
  if (!Number.isFinite(n) || v === '' || v == null) fail(400, { amount: ['Enter a valid number.'] })
  if (n <= 0) fail(400, { amount: ['Amount must be positive.'] })
  if (n > 1e6) fail(400, { amount: ['Amount is unrealistically large.'] })
  return Math.round(n * 100) / 100
}
const nextId = (db, t) => (db.seq[t] = (db.seq[t] || 0) + 1)

// OBSERVER
function buildBus(getDb) {
  const bus = new Emitter()
  const notify = (userId, message, link = '') => {
    const db = getDb()
    db.notifications.push({ id: nextId(db, 'notifications'), user_id: userId, message, link, is_read: false, created_at: now() })
  }
  bus.on('review.changed', ({ place_id }) => updateRating(getDb(), place_id))
  bus.on('place.submitted', ({ place, actor_id }) => getDb().users
    .filter((u) => u.role === 'admin' && u.id !== actor_id)
    .forEach((a) => notify(a.id, `New place awaiting approval: ${place.name}`, '/admin')))
  bus.on('flag.raised', ({ flag, actor_id }) => getDb().users
    .filter((u) => u.role === 'admin' && u.id !== actor_id)
    .forEach((a) => notify(a.id, `New flag on a ${flag.target_type}: ${flag.reason.slice(0, 80)}`, '/admin')))
  bus.on('place.reviewed', ({ place }) => place.submitted_by && notify(place.submitted_by, `Your place "${place.name}" was ${place.status}.`, `/places/${place.id}`))
  bus.on('flag.resolved', ({ flag }) => notify(flag.reporter_id, `Your flag on a ${flag.target_type} was ${flag.status}. Thanks for helping!`))
  return bus
}

/* ------------------------------ the transport ------------------------------ */
export class LocalTransport {
  constructor() {
    this.db = null
    this.bus = buildBus(() => this.db)
  }

  async load() {
    if (this.db) return
    const raw = storage.get(KEY)
    this.db = raw ? JSON.parse(raw) : await buildSeed()
    this.save()
  }
  save() {
    try { storage.set(KEY, JSON.stringify(this.db)) } catch {
      fail(507, { detail: 'Phone storage for the demo is full. Remove some photos.' })
    }
  }
  static reset() { storage.remove(KEY) }

  async request(method, path, body, token) {
    await this.load()
    await new Promise((r) => setTimeout(r, 60)) // feel like a network
    const [p, q] = path.replace(/^\//, '').split('?')
    const parts = p.replace(/\/$/, '').split('/')
    const params = Object.fromEntries(new URLSearchParams(q || ''))
    const user = this.userFor(token)
    const ctx = { method, parts, params, body: body ?? {}, user, db: this.db }
    if (body instanceof FormData) ctx.body = Object.fromEntries(body.entries())
    const result = await this.route(ctx)
    if (method !== 'GET') this.save()
    return result === undefined ? null : JSON.parse(JSON.stringify(result))
  }

  userFor(token) {
    const uid = token && this.db.sessions[token]
    const u = uid && this.db.users.find((x) => x.id === uid && x.is_active)
    if (token && !u) fail(401, { detail: 'Session expired, please log in again.' })
    return u || null
  }

  /* --------- serializers --------- */
  pub(id) { const u = this.db.users.find((x) => x.id === id); return u ? { id: u.id, name: u.name } : { id, name: 'Deleted user' } }
  me(u) { return { id: u.id, name: u.name, email: u.email, role: u.role, is_admin: u.role === 'admin', created_at: u.created_at } }
  area(id) { return this.db.areas.find((a) => a.id === id) || null }
  cat(id) { return this.db.categories.find((c) => c.id === id) || null }  placeSummary(p) {
    const rows = this.db.prices.filter((x) => x.place_id === p.id)
    const groups = {}
    rows.forEach((r) => { (groups[r.item_name.trim().toLowerCase()] ||= []).push(r) })
    return {
      overall: summarize(rows),
      items: Object.keys(groups).sort().map((k) => ({ item_name: groups[k][0].item_name, ...summarize(groups[k]) })),
    }
  }
  placeList(p) {
    const photo = this.db.photos.filter((x) => x.place_id === p.id).sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at))[0]
    const o = summarize(this.db.prices.filter((x) => x.place_id === p.id))
    return { id: p.id, name: p.name, address: p.address, area: this.area(p.area_id), category: this.cat(p.category_id),
      status: p.status, avg_rating: p.avg_rating, review_count: p.review_count, cover_photo: photo?.image_url || null,
      price: { average: o.average, count: o.count, display: o.display.average }, created_at: p.created_at }
  }
  placeDetail(p, user) {
    return { ...this.placeList(p), description: p.description, submitted_by: this.pub(p.submitted_by),
      photos: this.db.photos.filter((x) => x.place_id === p.id).sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at)).map((x) => this.photo(x)),
      price_summary: this.placeSummary(p),
      is_favourite: !!user && this.db.favourites.some((f) => f.user_id === user.id && f.place_id === p.id),
      can_edit: !!user && (p.submitted_by === user.id || user.role === 'admin') }
  }
  photo(x) { return { id: x.id, image_url: x.image_url, caption: x.caption, uploaded_at: x.uploaded_at, user: this.pub(x.user_id), place: x.place_id } }
  review(r) { return { id: r.id, rating: r.rating, comment: r.comment, created_at: r.created_at, user: this.pub(r.user_id), place: r.place_id } }
  price(r) { return { id: r.id, item_name: r.item_name, amount: r.amount.toFixed ? r.amount.toFixed(2) : r.amount, reported_at: r.reported_at, user: this.pub(r.user_id), place: r.place_id } }
  routeOut(r) {
    const originPlace = r.origin_place_id
      ? this.db.places.find((p) => p.id === r.origin_place_id)
      : null
    const destinationPlace = r.destination_place_id
      ? this.db.places.find((p) => p.id === r.destination_place_id)
      : null
    return {
      id: r.id,
      transport_mode: r.transport_mode,
      transport_label: MODES[r.transport_mode],
      origin_place: originPlace ? this.placeList(originPlace) : null,
      destination_place: destinationPlace ? this.placeList(destinationPlace) : null,
      origin_area: r.origin_id ? this.area(r.origin_id) : null,
      destination_area: r.destination_id ? this.area(r.destination_id) : null,
      summary: summarize(this.db.fares.filter((f) => f.route_id === r.id)),
    }
  }
  fare(f) { return { id: f.id, amount: Number(f.amount).toFixed(2), reported_at: f.reported_at, user: this.pub(f.user_id), route: this.routeOut(this.db.routes.find((r) => r.id === f.route_id)) } }

  paginate(items, params, map) {
    const page = Math.max(1, Number(params.page) || 1)
    const slice = items.slice((page - 1) * PAGE, page * PAGE)
    return { count: items.length, next: page * PAGE < items.length ? `?page=${page + 1}` : null,
      previous: page > 1 ? `?page=${page - 1}` : null, results: slice.map(map) }
  }

  /* --------- guards --------- */
  auth(ctx) { if (!ctx.user) fail(401, { detail: 'Authentication credentials were not provided.' }); return ctx.user }
  admin(ctx) { const u = this.auth(ctx); if (u.role !== 'admin') fail(403, { detail: 'Only admins can do this.' }); return u }
  owner(ctx, ownerId) { const u = this.auth(ctx); if (u.id !== ownerId && u.role !== 'admin') fail(403, { detail: 'You do not have permission to perform this action.' }) }
  find(table, id) { const x = this.db[table].find((r) => r.id === Number(id)); if (!x) fail(404, { detail: 'Not found.' }); return x }

  /* --------- router --------- */
  async route(ctx) {
    const { method: m, parts: [a, b, c], params, body, db } = ctx
    const seg = (x) => (x && (isNaN(x) ? x : ':'))
    const key = `${m} ${[a, seg(b), seg(c)].filter(Boolean).join('/')}`

    switch (key) {
      /* ---- auth ---- */
      case 'POST auth/login': {
        const u = db.users.find((x) => x.email === String(body.email || '').toLowerCase())
        if (!u || !u.is_active || u.password !== (await hash(body.password || ''))) fail(400, { detail: 'Invalid email or password.' })
        return this.session(u)
      }
      case 'POST auth/register': {
        const name = String(body.name || '').trim(), email = String(body.email || '').trim().toLowerCase()
        if (!name) fail(400, { name: ['This field is required.'] })
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, { email: ['Enter a valid email address.'] })
        if (db.users.some((x) => x.email === email)) fail(400, { email: ['An account with this email already exists.'] })
        if (String(body.password || '').length < 6) fail(400, { password: ['This password is too short. It must contain at least 6 characters.'] })
        const u = { id: nextId(db, 'users'), name, email, role: 'user', is_active: true, password: await hash(body.password), created_at: now() }
        db.users.push(u)
        return this.session(u)
      }
      case 'GET auth/me': return this.me(this.auth(ctx))
      case 'PATCH auth/me': {
        const u = this.auth(ctx)
        if (body.name !== undefined) { if (!String(body.name).trim()) fail(400, { name: ['This field may not be blank.'] }); u.name = String(body.name).trim() }
        return this.me(u)
      }

      case 'GET meta': return {
        areas: db.areas,
        approved_places: db.places
          .filter((p) => p.status === 'approved')
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((p) => ({ id: p.id, name: p.name })),
        categories: db.categories,
        transport_modes: Object.entries(MODES).map(([key, label]) => ({ key, label })),
        sort_options: Object.entries(sortStrategies).map(([key, s]) => ({ key, label: s.label })),
      }

      /* ---- reference data (admin) ---- */
      case 'GET areas': return db.areas
      case 'GET categories': return db.categories
      case 'POST areas': case 'POST categories': {
        this.admin(ctx)
        const t = a
        const name = String(body.name || '').trim()
        if (!name) fail(400, { name: ['This field is required.'] })
        if (db[t].some((x) => x.name.toLowerCase() === name.toLowerCase())) fail(400, { name: ['Already exists.'] })
        const x = t === 'areas' ? { id: nextId(db, t), name, city: body.city || 'Dhaka' } : { id: nextId(db, t), name, icon: body.icon || '📍' }
        db[t].push(x)
        return x
      }
      case 'DELETE areas/:': case 'DELETE categories/:': {
        this.admin(ctx)
        const x = this.find(a, b)
        const used = a === 'areas'
          ? db.places.some((p) => p.area_id === x.id) || db.routes.some((r) => r.origin_id === x.id || r.destination_id === x.id)
          : db.places.some((p) => p.category_id === x.id)
        if (used) fail(400, { detail: 'It is still used by places or routes.' })
        db[a] = db[a].filter((y) => y !== x)
        return null
      }

      /* ---- places ---- */
      case 'GET places': {
        const u = ctx.user
        let list = db.places
        if (params.mine && u) list = list.filter((p) => p.submitted_by === u.id).sort((x, y) => y.created_at.localeCompare(x.created_at))
        else if (params.status && u?.role === 'admin') list = list.filter((p) => p.status === params.status)
        else {
          list = list.filter((p) => p.status === 'approved')
          const q = (params.q || '').trim().toLowerCase()
          if (q) list = list.filter((p) => p.name.toLowerCase().includes(q))
          if (params.category) list = list.filter((p) => p.category_id === Number(params.category))
          if (params.area) list = list.filter((p) => p.area_id === Number(params.area))
          if (params.min_price || params.max_price) {
            list = list.filter((p) => {
              const avg = avgPrice(db, p)
              if (avg == null) return false
              return (!params.min_price || avg >= Number(params.min_price)) && (!params.max_price || avg <= Number(params.max_price))
            })
          }
          const strat = sortStrategies[params.sort] || sortStrategies.newest
          list = [...list].sort(strat.sort(db))
        }
        return this.paginate(list, params, (p) => this.placeList(p))
      }
      case 'GET places/:': return this.placeDetail(this.visiblePlace(ctx, b), ctx.user)
      case 'POST places': {
        const u = this.auth(ctx)
        const data = this.validatePlace(body, true)
        const p = { id: nextId(db, 'places'), ...data, status: 'pending', created_at: now(), submitted_by: u.id, approved_by: null, avg_rating: 0, review_count: 0 }
        db.places.push(p)
        this.bus.emit('place.submitted', { place: p, actor_id: u.id })
        return this.placeDetail(p, u)
      }
      case 'PATCH places/:': {
        const p = this.visiblePlace(ctx, b)
        this.owner(ctx, p.submitted_by)
        Object.assign(p, this.validatePlace(body, false))
        if (ctx.user.role !== 'admin' && p.status === 'rejected') {
          p.status = 'pending'
          this.bus.emit('place.submitted', { place: p, actor_id: ctx.user.id })
        }
        return this.placeDetail(p, ctx.user)
      }
      case 'DELETE places/:': {
        const p = this.visiblePlace(ctx, b)
        this.owner(ctx, p.submitted_by)
        this.deletePlace(p.id)
        return null
      }
      case 'POST places/:/approve': case 'POST places/:/reject': {
        const u = this.admin(ctx)
        const p = this.find('places', b)
        p.status = c === 'approve' ? 'approved' : 'rejected'
        p.approved_by = c === 'approve' ? u.id : null
        this.bus.emit('place.reviewed', { place: p })
        return this.placeDetail(p, u)
      }
      case 'POST places/:/favourite': {
        const u = this.auth(ctx)
        const p = this.visiblePlace(ctx, b)
        if (!db.favourites.some((f) => f.user_id === u.id && f.place_id === p.id)) {
          db.favourites.push({ id: nextId(db, 'favourites'), user_id: u.id, place_id: p.id, created_at: now() })
        }
        return { is_favourite: true }
      }
      case 'DELETE places/:/favourite': {
        const u = this.auth(ctx)
        db.favourites = db.favourites.filter((f) => !(f.user_id === u.id && f.place_id === Number(b)))
        return { is_favourite: false }
      }
      case 'GET places/:/reviews': {
        const p = this.visiblePlace(ctx, b)
        const list = db.reviews.filter((r) => r.place_id === p.id).sort((x, y) => y.created_at.localeCompare(x.created_at))
        return this.paginate(list, params, (r) => this.review(r))
      }

      /* ---- reviews ---- */
      case 'POST reviews': {
        const u = this.auth(ctx)
        const rating = this.rating(body.rating)
        const p = db.places.find((x) => x.id === Number(body.place))
        if (!p) fail(400, { place: ['Invalid place.'] })
        if (p.status !== 'approved') fail(400, { place: ['You can only review approved places.'] })
        if (db.reviews.some((r) => r.user_id === u.id && r.place_id === p.id)) fail(400, { non_field_errors: ['You already reviewed this place - edit your review instead.'] })
        const r = { id: nextId(db, 'reviews'), rating, comment: String(body.comment || ''), created_at: now(), user_id: u.id, place_id: p.id }
        db.reviews.push(r)
        this.bus.emit('review.changed', { place_id: p.id })
        return this.review(r)
      }
      case 'PATCH reviews/:': {
        const r = this.find('reviews', b)
        this.owner(ctx, r.user_id)
        if (body.rating !== undefined) r.rating = this.rating(body.rating)
        if (body.comment !== undefined) r.comment = String(body.comment)
        this.bus.emit('review.changed', { place_id: r.place_id })
        return this.review(r)
      }
      case 'DELETE reviews/:': {
        const r = this.find('reviews', b)
        this.owner(ctx, r.user_id)
        db.reviews = db.reviews.filter((x) => x !== r)
        this.bus.emit('review.changed', { place_id: r.place_id })
        return null
      }

      case 'GET favourites': {
        const u = this.auth(ctx)
        const list = db.favourites.filter((f) => f.user_id === u.id)
          .map((f) => ({ f, p: db.places.find((p) => p.id === f.place_id && p.status === 'approved') }))
          .filter((x) => x.p).sort((x, y) => y.f.created_at.localeCompare(x.f.created_at))
        return this.paginate(list, params, ({ f, p }) => ({ id: f.id, created_at: f.created_at, place: this.placeList(p) }))
      }

      /* ---- photos (PROXY-like checks done here too) ---- */
      case 'POST photos': {
        const u = this.auth(ctx)
        const p = db.places.find((x) => x.id === Number(body.place))
        if (!p) fail(400, { place: ['Invalid place.'] })
        if (p.status !== 'approved' && p.submitted_by !== u.id) fail(403, { detail: 'Place is not approved yet.' })
        const file = body.image
        if (!file || typeof file === 'string') fail(400, { image: ['Choose an image to upload.'] })
        if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) fail(400, { image: ['Only JPEG, PNG, WEBP or GIF images are allowed.'] })
        if (file.size > 5 * 1024 * 1024) fail(400, { image: ['Image is larger than 5 MB.'] })
        const image_url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file) })
        const x = { id: nextId(db, 'photos'), image_url, caption: String(body.caption || '').slice(0, 200), uploaded_at: now(), user_id: u.id, place_id: p.id }
        db.photos.push(x)
        try { this.save() } catch (e) { db.photos.pop(); throw e }
        return this.photo(x)
      }      case 'DELETE photos/:': {
        const x = this.find('photos', b)
        this.owner(ctx, x.user_id)
        db.photos = db.photos.filter((y) => y !== x)
        return null
      }

      /* ---- price & fare reports (FACTORY) ---- */
      case 'GET price-reports': {
        const list = db.prices.filter((r) => (params.place ? r.place_id === Number(params.place) : true)).sort((x, y) => y.reported_at.localeCompare(x.reported_at))
        return this.paginate(list, params, (r) => this.price(r))
      }
      case 'POST price-reports': {
        const r = reportFactory.price(db, this.auth(ctx), body)
        return this.price(r)
      }
      case 'DELETE price-reports/:': {
        const r = this.find('prices', b); this.owner(ctx, r.user_id)
        db.prices = db.prices.filter((x) => x !== r); return null
      }
      case 'GET fare-reports': {
        const list = db.fares.filter((f) => (params.route ? f.route_id === Number(params.route) : true)).sort((x, y) => y.reported_at.localeCompare(x.reported_at))
        return this.paginate(list, params, (f) => this.fare(f))
      }
      case 'POST fare-reports': return this.fare(reportFactory.fare(db, this.auth(ctx), body))
      case 'DELETE fare-reports/:': {
        const f = this.find('fares', b); this.owner(ctx, f.user_id)
        db.fares = db.fares.filter((x) => x !== f); return null
      }

      /* ---- routes ---- */
      case 'GET routes': {
        let list = db.routes
        if (params.origin) {
          list = list.filter((r) => r.origin_place_id === Number(params.origin))
        }
        if (params.destination) {
          list = list.filter((r) => r.destination_place_id === Number(params.destination))
        }
        if (params.mode) list = list.filter((r) => r.transport_mode === params.mode)
        const routeName = (r, endpoint) => {
          const placeId = endpoint === 'origin' ? r.origin_place_id : r.destination_place_id
          const areaId = endpoint === 'origin' ? r.origin_id : r.destination_id
          return (placeId ? db.places.find((p) => p.id === placeId)?.name : null) ||
            this.area(areaId)?.name || ''
        }
        list = [...list].sort(
          (x, y) =>
            routeName(x, 'origin').localeCompare(routeName(y, 'origin')) ||
            routeName(x, 'destination').localeCompare(routeName(y, 'destination')) ||
            x.transport_mode.localeCompare(y.transport_mode)
        )
        return this.paginate(list, params, (r) => this.routeOut(r))
      }
      case 'GET routes/:': return this.routeOut(this.find('routes', b))
      case 'POST routes': {
        const u = this.auth(ctx)
        const o = Number(body.origin_id)
        const d = Number(body.destination_id)
        if (!MODES[body.transport_mode]) fail(400, { transport_mode: ['Invalid mode.'] })
        const origin = db.places.find((p) => p.id === o && p.status === 'approved')
        const destination = db.places.find((p) => p.id === d && p.status === 'approved')
        if (!origin || !destination) {
          fail(400, { non_field_errors: ['Choose valid approved origin and destination places.'] })
        }
        if (o === d) fail(400, { non_field_errors: ['Origin and destination must be different.'] })
        if (db.routes.some((r) =>
          r.origin_place_id === o &&
          r.destination_place_id === d &&
          r.transport_mode === body.transport_mode
        )) fail(400, { non_field_errors: ['This route already exists.'] })
        const r = {
          id: nextId(db, 'routes'),
          origin_place_id: o,
          destination_place_id: d,
          transport_mode: body.transport_mode,
          created_by: u.id,
        }
        db.routes.push(r)
        return this.routeOut(r)
      }
      case 'DELETE routes/:': {
        this.admin(ctx)
        const r = this.find('routes', b)
        db.routes = db.routes.filter((x) => x !== r)
        db.fares = db.fares.filter((f) => f.route_id !== r.id)
        return null
      }

      /* ---- moderation ---- */
      case 'POST flags': {
        const u = this.auth(ctx)
        const reason = String(body.reason || '').trim()
        if (reason.length < 3) fail(400, { reason: ['Please give a short reason.'] })
        const t = this.target(body.target_type, Number(body.target_id))
        if (!t.obj) fail(400, { non_field_errors: ['That content no longer exists.'] })
        if (db.flags.some((f) => f.reporter_id === u.id && f.status === 'open' && f.target_type === body.target_type && f.target_id === Number(body.target_id))) fail(400, { non_field_errors: ['You already flagged this content.'] })
        const f = { id: nextId(db, 'flags'), target_type: body.target_type, target_id: Number(body.target_id), reason, status: 'open', created_at: now(), reporter_id: u.id, resolved_by: null, resolved_at: null }
        db.flags.push(f)
        this.bus.emit('flag.raised', { flag: f, actor_id: u.id })
        return { id: f.id, target_type: f.target_type, target_id: f.target_id, reason }
      }
      case 'GET flags': {
        this.admin(ctx)
        const st = params.status || 'open'
        const list = db.flags.filter((f) => st === 'all' || f.status === st).sort((x, y) => y.created_at.localeCompare(x.created_at))
        return this.paginate(list, params, (f) => {
          const t = this.target(f.target_type, f.target_id)
          return { id: f.id, target_type: f.target_type, target_id: f.target_id, reason: f.reason, status: f.status, created_at: f.created_at,
            reporter: this.pub(f.reporter_id), resolved_at: f.resolved_at,
            target_description: t.obj ? t.describe() : '(content already removed)', target_link: t.obj ? t.link() : null }
        })
      }
      case 'POST flags/:/resolve': {
        const u = this.admin(ctx)
        const f = this.find('flags', b)
        if (!['remove', 'dismiss'].includes(body.action)) fail(400, { detail: "action must be 'remove' or 'dismiss'." })
        const t = this.target(f.target_type, f.target_id)
        if (body.action === 'remove' && t.obj) t.remove()
        const status = body.action === 'remove' ? 'removed' : 'dismissed'
        db.flags.filter((x) => x.target_type === f.target_type && x.target_id === f.target_id && x.status === 'open').forEach((x) => {
          Object.assign(x, { status, resolved_by: u.id, resolved_at: now() })
          this.bus.emit('flag.resolved', { flag: x })
        })
        return { ok: true, status }
      }

      case 'GET notifications': {
        const u = this.auth(ctx)
        return db.notifications.filter((n) => n.user_id === u.id).sort((x, y) => y.created_at.localeCompare(x.created_at)).slice(0, 50)
          .map(({ id, message, link, is_read, created_at }) => ({ id, message, link, is_read, created_at }))
      }
      case 'POST notifications/read_all': {
        const u = this.auth(ctx)
        db.notifications.forEach((n) => { if (n.user_id === u.id) n.is_read = true })
        return { ok: true }
      }

      case 'GET admin/users': case 'PATCH admin/users': default:
        if (a === 'admin' && b === 'users') return this.adminUsers(ctx)
        fail(404, { detail: `Not found: ${m} /${ctx.parts.join('/')}` })
    }
  }

  adminUsers(ctx) {
    this.admin(ctx)
    const { method, parts, body, params, db } = ctx
    const out = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, is_active: u.is_active, created_at: u.created_at })
    if (method === 'GET' && !parts[2]) return this.paginate([...db.users].sort((a, b) => b.created_at.localeCompare(a.created_at)), params, out)
    if (method === 'PATCH' && parts[2]) {
      const u = this.find('users', parts[2])
      if (body.role && ['user', 'admin'].includes(body.role)) u.role = body.role
      if (body.is_active !== undefined) u.is_active = !!body.is_active
      if (body.name) u.name = body.name
      return out(u)
    }
    fail(405, { detail: 'Method not allowed.' })
  }

  session(u) {
    const token = `demo.${u.id}.${Math.random().toString(36).slice(2)}`
    this.db.sessions[token] = u.id
    return { access: token, refresh: token, user: this.me(u) }
  }

  visiblePlace(ctx, id) {
    const p = this.find('places', id)
    const u = ctx.user
    if (p.status !== 'approved' && !(u && (u.role === 'admin' || u.id === p.submitted_by))) fail(404, { detail: 'Not found.' })
    return p
  }

  validatePlace(body, creating) {
    const out = {}
    const errs = {}
    const req = (k) => creating || body[k] !== undefined
    if (req('name')) { const n = String(body.name || '').trim(); if (n.length < 2) errs.name = ['Name is too short.']; else out.name = n }
    if (req('address')) { const a = String(body.address || '').trim(); if (!a) errs.address = ['This field is required.']; else out.address = a }
    if (body.description !== undefined) out.description = String(body.description)
    else if (creating) out.description = ''
    if (req('area_id')) { const x = this.db.areas.find((a) => a.id === Number(body.area_id)); if (!x) errs.area_id = ['Choose an area.']; else out.area_id = x.id }
    if (req('category_id')) { const x = this.db.categories.find((a) => a.id === Number(body.category_id)); if (!x) errs.category_id = ['Choose a category.']; else out.category_id = x.id }
    if (Object.keys(errs).length) fail(400, errs)
    return out
  }

  rating(v) {
    const n = Number(v)
    if (!Number.isInteger(n) || n < 1 || n > 5) fail(400, { rating: ['Rating must be between 1 and 5.'] })
    return n
  }

  deletePlace(id) {
    const db = this.db
    db.places = db.places.filter((p) => p.id !== id)
    for (const t of ['reviews', 'favourites', 'photos', 'prices']) db[t] = db[t].filter((x) => x.place_id !== id)
  }

  /** FACTORY for flaggable content handlers (mirrors moderation/factory.py). */
  target(type, id) {
    const db = this.db
    const handlers = {
      place: () => { const o = db.places.find((x) => x.id === id); return { obj: o, describe: () => `Place "${o.name}"`, link: () => `/places/${o.id}`, remove: () => this.deletePlace(o.id) } },
      review: () => { const o = db.reviews.find((x) => x.id === id); return { obj: o, describe: () => `Review (${o.rating}★) by ${this.pub(o.user_id).name}: "${o.comment.slice(0, 80)}"`, link: () => `/places/${o.place_id}`, remove: () => { db.reviews = db.reviews.filter((x) => x !== o); this.bus.emit('review.changed', { place_id: o.place_id }) } } },
      price: () => { const o = db.prices.find((x) => x.id === id); return { obj: o, describe: () => `Price report: ${o.item_name} = ৳${o.amount} at ${db.places.find((p) => p.id === o.place_id)?.name}`, link: () => `/places/${o.place_id}`, remove: () => { db.prices = db.prices.filter((x) => x !== o) } } },
      fare: () => {
        const o = db.fares.find((x) => x.id === id)
        return {
          obj: o,
          describe: () => {
            const route = this.routeOut(db.routes.find((x) => x.id === o.route_id))
            const origin = route.origin_place?.name || route.origin_area?.name || 'Unknown origin'
            const destination = route.destination_place?.name || route.destination_area?.name || 'Unknown destination'
            return `Fare report: ${origin} → ${destination} (${route.transport_label}) = ৳${o.amount}`
          },
          link: () => `/fares?route=${o.route_id}`,
          remove: () => { db.fares = db.fares.filter((x) => x !== o) },
        }
      },
      photo: () => { const o = db.photos.find((x) => x.id === id); return { obj: o, describe: () => `Photo on ${db.places.find((p) => p.id === o.place_id)?.name}: ${o.caption || '(no caption)'}`, link: () => `/places/${o.place_id}`, remove: () => { db.photos = db.photos.filter((x) => x !== o) } } },
    }
    const h = handlers[type]
    if (!h) fail(400, { target_type: ['Unknown content type.'] })
    return h()
  }
}