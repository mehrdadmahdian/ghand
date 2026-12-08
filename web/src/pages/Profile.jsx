import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, faNum, timeAgo } from '../api'
import { useAuth } from '../auth'
import { Avatar, SubscribeBox, VoteButton, WordRow } from '../components/ui'

export default function Profile() {
  const { username } = useParams()
  const { user: me, setUser } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('suggestions')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ displayName: '', bio: '' })
  const [formErr, setFormErr] = useState('')

  useEffect(() => {
    setData(null)
    api.profile(username).then(setData).catch((e) => setError(e.message))
  }, [username, me?.id])

  if (error) return <div className="empty">{error}</div>
  if (!data) return <div className="card skeleton tall" />

  const { user, words, suggestions, votesGiven = 0, votesReceived = 0 } = data
  const isMe = me && me.id === user.id

  async function save(e) {
    e.preventDefault()
    setFormErr('')
    try {
      const d = await api.updateMe(form)
      setUser(d.user)
      setData((x) => ({ ...x, user: d.user }))
      setEditing(false)
    } catch (err) {
      setFormErr(err.message)
    }
  }

  return (
    <div className="pf">
      <section className="pf-head">
        <Avatar user={user} size={88} />
        <div className="pf-info">
          {editing ? (
            <form onSubmit={save} className="form">
              <input className="input" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} maxLength={40} required aria-label="نام" />
              <textarea className="input" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="معرفی کوتاه" maxLength={160} rows={2} aria-label="معرفی" />
              {formErr && <p className="form-error">{formErr}</p>}
              <div className="row">
                <button className="btn btn-primary btn-sm">ذخیره</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>انصراف</button>
              </div>
            </form>
          ) : (
            <>
              <h1 className="pf-name">{user.displayName}</h1>
              <p className="pf-handle" dir="ltr">@{user.username}</p>
              {user.bio && <p className="pf-bio">{user.bio}</p>}
              <p className="muted small">عضو از {new Date(user.createdAt).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long' })}</p>
              {isMe && (
                <div className="pf-me">
                  <button className="btn btn-ghost btn-sm" onClick={() => { setForm({ displayName: user.displayName, bio: user.bio }); setEditing(true) }}>ویرایش نمایه</button>
                  <Link to="/settings" className="btn btn-ghost btn-sm">تنظیمات</Link>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <dl className="pf-stats">
        <div><dt>واژه‌ی طرح‌شده</dt><dd>{faNum(words.length)}</dd></div>
        <div><dt>پیشنهاد</dt><dd>{faNum(suggestions.length)}</dd></div>
        <div><dt>رأی گرفته</dt><dd>{faNum(votesReceived)}</dd></div>
        <div><dt>رأی داده</dt><dd>{faNum(votesGiven)}</dd></div>
      </dl>

      <div className="tabs">
        <button className={tab === 'suggestions' ? 'on' : ''} onClick={() => setTab('suggestions')}>پیشنهادها <span className="count">{faNum(suggestions.length)}</span></button>
        <button className={tab === 'words' ? 'on' : ''} onClick={() => setTab('words')}>واژه‌ها <span className="count">{faNum(words.length)}</span></button>
      </div>

      {tab === 'words' ? (
        words.length ? (
          <div className="wtable">{words.map((w) => <WordRow key={w.id} word={w} />)}</div>
        ) : <div className="empty">هنوز واژه‌ای طرح نکرده.</div>
      ) : suggestions.length ? (
        <ol className="pf-list">
          {suggestions.map((s) => (
            <li key={s.id}>
              <div className="pf-sugg">
                <span className="pf-sugg-text">{s.text}</span>
                <span className="muted">به‌جای</span>
                <Link to={`/w/${s.wordId}`} className="pf-term">{s.wordTerm}</Link>
              </div>
              <VoteButton suggestion={s} onChange={(n) => setData((d) => ({ ...d, suggestions: d.suggestions.map((x) => (x.id === n.id ? n : x)) }))} />
              {s.note && <p className="pf-note">{s.note}</p>}
            </li>
          ))}
        </ol>
      ) : <div className="empty">هنوز پیشنهادی نداده.</div>}

      {isMe && <div className="profile-sub"><SubscribeBox compact /></div>}
    </div>
  )
}
