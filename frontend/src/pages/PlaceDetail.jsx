import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client.js'
import { Empty, ErrorBox, FlagButton, LoginPrompt, Modal, Spinner, StarInput, Stars, SummaryCard } from '../components/ui.jsx'
import { ask, toast } from '../lib/emitter.js'
import { fmtDate, resizeImage, taka, timeAgo } from '../lib/format.js'
import { useAuth, useFetch } from '../lib/hooks.js'

export default function PlaceDetail() {
  const { id } = useParams()
  const user = useAuth()
  const nav = useNavigate()
  const { data: place, loading, error, reload } = useFetch(`/places/${id}`, [user?.id])
  const [tab, setTab] = useState('prices')

  if (loading && !place) return <Spinner />
  if (error) return error.status === 404 ? <Empty icon="🤷" title="Place not found">It may be pending approval or removed.</Empty> : <ErrorBox error={error} onRetry={reload} />

  const toggleFav = async () => {
    try {
      if (place.is_favourite) await api.del(`/places/${id}/favourite`)
      else await api.post(`/places/${id}/favourite`)
      toast(place.is_favourite ? 'Removed from saved' : 'Saved ♥')
      reload()
    } catch (e) { toast(e.message, 'err') }
  }
  const remove = async () => {
    if (!(await ask(`Delete "${place.name}"? This cannot be undone.`))) return
    try { await api.del(`/places/${id}`); toast('Place deleted'); nav('/') } catch (e) { toast(e.message, 'err') }
  }

  return (
    <div className="detail">
      <Gallery place={place} />
      <div className="detail-head">
        <div>
          <div className="muted small">{place.category.icon} {place.category.name} · {place.area.name}</div>
          <h1>{place.name}</h1>
          <div className="muted">📍 {place.address}</div>
          <div className="rating-line">
            <Stars value={place.avg_rating} size="md" />
            <b>{place.avg_rating ? place.avg_rating.toFixed(1) : '–'}</b>
            <span className="muted small">({place.review_count} review{place.review_count === 1 ? '' : 's'})</span>
          </div>
        </div>
        <div className="detail-actions">
          {user && <button className={`fav-btn ${place.is_favourite ? 'on' : ''}`} onClick={toggleFav} aria-label="Save">{place.is_favourite ? '♥' : '♡'}</button>}
          <FlagButton type="place" id={place.id} small />
        </div>
      </div>

      {place.status !== 'approved' && (
        <div className={`notice status-${place.status}`}>
          {place.status === 'pending' ? '⏳ Waiting for admin approval — only you and admins can see this place.' : '❌ This place was rejected. Edit it to send it for review again.'}
          {user?.is_admin && place.status === 'pending' && (
            <div className="row-btns">
              <button className="btn btn-sm" onClick={() => api.post(`/places/${id}/approve`).then(reload)}>Approve</button>
              <button className="btn btn-sm btn-danger" onClick={() => api.post(`/places/${id}/reject`).then(reload)}>Reject</button>
            </div>
          )}
        </div>
      )}

      {place.description && <p className="description">{place.description}</p>}
      {place.parent && (
        <div className="notice">
          Part of <Link to={`/places/${place.parent.id}`}>{place.parent.name}</Link>
        </div>
      )}
      {place.child_places?.length > 0 && (
        <section className="child-places">
          <h2>Places inside {place.name}</h2>
          <div className="item-list">
            {place.child_places.map((child) => (
              <Link key={child.id} to={`/places/${child.id}`} className="card">
                <strong>{child.name}</strong>
                <div className="muted small">{child.category.icon} {child.category.name} · {child.area.name}</div>
              </Link>
            ))}
          </div>
        </section>
      )}
      <div className="muted small">Added by {place.submitted_by?.name} · {fmtDate(place.created_at)}</div>
      {place.can_edit && (
        <div className="row-btns">
          <Link className="btn btn-ghost btn-sm" to={`/places/${id}/edit`}>✏️ Edit</Link>
          <button className="btn btn-ghost btn-sm danger-text" onClick={remove}>🗑 Delete</button>
        </div>
      )}

      <div className="tabs">
        {[['prices', '💰 Prices'], ['reviews', `⭐ Reviews (${place.review_count})`], ['photos', `📷 Photos (${place.photos.length})`]].map(([k, l]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'prices' && <Prices place={place} onChange={reload} />}
      {tab === 'reviews' && <Reviews place={place} onChange={reload} />}
      {tab === 'photos' && <Photos place={place} onChange={reload} />}
    </div>
  )
}

function Gallery({ place }) {
  const [i, setI] = useState(0)
  if (!place.photos.length) return <div className="gallery gallery-empty"><span>{place.category.icon}</span></div>
  const p = place.photos[Math.min(i, place.photos.length - 1)]
  return (
    <div className="gallery" style={{ backgroundImage: `url("${p.image_url}")` }}>
      {place.photos.length > 1 && (
        <div className="gallery-dots">
          {place.photos.map((x, j) => <button key={x.id} className={j === i ? 'on' : ''} onClick={() => setI(j)} aria-label={`Photo ${j + 1}`} />)}
        </div>
      )}
      {p.caption && <div className="gallery-caption">{p.caption}</div>}
    </div>
  )
}

function Prices({ place, onChange }) {
  const user = useAuth()
  const [open, setOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const reports = useFetch(`/price-reports?place=${place.id}`, [place])
  const items = place.price_summary.items
  const del = async (r) => {
    if (!(await ask('Delete this price report?'))) return
    try { await api.del(`/price-reports/${r.id}`); onChange() } catch (e) { toast(e.message, 'err') }
  }
  return (
    <section>
      <div className="section-head">
        <h2>Price summary</h2>
        {user ? (place.status === 'approved' && <button className="btn btn-sm" onClick={() => setOpen(true)}>＋ Report price</button>) : null}
      </div>
      {!user && <LoginPrompt text="Log in to report a price" />}
      {items.length === 0 ? <SummaryCard summary={place.price_summary.overall} /> : (
        <div className="item-list">
          {(showAll ? items : items.slice(0, 4)).map((it) => <SummaryCard key={it.item_name} title={it.item_name} summary={it} compact />)}
          {items.length > 4 && <button className="btn btn-ghost btn-sm" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show less' : `Show all ${items.length} items`}</button>}
        </div>
      )}

      <h3 className="sub">Recent reports</h3>
      {reports.data?.results.length ? (
        <ul className="report-list">
          {reports.data.results.map((r) => (
            <li key={r.id}>
              <div><b>{r.item_name}</b><div className="muted small">by {r.user.name} · {timeAgo(r.reported_at)}</div></div>
              <div className="report-right">
                <span className="amount">{taka(r.amount)}</span>
                {(user?.id === r.user.id || user?.is_admin) ? <button className="icon-btn" onClick={() => del(r)} aria-label="Delete">🗑</button> : <FlagButton type="price" id={r.id} small />}
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="muted small">No reports yet.</p>}

      {open && <PriceForm place={place} items={items.map((x) => x.item_name)} onClose={() => setOpen(false)} onDone={() => { setOpen(false); onChange() }} />}
    </section>
  )
}

function PriceForm({ place, items, onClose, onDone }) {
  const [f, setF] = useState({ item_name: '', amount: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      await api.post('/price-reports', { place: place.id, ...f })
      toast('Price reported. Thank you!')
      onDone()
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Report a price at ${place.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>Item
          <input list="items" value={f.item_name} onChange={(e) => setF({ ...f, item_name: e.target.value })} placeholder="e.g. Cha (milk tea)" required maxLength={120} />
          <datalist id="items">{items.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        {items.length > 0 && (
          <div className="chips">{items.slice(0, 6).map((x) => <button type="button" key={x} className={`chip ${f.item_name === x ? 'active' : ''}`} onClick={() => setF({ ...f, item_name: x })}>{x}</button>)}</div>
        )}
        <label>Price you paid (৳)
          <input type="number" inputMode="decimal" min="0.01" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required />
        </label>
        {err && <div className="form-error">{err}</div>}
        <button className="btn btn-block" disabled={busy}>{busy ? 'Saving…' : 'Submit report'}</button>
      </form>
    </Modal>
  )
}

function Reviews({ place, onChange }) {
  const user = useAuth()
  const [page, setPage] = useState(1)
  const { data, reload } = useFetch(`/places/${place.id}/reviews?page=${page}`, [place])
  const mine = data?.results.find((r) => r.user.id === user?.id)
  const [editing, setEditing] = useState(null)

  const del = async (r) => {
    if (!(await ask('Delete your review?'))) return
    try { await api.del(`/reviews/${r.id}`); toast('Review deleted'); onChange(); reload() } catch (e) { toast(e.message, 'err') }
  }
  return (
    <section>
      <div className="section-head">
        <h2>Reviews</h2>
        {user && data && place.status === 'approved' && (mine
          ? <button className="btn btn-ghost btn-sm" onClick={() => setEditing(mine)}>✏️ Edit your review</button>
          : <button className="btn btn-sm" onClick={() => setEditing({})}>＋ Write review</button>)}
      </div>
      {!user && <LoginPrompt text="Log in to write a review" />}
      {data?.results.length === 0 && <p className="muted">No reviews yet.</p>}
      <ul className="reviews">
        {data?.results.map((r) => (
          <li key={r.id} className="review">
            <div className="review-head">
              <span className="avatar sm">{r.user.name[0]}</span>
              <div><b>{r.user.name}</b><div className="muted small">{timeAgo(r.created_at)}</div></div>
              <Stars value={r.rating} />
            </div>
            {r.comment && <p>{r.comment}</p>}
            <div className="review-actions">
              {user?.id === r.user.id ? (
                <><button className="link-btn" onClick={() => setEditing(r)}>Edit</button><button className="link-btn danger-text" onClick={() => del(r)}>Delete</button></>
              ) : (
                <>{user?.is_admin && <button className="link-btn danger-text" onClick={() => del(r)}>Remove</button>}<FlagButton type="review" id={r.id} small /></>
              )}
            </div>
          </li>
        ))}
      </ul>
      {data?.next || data?.previous ? (
        <div className="pager">
          <button className="btn btn-ghost btn-sm" disabled={!data.previous} onClick={() => setPage(page - 1)}>← Newer</button>
          <button className="btn btn-ghost btn-sm" disabled={!data.next} onClick={() => setPage(page + 1)}>Older →</button>
        </div>
      ) : null}
      {editing && <ReviewForm place={place} review={editing.id ? editing : null} onClose={() => setEditing(null)} onDone={() => { setEditing(null); onChange(); reload() }} />}
    </section>
  )
}

function ReviewForm({ place, review, onClose, onDone }) {
  const [rating, setRating] = useState(review?.rating || 0)
  const [comment, setComment] = useState(review?.comment || '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    if (!rating) { setErr('Please choose a rating from 1 to 5.'); return }
    setBusy(true)
    try {
      if (review) await api.patch(`/reviews/${review.id}`, { rating, comment })
      else await api.post('/reviews', { place: place.id, rating, comment })
      toast(review ? 'Review updated' : 'Review posted')
      onDone()
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={review ? 'Edit your review' : `Review ${place.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <StarInput value={rating} onChange={setRating} />
        <label>Comment<textarea rows={4} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What was it like? Was it worth the price?" /></label>
        {err && <div className="form-error">{err}</div>}
        <button className="btn btn-block" disabled={busy}>{busy ? 'Saving…' : review ? 'Save changes' : 'Post review'}</button>
      </form>
    </Modal>
  )
}

function Photos({ place, onChange }) {
  const user = useAuth()
  const [busy, setBusy] = useState(false)
  const [caption, setCaption] = useState('')
  const [view, setView] = useState(null)
  const upload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      const small = file.type === 'image/gif' ? file : await resizeImage(file, api.mode === 'local' ? 900 : 1600, api.mode === 'local' ? 0.7 : 0.82)
      const fd = new FormData()
      fd.append('place', place.id)
      fd.append('caption', caption)
      fd.append('image', small)
      await api.post('/photos', fd)
      setCaption('')
      toast('Photo uploaded')
      onChange()
    } catch (err) { toast(err.message, 'err') } finally { setBusy(false) }
  }
  const del = async (p) => {
    if (!(await ask('Remove this photo?'))) return
    try { await api.del(`/photos/${p.id}`); setView(null); onChange() } catch (e) { toast(e.message, 'err') }
  }
  return (
    <section>
      <div className="section-head"><h2>Photos</h2></div>
      {user ? (
        <div className="upload card">
          <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption (optional)" maxLength={200} />
          <label className={`btn btn-sm ${busy ? 'disabled' : ''}`}>
            {busy ? 'Uploading…' : '📷 Add photo'}
            <input type="file" accept="image/*" hidden onChange={upload} disabled={busy} />
          </label>
        </div>
      ) : <LoginPrompt text="Log in to upload photos" />}
      {place.photos.length === 0 ? <p className="muted">No photos yet.</p> : (
        <div className="photo-grid">
          {place.photos.map((p) => (
            <button key={p.id} className="photo" style={{ backgroundImage: `url("${p.image_url}")` }} onClick={() => setView(p)} aria-label={p.caption || 'Photo'} />
          ))}
        </div>
      )}
      {view && (
        <Modal title={view.caption || 'Photo'} onClose={() => setView(null)}>
          <img src={view.image_url} alt={view.caption} className="photo-full" />
          <div className="row-between">
            <span className="muted small">by {view.user.name} · {timeAgo(view.uploaded_at)}</span>
            {user?.id === view.user.id || user?.is_admin ? <button className="btn btn-sm btn-danger" onClick={() => del(view)}>Remove</button> : <FlagButton type="photo" id={view.id} />}
          </div>
        </Modal>
      )}
    </section>
  )
}
