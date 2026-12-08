import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, KINDS } from '../api'
import { useAuth } from '../auth'

export default function NewWord() {
  const { user } = useAuth()
  const nav = useNavigate()
  const [term, setTerm] = useState('')
  const [kind, setKind] = useState('find')
  const [context, setContext] = useState('')
  const [alts, setAlts] = useState(['', '', ''])
  const [err, setErr] = useState('')
  const [dupId, setDupId] = useState(null)
  const [busy, setBusy] = useState(false)

  if (user === undefined) return null
  if (!user) {
    return (
      <div className="card form-card narrow center-text">
        <h1 className="page-title">طرح یک واژه</h1>
        <p className="muted">برای طرح واژه، اول <Link to="/login">وارد شو</Link>.</p>
      </div>
    )
  }

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setDupId(null)
    setBusy(true)
    try {
      const { id } = await api.createWord({ term, kind, context, suggestions: alts.filter((a) => a.trim()) })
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
      <h1 className="page-title">طرح یک واژه</h1>
      <p className="muted">واژه‌ای فرنگی که زیاد به کار می‌رود. اگر معادلی به ذهنت می‌رسد، همین‌جا بنویس.</p>
      <form onSubmit={submit} className="form">
        <label className="field">
          <span>واژه</span>
          <input className="input input-xl" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="نمونه: کامنت" maxLength={60} required autoFocus />
        </label>

        <div className="field">
          <span>نوع</span>
          <div className="kind-pick">
            {Object.entries(KINDS).map(([k, v]) => (
              <label key={k} className={`kind-opt ${kind === k ? 'on' : ''}`}>
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
                <strong>{v.label}</strong>
                <span>{v.hint}</span>
              </label>
            ))}
          </div>
        </div>

        <label className="field">
          <span>جمله‌ی نمونه</span>
          <textarea className="input" value={context} onChange={(e) => setContext(e.target.value)} placeholder="جمله‌ای که این واژه در آن به کار رفته" maxLength={500} rows={3} />
        </label>
        <div className="field">
          <span>پیشنهاد تو (اختیاری)</span>
          <div className="alts">
            {alts.map((a, i) => (
              <input key={i} className="input" value={a} maxLength={60} placeholder={['دیدگاه', 'نظر', 'یادداشت'][i]}
                onChange={(e) => setAlts((xs) => xs.map((x, j) => (j === i ? e.target.value : x)))} />
            ))}
          </div>
        </div>
        {err && (
          <p className="form-error">
            {err} {dupId && <Link to={`/w/${dupId}`}>دیدن آن</Link>}
          </p>
        )}
        <button className="btn btn-primary" disabled={busy || !term.trim()}>{busy ? '…' : 'ثبت'}</button>
      </form>
    </div>
  )
}
