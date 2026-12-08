import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, can, faNum, KINDS, REPORT_REASONS, timeAgo } from '../api'
import { useAuth } from '../auth'
import { AuthorChip, Modal, VoteButton } from '../components/ui'
import { ShareSheet } from '../components/share'

// A small "more" menu so rarely used actions don't crowd the page.
function More({ label = 'کارهای دیگر', children }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  return (
    <div className="more" ref={ref}>
      <button className="icon-btn more-btn" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="currentColor" d="M6 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm6 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm6 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z" /></svg>
      </button>
      {open && <div className="more-pop" onClick={() => setOpen(false)}>{children}</div>}
    </div>
  )
}

const Ico = {
  sugg: 'M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8l-4 4V5a1 1 0 0 1 1-1z',
  vote: 'M12 4 4 14h5v6h6v-6h5z',
  bell: 'M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3a1.5 1.5 0 0 0-3 0v1.16A7 7 0 0 0 5 11v5l-2 2v1h18v-1z',
  share: 'M18 16a3 3 0 0 0-2.4 1.2l-6.7-3.4a3 3 0 0 0 0-1.6l6.7-3.4A3 3 0 1 0 15 7l-6.7 3.4a3 3 0 1 0 0 3.2L15 17a3 3 0 1 0 3-1z',
}
const Icon = ({ d, size = 15 }) => <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden><path fill="currentColor" d={d} /></svg>

