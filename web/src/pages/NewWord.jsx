import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'

export default function NewWord() {
  const { user } = useAuth()
  const nav = useNavigate()
  const [term, setTerm] = useState('')
  const [context, setContext] = useState('')
  const [alts, setAlts] = useState(['', '', ''])
  const [err, setErr] = useState('')
  const [dupId, setDupId] = useState(null)
  const [busy, setBusy] = useState(false)

  if (user === undefined) return null
  if (!user) {
    return (
      <div className="card form-card narrow center-text">
        <h1 className="page-title">یک واژه به رأی بگذار</h1>
        <p className="muted">برای گذاشتن یک واژه به رأی، اول <Link to="/login">وارد شو</Link>.</p>
      </div>
    )
  }

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setDupId(null)
    setBusy(true)
    try {
      const { id } = await api.createWord({ term, context, suggestions: alts.filter((a) => a.trim()) })
      nav(`/w/${id}`)
    } catch (e) {
      setErr(e.message)
      if (e.status === 409 && e.data?.id) setDupId(e.data.id)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card form-card narrow">
      <p className="eyebrow">رفراندوم تازه</p>
      <h1 className="page-title">کدام واژه آزارت می‌دهد؟</h1>
      <p className="muted">واژه‌ی بیگانه یا نامأنوسی که زیاد می‌بینی را بنویس. اگر جایگزینی به ذهنت می‌رسد، همین‌جا پیشنهاد بده.</p>
      <form onSubmit={submit} className="form">
        <label className="field">
          <span>واژه</span>
          <input className="input input-xl" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="مثلاً: کامنت" maxLength={60} required autoFocus />
        </label>
        <label className="field">
          <span>کجا و چطور به کار می‌رود؟</span>
          <textarea className="input" value={context} onChange={(e) => setContext(e.target.value)} placeholder="یک جمله‌ی نمونه از شبکه‌های اجتماعی…" maxLength={500} rows={3} />
        </label>
        <div className="field">
          <span>پیشنهادهای تو (اختیاری)</span>
          <div className="alts">
            {alts.map((a, i) => (
              <input key={i} className="input" value={a} maxLength={60} placeholder={['دیدگاه', 'نظر', 'یادداشت'][i]}
                onChange={(e) => setAlts((xs) => xs.map((x, j) => (j === i ? e.target.value : x)))} />
            ))}
          </div>
        </div>
        {err && (
          <p className="form-error">
            {err} {dupId && <Link to={`/w/${dupId}`}>رفتن به آن واژه</Link>}
          </p>
        )}
        <button className="btn btn-primary" disabled={busy || !term.trim()}>{busy ? '…' : 'به رأی بگذار'}</button>
      </form>
    </div>
  )
}
