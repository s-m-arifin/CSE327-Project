
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, qs } from '../api/client.js'
import { Empty, FlagButton, LoginPrompt, Modal, Spinner, SummaryCard } from '../components/ui.jsx'
import { ask, toast } from '../lib/emitter.js'
import { taka, timeAgo } from '../lib/format.js'
import { useAuth, useFetch, useMeta } from '../lib/hooks.js'

const MODE_ICON = { rickshaw: '🛺', cng: '🛵', leguna: '🚐', bus: '🚌', rideshare: '🏍️', boat: '⛵' }

function endpointKey(type, id) {
  return type && id != null ? `${type}:${id}` : ''
}

function endpointFromRoute(route, side) {
  const place = route?.[`${side}_place`]
  const area = route?.[`${side}_area`]
  if (place?.id != null) return endpointKey('place', place.id)
  if (area?.id != null) return endpointKey('area', area.id)
  return ''
}

function endpointParams(key, prefix) {
  if (!key) return { [`${prefix}_type`]: '', [prefix]: '' }
  const [type, id] = key.split(':')
  return { [`${prefix}_type`]: type, [prefix]: id }
}

function getEndpointOptions(meta) {
  return [
    ...(meta?.areas || []).map((item) => ({
      id: String(item.id),
      type: 'area',
      name: item.name,
      key: endpointKey('area', item.id),
    })),
    ...(meta?.approved_places || []).map((item) => ({
      id: String(item.id),
      type: 'place',
      name: item.name,
      key: endpointKey('place', item.id),
    })),
  ].sort((a, b) => a.name.localeCompare(b.name))
}

function endpointQuery(f) {
  return {
    ...endpointParams(f.origin, 'origin'),
    ...endpointParams(f.destination, 'destination'),
    mode: f.mode || '',
  }
}

function EndpointPicker({ label, value, options, onChange, otherValue, placeholder }) {
  const selected = options.find((option) => option.key === value)
  const [query, setQuery] = useState(selected?.name || '')
  const [focused, setFocused] = useState(false)

 useEffect(() => {
  if (!value) return
  const current = options.find((option) => option.key === value)
  if (current) setQuery(current.name)
}, [value, options])

  const matches = query.trim()
    ? options.filter((option) =>
        option.name.toLowerCase().includes(query.trim().toLowerCase())
      ).slice(0, 12)
    : options.slice(0, 12)

  const choose = (option) => {
    onChange(option.key)
    setQuery(option.name)
    setFocused(false)
  }

  return (
    <label className="endpoint-picker">
      {label}
      <input
        type="search"
        value={query}
        placeholder={placeholder || `Search ${label.toLowerCase()}…`}
        autoComplete="off"
        onFocus={() => setFocused(true)}
        onChange={(event) => {
          setQuery(event.target.value)
          setFocused(true)
          if (value) onChange('')
        }}
      />
      {focused && (
        <div className="endpoint-suggestions">
          {matches.length ? matches.map((option) => (
            <button
              type="button"
              className="endpoint-option"
              key={option.key}
              disabled={option.key === otherValue}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
            >
              <span>{option.name}</span>
              <small>{option.type === 'area' ? 'Area' : 'Place'}</small>
            </button>
          )) : (
            <div className="endpoint-no-results">No matching areas or approved places.</div>
          )}
          <button
            type="button"
            className="endpoint-close"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setFocused(false)}
          >
            Close
          </button>
        </div>
      )}
      {selected && (
        <span className="endpoint-selected-type">
          {selected.type === 'area' ? 'Area' : 'Approved place'}
        </span>
      )}
    </label>
  )
}