function ReportDialog({ word, suggestion, onClose }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [sent, setSent] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setErr('')
    try {
      await api.report(word.id, { reason, note, ...(suggestion ? { suggestionId: suggestion.id } : {}) })
      setSent(true)
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal title={suggestion ? `گزارش پیشنهاد «${suggestion.text}»` : `گزارش واژه‌ی «${word.term}»`} onClose={onClose}>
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
  const [reporting, setReporting] = useState(null) // {suggestion?} when open
  const [editing, setEditing] = useState(null) // suggestion being edited (author or staff)
  const [editWord, setEditWord] = useState(null) // the word being edited by its author
  const [followBusy, setFollowBusy] = useState(false)

  const load = () => api.word(id).then(setWord).catch((e) => setError(e.message))
  useEffect(() => { setWord(null); load() }, [id, user?.id])

  if (error) return <div className="empty">{error} <Link to="/">بازگشت به صفحه‌ی اصلی</Link></div>
  if (!word) return <div className="card skeleton tall" />

  const suggestions = word.suggestions || []
  const sentence = (word.context || '').replace(/^(مثلاً?|نمونه)\s*[:：]\s*/, '')
  const modWords = can(user, 'words.moderate')
  const modSugg = can(user, 'suggestions.moderate')
  const isAuthor = (a) => !!user && !!a && a.username === user.username
  const ownWord = isAuthor(word.author)
  const totalVotes = suggestions.reduce((n, s) => n + s.up + s.down, 0)
  const wordLocked = !modWords && totalVotes > 0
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
      const body = { text: editing.text, note: editing.note }
      await (editing.own ? api.editSuggestion(editing.id, body) : api.admin.editSuggestion(editing.id, body))
      setEditing(null)
      load()
    } catch (err) {
      setEditing({ ...editing, err: err.message })
    }
  }

  async function toggleFollow() {
    if (!user) return
    setFollowBusy(true)
    try {
      const r = await api.follow(word.id, !word.following)
      setWord((w) => ({ ...w, ...r }))
    } finally {
      setFollowBusy(false)
    }
  }

  async function saveWord(e) {
    e.preventDefault()
    try {
      const body = { term: editWord.term, kind: editWord.kind, context: editWord.context }
      await (modWords ? api.admin.editWord(word.id, body) : api.editWord(word.id, body))
      setEditWord(null)
      load()
    } catch (err) {
      setEditWord({ ...editWord, err: err.message })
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
          {(coin || word.hidden) && (
            <p className="wp-kind">
              {coin && <span className="chip kind-chip" title={KINDS.coin.hint}>✦ {KINDS.coin.label}</span>}
              {word.hidden && <span className="chip chip-hidden">پنهان از همه</span>}
            </p>
          )}
          {editWord ? (
            <form className="wp-edit wp-edit-word" onSubmit={saveWord}>
              <label className="field">
                <span>واژه</span>
                <input className="input" value={editWord.term} maxLength={60} required disabled={wordLocked}
                  onChange={(e) => setEditWord({ ...editWord, term: e.target.value })} />
              </label>
              <label className="field">
                <span>نوع</span>
                <select className="input" value={editWord.kind} disabled={wordLocked} onChange={(e) => setEditWord({ ...editWord, kind: e.target.value })}>
                  {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.pick}</option>)}
                </select>
              </label>
              {wordLocked && <p className="muted small">این واژه رأی گرفته؛ خود واژه و نوعش دیگر عوض نمی‌شود.</p>}
              <label className="field">
                <span>جمله‌ی نمونه</span>
                <textarea className="input" rows={3} maxLength={500} value={editWord.context} onChange={(e) => setEditWord({ ...editWord, context: e.target.value })} />
              </label>
              {editWord.err && <p className="form-error">{editWord.err}</p>}
              <div className="wp-edit-actions">
                <button className="btn btn-sm btn-primary">ذخیره</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditWord(null)}>انصراف</button>
              </div>
            </form>
          ) : (
            <>
              <h1 className="wp-term">{word.term}</h1>
              {sentence && <p className="wp-context">{sentence}</p>}
            </>
          )}
          <p className="wp-meta">
            <span title="پیشنهاد"><Icon d={Ico.sugg} />{faNum(suggestions.length)}</span>
            <span title="رأی"><Icon d={Ico.vote} />{faNum(totalVotes)}</span>
            <span title="دنبال‌کننده"><Icon d={Ico.bell} />{faNum(word.followers || 0)}</span>
            <span className="wp-meta-by">
              {word.author ? <AuthorChip author={word.author} /> : 'قند پارسی'} · {timeAgo(word.createdAt)}{word.editedAt && ' · ویرایش‌شده'}
            </span>
          </p>
          <div className="wp-actions">
            {user ? (
              <button className={`btn btn-sm ${word.following ? 'btn-ghost' : 'btn-primary'}`} disabled={followBusy} onClick={toggleFollow} aria-pressed={word.following}>
                <Icon d={Ico.bell} />{word.following ? 'دنبال می‌کنی' : 'دنبال کردن'}
              </button>
            ) : (
              <Link to="/login" className="btn btn-sm btn-primary"><Icon d={Ico.bell} />دنبال کردن</Link>
            )}
            <button className="btn btn-ghost btn-sm" onClick={() => setSharing(true)}><Icon d={Ico.share} />کارت</button>
            {user && (
              <More>
                {(ownWord || modWords) && !editWord && (
                  <button onClick={() => setEditWord({ term: word.term, kind: word.kind, context: word.context || '' })}>ویرایش واژه</button>
                )}
                {!ownWord && <button onClick={() => setReporting({})}>گزارش واژه</button>}
                {modWords && <button onClick={toggleHidden}>{word.hidden ? 'نمایش دوباره' : 'پنهان کن'}</button>}
              </More>
            )}
          </div>
        </div>
      </aside>

      <section className="wp-main">
        <h2 className="wp-h">{coin ? 'واژه‌های ساخته‌شده' : 'پیشنهادها'}</h2>
        {suggestions.length === 0 && <div className="empty">هنوز پیشنهادی ثبت نشده.</div>}
        <ol className="wp-list">
          {suggestions.map((s, i) => (
            <li key={s.id} className={`wp-item ${i === 0 && s.up > 0 ? 'is-lead' : ''}`}>
              <span className="wp-rank">{faNum(i + 1)}</span>
              <div className="wp-body">
                {editing?.id === s.id ? (
                  <form className="wp-edit" onSubmit={saveSuggestion}>
                    <input className="input" value={editing.text} maxLength={60} required disabled={editing.locked} onChange={(e) => setEditing({ ...editing, text: e.target.value })} aria-label="پیشنهاد" />
                    {editing.locked && <p className="muted small">این پیشنهاد رأی گرفته؛ خودش عوض نمی‌شود ولی توضیحش را می‌توانی بنویسی.</p>}
                    <input className="input" value={editing.note} maxLength={300} placeholder="توضیح یا جمله‌ی نمونه با این پیشنهاد" onChange={(e) => setEditing({ ...editing, note: e.target.value })} aria-label="توضیح" />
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
                  <span className="wp-author">
                    {s.isOfficial ? 'پیشنهاد اولیه' : s.author ? <Link to={`/u/${s.author.username}`}>{s.author.displayName}</Link> : 'ناشناس'}
                    {s.editedAt && ' · ویرایش‌شده'}
                  </span>
                  {user && editing?.id !== s.id && (
                    <More label="کارهای این پیشنهاد">
                      {(isAuthor(s.author) || modSugg) && (
                        <button onClick={() => setEditing({ id: s.id, text: s.text, note: s.note || '', own: !modSugg, locked: !modSugg && s.up + s.down > 0 })}>ویرایش</button>
                      )}
                      {!isAuthor(s.author) && <button onClick={() => setReporting({ suggestion: s })}>گزارش پیشنهاد</button>}
                      {modSugg && <button onClick={() => toggleOfficial(s)}>{s.isOfficial ? 'برداشتن «اولیه»' : 'پیشنهاد اولیه کن'}</button>}
                      {modSugg && <button className="danger" onClick={() => removeSuggestion(s)}>پاک کن</button>}
                    </More>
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
      {reporting && <ReportDialog word={word} suggestion={reporting.suggestion} onClose={() => setReporting(null)} />}
    </div>
  )
}
