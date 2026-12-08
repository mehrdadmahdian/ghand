import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, can, faNum, KINDS, REPORT_REASONS, timeAgo } from '../api'
import { useAuth } from '../auth'
import { AuthorChip, Modal, VoteButton } from '../components/ui'
import { ShareSheet } from '../components/share'

function ReportDialog({ word, onClose }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [sent, setSent] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setErr('')
    try {
      await api.report(word.id, { reason, note })
      setSent(true)
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal title="گزارش این واژه" onClose={onClose}>
      {sent ? (
        <div className="center-text">
          <p>گزارش ثبت شد و بررسی می‌شود. ممنون.</p>
          <button className="btn btn-primary" onClick={onClose}>بستن</button>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          <p className="muted">مشکل چیست؟</p>
          <div className="radio-list">
            {Object.entries(REPORT_REASONS).map(([k, label]) => (
              <label key={k} className={`radio ${reason === k ? 'on' : ''}`}>
                <input type="radio" name="reason" value={k} checked={reason === k} onChange={() => setReason(k)} />
                {label}
              </label>
            ))}
          </div>
          <textarea className="input" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="توضیح (اختیاری)" />
          {err && <p className="form-error">{err}</p>}
          <button className="btn btn-primary" disabled={!reason}>ثبت گزارش</button>
        </form>
      )}
    </Modal>
  )
}

