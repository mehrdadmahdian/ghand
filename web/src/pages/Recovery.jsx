import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import PasswordInput from '../components/PasswordInput'
import { emailProblem, passwordProblem } from '../validate'

// Confirms the address behind a link from the sign-up email.
export function VerifyEmail() {
  const [params] = useSearchParams()
  const { user, setUser } = useAuth()
  const [state, setState] = useState('busy')
  const [err, setErr] = useState('')
  const token = params.get('token') || ''

  useEffect(() => {
    if (!token) { setErr('پیوند ناقص است.'); setState('error'); return }
    api.verifyEmail(token)
      .then((d) => { setState('done'); if (user) setUser(d.user) })
      .catch((e) => { setErr(e.message); setState('error') })
  }, [token])

  return (
    <div className="card form-card narrow center-text">
      {state === 'busy' && <p className="muted">در حال تأیید…</p>}
      {state === 'done' && (
        <>
          <h1 className="page-title">ایمیلت تأیید شد</h1>
          <p className="muted">حالا می‌توانی رأی بدهی و پیشنهاد بگذاری.</p>
          <Link to="/" className="btn btn-primary">دیدن واژه‌ها</Link>
        </>
      )}
      {state === 'error' && (
        <>
          <h1 className="page-title">تأیید نشد</h1>
          <p className="form-error">{err}</p>
          {user && !user.emailVerified && <p className="muted">از بالای صفحه می‌توانی پیوند تازه بگیری.</p>}
          <Link to="/" className="btn">بازگشت به صفحه‌ی اصلی</Link>
        </>
      )}
    </div>
  )
}

// Asks for the email and sends a reset link. Always shows the same answer.
export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  async function submit(e) {
    e.preventDefault()
    setErr('')
    const problem = emailProblem(email)
    if (problem) return setErr(problem)
    setBusy(true)
    try {
      const d = await api.forgotPassword(email)
      setMsg(d.message)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card form-card narrow">
      <h1 className="page-title center-text">بازیابی گذرواژه</h1>
      {msg ? (
        <p className="muted center-text">{msg}</p>
      ) : (
        <form onSubmit={submit} className="form" noValidate>
          <input className="input" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ایمیل حسابت" autoComplete="email" required />
          {err && <p className="form-error">{err}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? '…' : 'فرستادن پیوند'}</button>
        </form>
      )}
      <p className="muted center-text switch"><Link to="/login">بازگشت به ورود</Link></p>
    </div>
  )
}

// Sets a new password from the link in the reset email.
export function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e) {
    e.preventDefault()
    setErr('')
    const problem = passwordProblem(password)
    if (problem) return setErr(problem)
    setBusy(true)
    try {
      await api.resetPassword(token, password)
      setDone(true)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card form-card narrow">
      <h1 className="page-title center-text">گذرواژه‌ی تازه</h1>
      {done ? (
        <>
          <p className="muted center-text">گذرواژه عوض شد. با گذرواژه‌ی تازه وارد شو.</p>
          <Link to="/login" className="btn btn-primary">ورود</Link>
        </>
      ) : !token ? (
        <p className="form-error center-text">پیوند ناقص است. <Link to="/forgot">یک پیوند تازه بگیر</Link>.</p>
      ) : (
        <form onSubmit={submit} className="form" noValidate>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="گذرواژه‌ی تازه (دست‌کم ۸ نویسه)" autoComplete="new-password" minLength={8} maxLength={72} required />
          {err && <p className="form-error">{err} {err.includes('معتبر نیست') && <Link to="/forgot">پیوند تازه</Link>}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? '…' : 'ذخیره'}</button>
        </form>
      )}
    </div>
  )
}
