import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { Empty, Spinner } from '../components/ui.jsx'
import { ask, toast } from '../lib/emitter.js'
import { timeAgo } from '../lib/format.js'
import { reloadMeta, useAuth, useFetch, useMeta } from '../lib/hooks.js'

const TABS = [['pending', '⏳ Pending'], ['content', '📦 Content'], ['flags', '⚑ Flags'], ['users', '👥 Users'], ['ref', '🗂 Areas & categories'], ['routes', '🛣 Routes']]

export default function Admin() {
  const [tab, setTab] = useState('pending')
  return (
    <div>
      <h1 className="page-title">Admin panel</h1>
      <div className="tabs scroll-x">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'pending' && <Pending />}
      {tab === 'content' && <Content />}
      {tab === 'flags' && <Flags />}
      {tab === 'users' && <Users />}
      {tab === 'ref' && <Reference />}
      {tab === 'routes' && <RoutesAdmin />}
    </div>
  )
}

const act = (fn, msg) => async (...a) => { try { await fn(...a); if (msg) toast(msg) } catch (e) { toast(e.message, 'err') } }

function Pending() {
  const { data: places, loading: placesLoading, reload: reloadPlaces } = useFetch('/places?status=pending')
  const { data: fares, loading: faresLoading, reload: reloadFares } = useFetch('/fare-reports?status=pending')

  const decidePlace = (p, decision) => act(async () => {
    await api.post(`/places/${p.id}/${decision}`)
    reloadPlaces()
  }, decision === 'approve' ? 'Approved' : 'Rejected')()

  const decideFare = (r, decision) => act(async () => {
    await api.post(`/fare-reports/${r.id}/${decision}`)
    reloadFares()
  }, decision === 'approve' ? 'Fare report approved' : 'Fare report rejected')()

  if ((placesLoading && !places) || (faresLoading && !fares)) return <Spinner />

  const pendingPlaces = places?.results || []
  const pendingFares = fares?.results || []

  if (!pendingPlaces.length && !pendingFares.length) {
    return <Empty icon="?" title="All caught up">No places or fare reports waiting for approval.</Empty>
  }

  return (
    <>
      {pendingPlaces.length > 0 && (
        <>
          <h3>Pending places ({pendingPlaces.length})</h3>
          <ul className="admin-list">
            {pendingPlaces.map((p) => (
              <li key={`place-${p.id}`} className="card">
                <div>
                  <Link to={`/places/${p.id}`}><b>{p.name}</b></Link>
                  <div className="muted small">{p.category.icon} {p.category.name} · {p.area.name} · {p.address}</div>
                  <div className="muted small">submitted {timeAgo(p.created_at)}</div>
                </div>
                <div className="row-btns">
                  <button className="btn btn-sm" onClick={() => decidePlace(p, 'approve')}>Approve</button>
                  <button className="btn btn-sm btn-danger" onClick={() => decidePlace(p, 'reject')}>Reject</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {pendingFares.length > 0 && (
        <>
          <h3>Pending fare reports ({pendingFares.length})</h3>
          <ul className="admin-list">
            {pendingFares.map((r) => {
              const route = r.route || {}
              const origin = route.origin_place?.name || route.origin_area?.name || 'Unknown origin'
              const destination = route.destination_place?.name || route.destination_area?.name || 'Unknown destination'

              return (
                <li key={`fare-${r.id}`} className="card">
                  <div>
                <b>{origin} &#x2192; {destination}</b>
                    <div className="muted small">
                      {route.transport_mode || 'Transport'} · Fare: {r.amount}
                    </div>
                    <div className="muted small">
                      submitted by {r.user?.name || 'Unknown user'} · {timeAgo(r.reported_at)}
                    </div>
                  </div>
                  <div className="row-btns">
                    <button className="btn btn-sm" onClick={() => decideFare(r, 'approve')}>Approve</button>
                    <button className="btn btn-sm btn-danger" onClick={() => decideFare(r, 'reject')}>Reject</button>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </>
  )
}

function Content() {
  const { data: pendingPlaces, loading: pendingLoading, reload: reloadPending } = useFetch('/places?status=pending')
  const { data: approvedPlaces, loading: approvedLoading, reload: reloadApproved } = useFetch('/places?status=approved')
  const { data: rejectedPlaces, loading: rejectedLoading, reload: reloadRejected } = useFetch('/places?status=rejected')
  const { data: fares, loading: faresLoading, reload: reloadFares } = useFetch('/fare-reports')

  const reloadPlaces = () => {
    reloadPending()
    reloadApproved()
    reloadRejected()
  }

  const deletePlace = (p) => act(async () => {
    if (!(await ask(`Delete "${p.name}" permanently? Routes using this place and their fare reports will also be deleted.`, { okText: 'Delete' }))) return
    await api.del(`/places/${p.id}`)
    reloadPlaces()
    toast('Place deleted')
  })()

  const deleteFare = (r) => act(async () => {
    if (!(await ask('Delete this fare report permanently?', { okText: 'Delete' }))) return
    await api.del(`/fare-reports/${r.id}`)
    reloadFares()
    toast('Fare report deleted')
  })()

  if (
    (pendingLoading && !pendingPlaces) ||
    (approvedLoading && !approvedPlaces) ||
    (rejectedLoading && !rejectedPlaces) ||
    (faresLoading && !fares)
  ) return <Spinner />

  const groups = [
    { title: 'Pending places', items: pendingPlaces?.results || [] },
    { title: 'Approved places', items: approvedPlaces?.results || [] },
    { title: 'Rejected places', items: rejectedPlaces?.results || [] },
  ]

  const reports = fares?.results || []

  return (
    <>
      {groups.map((group) => (
        <section key={group.title}>
          <h3>{group.title} ({group.items.length})</h3>
          {!group.items.length ? (
            <p className="muted small">No places in this section.</p>
          ) : (
            <ul className="admin-list">
              {group.items.map((p) => (
                <li key={p.id} className="card">
                  <div>
                    <Link to={`/places/${p.id}`}><b>{p.name}</b></Link>
                    <div className="muted small">
                      {p.category?.name || 'Unknown category'} · {p.area?.name || 'Unknown area'}
                    </div>
                    <div className="muted small">{p.address}</div>
                  </div>
                  <div className="row-btns">
                    <button className="btn btn-sm btn-danger" onClick={() => deletePlace(p)}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <h3>All fare reports ({reports.length})</h3>
      {!reports.length ? (
        <p className="muted small">No fare reports found.</p>
      ) : (
        <ul className="admin-list">
          {reports.map((r) => {
            const route = r.route || {}
            const origin = route.origin_place?.name || route.origin_area?.name || 'Unknown origin'
            const destination = route.destination_place?.name || route.destination_area?.name || 'Unknown destination'

            return (
              <li key={r.id} className="card">
                <div>
                <b>{origin} &#x2192; {destination}</b>
                  <div className="muted small">
                    {route.transport_mode || 'Transport'} · Fare: {r.amount}
                  </div>
                  <div className="muted small">
                    Status: {r.status} · submitted by {r.user?.name || 'Unknown user'}
                  </div>
                </div>
                <div className="row-btns">
                  <button className="btn btn-sm btn-danger" onClick={() => deleteFare(r)}>Delete</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
function Flags() {
  const [status, setStatus] = useState('open')
  const { data, loading, reload } = useFetch(`/flags?status=${status}`)
  const resolve = (f, action) => act(async () => {
    if (action === 'remove' && !(await ask('Remove this content permanently?', { okText: 'Remove' }))) return
    await api.post(`/flags/${f.id}/resolve`, { action }); reload()
  }, action === 'remove' ? 'Content removed' : 'Flag dismissed')()
  return (
    <>
      <div className="chips">
        {['open', 'removed', 'dismissed', 'all'].map((s) => <button key={s} className={`chip ${status === s ? 'active' : ''}`} onClick={() => setStatus(s)}>{s}</button>)}
      </div>
      {loading && !data ? <Spinner /> : !data?.results.length ? <Empty icon={String.fromCodePoint(0x1F9F9)} title="No flags here" /> : (
        <ul className="admin-list">
          {data.results.map((f) => (
            <li key={f.id} className="card">
              <div>
                <span className="badge">{f.target_type}</span> <span className={`badge flag-${f.status}`}>{f.status}</span>
                <p className="flag-target">{f.target_link ? <Link to={f.target_link}>{f.target_description}</Link> : f.target_description}</p>
                <div className="small">&#8220;{f.reason}&#8221;</div>
                <div className="muted small">by {f.reporter.name} · {timeAgo(f.created_at)}</div>
              </div>
              {f.status === 'open' && (
                <div className="row-btns">
                  <button className="btn btn-sm btn-danger" onClick={() => resolve(f, 'remove')}>Remove content</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => resolve(f, 'dismiss')}>Dismiss</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Users() {
  const me = useAuth()
  const [page, setPage] = useState(1)
  const { data, reload } = useFetch(`/admin/users?page=${page}`)
  const update = (u, body) => act(async () => { await api.patch(`/admin/users/${u.id}`, body); reload() }, 'User updated')()
  if (!data) return <Spinner />
  return (
    <>
      <ul className="admin-list">
        {data.results.map((u) => (
          <li key={u.id} className="card">
            <div>
              <b>{u.name}</b> {u.role === 'admin' && <span className="badge">admin</span>} {!u.is_active && <span className="badge flag-removed">blocked</span>}
              <div className="muted small">{u.email} · joined {timeAgo(u.created_at)}</div>
            </div>
            {u.id !== me.id && (
              <div className="row-btns">
                <button className="btn btn-sm btn-ghost" onClick={() => update(u, { role: u.role === 'admin' ? 'user' : 'admin' })}>{u.role === 'admin' ? 'Make user' : 'Make admin'}</button>
                <button className={`btn btn-sm ${u.is_active ? 'btn-danger' : ''}`} onClick={() => update(u, { is_active: !u.is_active })}>{u.is_active ? 'Block' : 'Unblock'}</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {(data.next || data.previous) && (
        <div className="pager">
          <button className="btn btn-ghost btn-sm" disabled={!data.previous} onClick={() => setPage(page - 1)}>Previous</button>
          <button className="btn btn-ghost btn-sm" disabled={!data.next} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  )
}

function Reference() {
  const areas = useFetch('/areas')
  const cats = useFetch('/categories')
  const [area, setArea] = useState('')
  const [cat, setCat] = useState({ name: '', icon: '' })
  const refresh = () => { reloadMeta(); areas.reload(); cats.reload() }
  const addArea = act(async (e) => { e.preventDefault(); await api.post('/areas', { name: area, city: 'Dhaka' }); setArea(''); refresh() }, 'Area added')
  const addCat = act(async (e) => { e.preventDefault(); await api.post('/categories', { name: cat.name, icon: cat.icon || String.fromCodePoint(0x1F4CD) }); setCat({ name: '', icon: '' }); refresh() }, 'Category added')
  const del = (kind, x) => act(async () => { if (!(await ask(`Delete ${x.name}?`))) return; await api.del(`/${kind}/${x.id}`); refresh() }, 'Deleted')()
  return (
    <div className="two-col">
      <div className="card">
        <h3>Areas</h3>
        <form className="inline-form" onSubmit={addArea}><input value={area} onChange={(e) => setArea(e.target.value)} placeholder="New area" required /><button className="btn btn-sm">Add</button></form>
        <ul className="tag-list">{(areas.data?.results || areas.data || []).map((a) => <li key={a.id}>{a.name}<button className="icon-btn" onClick={() => del('areas', a)}>&#x2715;</button></li>)}</ul>
      </div>
      <div className="card">
        <h3>Categories</h3>
        <form className="inline-form" onSubmit={addCat}>
          <input value={cat.icon} onChange={(e) => setCat({ ...cat, icon: e.target.value })} placeholder="&#x1F35C;" className="emoji-input" maxLength={4} />
          <input value={cat.name} onChange={(e) => setCat({ ...cat, name: e.target.value })} placeholder="New category" required />
          <button className="btn btn-sm">Add</button>
        </form>
        <ul className="tag-list">{(cats.data?.results || cats.data || []).map((c) => <li key={c.id}>{c.icon} {c.name}<button className="icon-btn" onClick={() => del('categories', c)}>&#x2715;</button></li>)}</ul>
      </div>
    </div>
  )
}

function RoutesAdmin() {
  const meta = useMeta()
  const [page, setPage] = useState(1)
  const { data, reload } = useFetch(`/routes?page=${page}`)
  const [f, setF] = useState({
    origin: '',
    destination: '',
    transport_mode: 'rickshaw'
  })

  const endpoints = [
    ...(meta?.areas || []).map((a) => ({
      value: `area:${a.id}`,
      label: `${a.name} (Area)`
    })),
    ...(meta?.approved_places || []).map((p) => ({
      value: `place:${p.id}`,
      label: `${p.name} (Place)`
    }))
  ]

  const add = act(async (e) => {
    e.preventDefault()

    const [origin_type, origin_id] = f.origin.split(':')
    const [destination_type, destination_id] = f.destination.split(':')

    await api.post('/routes', {
      origin_type,
      origin_id: Number(origin_id),
      destination_type,
      destination_id: Number(destination_id),
      transport_mode: f.transport_mode
    })

    reload()
  }, 'Route added')

  const del = (r) => act(async () => {
    if (!(await ask('Delete this route and all its fare reports?'))) return
    await api.del(`/routes/${r.id}`)
    reload()
  }, 'Route deleted')()

  if (!meta || !data) return <Spinner />

  return (
    <>
      <form className="card form" onSubmit={add}>
        <div className="row">
          <select
            value={f.origin}
            onChange={(e) => setF({ ...f, origin: e.target.value })}
            required
          >
            <option value="">From?</option>
            {endpoints.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>

          <select
            value={f.destination}
            onChange={(e) => setF({ ...f, destination: e.target.value })}
            required
          >
            <option value="">To?</option>
            {endpoints.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>

          <select
            value={f.transport_mode}
            onChange={(e) => setF({ ...f, transport_mode: e.target.value })}
          >
            {meta.transport_modes.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <button className="btn btn-sm">Add route</button>
      </form>

      <ul className="admin-list">
        {data.results.map((r) => {
          const origin = r.origin_place?.name || r.origin_area?.name || 'Unknown'
          const destination = r.destination_place?.name || r.destination_area?.name || 'Unknown'

          return (
            <li key={r.id} className="card">
              <div>
                <b>{origin} &#x2192; {destination}</b>
                <div className="muted small">
                  {r.transport_label} &#183; {r.summary?.count ?? 0} reports &#183; avg{' '}
                  {r.summary?.display?.average || '?'}
                </div>
              </div>

              <button
                className="btn btn-sm btn-danger"
                onClick={() => del(r)}
              >
                Delete
              </button>
            </li>
          )
        })}
      </ul>

      {(data.next || data.previous) && (
        <div className="pager">
          <button
            className="btn btn-ghost btn-sm"
            disabled={!data.previous}
            onClick={() => setPage(page - 1)}
          >
            ← Prev
          </button>
          <button
            className="btn btn-ghost btn-sm"
            disabled={!data.next}
            onClick={() => setPage(page + 1)}
          >
            Next →
          </button>
        </div>
      )}
    </>
  )
}


