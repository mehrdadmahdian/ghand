import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, faNum, KINDS, REPORT_REASONS, timeAgo } from '../api'
import { useAuth } from '../auth'
import { AuthorChip, KindBadge, Modal, Vote } from '../components/ui'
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
    <Modal title="گزارش این رأی‌گیری" onClose={onClose}>
      {sent ? (
        <div className="center-text">
          <p>ممنون که خبر دادی 🙏 بررسی‌اش می‌کنیم.</p>
          <button className="btn btn-primary" onClick={onClose}>باشه</button>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          <p className="muted">چه مشکلی داره؟</p>
          <div className="radio-list">
            {Object.entries(REPORT_REASONS).map(([k, label]) => (
              <label key={k} className={`radio ${reason === k ? 'on' : ''}`}>
                <input type="radio" name="reason" value={k} checked={reason === k} onChange={() => setReason(k)} />
                {label}
              </label>
            ))}
          </div>
          <textarea className="input" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="اگه توضیحی داری بنویس (دلخواه)" />
          {err && <p className="form-error">{err}</p>}
          <button className="btn btn-primary" disabled={!reason}>بفرست</button>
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

  const load = () => api.word(id).then(setWord).catch((e) => setError(e.message))
  useEffect(() => { setWord(null); load() }, [id, user?.id])

  if (error) return <div className="empty">{error} <Link to="/">برگرد به خانه</Link></div>
  if (!word) return <div className="card skeleton tall" />

  const suggestions = word.suggestions || []
  const totalVotes = suggestions.reduce((n, s) => n + s.up + s.down, 0)
  const maxScore = Math.max(1, ...suggestions.map((s) => s.score))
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

  async function removeSuggestion(s) {
    if (!window.confirm(`پیشنهاد «${s.text}» پاک شود؟`)) return
    await api.admin.deleteSuggestion(s.id)
    load()
  }

  return (
    <div className="word-page">
      <section className="word-hero">
        <img className="word-hero-img" src={coin ? '/img/saadi.jpg' : '/img/hafez-morning.jpg'} alt="" />
        <div className="word-hero-veil" />
        <div className="word-hero-inner">
          <div className="word-hero-top">
            <KindBadge kind={word.kind} />
            {word.hidden && <span className="chip chip-hidden">پنهان از همه</span>}
          </div>
          <p className="word-hero-q">{coin ? 'برای این چه واژه‌ای بسازیم؟' : 'به‌جای این چی بگیم؟'}</p>
          <h1 className="word-title">{word.term}</h1>
          {word.context && <p className="word-hero-context">{word.context}</p>}
          <div className="word-meta on-photo">
            {word.author ? <>از <AuthorChip author={word.author} /></> : <AuthorChip official />}
            <span className="dot" />
            <span>{timeAgo(word.createdAt)}</span>
            <span className="dot" />
            <span>{faNum(totalVotes)} رأی</span>
          </div>
          <div className="word-hero-actions">
            <button className="btn btn-light btn-sm" onClick={() => setSharing(true)}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="currentColor" d="M18 16a3 3 0 0 0-2.4 1.2l-6.7-3.4a3 3 0 0 0 0-1.6l6.7-3.4A3 3 0 1 0 15 7l-6.7 3.4a3 3 0 1 0 0 3.2L15 17a3 3 0 1 0 3-1z" /></svg>
              کارت هم‌رسانی
            </button>
            {user && !user.isAdmin && (
              <button className="btn btn-glass btn-sm" onClick={() => setReporting(true)}>گزارش</button>
            )}
            {user?.isAdmin && (
              <button className="btn btn-glass btn-sm" onClick={toggleHidden}>{word.hidden ? 'نمایش دوباره' : 'پنهان کن'}</button>
            )}
          </div>
        </div>
      </section>

      <section>
        <h2 className="section-title">پیشنهادها <span className="count">{faNum(suggestions.length)}</span></h2>
        {suggestions.length === 0 && <div className="empty">هنوز کسی پیشنهاد نداده. اولی تو باش!</div>}
        <ol className="sugg-list">
          {suggestions.map((s, i) => (
            <li key={s.id} className={`card sugg ${i === 0 && s.score > 0 ? 'leader' : ''}`}>
              <Vote suggestion={s} onChange={update} />
              <div className="sugg-body">
                <div className="sugg-head">
                  <span className="sugg-text">{s.text}</span>
                  {i === 0 && s.score > 0 && <span className="chip chip-lead">جلوتر از بقیه</span>}
                  {user?.isAdmin && <button className="link-danger" onClick={() => removeSuggestion(s)}>پاک کن</button>}
                </div>
                {s.note && <p className="sugg-note">{s.note}</p>}
                <div className="bar"><span style={{ width: `${Math.max(0, (s.score / maxScore) * 100)}%` }} /></div>
                <div className="word-meta">
                  <AuthorChip author={s.author} official={s.isOfficial} />
                  <span className="dot" />
                  <span>{faNum(s.up)} موافق · {faNum(s.down)} مخالف</span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="card form-card">
        <h2 className="section-title">{coin ? 'واژه‌ی تو چیه؟' : 'تو چی پیشنهاد می‌دی؟'}</h2>
        {user ? (
          <form onSubmit={submit} className="form">
            <input className="input input-lg" value={text} onChange={(e) => setText(e.target.value)} placeholder={coin ? 'یه واژه‌ی تازه بساز…' : 'مثلاً: بازخورد'} maxLength={60} required />
            <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="چرا این؟ یه مثال یا توضیح کوتاه (دلخواه)" maxLength={300} rows={2} />
            {formErr && <p className="form-error">{formErr}</p>}
            <button className="btn btn-primary" disabled={sending || !text.trim()}>{sending ? '…' : 'بفرست'}</button>
          </form>
        ) : (
          <p className="muted">
            دیدن همه‌چیز آزاده؛ برای پیشنهاد دادن و رأی دادن <Link to="/login">وارد شو</Link>.
          </p>
        )}
      </section>

      <p className="muted small center-text">{KINDS[word.kind]?.hint}</p>

      {sharing && <ShareSheet word={word} onClose={() => setSharing(false)} />}
      {reporting && <ReportDialog word={word} onClose={() => setReporting(false)} />}
    </div>
  )
}
