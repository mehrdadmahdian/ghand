import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { colorOf, patternOf, StylePicker } from '../components/share'

export default function NewWord() {
  const { user } = useAuth()
  const nav = useNavigate()
  const [term, setTerm] = useState('')
  // No kind choice here: the proposer may not know whether a Persian
  // equivalent exists. The word starts as a plain one; staff or the author
  // can mark it «هیچ معادلی ندارد» later.
  const kind = 'find'
  const [context, setContext] = useState('')
  const [alts, setAlts] = useState(['', '', ''])
  const [err, setErr] = useState('')
  const [dupId, setDupId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [color, setColor] = useState(colorOf('paper'))
  const [pattern, setPattern] = useState(patternOf('none'))
  // Untouched = no look saved, so the card opens with a library picture.
  const [styled, setStyled] = useState(false)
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
    setBusy(true)
    try {
      const res = await api.createWord({ term, kind, context, cardColor: styled ? color.key : '', cardPattern: styled ? pattern.key : '', suggestions: alts.filter((a) => a.trim()) })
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
          <span>جمله‌ی نمونه</span>
          <textarea className="input" value={context} onChange={(e) => setContext(e.target.value)} placeholder="جمله‌ای که این واژه در آن به کار رفته" maxLength={500} rows={3} />
        </label>
        <div className="field">
          <span>پیشنهاد تو (اختیاری)</span>
          <div className="alts">
            {alts.map((a, i) => (
              <input key={i} className="input" value={a} maxLength={60} placeholder={['دیدگاه', 'نظر', 'نظر خود را نوشتن'][i]}
                onChange={(e) => setAlts((xs) => xs.map((x, j) => (j === i ? e.target.value : x)))} />
            ))}
          </div>
        </div>
        <div className="field">
          <span>طرح کارت هم‌رسانی</span>
          <p className="muted small">پیش‌فرض کارتی که دیگران برای هم‌رسانی این واژه می‌سازند. بعداً هم عوض می‌شود.</p>
          <div className="new-style">
            <StylePicker color={color} pattern={pattern} dimmed={!styled} caption={styled ? undefined : 'تا رنگی انتخاب نکنی، کارت با یکی از تصویرها ساخته می‌شود.'}
              onColor={(c) => { setStyled(true); setColor(c) }} onPattern={(p) => { setStyled(true); setPattern(p) }} />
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
