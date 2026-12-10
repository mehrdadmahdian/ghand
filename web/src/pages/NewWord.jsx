import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'

export default function NewWord() {
  const { user } = useAuth()
  const nav = useNavigate()
  const [term, setTerm] = useState('')
  const [termEn, setTermEn] = useState('')
  // No kind choice here: the proposer may not know whether a Persian
  // equivalent exists. The word starts as a plain one; staff or the author
  // can mark it «هیچ معادلی ندارد» later.
  const kind = 'find'
  const [suggestion, setSuggestion] = useState('')
  const [err, setErr] = useState('')
  const [dupId, setDupId] = useState(null)
  const [busy, setBusy] = useState(false)
  // Words already on the site that look like what is being typed.
  const [similar, setSimilar] = useState([])
  // Set when the word was already here and went to staff for a check.
  const [held, setHeld] = useState(null)

  useEffect(() => {
    const q = term.trim()
    if (!q) { setSimilar([]); return }
    let live = true
    const t = setTimeout(() => {
      api.similarWords(q).then((d) => live && setSimilar(d.words)).catch(() => {})
    }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [term])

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
    if (!suggestion.trim()) return setErr('یک معادل فارسی پیشنهاد بده.')
    setBusy(true)
    try {
      // Only the word and one suggestion. The example sentence and the card look
      // can be added later on the word page.
      const res = await api.createWord({ term, termEn: termEn.trim(), kind, context: '', cardColor: '', cardPattern: '', suggestions: [suggestion] })
      if (res.review) setHeld(res)
      else nav(`/w/${res.id}`)
    } catch (e) {
      setErr(e.message)
      if (e.status === 409 && e.data?.id) setDupId(e.data.id)
    } finally {
      setBusy(false)
    }
  }

  if (held) {
    return (
      <div className="card form-card narrow">
        <h1 className="page-title">رفت برای بررسی</h1>
        <p>
          «{term.trim()}» یا واژه‌ای با همین نوشتار از قبل در سایت هست
          {held.wordId && <>: <Link to={`/w/${held.wordId}`}>{held.wordTerm}</Link></>}.
          واژه‌ات را برای بررسی فرستادیم؛ اگر جدا بود منتشر می‌شود، وگرنه پیشنهادهایت به همان واژه اضافه می‌شود. نتیجه را در اعلان‌ها می‌بینی.
        </p>
        <div className="held-actions">
          {held.wordId && <Link className="btn btn-primary" to={`/w/${held.wordId}`}>رفتن به واژه</Link>}
          <Link className="btn btn-ghost" to="/">صفحه‌ی اصلی</Link>
        </div>
      </div>
    )
  }

  const exact = similar.find((w) => w.exact)

  return (
    <div className="card form-card narrow">
      <h1 className="page-title">طرح یک واژه</h1>
      <p className="muted">واژه‌ای فرنگی که زیاد به کار می‌رود، چه معادل فارسی داشته باشد چه هیچ معادلی نداشته باشد.</p>
      <form onSubmit={submit} className="form">
        <label className="field">
          <span>واژه</span>
          <input className="input input-xl" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="نمونه: کامنت" maxLength={60} required autoFocus />
        </label>
        <label className="field">
          <span>شکل انگلیسی (اختیاری)</span>
          <input className="input" dir="ltr" value={termEn} onChange={(e) => setTermEn(e.target.value)} placeholder="e.g. comment" maxLength={60} />
        </label>
        {similar.length > 0 && (
          <div className="similar-words">
            <p className={exact ? 'similar-exact' : 'muted small'}>
              {exact ? 'این واژه از قبل هست. بهتر است پیشنهادت را همان‌جا بدهی:' : 'این‌ها از قبل هست:'}
            </p>
            <ul>
              {similar.map((w) => (
                <li key={w.id} className={w.exact ? 'exact' : ''}>
                  <Link to={`/w/${w.id}`}>{w.term}</Link>
                  {w.top && <span className="muted small"> · {w.top}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <label className="field">
          <span>معادل فارسی پیشنهادی تو</span>
          <input className="input" value={suggestion} onChange={(e) => setSuggestion(e.target.value)} maxLength={60} required placeholder="یک واژه یا یک عبارت" />
        </label>
        {err && (
          <p className="form-error">
            {err} {dupId && <Link to={`/w/${dupId}`}>دیدن آن</Link>}
          </p>
        )}
        <button className="btn btn-primary" disabled={busy || !term.trim() || !suggestion.trim()}>{busy ? '…' : 'ثبت'}</button>
      </form>
    </div>
  )
}
