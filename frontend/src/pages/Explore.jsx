import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { qs } from '../api/client.js'
import { Empty, ErrorBox, Pager, PlaceCard, Spinner } from '../components/ui.jsx'
import { useFetch, useMeta } from '../lib/hooks.js'

export default function Explore() {
  const meta = useMeta()
  const [sp, setSp] = useSearchParams()
  const get = (k) => sp.get(k) || ''
  const [q, setQ] = useState(get('q'))
  const [showFilters, setShowFilters] = useState(!!(get('area') || get('min_price') || get('max_price')))
  const page = Number(get('page') || 1)

  // functional update so a late (debounced) change never overwrites a newer one
  const update = (patch) => setSp((prev) => {
    const next = Object.fromEntries(prev.entries())
    Object.assign(next, patch)
    if (!('page' in patch)) delete next.page
    Object.keys(next).forEach((k) => (next[k] === '' || next[k] == null) && delete next[k])
    return next
  }, { replace: true })

  // debounce the search box
  useEffect(() => {
    const t = setTimeout(() => q !== get('q') && update({ q }), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const params = { q: get('q'), category: get('category'), area: get('area'), min_price: get('min_price'), max_price: get('max_price'), sort: get('sort'), page: page > 1 ? page : '' }
  const { data, loading, error, reload } = useFetch(`/places${qs(params)}`)
  const activeFilters = ['area', 'min_price', 'max_price'].filter((k) => get(k)).length

  return (
    <div>
      <section className="hero">
        <h1>Know the price<br />before you go.</h1>
        <p>Community-reported prices, fares and spots around Dhaka.</p>
        <div className="search">
          <span>🔍</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search places by name…" aria-label="Search places" />
          {q && <button className="icon-btn" onClick={() => setQ('')} aria-label="Clear">✕</button>}
        </div>
      </section>

      <div className="chips scroll-x">
        <button className={`chip ${!get('category') ? 'active' : ''}`} onClick={() => update({ category: '' })}>All</button>
        {meta?.categories.map((c) => (
          <button key={c.id} className={`chip ${get('category') === String(c.id) ? 'active' : ''}`} onClick={() => update({ category: String(c.id) })}>
            {c.icon} {c.name}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <button className="btn btn-ghost btn-sm" onClick={() => setShowFilters((s) => !s)}>
          ⚙️ Filters{activeFilters ? ` (${activeFilters})` : ''}
        </button>
        <label className="sort">
          <span className="muted small">Sort</span>
          <select value={get('sort') || 'newest'} onChange={(e) => update({ sort: e.target.value })}>
            {meta?.sort_options.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
      </div>

      {showFilters && (
        <div className="filters card">
          <label>Area
            <select value={get('area')} onChange={(e) => update({ area: e.target.value })}>
              <option value="">Any area</option>
              {meta?.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <div className="row">
            <label>Min avg price (৳)<input type="number" min="0" inputMode="numeric" value={get('min_price')} onChange={(e) => update({ min_price: e.target.value })} /></label>
            <label>Max avg price (৳)<input type="number" min="0" inputMode="numeric" value={get('max_price')} onChange={(e) => update({ max_price: e.target.value })} /></label>
          </div>
          {activeFilters > 0 && <button className="btn btn-ghost btn-sm" onClick={() => update({ area: '', min_price: '', max_price: '' })}>Clear filters</button>}
        </div>
      )}

      {loading && !data ? <Spinner /> : error ? <ErrorBox error={error} onRetry={reload} /> : data?.results.length === 0 ? (
        <Empty title="No places found">Try a different name, category or area — or add the place yourself!</Empty>
      ) : (
        <>
          <p className="muted small result-count">{data?.count} place{data?.count === 1 ? '' : 's'}</p>
          <div className={`grid ${loading ? 'dim' : ''}`}>
            {data?.results.map((p) => <PlaceCard key={p.id} place={p} />)}
          </div>
          <Pager data={data} page={page} setPage={(n) => update({ page: String(n) })} />
        </>
      )}
    </div>
  )
}
