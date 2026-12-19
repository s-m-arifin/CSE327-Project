import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client.js'
import { Spinner } from '../components/ui.jsx'
import { toast } from '../lib/emitter.js'
import { useMeta } from '../lib/hooks.js'

export default function PlaceForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const meta = useMeta()
  const [f, setF] = useState({ name: '', address: '', description: '', area_id: '', category_id: '', parent_id: '' })
  const [availablePlaces, setAvailablePlaces] = useState([])
  const [loading, setLoading] = useState(!!id)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    const loadParents = async () => {
      try {
        let page = 1
        let all = []
        let more = true
        while (more && page <= 100) {
          const result = await api.get(`/places?page=${page}`)
          all = all.concat(result.results || result || [])
          more = Boolean(result.next)
          page += 1
        }
        if (alive) setAvailablePlaces(all)
      } catch {
        if (alive) setAvailablePlaces([])
      }
    }
    loadParents()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!id) return
    api.get(`/places/${id}`).then((p) => {
      setF({
        name: p.name,
        address: p.address,
        description: p.description || '',
        area_id: String(p.area.id),
        category_id: String(p.category.id),
        parent_id: p.parent ? String(p.parent.id) : ''
      })
      setLoading(false)
    }).catch((e) => { setErr(e.message); setLoading(false) })
  }, [id])

  const set = (k) => (e) => setF((old) => ({ ...old, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const body = {
        ...f,
        area_id: Number(f.area_id),
        category_id: Number(f.category_id),
        parent_id: f.parent_id ? Number(f.parent_id) : null
      }
      const p = id ? await api.patch(`/places/${id}`, body) : await api.post('/places', body)
      toast(id ? 'Place updated' : 'Place submitted! An admin will review it soon.')
      nav(`/places/${p.id}`, { replace: true })
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }

  if (loading || !meta) return <Spinner />

  const eligibleParents = availablePlaces.filter((p) =>
    p.id !== Number(id) && !p.parent_id && p.status === 'approved'
  )

  return (
    <div className="narrow">
      <h1 className="page-title">{id ? 'Edit place' : 'Add a place'}</h1>
      {!id && <p className="muted">Know a great tong shop, restaurant or park? Share it. New places stay pending until an admin approves them.</p>}
      <form className="form card" onSubmit={submit}>
        <label>Name<input value={f.name} onChange={set('name')} required maxLength={150} placeholder="e.g. Mama Tea Stall" /></label>
        <label>Category
          <div className="chips wrap">
            {meta.categories.map((c) => (
              <button type="button" key={c.id} className={`chip ${f.category_id === String(c.id) ? 'active' : ''}`} onClick={() => setF({ ...f, category_id: String(c.id) })}>{c.icon} {c.name}</button>
            ))}
          </div>
        </label>
        <label>Area
          <select value={f.area_id} onChange={set('area_id')} required>
            <option value="">Choose area…</option>
            {meta.areas.map((a) => <option key={a.id} value={a.id}>{a.display_name || a.name}</option>)}
          </select>
        </label>
        <label>Parent place (optional)
          <select value={f.parent_id} onChange={set('parent_id')}>
            <option value="">No parent — standalone place</option>
            {eligibleParents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <span className="muted small">Choose an approved top-level place to make this place its child. Child places cannot be parents.</span>
        </label>
        <label>Address<input value={f.address} onChange={set('address')} required maxLength={255} placeholder="Road, landmark…" /></label>
        <label>Description<textarea rows={4} value={f.description} onChange={set('description')} placeholder="What is it like? What is it known for?" /></label>
        {err && <div className="form-error">{err}</div>}
        <button className="btn btn-block" disabled={busy || !f.category_id}>{busy ? 'Saving…' : id ? 'Save changes' : 'Submit for approval'}</button>
      </form>
    </div>
  )
}
