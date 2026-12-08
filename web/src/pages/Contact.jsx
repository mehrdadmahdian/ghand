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
      <h1 className="page-title">تماس</h1>
      <p className="muted">
        پیشنهاد، ایراد یا هر پیام دیگری. برای محتوایی که با <Link to="/rules">قوانین</Link> جور نیست،
        دکمه‌ی «گزارش» در صفحه‌ی همان واژه سریع‌تر است.
      </p>
      {sent ? (
        <div className="sent">
          <p><strong>پیامت رسید.</strong> اگر ایمیل گذاشته باشی، پاسخ را همان‌جا می‌فرستیم.</p>
          <Link to="/" className="btn btn-ghost">بازگشت به واژه‌ها</Link>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          {!user && (
            <div className="two-col">
              <input className="input" value={form.name} onChange={set('name')} placeholder="نام (اختیاری)" maxLength={60} />
              <input className="input" type="email" dir="ltr" value={form.email} onChange={set('email')} placeholder="ایمیل (برای پاسخ)" />
            </div>
          )}
          <textarea className="input" rows={6} value={form.body} onChange={set('body')} placeholder="پیام" minLength={5} maxLength={2000} required />
          {err && <p className="form-error">{err}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? '…' : 'ارسال'}</button>
        </form>
      )}
    </div>
  )
}
