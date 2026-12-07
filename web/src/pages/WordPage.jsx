import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, faNum, timeAgo } from '../api'
import { useAuth } from '../auth'
import { AuthorChip, Vote } from '../components/ui'

export default function WordPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const [word, setWord] = useState(null)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [formErr, setFormErr] = useState('')
  const [sending, setSending] = useState(false)

  const load = () => api.word(id).then(setWord).catch((e) => setError(e.message))
  useEffect(() => { load() }, [id, user?.id])

  if (error) return <div className="empty">{error}</div>
  if (!word) return <div className="card skeleton tall" />

  const suggestions = word.suggestions || []
  const totalVotes = suggestions.reduce((n, s) => n + s.up + s.down, 0)
  const maxScore = Math.max(1, ...suggestions.map((s) => s.score))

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

  return (
    <div className="word-page">
      <section className="word-hero card">
        <p className="eyebrow">به‌جای این واژه چه بگوییم؟</p>
        <h1 className="word-title">{word.term}</h1>
        {word.context && <p className="word-hero-context">{word.context}</p>}
        <div className="word-meta">
          {word.author ? (
            <>به رأی گذاشته‌ی <AuthorChip author={word.author} /></>
          ) : (
            <AuthorChip official />
          )}
          <span className="dot" />
          <span>{timeAgo(word.createdAt)}</span>
          <span className="dot" />
          <span>{faNum(totalVotes)} رأی</span>
        </div>
      </section>

      <section>
        <h2 className="section-title">پیشنهادها <span className="count">{faNum(suggestions.length)}</span></h2>
        {suggestions.length === 0 && <div className="empty">هنوز پیشنهادی نیست. اولین پیشنهاد را تو بده.</div>}
        <ol className="sugg-list">
          {suggestions.map((s, i) => (
            <li key={s.id} className={`card sugg ${i === 0 && s.score > 0 ? 'leader' : ''}`}>
              <Vote suggestion={s} onChange={update} />
              <div className="sugg-body">
                <div className="sugg-head">
                  <span className="sugg-text">{s.text}</span>
                  {i === 0 && s.score > 0 && <span className="chip chip-lead">پیشتاز</span>}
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
        <h2 className="section-title">پیشنهاد تو چیست؟</h2>
        {user ? (
          <form onSubmit={submit} className="form">
            <input className="input input-lg" value={text} onChange={(e) => setText(e.target.value)} placeholder="مثلاً: بازخورد" maxLength={60} required />
            <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="چرا این واژه؟ ریشه یا نمونه‌ی کاربرد (اختیاری)" maxLength={300} rows={2} />
            {formErr && <p className="form-error">{formErr}</p>}
            <button className="btn btn-primary" disabled={sending || !text.trim()}>{sending ? '…' : 'ثبت پیشنهاد'}</button>
          </form>
        ) : (
          <p className="muted">
            برای پیشنهاد دادن و رأی دادن <Link to="/login">وارد شو</Link>. دیدن همه چیز بدون ورود آزاد است.
          </p>
        )}
      </section>
    </div>
  )
}