export default function Fares() {
  const meta = useMeta()
  const user = useAuth()
  const [sp, setSp] = useSearchParams()

  const [f, setF] = useState(() => {
    const origin = sp.get('origin') || ''
    const destination = sp.get('destination') || ''
    const originType = sp.get('origin_type') || 'place'
    const destinationType = sp.get('destination_type') || 'place'

    return {
      origin: origin ? endpointKey(originType, origin) : '',
      destination: destination && !(origin === destination && originType === destinationType)
        ? endpointKey(destinationType, destination)
        : '',
      mode: sp.get('mode') || '',
    }
  })

  const [page, setPage] = useState(1)
  const [reporting, setReporting] = useState(false)
  const routeId = sp.get('route')
  const single = useFetch(routeId ? `/routes/${routeId}` : null)
  const { data, loading, reload } = useFetch(
    routeId ? null : `/routes${qs({ ...endpointQuery(f), page: page > 1 ? page : '' })}`
  )

  const options = getEndpointOptions(meta)
  const routes = routeId ? (single.data ? [single.data] : []) : data?.results || []

  const updateEndpoint = (side, value) => {
    setF((previous) => ({
      ...previous,
      [side]: value,
      ...(value && value === previous[side === 'origin' ? 'destination' : 'origin']
        ? { [side === 'origin' ? 'destination' : 'origin']: '' }
        : {}),
    }))
    setPage(1)
    if (routeId) setSp({})
  }

  const updateMode = (mode) => {
    setF((previous) => ({ ...previous, mode }))
    setPage(1)
    if (routeId) setSp({})
  }

  const swap = () => {
    setF((previous) => ({
      ...previous,
      origin: previous.destination,
      destination: previous.origin,
    }))
    setPage(1)
    if (routeId) setSp({})
  }

  return (
    <div>
      <h1 className="page-title">Transport fares</h1>
      <p className="muted">What do locals actually pay for a rickshaw, CNG, Leguna or bus?</p>

      <div className="card fare-search">
        <div className="od">
          <EndpointPicker
            label="From"
            value={f.origin}
            options={options}
            otherValue={f.destination}
            onChange={(value) => updateEndpoint('origin', value)}
            placeholder="Search starting area or place…"
          />

          <button className="icon-btn swap" onClick={swap} aria-label="Swap">⇅</button>

          <EndpointPicker
            label="To"
            value={f.destination}
            options={options}
            otherValue={f.origin}
            onChange={(value) => updateEndpoint('destination', value)}
            placeholder="Search destination area or place…"
          />
        </div>

        <div className="chips scroll-x">
          <button
            className={`chip ${!f.mode ? 'active' : ''}`}
            onClick={() => updateMode('')}
          >
            All modes
          </button>
          {meta?.transport_modes?.map((mode) => (
            <button
              key={mode.key}
              className={`chip ${f.mode === mode.key ? 'active' : ''}`}
              onClick={() => updateMode(mode.key)}
            >
              {MODE_ICON[mode.key]} {mode.label}
            </button>
          ))}
        </div>
      </div>

      <div className="section-head">
        <h2>{routeId ? 'Route' : `${data?.count ?? ''} route${data?.count === 1 ? '' : 's'}`}</h2>
        {user
          ? <button className="btn btn-sm" onClick={() => setReporting(true)}>＋ Report fare</button>
          : <LoginPrompt text="Log in to report" />}
      </div>

      {(loading || single.loading) && !routes.length ? <Spinner /> : routes.length === 0 ? (
        <Empty icon="🛺" title="No fares for this route yet">
          {user
            ? 'Report what you paid — the route will be added automatically.'
            : 'Log in and be the first to report it.'}
        </Empty>
      ) : (
        <div className="route-list">
          {routes.map((route) => <RouteCard key={route.id} route={route} />)}
        </div>
      )}

      {!routeId && (data?.next || data?.previous) && (
        <div className="pager">
          <button
            className="btn btn-ghost btn-sm"
            disabled={!data.previous}
            onClick={() => setPage((current) => current - 1)}
          >
            ← Prev
          </button>
          <button
            className="btn btn-ghost btn-sm"
            disabled={!data.next}
            onClick={() => setPage((current) => current + 1)}
          >
            Next →
          </button>
        </div>
      )}

      {reporting && (
        <FareForm
          meta={meta}
          initial={f}
          onClose={() => setReporting(false)}
          onDone={(result) => {
            setReporting(false)
            setSp({})
            setF({
              origin: endpointFromRoute(result.route, 'origin'),
              destination: endpointFromRoute(result.route, 'destination'),
              mode: result.route.transport_mode,
            })
            setPage(1)
            reload()
          }}
        />
      )}
    </div>
  )
}

