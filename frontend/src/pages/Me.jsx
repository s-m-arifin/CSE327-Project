import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client.js'
import { PlaceCard } from '../components/ui.jsx'
import { ask, toast } from '../lib/emitter.js'
import { timeAgo } from '../lib/format.js'
import { useAuth, useFetch } from '../lib/hooks.js'

export default function Me() {
  const user = useAuth()
  const nav = useNavigate()
  const [name, setName] = useState(user.name)
  const [editing, setEditing] = useState(false)
  const notes = useFetch('/notifications')
  const mine = useFetch('/places?mine=1')

  useEffect(() => {
    if (notes.data?.some((n) => !n.is_read)) {
      const t = setTimeout(() => api.post('/notifications/read_all').catch(() => {}), 1500)
      return () => clearTimeout(t)
    }
  }, [notes.data])

  const save = async (e) => {
    e.preventDefault()
    try { await api.patch('/auth/me', { name }); await api.refreshMe(); setEditing(false); toast('Profile updated') } catch (err) { toast(err.message, 'err') }
  }
  const resetDemo = async () => {
    if (!(await ask('Reset all demo data on this device?'))) return
    const { LocalTransport } = await import('../api/localTransport.js')
    LocalTransport.reset()
    api.logout()
    location.reload()
  }

  return (
    <div className="narrow">
      <div className="profile card">
        <span className="avatar lg">{user.name[0]?.toUpperCase()}</span>
        {editing ? (
          <form onSubmit={save} className="inline-form">
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
            <button className="btn btn-sm">Save</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button>
          </form>
        ) : (
          <div>
            <h2>{user.name} <button className="link-btn small" onClick={() => setEditing(true)}>Edit</button></h2>
            <div className="muted small">{user.email} · {user.is_admin ? '🛡️ Admin' : 'Registered user'}</div>
          </div>
        )}
      </div>
      {user.is_admin && <Link to="/admin" className="btn btn-block">🛡️ Open admin panel</Link>}

      <h2 className="sub">Notifications</h2>
      {notes.data?.length ? (
        <ul className="notes">
          {notes.data.map((n) => (
            <li key={n.id} className={n.is_read ? '' : 'unread'}>
              {n.link ? <Link to={n.link}>{n.message}</Link> : <span>{n.message}</span>}
              <span className="muted small">{timeAgo(n.created_at)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="muted small">Nothing new.</p>}

      <h2 className="sub">My places</h2>
      {mine.data?.results.length ? <div className="grid">{mine.data.results.map((p) => <PlaceCard key={p.id} place={p} />)}</div> : <p className="muted small">You have not added any places yet. <Link to="/add">Add one</Link></p>}

      <div className="row-btns spaced">
        <button className="btn btn-ghost" onClick={() => { api.logout(); toast('Logged out'); nav('/') }}>Log out</button>
        {api.mode === 'local' && <button className="btn btn-ghost danger-text" onClick={resetDemo}>Reset demo data</button>}
      </div>
    </div>
  )
}