export default function WordPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const [word, setWord] = useState(null)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [formErr, setFormErr] = useState('')
  const [sending, setSending] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [editing, setEditing] = useState(null) // suggestion being edited by staff

  const load = () => api.word(id).then(setWord).catch((e) => setError(e.message))
  useEffect(() => { setWord(null); load() }, [id, user?.id])

  if (error) return <div className="empty">{error} <Link to="/">بازگشت به صفحه‌ی اصلی</Link></div>
  if (!word) return <div className="card skeleton tall" />

  const suggestions = word.suggestions || []
  const sentence = (word.context || '').replace(/^(مثلاً?|نمونه)\s*[:：]\s*/, '')
  const modWords = can(user, 'words.moderate')
  const modSugg = can(user, 'suggestions.moderate')
  const totalVotes = suggestions.reduce((n, s) => n + s.up + s.down, 0)
  const positive = suggestions.reduce((n, s) => n + s.up, 0)
  const share = (s) => (positive ? Math.round((s.up / positive) * 100) : 0)
  // The word's example sentence with this suggestion in place of the loanword.
  const example = (s) => {
    const ctx = sentence
    if (!ctx.includes(word.term)) return null
    const parts = ctx.split(word.term)
    return parts.flatMap((p, i) => (i ? [<strong key={i}>{s.text}</strong>, p] : [p]))
  }
  const coin = word.kind === 'coin'

  function update(s) {
    setWord((w) => ({ ...w, suggestions: w.suggestions.map((x) => (x.id === s.id ? s : x)) }))
  }

  async function submit(e) {
    e.preventDefault()
    setFormErr('')
    setSending(true)
    try {
      await api.suggest(word.id, { text, note })
      setText('')
      setNote('')
      await load()
    } catch (err) {
      setFormErr(err.message)
    } finally {
      setSending(false)
    }
  }

  async function toggleHidden() {
    await api.admin.hideWord(word.id, !word.hidden)
    load()
  }

  async function saveSuggestion(e) {
    e.preventDefault()
    try {
      await api.admin.editSuggestion(editing.id, { text: editing.text, note: editing.note })
      setEditing(null)
      load()
    } catch (err) {
      setEditing({ ...editing, err: err.message })
    }
  }

  async function toggleOfficial(s) {
    await api.admin.editSuggestion(s.id, { official: !s.isOfficial })
    load()
  }

  async function removeSuggestion(s) {
    if (!window.confirm(`پیشنهاد «${s.text}» پاک شود؟`)) return
    await api.admin.deleteSuggestion(s.id)
    load()
  }

  return (
    <div className="wp">
      <aside className="wp-side">
        <div className="wp-side-in">
          <p className="wp-kind">
            {KINDS[word.kind]?.label}
            {word.hidden && <span className="chip chip-hidden">پنهان از همه</span>}
          </p>
          <p className="wp-q">{coin ? 'برای این واژه چه معادلی بسازیم؟' : 'به‌جای این واژه چه بگوییم؟'}</p>
          <h1 className="wp-term">{word.term}</h1>
          {sentence && (
            <p className="wp-context"><span className="wp-label">نمونه</span>{sentence}</p>
          )}
          <dl className="wp-facts">
            <div><dt>پیشنهاد</dt><dd>{faNum(suggestions.length)}</dd></div>
            <div><dt>رأی</dt><dd>{faNum(totalVotes)}</dd></div>
          </dl>
          <p className="wp-by">
            {word.author ? <>طرح از <AuthorChip author={word.author} /></> : 'طرح اولیه‌ی سایت'} · {timeAgo(word.createdAt)}
          </p>
          <div className="wp-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => setSharing(true)}>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden><path fill="currentColor" d="M18 16a3 3 0 0 0-2.4 1.2l-6.7-3.4a3 3 0 0 0 0-1.6l6.7-3.4A3 3 0 1 0 15 7l-6.7 3.4a3 3 0 1 0 0 3.2L15 17a3 3 0 1 0 3-1z" /></svg>
              کارت هم‌رسانی
            </button>
            {user && !modWords && (
              <button className="btn-link" onClick={() => setReporting(true)}>گزارش</button>
            )}
            {modWords && (
              <button className="btn-link" onClick={toggleHidden}>{word.hidden ? 'نمایش دوباره' : 'پنهان کن'}</button>
            )}
          </div>
          <p className="wp-hint">{KINDS[word.kind]?.hint}</p>
        </div>
      </aside>

      <section className="wp-main">
        <h2 className="wp-h">پیشنهادها</h2>
        {suggestions.length === 0 && <div className="empty">هنوز پیشنهادی ثبت نشده.</div>}
        <ol className="wp-list">
          {suggestions.map((s, i) => (
            <li key={s.id} className={`wp-item ${i === 0 && s.up > 0 ? 'is-lead' : ''}`}>
              <span className="wp-rank">{faNum(i + 1)}</span>
              <div className="wp-body">
                {editing?.id === s.id ? (
                  <form className="wp-edit" onSubmit={saveSuggestion}>
                    <input className="input" value={editing.text} maxLength={60} required onChange={(e) => setEditing({ ...editing, text: e.target.value })} aria-label="پیشنهاد" />
                    <input className="input" value={editing.note} maxLength={200} placeholder="توضیح" onChange={(e) => setEditing({ ...editing, note: e.target.value })} aria-label="توضیح" />
                    {editing.err && <p className="form-error">{editing.err}</p>}
                    <div className="wp-edit-actions">
                      <button className="btn btn-sm btn-primary">ذخیره</button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(null)}>انصراف</button>
                    </div>
                  </form>
                ) : (
                  <div className="wp-line">
                    <span className="wp-text">{s.text}</span>
                    <VoteButton suggestion={s} onChange={update} />
                  </div>
                )}
                {example(s) ? <p className="wp-example">{example(s)}</p> : s.note && <p className="wp-example">{s.note}</p>}
                {example(s) && s.note && <p className="wp-note">{s.note}</p>}
                <div className="wp-foot">
                  <div className="wp-bar"><span style={{ width: `${share(s)}%` }} /></div>
                  {positive > 0 && <span className="wp-pct">٪{faNum(share(s))}</span>}
                  <span className="wp-author">{s.isOfficial ? 'پیشنهاد اولیه' : s.author ? <Link to={`/u/${s.author.username}`}>{s.author.displayName}</Link> : 'ناشناس'}</span>
                  {modSugg && (
                    <span className="wp-mod">
                      <button className="btn-link" onClick={() => setEditing({ id: s.id, text: s.text, note: s.note || '' })}>ویرایش</button>
                      <button className="btn-link" onClick={() => toggleOfficial(s)}>{s.isOfficial ? 'برداشتن «اولیه»' : 'پیشنهاد اولیه کن'}</button>
                      <button className="link-danger" onClick={() => removeSuggestion(s)}>پاک کن</button>
                    </span>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>

        <div className="wp-add">
          <h3>{coin ? 'واژه‌ی پیشنهادی تو' : 'معادل پیشنهادی تو'}</h3>
          {user ? (
            <form onSubmit={submit} className="wp-form">
              <div className="wp-form-row">
                <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={coin ? 'واژه‌ی تازه' : 'نمونه: بازخورد'} maxLength={60} required />
                <button className="btn btn-primary" disabled={sending || !text.trim()}>{sending ? '…' : 'ثبت'}</button>
              </div>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="توضیح کوتاه (اختیاری)" maxLength={300} />
              {formErr && <p className="form-error">{formErr}</p>}
            </form>
          ) : (
            <p className="muted">برای پیشنهاد دادن و رأی دادن <Link to="/login">وارد شو</Link>.</p>
          )}
        </div>
      </section>

      {sharing && (
        <ShareSheet word={word} onClose={() => setSharing(false)}
          onStyleSaved={(cardColor, cardPattern) => setWord((w) => ({ ...w, cardColor, cardPattern }))} />
      )}
      {reporting && <ReportDialog word={word} onClose={() => setReporting(false)} />}
    </div>
  )
}
