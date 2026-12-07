import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'

export default function Contact() {
  const { user } = useAuth()
  const [form, setForm] = useState({ name: '', email: '', body: '' })
  const [err, setErr] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      await api.contact(user ? { body: form.body } : form)
      setSent(true)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card form-card narrow">
      <p className="eyebrow">تماس با ما</p>
      <h1 className="page-title">حرفی داری؟ بگو.</h1>
      <p className="muted">
        پیشنهاد، ایراد، ایده یا هر چیز دیگه. اگه چیزی دیدی که با <Link to="/rules">قوانین</Link> جور نیست،
        دکمه‌ی «گزارش» زیر همون واژه سریع‌تره.
      </p>
      {sent ? (
        <div className="sent">
          <p><strong>رسید! 🙏</strong> ممنون که نوشتی. اگه ایمیل گذاشته باشی، جوابت رو همون‌جا می‌دیم.</p>
          <Link to="/" className="btn btn-ghost">برگرد به واژه‌ها</Link>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          {!user && (
            <div className="two-col">
              <input className="input" value={form.name} onChange={set('name')} placeholder="اسمت (دلخواه)" maxLength={60} />
              <input className="input" type="email" dir="ltr" value={form.email} onChange={set('email')} placeholder="ایمیل، اگه جواب می‌خوای" />
            </div>
          )}
          <textarea className="input" rows={6} value={form.body} onChange={set('body')} placeholder="پیامت…" minLength={5} maxLength={2000} required />
          {err && <p className="form-error">{err}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? '…' : 'بفرست'}</button>
        </form>
      )}
    </div>
  )
}
