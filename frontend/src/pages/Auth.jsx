import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client.js'
import { toast } from '../lib/emitter.js'

function AuthForm({ mode }) {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next') || '/'
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const u = mode === 'login' ? await api.login(f.email, f.password) : await api.register(f.name, f.email, f.password)
      toast(`Welcome${mode === 'login' ? ' back' : ''}, ${u.name}!`)
      nav(next, { replace: true })
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const quick = (email, password) => setF({ ...f, email, password })

  return (
    <div className="auth">
      <h1>{mode === 'login' ? 'Welcome back' : 'Create account'}</h1>
      <p className="muted">{mode === 'login' ? 'Log in to add places, prices and reviews.' : 'Join the community and share local prices.'}</p>
      <form className="form card" onSubmit={submit}>
        {mode === 'register' && <label>Display name<input value={f.name} onChange={set('name')} required maxLength={100} autoComplete="name" /></label>}
        <label>Email<input type="email" value={f.email} onChange={set('email')} required autoComplete="email" /></label>
        <label>Password<input type="password" value={f.password} onChange={set('password')} required minLength={6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
        {mode === 'register' && <p className="small muted">Others will only see your display name, never your email.</p>}
        {error && <div className="form-error">{error}</div>}
        <button className="btn btn-block" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Sign up'}</button>
      </form>
      {mode === 'login' && (
        <div className="card quick">
          <div className="small muted">Demo accounts (tap to fill)</div>
          <button className="chip" onClick={() => quick('user@seekdest.app', 'user1234')}>👤 Registered user</button>
          <button className="chip" onClick={() => quick('admin@seekdest.app', 'admin123')}>🛡️ Admin</button>
        </div>
      )}
      <p className="center">
        {mode === 'login'
          ? <>New here? <Link to={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link></>
          : <>Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`}>Log in</Link></>}
      </p>
    </div>
  )
}

export const Login = () => <AuthForm mode="login" />
export const Register = () => <AuthForm mode="register" />
