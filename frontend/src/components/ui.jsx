import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { api } from '../api/client.js'
import { dialogs, toast, toasts } from '../lib/emitter.js'
import { fmtDate, taka, timeAgo } from '../lib/format.js'
import { useAuth } from '../lib/hooks.js'

export const Spinner = () => <div className="spinner" aria-label="Loading" />

export function Empty({ icon = '🔍', title, children }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
    </div>
  )
}

export function ErrorBox({ error, onRetry }) {
  return (
    <div className="error-box">
      <p>{error?.message || 'Something went wrong.'}</p>
      {onRetry && <button className="btn btn-ghost" onClick={onRetry}>Try again</button>}
    </div>
  )
}

export function Stars({ value = 0, size = 'sm' }) {
  return (
    <span className={`stars stars-${size}`} aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={value >= i - 0.25 ? 'on' : value >= i - 0.75 ? 'half' : ''}>★</span>
      ))}
    </span>
  )
}

export function StarInput({ value, onChange }) {
  return (
    <div className="star-input" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((i) => (
        <button type="button" key={i} className={value >= i ? 'on' : ''} aria-label={`${i} stars`} onClick={() => onChange(i)}>★</button>
      ))}
    </div>
  )
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Toaster() {
  const [items, setItems] = useState([])
  useEffect(() => toasts.on('toast', (t) => {
    setItems((x) => [...x, t])
    setTimeout(() => setItems((x) => x.filter((y) => y.id !== t.id)), 3200)
  }), [])
  return (
    <div className="toaster">
      {items.map((t) => <div key={t.id} className={`toast toast-${t.type}`}>{t.message}</div>)}
    </div>
  )
}

export function RequireAuth({ children, admin = false }) {
  const user = useAuth()
  const loc = useLocation()
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  if (admin && !user.is_admin) return <Empty icon="🔒" title="Admins only">You do not have access to this page.</Empty>
  return children
}

export function LoginPrompt({ text = 'Log in to contribute' }) {
  const loc = useLocation()
  return (
    <Link className="login-prompt" to={`/login?next=${encodeURIComponent(loc.pathname)}`}>
      🔐 {text}
    </Link>
  )
}

const CONF = { none: 'No data', low: 'Few reports', medium: 'Fairly reliable', high: 'Well supported' }

/** Shows a summary object produced by the backend's decorator chain. */
export function SummaryCard({ summary, title, compact = false }) {
  if (!summary || summary.count === 0) {
    return <div className="summary summary-empty"><span className="muted">No reports yet — be the first to add one.</span></div>
  }
  const { average, minimum, maximum, count, latest_report, confidence, is_stale } = summary
  const pct = maximum > minimum ? ((average - minimum) / (maximum - minimum)) * 100 : 50
  return (
    <div className={`summary ${compact ? 'summary-compact' : ''}`}>
      {title && <div className="summary-title">{title}</div>}
      <div className="summary-main">
        <div>
          <div className="summary-avg">{summary.display?.average || taka(average)}</div>
          <div className="muted small">average</div>
        </div>
        <span className={`badge conf-${confidence}`}>{CONF[confidence]}</span>
      </div>
      <div className="range">
        <div className="range-bar"><span style={{ left: `${pct}%` }} /></div>
        <div className="range-labels"><span>{taka(minimum)} min</span><span>max {taka(maximum)}</span></div>
      </div>
      <div className="summary-meta small">
        <span>📊 {count} report{count === 1 ? '' : 's'}</span>
        <span title={fmtDate(latest_report)}>🕒 latest {timeAgo(latest_report)}</span>
      </div>
      {is_stale && <div className="stale small">⚠️ Last report is over 3 months old — prices may have changed.</div>}
    </div>
  )
}

export function FlagButton({ type, id, small }) {
  const user = useAuth()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  if (!user) return null
  const reasons = ['Wrong price / outdated', 'Inappropriate content', 'Spam or fake', 'Duplicate']
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api.post('/flags', { target_type: type, target_id: id, reason })
      toast('Thanks! An admin will review it.')
      setOpen(false)
      setReason('')
    } catch (err) { toast(err.message, 'err') } finally { setBusy(false) }
  }
  return (
    <>
      <button className={`flag-btn ${small ? 'small' : ''}`} onClick={() => setOpen(true)} title="Flag this content">⚑{!small && ' Flag'}</button>
      {open && (
        <Modal title="Flag content" onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="form">
            <div className="chips">
              {reasons.map((r) => (
                <button type="button" key={r} className={`chip ${reason === r ? 'active' : ''}`} onClick={() => setReason(r)}>{r}</button>
              ))}
            </div>
            <label>Reason
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="What is wrong?" required />
            </label>
            <button className="btn" disabled={busy || reason.trim().length < 3}>{busy ? 'Sending…' : 'Send flag'}</button>
          </form>
        </Modal>
      )}
    </>
  )
}

export function PlaceCard({ place }) {
  return (
    <Link to={`/places/${place.id}`} className="place-card">
      <div className="place-thumb" style={place.cover_photo ? { backgroundImage: `url("${place.cover_photo}")` } : undefined}>
        {!place.cover_photo && <span>{place.category?.icon || '📍'}</span>}
      </div>
      <div className="place-body">
        <div className="place-top">
          <h3>{place.name}</h3>
          {place.status !== 'approved' && <span className={`badge status-${place.status}`}>{place.status}</span>}
        </div>
        <div className="muted small">{place.category?.name} · {place.area?.name}</div>
        <div className="place-foot">
          <span className="rating">
            <Stars value={place.avg_rating} /> <span className="small muted">({place.review_count})</span>
          </span>
          {place.price?.count > 0 && <span className="price-pill">avg {place.price.display}</span>}
        </div>
      </div>
    </Link>
  )
}

export function Pager({ data, page, setPage }) {
  if (!data || (!data.next && !data.previous)) return null
  return (
    <div className="pager">
      <button className="btn btn-ghost" disabled={!data.previous} onClick={() => setPage(page - 1)}>← Prev</button>
      <span className="muted small">Page {page} of {Math.ceil(data.count / 12)}</span>
      <button className="btn btn-ghost" disabled={!data.next} onClick={() => setPage(page + 1)}>Next →</button>
    </div>
  )
}

export function ConfirmHost() {
  const [req, setReq] = useState(null)
  useEffect(() => dialogs.on('ask', setReq), [])
  if (!req) return null
  const done = (v) => { req.resolve(v); setReq(null) }
  return (
    <Modal title="Are you sure?" onClose={() => done(false)}>
      <p>{req.message}</p>
      <div className="row-btns">
        <button className={`btn ${req.danger ? 'btn-danger' : ''}`} onClick={() => done(true)}>{req.okText}</button>
        <button className="btn btn-ghost" onClick={() => done(false)}>Cancel</button>
      </div>
    </Modal>
  )
}
