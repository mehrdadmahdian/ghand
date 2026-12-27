import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { Logo } from '../components/ui'
import PasswordInput from '../components/PasswordInput'
import { safeNext } from '../pending'
import { emailProblem, nameProblem, passwordProblem } from '../validate'

const oauthErrors = {
  state: 'نشست ورود منقضی شد؛ دوباره تلاش کن.',
  denied: 'ورود با گوگل لغو شد.',
  exchange: 'ارتباط با گوگل برقرار نشد.',
  profile: 'ایمیل حساب گوگل تأیید نشده است.',
  google_disabled: 'ورود با گوگل فعال نیست.',
  blocked: 'این حساب مسدود شده است. اگر فکر می‌کنی اشتباهی رخ داده، از صفحه‌ی «تماس» خبر بده.',
}

export default function Login() {
  const { user, setUser, providers } = useAuth()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ email: '', password: '', displayName: '' })
  const [err, setErr] = useState(oauthErrors[params.get('error')] || '')
  const [busy, setBusy] = useState(false)
  // With Google on, it is the main way in; email and password open on demand.
  const [emailOpen, setEmailOpen] = useState(false)
  const showForm = !providers.google || emailOpen || mode === 'register'

  const next = safeNext(params.get('next'))
  useEffect(() => { if (user) nav(next || '/', { replace: true }) }, [user])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    setErr('')
    const problem = emailProblem(form.email) || passwordProblem(form.password) || (mode === 'register' && nameProblem(form.displayName))
    if (problem) return setErr(problem)
    setBusy(true)
    try {
      const d = mode === 'login'
        ? await api.login({ email: form.email, password: form.password })
        : await api.register(form)
      setUser(d.user)
      nav(next || '/')
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-wrap">
      <div className="card auth-card">
        <div className="auth-logo"><Logo size={48} /></div>
        <h1 className="page-title center-text">{mode === 'login' ? 'ورود' : 'ساخت حساب'}</h1>
        <p className="muted center-text">برای رأی دادن و پیشنهاد دادن وارد شو.</p>

        {providers.google && (
          <>
            <a className="btn btn-primary btn-google" href={`/api/auth/google/start${next ? `?next=${encodeURIComponent(next)}` : ''}`}>
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
              ورود با گوگل
            </a>
            {!showForm && (
              <button type="button" className="link center-text" onClick={() => setEmailOpen(true)}>
                ورود با ایمیل و گذرواژه
              </button>
            )}
          </>
        )}

        {showForm && (
          <>
            {providers.google && <div className="divider"><span>یا</span></div>}
            <form onSubmit={submit} className="form" noValidate>
              {mode === 'register' && (
                <input className="input" value={form.displayName} onChange={set('displayName')} placeholder="نام نمایشی" maxLength={40} required />
              )}
              <input className="input" type="email" dir="ltr" value={form.email} onChange={set('email')} placeholder="ایمیل" autoComplete="email" required />
              <PasswordInput value={form.password} onChange={set('password')} placeholder="گذرواژه (دست‌کم ۸ نویسه)"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} maxLength={72} required />
              {err && <p className="form-error">{err}</p>}
              <button className="btn btn-ghost" disabled={busy}>{busy ? '…' : mode === 'login' ? 'ورود' : 'ساخت حساب'}</button>
            </form>
          </>
        )}
        {!showForm && err && <p className="form-error">{err}</p>}

        {mode === 'login' && showForm && (
          <p className="muted center-text switch">
            <Link to="/forgot">گذرواژه‌ام را فراموش کرده‌ام</Link>
          </p>
        )}

        <p className="muted center-text switch">
          {mode === 'login' ? 'حساب نداری؟ ' : 'حساب داری؟ '}
          <button className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr('') }}>
            {mode === 'login' ? 'ساخت حساب' : 'ورود'}
          </button>
        </p>
      </div>
    </div>
  )
}
