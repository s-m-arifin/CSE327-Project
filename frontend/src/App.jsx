import { useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { api } from './api/client.js'
import { ConfirmHost, RequireAuth, Toaster } from './components/ui.jsx'
import { useAuth } from './lib/hooks.js'
import Admin from './pages/Admin.jsx'
import { Login, Register } from './pages/Auth.jsx'
import Explore from './pages/Explore.jsx'
import Fares from './pages/Fares.jsx'
import Me from './pages/Me.jsx'
import PlaceDetail from './pages/PlaceDetail.jsx'
import PlaceForm from './pages/PlaceForm.jsx'
import Saved from './pages/Saved.jsx'

function useUnread(user) {
  const [n, setN] = useState(0)
  const loc = useLocation()
  useEffect(() => {
    if (!user) { setN(0); return }
    api.get('/notifications').then((l) => setN(l.filter((x) => !x.is_read).length)).catch(() => {})
  }, [user, loc.pathname])
  return n
}

export default function App() {
  const user = useAuth()
  const unread = useUnread(user)
  const loc = useLocation()
  useEffect(() => { api.refreshMe() }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand"><span className="logo">📍</span><span>Seek<b>Dest</b></span></Link>
        <nav className="top-links">
          <NavLink to="/" end>Explore</NavLink>
          <NavLink to="/fares">Fares</NavLink>
          <NavLink to="/add">Add place</NavLink>
          <NavLink to="/saved">Saved</NavLink>
          {user?.is_admin && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="top-right">
          {user?.is_admin && <Link to="/admin" className="admin-pill">Admin</Link>}
          {user ? (
            <Link to="/me" className="avatar" title={user.name}>
              {user.name?.[0]?.toUpperCase()}
              {unread > 0 && <span className="dot">{unread}</span>}
            </Link>
          ) : (
            <Link to="/login" className="btn btn-sm">Log in</Link>
          )}
        </div>
      </header>
      {api.mode === 'local' && loc.pathname === '/' && (
        <div className="demo-banner">Demo mode · data is saved on this device · try <b>user@seekdest.app</b> / <b>user1234</b> or <b>admin@seekdest.app</b> / <b>admin123</b></div>
      )}

      <main className="content">
        <Routes>
          <Route path="/" element={<Explore />} />
          <Route path="/places/:id" element={<PlaceDetail />} />
          <Route path="/places/:id/edit" element={<RequireAuth><PlaceForm /></RequireAuth>} />
          <Route path="/add" element={<RequireAuth><PlaceForm /></RequireAuth>} />
          <Route path="/fares" element={<Fares />} />
          <Route path="/saved" element={<RequireAuth><Saved /></RequireAuth>} />
          <Route path="/me" element={<RequireAuth><Me /></RequireAuth>} />
          <Route path="/admin" element={<RequireAuth admin><Admin /></RequireAuth>} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="*" element={<div className="empty"><h3>Page not found</h3><Link to="/">Go home</Link></div>} />
        </Routes>
      </main>

      <nav className="tabbar">
        <NavLink to="/" end><span>🧭</span>Explore</NavLink>
        <NavLink to="/fares"><span>🛺</span>Fares</NavLink>
        <NavLink to="/add" className="tab-add"><span>＋</span>Add</NavLink>
        <NavLink to="/saved"><span>♥</span>Saved</NavLink>
        <NavLink to={user ? '/me' : '/login'}>
          <span className="tab-me">👤{unread > 0 && <i className="dot">{unread}</i>}</span>{user ? 'Me' : 'Log in'}
        </NavLink>
      </nav>
      <Toaster />
      <ConfirmHost />
    </div>
  )
}
