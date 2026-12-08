import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, timeAgo } from '../api'

// Words people sent that were already on the site (same word once half-spaces,
// Arabic letters and diacritics are folded). Staff merge each one into the
// existing word, or publish it as its own word with a reason.
function WordSide({ title, term, context, suggestions, link, chips }) {
  return (
    <div className="dupe-side">
      <span className="muted small">{title}</span>
      <div className="admin-row-title">
        {link ? <Link to={link} target="_blank" className="strong-link">{term}</Link> : <strong>{term}</strong>}
        {chips}
      </div>
      {context && <p className="admin-quote">{context}</p>}
      {suggestions?.length > 0 ? (
        <p className="small">{suggestions.join('، ')}</p>
      ) : <p className="muted small">بی‌پیشنهاد</p>}
    </div>
  )
}

function DupeRow({ d, reload }) {
  const [adding, setAdding] = useState(false)
  const [term, setTerm] = useState(d.term)
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(fn) {
    setErr('')
    setBusy(true)
    try {
      await fn()
      reload()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const ex = d.existing
  return (
    <div className="card admin-row dupe-row">
      <div className="dupe-pair">
        <WordSide title="فرستاده‌شده" term={d.term} context={d.context} suggestions={d.suggestions}
          link={d.newWordId ? `/w/${d.newWordId}` : null} />
        <WordSide title="از قبل در سایت" term={ex.term} context={ex.context} suggestions={ex.suggestions} link={`/w/${ex.id}`}
          chips={<>{ex.hidden && <span className="chip chip-hidden">پنهان</span>}{ex.queued && <span className="chip">در صف انتشار</span>}</>} />
      </div>
      <p className="muted small dupe-meta">
        از {d.author ? <Link to={`/u/${d.author.username}`}>{d.author.displayName}</Link> : 'کاربر پاک‌شده'} · {timeAgo(d.createdAt)}
        {d.status !== 'pending' && (
          <> · {d.status === 'merged' ? 'یکی شد' : 'جدا منتشر شد'} به دست {d.decidedBy?.displayName || '؟'}{d.reason && <> · «{d.reason}»</>}</>
        )}
      </p>
      {d.status === 'pending' && !adding && (
        <div className="admin-row-actions">
          <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => run(() => api.admin.mergeDupe(d.id))}>یکی کن با «{ex.term}»</button>
          <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setAdding(true)}>جدا منتشر کن</button>
        </div>
      )}
      {adding && (
        <form className="form dupe-add" onSubmit={(e) => { e.preventDefault(); run(() => api.admin.addDupe(d.id, { term, reason })) }}>
          <label className="field">
            <span>نوشتار واژه</span>
            <input className="input" value={term} maxLength={60} onChange={(e) => setTerm(e.target.value)} />
          </label>
          <label className="field">
            <span>چرا جداست؟</span>
            <input className="input" value={reason} maxLength={300} required autoFocus onChange={(e) => setReason(e.target.value)} placeholder="معنای دیگری دارد، در زمینه‌ی دیگری به کار می‌رود…" />
          </label>
          <div className="admin-row-actions">
            <button className="btn btn-sm btn-primary" disabled={busy || reason.trim().length < 2}>انتشار</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAdding(false)}>انصراف</button>
          </div>
        </form>
      )}
      {err && <p className="form-error">{err}</p>}
    </div>
  )
}

export default function AdminDupes() {
  const [status, setStatus] = useState('pending')
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const reload = () => api.admin.dupes(status).then(setData).catch((e) => setErr(e.message))
  useEffect(() => { setData(null); reload() }, [status])

  return (
    <>
      <div className="chips-row">
        {[['pending', 'منتظر بررسی'], ['done', 'بررسی‌شده']].map(([k, l]) => (
          <button key={k} className={`chip-btn ${status === k ? 'on' : ''}`} onClick={() => setStatus(k)}>{l}</button>
        ))}
      </div>
      {err && <p className="form-error">{err}</p>}
      {!data ? <div className="card skeleton" /> : data.dupes.length === 0 ? <div className="empty">چیزی برای بررسی نیست.</div> : (
        <div className="admin-list">
          {data.dupes.map((d) => <DupeRow key={d.id} d={d} reload={reload} />)}
        </div>
      )}
    </>
  )
}