function RouteCard({ route }) {
  const user = useAuth()
  const [open, setOpen] = useState(false)
  const reports = useFetch(open ? `/fare-reports?route=${route.id}` : null)

  const del = async (report) => {
    if (!(await ask('Delete this fare report?'))) return
    try {
      await api.del(`/fare-reports/${report.id}`)
      reports.reload()
    } catch (error) {
      toast(error.message, 'err')
    }
  }

  const originName = route.origin_place?.name || route.origin_area?.name || 'Unknown place'
  const destinationName = route.destination_place?.name || route.destination_area?.name || 'Unknown place'

  return (
    <div className="route card">
      <button className="route-head" onClick={() => setOpen(!open)}>
        <span className="mode-icon">{MODE_ICON[route.transport_mode]}</span>
        <div className="route-name">
          <b>{originName} → {destinationName}</b>
          <span className="muted small">{route.transport_label}</span>
        </div>
        <span className="price-pill">{route.summary.display?.average || '—'}</span>
      </button>

      <SummaryCard summary={route.summary} compact />

      {open && (
        <div className="route-reports">
          {reports.loading ? <Spinner /> : (
            <ul className="report-list">
              {reports.data?.results?.map((report) => (
                <li key={report.id}>
                  <div className="muted small">
                    by {report.user.name} · {timeAgo(report.reported_at)}
                  </div>
                  <div className="report-right">
                    <span className="amount">{taka(report.amount)}</span>
                    {user?.id === report.user.id || user?.is_admin
                      ? <button className="icon-btn" onClick={() => del(report)} aria-label="Delete">🗑</button>
                      : <FlagButton type="fare" id={report.id} small />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <button className="link-btn small" onClick={() => setOpen(!open)}>
        {open ? 'Hide reports' : 'Show all reports'}
      </button>
    </div>
  )
}

function FareForm({ meta, initial, onClose, onDone }) {
  const [f, setF] = useState({
    origin: initial.origin,
    destination: initial.destination,
    transport_mode: initial.mode || 'rickshaw',
    amount: '',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const options = getEndpointOptions(meta)

  const updateEndpoint = (side, value) => {
    setF((previous) => ({
      ...previous,
      [side]: value,
      ...(value && value === previous[side === 'origin' ? 'destination' : 'origin']
        ? { [side === 'origin' ? 'destination' : 'origin']: '' }
        : {}),
    }))
  }

  const submit = async (event) => {
    event.preventDefault()

    if (!f.origin || !f.destination) {
      setErr('Please choose both origin and destination.')
      return
    }

    if (f.origin === f.destination) {
      setErr('Origin and destination must be different.')
      return
    }

    setBusy(true)
    setErr('')

    try {
      const payload = {
        ...endpointParams(f.origin, 'origin'),
        ...endpointParams(f.destination, 'destination'),
        transport_mode: f.transport_mode,
        amount: f.amount,
      }

      const result = await api.post('/fare-reports', payload)
      toast('Fare reported. Thank you!')
      onDone(result)
    } catch (error) {
      setErr(error.message)
    } finally {
      setBusy(false)
    }
  }

  if (!meta) return <Spinner />

  return (
    <Modal title="Report a fare" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="row">
          <EndpointPicker
            label="From"
            value={f.origin}
            options={options}
            otherValue={f.destination}
            onChange={(value) => updateEndpoint('origin', value)}
            placeholder="Search starting area or place…"
          />
          <EndpointPicker
            label="To"
            value={f.destination}
            options={options}
            otherValue={f.origin}
            onChange={(value) => updateEndpoint('destination', value)}
            placeholder="Search destination area or place…"
          />
        </div>

        <label>Transport
          <div className="chips wrap">
            {meta.transport_modes.map((mode) => (
              <button
                type="button"
                key={mode.key}
                className={`chip ${f.transport_mode === mode.key ? 'active' : ''}`}
                onClick={() => setF((previous) => ({ ...previous, transport_mode: mode.key }))}
              >
                {MODE_ICON[mode.key]} {mode.label}
              </button>
            ))}
          </div>
        </label>

        <label>Fare you paid (৳)
          <input
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={f.amount}
            onChange={(event) => setF((previous) => ({ ...previous, amount: event.target.value }))}
            required
          />
        </label>

        <p className="small muted">New route? It will be added automatically.</p>
        {err && <div className="form-error">{err}</div>}

        <button
          className="btn btn-block"
          disabled={busy || !f.origin || !f.destination || f.origin === f.destination}
        >
          {busy ? 'Saving…' : 'Submit fare'}
        </button>
      </form>
    </Modal>
  )
}
